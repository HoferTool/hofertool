# Alte Gewatec-Belege als Verlauf (1.958.0, Wunsch Patrick 28. November 2026:
# „ich brauche auch einen bezug zu den bestellungen … zeit zum alle bewegungsdaten holen“).
# Prüft: Bestellliste zeigt alte Bestellungen, Fenster mit Wareneingängen,
# Artikel-Reiter Belege und Gewatec-Angaben beim Rohmaterial, Partner-Reiter,
# bereits echte Belege nicht doppelt.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT = SAAT.replace("daten: {} } ];\nTEST.daten.erp_belege", "daten: { werkstoff: '1.4305', gruppe: 'NIRO', gewatec: { ErstellungsDatum: '2015-12-14 00:00:00' } } } ];\nTEST.daten.erp_belege") + """
TEST.daten.erp_belege = [{ id:'be1', typ:'bestellung', nr:'2026008771', partner_id:'l1', art:'einzel', status:'offen', datum:'2026-11-20', daten:{} }];
TEST.daten.erp_positionen = [{ id:'bp1', beleg_id:'be1', pos:1, artikel_id:'r1', menge:100, einheit:'kg', preis:2, daten:{} }];
TEST.daten.erp_belege_gewatec = [
 { gw_key:'BE33', typ:'bestellung', nr:'2016000005', datum:'2016-01-08', partner_id:'l1', partner:'Stahl AG', artikel_id:'r1', artikelcode:'X8CrNiS18-9 rd 12',
   text:'X8CrNiS18-9 rd 12', menge:100, einheit:'kg', preis:1.44, preis_pro:1, betrag:144, erledigt:true, charge:'109 / 10706-0009', bezug:'', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'WE1-a', typ:'wareneingang', nr:'2016000005', datum:'2016-01-15', partner_id:'l1', partner:'Stahl AG', artikel_id:'r1', artikelcode:'X8CrNiS18-9 rd 12',
   text:'X8CrNiS18-9 rd 12', menge:98.5, einheit:'kg', preis:1.44, preis_pro:1, betrag:141.84, erledigt:null, charge:'', bezug:'2016000005', ihre_nr:'LS4711', daten:{} },
 { gw_key:'BE9055', typ:'bestellung', nr:'2026008771', datum:'2026-11-20', partner_id:'l1', partner:'Stahl AG', artikel_id:'r1', artikelcode:'X8CrNiS18-9 rd 12',
   text:'', menge:100, einheit:'kg', preis:2, preis_pro:1, betrag:200, erledigt:false, charge:'', bezug:'', ihre_nr:'', daten:{} },
 { gw_key:'RE5', typ:'rechnung', nr:'2017000044', datum:'2017-03-01', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:1000, einheit:'Stk', preis:150, preis_pro:100, betrag:1500, erledigt:null, charge:'', bezug:'2017000100', ihre_nr:'4500', daten:{} } ];
"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='bestellung']")
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-erp-gw-haken='bestellung'] input").is_checked(), "Bestellungen: Gewatec-Verlauf von Anfang an an")
    gw = pg.locator("tr.erp-gewatec")
    pruefe(gw.count() == 1 and "2016000005" in gw.first.inner_text(), "alte Bestellung steht in der Liste: %d" % gw.count())
    pruefe(pg.locator("tr.erp-gewatec", has_text="2026008771").count() == 0, "schon übernommene Bestellung nicht doppelt")
    pruefe("144.00" in gw.first.inner_text() and "erledigt" in gw.first.inner_text(), "Betrag und Stand: %s" % gw.first.inner_text().replace("\n", " | "))
    pg.click("[data-erp-be-art='roh'] input"); pg.wait_for_timeout(300)
    pruefe(pg.locator("tr.erp-gewatec").count() == 0, "Häkchen Rohmaterial filtert auch alte Bestellungen")
    pg.click("[data-erp-be-art='roh'] input"); pg.wait_for_timeout(300)
    # Fenster mit Wareneingang
    pg.locator("tr.erp-gewatec").first.click(); pg.wait_for_selector("[data-erp-gw-beleg]"); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-gw-beleg]")
    pruefe("Bestellung 2016000005" in t and "Stahl AG" in t and "109 / 10706-0009" in t, "Fenster zeigt Kopf und Position")
    pruefe("Wareneingänge" in t and "LS LS4711" in t and "98.5" in t, "Fenster zeigt die Wareneingänge zur Bestellung")
    pg.click("[data-erp-gw-beleg] .gf-zu"); pg.wait_for_timeout(300)
    # Häkchen aus wird gemerkt
    pg.click("[data-erp-gw-haken='bestellung'] input"); pg.wait_for_timeout(300)
    pruefe(pg.locator("tr.erp-gewatec").count() == 0, "Häkchen aus blendet den Verlauf aus")
    pg.click("[data-erp-gw-haken='bestellung'] input"); pg.wait_for_timeout(300)
    # Rohmaterial-Artikel: Gewatec-Angaben und Reiter Belege
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-artart='rohmaterial']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='r1']").click(); pg.wait_for_selector("[data-erp-artfenster]")
    t = pg.inner_text("[data-erp-art-gewatec]")
    pruefe("1.4305" in t and "NIRO" in t and "14.12.2015" in t, "Gewatec-Angaben beim Rohmaterial: %s" % t.replace("\n", " | "))
    pg.click("[data-erp-artfenster] [data-gf-reiter='belege']"); pg.wait_for_timeout(800)
    t = pg.inner_text("[data-erp-artfenster] .gf-inhalt")
    pruefe("2016000005" in t and "Wareneingang" in t and "2026008771" in t, "Reiter Belege: echte und alte Belege")
    pruefe(pg.locator("[data-erp-artfenster] tr.erp-gewatec").count() == 2, "zwei Gewatec-Zeilen (Bestellung, Wareneingang)")
    pg.click("[data-erp-gw-haken='artikel'] input"); pg.wait_for_timeout(300)
    pg.click("[data-erp-alle-bestellungen]"); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-erp-artfenster] tr.erp-gewatec").count() == 2 and pg.locator("[data-erp-artfenster] tr", has_text="2026008771").count() == 1,
           "Knopf Alle Bestellungen: alt und neu, auch wenn der Verlauf aus war")
    pg.click("[data-erp-artfenster] .gf-zu"); pg.wait_for_timeout(300)
    # Kunde: Rechnung aus dem Gewatec
    pg.click("[data-erp-stamm='kunde']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='k1']").click(); pg.wait_for_timeout(600)
    pg.click("[data-gf-reiter='belege']"); pg.wait_for_timeout(800)
    zeile = pg.locator("tr.erp-gewatec", has_text="2017000044")
    pruefe(zeile.count() == 1 and "1'500.00" in zeile.first.inner_text(), "Kunde zeigt alte Rechnung mit Betrag")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
