# WBG drucken auch für abgeschlossene FAs (1.1291.0, Patrick 17. Dezember 2026: „bei logistik Kachel
# WBG drucken, müssen auch WBGs für abgeschlossene aufträge gedruckt werden können“).
# Prüft: ohne Häkchen nur offene FAs, mit Häkchen „Auch abgeschlossene“ auch der abgeschlossene FA
# samt Drucken-Knopf, die Zahl auf der Kachel zählt weiter nur offene. Erfundene Daten.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT += """
TEST.daten.erp_belege = [
  { id:'fa1', typ:'fertigung', nr:'260123', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-22', daten:{ planwand:{ job_id:'jz1', maschine:'124', stand:'laeuft' } } },
  { id:'fa2', typ:'fertigung', nr:'260099', partner_id:'k1', art:'einzel', status:'abgeschlossen', datum:'2026-10-02', daten:{ planwand:{ job_id:'jz2', maschine:'202', stand:'fertig' } } } ];
TEST.daten.erp_positionen = [
  { id:'fp1', beleg_id:'fa1', pos:10, artikel_id:'a1', menge:5000, einheit:'Stk', daten:{} },
  { id:'fp2', beleg_id:'fa2', pos:10, artikel_id:'a1', menge:100, einheit:'Stk', daten:{} } ];
TEST.daten.jobs = (TEST.daten.jobs || []).concat([
  { id:'jz1', job_number:'10007-0589', fa_nr:'260123', wbg_url:'https://example.invalid/wbg1.pdf', plan_status:'laeuft', planned_from:'2026-11-22', planned_days:3 },
  { id:'jz2', job_number:'10007-0589', fa_nr:'260099', wbg_url:null, plan_status:'fertig', planned_from:'2026-10-02', planned_days:2 }]);
TEST.daten.app_config = (TEST.daten.app_config || []).concat([
  { schluessel: 'druck', wert: JSON.stringify({ drucker: 'SHARP', drucker2: 'SPEDI' }) },
  { schluessel: 'druck_status', wert: JSON.stringify({ gesehen: new Date().toISOString(), rechner: 'PC', drucker: ['SHARP', 'SPEDI'], standard: 'SHARP' }) }]);
TEST.daten.druckauftraege = [];
"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']")
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    kachel = pg.inner_text("[data-logi-kachel='wbg']")
    pruefe("1" in kachel and "2" not in kachel.split("FAs")[0][-3:], "Kachel zählt nur offene: %r" % kachel)
    pg.click("[data-logi-kachel='wbg']"); pg.wait_for_timeout(1200)
    f = "[data-logi-funktion='wbg']"
    pruefe(pg.locator(f + " [data-logi-wbg-drucken='260123']").count() == 1, "offener FA mit Drucken")
    pruefe(pg.locator(f + " [data-logi-wbg-drucken='260099']").count() == 0, "abgeschlossener FA ohne Häkchen nicht da")
    pg.click(f + " [data-logi-wbg-abgeschlossen]"); pg.wait_for_timeout(1200)
    pruefe(pg.locator(f + " [data-logi-wbg-drucken='260099']").count() == 1, "mit Häkchen: abgeschlossener FA mit Drucken")
    pruefe(pg.locator(f + " [data-logi-wbg-zu='260099']").count() == 1, "als abgeschlossen bezeichnet")
    pruefe(pg.locator(f + " [data-logi-wbg-drucken='260123']").count() == 1, "offener bleibt")
    pg.fill(f + " input[type=search], " + f + " .mat-kopf input:not([type=checkbox])", "260099"); pg.wait_for_timeout(600)
    pruefe(pg.locator(f + " [data-logi-wbg-drucken]").count() == 1, "Suche findet den abgeschlossenen")
    # 1.1298.0: ohne abgelegte WBG wird sie aus dem FA erzeugt und gedruckt
    pg.fill(f + " .mat-kopf input:not([type=checkbox])", ""); pg.wait_for_timeout(600)
    pruefe(pg.locator(f + " [data-logi-wbg-aus-fa='260099']").count() == 1, "ohne WBG: „aus FA“")
    pg.click(f + " [data-logi-wbg-drucken='260099']"); pg.wait_for_timeout(4000)
    a = pg.evaluate("(TEST.daten.druckauftraege || []).map(x => [x.drucker, x.titel || (x.daten||{}).titel || ''])")
    pruefe(len(a) == 1 and a[0][0] == "SPEDI", "WBG aus FA an den Spedi-Drucker: %s" % a)
    pruefe("Drucken ging nicht" not in pg.inner_text("body"), "keine Fehlermeldung beim Drucken")
    pg.locator(f + " tbody tr", has_text="260099").locator("td").nth(2).click(); pg.wait_for_timeout(1500)
    pruefe(pg.locator(".betrachter").count() > 0, "Zeile antippen zeigt die erzeugte WBG")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
