# Neuer FA aus der Planwand erscheint im offenen HOFER-ERP ohne Neuladen (1.1251.1, Patrick
# 15. Dezember 2026: „warum sehe ich den fa hier nicht“). Das ERP lud seine Daten nur beim Öffnen;
# faAusPlanwand meldet jetzt über BroadcastChannel, die ERP-Fenster laden nach.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.evaluate("location.hash='#/erp'")
    pg.wait_for_url("**/erp/#/erp", timeout=10000)
    pg.wait_for_selector("[data-erp-held]", timeout=15000)
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(500)
    pruefe(pg.locator("text=2026999001").count() == 0, "neuer FA noch nicht in der Liste")
    # Ein anderes Fenster legt den FA an (hier direkt in die Testdaten) und meldet es
    pg.evaluate("""() => { const k = (TEST.daten.erp_partner || [])[0] || {}; const a = (TEST.daten.erp_artikel || [])[0] || {};
      TEST.daten.erp_belege = TEST.daten.erp_belege || []; TEST.daten.erp_positionen = TEST.daten.erp_positionen || [];
      TEST.daten.erp_belege.push({ id: 'fa-neu', typ: 'fertigung', nr: '2026999001', art: 'einzel', status: 'offen', partner_id: k.id || null,
        datum: '2026-12-15', bezug_id: null, daten: { lager_fa: true, ap: [] } });
      TEST.daten.erp_positionen.push({ id: 'fa-neu-p', beleg_id: 'fa-neu', pos: 10, artikel_id: a.id || null, menge: 6900, einheit: 'Stk', daten: {} }); }""")
    zweit = pg.context.new_page()
    zweit.goto(pg.url.split("#")[0].replace("/erp/", "/") + "leer-xyz.html", wait_until="domcontentloaded")
    zweit.evaluate("new BroadcastChannel('hofer-erp-geaendert').postMessage({ was: 'fertigung' })")
    pg.wait_for_timeout(2500)
    pruefe(pg.locator("text=2026999001").count() >= 1, "neuer FA erscheint nach der Meldung")
    # FA löschen löst den Planwand-Auftrag und nimmt die WBG mit („durchgängig überall“)
    pg.evaluate("""() => { TEST.daten.jobs = TEST.daten.jobs || []; TEST.daten.dokumente = TEST.daten.dokumente || [];
      TEST.daten.jobs.push({ id: 'jfa', job_number: '10129-0022', fa_nr: '2026999001', fa_erstellt: true, wbg_url: 'https://example.invalid/wbg-x.pdf' });
      TEST.daten.dokumente.push({ id: 'dwbg', art: 'wbg', datei_url: 'https://example.invalid/wbg-x.pdf', titel: 'WBG 2026999001' }); }""")
    pg.locator("tr:has-text('2026999001')").first.click(); pg.wait_for_timeout(600)
    f = pg.locator("[data-erp-beleg='2026999001'][data-erp-typ='fertigung']"); f.wait_for(timeout=5000)
    f.locator("button.knopf--gefahr:has-text('Löschen')").click(); pg.wait_for_timeout(500)
    frage = pg.locator(".dialog-huelle").last.inner_text()
    pruefe("verliert die FA Nr." in frage and "WBG" in frage, "Nachfrage nennt Auftrag und WBG: " + frage[:160])
    pg.locator(".dialog-huelle").last.locator(".knopf--gefahr").click(); pg.wait_for_timeout(1200)
    j = [x for x in pg.evaluate("() => TEST.daten.jobs") if x["id"] == "jfa"][0]
    pruefe(j.get("fa_nr") is None and j.get("fa_erstellt") is False and j.get("wbg_url") is None, "Auftrag ohne FA Nr. und WBG: %s" % j)
    pruefe(not [x for x in pg.evaluate("() => TEST.daten.dokumente") if x["id"] == "dwbg"], "WBG-Dokument weg")
    pruefe(not [x for x in pg.evaluate("() => TEST.daten.erp_belege") if x["id"] == "fa-neu"], "FA gelöscht")
    br.close()
pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
print("Fehler:", "; ".join(fehler) if fehler else "keine")
