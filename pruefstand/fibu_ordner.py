# Fibu-Export: TAF-Datei direkt in einen gewählten Ordner (seit 1.1259.0, Wunsch Patrick
# 15. Dezember 2026). Der Ordnerwähler ist hier ein Ordner im privaten Speicher des Browsers
# (OPFS), der sich wie ein echter Ordner verhält. Zwei Ordner mit derselben Datei
# (Patrick: „in 2 verschiedene ordner, aber 2 mal die gleiche datei“). Zweiter Export am selben Tag gibt _2.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10001', name: 'Müller AG', aktiv: true, daten: { adresse: { strasse: 'Weg 1', plz: '4573', ort: 'Lohn' } } }];
TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bewegungen = [];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', preis: 2, aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.erp_belege = [
  { id: 'b1', typ: 'rechnung', nr: '2026000001', partner_id: 'k1', datum: '2026-12-15', status: 'offen', daten: {} },
  { id: 'b2', typ: 'rechnung', nr: '2026000002', partner_id: 'k1', datum: '2026-12-15', status: 'abgeschlossen', daten: { aus_abgleich: true } }];
TEST.daten.erp_positionen = [
  { id: 'p1', beleg_id: 'b1', pos: 10, artikel_id: 'a1', menge: 100, preis: 2, daten: {} },
  { id: 'p2', beleg_id: 'b2', pos: 10, artikel_id: 'a1', menge: 50, preis: 2, daten: {} }];
TEST.erpAlle = true;
"""
PICKER = """
window.showDirectoryPicker = async (o) => (await navigator.storage.getDirectory()).getDirectoryHandle(o.id.endsWith('-2') ? 'Kopie' : 'Infoniqa', { create: true });
"""
LESEN = """async (o = 'Infoniqa') => { const h = await (await navigator.storage.getDirectory()).getDirectoryHandle(o, { create: true });
  const aus = {}; for await (const [n, e] of h.entries()) { const b = new Uint8Array(await (await e.getFile()).arrayBuffer()); aus[n] = Array.from(b); } return aus; }"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    ctx.add_init_script(PICKER)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='rechnung']"); pg.click("[data-erp-reart='fibu']")
    pg.wait_for_selector("[data-erp-fibu-ordner]")
    pruefe(pg.locator("[data-erp-fibu-ordner]").count() == 2 and "heruntergeladen" in pg.inner_text("[data-erp-reart-inhalt], body"), "zwei Ablagen, ohne Ordner Download")
    pg.click("[data-erp-fibu-ordner-waehlen='1']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-fibu-ordner-waehlen='2']"); pg.wait_for_timeout(400)
    pruefe("Infoniqa" in pg.inner_text("[data-erp-fibu-ordner='1']") and "Kopie" in pg.inner_text("[data-erp-fibu-ordner='2']"), "beide Ordner angezeigt")
    # Rechnung aus dem Gewatec-Abgleich („abgeschlossen“, ohne Fibu-Datum) steht trotzdem unter den offenen
    pruefe("2026000002" in pg.inner_text("body"), "abgeschlossene RE ohne Fibu-Datum wird angeboten")
    # „Nicht in die Fibu“: zweite Rechnung verschwindet aus den offenen, ohne Fibu-Datum
    pg.locator("tbody tr", has_text="2026000002").locator("input[type=checkbox]").check(); pg.click("[data-erp-fibu-nie]"); pg.wait_for_timeout(800)
    b2 = [x for x in pg.evaluate("TEST.daten.erp_belege") if x["id"] == "b2"][0]
    pruefe("2026000002" not in pg.inner_text("tbody") and b2["daten"].get("fibu_nie") and not b2["daten"].get("fibu_am"), "nicht in die Fibu gesetzt")
    pg.locator("text=Auch schon exportierte").click(); pg.wait_for_timeout(300)
    pg.locator("tbody tr", has_text="2026000002").locator("input[type=checkbox]").check(); pg.click("[data-erp-fibu-nie]"); pg.wait_for_timeout(800)
    pg.locator("text=Auch schon exportierte").click(); pg.wait_for_timeout(300)
    pruefe("2026000002" in pg.inner_text("tbody"), "wieder offen nach zweitem Klick")
    # erste Rechnung exportieren
    pg.locator("tbody input[type=checkbox]").first.check(); pg.wait_for_timeout(200)
    pg.click("[data-erp-aktion='fibu']"); pg.wait_for_timeout(1000)
    dateien = pg.evaluate(LESEN, "Infoniqa")
    namen = sorted(dateien)
    pruefe(len(namen) == 1 and namen[0].endswith(".taf") and len(namen[0]) == 10, "TAF im Ordner: %s" % namen)
    text = bytes(dateien[namen[0]]).decode("cp1252") if namen else ""
    pruefe("Corp=\"Müller AG\"" in text and text.count("{OPd ") == 1, "Inhalt TAF mit Umlaut (Windows-1252)")
    pruefe(pg.evaluate(LESEN, "Kopie") == dateien, "gleiche Datei auch im zweiten Ordner")
    # Nach dem Neuladen bleibt der Ordner gemerkt; zweiter Export gibt _2, überschreibt nichts
    pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='rechnung']"); pg.click("[data-erp-reart='fibu']")
    pg.wait_for_timeout(500)
    pruefe("Infoniqa" in pg.inner_text("[data-erp-fibu-ordner='1']") and "Kopie" in pg.inner_text("[data-erp-fibu-ordner='2']"), "Ordner nach Neuladen noch gemerkt")
    pg.click("text=Alle offenen wählen"); pg.click("[data-erp-aktion='fibu']"); pg.wait_for_timeout(1000)
    namen = sorted(pg.evaluate(LESEN, "Infoniqa"))
    pruefe(len(namen) == 2 and namen[1].endswith("_2.taf") and sorted(pg.evaluate(LESEN, "Kopie")) == namen, "zweiter Export als _2 in beiden: %s" % namen)
    # Zurück zum Download
    pg.click("[data-erp-fibu-ordner-weg='1']"); pg.wait_for_timeout(300); pg.click("[data-erp-fibu-ordner-weg='2']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-reart='fibu']"); pg.click("text=Auch schon exportierte"); pg.locator("tbody input[type=checkbox]").first.check(); pg.wait_for_timeout(200)
    with pg.expect_download() as dl:
        pg.click("[data-erp-aktion='fibu']")
    pruefe(dl.value.suggested_filename.endswith(".taf"), "ohne Ordner wieder Download")
    pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
    br.close()
print("Fehler:", "keine" if not fehler else len(fehler))
