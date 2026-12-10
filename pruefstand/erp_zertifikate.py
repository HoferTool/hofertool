# Materialzertifikate (1.970.0, Wunsch Patrick 29. November 2026: „in den bestellungen
# brauche ich einen bereich um materialzertifikate anfügen zu können. diese müssen
# dann durchgängig auf den artikel und fa sein“).
# Prüft: an der Bestellung anfügen (Ablage + Zeile mit be_nr), Charge eintragen,
# beim FA über die Bestellnummer im Material der Planwand sichtbar, beim Artikel
# mit FA, auch an einer alten Gewatec-Bestellung, Löschen fragt einmal.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT += """
TEST.daten.erp_belege = [
  { id:'be1', typ:'bestellung', nr:'2026008771', partner_id:'l1', art:'einzel', status:'offen', datum:'2026-11-20', daten:{} },
  { id:'fa1', typ:'fertigung', nr:'260123', partner_id:null, art:'einzel', status:'offen', datum:'2026-11-22', daten:{ planwand:{ job_id:'jz1', maschine:'124', stand:'laeuft' } } } ];
TEST.daten.erp_positionen = [
  { id:'bp1', beleg_id:'be1', pos:10, artikel_id:'r1', menge:100, einheit:'kg', preis:2, daten:{} },
  { id:'fp1', beleg_id:'fa1', pos:10, artikel_id:'a1', menge:5000, einheit:'Stk', daten:{ idx:'B' } } ];
TEST.daten.erp_belege_gewatec = [
 { gw_key:'BE33', typ:'bestellung', nr:'2016000005', datum:'2016-01-08', partner_id:'l1', partner:'Stahl AG', artikel_id:'r1', artikelcode:'X8CrNiS18-9 rd 12',
   text:'X8CrNiS18-9 rd 12', menge:100, einheit:'kg', preis:1.44, preis_pro:1, betrag:144, erledigt:true, charge:'', bezug:'', ihre_nr:'', daten:{ pos:1 } } ];
TEST.daten.material_zertifikate = [];
TEST.daten.jobs = (TEST.daten.jobs || []).concat([{ id:'jz1', job_number:'10007-0589', fa_nr:'260123', machine_id:null,
  material_bez:'X8CrNiS18-9 rd 12', material_menge:'100 kg · Stahl AG 2026008771', plan_note:'', plan_status:'laeuft', planned_from:'2026-11-22', planned_days:3 }]);
"""
def zu_art(pg):
    pg.click("[data-erp-artfenster] .gf-zu"); pg.wait_for_timeout(400)
    # Der Test-Artikel meldet beim Schliessen „nicht gespeichert“ (Arbeitsplan der Saat), unabhängig von den Zertifikaten
    if pg.locator("[data-verwerfen]").count(): pg.click("[data-verwerfen]"); pg.wait_for_timeout(300)
PDF = "/tmp/zertifikat-test.pdf"
open(PDF, "wb").write(b"%PDF-1.4\n%test\n")
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='bestellung']")
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(800)
    pg.locator("[data-erp-zeile='be1']").first.click(); pg.wait_for_selector("[data-zert-bestellung='2026008771']")
    pruefe("Noch kein Zertifikat" in pg.inner_text("[data-zert-bestellung]"), "Bestellung: Bereich Materialzertifikate da, leer")
    pg.set_input_files("[data-zert-neu] input", PDF); pg.wait_for_timeout(1200)
    z = pg.evaluate("TEST.daten.material_zertifikate")
    pruefe(len(z) == 1 and z[0]["be_nr"] == "2026008771" and z[0]["pos"] == 10 and z[0]["artikel_id"] == "r1" and z[0]["beleg_id"] == "be1",
           "Zeile mit Bestellnummer, Position und Rohmaterial: %s" % z)
    up = pg.evaluate("TEST.protokoll.filter(x => x.art === 'upload' && /erp\\/zertifikate\\/2026008771\\//.test(x.pfad)).length")
    pruefe(up == 1, "Datei in der Ablage unter erp/zertifikate/<BE-Nr>/")
    pruefe(pg.locator("[data-zert-datei='zertifikat-test.pdf']").count() == 1, "Zertifikat steht in der Liste")
    pg.fill("[data-zert-charge]", "S12345"); pg.keyboard.press("Enter"); pg.wait_for_timeout(600)
    pruefe(pg.evaluate("TEST.daten.material_zertifikate[0].charge") == "S12345", "Charge gespeichert")
    pg.click("[data-erp-beleg='2026008771'] .gf-zu"); pg.wait_for_timeout(400)
    # FA: über die Bestellnummer im Material des Planwand-Auftrags
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    pg.locator("[data-erp-zeile='fa1']").first.click(); pg.wait_for_selector("[data-zert-fa='260123']"); pg.wait_for_timeout(800)
    t = pg.inner_text("[data-zert-fa]")
    pruefe("zertifikat-test.pdf" in t and "2026008771" in t and "S12345" in t, "FA zeigt das Zertifikat: %s" % t.replace("\n", " | "))
    pg.click("[data-erp-beleg='260123'] .gf-zu"); pg.wait_for_timeout(400)
    # Artikel: Reiter Dokumente mit FA
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile='a1']").first.click(); pg.wait_for_selector("[data-erp-artfenster]")
    pg.click("[data-erp-artfenster] [data-gf-reiter='dokumente']"); pg.wait_for_selector("[data-zert-artikel]"); pg.wait_for_timeout(800)
    t = pg.inner_text("[data-zert-artikel]")
    pruefe("zertifikat-test.pdf" in t and "260123" in t, "Artikel zeigt das Zertifikat mit FA: %s" % t.replace("\n", " | "))
    zu_art(pg)
    # Rohmaterial-Artikel: Zertifikate seiner Bestellungen
    pg.click("[data-erp-artart='rohmaterial']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='r1']").first.click(); pg.wait_for_selector("[data-erp-artfenster]")
    pg.click("[data-erp-artfenster] [data-gf-reiter='dokumente']"); pg.wait_for_selector("[data-zert-artikel]"); pg.wait_for_timeout(800)
    pruefe("zertifikat-test.pdf" in pg.inner_text("[data-zert-artikel]"), "Rohmaterial zeigt das Zertifikat")
    zu_art(pg)
    # Alte Gewatec-Bestellung: auch dort anfügen
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(800)
    pg.locator("tr.erp-gewatec", has_text="2016000005").first.click(); pg.wait_for_selector("[data-zert-bestellung='2016000005']")
    pg.set_input_files("[data-zert-bestellung='2016000005'] [data-zert-neu] input", PDF); pg.wait_for_timeout(1200)
    pruefe(pg.evaluate("TEST.daten.material_zertifikate.filter(x => x.be_nr === '2016000005').length") == 1, "an alter Gewatec-Bestellung angefügt")
    # Löschen fragt einmal
    pg.click("[data-zert-bestellung='2016000005'] [data-zert-weg]"); pg.wait_for_timeout(400)
    pg.locator(".dialog button", has_text="Löschen").last.click(); pg.wait_for_timeout(800)
    pruefe(pg.evaluate("TEST.daten.material_zertifikate.filter(x => x.be_nr === '2016000005').length") == 0, "Löschen nach einer Rückfrage")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
