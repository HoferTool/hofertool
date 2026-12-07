# Prüfmittel: mehrere wählen und Sammelaktionen (1.1118.0, Wunsch Patrick
# 7. Dezember 2026: „mehrere anwählen, z.B. alle zum Kalibrieren schicken“).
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
    pg.evaluate("""() => { const l = TEST.daten.pruefmittel = TEST.daten.pruefmittel || [];
      for (let i = 1; i <= 8; i++) l.push({ id: 'pm-m' + i, nr: 'PM-10' + i, bezeichnung: 'Lehrdorn ' + i, status: 'aktiv', ort_art: 'schrank',
        intervall_monate: 12, letzte_pruefung: '2026-11-01', zaehlt_seit: i === 2 ? new Date().toISOString() : null, einsatz_tage: 3 }); }""")
    pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-tabelle"); pg.wait_for_timeout(600)
    return pg, pf

def pm(pg, i): return pg.evaluate("(i) => TEST.daten.pruefmittel.find((x) => x.id === 'pm-m' + i)", i)
def zeile(i): return '#pm-tabelle tr[data-pm="pm-m%d"]' % i

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg, pf = starten(br, 1440, 900)
    pruefe(pg.locator("#pm-sammel").count() == 0, "ohne Auswahl keine Sammelleiste")
    pg.click(zeile(1) + " .pm-td-status"); pg.wait_for_timeout(200)
    pruefe(pg.locator("#pm-fenster").count() == 0, "Häkchen öffnet kein Fenster")
    pruefe("1 Prüfmittel gewählt" in pg.inner_text("#pm-sammel-zahl"), "1 gewählt")
    pg.click(zeile(4) + " .pm-td-status", modifiers=["Shift"]); pg.wait_for_timeout(200)
    pruefe("4 Prüfmittel" in pg.inner_text("#pm-sammel-zahl"), "Shift-Klick wählt 1 bis 4: " + pg.inner_text("#pm-sammel-zahl"))
    pg.click(zeile(6) + " .pm-td-bez", modifiers=["Control"]); pg.wait_for_timeout(200)
    pruefe("5 Prüfmittel" in pg.inner_text("#pm-sammel-zahl") and pg.locator("#pm-fenster").count() == 0, "Strg-Klick wählt dazu, ohne Fenster")
    pg.click(zeile(6) + " .pm-td-bez", modifiers=["Control"]); pg.wait_for_timeout(200)
    pruefe("4 Prüfmittel" in pg.inner_text("#pm-sammel-zahl"), "Strg-Klick nochmals wählt ab")
    pruefe(pg.locator("tr.pm-gewaehlt").count() == 4, "gewählte Zeilen hervorgehoben")
    pg.screenshot(path=BILD + "/pm-mehrfach-hell.png")
    # Zum Kalibrieren
    pg.click("#pm-s-kalib"); pg.wait_for_timeout(300)
    pg.keyboard.type("Kalibrierdienst"); pg.keyboard.press("Enter"); pg.wait_for_timeout(800)
    ok = all(pm(pg, i)["ort_art"] == "extern" and pm(pg, i)["ort_text"] == "Kalibrierdienst" for i in (1, 2, 3, 4))
    pruefe(ok and pm(pg, 5)["ort_art"] == "schrank", "1–4 extern zur Kalibrierung, 5 nicht")
    pruefe(pg.locator("#pm-sammel").count() == 0, "Auswahl danach leer")
    # Strg+Z nimmt alles zurück
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(1000)
    pruefe(all(pm(pg, i)["ort_art"] == "schrank" for i in (1, 2, 3, 4)), "Strg+Z nimmt Sammelaktion zurück")
    # Alle gefundenen, dann Heute geprüft
    pg.fill("#pm-suche", "Lehrdorn"); pg.wait_for_timeout(300)
    pg.click("#pm-alle-waehlen"); pg.wait_for_timeout(200)
    pruefe("8 Prüfmittel" in pg.inner_text("#pm-sammel-zahl"), "alle gefundenen gewählt")
    pg.click("#pm-s-geprueft"); pg.wait_for_timeout(800)
    heute = pg.evaluate("() => new Date().toLocaleDateString('sv-SE')")
    pruefe(all(pm(pg, i)["letzte_pruefung"] == heute and pm(pg, i)["einsatz_tage"] == 0 for i in range(1, 9)), "alle heute geprüft")
    pruefe(pm(pg, 2)["zaehlt_seit"] and not pm(pg, 3)["zaehlt_seit"], "laufendes zählt weiter, anderes nicht")
    # Status
    pg.click(zeile(7) + " .pm-td-status"); pg.click(zeile(8) + " .pm-td-status"); pg.wait_for_timeout(200)
    pg.click("#pm-s-status"); pg.wait_for_timeout(300)
    pg.get_by_role("button", name="Gesperrt").last.click(); pg.wait_for_timeout(800)
    pruefe(pm(pg, 7)["status"] == "gesperrt" and pm(pg, 8)["status"] == "gesperrt" and pm(pg, 6)["status"] == "aktiv", "Status für 2 gesetzt")
    # Ort ändern für mehrere
    pg.click(zeile(5) + " .pm-td-status"); pg.click(zeile(6) + " .pm-td-status"); pg.wait_for_timeout(200)
    pg.click("#pm-s-ort"); pg.wait_for_selector("#pm-austragen-fenster")
    pruefe("2 Prüfmittel" in pg.inner_text("#pm-austragen-fenster h2"), "Ort-Fenster für 2")
    pg.click('[data-pmortwahl="person"]'); pg.fill("#pm-orttext", "Hans"); pg.click("#pm-austragen-ok"); pg.wait_for_timeout(800)
    pruefe(pm(pg, 5)["ort_art"] == "person" and pm(pg, 6)["ort_text"] == "Hans", "beide bei Hans")
    # Löschen fragt einmal
    pg.click(zeile(5) + " .pm-td-status"); pg.click(zeile(6) + " .pm-td-status"); pg.wait_for_timeout(200)
    pg.click("#pm-s-loeschen"); pg.wait_for_timeout(300)
    pruefe(pm(pg, 5) is not None, "noch nicht gelöscht vor Bestätigen")
    pg.get_by_role("button", name="Alle 2 löschen").click(); pg.wait_for_timeout(800)
    pruefe(pm(pg, 5) is None and pm(pg, 6) is None and pm(pg, 7) is not None, "2 gelöscht")
    # Gewöhnlicher Klick öffnet weiterhin das Fenster
    pg.click(zeile(1) + " .pm-td-bez"); pg.wait_for_timeout(400)
    pruefe(pg.locator("#pm-fenster").count() == 1, "Klick auf Zeile öffnet Fenster")
    pruefe(not pf, "keine Skriptfehler: %s" % pf)
    # Dunkel, Handy
    for (w, h, dunkel, name) in [(1440, 900, True, "dunkel"), (390, 844, False, "handy")]:
        pg2, pf2 = starten(br, w, h, dunkel)
        if dunkel: pg2.evaluate("document.body.classList.add('dunkel')")
        pg2.click(zeile(1) + " .pm-td-status"); pg2.click(zeile(3) + " .pm-td-status", modifiers=["Shift"]); pg2.wait_for_timeout(300)
        pruefe("3 Prüfmittel" in pg2.inner_text("#pm-sammel-zahl"), name + ": 3 gewählt")
        breit = pg2.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1")
        pruefe(breit, name + ": kein seitliches Rollen")
        pg2.screenshot(path=BILD + "/pm-mehrfach-%s.png" % name)
        pruefe(not pf2, name + ": keine Skriptfehler %s" % pf2)
    br.close()
print("Fehler:", "keine" if not fehler else len(fehler))
