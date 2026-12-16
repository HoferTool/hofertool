# Wareneingang ZA extern „Direkt zum nächsten ZA“ (1.1266.0, Patrick 16. Dezember 2026: „es kann aber sein, dass
# zwischen 2 externen arbeitsgängen nicht eingelagert wird … muss kein lagerplatz angewählt werden und es wird keine
# lagerbuchung gemacht“). Prüft: die Lagerart steht nur bei Bestellungen ZA extern zur Wahl, blendet den Lagerplatz
# aus, bucht nichts ins Lager, legt aber den Eingang an der Position ab (offen sinkt, Lieferplan zeigt ihn).
# Gegenprobe: normale Lagerart bucht wie bisher. Erfundene Daten.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT += """
TEST.daten.erp_partner.push({ id:'l2', art:'lieferant', nr:'70002', name:'Galvano AG', aktiv:true, daten:{} });
TEST.daten.erp_belege = [
  { id:'za1', typ:'bestellung', nr:'2026009001', partner_id:'l2', art:'einzel', status:'offen', datum:'2026-12-01', daten:{ fremdleistung:true } },
  { id:'za2', typ:'bestellung', nr:'2026009002', partner_id:'l2', art:'einzel', status:'offen', datum:'2026-12-02', daten:{ fremdleistung:true } } ];
TEST.daten.erp_positionen = [
  { id:'zp1', beleg_id:'za1', pos:10, artikel_id:'a1', menge:500, einheit:'Stk', termin:'2026-12-20', daten:{ idx:'B' } },
  { id:'zp2', beleg_id:'za2', pos:10, artikel_id:'a1', menge:100, einheit:'Stk', termin:'2026-12-21', daten:{ idx:'B' } } ];
"""
def tabelle(pg, t): return pg.evaluate("() => TEST.daten.%s" % t)
def we_oeffnen(pg, nr):
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='we-za']"); pg.wait_for_timeout(800)
    pg.locator("[data-logi-funktion='we-za'] tbody tr", has_text=nr).first.click()
    pg.wait_for_selector("[data-erp-wepos]"); pg.wait_for_timeout(300)

with sync_playwright() as p:
    br, pg, pf = start(p, True)
    bew0 = len(tabelle(pg, "erp_bewegungen"))
    we_oeffnen(pg, "2026009001")
    sel = pg.locator("[data-erp-wepos='10'] select[data-erp-feld='lart']")
    werte = sel.locator("option").evaluate_all("o => o.map(x => x.value)")
    pruefe("DIREKT" in werte, "Lagerart „Direkt zum nächsten ZA“ angeboten: %s" % werte)
    sel.select_option("DIREKT"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-erp-wepos='10'] [data-erp-feld='lplatz']").count() == 0, "kein Lagerplatz-Feld")
    pruefe(pg.locator("[data-erp-wepos='10'] [data-erp-direkt-za]").count() == 1, "Hinweis ohne Lagerbuchung")
    pg.locator("[data-erp-wepos='10'] [data-erp-feld='menge']").fill("300")
    pg.screenshot(path="/tmp/we-direkt.png")
    pg.click(".dialog [data-erp-ja]"); pg.wait_for_timeout(500)
    # 300 von 500: fragt nach dem Rest (1.1270.0), Teillieferung lässt 200 offen
    pruefe(pg.locator("[data-unterlieferung]").count() == 1, "fragt bei Unterlieferung nach dem Rest")
    pg.screenshot(path="/tmp/we-unter-frage.png")
    pg.click("[data-unter-teil]"); pg.wait_for_timeout(1200)
    pruefe(len(tabelle(pg, "erp_bewegungen")) == bew0, "keine Lagerbuchung")
    pruefe(not any(l["lagerart"] == "DIREKT" for l in tabelle(pg, "erp_lager")), "kein Lager „DIREKT“ angelegt")
    pos = [x for x in tabelle(pg, "erp_positionen") if x["id"] == "zp1"][0]
    e = (pos["daten"] or {}).get("eingaenge_rm") or []
    pruefe(len(e) == 1 and e[0]["menge"] == 300 and e[0]["direkt"] and e[0]["ls"] == "WE-2026009001-10", "Eingang an der Position: %s" % e)
    # Noch 200 offen in der Liste
    pg.wait_for_timeout(600)
    z = pg.locator("[data-logi-funktion='we-za'] tbody tr", has_text="2026009001")
    pruefe(z.count() == 1 and "200" in z.first.inner_text(), "offen sinkt auf 200: %s" % (z.first.inner_text() if z.count() else "weg"))
    # Noch einmal 50, diesmal Abschliessen: Position mit Unterlieferung erledigt, Bestellung abgeschlossen
    pg.locator("[data-logi-funktion='we-za'] tbody tr", has_text="2026009001").first.click()
    pg.wait_for_selector("[data-erp-wepos]"); pg.wait_for_timeout(300)
    sel = pg.locator("[data-erp-wepos='10'] [data-erp-feld='lart']")
    if sel.count(): sel.select_option("DIREKT"); pg.wait_for_timeout(200)
    pg.locator("[data-erp-wepos='10'] [data-erp-feld='menge']").fill("50")
    pg.click(".dialog [data-erp-ja]"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-unterlieferung]").count() == 1, "fragt wieder (50 von 200)")
    pg.click("[data-unter-ab]"); pg.wait_for_timeout(1500)
    pos = [x for x in tabelle(pg, "erp_positionen") if x["id"] == "zp1"][0]
    pruefe(bool((pos["daten"] or {}).get("erledigt_unter")), "Position mit Unterlieferung abgeschlossen")
    bz = [x for x in tabelle(pg, "erp_belege") if x["id"] == "za1"][0]
    pruefe(bz["status"] == "abgeschlossen", "Bestellung abgeschlossen: %s" % bz["status"])
    pruefe(len((pos["daten"] or {}).get("eingaenge_rm") or []) == 2, "Eingang 50 trotzdem gebucht")
    pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-logi-funktion='we-za'] tbody tr", has_text="2026009001").count() == 0, "nicht mehr in der offenen Liste")
    # Gegenprobe: normale Lagerart braucht Lagerplatz und bucht
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    we_oeffnen(pg, "2026009002")
    pg.locator("[data-erp-wepos='10'] [data-erp-feld='lplatz']").fill("R3")
    pg.click(".dialog [data-erp-ja]"); pg.wait_for_timeout(1200)
    neu = [b for b in tabelle(pg, "erp_bewegungen") if b.get("position_id") == "zp2"]
    pruefe(len(neu) == 1 and neu[0]["menge"] == 100 and neu[0]["art"] == "eingang", "FL bucht wie bisher: %s" % neu)
    pg.context.close(); br.close()
pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
