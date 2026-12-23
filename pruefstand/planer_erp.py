# Planer mit Daten aus dem HOFER-ERP (Vorschau seit 1.1321.0, Wunsch Patrick 23. Dezember 2026):
# Stand aus der ERP-Bestellung, Vorschlag offener ERP-Bestellung, Bestellung im ERP vorbereiten,
# Kundentermine aus offenen ERP-Aufträgen, Schalter ERP an/aus.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("PLANER_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

DATEN = """;
(function(){
  const J = TEST.daten.jobs;
  const iso = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const g = J.filter(j => j.plan_status === 'geplant');
  const setz = (j, bez, menge, tag) => { j.material_bez = bez; j.material_menge = menge; j.planned_from = iso(tag); j.planned_days = 5; j.planned_to = null; };
  setz(g[0], '1.4305 rd 12 h9', '200 kg · Notz 2026009001', 3);
  setz(g[1], '11SMnPb30 rd 16', '100 kg 2026009002', 3);
  setz(g[2], 'CuZn39Pb3 sw 10', '', 4);
  setz(g[3], 'CuZn39Pb3 rd 8', '50 kg 2026009999', 4);
  setz(g[4], '1.4305 rd 20 h9', '', 5);
  TEST.erpJobs = g.slice(0, 5).map(j => j.job_number);
  J.push({ id: 'h1', job_number: '19999-h1', machine_id: 'm-l1', plan_status: 'fertig', planned_from: '2026-05-01',
    ended_at: '2026-06-01T10:00:00Z', material_bez: '1.4305 rd 20 h9', material_menge: '100 kg · Notz 2026001111' });
  TEST.daten.app_config = TEST.daten.app_config || [];
  TEST.daten.app_config.push({ schluessel: 'material_lieferanten', wert: JSON.stringify([{ name: 'Notz', tage: 2 }, { name: 'Steeltec', tage: 3 }]) });
  const D = TEST.daten;
  D.erp_partner = [{ id: 'p-notz', nr: '70001', name: 'Notz Metall AG', art: 'lieferant', aktiv: true, daten: {} },
    { id: 'p-st', nr: '70002', name: 'Steeltec AG', art: 'lieferant', aktiv: true, daten: {} },
    { id: 'p-k', nr: '10001', name: 'Faulhaber SA', art: 'kunde', aktiv: true, daten: {} }];
  D.erp_artikel = [{ id: 'a1', nr: '1.4305 rd 12 h9', bezeichnung: '1.4305 rd 12 h9', art: 'rohmaterial', einheit: 'kg', daten: {} },
    { id: 'a2', nr: '11SMnPb30 rd 16', bezeichnung: '11SMnPb30 rd 16', art: 'rohmaterial', einheit: 'kg', daten: {} },
    { id: 'a3', nr: 'CuZn39Pb3 sw 10', bezeichnung: 'CuZn39Pb3 sw 10', art: 'rohmaterial', einheit: 'kg', daten: {} },
    { id: 'a4', nr: '1.4305 rd 20 h9', bezeichnung: '1.4305 rd 20 h9', art: 'rohmaterial', einheit: 'kg', daten: {} },
    { id: 'a5', nr: g[0].job_number, bezeichnung: 'Welle', art: 'hofer', einheit: 'Stk', daten: {} }];
  D.erp_belege = [
    { id: 'b1', typ: 'bestellung', nr: '2026009001', art: 'einzel', status: 'offen', partner_id: 'p-notz', datum: iso(-10), daten: {} },
    { id: 'b2', typ: 'bestellung', nr: '2026009002', art: 'einzel', status: 'offen', partner_id: 'p-st', datum: iso(-5), daten: {} },
    { id: 'b3', typ: 'bestellung', nr: '2026009003', art: 'einzel', status: 'offen', partner_id: 'p-notz', datum: iso(-2), daten: {} },
    { id: 'b4', typ: 'auftrag', nr: '2026007777', art: 'einzel', status: 'offen', partner_id: 'p-k', datum: iso(-30), daten: {} }];
  D.erp_positionen = [
    { id: 'q1', beleg_id: 'b1', pos: 10, artikel_id: 'a1', menge: 200, einheit: 'kg', termin: iso(1), daten: { lieferungen_gw: [{ menge: 200, datum: iso(-1) }] } },
    { id: 'q2', beleg_id: 'b2', pos: 10, artikel_id: 'a2', menge: 100, einheit: 'kg', termin: iso(30), daten: {} },
    { id: 'q3', beleg_id: 'b3', pos: 10, artikel_id: 'a3', menge: 300, einheit: 'kg', termin: iso(2), daten: {} },
    { id: 'q4', beleg_id: 'b4', pos: 10, artikel_id: 'a5', menge: 1000, einheit: 'Stk', termin: iso(2),
      daten: { abrufe: [{ kw: '01/27', menge: 1000, termin: iso(2) }] } }];
})();
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1366, "height": 1024}, has_touch=True)
    haupt = ctx.new_page()
    pf = []
    ctx.on("page", lambda neu: neu.on("pageerror", lambda e: pf.append(str(e)[:300])))
    haupt.on("pageerror", lambda e: pf.append(str(e)[:300]))
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DATEN))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        ctx.route(u, lambda r: r.abort())
    haupt.goto(f"http://127.0.0.1:{PORT}/index.html#/planwand", wait_until="domcontentloaded")
    haupt.wait_for_selector("#pw-planer", timeout=15000); haupt.wait_for_timeout(800)
    with haupt.expect_popup() as tab:
        haupt.click("#pw-planer")
    pg = tab.value
    pg.wait_for_selector("#pad-planer", timeout=20000); pg.wait_for_timeout(1200)
    jobs = pg.evaluate("TEST.erpJobs")
    zeile = lambda n: pg.locator(f"[data-plzeile='{n}']").first
    pruefe(pg.locator("#pl-erp", has_text="ERP an").count() == 1, "Schalter ERP an")
    pruefe(pg.locator("#pl-erp-fehler").count() == 0, "kein ERP-Fehler " + (pg.locator("#pl-erp-fehler").inner_text() if pg.locator("#pl-erp-fehler").count() else ""))
    sicht = lambda k: (pg.click(f"[data-plsicht='{k}']"), pg.wait_for_timeout(400))
    t2 = zeile(jobs[2]).inner_text().replace("\n", " ")
    pruefe("Im ERP offen: 2026009003" in t2, "Vorschlag offene ERP-Bestellung: " + t2[:160])
    pruefe(pg.locator("[data-pldring]").count() >= 2, "Zu bestellen mit Dringlichkeit")
    pg.screenshot(path=BILD + "/planer-erp.png")
    sicht("bestellt")
    t1 = zeile(jobs[1]).inner_text().replace("\n", " ")
    pruefe("nach Start" in t1 and "kommt" in t1, "Termin aus dem ERP, nach Start: " + t1[:160])
    pruefe(pg.locator("[data-pllieferant='Steeltec']").locator(f"[data-plzeile='{jobs[1]}']").count() == 1, "Gruppe Steeltec aus dem ERP-Namen")
    t3 = zeile(jobs[3]).inner_text().replace("\n", " ")
    pruefe("nicht im ERP" in t3, "Nummer nicht im ERP: " + t3[:160])
    pg.screenshot(path=BILD + "/planer-erp-bestellt.png")
    sicht("da")
    z0 = zeile(jobs[0])
    pruefe(z0.count() == 1 and "eingegangen" in z0.inner_text(), "ganz eingegangen = da")
    sicht("bestellen")
    kunde = pg.locator("[data-pltodo='kunde']")
    pruefe(kunde.count() == 1 and jobs[0] in kunde.first.inner_text(), "Kundentermin in Gefahr als Todo")
    pruefe(pg.locator("#pl-zahl-kunde b").inner_text().strip() == "1", "Kachel Kundentermin in Gefahr = 1")
    pg.screenshot(path=BILD + "/planer-erp.png")
    # Im ERP bestellen bei Notz (1.4305 rd 20 h9 fehlt, früher bei Notz)
    knopf = pg.locator("[data-plerpbestellen='Notz']")
    pruefe(knopf.count() == 1, "Knopf Im ERP bestellen bei Notz")
    if knopf.count():
        knopf.click(); pg.wait_for_timeout(2500)
        dlg = pg.locator(".dialog").last
        txt = dlg.inner_text() if dlg.count() else ""
        werte = pg.evaluate("[...document.querySelectorAll('.dialog input, .dialog select')].map(e => e.tagName === 'SELECT' ? (e.selectedOptions[0] || {}).text : e.value).join(' | ')")
        pruefe("Notz" in (txt + werte) and "1.4305 rd 20 h9" in (txt + werte), "Bestellfenster mit Notz und Material: " + werte[:300])
        pg.screenshot(path=BILD + "/planer-erp-bestellung.png")
        pruefe(len([r for r in pg.evaluate("TEST.daten.erp_belege") if r.get("typ") == "bestellung"]) == 3, "nichts gespeichert ohne Speichern")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
        # Fragt das Fenster beim Schliessen nach, Nein/Verwerfen wählen
        for sel in ["#nf-ja", ".dialog button:has-text('Verwerfen')", ".dialog button:has-text('Schliessen')"]:
            if pg.locator(sel).count(): pg.locator(sel).first.click(); pg.wait_for_timeout(400); break
    # Schalter aus: alles wie vorher
    pg.locator("#pl-erp").click(); pg.wait_for_timeout(1500)
    pruefe(pg.locator("#pl-erp", has_text="ERP aus").count() == 1, "Schalter aus")
    pruefe(pg.locator("[data-pltodo='kunde']").count() == 0 and pg.locator("[data-plerp='vorschlag']").count() == 0, "ohne ERP keine ERP-Angaben")
    pg.click("[data-plsicht='bestellt']"); pg.wait_for_timeout(400)
    pruefe(zeile(jobs[0]).count() == 1, "ohne ERP wieder bestellt aus dem Text")
    pruefe(not pf, "keine Fehler im Browser " + str(pf[:3]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
