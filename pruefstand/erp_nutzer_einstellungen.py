# ERP-Nutzer ohne Admin (z. B. Ferrari, Gruppe Logistik): eigene Einstellungen,
# Spalten, Gewatec-Stand und Testdaten zurücksetzen (1.1137.0, Patrick 9. Dezember 2026)
import os, time; os.chdir(os.path.dirname(os.path.abspath(__file__)))
from pruefstand import server_starten, FAKE, CH, PORT
VOR = time.time() < 1797361200  # Testknopf nur bis 15.12.2026 20:00 (1.1251.1)
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
SAAT = """
TEST.daten.erp_partner = []; TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = [];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
TEST.daten.kalkulationen = []; TEST.daten.kalk_maschinen = []; TEST.erpAlle = true;
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0001', idx: 'X1', bezeichnung: 'Teil 1', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.app_config = (TEST.daten.app_config || []).concat([
  { schluessel: 'erp_gruppen', wert: JSON.stringify([{ id: 'g1', name: 'Logistik', rechte: { artikel: 'schreiben', auftrag: 'schreiben', stamm: 'schreiben', logistik: 'schreiben' } }]) },
  { schluessel: 'gewatec_abgleich', wert: JSON.stringify({ am: new Date().toISOString(), ok: true, zahlen: {} }) },
  { schluessel: 'erp_teststand', wert: JSON.stringify({ am: new Date().toISOString(), von: 'Patrick' }) }]);
const u = TEST.daten.profiles.find(x => x.id === 'u1'); u.role = 'mitarbeiter'; u.einstellungen = { erpSehen: true, erpGruppe: 'g1' };
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe in [(1440, 900), (390, 800)]:
        pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
        pf = []
        pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded")
        pg.wait_for_selector("[data-erp-held]"); pg.wait_for_timeout(1500)
        pruefe(pg.locator("[data-erp-gewatec]").count() == 1, "%d: Gewatec-Stand sichtbar" % breite)
        pruefe(pg.locator("[data-erp-teststand-knopf]").count() == (1 if VOR else 0), "%d: Testdaten zurücksetzen nur bis 20:00" % breite)
        pruefe("Testversion" not in pg.inner_text("[data-erp-held]"), "%d: kein Schild Testversion" % breite)
        pruefe(pg.locator("[data-erp-druckeinst-knopf]").count() == 1, "%d: Druckeinstellungen für alle (1.1210.0)" % breite)
        if breite == 1440: pg.screenshot(path="/tmp/erp-nutzer.png")
        # Teststand: zurücksetzen ja, merken nein
        if VOR:
          pg.click("[data-erp-teststand-knopf]"); pg.wait_for_selector("[data-erp-teststand]"); pg.wait_for_timeout(400)
          pruefe(pg.locator("[data-erp-teststand-merken]").count() == 0, "%d: Merken nur für Admins" % breite)
          pruefe(pg.locator("[data-erp-teststand-zurueck]").is_enabled(), "%d: Zurücksetzen bedienbar" % breite)
          pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        # Gewatec-Liste geht auf
        pg.click("[data-erp-gewatec]"); pg.wait_for_timeout(600)
        pruefe(pg.evaluate("document.querySelectorAll('.dialog, .gf, [role=dialog]').length") > 0, "%d: Gewatec-Liste geht auf" % breite)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        # Eigene Einstellungen aus der ERP-App
        pg.click("[data-erp-meine-einst]"); pg.wait_for_timeout(1000)
        pruefe(pg.locator("[data-erp-start]").count() == 1, "%d: Startfenster-Wahl erreichbar" % breite)
        pg.locator("[data-erp-bereich='logistik']").uncheck(); pg.wait_for_timeout(300)
        gesp = pg.evaluate("TEST.daten.profiles.find(x => x.id === 'u1').einstellungen") or {}
        pruefe("logistik" in str(gesp.get("erpReiterAus", "")), "%d: Bereich ausgeblendet gespeichert: %s" % (breite, gesp.get("erpReiterAus")))
        r = pg.evaluate("() => { const d = document.querySelector('.dialog--einstellungen').getBoundingClientRect(); return [d.left, d.right, innerWidth]; }")
        pruefe(r[0] >= -1 and r[1] <= r[2] + 1, "%d: Einstellungen passen auf den Bildschirm %s" % (breite, r))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        # Spalten
        pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(400)
        pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(600)
        pg.click("[data-spalten-knopf]"); pg.wait_for_selector("[data-spalten-fenster]")
        pg.locator("[data-spalte-eintrag='Bezeichnung'] input").click(); pg.wait_for_timeout(300)
        gesp = pg.evaluate("TEST.daten.profiles.find(x => x.id === 'u1').einstellungen") or {}
        pruefe(any(k.startswith("spalten.") for k in gesp), "%d: Spalten am Konto gespeichert" % breite)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        # Formular-Designer: Speichern auch ohne Admin (1.1210.0, nur nicht die Benutzerrechte)
        pg.click("[data-erp-stamm='formulare']"); pg.wait_for_timeout(1200)
        pruefe(pg.locator("#fd-speichern").count() == 1, "%d: Formulare speichern auch ohne Admin" % breite)
        pruefe(not pf, "%d: keine Seitenfehler %s" % (breite, pf[:2]))
        pg.context.close()
    br.close()
print("Fehler: " + ("keine" if not fehler else str(len(fehler))))
