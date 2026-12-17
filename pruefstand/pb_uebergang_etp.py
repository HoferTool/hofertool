# Übergang auf die digitale ETP (seit 1.1293.0, Patrick 17. Dezember 2026): Aufträge, die vor dem
# 18. Dezember 2026 gestartet sind und keine ETP in der App haben, stehen trotzdem in Zwischen- bzw.
# Endkontrolle an (laufende immer, fertige nur mit offenem FA und offener Endkontrolle). Später
# gestartete brauchen weiter die ETP. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}, timezone_id="Europe/Zurich").new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("""() => {
      TEST.daten.pruef_stamm = []; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
      const vor = '2026-12-10T08:00:00Z', nach = '2026-12-18T08:00:00Z', ende = new Date(Date.now() - 2*86400000).toISOString();
      const ap = (endErledigt) => [{ pos: 30, bez: 'Erstteilprüfung' }, { pos: 40, bez: 'Drehen komplett' }, { pos: 60, bez: 'Endkontrolle', erledigt_am: endErledigt || null }];
      TEST.daten.jobs.push(
        { id: 'ju1', job_number: '66666-0001', fa_nr: '2026009001', plan_status: 'laeuft', started_at: vor, planned_from: '2026-12-10', target_quantity: 100 },
        { id: 'ju2', job_number: '66666-0002', fa_nr: '2026009002', plan_status: 'laeuft', started_at: nach, planned_from: '2026-12-18', target_quantity: 100 },
        { id: 'ju3', job_number: '66666-0003', fa_nr: '2026009003', plan_status: 'fertig', started_at: vor, ended_at: ende, planned_from: '2026-12-01', target_quantity: 100 },
        { id: 'ju4', job_number: '66666-0004', fa_nr: '2026009004', plan_status: 'fertig', started_at: vor, ended_at: ende, planned_from: '2026-12-01', target_quantity: 100 },
        { id: 'ju5', job_number: '66666-0005', fa_nr: '2026009005', plan_status: 'fertig', started_at: vor, ended_at: ende, planned_from: '2026-12-01', target_quantity: 100 });
      TEST.daten.erp_belege = [
        { id: 'b3', typ: 'fertigung', nr: '2026009003', status: 'offen', daten: { ap: ap() } },
        { id: 'b4', typ: 'fertigung', nr: '2026009004', status: 'abgeschlossen', daten: { ap: ap() } },
        { id: 'b5', typ: 'fertigung', nr: '2026009005', status: 'offen', daten: { ap: ap('2026-12-12T10:00:00Z') } }];
    }""")
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(800)
    if pg.locator("[data-pbtodosuche=endkontrolle]").count(): pg.fill("[data-pbtodosuche=endkontrolle]", "66666"); pg.wait_for_timeout(400)
    da = lambda jid: pg.locator(f"[data-pbtodo=endkontrolle] [data-pbtodoauftrag={jid}]").count() == 1
    pruefe(da("ju1"), "laufend, vor dem Stichtag, ohne ETP: Zwischenkontrolle steht an")
    pruefe(not da("ju2"), "laufend, nach dem Stichtag, ohne ETP: steht nicht an")
    pruefe(da("ju3"), "fertig, FA offen, Endkontrolle offen: steht an")
    pruefe(not da("ju4"), "fertig, FA abgeschlossen: steht nicht an")
    pruefe(not da("ju5"), "fertig, Endkontrolle im FA quittiert: steht nicht an")
    pruefe(not pf, "keine Skriptfehler " + str(pf[:2]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
