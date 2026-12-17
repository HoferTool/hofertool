# FA-Stand je Arbeitsgang (seit 1.987.0): Zwischen- und Endkontrolle in der QS
# starten und mit Visum quittieren, ZA extern bis zum vollen Wareneingang,
# Stand des aktuellen Arbeitsgangs in der FA-Liste des HOFER-ERP
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ const j = TEST.daten.jobs[0]; j.fa_nr = '2026008600'; j.plan_status = 'fertig'; j.job_number = '10007-0589';
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
const ag = (pos, bez, x) => Object.assign({ pos, bez }, x || {});
TEST.daten.erp_partner = [{ id: 'l1', art: 'lieferant', nr: '70001', name: 'Galvanik AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008600', status: 'offen', datum: '2026-11-30', daten: { aus_knopf: true,
  planwand: { job_id: j.id, stand: 'geplant' },
  ap: [ag(10, 'Material bereitstellen'), ag(20, 'Maschine einrichten'), ag(30, 'Erstteilprüfung'), ag(40, 'Drehen komplett'),
       ag(50, 'Waschen fettfrei'), ag(60, 'Zwischenkontrolle'), ag(70, 'ZA extern Galvanik', { extern: true }), ag(80, 'Endkontrolle'), ag(90, 'Versand/Einlagern')] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 100, einheit: 'Stk', daten: { idx: 'B' } }];
TEST.daten.erp_bewegungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bedingungen = []; })();
// Seit 1.995.0 ist das ERP eine eigene App; der Test wechselt mit denselben Daten zwischen ERP und QS
TEST.erpImTool = true;
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def qs(pg):
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(300); pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(1200)
def ap(pg):
    return pg.evaluate("TEST.daten.erp_belege.find(b => b.id === 'f1').daten.ap")
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    # ERP: FA-Liste zeigt Waschen fettfrei als aktuellen Arbeitsgang
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    z = pg.locator("[data-erp-fa-ag]")
    pruefe("Liste: Waschen fettfrei aktuell", z.count() == 1 and "Waschen fettfrei" in z.first.inner_text())
    # QS: Zwischenkontrolle steht an
    qs(pg)
    pruefe("Zwischenkontrolle steht an", pg.locator("[data-pbfa='2026008600'][data-pbfa-art='zwischen']").count() == 1)
    # Seit 1.1283.0: Skip auch bei FA-Kontrollen (Patrick 17. Dezember 2026)
    pruefe("Skip-Knopf da", pg.locator("[data-pbfa-skip='2026008600']").count() == 1)
    pg.click("[data-pbfa-skip='2026008600']"); pg.wait_for_timeout(400)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(1200)
    a = ap(pg)[5]
    pruefe("übersprungen mit Visum Skip", bool(a.get("erledigt_am")) and a.get("visum") == "Skip")
    pruefe("Bemerkung Skip", "Skip" in (a.get("bemerkung") or ""))
    pruefe("nicht mehr in der Spalte", pg.locator("[data-pbfa='2026008600']").count() == 0)
    # Strg + Z holt die Zwischenkontrolle zurück
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(1200)
    pruefe("Rückgängig: wieder offen", not ap(pg)[5].get("erledigt_am"))
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
