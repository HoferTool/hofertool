# Prüfmittel (1.557.0, provisorisch, Wunsch Patrick 15. November 2026):
# erfassen, einfügen, an Maschine austragen, Übersicht „Wo ist was“,
# zurück in den Schrank, nur Admins.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("PM_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def starten(br, w, h, dunkel=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, timezone_id="Europe/Zurich", color_scheme="dark" if dunkel else "light")
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return pg, pf

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg, pf = starten(br, 1440, 900)
    # seit 1.607.0 Reiter der Qualitätssicherung; #/pruefmittel führt dorthin
    pruefe(pg.locator('a[href="#/qs"]').count() > 0, "Menüpunkt Qualitätssicherung für Admin")
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-kurz-raus"); pg.wait_for_timeout(500)
    # 1.797.0: eine Seite, Zahlen oben und Liste darunter
    pruefe(pg.locator("#pm-neu").count() == 1 and pg.locator("#pm-kurz-kiste").count() == 1 and pg.locator("#pm-filter").count() == 1, "Zahlen, Knöpfe und Filter auf einer Seite")
    pruefe("#/qs" in pg.url, "#/pruefmittel führt zur Qualitätssicherung " + pg.url)
    # Ausschussmeldungen seit 1.1086.0 nicht mehr in der QS (nur Pad Mode)
    pruefe("Prüfmittel" in pg.inner_text(".reiter") and "Ausschussmeldungen" not in pg.inner_text(".reiter"), "Reiter Prüfmittel ohne Ausschussmeldungen")
    # Einzeln erfassen
    # 1.1103.0: dasselbe breite Fenster wie zum Ändern
    pg.click("#pm-neu"); pg.wait_for_selector("#pm-fenster #pmf-nr")
    pg.fill("#pmf-nr", "PM-001"); pg.fill("#pmf-bezeichnung", "Grenzlehrdorn"); pg.fill("#pmf-nennmass", "Ø 4.000 H7")
    pg.click("#pm-speichern"); pg.wait_for_timeout(800)
    l = pg.evaluate("() => TEST.daten.pruefmittel || []")
    pruefe(len(l) == 1 and l[0]["bezeichnung"] == "Grenzlehrdorn" and l[0]["nr"] == "PM-001", "erfasst: %s" % l)
    # 1.827.0: kein Knopf „Aus Gewatec / Excel einfügen“ mehr, weitere direkt in die Daten
    pruefe(pg.locator("#pm-einfuegen").count() == 0, "kein Knopf Gewatec / Excel mehr")
    pg.evaluate("""() => { const l = TEST.daten.pruefmittel, j = new Date().toISOString();
      l.push({ id: 'pm-t2', nr: 'PM-002', bezeichnung: 'Prüfstift', mass: 'Ø 2.50', art: 'pruefstift', intervall_monate: 12, pruefung_wo: 'extern', status: 'aktiv', ort_art: 'schrank', erstellt_am: j });
      l.push({ id: 'pm-t3', nr: 'PM-003', bezeichnung: 'Gewindelehrdorn', mass: 'M6 6H', art: 'lehre', intervall_monate: 24, status: 'aktiv', ort_art: 'schrank', erstellt_am: j });
      l.push({ id: 'pm-t4', bezeichnung: 'Messschieber 150', status: 'aktiv', ort_art: 'schrank', erstellt_am: j }); }""")
    pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(600)
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-tabelle"); pg.wait_for_timeout(600)
    l = pg.evaluate("() => TEST.daten.pruefmittel")
    pruefe(len(l) == 4, "eingefügt, jetzt %d" % len(l))
    p2 = [x for x in l if x.get("nr") == "PM-002"]
    pruefe(p2 and p2[0]["art"] == "pruefstift" and p2[0]["intervall_monate"] == 12 and p2[0]["mass"] == "Ø 2.50", "Spalten gelesen: %s" % p2)
    pruefe(p2 and p2[0].get("pruefung_wo") == "extern", "extern gelesen (1.765.0)")
    pruefe(pg.locator("#pm-tabelle tbody tr").count() == 4, "Liste mit 4")
    kopf = pg.inner_text("#pm-tabelle thead")
    pruefe(all(w in kopf for w in ["Nr", "Bezeichnung", "Typ", "Hersteller", "Nennmass", "Messbereich", "Lagerort"]), "Spalten wie Gewatec: %s" % kopf)
    # An Maschine austragen
    pid = p2[0]["id"]
    pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster")
    pg.click("#pm-austragen"); pg.wait_for_selector("#pm-austragen-fenster")
    m = pg.locator("[data-pmwahlmaschine]").first
    mid = m.get_attribute("data-pmwahlmaschine"); mtext = m.inner_text()
    m.click(); pg.fill("#pm-orttext", "in der Schublade"); pg.mouse.move(5, 5)
    pg.screenshot(path=BILD + "/pm-austragen.png")
    pg.click("#pm-austragen-ok"); pg.wait_for_timeout(800)
    x = [y for y in pg.evaluate("() => TEST.daten.pruefmittel") if y["id"] == pid][0]
    pruefe(x["ort_art"] == "maschine" and x["machine_id"] == mid, "an Maschine ausgetragen: %s %s" % (x["ort_art"], mtext))
    # Hallenplan: Maschine bekommt Nummer 121, Fenster An Maschinen
    pg.evaluate("(id) => { const m = TEST.daten.machines.find(x => x.id === id); m.machine_number = '121'; m.name = 'Star SW-20'; }", mid)
    pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(600)
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-maschinen"); pg.wait_for_timeout(600)
    pg.click("#pm-maschinen"); pg.wait_for_selector("#pm-maschinen-fenster .pm-halle")
    pruefe(pg.locator("[data-hlnr]").count() >= 26, "Hallenplan mit allen Maschinen (%d)" % pg.locator("[data-hlnr]").count())
    pruefe(pg.locator(".hl-raum").count() == 0 and pg.locator(".hl-treppe").count() == 0, "keine Räume und keine Treppe mehr")
    for nr in ["309", "305", "201", "202", "401", "114", "117", "130"]:
        pruefe(pg.locator("[data-hlnr='%s']" % nr).count() == 1, "Plan hat %s" % nr)
    z = pg.locator("[data-hlnr='121'] .hl-zahl")
    pruefe(z.count() == 1 and "1" in (z.text_content() or ""), "121 zeigt Zahl 1")
    pg.mouse.move(5, 5); pg.screenshot(path=BILD + "/pm-halle.png"); pg.wait_for_timeout(600); pg.locator(".pm-halle__bild").screenshot(path=BILD + "/pm-halle-ganz.png")
    pg.click("[data-hlnr='121']"); pg.wait_for_timeout(300)
    box = pg.locator('#pm-maschinen-fenster [data-pmmaschine="%s"].pm-maschine' % mid)
    pruefe(box.count() == 1 and "Prüfstift" in box.inner_text() and pg.locator("#pm-pop").count() == 1, "Antippen zeigt Prüfmittel der 121 im kleinen Fenster")
    pg.screenshot(path=BILD + "/pm-halle-wahl.png")
    pruefe("NaN" not in pg.inner_text("#pm-pop"), "kein NaN im Datum")
    pg.click("#pm-maschinen-fenster .hinweis"); pg.wait_for_timeout(200)
    pruefe(pg.locator("#pm-pop").count() == 0, "Tipp daneben schliesst das kleine Fenster")
    pg.locator("#pm-maschinen-fenster [data-zu]").click(); pg.wait_for_timeout(300)
    # Person
    p3 = [y for y in l if y.get("nr") == "PM-003"][0]["id"]
    pg.click('[data-pm="%s"]' % p3); pg.wait_for_selector("#pm-fenster"); pg.click("#pm-austragen")
    pg.click("[data-pmortwahl='person']"); pg.fill("#pm-orttext", "Tristan Ecker"); pg.click("#pm-austragen-ok"); pg.wait_for_timeout(800)
    pruefe("Tristan Ecker" in pg.inner_text('[data-pm="%s"]' % p3), "bei Person in der Liste")
    pg.screenshot(path=BILD + "/pm-wo.png", full_page=True)
    # Zurück in den Schrank
    pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster")
    pg.screenshot(path=BILD + "/pm-fenster.png")
    # 1.1103.0: Fenster gleich zum Ändern, quer, alles ohne Rollen sichtbar
    pruefe(pg.locator("#pm-bearbeiten").count() == 0 and pg.locator("#pmf-hersteller").count() == 1, "Felder gleich offen, kein Knopf Bearbeiten")
    pruefe(pg.evaluate("() => { const e = document.getElementById('pm-fenster'); return e.scrollHeight <= e.clientHeight + 2 && e.getBoundingClientRect().width > 900 }"), "breit und ohne Rollen")
    # 1.1187.0: Gruppen, ohne Doppeltes, Knöpfe geordnet
    pruefe(all(pg.locator(x).count() == 0 for x in ["#pmf-hoco", "#pmf-art", "#pmf-mass"]), "ohne HOCO Nr., Art, Mass")
    pruefe(pg.locator("#pm-gruppe-stamm #pmf-typ").count() == 1 and pg.locator("#pm-gruppe-pruefung #pmf-tage").count() == 1, "Stammdaten und Prüfung getrennt")
    pruefe(pg.locator("#pm-tage-hinweis").count() == 1 and pg.locator("#pm-gruppe-pruefung #pm-anweisung-knopf").count() == 1, "Hinweis Einsatztage, Prüfknöpfe bei Prüfung")
    pruefe(pg.locator("#pm-gefahr #pm-loeschen").count() == 1 and pg.locator("#pm-wo-jetzt #pm-austragen").count() == 1, "Löschen abgesetzt, Austragen beim Ort")
    pruefe(pg.locator("#pm-speichern").is_disabled(), "Speichern erst bei Änderung")
    pg.fill("#pmf-hersteller", "Mitutoyo"); pg.fill("#pmf-intervall", "24")
    pruefe(not pg.locator("#pm-speichern").is_disabled(), "Speichern nach Änderung bereit")
    pg.click("#pm-speichern"); pg.wait_for_timeout(800)
    x = [y for y in pg.evaluate("() => TEST.daten.pruefmittel") if y["id"] == pid][0]
    pruefe(x.get("hersteller") == "Mitutoyo" and x.get("intervall_monate") == 24 and pg.locator("#pm-fenster").count() == 0, "direkt geändert: %s %s" % (x.get("hersteller"), x.get("intervall_monate")))
    pruefe(x.get("art") == "pruefstift" and x.get("mass") == "Ø 2.50" and "hoco" not in [k for k in x if x[k] is not None and k == "hoco"], "Art und Mass bleiben ohne Typ/Nennmass: %s %s" % (x.get("art"), x.get("mass")))
    # Typ setzt die Art, Nennmass das Mass (1.1187.0)
    pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster")
    pg.fill("#pmf-typ", "Gewinde-Lehrring"); pg.fill("#pmf-nennmass", "M6 6g"); pg.click("#pm-speichern"); pg.wait_for_timeout(800)
    x = [y for y in pg.evaluate("() => TEST.daten.pruefmittel") if y["id"] == pid][0]
    pruefe(x.get("art") == "gewindering" and x.get("mass") == "M6 6g", "Art aus Typ, Mass aus Nennmass: %s %s" % (x.get("art"), x.get("mass")))
    # Mit Änderung schliessen (Escape) speichert trotzdem
    pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster")
    pg.fill("#pmf-messbereich", "0-25"); pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    x = [y for y in pg.evaluate("() => TEST.daten.pruefmittel") if y["id"] == pid][0]
    pruefe(x.get("messbereich") == "0-25", "Escape mit Änderung speichert: %s" % x.get("messbereich"))
    for b, h, n in [(1024, 768, "ipad-quer"), (820, 1180, "ipad-hoch"), (390, 844, "handy")]:
        pg.set_viewport_size({"width": b, "height": h}); pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster")
        pruefe(pg.evaluate("() => document.getElementById('pm-fenster').getBoundingClientRect().right <= innerWidth && document.getElementById('pm-fenster').scrollWidth <= document.getElementById('pm-fenster').clientWidth + 1"), "kein seitliches Rollen " + n)
        pg.wait_for_timeout(700); pg.screenshot(path=BILD + "/pm-fenster-" + n + ".png"); pg.locator("#pm-fenster [data-zu]").click(); pg.wait_for_timeout(300)
    pg.set_viewport_size({"width": 1440, "height": 900})
    # 1.1187.0: dunkel ansehen
    pg.evaluate("document.body.classList.add('dunkel')"); pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster"); pg.wait_for_timeout(700)
    pg.screenshot(path=BILD + "/pm-fenster-dunkel.png"); pg.locator("#pm-fenster [data-zu]").click(); pg.wait_for_timeout(300)
    pg.evaluate("document.body.classList.remove('dunkel')")
    pg.evaluate("document.body.classList.add('dunkel')"); pg.click('[data-pm="%s"]' % pid); pg.wait_for_selector("#pm-fenster")
    pg.wait_for_timeout(700); pg.screenshot(path=BILD + "/pm-fenster-dunkel.png"); pg.evaluate("document.body.classList.remove('dunkel')")
    pg.click('[data-pm="%s"]' % pid) if pg.locator("#pm-fenster").count() == 0 else None
    pg.click("#pm-zurueck"); pg.wait_for_timeout(800)
    x = [y for y in pg.evaluate("() => TEST.daten.pruefmittel") if y["id"] == pid][0]
    pruefe(x["ort_art"] == "schrank" and not x["machine_id"], "zurück im Schrank")
    # Filter und Sortieren
    pg.fill("#pm-suche", "Prüfstift"); pg.wait_for_timeout(300)
    pruefe(pg.locator("#pm-tabelle tbody tr").count() == 1, "Suche filtert")
    pg.click("#pm-f-weg"); pg.wait_for_timeout(300)
    pg.click("th[data-pmsort='nr']"); pg.wait_for_timeout(200)
    erste = pg.locator("#pm-tabelle tbody tr").first.inner_text()
    pg.click("th[data-pmsort='nr']"); pg.wait_for_timeout(200)
    zweite = pg.locator("#pm-tabelle tbody tr").first.inner_text()
    pruefe(erste != zweite, "Sortieren nach Nr auf und ab")
    pg.screenshot(path=BILD + "/pm-liste.png")
    # 1.793.0 Rückgabekiste: zwei in die Kiste, eines zählt noch, alles quittieren
    pg.evaluate("""() => { const l = TEST.daten.pruefmittel;
      l[0].ort_art = 'rueckgabe'; l[0].einsatz_tage = 2; l[0].zaehlt_seit = new Date(Date.now() - 86400000).toISOString();
      l[1].ort_art = 'rueckgabe'; l[1].einsatz_tage = 5; l[1].zaehlt_seit = null; }""")
    pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(800)
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_timeout(1200)
    if pg.locator("#pm-kurz").count(): pg.click("#pm-kurz"); pg.wait_for_timeout(400)
    pg.wait_for_selector("#pm-kurz-kiste")
    pruefe("2" in pg.inner_text("#pm-kurz-kiste"), "Kiste zeigt 2: %s" % pg.inner_text("#pm-kurz-kiste"))
    pruefe("2" in pg.inner_text("#pm-kurz-raus"), "zur Prüfung raus 2 (PM-002 abgelaufen, PM-003 nie geprüft): %s" % pg.inner_text("#pm-kurz-raus"))
    pg.click("#pm-kurz-kiste"); pg.wait_for_selector("#pm-quittieren")
    pg.screenshot(path=BILD + "/pm-kiste.png")
    pg.click("#pm-quittieren"); pg.wait_for_timeout(500)
    if pg.locator(".dialog-huelle [data-ja]").count(): pg.locator(".dialog-huelle [data-ja]").last.click()
    pg.wait_for_timeout(900)
    l = pg.evaluate("() => TEST.daten.pruefmittel")
    k = [x for x in l[:2]]
    pruefe(all(x["ort_art"] == "schrank" and not x.get("zaehlt_seit") for x in k), "quittiert: im Schrank, zählt nicht")
    pruefe(abs(float(k[0]["einsatz_tage"]) - 3) < 0.2 and float(k[1]["einsatz_tage"]) == 5, "Tage festgehalten: %s %s" % (k[0]["einsatz_tage"], k[1]["einsatz_tage"]))
    pruefe(pg.locator("#pm-quittieren").count() == 0, "Kiste leer")
    # 1.827.0: gesperrt ist rot, steht oben und zählt bei „zur Prüfung raus“
    pg.evaluate("() => { const x = TEST.daten.pruefmittel.find(y => y.nr === 'PM-001'); x.status = 'gesperrt'; x.ort_art = 'schrank'; }")
    pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(600)
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-kurz-raus"); pg.wait_for_timeout(600)
    pruefe("3" in pg.inner_text("#pm-kurz-raus"), "gesperrt zählt bei raus: %s" % pg.inner_text("#pm-kurz-raus"))
    farbe = pg.evaluate("() => { const e = document.querySelector('[data-pmstatus=gesperrt]'); return e ? getComputedStyle(e).backgroundColor : '' }")
    pruefe("214" in farbe, "gesperrt rot: %s" % farbe)
    pruefe("PM-001" in pg.locator("#pm-tabelle tbody tr").first.inner_text(), "gesperrt zuoberst")
    breit = pg.evaluate("() => [document.querySelector('.pm-such').getBoundingClientRect().width, document.querySelector('.pm-filter').getBoundingClientRect().width]")
    pruefe(breit[0] > breit[1] * 0.7, "Suche fast ganze Breite: %s" % breit)
    pg.screenshot(path=BILD + "/pm-neu.png")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    # Seitlich rollen?
    sw = pg.evaluate("() => document.documentElement.scrollWidth - innerWidth")
    pruefe(sw <= 0, "kein seitliches Rollen PC")
    pg.context.close()

    # Handy
    pg, pf = starten(br, 390, 844)
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-kurz-raus"); pg.wait_for_timeout(500)
    sw = pg.evaluate("() => document.documentElement.scrollWidth - innerWidth")
    pruefe(sw <= 0, "Übersicht ohne seitliches Rollen Handy (%s)" % sw)
    pg.click("#pm-maschinen"); pg.wait_for_selector(".pm-halle"); pg.wait_for_timeout(400)
    sw = pg.evaluate("() => document.documentElement.scrollWidth - innerWidth")
    pruefe(sw <= 0, "Hallenplan ohne seitliches Rollen Handy (%s)" % sw)
    pg.screenshot(path=BILD + "/pm-handy.png")
    pg.context.close()

    # Seit 1.871.0 sehen es auch Nicht-Admins
    pg, pf = starten(br, 1440, 900)
    pg.evaluate("TEST.daten.profiles[0].role = 'mechaniker'")
    sichtbar = pg.evaluate("() => { location.hash = '#/pruefmittel'; return true; }")
    pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
    pruefe(pg.locator("#pm-kurz-raus").count() > 0, "Mechaniker sieht Prüfmittel")
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
