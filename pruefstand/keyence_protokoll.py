# Keyence-Bericht einem Prüfprotokoll zuweisen (1.978.0, Wunsch Patrick
# 30. November 2026): sauberer Bericht als PDF, Zuweisen aus QS → Keyence
# Berichte, im Protokoll angefügt, beim Drucken je Bericht eine eigene Seite.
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
        ergebnis: 'Fehler', kopf: { 'Messgerät': 'KEYENCE IM Series(Hofer)' },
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

    # QS → Keyence Berichte: Bericht aufklappen, PDF, zuweisen
    pg.evaluate("location.hash='#qs'"); pg.wait_for_selector("[data-unter='qs/keyence']")
    pg.click("[data-unter='qs/keyence']"); pg.wait_for_selector(f"[data-keyence-hoco='{hoco}']")
    if pg.locator("[data-messbericht='m1']").count() == 0: pg.click(f"[data-keyence-hoco='{hoco}']")
    pg.click("[data-messbericht='m1']"); pg.wait_for_timeout(2500)
    pruefe(pg.evaluate("window.__blobs.length") >= 1, "Sauberer Bericht als PDF")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    # Knopf „Zu Prüfprotokoll …“ ist seit 1.1013.0 weg (Patrick 2. Dezember 2026);
    # angefügt wird im Prüfprotokoll selbst
    pruefe(pg.locator("[data-keyence-zuweisen]").count() == 0, "Kein Knopf „Zu Prüfprotokoll …“ mehr")
    pg.evaluate("TEST.daten.pruefprotokolle[0].kopf = { ...(TEST.daten.pruefprotokolle[0].kopf || {}), keyence: ['m1'] }")

    # Prüfberichte: Protokoll öffnen, Bericht ist angefügt, zweiten dazu
    # Seit 1.1024.0 keine Liste „Zuletzt bearbeitet“ mehr: Protokoll über die Suche (Strg + F) öffnen
    pg.click("[data-unter='qs/pruefberichte']"); pg.wait_for_selector("#pb-listen")
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(400); pg.keyboard.type("4711"); pg.wait_for_timeout(600)
    pg.keyboard.press("Enter"); pg.wait_for_selector("#pb-keyence [data-pbkeyence='m1']")
    # Seit 1.1030.0 fragt das Öffnen ohne visierte Prüfmasse zuerst nach
    pg.wait_for_timeout(600)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").last.click(); pg.wait_for_timeout(500)
    pruefe("KONZENTR" in pg.inner_text("#pb-keyence"), "Bericht im Protokoll sichtbar")
    pg.click("#pb-keyence-anfuegen"); pg.wait_for_selector("[data-pbkeyence-wahl='m2']")
    pruefe(pg.locator("[data-pbkeyence-wahl='m1']").count() == 0, "Schon angefügter steht nicht zur Wahl")
    pruefe("schon angefügt" in pg.inner_text("#pb-keyence-wahlleiste ~ ul, #pb-keyence .mess__liste"), "Angefügter als „schon angefügt“ markiert")
    pg.check("[data-pbkeyence-wahl='m2']"); pg.click("#pb-keyence-hinzufuegen"); pg.wait_for_selector("[data-pbkeyence='m2']")
    # Eine Eingabe danach darf die Zuweisung nicht überschreiben
    pg.locator(".pb-felder input").first.fill("4712"); pg.wait_for_timeout(1500)
    k = pg.evaluate("TEST.daten.pruefprotokolle[0].kopf.keyence")
    pruefe(k == ["m1", "m2"], "Beide angefügt, auch nach Eingabe: %s" % k)
    pg.locator("#pb-keyence").screenshot(path=os.path.join(BILD, "keyence-im-protokoll.png"))

    # Drucken: Protokoll + je Bericht eine Seite
    n0 = pg.evaluate("window.__blobs.length")
    pg.click("#pb-drucken"); pg.wait_for_function(f"window.__blobs.length > {n0}", timeout=20000); pg.wait_for_timeout(800)
    seiten = pg.evaluate("""async () => { const t = await window.__blobs[window.__blobs.length-1].text();
      return (t.match(/\\/Type\\s*\\/Page[^s]/g) || []).length; }""")
    pruefe(seiten == 3, "Drucken: Protokoll und zwei Berichte auf eigenen Seiten (%s Seiten)" % seiten)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)

    # Wegnehmen
    pg.click("[data-pbkeyence-weg='m1']"); pg.wait_for_timeout(500)
    k = pg.evaluate("TEST.daten.pruefprotokolle[0].kopf.keyence")
    pruefe(k == ["m2"], "Entfernen: %s" % k)
    pruefe(not pf, "Keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
