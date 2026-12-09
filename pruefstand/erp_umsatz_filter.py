# Test ERP → Statistik → Umsatzentwicklung: Filter Kunde, Artikel, Maschine (1.1060.0, Wunsch Patrick
# 4. Dezember 2026). Maschine über Charge = FA-Nr. der Lieferung bzw. den mit der Auftragsposition verknüpften FA.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_statistik.py").read().split("with sync_playwright()")[0])
SAAT = SAAT + """
TEST.daten.erp_belege.push({ id:'fa1', typ:'fertigung', nr:'123456', partner_id:null, art:'einzel', status:'offen', datum:'2026-01-05',
  daten:{ planwand:{ job_id:'j1', maschine_nr:'124', maschine:'Star SR-32' }, kunde_auftrag:{ id:'au2', nr:'2026007002', pos:1, position_id:'p2' } } });
TEST.daten.erp_bewegungen = (TEST.daten.erp_bewegungen || []).concat([{ id:'bwl', artikel_id:'a1', charge:'123456', lager_id:'lg1', menge:-1000, art:'lieferung',
  beleg_id:'ls1', position_id:'p3', am:'2026-02-05T08:00:00Z' }]);
TEST.daten.erp_artikel.push({ id:'a9', art:'hofer', nr:'10009-0001', idx:'A', bezeichnung:'Hülse', einheit:'Stk', aktiv:true, daten:{},
  arbeitsplan:[{ pos:10, bez:'Erstteilprüfung', maschine:'1000 Kontrolle' }, { pos:20, bez:'Drehen', maschine:'121 10-14h SW-20' }, { pos:30, bez:'Waschen', maschine:'1002 Reinigungsanlage' }, { pos:40, bez:'X', maschine:'1' }, { pos:50, bez:'Galv', maschine:'Galvano AG' }] });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE8', typ:'rechnung', nr:'2026008777', datum:'2026-03-10', partner_id:null, partner:'Andere GmbH', artikel_id:null,
  artikelcode:'99999-0001', text:'Fremdteil', menge:10, einheit:'Stk', preis:40, preis_pro:1, betrag:400, erledigt:null, charge:'123456-1', bezug:'', ihre_nr:'', daten:{} });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE9', typ:'rechnung', nr:'2026008778', datum:'2026-04-10', partner_id:'k1', partner:'Muster AG', artikel_id:null,
  artikelcode:'55555-0001', text:'Unbekannt', menge:1, einheit:'Stk', preis:300, preis_pro:1, betrag:300, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE10', typ:'rechnung', nr:'2026008779', datum:'2026-05-10', partner_id:'k1', partner:'Muster AG', artikel_id:null,
  artikelcode:'10007-0589', text:'Bolzen', menge:1, einheit:'Stk', preis:500, preis_pro:1, betrag:500, erledigt:null, charge:'GW-77', bezug:'', ihre_nr:'', daten:{} });
// 1.1158.0: alte Gewatec-FAs (Ansicht erp_fa_gewatec) mit Maschine von der Planwand
TEST.daten.erp_fa_gewatec = [{ fa:'2026009001', artikelcode:'10009-0005', artikel_id:null, erste:'2026-02-01', letzte:'2026-03-01', maschine_nr:'121', maschine:'SW-20' },
  { fa:'2026009002', artikelcode:'10009-0005', artikel_id:null, erste:'2026-06-01', letzte:'2026-06-01', maschine_nr:'307', maschine:'Index C100' },{ fa:'2026008001', artikelcode:'10009-0001', artikel_id:null, erste:'2026-05-20', letzte:'2026-06-01', maschine_nr:'307', maschine:'Index C100' }];
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE11', typ:'rechnung', nr:'2026008780', datum:'2026-06-10', partner_id:'k1', partner:'Muster AG', artikel_id:null,
  artikelcode:'10009-0001', text:'Hülse', menge:1, einheit:'Stk', preis:700, preis_pro:1, betrag:700, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
// 1.1159.0: Baugruppe mit Stückliste (Teil 10009-0001) ohne eigenen FA/Arbeitsplan → Maschine des Teils
TEST.daten.erp_artikel.push({ id:'a10', art:'hofer', nr:'10009-0002', idx:'A', bezeichnung:'Panikstift montiert', einheit:'Stk', aktiv:true,
  daten:{ stueckliste:[{ pos:1, nr:'10009-0001', artikel_id:null, menge:1, pro:1 }] }, arbeitsplan:[{ pos:10, bez:'Montieren', maschine:'1000 Kontrolle' }] });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE13', typ:'rechnung', nr:'2026008782', datum:'2026-07-10', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'10009-0002', text:'Panikstift', menge:1, einheit:'Stk', preis:333, preis_pro:1, betrag:333, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
// 1.1159.0: HOCO-Handelsteil (Einkauf Handelsteil) in eigener Untergruppe
TEST.daten.erp_artikel.push({ id:'a11', art:'hofer', nr:'10009-0003', idx:'A', bezeichnung:'Clipshülse', einheit:'Stk', aktiv:true, daten:{},
  arbeitsplan:[{ pos:10, bez:'Einkauf Handelsteil', ag_code:'EINKHT', extern:true, maschine:'Peba AG' }, { pos:20, bez:'Endkontrolle', maschine:'1000 Kontrolle' }] });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE14', typ:'rechnung', nr:'2026008783', datum:'2026-08-10', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'10009-0003', text:'Clipshülse', menge:1, einheit:'Stk', preis:444, preis_pro:1, betrag:444, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
TEST.daten.erp_artikel.push({ id:'a12', art:'hofer', nr:'Pauschal', idx:'', bezeichnung:'Pauschal', einheit:'Stk', aktiv:true, daten:{}, arbeitsplan:[] });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE15', typ:'rechnung', nr:'2026008784', datum:'2026-09-10', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'Pauschal', text:'Maschinenstunden Prototyp', menge:1, einheit:'Stk', preis:555, preis_pro:1, betrag:555, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
TEST.daten.erp_artikel.push({ id:'a13', art:'hofer', nr:'10009-0001/1', idx:'A', bezeichnung:'Hülse eloxiert', einheit:'Stk', aktiv:true, daten:{},
  arbeitsplan:[{ pos:10, bez:'Eloxieren', extern:true, maschine:'Elox AG' }] });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE16', typ:'rechnung', nr:'2026008785', datum:'2026-10-10', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'10009-0001/1', text:'Hülse eloxiert', menge:1, einheit:'Stk', preis:666, preis_pro:1, betrag:666, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
// 1.1159.4: nur vorhandene Maschinen; Arbeitsplan mit früherer Maschine 108 → eigene Untergruppe
TEST.daten.machines = [{ id:'m121', machine_number:'121', name:'Star SW-20' }, { id:'m124', machine_number:'124', name:'Star SR-32' }, { id:'m307', machine_number:'307', name:'Index C100' }];
TEST.daten.erp_artikel.push({ id:'a14', art:'hofer', nr:'10009-0004', idx:'A', bezeichnung:'Schlitzknopf', einheit:'Stk', aktiv:true, daten:{},
  arbeitsplan:[{ pos:10, bez:'Drehen', maschine:'108 10-14h SR-20' }] });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE17', typ:'rechnung', nr:'2026008786', datum:'2026-11-10', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'10009-0004', text:'Schlitzknopf', menge:1, einheit:'Stk', preis:777, preis_pro:1, betrag:777, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
// 1.1159.5: ERP-FA auf der Planwand seit 2025 (124), im Gewatec erst ab Mai gebucht → zählt ab Mai
TEST.daten.erp_artikel.push({ id:'a15', art:'hofer', nr:'10009-0005', idx:'A', bezeichnung:'Welle', einheit:'Stk', aktiv:true, daten:{}, arbeitsplan:[] });
TEST.daten.erp_belege.push({ id:'fa2', typ:'fertigung', nr:'2026009003', partner_id:null, art:'einzel', status:'offen', datum:'2025-01-05',
  daten:{ planwand:{ job_id:'j2', maschine_nr:'124', maschine:'Star SR-32', artikel_id:'a15' } } });
TEST.daten.erp_fa_gewatec.push({ fa:'2026009003', artikelcode:'10009-0005', artikel_id:null, erste:'2026-07-01', letzte:'2026-08-01', maschine_nr:'124', maschine:'Star SR-32' });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE18', typ:'rechnung', nr:'2026008787', datum:'2026-12-10', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'10009-0005', text:'Welle', menge:1, einheit:'Stk', preis:888, preis_pro:1, betrag:888, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
TEST.daten.erp_belege_gewatec.push({ gw_key:'RE12', typ:'rechnung', nr:'2026008781', datum:'2026-03-20', partner_id:null, partner:'Dritte AG', artikel_id:null,
  artikelcode:'10009-0001', text:'Hülse', menge:1, einheit:'Stk', preis:90, preis_pro:1, betrag:90, erledigt:null, charge:'', bezug:'', ihre_nr:'', daten:{} });
"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='statistik']")
    pg.click("[data-erp-reiter='statistik']")
    pg.click("[data-erp-statistik='umsatz']"); pg.wait_for_selector("[data-umsatz]"); pg.select_option("[data-umsatz-jahr]", "2026"); pg.wait_for_timeout(800)
    def zeile(n): return [zahl(x) for x in pg.locator("[data-umsatz-zeile='%s'] td" % n).all_inner_texts()]
    def leer(x): return x in ("", "0")
    f = zeile("Umsatz (fakt.)")
    pruefe(f[2] == "2000" and f[3] == "490" and f[4] == "300" and f[5] == "500", "ohne Filter: Feb 2'000, Mär 400, Apr 300, Mai 500: %s" % f[:6])
    gesamt0 = zeile("gesamt")
    def waehle(ms):
        if pg.locator("[data-umsatz-maschinen-liste]").count() == 0: pg.click("[data-umsatz-filter='maschine']")
        pg.click("[data-umsatz-maschinen-keine]")
        for m in ms: pg.check("[data-umsatz-maschine-wahl='%s']" % m)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.click("[data-umsatz-filter='maschine']")
    opt = [x.strip() for x in pg.locator("[data-umsatz-maschine-wahl]").evaluate_all("l => l.map(e => e.dataset.umsatzMaschineWahl)")]
    pruefe(not any(o.startswith("100") or o in ("1", "Galvano AG") for o in opt) and "121 SW-20" in opt, "Arbeitsplätze ab 1000 sind keine Maschinen, 121 10-14h SW-20 = 121 SW-20: %s" % opt)
    # 1.1156.0: alle markiert (mit „ohne Maschine“) = exakt der Gesamtumsatz, je Maschine eine Zeile
    pg.click("[data-umsatz-maschinen-alle]"); pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-umsatz-maschinen-liste]").count() == 0, "Escape schliesst die Klappliste")
    pruefe(zeile("gesamt") == gesamt0, "alle markiert = Gesamtumsatz: %s / %s" % (zeile("gesamt")[-1], gesamt0[-1]))
    mz = pg.locator("[data-umsatz-maschine]")
    pruefe(mz.count() == len(opt) - 1, "je markierte Maschine bzw. Untergruppe eine Zeile: %d" % mz.count())
    fr = [zahl(x) for x in pg.locator("[data-umsatz-maschine='ohne Maschine: Freitext / Artikel unbekannt'] td").all_inner_texts()]
    pruefe(fr[4] == "300", "unbekannter Artikel in der Untergruppe Freitext (Apr 300): %s" % fr[:6])
    tot = sum(int(zahl(mz.nth(k).locator("td").last.inner_text()) or 0) for k in range(mz.count()))
    pruefe(str(tot) == gesamt0[-1], "Summe der Maschinenzeilen = Total: %s / %s" % (tot, gesamt0[-1]))
    waehle(["124 Star SR-32", "(ohne Maschine)"])
    pruefe(mz.count() == 9, "124 und ohne Maschine: 1 + 8 Zeilen: %d" % mz.count())
    waehle(["124 Star SR-32", "ohne Maschine: Porto und Verpackung"])
    pruefe(mz.count() == 2, "einzelne Untergruppe wählbar: %d" % mz.count())
    pruefe(not any(o.startswith("108") for o in opt), "Maschine 108 nicht mehr zur Wahl: %s" % opt)
    pruefe("124 Star SR-32" in opt and "(ohne Maschine)" in opt, "Maschinen zur Wahl: %s" % opt)
    waehle(["124 Star SR-32"])
    f = zeile("Umsatz (fakt.)"); l = zeile("Umsatz (geliefert)"); b = zeile("Umsatz Auftr. Best.")
    pruefe(f[2] == "2000" and f[3] == "400", "Maschine 124: Rechnung über LS-Charge und Gewatec-Charge 123456-1: %s" % f[:4])
    pruefe(f[5] == "500" and leer(f[4]), "Maschine 124: Gewatec-Rechnung ohne FA-Charge über den Artikel (Arbeitsplan 124): %s" % f[:6])
    pruefe(b[11] == "600" and b[12] == "2200" and l[11] == "150" and l[10] == "200", "Maschine 124: Bestand und geliefert über den Artikel: %s %s %s" % (b[11], b[12], l[10:12]))
    pruefe(pg.locator("[data-umsatz-zeile='differenz']").count() == 0, "mit Filter ohne Budget und Differenz")
    pruefe(pg.locator("[data-umsatz-maschine-hinweis]").count() == 1, "Hinweis, woher die Maschine kommt")
    waehle(["307 Index C100"])
    f = zeile("Umsatz (fakt.)")
    pruefe(f[6] == "700", "alter Gewatec-FA: Rechnung Juni zur Maschine 307 statt Arbeitsplan 121: %s" % f[:8])
    pruefe(f[10] == "666", "nur Fremdbearbeitung /1: letzte Maschine des Grundartikels (307): %s" % f[:12])
    pruefe(f[7] == "333", "Baugruppe über ihre Stückliste zur Maschine des Teils (307): %s" % f[:9])
    pruefe(f[3] == "90", "Rechnung vor dem ersten alten FA: nächster FA danach (307): %s" % f[:8])
    waehle(["ohne Maschine: HOCO-Handelsteile (eingekauft)"])
    f = zeile("Umsatz (fakt.)")
    pruefe(f[8] == "444" and leer(f[7]), "Handelsteil in eigener Zeile (Aug 444): %s" % f[:10])
    waehle(["ohne Maschine: Dienstleistungen (Pauschal, Muster, Personal)"])
    f = zeile("Umsatz (fakt.)")
    pruefe(f[9] == "555" and leer(f[8]), "Pauschal als Dienstleistung (Sep 555): %s" % f[:11])
    waehle(["ohne Maschine: frühere Maschine (nur Arbeitsplan)"])
    f = zeile("Umsatz (fakt.)")
    pruefe(f[11] == "777", "Arbeitsplan mit Maschine 108 (gibt es nicht mehr) in eigener Zeile (Nov 777): %s" % f[:13])
    waehle(["124 Star SR-32"])
    f = zeile("Umsatz (fakt.)")
    pruefe(f[12] == "888", "lange laufender Planwand-FA zählt ab erster Gewatec-Buchung (Dez 888 zu 124): %s" % f[:13])
    waehle(["121 SW-20"])
    f = zeile("Umsatz (fakt.)")
    pruefe(leer(f[6]), "Maschine 121 aus dem Arbeitsplan bekommt die Juni-Rechnung nicht mehr: %s" % f[:8])
    waehle(["(ohne Maschine)"])
    f = zeile("Umsatz (fakt.)"); l = zeile("Umsatz (geliefert)"); b = zeile("Umsatz Auftr. Best.")
    pruefe(leer(f[2]) and leer(f[3]) and f[4] == "300" and leer(f[5]) and leer(b[12]) and leer(l[11]), "ohne Maschine: nur der unbekannte Artikel (Apr 300): %s %s %s" % (f[:6], b[12], l[10:12]))
    pg.click("[data-umsatz-filter-weg]"); pg.wait_for_timeout(300)
    pg.fill("[data-umsatz-filter='kunde']", "andere"); pg.wait_for_timeout(300)
    f = zeile("Umsatz (fakt.)"); b = zeile("Umsatz Auftr. Best.")
    pruefe(leer(f[2]) and f[3] == "400" and leer(b[12]), "Kunde Andere: nur Mär 400: %s" % f[:4])
    pg.fill("[data-umsatz-filter='kunde']", "10001"); pg.wait_for_timeout(300)
    f = zeile("Umsatz (fakt.)")
    pruefe(f[2] == "2000" and leer(f[3]) and f[5] == "500", "Kunde 10001: Feb 2'000: %s" % f[:4])
    pg.fill("[data-umsatz-filter='kunde']", ""); pg.fill("[data-umsatz-filter='artikel']", "fremd"); pg.wait_for_timeout(300)
    f = zeile("Umsatz (fakt.)")
    pruefe(leer(f[2]) and f[3] == "400", "Artikel Fremdteil: Mär 400: %s" % f[:4])
    pg.fill("[data-umsatz-filter='artikel']", "10007-0589"); pg.select_option("[data-umsatz-vergleich]", "1"); pg.wait_for_timeout(800)
    v = zeile("vorjahr-2025")
    pruefe(v[5] == "5000", "Vorjahr mit Artikelfilter: Mai 5'000: %s" % v[:6])
    pg.fill("[data-umsatz-filter='artikel']", "gibtsnicht"); pg.wait_for_timeout(300)
    v = zeile("vorjahr-2025")
    pruefe(leer(v[5]), "Vorjahr mit fremdem Artikel leer: %s" % v[5])
    pruefe(not pf, "keine Seitenfehler: %s" % pf[:3])
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
