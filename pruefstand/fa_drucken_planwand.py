# FA drucken aus dem Auftragsfenster der Planwand (seit 1.1046.0): mit FA Nr. steht
# statt „FA erstellen“ der Knopf „FA drucken“; das Blatt wie das Begleitblatt, aber
# mit allen Arbeitsgängen; ein FA, den es im ERP nicht gibt, gibt nur einen Hinweis
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ const j = TEST.daten.jobs[0]; j.fa_nr = '2026008700'; j.job_number = '10007-0589';
const k = TEST.daten.jobs[1]; if (k) { k.fa_nr = '1234567'; }
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', kunde_id: 'k1', aktiv: true,
  arbeitsplan: [{ pos: 10, bez: 'Material bereitstellen', ag_code: '1 MATERIAL' }, { pos: 20, bez: 'Maschine einrichten', ag_code: '2 EINR' }, { pos: 30, bez: 'Erstteilprüfung', ag_code: '3 ETP', maschine: '1000 Kontrolle' }, { pos: 40, bez: 'Drehen komplett', ag_code: '4 DREH CNC', te: 80 }, { pos: 50, bez: 'Härten', extern: true }, { pos: 60, bez: 'Waschen fettfrei', ag_code: 'WASCH' }, { pos: 70, bez: 'Endkontrolle', ag_code: '7 ENDKONTR' }, { pos: 80, bez: 'Versand/Einlagern', ag_code: '8 VERS/LAG' }],
  daten: { gewicht: 0.00662, materialbedarf: 0.0205, rohmaterial_id: 'r1', vorschriften: { fertigung: 'gratfrei', pruef: 'Keyence 100%', verpackung: 'Renfer TA00522', liefer: 'chargenrein', materialattest: true, pruefbericht: true } } },
  { id: 'r1', art: 'rohmaterial', nr: 'CuNi7Zn39Pb3Mn2 rd 017 mm h9', bezeichnung: 'CuNi7Zn39Pb3Mn2 rd 017 mm h9', einheit: 'kg', aktiv: true, daten: { werkstoff: 'CW400J', text: 'CuNi7Zn39Pb3Mn2 rd 017 mm h9\\nStangenlänge 3000 mm\\nangespitzt + angefast' } }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008700', status: 'offen', partner_id: 'k1', daten: { lager_fa: true, planwand: { job_id: j.id, stand: 'fertig' },
  ap: [{ pos: 10, bez: 'Material bereitstellen', ag_code: '1 MATERIAL' }, { pos: 20, bez: 'Drehen komplett', ag_code: '4 DREH CNC', maschine: '124', cnc: '4711', te: 80, ruest: 5 },
    { pos: 30, bez: 'Härten', maschine: 'Härterei X', extern: true }, { pos: 40, bez: 'Waschen fettfrei', ag_code: 'WASCH', cnc: '11/3' },
    { pos: 50, bez: 'Endkontrolle', ag_code: '7 ENDKONTR', begonnen_am: '2026-12-09T10:00:00Z', erledigt_am: '2026-12-09T11:00:00Z', visum: 'jfe' },
    { pos: 60, bez: 'Versand/Einlagern', ag_code: '8 VERS/LAG' }] } }];
TEST.daten.auftrag_zustand_verlauf = [{ id: 1, job_id: j.id, von: 'geplant', nach: 'ruesten', wer: '11111111-2222-3333-4444-555555555555', am: '2026-12-01T07:00:00Z' },
  { id: 2, job_id: j.id, von: 'ruesten', nach: 'laeuft', wer: '11111111-2222-3333-4444-555555555555', am: '2026-12-01T12:00:00Z' },
  { id: 3, job_id: j.id, von: 'laeuft', nach: 'fertig', wer: '11111111-2222-3333-4444-555555555555', am: '2026-12-08T15:30:00Z' }];
