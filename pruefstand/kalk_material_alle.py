# Kalkulation: die Materialauswahl (Werkst.-Nr. und Materialbezeichnung) zeigt
# alle passenden Rohmaterial-Artikel, nach Nr. sortiert (1.1182.1, Patrick
# 11. Dezember 2026: „in der liste werden nicht alle artikel angezeigt, nur ein paar“).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };
TEST.daten.kalk_maschinen = [{ id: 'm1', name: 'SW-20', sort: 1, daten: { modus: 'hand', fix: '50', var: '20', ruest: '60' } }];
TEST.daten.erp_artikel = [];
const dm = [40, 3, 16, 8, 26, 5, 13, 33, 10, 6, 20, 12, 7, 4, 30, 14, 11, 9, 18, 22, 25];
dm.forEach((d, i) => TEST.daten.erp_artikel.push({ id: 'r' + i, art: 'rohmaterial', aktiv: true,
  nr: 'X10CrNiS18-9 rd ' + String(d).padStart(3, '0') + ' mm h9', bezeichnung: 'X10CrNiS18-9 rd ' + String(d).padStart(3, '0') + ' mm h9',
  daten: { gewatec: { IdentNr: '1.4305' } } }));
TEST.daten.erp_artikel.push({ id: 'rx', art: 'rohmaterial', aktiv: true, nr: 'CuZn39Pb3 rd 010 mm h9', bezeichnung: 'CuZn39Pb3 rd 010 mm h9', daten: { gewatec: { IdentNr: '2.0401' } } });
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 1000}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-neu"); pg.wait_for_timeout(800)
    pg.click("#kalk-neu"); pg.wait_for_selector("#kalk-artikel"); pg.wait_for_timeout(1200)
    pg.locator("[data-kalk-reiter='material']").click(); pg.wait_for_selector("#kalk-matnr")
    pg.click("#kalk-matnr"); pg.fill("#kalk-matnr", "1.4305"); pg.wait_for_timeout(500)
    z = pg.locator("[data-kalk-wahl='kalk-matnr'] .kalk-wahl__zeile b").all_inner_texts()
    pruefe(len(z) == 21, "Werkst.-Nr. 1.4305 zeigt alle 21 (vorher 12): %d" % len(z))
    pruefe(len(z) > 2 and "rd 003" in z[0] and "rd 040" in z[-1], "nach Nr. sortiert: %s … %s" % (z[0] if z else "", z[-1] if z else ""))
    pg.fill("#kalk-matnr", "1.4305 20"); pg.wait_for_timeout(500)
    z3 = pg.locator("[data-kalk-wahl='kalk-matnr'] .kalk-wahl__zeile b").all_inner_texts()
    pruefe(len(z3) == 1 and "rd 020" in z3[0], "„1.4305 20“ findet nur 1.4305 mit 20 im Text: %s" % z3)
    pg.click("#kalk-mat"); pg.fill("#kalk-mat", "X10CrNiS"); pg.wait_for_timeout(500)
    z2 = pg.locator("[data-kalk-wahl='kalk-mat'] .kalk-wahl__zeile").count()
    pruefe(z2 == 21, "Materialbezeichnung zeigt alle 21 (vorher 8): %d" % z2)
    pruefe(not pf, "keine Seitenfehler %s" % pf[:2])
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
