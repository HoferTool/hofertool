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
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', kunde_id: 'k1', aktiv: true, daten: {} }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008700', status: 'offen', partner_id: 'k1', daten: { lager_fa: true,
  ap: [{ pos: 10, bez: 'Drehen', maschine: '124', cnc: '4711' }, { pos: 20, bez: 'Härten', maschine: 'Härterei X', extern: true }, { pos: 30, bez: 'Waschen', ag_code: 'WASCH', cnc: '11/3' }] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 1000, einheit: 'Stk', daten: { idx: 'B' } }]; })();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    # Das fertige Blatt mitschneiden: die Vorschau bekommt es als HTML
    pg.add_init_script("window.__blaetter = []; const _d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc'); Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', { set(v) { if (String(v).includes('fb-titel')) window.__blaetter.push(String(v)); _d.set.call(this, v); }, get() { return _d.get.call(this); } });")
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
        for t in ["Fertigungsauftrag", "Alle Arbeitsgänge", "2026008700", "Drehen", "Härten", "Waschen", "ZA EXTERN", "Programm 4711", "Waschprogramm 11/3", "Muster AG", "Lager-FA"]:
            pruefe("Blatt enthält " + t, t in html)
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
