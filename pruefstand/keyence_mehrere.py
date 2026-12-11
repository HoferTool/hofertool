# Keyence: mehrere Berichte anhaken, zusammen drucken und zusammen einem
# Prüfprotokoll hinzufügen (1.1014.0, Wunsch Patrick 2. Dezember 2026).
import time, os, re
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("SW_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    hoco = "10007-0589"
    pg.evaluate("""h => {
      TEST.daten.messberichte = [
      { id: 'm1', datei: 'W:/a.csv', hoco_nr: h, einstellung: h + ' 1. Seite M2 SMO', gemessen_am: '2026-11-06T13:09:25Z',
        ergebnis: 'Fehler', kopf: { 'Messgerät': 'KEYENCE IM Series(Hofer)', 'Datum und Uhrzeit der Messung': '06.11.2026 14:09:25', 'Name der Messeinstellungsdaten': h + ' 1. Seite M2 SMO' },
        spalten: ['Nr.','Messelemente','Messwert','Einheit','Sollwert','Obergr.','Untergrz.','Auflsg.'],
        zeilen: [['3','KONZENTR Ø8','','','0,000','0,020','0,000','Fehler'], ['5','LK Ø11.7','11,702','mm','11,700','0,050','-0,050','0,001','OK']] },
      { id: 'm2', datei: 'W:/b.csv', hoco_nr: h, einstellung: h + ' 2. Seite', gemessen_am: '2026-11-05T10:00:00Z',
        ergebnis: 'OK', kopf: {}, spalten: ['Nr.','Messelemente','Messwert'], zeilen: [['1','D 5','5,001','OK']] } ];
      TEST.daten.pruef_stamm = []; TEST.daten.pruefbericht_dateien = [];
      TEST.daten.pruefprotokolle = [{ id: 'p1', hoco_nr: h, fa_nr: '4711', job_id: null, datum: '2026-11-30',
        kopf: { art: 'endkontrolle', zeilen: [{ id: 'z1', nr: '1', soll: '10 ±0.1', pm: 'Messschieber' }], vorlage: { bezeichnung: 'Hülse' } },
        werte: {}, entscheid: null, visum: null, abgeschlossen_am: null }];
      // PDF abfangen, um die Seiten zu zählen
      window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); };
    }""", hoco)

    seiten = lambda: pg.evaluate("""async () => { const t = await window.__blobs[window.__blobs.length-1].text();
      return (t.match(/\\/Type\\s*\\/Page[^s]/g) || []).length; }""")
    pg.evaluate("location.hash='#qs'"); pg.wait_for_selector("[data-unter='qs/keyence']")
    pg.click("[data-unter='qs/keyence']"); pg.wait_for_selector(f"[data-keyence-hoco='{hoco}']")
    if pg.locator("[data-messbericht='m1']").count() == 0: pg.click(f"[data-keyence-hoco='{hoco}']")
    pg.wait_for_selector("[data-messbericht='m1']")
    # Bericht öffnet gleich als PDF mit Briefkopf, nicht als Tabelle (1.1027.0)
    pruefe("dauerhaft gespeichert" in pg.inner_text("#keyence-dauer"), "Hinweis: dauerhaft gespeichert")
    n0 = pg.evaluate("window.__blobs.length")
    pg.click("[data-messbericht='m1']"); pg.wait_for_function(f"window.__blobs.length > {n0}", timeout=20000); pg.wait_for_timeout(800)
    pruefe(pg.locator("#keyence-berichte .mess__tabelle").count() == 0, "Keine grosse Tabelle mehr")
    pruefe(seiten() == 1, "Bericht direkt als PDF (%s Seite)" % seiten())
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    # Seit 1.1189.0 im Reiter keine Häkchen mehr (Patrick: „Auswahlmöglichkeit weg beim Reiter selber“)
    pruefe(pg.locator("#keyence-berichte .mess__haken").count() == 0, "Reiter ohne Häkchen")
    pruefe(pg.locator("#keyence-wahl").count() == 0, "Reiter ohne Wahlleiste")
    pruefe(pg.locator(".mess__eintrag--offen").count() == 1, "Offene HOCO Nr. hervorgehoben")
    pg.screenshot(path=os.path.join(BILD, "keyence-reiter.png"))

    # Im Prüfprotokoll: beide wegnehmen, dann über Alle + hinzufügen wieder dazu
    pg.evaluate("TEST.daten.pruefprotokolle[0].kopf.keyence = []")
    # Seit 1.1024.0 keine Liste „Zuletzt bearbeitet“ mehr: Protokoll über die Suche (Strg + F) öffnen
    pg.click("[data-unter='qs/pruefberichte']"); pg.wait_for_selector("#pb-listen")
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(400); pg.keyboard.type("4711"); pg.wait_for_timeout(600)
    pg.keyboard.press("Enter"); pg.wait_for_selector("#pb-keyence-anfuegen")
    # Seit 1.1030.0 fragt das Öffnen ohne visierte Prüfmasse zuerst nach
    pg.wait_for_timeout(600)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").last.click(); pg.wait_for_timeout(500)
    pg.click("#pb-keyence-anfuegen"); pg.wait_for_selector("[data-pbkeyence-wahl='m2']")
    pruefe(pg.is_disabled("#pb-keyence-hinzufuegen"), "Ohne Haken kein Hinzufügen")
    # Seit 1.1095.0 dieselbe Liste wie im Reiter: HOCO-Häkchen wählt alle der Gruppe
    pruefe(pg.locator("#pb-keyence-seite #keyence-berichte").count() == 1, "Ganze Keyence-Liste im Protokoll")
    pg.check(f"#pb-keyence-seite [data-keyence-wahl-hoco='{hoco}']")
    pruefe("2 anfügen" in pg.inner_text("#pb-keyence-hinzufuegen"), "Alle angehakt")
    pg.screenshot(path=os.path.join(BILD, "keyence-protokoll-mehrere.png"))
    pg.click("#pb-keyence-hinzufuegen"); pg.wait_for_selector("[data-pbkeyence='m2']"); pg.wait_for_timeout(500)
    k = pg.evaluate("TEST.daten.pruefprotokolle[0].kopf.keyence")
    pruefe(sorted(k or []) == ["m1", "m2"], "Im Protokoll beide auf einmal: %s" % k)
    # Seit 1.1189.0 nebeneinander zum Wischen: beide in einer Reihe, ‹ › blättert
    pg.wait_for_selector("#pb-keyence-reihe [data-pbkeyence='m1']")
    lage = pg.evaluate("""() => [...document.querySelectorAll('#pb-keyence-reihe > .pb-keyence__bericht')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; })""")
    pruefe(len(lage) == 2 and lage[0][1] == lage[1][1] and lage[1][0] > lage[0][0], "Berichte nebeneinander: %s" % lage)
    pruefe("1 von 2" in pg.inner_text("#pb-keyence-zaehler"), "Zähler 1 von 2")
    pg.locator("#pb-keyence-reihe").scroll_into_view_if_needed()
    pg.click("#pb-keyence-vor"); pg.wait_for_timeout(900)
    pruefe("2 von 2" in pg.inner_text("#pb-keyence-zaehler"), "› blättert zum zweiten")
    pruefe(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "Seite rollt nicht seitlich")
    pg.screenshot(path=os.path.join(BILD, "keyence-protokoll-reihe.png"))
    n0 = pg.evaluate("window.__blobs.length")
    pg.click("#pb-drucken"); pg.wait_for_function(f"window.__blobs.length > {n0}", timeout=20000); pg.wait_for_timeout(800)
    pruefe(seiten() == 3, "Protokoll drucken: beide Berichte kommen mit (%s Seiten)" % seiten())
    pruefe(not pf, "Keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
