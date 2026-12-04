# FA im Pad Mode (seit 1.1066.0, Wunsch Patrick 4. Dezember 2026: „im pad mode muss ein button
# hin fa druck/anzeigen“): Knopf „FA“ oben an der Maschine, öffnet dieselbe Vorschau wie
# „FA drucken“ im Auftragsfenster; nicht für Externe, ohne FA Nr. kein Knopf
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ TEST.daten.jobs.forEach((j) => { j.fa_nr = '2026008700'; });
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', kunde_id: 'k1', aktiv: true, daten: {} }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008700', status: 'offen', partner_id: 'k1', daten: {
  ap: [{ pos: 10, bez: 'Drehen', maschine: '124', cnc: '4711' }, { pos: 20, bez: 'Härten', maschine: 'Härterei X', extern: true }] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 1000, einheit: 'Stk', daten: { idx: 'B' } }]; })();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def seite(br, b, h, mobil=False):
    pg = br.new_context(viewport={"width": b, "height": h}, has_touch=mobil, is_mobile=mobil).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    pg.evaluate("location.hash='#dashboard'"); pg.wait_for_timeout(700)
    pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_selector("#pad [data-padwo='parks']")
    pg.click("#pad [data-padwo='parks']"); pg.wait_for_selector("#pad [data-park]")
    pg.locator("#pad [data-park]").first.click(); pg.wait_for_timeout(800)
    if pg.locator("#pad [data-padtyp]").count(): pg.locator("#pad [data-padtyp]").first.click(); pg.wait_for_timeout(800)
    pg.locator("#pad .pad-kachel--maschine").filter(has_not_text="kein Auftrag").first.click()
    pg.wait_for_selector("#pad .pad-stk-zahl"); pg.wait_for_timeout(1500)
    return pg
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for name, b, h, mobil in [("ipad-hoch", 820, 1180, True), ("ipad-quer", 1180, 820, True), ("handy", 390, 844, True), ("pc", 1600, 950, False)]:
        pg = seite(br, b, h, mobil)
        k = pg.locator("#pad [data-padfa]")
        pruefe(name + ": Knopf FA da", k.count() == 1 and k.is_visible())
        if k.count():
            bb = k.bounding_box()
            pruefe(name + ": Knopf im Bild", bb and bb["x"] >= 0 and bb["x"] + bb["width"] <= b + 1)
        pruefe(name + ": kein seitliches Rollen", pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
        pg.screenshot(path=f"/tmp/fa-pad-{name}.png")
        k.click(); pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000); pg.wait_for_timeout(1200)
        pruefe(name + ": Vorschau offen", pg.locator("[data-erp-vorschau]").count() == 1)
        pg.screenshot(path=f"/tmp/fa-pad-{name}-vorschau.png")
        pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(400)
        pruefe(name + ": zurück im Pad", pg.locator("#pad [data-padfa]").count() == 1 and pg.locator("[data-erp-vorschau]").count() == 0)
        pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
