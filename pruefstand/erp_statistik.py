# Test ERP → Statistik (1.959.0, Wunsch Patrick 28. November 2026): Auftrags- und
# Bestelljournal mit Filtern und Summen, Umsatzentwicklung je Monat mit Budget,
# Fibu nicht mehr als Hauptreiter, sondern unter Rechnungen.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT = SAAT + """
TEST.daten.erp_belege = [
 { id:'au1', typ:'auftrag', nr:'2026007001', partner_id:'k1', art:'rahmen', status:'offen', datum:'2026-01-10', daten:{ ihre_nr:'4500' } },
 { id:'au2', typ:'auftrag', nr:'2026007002', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-03-01', daten:{} },
 { id:'ls1', typ:'lieferschein', nr:'2026015001', partner_id:'k1', art:'einzel', status:'abgeschlossen', datum:'2026-02-05', daten:{} },
 { id:'ls2', typ:'lieferschein', nr:'2026015002', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-20', daten:{} },
 { id:'ls3', typ:'lieferschein', nr:'15627', partner_id:'k1', art:'einzel', status:'abgeschlossen', datum:'2026-10-27', daten:{ gewatec:{ Lieferscheinkopf:'1' } } },
 { id:'ls4', typ:'lieferschein', nr:'2026015485', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-10-14', daten:{ gewatec:{ Lieferscheinkopf:'2' } } },
 { id:'ls5', typ:'lieferschein', nr:'2026015003', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-25', daten:{ lieferdatum:'2026-12-15' } },
 { id:'re1', typ:'rechnung', nr:'2026009001', partner_id:'k1', art:'einzel', status:'abgeschlossen', datum:'2026-02-06', daten:{} },
 { id:'be1', typ:'bestellung', nr:'2026008001', partner_id:'l1', art:'einzel', status:'offen', datum:'2026-11-01', daten:{} } ];
TEST.daten.erp_positionen = [
 { id:'p1', beleg_id:'au1', pos:1, artikel_id:'a1', menge:3000, preis:2, einheit:'Stk', daten:{ pe:1, idx:'B',
   abrufe:[{ termin:'2026-02-02', menge:1000 }, { termin:'2026-12-07', menge:1000 }, { abruf:true, menge:1000 }, { abruf:true, bis:'2026-12-31', menge:100 }, { abruf:true, bis:'2027-12-31', menge:500 }] } },
 { id:'p2', beleg_id:'au2', pos:1, artikel_id:'a1', menge:500, preis:150, einheit:'Stk', termin:'2026-11-30', daten:{ pe:100, idx:'B' } },
 { id:'p3', beleg_id:'ls1', pos:1, artikel_id:'a1', menge:1000, einheit:'Stk', bezug_id:'p1', daten:{ idx:'B' } },
 { id:'p4', beleg_id:'re1', pos:1, artikel_id:'a1', menge:1000, preis:2, einheit:'Stk', bezug_id:'p3', daten:{ pe:1 } },
 { id:'p5', beleg_id:'ls2', pos:1, artikel_id:'a1', menge:100, einheit:'Stk', bezug_id:'p2', daten:{ idx:'B' } },
 { id:'p7', beleg_id:'ls4', pos:1, artikel_id:'a1', menge:100, preis:5, einheit:'Stk', daten:{} },
 { id:'p8', beleg_id:'re1', pos:2, artikel_id:'a1', menge:100, preis:0, einheit:'Stk', bezug_id:'p7', daten:{ pe:1 } },
 { id:'p9', beleg_id:'ls5', pos:1, artikel_id:'a1', menge:10, preis:5, einheit:'Stk', daten:{ pe:1 } },
 { id:'p6', beleg_id:'be1', pos:1, artikel_id:'r1', menge:200, preis:3, einheit:'kg', termin:'2026-12-01', daten:{ pe:1 } } ];
TEST.daten.erp_belege_gewatec = [
 { gw_key:'RE7', typ:'rechnung', nr:'2025008001', datum:'2025-05-10', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:1000, einheit:'Stk', preis:5, preis_pro:1, betrag:5000, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} },
 { gw_key:'AU9', typ:'auftrag', nr:'2025006001', datum:'2025-04-01', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:1000, einheit:'Stk', preis:5, preis_pro:1, betrag:5000, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} },
 { gw_key:'LS1', typ:'lieferschein', nr:'15627', datum:'2026-10-27', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:100, einheit:'Stk', preis:2, preis_pro:1, betrag:200, erledigt:false, charge:'', bezug:'', ihre_nr:'', daten:{} },
 { gw_key:'LS2', typ:'lieferschein', nr:'15600', datum:'2026-10-20', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:100, einheit:'Stk', preis:9.99, preis_pro:1, betrag:999, erledigt:true, charge:'', bezug:'', ihre_nr:'', daten:{} },
 { gw_key:'LS3', typ:'lieferschein', nr:'2026015002', datum:'2026-10-21', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:100, einheit:'Stk', preis:7, preis_pro:1, betrag:700, erledigt:false, charge:'', bezug:'', ihre_nr:'', daten:{} },
 { gw_key:'LS4', typ:'lieferschein', nr:'2026015485', datum:'2026-10-17', partner_id:'k1', partner:'Muster AG', artikel_id:'a1', artikelcode:'10007-0589',
   text:'Bolzen', menge:100, einheit:'Stk', preis:5, preis_pro:1, betrag:500, erledigt:false, charge:'', bezug:'', ihre_nr:'', daten:{} } ];
TEST.daten.app_config = (TEST.daten.app_config || []).concat([{ schluessel:'erp_budget', wert: JSON.stringify({ 2026: [1000,1000,1000,1000,1000,1000,1000,1000,1000,1000,1000,1000] }) }]);
"""
def zahl(t): return t.replace("'", "").strip()
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='statistik']")
    pruefe(pg.locator("[data-erp-reiter='fibu']").count() == 0, "kein Hauptreiter Fibu mehr")
    navs = pg.eval_on_selector_all("[data-nav]", "e => e.map(x => x.getAttribute('data-nav'))")
    pruefe("erp" in navs and "planwand" in navs and navs.index("erp") < navs.index("planwand"), "HOFER-ERP im Menü vor der Planwand: %s" % navs[:5])
    pruefe(pg.locator("[data-nav='erp']").first.inner_text().strip().endswith("HOFER-ERP") or "HOFER-ERP" in pg.locator("[data-nav='erp']").first.inner_text(), "Menüpunkt heisst HOFER-ERP")
    pg.click("[data-erp-reiter='rechnung']"); pg.click("[data-erp-reart='fibu']"); pg.wait_for_timeout(300)
    pruefe(pg.locator("text=Alle offenen wählen").count() >= 1, "Fibu unter Rechnungen")
    pg.click("[data-erp-reiter='statistik']"); pg.wait_for_selector("[data-journal='auftrag']")
    # Offen: Rahmen Dez + Abruf (Feb ist geliefert), Einzel 400 offen
    z = pg.locator("[data-journal='auftrag'] tbody tr")
    pruefe(z.count() == 5, "fünf offene Liefertermine (mit zwei Abrufen bis): %d" % z.count())
    pruefe(zahl(pg.inner_text("[data-journal-summe='offen']")) == "3000", "Summe offen 3000: " + pg.inner_text("[data-journal-summe='offen']"))
    # 1000*2 + 1000*2 + 400*1.5 + Abrufe bis 100*2 + 500*2 = 5800
    pruefe(zahl(pg.inner_text("[data-journal-summe='wert']")) == "5800.00", "offener Auftragswert 5800: " + pg.inner_text("[data-journal-summe='wert']"))
    pg.click("[data-journal-termine='abrufe'] input"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-journal='auftrag'] tbody tr").count() == 3, "nur Abrufe: drei Zeilen")
    pg.click("[data-journal-termine='alle'] input")
    pg.fill("[data-journal-feld='nrVon']", "2026007002"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-journal='auftrag'] tbody tr").count() == 1, "Auftrags-Nr. von filtert")
    pg.fill("[data-journal-feld='nrVon']", "")
    pg.locator("[data-journal='auftrag'] tbody tr input").first.check(); pg.wait_for_timeout(200)
    pruefe(zahl(pg.inner_text("[data-journal-summe='markiert']")) != "0", "Summe markiert zählt")
    # Erledigt mit Gewatec-Verlauf
    pg.click("[data-journal-stand='erledigt'] input"); pg.click("[data-journal-gw] input"); pg.wait_for_timeout(800)
    t = pg.inner_text("[data-journal='auftrag'] tbody")
    pruefe("2026007001" in t and "2025006001" in t, "erledigt: geliefertes Feb und Gewatec-Auftrag")
    # Bestelljournal
    pg.click("[data-erp-statistik='bestellung']"); pg.wait_for_selector("[data-journal='bestellung']")
    pg.click("[data-journal-stand='offen'] input"); pg.wait_for_timeout(200)
    pruefe(zahl(pg.inner_text("[data-journal-summe='wert']")) == "600.00", "offener Bestellwert 600: " + pg.inner_text("[data-journal-summe='wert']"))
    pg.select_option("[data-journal-feld='art']", "za"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-journal='bestellung'] tbody tr", has_text="2026008001").count() == 0, "Bestellart ZA extern filtert Rohmaterial weg")
    # Umsatz 2026
    pg.click("[data-erp-statistik='umsatz']"); pg.wait_for_selector("[data-umsatz]"); pg.select_option("[data-umsatz-jahr]", "2026"); pg.wait_for_timeout(800)
    def zeile(n): return [zahl(x) for x in pg.locator("[data-umsatz-zeile='%s'] td" % n).all_inner_texts()]
    f = zeile("Umsatz (fakt.)"); l = zeile("Umsatz (geliefert)"); b = zeile("Umsatz Auftr. Best.")
    pruefe(f[2] == "2000", "fakturiert Feb 2'000: %s" % f[:4])
    pruefe(l[11] == "150", "geliefert Nov 150 (100 Stk zu 1.50): %s" % l[11])
    pruefe(l[10] == "200", "geliefert Okt 200 aus Gewatec-LS ohne Rechnung (verrechnete, doppelte und im HOFER-ERP schon verrechnete nicht): %s" % l[10])
    pruefe(l[12] == "50", "LS erstellt im November mit Lieferdatum Dezember zählt im Dezember (nicht im November): %s" % l[12])
    pruefe(f[10] in ("", "0"), "Gewatec-LS zählen nicht als fakturiert: %s" % f[10])
    pruefe(b[11] == "600" and b[12] == "2200", "Bestand Nov 600, Dez 2'000 + Abruf bis 31.12.2026 200 (ohne Abruf ohne Datum, ohne 2027): %s %s" % (b[11], b[12]))
    d = zeile("differenz")
    pruefe(d[2] == "1000", "Differenz Feb 2'000 − 1'000: %s" % d[2])
    pg.select_option("[data-umsatz-vergleich]", "1"); pg.wait_for_timeout(800)
    v = zeile("vorjahr-2025"); a = zeile("abweichung-2025")
    pruefe(v[5] == "5000" and a[5] == "-5000" and a[2] == "2000", "Vergleich mit 2025: Mai 5'000, Abweichung −5'000, Feb +2'000: %s %s" % (v[:6], a[:6]))
    pruefe(pg.locator("[data-umsatz-grafik] svg").count() == 2 and pg.locator("[data-ug-kachel='2025']").count() == 1, "Grafik mit zwei Bildern und Kachel gegen 2025")
    pruefe(pg.locator("[data-umsatz-grafik] rect").count() == 24, "Balken je Monat für 2026 und 2025: %d" % pg.locator("[data-umsatz-grafik] rect").count())
    pg.select_option("[data-umsatz-vergleich]", "99"); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-ug-kachel]").count() == 10 and pg.locator("[data-ug-kachel='2016']").count() == 1, "alle bis 2016: zehn Vorjahre %d" % pg.locator("[data-ug-kachel]").count())
    pruefe(pg.locator("[data-umsatz-zeile='vorjahr-2016']").count() == 1 and pg.locator("[data-umsatz-zeile='vorjahr-2015']").count() == 0, "Tabelle bis 2016, nicht weiter")
    pg.select_option("[data-umsatz-vergleich]", "0")
    pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-umsatz-grafik]").count() == 0, "ohne Vergleich keine Grafik")
    pg.select_option("[data-umsatz-jahr]", "2025"); pg.wait_for_timeout(800)
    pruefe(zeile("Umsatz (fakt.)")[5] == "5000", "2025 aus dem Gewatec: Mai 5'000")
    pg.select_option("[data-umsatz-von]", "5"); pg.select_option("[data-umsatz-bis]", "6"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-umsatz] thead th").count() == 4, "Zeitraum Mai bis Jun: zwei Monate plus Total")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
