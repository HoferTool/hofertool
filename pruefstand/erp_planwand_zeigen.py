# „In der Planwand anzeigen“ im Lieferplan eines Auftrags (1.1297.0): markiert den Balken,
# öffnet das Auftragsfenster nicht. Zuerst der Planwand-Auftrag des FA zur Position, sonst
# einer mit derselben Artikelnummer. Dazu der Empfang aus der ERP-App über BroadcastChannel.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
const j5 = TEST.daten.jobs[4], j8 = TEST.daten.jobs[7];
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', name: 'Kunde AG', daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: j5.job_number, idx: 'A', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} },
  { id: 'a2', art: 'hofer', nr: '99999-0001', idx: 'A', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.erp_belege = [{ id: 'au1', typ: 'auftrag', nr: '2026009001', status: 'offen', partner_id: 'k1', datum: '2026-12-01', daten: {} },
  { id: 'f1', typ: 'fertigung', nr: '2026009100', status: 'offen', datum: '2026-12-02', bezug_id: 'au1',
    daten: { kunde_auftrag: { id: 'au1', nr: '2026009001', pos: 2, position_id: 'ap2' }, planwand: { job_id: j8.id } } }];
TEST.daten.erp_positionen = [
  { id: 'ap1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 100, einheit: 'Stk', preis: 1, daten: { abrufe: [{ termin: '2026-12-20', menge: 100 }] } },
  { id: 'ap2', beleg_id: 'au1', pos: 2, artikel_id: 'a1', menge: 50, einheit: 'Stk', preis: 1, daten: { abrufe: [{ termin: '2026-12-22', menge: 50 }] } },
  { id: 'ap3', beleg_id: 'au1', pos: 3, artikel_id: 'a2', menge: 10, einheit: 'Stk', preis: 1, daten: { abrufe: [{ termin: '2026-12-23', menge: 10 }] } }];
TEST.daten.erp_bewegungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bedingungen = [];
window.J5 = j5.id; window.J8 = j8.id;
})();
TEST.erpImTool = true;
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def seite(ctx, pfad="index.html"):
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.goto(f"http://127.0.0.1:{PORT}/" + pfad, wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    return pg
def angewaehlt(pg):
    return pg.evaluate("[...document.querySelectorAll('.pw-balken--angewaehlt')].map(e => e.dataset.auftrag)")
def zur_position(pg, nr):
    # Im Prüfstand läuft das ERP im selben Tab: sein Fenster liegt noch über der Planwand
    for _ in range(4):
        if pg.locator("[data-erp-beleg]").count() == 0: break
        pg.keyboard.press("Escape"); pg.wait_for_timeout(250)
        if pg.locator(".dialog-huelle [data-ja]").count(): pg.click(".dialog-huelle [data-ja]"); pg.wait_for_timeout(250)
    pg.evaluate("TEST.erpAlle = true; location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='auftrag']")
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(500)
    pg.locator("tr:has-text('2026009001')").first.click(); pg.wait_for_selector("[data-erp-beleg]")
    pg.locator("[data-erp-beleg]").last.locator("tr.erp-posreihe").nth(nr - 1).click()
    pg.wait_for_selector("[data-erp-planwand-zeigen]")
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1400, "height": 950})
    # Routen am ganzen Kontext, damit auch ein neu geöffnetes Fenster die nachgebildeten Daten hat
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        ctx.route(u, lambda r: r.abort())
    pg = seite(ctx)
    j5, j8 = pg.evaluate("[J5, J8]")
    # 1) Position ohne FA: Planwand-Auftrag mit derselben Artikelnummer
    zur_position(pg, 1)
    pruefe("Knopf in der Position mit Lieferplan", pg.locator("[data-erp-planwand-zeigen]").count() >= 1)
    pg.locator("[data-erp-planwand-zeigen]").first.click()
    pg.wait_for_selector(".pw-balken--angewaehlt", timeout=8000); pg.wait_for_timeout(400)
    pruefe("Planwand zeigt den Artikel markiert: %s" % angewaehlt(pg), angewaehlt(pg) == [j5])
    pruefe("Auftragsfenster nicht geöffnet", pg.locator("#pw-inhalt").count() == 1 and pg.locator(".auftrag-dialog, [data-auftragsfenster]").count() == 0)
    print("offene Dialoge:", pg.evaluate("[...document.querySelectorAll('.dialog')].map(d => (d.className + ' ' + (d.querySelector('h2,h3')||{}).textContent).slice(0,80))"))
    # 2) Position mit FA: dessen Planwand-Auftrag geht vor der Artikelnummer
    zur_position(pg, 2)
    pg.locator("[data-erp-planwand-zeigen]").nth(1).click()
    pg.wait_for_timeout(1500)
    pruefe("FA-Auftrag markiert: %s" % angewaehlt(pg), angewaehlt(pg) == [j8])
    # 3) Artikel ohne Planwand-Auftrag: Meldung, bleibt im ERP
    zur_position(pg, 3)
    pg.locator("[data-erp-planwand-zeigen]").nth(2).click(); pg.wait_for_timeout(800)
    pruefe("Meldung ohne Auftrag", "kein Auftrag auf der Planwand" in pg.locator("body").inner_text() and "#/erp" in pg.url)
    # 4) Empfang aus der ERP-App: zweiter Tab fragt per BroadcastChannel, nur der zuletzt benutzte zeigt
    pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(500)
    pg.bring_to_front(); pg.mouse.click(5, 300)
    erp = seite(ctx)
    antworten = erp.evaluate("""() => new Promise((ok) => {
      const k = new BroadcastChannel('hofer-planwand-zeigen'); const a = [];
      k.onmessage = (e) => { if (e.data.art === 'da' && e.data.frage === 'x') a.push(e.data); };
      k.postMessage({ art: 'wer', frage: 'x' });
      setTimeout(() => { a.sort((u, v) => v.zuletzt - u.zuletzt); k.postMessage({ art: 'zeige', tab: a[0] && a[0].tab, id: '%s' }); ok(a.length); }, 400);
    })""" % j5)
    pruefe("Beide HoferTool-Tabs antworten: %s" % antworten, antworten == 2)
    pg.wait_for_timeout(2500)
    # Im Prüfstand ist auch der fragende Tab ein HoferTool-Tab; es zählt, dass genau einer springt
    a1 = angewaehlt(pg) if "#/planwand" in pg.url else None
    a2 = angewaehlt(erp) if "#/planwand" in erp.url else None
    pruefe("Genau ein Tab zeigt die Planwand mit Markierung: %s / %s" % (a1, a2), (a1 == [j5]) != (a2 == [j5]) and (a1 is None or a2 is None))
    # 5) Echte ERP-App (…/erp/): Knopf schickt den Auftrag an den HoferTool-Tab, die ERP-App bleibt
    erp.close()
    pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(500); pg.mouse.click(5, 300)
    app = seite(ctx, "erp/index.html")
    app.evaluate("TEST.erpAlle = true"); app.wait_for_selector("[data-erp-reiter='auftrag']")
    app.click("[data-erp-reiter='auftrag']"); app.wait_for_timeout(500)
    app.locator("tr:has-text('2026009001')").first.click(); app.wait_for_selector("[data-erp-beleg]")
    app.locator("[data-erp-beleg]").last.locator("tr.erp-posreihe").nth(1).click(); app.wait_for_selector("[data-erp-planwand-zeigen]")
    app.locator("[data-erp-planwand-zeigen]").nth(1).click()
    pg.wait_for_timeout(2500)
    pruefe("Aus der ERP-App: HoferTool-Tab markiert FA-Auftrag: %s" % (angewaehlt(pg) if "#/planwand" in pg.url else pg.url), "#/planwand" in pg.url and angewaehlt(pg) == [j8])
    pruefe("ERP-App bleibt im ERP und meldet es", "/erp/" in app.url and "#/planwand" not in app.url and "auf der Planwand markiert" in app.locator("body").inner_text())
    # 6) Kein HoferTool-Fenster offen: erst fragen, dann öffnet der Klick die Planwand (ohne Pop-up-Sperre)
    pg.close()
    app.locator("[data-erp-planwand-zeigen]").nth(0).click()
    app.wait_for_selector(".dialog-huelle [data-ja]", timeout=5000)
    pruefe("Frage „Planwand öffnen?“", "Planwand öffnen" in app.locator(".dialog-huelle").last.inner_text())
    with ctx.expect_page() as neu_info:
        app.click(".dialog-huelle [data-ja]")
    neu = neu_info.value
    neu.wait_for_selector(".pw-balken--angewaehlt", timeout=10000); neu.wait_for_timeout(400)
    pruefe("Neues Fenster zeigt Planwand mit Markierung: %s" % angewaehlt(neu), angewaehlt(neu) == [j5])
    ctx.close(); br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
