# HOFER-ERP Kopf zeigt den letzten Gewatec-Abgleich (1.965.0, Wunsch Patrick
# 29. November 2026: Abgleich alle 15 Minuten bis zum Echtstart).
import os, time; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
GRUND = SAAT
def lauf(p, wert):
    global SAAT
    SAAT = GRUND + "\nTEST.daten.app_config = (TEST.daten.app_config || []).concat([{ schluessel:'gewatec_abgleich', wert: JSON.stringify(%s) }]);\n" % wert
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-held]")
    pg.wait_for_selector("[data-erp-gewatec]", timeout=8000)
    el = pg.locator("[data-erp-gewatec]")
    erg = (el.inner_text(), el.get_attribute("class"), el.get_attribute("title"))
    br.close()
    return erg
with sync_playwright() as p:
    t, k, ti = lauf(p, "{ am: new Date().toISOString(), ok: true, zahlen: { auftraege_neu: 2, lagerbuchungen: 0 } }")
    pruefe("abgeglichen" in t.lower() and "warn" not in k, "frischer Abgleich grün: %s %s" % (t, k))
    pruefe("auftraege neu 2" in ti and "lagerbuchungen" not in ti, "Zahlen im Hinweis: " + ti)
    t, k, ti = lauf(p, "{ am: new Date().toISOString(), ok: false, fehler: 'Verbindung weg' }")
    pruefe("fehler" in t.lower() and "gewatec--fehler" in k and "Verbindung weg" in ti, "Fehler rot: %s %s" % (t, ti))
    t, k, ti = lauf(p, "{ am: new Date(Date.now() - 2*3600000).toISOString(), ok: true, zahlen: {} }")
    pruefe("warn" in k, "über eine Stunde alt orange")
    # Liste der letzten Aktualisierungen und eingescannte FAs im Artikel
    SAAT = GRUND + """
TEST.daten.app_config = (TEST.daten.app_config || []).concat([{ schluessel:'gewatec_abgleich', wert: JSON.stringify({ am: new Date().toISOString(), ok: true, zahlen: {} }) }]);
TEST.daten.gewatec_abgleich_log = [
 { id: 2, am: new Date().toISOString(), ok: true, zahlen: { auftraege_neu: 2, lagerbuchungen: 1 }, details: { auftraege_neu: ['2026007095', '2026007096'], lagerbuchungen: ['10000-0355 +3835'] }, hinweise: [] },
 { id: 1, am: new Date(Date.now() - 3600000).toISOString(), ok: false, fehler: 'Verbindung weg' } ];
TEST.daten.dokumente = (TEST.daten.dokumente || []).concat([
 { id: 'fa1', art: 'fa', hoco_nr: '10007-0589', titel: 'FA 2026000123 vom 02.02.2026', dateiname: '41.pdf', datei_url: 'https://x/41.pdf', erstellt_am: '2026-02-02T12:00:00' }]);
"""
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-gewatec]", timeout=8000)
    pg.click("[data-erp-gewatec]"); pg.wait_for_selector("[data-gewatec-lauf='2']")
    t = pg.inner_text("[data-gewatec-log]")
    pruefe("Neue Aufträge: 2" in t and "2026007095" in t and "10000-0355 +3835" in t, "Liste zeigt Änderungen mit Nummern")
    pruefe("Verbindung weg" in t, "Liste zeigt Fehler")
    breite = pg.evaluate("() => document.querySelector('[data-gewatec-log]').getBoundingClientRect().width")
    pruefe(breite <= pg.viewport_size["width"], "Fenster nicht breiter als der Bildschirm")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='a1']").click(); pg.wait_for_selector("[data-erp-artfenster]")
    pg.click("[data-erp-artfenster] [data-gf-reiter='dokumente']"); pg.wait_for_selector("[data-erp-art-fas]", timeout=5000)
    pruefe("FA 2026000123" in pg.inner_text("[data-erp-art-fas]"), "Artikel zeigt eingescannte FA")
    br.close()
    # Testdaten zurücksetzen (1.967.0), seit 1.1251.1 nur bis 15.12.2026 20:00
    if time.time() < 1797361200:
        SAAT = GRUND + """
TEST.rpc.erp_teststand_merken = () => { TEST.daten.app_config = (TEST.daten.app_config || []).filter(z => z.schluessel !== 'erp_teststand')
  .concat([{ schluessel: 'erp_teststand', wert: JSON.stringify({ am: new Date().toISOString(), zeilen: {} }) }]); return { am: 'x' }; };
TEST.rpc.erp_teststand_zuruecksetzen = () => ({ geloescht: { erp_belege: 2 }, wieder: {}, geaendert: { erp_artikel: 1 } });
"""
        br, pg, pf = start(p, True)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-teststand-knopf]", timeout=8000)
        pg.click("[data-erp-teststand-knopf]"); pg.wait_for_selector("[data-erp-teststand]")
        pruefe(pg.locator("[data-erp-teststand-zurueck]").is_disabled(), "Ohne gemerkten Stand kein Zurücksetzen")
        pg.click("[data-erp-teststand-merken]"); pg.wait_for_selector("[data-erp-teststand-am]", timeout=5000)
        pg.click("[data-erp-teststand-zurueck]"); pg.wait_for_timeout(300)
        pg.locator(".dialog-huelle button", has_text="Zurücksetzen").last.click(); pg.wait_for_timeout(800)
        namen = [x["name"] for x in pg.evaluate("TEST.protokoll") if x.get("art") == "rpc"]
        pruefe("erp_teststand_merken" in namen and "erp_teststand_zuruecksetzen" in namen, "Merken und Zurücksetzen rufen den Server: %s" % namen)
        pruefe("Belege 2" in pg.inner_text("body"), "Meldung nennt, was zurückgesetzt wurde")
        br.close()
print("Fehler:", "keine" if not fehler else fehler)
