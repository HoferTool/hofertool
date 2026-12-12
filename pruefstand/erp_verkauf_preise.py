# Artikel, Reiter Verkauf: bisherige Preise aus Aufträgen (1.1163.0, Wunsch Patrick
# 10. Dezember 2026: „führe dort alle staffelmengen mit bisherigen preisen aus den
# aufträgen chronologisch auf“). Echte und Gewatec-Aufträge, älteste zuerst,
# Gewatec-Rechnungen und schon übernommene Aufträge nicht.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT = SAAT + """
TEST.daten.erp_belege = [{ id:'au1', typ:'auftrag', nr:'2026000050', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-20', daten:{} }];
TEST.daten.erp_positionen = [{ id:'ap1', beleg_id:'au1', pos:1, artikel_id:'a1', menge:2000, einheit:'Stk', preis:95, daten:{ pe:100 } }];
TEST.daten.erp_belege_gewatec = [
 { gw_key:'AU7', typ:'auftrag', nr:'2019000007', datum:'2019-05-02', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:500, einheit:'Stk', preis:1.80, preis_pro:1, betrag:900, erledigt:true, charge:'', bezug:'', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'AU3', typ:'auftrag', nr:'2017000003', datum:'2017-02-10', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:1000, einheit:'Stk', preis:150, preis_pro:100, betrag:1500, erledigt:true, charge:'', bezug:'', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'AU50', typ:'auftrag', nr:'2026000050', datum:'2026-11-20', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:2000, einheit:'Stk', preis:95, preis_pro:100, betrag:1900, erledigt:false, charge:'', bezug:'', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'RE5', typ:'rechnung', nr:'2017000044', datum:'2017-03-01', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:1000, einheit:'Stk', preis:150, preis_pro:100, betrag:1500, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} } ];
"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='stamm']")
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='a1']").click(); pg.wait_for_selector("[data-erp-artfenster]")
    pg.click("[data-erp-artfenster] [data-gf-reiter='verkauf']"); pg.wait_for_timeout(1000)
    zeilen = pg.locator("[data-erp-auftragspreise] tbody tr")
    texte = [zeilen.nth(i).inner_text().replace("\n", " | ").replace("\t", " | ") for i in range(zeilen.count())]
    pruefe(len(texte) == 3, "drei Auftragspositionen (ohne Rechnung, ohne Doppel): %s" % texte)
    # seit 1.1190.1 neueste zuerst (Patrick 12. Dezember 2026)
    pruefe(len(texte) == 3 and "2026000050" in texte[0] and "2019000007" in texte[1] and "2017000003" in texte[2], "chronologisch, neueste zuerst")
    pruefe(len(texte) == 3 and "150.00" in texte[2] and "100 Stk" in texte[2] and "1.5000" in texte[2], "Preis mit Preiseinheit und je Stk: %s" % (texte[2:]))
    pruefe(len(texte) == 3 and "Gewatec" in texte[2] and "HoferTool" in texte[0], "Herkunft angegeben")
    # Datumskopf: über Jahre hinweg richtig (vorher galt jedes Jahr als 2020)
    def reihe():
        return [zeilen.nth(i).inner_text()[:10] for i in range(zeilen.count())]
    kopf = pg.locator("[data-erp-auftragspreise] thead th[data-erp-sort='0']")
    kopf.click(); pg.wait_for_timeout(200); auf = reihe()
    kopf.click(); pg.wait_for_timeout(200); ab = reihe()
    jahr = lambda t: t[6:10] + t[3:5] + t[0:2]
    pruefe(len(auf) == 3 and [jahr(t) for t in auf] == sorted(jahr(t) for t in auf), "Datum aufsteigend: %s" % auf)
    pruefe(ab == auf[::-1], "Datum absteigend: %s" % ab)
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
