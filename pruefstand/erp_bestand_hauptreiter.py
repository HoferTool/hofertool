# Lagerbestand kurz im Hauptreiter des Artikels (1.1067.0, Wunsch Patrick
# 4. Dezember 2026: „zeig mir im artikel den lagerbestand schon im hauptreiter an“)
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("ARTFELD = []")[0]); ARTFELD = []
SAAT += """
TEST.daten.erp_lager.push({ id: 'lg2', lagerart: 'FL', platz: 'B2', bezeichnung: 'Regal B' });
TEST.daten.erp_bewegungen.push({ id: 'bw1', artikel_id: 'a0', charge: 'ALT-B', lager_id: 'lg2', menge: 120, art: 'korrektur', am: '2026-11-02T08:00:00Z' });
"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-reiter='stamm']")
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(200)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='a0']").first.click(); pg.wait_for_selector("[data-erp-artfenster]"); pg.wait_for_timeout(800)
    k = pg.locator("[data-erp-bestand-kurz]")
    pruefe(k.count() == 1, "Lagerbestand im Hauptreiter da")
    t = k.inner_text() if k.count() else ""
    print(repr(t))
    pruefe("620" in t, "Total 620")
    pruefe("A1" in t and "500" in t and "B2" in t and "120" in t, "je Lagerplatz")
    if os.environ.get("BILD"): pg.screenshot(path=os.environ["BILD"])
    k.click(); pg.wait_for_timeout(300)
    pruefe(pg.locator("text=Bestandesübersicht").count() > 0, "Antippen führt zum Reiter Lager")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='a1']").first.click(); pg.wait_for_selector("[data-erp-artfenster]"); pg.wait_for_timeout(800)
    t = pg.locator("[data-erp-bestand-kurz]").inner_text()
    pruefe("Kein Bestand" in t, "ohne Bestand: Kein Bestand")
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
