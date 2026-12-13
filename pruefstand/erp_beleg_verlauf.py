# Beleg: „Erstellt von“ im Kopf und Reiter Verlauf (seit 1.1215.0, Patrick 13. Dezember 2026:
# „ich will irgendwo in den formularen sehen, wer der ersteller ist und wer was bearbeitet hat“).
# Gewatec-Beleg zeigt den Gewatec-Ersteller (Personalnummer → Name aus app_config), der Verlauf
# die Zeilen aus erp_beleg_verlauf. Nutzt die Musterdaten aus formulare_gewatec.
import time, re
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
quelle = open(__file__.replace("erp_beleg_verlauf", "formulare_gewatec"), encoding="utf-8").read()
SAAT = re.search(r'SAAT = """(.*?)"""', quelle, re.S).group(1)
ZUSATZ = """
;(function () {
  const ab = TEST.daten.erp_belege.find(x => x.id === 'ab1');
  ab.daten = Object.assign({}, ab.daten, { gewatec: { Personal: '26' } });
  const ls = TEST.daten.erp_belege.find(x => x.id === 'ls1');
  ls.erstellt_von = 'u1';
  TEST.daten.app_config = (TEST.daten.app_config || []).concat([{ schluessel: 'gewatec_personal', wert: '{"26":"Max Muster"}' }]);
  TEST.daten.erp_beleg_verlauf = [
    { id: 1, beleg_id: 'ab1', am: '2026-12-13T09:00:00Z', von_name: 'Erika Probe', was: 'beleg', pos: null, felder: { 'daten.ihre_nr': ['A1', 'B2'] } },
    { id: 2, beleg_id: 'ab1', am: '2026-12-13T09:05:00Z', von_name: 'Erika Probe', was: 'pos', pos: 20, felder: { menge: ['528', '600'] } },
  ];
})();
"""
server_starten(); time.sleep(0.4)
fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 900}).new_page()
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT + ZUSATZ
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='ab1'], [data-erp-zeile^='ab1:']").first.click()
    b = pg.locator("[data-erp-beleg]").last; b.wait_for(); pg.wait_for_timeout(500)
    kopf = b.inner_text()
    if "Max Muster (Gewatec)" not in kopf: fehler.append("Gewatec-Ersteller fehlt im Kopf")
    b.locator("[data-gf-reiter='verlauf']").click(); pg.wait_for_timeout(600)
    v = b.locator("[data-erp-verlauf]")
    if not v.count(): fehler.append("Reiter Verlauf fehlt")
    else:
        t = v.inner_text()
        if "Max Muster (Gewatec)" not in t: fehler.append("Ersteller fehlt im Verlauf")
        if v.locator("[data-erp-verlauf-zeile]").count() != 2: fehler.append("Verlauf hat nicht 2 Zeilen")
        if "Ihre Bestellung: A1 → B2" not in t: fehler.append("Änderung Ihre Bestellung fehlt")
        if "Position 20 geändert" not in t or "Menge: 528 → 600" not in t: fehler.append("Positionsänderung fehlt")
        if "Erika Probe" not in t: fehler.append("Name fehlt")
    pg.screenshot(path="/tmp/beleg_verlauf.png")
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
