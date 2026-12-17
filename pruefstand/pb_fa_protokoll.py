# Seit 1.1296.0 (Patrick 17. Dezember 2026: „bei End- oder Zwischenkontrolle soll man immer
# das Protokoll sehen und unten dann Visum geben können“, „auch WS-Mitglieder“): der Eintrag
# einer FA-Kontrolle öffnet das Prüfprotokoll, die Visum-Auswahl hat alle Leute der Werkstatt,
# Abschliessen quittiert den Arbeitsgang des FA mit dem Visum.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ const j = TEST.daten.jobs[0]; j.fa_nr = '2026008600'; j.plan_status = 'fertig'; j.job_number = '10007-0589';
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
// Werkstatt-Person ohne Kürzel im Konto
TEST.daten.profiles.push({ id: 'u9', email: 'm@x', full_name: 'Marco Werkstatt', role: 'mechaniker', is_active: true, parks: [], initialen: null, einstellungen: {} });
TEST.daten.profiles.push({ id: 'u8', email: 'p@x', full_name: 'Planwand Geraet', role: 'planwand', is_active: true, parks: [], initialen: null, einstellungen: {} });
const ag = (pos, bez, x) => Object.assign({ pos, bez }, x || {});
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008600', status: 'offen', datum: '2026-11-30', daten: { aus_knopf: true,
  planwand: { job_id: j.id, stand: 'geplant' },
  ap: [ag(10, 'Material bereitstellen'), ag(20, 'Maschine einrichten'), ag(30, 'Erstteilprüfung'), ag(40, 'Drehen komplett'),
       ag(50, 'Waschen fettfrei'), ag(60, 'Zwischenkontrolle'), ag(80, 'Endkontrolle'), ag(90, 'Versand/Einlagern')] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 100, einheit: 'Stk', daten: { idx: 'B' } }];
TEST.daten.erp_bewegungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bedingungen = [];
TEST.daten.pruef_stamm = [{ hoco_nr: '10007-0589', arten: ['erstteil'], kopf: {}, zeilen: [
  { id: 'n1', nr: '1', soll: 'Ø 5 ±0.05', pm: 'Mikrometer' } ] }];
TEST.daten.pruefprotokolle = []; })();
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
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    qs(pg)
    pruefe("Zwischenkontrolle steht an", pg.locator("[data-pbfa='2026008600'][data-pbfa-art='zwischen']").count() == 1)
    pg.click("[data-pbfa-starten='2026008600']")
    pg.wait_for_timeout(1500)
    # Prüfmasse ohne Visum: „Ja, stimmen“ (die Frage gab es schon vorher)
    if pg.locator(".dialog [data-ja]").count(): pg.locator(".dialog [data-ja]").first.click(); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-pbprotokolloffen]", timeout=8000)
    pruefe("Protokoll offen statt Fenster", pg.locator("[data-pbk]").count() == 0)
    pruefe("als Zwischenkontrolle", pg.locator("[data-pbkontrolle='zwischen'].pb-wahl--an").count() == 1)
    pr = pg.evaluate("TEST.daten.pruefprotokolle.map(p => ({ job: p.job_id, k: p.kopf.kontrolle, art: p.kopf.art }))")
    pruefe("Protokoll am Auftrag angelegt", len(pr) == 1 and pr[0]["art"] == "endkontrolle" and pr[0]["k"] == "zwischen")
    opts = pg.locator("[data-pbvisum]").last.locator("option").all_inner_texts()
    pruefe("Visum: Werkstatt-Person MW dabei", "MW" in opts)
    pruefe("Visum: QS weiter dabei", "RJ" in opts)
    pruefe("Visum: kein Gerätekonto", "PG" not in opts)
    pg.locator("input[name=pb-entscheid]").first.check(); pg.wait_for_timeout(200)
    pg.click("#pb-abschliessen"); pg.wait_for_timeout(800)
    for _ in range(3):
        if pg.locator("#pb-sig").count(): break
        if pg.locator("[data-ja]").count(): pg.locator("[data-ja]").first.click(); pg.wait_for_timeout(600)
    pg.wait_for_selector("#pb-sig-visum")
    lang = pg.locator("#pb-sig-visum option").all_inner_texts()
    pruefe("Abschliessen: Name dabei", any("Marco Werkstatt" in o for o in lang))
    pg.select_option("#pb-sig-visum", "MW"); pg.click("#pb-sig-ok"); pg.wait_for_timeout(2000)
    for _ in range(3):
        if pg.locator("[data-nein]").count(): pg.locator("[data-nein]").first.click(); pg.wait_for_timeout(600)
    a = pg.evaluate("TEST.daten.erp_belege.find(b => b.id === 'f1').daten.ap")[5]
    pruefe("Arbeitsgang quittiert mit Visum MW", bool(a.get("erledigt_am")) and a.get("visum") == "MW")
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
