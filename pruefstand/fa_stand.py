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
    pg.click("[data-pbfa-starten='2026008600']"); pg.wait_for_timeout(1000)
    pruefe("gestartet gemerkt", bool(ap(pg)[5].get("begonnen_am")))
    # Seit 1.1246.0: Starten öffnet gleich das Kontrollfenster (Bemerkung links, Zeichnung rechts)
    pruefe("Kontrollfenster offen", pg.locator("[data-pbk='2026008600']").count() == 1)
    pruefe("Zeichnungsbereich da", pg.locator("[data-pbk] .pbk__zeichnung").count() == 1)
    pg.fill("[data-pbk-bemerkung]", "Gewinde nachgemessen")
    pg.click("[data-pbk-spaeter]"); pg.wait_for_timeout(1000)
    pruefe("Später schliesst", pg.locator("[data-pbk]").count() == 0)
    pruefe("Bemerkung als Entwurf gemerkt", ap(pg)[5].get("bemerkung") == "Gewinde nachgemessen" and not ap(pg)[5].get("erledigt_am"))
    pg.click("[data-pbfa-quittieren='2026008600']"); pg.wait_for_selector("[data-pbk-visum]")
    pruefe("Bemerkung wieder da", pg.input_value("[data-pbk-bemerkung]") == "Gewinde nachgemessen")
    pg.wait_for_timeout(500)
    pg.select_option("[data-pbk-visum]", "T.E")
    pg.fill("[data-pbk-bemerkung]", "Gewinde nachgemessen, alles i.O.")
    pg.screenshot(path="/tmp/fa_erledigt.png")
    pg.click("[data-pbk-quittieren]"); pg.wait_for_timeout(1000)
    pruefe("Fenster nach Quittieren zu", pg.locator("[data-pbk]").count() == 0)
    a = ap(pg)[5]
    pruefe("quittiert mit Visum", bool(a.get("erledigt_am")) and a.get("visum") == "T.E")
    pruefe("Beschreibung gespeichert", a.get("bemerkung") == "Gewinde nachgemessen, alles i.O.")
    pruefe("danach ZA extern: nichts in der QS", pg.locator("[data-pbfa='2026008600']").count() == 0)
    # ZA-Bestellung angelegt und voll eingegangen: Endkontrolle steht an
    pg.evaluate("""TEST.daten.erp_belege.push({ id: 'be1', typ: 'bestellung', nr: '20260001', status: 'offen', partner_id: 'l1', daten: { fremdleistung: true, fa_id: 'f1', fa_nr: '2026008600', ag_pos: 70 } });
      TEST.daten.erp_positionen.push({ id: 'bp1', beleg_id: 'be1', pos: 10, artikel_id: 'a1', menge: 100, daten: {} });
      TEST.daten.erp_bewegungen.push({ id: 'bw1', artikel_id: 'a1', idx: 'B', charge: 'WE-1', menge: 100, art: 'eingang', beleg_id: 'be1', position_id: 'bp1', am: '2026-11-30T10:00:00Z' });""")
    qs(pg)
    pruefe("Endkontrolle steht an", pg.locator("[data-pbfa='2026008600'][data-pbfa-art='end']").count() == 1)
    # Langläufer: Teilmenge eingelagert, Stand zeigt sie dazu
    pg.evaluate("TEST.daten.erp_bewegungen.push({ id: 'bw2', artikel_id: 'a1', idx: 'B', charge: '2026008600', menge: 30, art: 'fertig', beleg_id: 'f1', position_id: 'p1', am: '2026-11-30T11:00:00Z' })")
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(300)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    t = pg.locator("[data-erp-fa-teil]")
    pruefe("Teilmenge im Stand", t.count() == 1 and "30 von 100" in t.first.inner_text())
    # Langläufer: ohne gestartete Endkontrolle bleibt der Stand in Drehen komplett (neuer FA f2)
    pg.evaluate("""const f = TEST.daten.erp_belege.find(b => b.id === 'f1'); const f2 = JSON.parse(JSON.stringify(f));
      f2.id = 'f2'; f2.nr = '2026008601'; f2.daten.ap.forEach(x => { delete x.begonnen_am; delete x.erledigt_am; delete x.visum; });
      TEST.daten.erp_belege.push(f2);
      TEST.daten.erp_positionen.push({ id: 'p2', beleg_id: 'f2', pos: 10, artikel_id: 'a1', menge: 1000, daten: { idx: 'B' } });
      TEST.daten.erp_bewegungen.push({ id: 'bw3', artikel_id: 'a1', idx: 'B', charge: '2026008601', menge: 200, art: 'fertig', beleg_id: 'f2', position_id: 'p2', am: '2026-11-30T12:00:00Z' });
      const j = JSON.parse(JSON.stringify(TEST.daten.jobs[0])); j.id = 'job-ll'; j.fa_nr = '2026008601'; j.plan_status = 'laeuft'; TEST.daten.jobs.push(j);""")
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(300)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    pruefe("Langläufer bleibt in Drehen komplett", pg.locator("[data-erp-fa-ag='drehen']").count() == 2)
    pg.evaluate("TEST.daten.jobs.find(j => j.id === 'job-ll').plan_status = 'fertig'")
    qs(pg)
    pruefe("Langläufer fertig: Endkontrolle steht an", pg.locator("[data-pbfa='2026008601'][data-pbfa-art='end']").count() == 1)
    # Volle Menge einlagern fragt nach dem Abschliessen (1.987.3): f1 hat 30 von 100, jetzt 80 dazu (mehr als geplant)
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(300)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    pg.locator("tr:has-text('2026008600')").first.click(); pg.wait_for_selector("[data-erp-aktion='fertig']")
    def fm_oeffnen():
        pg.locator("[data-erp-beleg]").last.locator("[data-erp-aktion='fertig']").click(); pg.wait_for_selector(".dialog[data-erp-fenster='fertig'] input")
    def ohne_material():
        pg.wait_for_timeout(600)
        if pg.locator(".dialog-huelle:has-text('Ohne Material') [data-ja]").count(): pg.locator(".dialog-huelle:has-text('Ohne Material') [data-ja]").click()
        pg.wait_for_timeout(1000)
    fm_oeffnen()
    pruefe("Liste bisher eingebucht", "30" in pg.inner_text(".dialog[data-erp-fenster='fertig'] [data-erp-fm-liste]"))
    pg.fill(".dialog[data-erp-fenster='fertig'] [data-erp-feld='menge']", "10")
    pruefe("Teilmenge: Hauptknopf Teilfertigmeldung", pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-ja]").inner_text() == "Teilfertigmeldung"
      and pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-fm='fertig']").count() == 1 and pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-fm='ohne']").count() == 1)
    pg.fill(".dialog[data-erp-fenster='fertig'] [data-erp-feld='lplatz']", "R1")
    pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-ja]").click(); ohne_material()
    print(pg.evaluate("JSON.stringify([TEST.daten.erp_belege.find(b => b.id === 'f1').status, TEST.daten.erp_bewegungen.filter(b => b.art === 'fertig').map(b=>b.menge)])")); pruefe("FA bleibt offen nach Teilfertigmeldung", pg.evaluate("TEST.daten.erp_belege.find(b => b.id === 'f1').status") == "offen"
      and pg.evaluate("TEST.daten.erp_bewegungen.filter(b => b.art === 'fertig' && b.position_id === 'p1').length") == 2)
    fm_oeffnen()
    pruefe("Liste mit zwei Buchungen", pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-fm-liste] tbody tr").count() == 2)
    pg.fill(".dialog[data-erp-fenster='fertig'] [data-erp-feld='menge']", "80")
    pruefe("Knopfreihenfolge", pg.evaluate("[...document.querySelectorAll(\".dialog[data-erp-fenster='fertig'] .dialog__knoepfe .knopf\")].map(k => k.innerText).join('|')") == "Fertig melden|Teilfertigmeldung|Fertig ohne Lagerbuchung|Abbrechen")
    pruefe("Volle Menge: Hauptknopf Fertig melden", pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-ja]").inner_text() == "Fertig melden"
      and pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-fm='teil']").count() == 1 and "Fertig melden" in pg.inner_text(".dialog[data-erp-fenster='fertig'] h2"))
    pg.fill(".dialog[data-erp-fenster='fertig'] [data-erp-feld='lplatz']", "R1")
    pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-ja]").click(); ohne_material()
    pruefe("FA abgeschlossen", pg.evaluate("TEST.daten.erp_belege.find(b => b.id === 'f1').status") == "abgeschlossen")
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
