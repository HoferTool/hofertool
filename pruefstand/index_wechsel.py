# Indexwechsel: Fenster stellt offene Aufträge, Bestellungen, FAs und Lager auf den neuen Index um,
# jede Zeile einzeln anhakbar, erledigte Belege bleiben (1.1222.0, Patrick 13. Dezember 2026).
import os, json; os.chdir(os.path.dirname(os.path.abspath(__file__)))
src = open("erp_test.py").read().split("def oben(pg)")[0]
src = src.replace('TEST.erpAlle = true;', """TEST.erpAlle = true;
TEST.daten.erp_artikel = TEST.daten.erp_artikel.filter(a => a.id !== 'a0');
TEST.daten.erp_lager.push({ id: 'lg2', lagerart: 'FL', platz: 'D-10' });
TEST.daten.erp_belege = [
  { id: 'au1', typ: 'auftrag', nr: '20260001', datum: '2026-12-01', partner_id: 'k1', status: 'offen', daten: {} },
  { id: 'au2', typ: 'auftrag', nr: '20260002', datum: '2026-11-01', partner_id: 'k1', status: 'abgeschlossen', daten: {} },
  { id: 'be1', typ: 'bestellung', nr: '20260001', datum: '2026-12-02', partner_id: 'l1', status: 'offen', daten: {} },
  { id: 'fa1', typ: 'fertigung', nr: '20260001', datum: '2026-12-03', partner_id: 'k1', status: 'offen', daten: {} } ];
TEST.daten.erp_positionen = [
  { id: 'p1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 100, daten: {} },
  { id: 'p2', beleg_id: 'au1', pos: 2, artikel_id: 'a1', menge: 50, daten: { idx: 'B' } },
  { id: 'p3', beleg_id: 'au2', pos: 1, artikel_id: 'a1', menge: 10, daten: {} },
  { id: 'p4', beleg_id: 'be1', pos: 1, artikel_id: 'a1', menge: 20, daten: { idx: 'B' } },
  { id: 'p5', beleg_id: 'fa1', pos: 1, artikel_id: 'a1', menge: 100, daten: { idx: 'B' } },
  { id: 'p6', beleg_id: 'au1', pos: 3, artikel_id: 'a1', menge: 5, daten: { idx: 'A' } } ];
TEST.daten.erp_bewegungen = [{ id: 'bw1', artikel_id: 'a1', charge: '20260001', lager_id: 'lg2', menge: 200, art: 'fertig', idx: 'B', am: '2026-12-05T08:00:00Z' }];""")
exec(src)
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-held]", timeout=15000); pg.wait_for_timeout(1200)
    pg.click("[data-erp-reiter='artikel']"); pg.wait_for_timeout(800)
    pg.locator(".erp-idx-knopf").first.click(); pg.wait_for_timeout(600)
    pg.locator(".dialog-huelle input").first.fill("C")
    pg.click(".dialog-huelle [data-ja]"); pg.wait_for_timeout(2500)
    f = pg.locator("[data-erp-indexwechsel]")
    pruefe(f.count() == 1, "Fenster offen")
    for t, n in [("auftrag", 2), ("bestellung", 1), ("fertigung", 1), ("lager", 1)]:
        pruefe(f.locator(f"[data-idx-teil='{t}'] tbody tr").count() == n, f"{t}: {n} Zeilen")
    pruefe(f.locator("[data-erp-zeile='p3']").count() == 0, "erledigter Auftrag nicht dabei")
    pruefe(f.locator("[data-erp-zeile='p6']").count() == 0, "anderer Index nicht dabei")
    pruefe(f.locator("input[type=checkbox]:checked").count() == 5, "alle angehakt")
    f.locator("[data-erp-zeile='p2']").click(); pg.wait_for_timeout(200)
    pruefe(f.locator("input[type=checkbox]:checked").count() == 4, "eine Zeile abgewählt")
    pg.screenshot(path="/tmp/indexwechsel.png")
    f.locator("[data-idx-los]").click(); pg.wait_for_timeout(2500)
    pruefe(pg.locator("[data-erp-indexwechsel]").count() == 0, "Fenster zu")
    pos = {x["id"]: (x.get("daten") or {}).get("idx") for x in pg.evaluate("TEST.daten.erp_positionen")}
    pruefe(pos == {"p1": "C", "p2": "B", "p3": "B", "p4": "C", "p5": "C", "p6": "A"}, f"Positionen {pos}")
    bw = pg.evaluate("TEST.daten.erp_bewegungen")
    summe = {}
    for b in bw: summe[b.get("idx")] = summe.get(b.get("idx"), 0) + b["menge"]
    pruefe(summe.get("B") == 0 and summe.get("C") == 200, f"Lager umgebucht {summe}")
    art = pg.evaluate("TEST.daten.erp_artikel.find(a => a.id === 'a1')")
    pruefe(art["idx"] == "C", "Artikel hat Index C")
    br.close()
pruefe(not pf, "keine Seitenfehler: %s" % pf[:3])
print("Fehler:", "keine" if not fehler else fehler)
