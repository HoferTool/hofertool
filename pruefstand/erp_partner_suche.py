# Prüft die Textsuche für Kunde/Lieferant im Belegkopf (seit 1.1226.0):
# Tippen filtert nach Nr., Name oder Ort, Enter/Klick wählt, Escape schliesst nur die Liste
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = [
  { id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} },
  { id: 'l1', art: 'lieferant', nr: '70001', name: 'Stahl AG', aktiv: true, daten: { adresse: { ort: 'Gerlafingen' } } },
  { id: 'l2', art: 'lieferant', nr: '70002', name: 'Härterei Meier', aktiv: true, daten: { adresse: { ort: 'Biel' } } },
  { id: 'l3', art: 'lieferant', nr: '70003', name: 'Finish Oberflächen AG', aktiv: true, daten: {} },
  { id: 'l4', art: 'lieferant', nr: '70004', name: 'Alt AG', aktiv: false, daten: {} } ];
TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_artikel = [];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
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
    feld = f.locator("input[data-erp-feld='partner_id']")
    pruefe(feld.count() == 1 and f.locator("select[data-erp-feld='partner_id']").count() == 0, "Lieferant ist ein Textfeld")
    feld.click(); pg.wait_for_timeout(200)
    ids = lambda: f.locator("[data-partner-id]").evaluate_all("l => l.map(x => x.dataset.partnerId)")
    pruefe(ids() == ["l1", "l2", "l3"], "Leeres Feld zeigt alle aktiven Lieferanten: %s" % ids())
    feld.press_sequentially("härt"); pg.wait_for_timeout(200)
    pruefe(ids() == ["l2"], "Tippen „härt“ findet Härterei: %s" % ids())
    pg.screenshot(path="/tmp/partner-suche.png", clip={"x": 0, "y": 0, "width": 1440, "height": 500})
    feld.press("Enter"); pg.wait_for_timeout(200)
    pruefe(feld.input_value() == "70002 Härterei Meier", "Enter wählt: %s" % feld.input_value())
    pruefe(f.locator("[data-partner-id]").count() == 0, "Liste zu nach Wahl")
    feld.click(); feld.press("Control+a"); feld.press_sequentially("gerla"); pg.wait_for_timeout(200)
    pruefe(ids() == ["l1"], "Suche nach Ort: %s" % ids())
    feld.press("Escape"); pg.wait_for_timeout(300)
    pruefe(f.count() == 1 and f.is_visible(), "Escape schliesst nur die Liste, nicht das Fenster")
    pg.screenshot(path="/tmp/nach-esc.png")
    pruefe(feld.input_value() == "70002 Härterei Meier", "Escape lässt den bisherigen Lieferanten: %s" % feld.input_value())
    feld.click(); feld.press("Control+a"); feld.press_sequentially("70003"); pg.wait_for_timeout(200)
    f.locator("[data-partner-id='l3']").click(); pg.wait_for_timeout(200)
    pruefe(feld.input_value() == "70003 Finish Oberflächen AG", "Klick wählt: %s" % feld.input_value())
    pg.evaluate("document.body.classList.add('dunkel')"); feld.click(); pg.wait_for_timeout(200)
    hg = f.locator(".erp-partner-suche__liste").evaluate("e => getComputedStyle(e).backgroundColor")
    pruefe(hg != "rgb(255, 255, 255)", "Dunkler Modus: Liste dunkel (%s)" % hg)
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
