# Artikelsuche in der Bestellung nur mit Rohmaterial (seit 1.1231.0): bei Bestellart Rohmaterial
# oder bei einem Lieferanten, bei dem bisher nur Rohmaterial bestellt wurde; „nur Rohmaterial ✕“ hebt auf.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = [
  { id: 'l1', art: 'lieferant', nr: '70001', name: 'Stahl AG', aktiv: true, daten: {} },
  { id: 'l2', art: 'lieferant', nr: '70002', name: 'Galvanik AG', aktiv: true, daten: {} },
  { id: 'l3', art: 'lieferant', nr: '70003', name: 'Neu AG', aktiv: true, daten: {} } ];
TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bewegungen = [];
TEST.daten.erp_artikel = [
  { id: 'r1', art: 'rohmaterial', nr: 'ETG100 rd 12', idx: '', bezeichnung: 'ETG100 rd 12', einheit: 'kg', aktiv: true, daten: {} },
  { id: 'h1', art: 'hofer', nr: '10001-0001', idx: 'A', bezeichnung: 'Bolzen', einheit: 'Stk', aktiv: true, daten: {} } ];
TEST.daten.erp_belege = [
  { id: 'b1', typ: 'bestellung', nr: '2026000001', status: 'offen', partner_id: 'l1', datum: '2026-12-01', daten: {} },
  { id: 'b2', typ: 'bestellung', nr: '2026000002', status: 'offen', partner_id: 'l2', datum: '2026-12-01', daten: {} } ];
TEST.daten.erp_positionen = [
  { id: 'p1', beleg_id: 'b1', pos: 1, artikel_id: 'r1', menge: 100, einheit: 'kg', daten: {} },
  { id: 'p2', beleg_id: 'b2', pos: 1, artikel_id: 'h1', menge: 10, einheit: 'Stk', daten: {} } ];
TEST.erpAlle = true;
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(2000)
    pg.click("[data-erp-reiter='bestellung']"); pg.click("[data-erp-neu='bestellung']")
    f = pg.locator("[data-erp-beleg]").last; f.wait_for()
    if f.locator("input[data-erp-feld='artikel']").count() == 0:
        f.locator("button:has-text('+ Position')").first.click(); pg.wait_for_timeout(200)
    vor = lambda: f.locator(".erp-feld--artnr datalist option").evaluate_all("l => l.map(x => x.value.split(' ')[0])")
    schalter = f.locator("[data-erp-roh-filter]")
    def lieferant(text, pid):
        feld = f.locator("input[data-erp-feld='partner_id']")
        feld.click(); feld.press("Control+a"); feld.press_sequentially(text); pg.wait_for_timeout(200)
        f.locator("[data-partner-id='%s']" % pid).click(); pg.wait_for_timeout(300)
    pruefe(sorted(vor()) == ["10001-0001", "ETG100"] and schalter.count() == 0, "ohne Lieferant alle Artikel: %s" % vor())
    lieferant("stahl", "l1")
    pruefe(vor() == ["ETG100"] and schalter.get_attribute("data-erp-roh-filter") == "an", "Rohmaterial-Lieferant: nur Rohmaterial: %s" % vor())
    pg.screenshot(path="/tmp/roh-filter.png", clip={"x": 0, "y": 0, "width": 1440, "height": 600})
    schalter.click(); pg.wait_for_timeout(200)
    pruefe(len(vor()) == 2 and schalter.get_attribute("data-erp-roh-filter") == "aus", "Schalter zeigt alle: %s" % vor())
    pruefe(f.count() == 1, "Fenster bleibt offen")
    schalter.click(); pg.wait_for_timeout(200)
    pruefe(vor() == ["ETG100"], "Schalter wieder auf nur Rohmaterial")
    lieferant("galv", "l2")
    pruefe(len(vor()) == 2 and schalter.count() == 0, "Galvanik-Lieferant: alle Artikel: %s" % vor())
    f.locator("select[data-erp-feld='bestellart']").select_option("rohmaterial"); pg.wait_for_timeout(200)
    pruefe(vor() == ["ETG100"], "Bestellart Rohmaterial: nur Rohmaterial: %s" % vor())
    lieferant("neu", "l3"); f.locator("select[data-erp-feld='bestellart']").select_option("za"); pg.wait_for_timeout(200)
    pruefe(len(vor()) == 2, "Bestellart ZA: alle Artikel")
    pg.evaluate("document.body.classList.add('dunkel')"); f.locator("select[data-erp-feld='bestellart']").select_option("rohmaterial"); pg.wait_for_timeout(200)
    pg.screenshot(path="/tmp/roh-filter-dunkel.png", clip={"x": 0, "y": 0, "width": 1440, "height": 600})
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
