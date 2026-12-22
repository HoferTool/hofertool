# Ident-Nr. Kunde im ERP-Artikel: auch die aus dem Gewatec übernommene Nummer steht im Feld, wie in der
# Auftragsliste (1.1317.2, Patrick 22. Dezember 2026: „warum steht die kunden artikel nr im artikel nicht drin?“).
# Erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10999', name: 'Muster AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [
  { id: 'a-gw', art: 'hofer', nr: '10999-0001', kunde_id: 'k1', bezeichnung: 'Testbolzen', aktiv: true,
    daten: { gewatec: { IdentNr: 'ID 7770001' }, ident: 'Z-111' }, arbeitsplan: [] },
  { id: 'a-hand', art: 'hofer', nr: '10999-0002', kunde_id: 'k1', bezeichnung: 'Testhuelse', aktiv: true,
    daten: { kunden_nr: 'HAND-5', gewatec: { IdentNr: 'ID 7770002' } }, arbeitsplan: [] }];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp/artikel", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.locator("input.erp-suche").first.fill("10999"); pg.wait_for_timeout(400)
    liste = pg.locator("[data-erp-art-kundennr]").all_inner_texts()
    pruefe("ID 7770001" in liste, "Liste zeigt Gewatec-Nummer: %s" % liste)
    pruefe("HAND-5" in liste, "Liste zeigt Nummer von Hand")
    for zid, soll in [("a-gw", "ID 7770001"), ("a-hand", "HAND-5")]:
        pg.locator(f"[data-erp-zeile='{zid}']").first.click(); pg.wait_for_selector("[data-erp-artfenster]"); pg.wait_for_timeout(600)
        f = pg.locator("[data-erp-artfenster] [data-erp-feld='kunden_nr'] input, [data-erp-artfenster] input[data-erp-feld='kunden_nr']").first
        wert = f.input_value() if f.count() else "(kein Feld)"
        pruefe(wert == soll, f"{zid}: Feld Ident-Nr. Kunde = {wert!r}, soll {soll!r}")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