TEST.daten.production_records = (TEST.daten.production_records || []).concat([{ id: 'pr1', job_id: j.id, machine_id: j.machine_id, record_date: '2026-12-08', quantity: 5500 }]);
TEST.daten.profiles = (TEST.daten.profiles || []).concat([{ id: '11111111-2222-3333-4444-555555555555', full_name: 'Tristan Muster', initialen: 'TM' }]);
j.plan_status = 'fertig';
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 1000, einheit: 'Stk', daten: { idx: 'B' } }]; })();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: (print("SEITENFEHLER: " + str(e)[:200]), fehler.append("SEITENFEHLER: " + str(e)[:160])))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    # Das fertige Blatt mitschneiden: die Vorschau bekommt es als HTML
    pg.add_init_script("window.__blaetter = []; const _d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc'); Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', { set(v) { if (String(v).includes('FERTIGUNGS-AUFTRAG')) window.__blaetter.push(String(v)); _d.set.call(this, v); }, get() { return _d.get.call(this); } });")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
    jid = pg.evaluate("TEST.daten.jobs[0].id")
    pg.locator(f".pw-balken[data-auftrag='{jid}']").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
    pruefe("kein FA erstellen mit FA Nr.", pg.locator("#pl-fa-erstellen").count() == 0)
    pruefe("FA drucken da", pg.locator("#pl-fa-drucken").count() == 1)
    pg.click("#pl-fa-drucken")
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    if __import__("os").environ.get("BILD"): pg.wait_for_timeout(1500); pg.screenshot(path=__import__("os").environ["BILD"])
    html = pg.evaluate("(window.__blaetter || []).join('') || document.querySelector('[data-erp-vorschau] iframe')?.srcdoc || ''")
    if html:
        for t in ["FERTIGUNGS-AUFTRAG", "2026008700", "Drehen komplett", "Härten", "ZA extern", "Programm 4711", "Progr. Nr. 11/3", "Muster AG", "Lager-FA",
                  "gratfrei", "Keyence 100%", "Mat.-Attest beilegen", "Prüfbericht beilegen", "Verp. Art: Renfer TA00522", "chargenrein",
                  "Tristan Muster", "Gemeldet: 5'500 Stk", "jfe", "Datum / Visum", "Leitzahl", "6.62 g", "CW400J", "Stangen", "Stk.-Zeit 80 s", "Rüsten 5 h", "Maschine einrichten", "Erstteilprüfung", "1000 Kontrolle"]:
            pruefe("Blatt enthält " + t, t in html)
        pruefe("Reihenfolge wie Arbeitsplan", html.index("Material bereitstellen") < html.index("Maschine einrichten") < html.index("Erstteilprüfung") < html.index("Drehen komplett"))
        pruefe("Rüsten bei Einrichten, nicht bei Drehen", html.index("Maschine einrichten") < html.index("Rüsten 5 h") < html.index("Erstteilprüfung") and html.count("Rüsten") == 1)
        pruefe("keine Strichcodes", "<svg class='code39'" not in html)
        # Vorschriften beim richtigen Arbeitsgang: gratfrei nach Drehen, vor Härten; Verpackung nach Endkontrolle
        pruefe("gratfrei beim Drehen", html.index("Drehen komplett") < html.index("gratfrei<") < html.index("Härten"))
        pruefe("Attest bei Endkontrolle", html.index("Endkontrolle</b>") < html.index("Mat.-Attest") < html.index("Versand/Einlagern"))
        pruefe("Verpackung bei Versand", html.index("Versand/Einlagern") < html.index("Verp. Art"))
        if __import__("os").environ.get("HTML"): open(__import__("os").environ["HTML"], "w").write(html)
    else:
        print("Hinweis: Blatt-HTML nicht mitgeschnitten, nur Vorschau geprüft")
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    pg.click("#pl-nein"); pg.wait_for_timeout(300)
    kid = pg.evaluate("TEST.daten.jobs[1] && TEST.daten.jobs[1].id")
    if kid and pg.locator(f".pw-balken[data-auftrag='{kid}']").count():
        pg.locator(f".pw-balken[data-auftrag='{kid}']").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
        pg.click("#pl-fa-drucken"); pg.wait_for_timeout(1000)
        pruefe("FA nicht im ERP: Hinweis", "gibt es im HOFER-ERP nicht" in pg.inner_text("body"))
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
