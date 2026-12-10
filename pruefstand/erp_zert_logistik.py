# Zertifikate in den Logistik-Listen (1.1167.0, Patrick 10. Dezember 2026: „kannst du mir auch in der
# suchleiste für zu erstellende lieferscheine, di zertifikate anzeigen? oder generell im bereich logistik“).
# Prüft: Spalte „Zertifikat“ in Lieferschein anlegen (über die Charge am Lager = FA), Einlagern, WBG,
# FA Übersicht; der Link öffnet den Betrachter. Erfundene Daten.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT += """
TEST.daten.erp_belege = [
  { id:'be1', typ:'bestellung', nr:'2026008771', partner_id:'l1', art:'einzel', status:'offen', datum:'2026-11-20', daten:{} },
  { id:'au1', typ:'auftrag', nr:'2026000900', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-20', daten:{} },
  { id:'fa1', typ:'fertigung', nr:'260123', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-22', bezug_id:'au1', daten:{ planwand:{ job_id:'jz1', maschine:'124', stand:'laeuft' } } },
  { id:'fa2', typ:'fertigung', nr:'260124', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-23', daten:{} } ];
TEST.daten.erp_positionen = [
  { id:'bp1', beleg_id:'be1', pos:10, artikel_id:'r1', menge:100, einheit:'kg', preis:2, daten:{} },
  { id:'ap1', beleg_id:'au1', pos:10, artikel_id:'a1', menge:3000, einheit:'Stk', preis:1, termin:'2026-12-20', daten:{ idx:'B' } },
  { id:'fp1', beleg_id:'fa1', pos:10, artikel_id:'a1', menge:5000, einheit:'Stk', daten:{ idx:'B' } },
  { id:'fp2', beleg_id:'fa2', pos:10, artikel_id:'a1', menge:100, einheit:'Stk', daten:{ idx:'B' } } ];
TEST.daten.erp_bewegungen = [{ id:'bw1', artikel_id:'a1', idx:'B', lager_id:'lg1', charge:'260123', menge:1000, art:'fertig', beleg_id:'fa1', am:'2026-11-25T08:00:00Z' }];
TEST.daten.material_zertifikate = [{ id:'mz1', be_nr:'2026008771', pos:10, name:'zert-rd12.pdf', url:'https://example.invalid/zert-rd12.pdf', charge:'S12345', erstellt_am:'2026-11-21T08:00:00Z' }];
TEST.daten.jobs = (TEST.daten.jobs || []).concat([{ id:'jz1', job_number:'10007-0589', fa_nr:'260123', machine_id:null,
  material_bez:'X8CrNiS18-9 rd 12', material_menge:'100 kg · Stahl AG 2026008771', plan_note:'', plan_status:'laeuft', planned_from:'2026-11-22', planned_days:3 }]);
"""
def spalte(pg, sel):
    kopf = pg.locator(sel + " thead th").all_inner_texts()
    return kopf
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']")
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    # Lieferschein anlegen: Charge 260123 am Lager → FA 260123 → Planwand → Bestellung → Zertifikat
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(1200)
    f = "[data-logi-funktion='ls-neu']"
    pruefe("Zertifikat" in " ".join(spalte(pg, f)), "Lieferschein anlegen: Spalte Zertifikat")
    pruefe(pg.locator(f + " [data-erp-zert-link]").all_inner_texts() == ["📄 Zertifikat"], "Lieferschein anlegen: Link da: %s" % pg.locator(f + " [data-erp-zert-link]").all_inner_texts())
    pg.locator(f + " [data-erp-zert-link]").first.click(); pg.wait_for_timeout(800)
    pruefe(pg.locator(".betrachter, [data-betrachter], .bt-fenster").count() > 0 or "zert-rd12.pdf" in pg.inner_text("body"), "Link öffnet den Betrachter")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-ls-fenster], .erp-ls-fenster").count() == 0, "Klick auf den Link legt keinen Lieferschein an")
    # Einlagern: FA 260123 mit, FA 260124 ohne
    pg.click("[data-logi-kachel='einlagern']"); pg.wait_for_timeout(1200)
    f = "[data-logi-funktion='einlagern']"
    pruefe(pg.locator(f + " [data-erp-zert-link]").count() == 1, "Einlagern: genau ein FA mit Zertifikat")
    z = pg.locator(f + " tbody tr", has_text="260123")
    pruefe(z.locator("[data-erp-zert-link]").count() == 1, "Einlagern: beim richtigen FA")
    # WBG
    pg.click("[data-logi-kachel='wbg']"); pg.wait_for_timeout(1200)
    pruefe(pg.locator("[data-logi-funktion='wbg'] [data-erp-zert-link]").count() == 1, "WBG drucken: Zertifikat beim FA")
    # FA Übersicht
    pg.click("[data-logi-kachel='fa']"); pg.wait_for_timeout(1200)
    f = "[data-logi-funktion='fa']"
    pruefe("Zertifikat" in " ".join(spalte(pg, f)), "FA Übersicht: Spalte Zertifikat")
    pruefe(pg.locator(f + " [data-erp-zeile='fa1'] [data-erp-zert-link]").count() == 1 and pg.locator(f + " [data-erp-zeile='fa2'] [data-erp-zert-link]").count() == 0,
           "FA Übersicht: nur FA mit Bestellnummer hat den Link")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
