# Vom Gewatec übernommener Lieferschein zu offenem Auftrag (nur daten.auftrag_offen, kein bezug_id):
# Fenster und Druck zeigen Auftragsbestätigung und „Ihre Bestellung“ (1.1206.0, Patrick 13. Dezember 2026:
# „warum haben die lieferscheine aus gewatec keine bestellnummer, auftragsnummer etc.?“). Erfundene Daten.
import time, re, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_belege.push(
 { id: 'abX', typ: 'auftrag', nr: '2026000777', partner_id: 'k1', status: 'offen', datum: '2026-11-01', daten: { ihre_nr: '4600099999', ihre_datum: '2026-10-29' } },
 { id: 'lsX', typ: 'lieferschein', nr: '2026015482', partner_id: 'k1', status: 'offen', datum: '2026-12-11', daten: {} },
 { id: 'faX', typ: 'fertigung', nr: '2026990011', partner_id: null, status: 'offen', datum: '2026-11-02', bezug_id: 'abX', daten: {} },
 { id: 'lsY', typ: 'lieferschein', nr: '2026015483', partner_id: 'k1', status: 'offen', datum: '2026-12-11', daten: {} });
TEST.daten.erp_positionen.push(
 { id: 'apX', beleg_id: 'abX', pos: 1, artikel_id: 'a2', menge: 5000, einheit: 'Stk', preis: 153, daten: { pe: 100 } },
 { id: 'lpX', beleg_id: 'lsX', pos: 1, artikel_id: 'a2', menge: 1100, einheit: 'Stk', preis: 153, bezug_id: null, daten: { pe: 100, auftrag_offen: 'apX', gewatec: { LSID: '2026015482' } } },
 { id: 'fpX', beleg_id: 'faX', pos: 1, artikel_id: 'a2', menge: 5000, einheit: 'Stk', bezug_id: 'apX', daten: {} },
 { id: 'lpY', beleg_id: 'lsY', pos: 1, artikel_id: 'a2', menge: 10000, einheit: 'Stk', preis: 0.52, bezug_id: null, daten: { pe: 1, gewatec: { LSID: '2026015483' } } });
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten.sammel = false;
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='lieferschein']"); pg.wait_for_timeout(300)
    # Suchliste: Spalten Auftrag und FA Nr., Suche nach der Auftrags- und der FA-Nr. findet den Lieferschein
    suche = pg.locator(".mat-kopf input[type=search], .mat-kopf input").first
    for wort in ["2026000777", "2026990011", "4600099999"]:
        suche.fill(wort); pg.wait_for_timeout(800)
        z = pg.locator("tr:has-text('2026015482')").first
        pruefe(z.count() == 1, "Suche %s findet den Lieferschein" % wort)
    z = pg.locator("tr:has-text('2026015482')").first
    au = z.locator("[data-erp-ls-auftrag]").inner_text() if z.count() else ""
    fa = z.locator("[data-erp-ls-fa]").inner_text() if z.count() else ""
    be = z.locator("[data-erp-bestellnr]").inner_text() if z.count() else ""
    pruefe(au == "2026000777" and fa == "2026990011" and "4600099999" in be, "Spalten Auftrag %r, FA %r, Bestellnr. %r" % (au, fa, be))
    kopf = pg.locator("table thead").first.inner_text() if pg.locator("table thead").count() else ""
    pruefe("FA Nr." in kopf and "Auftrag" in kopf, "Spaltenköpfe Auftrag und FA Nr.")
    suche.fill("2026015482"); pg.wait_for_timeout(600)
    pg.locator("[data-erp-zeile='lsX']").click(); pg.locator("[data-erp-beleg]").last.wait_for(); pg.wait_for_timeout(500)
    pg.locator("[data-erp-beleg]").last.get_by_text("Kopfdaten", exact=True).click(); pg.wait_for_timeout(300)
    t = pg.locator("[data-erp-beleg]").last.inner_text()
    pruefe("2026000777" in t, "Fenster: Auftrag 2026000777 bei „Aus“")
    pruefe("4600099999" in t, "Fenster: Ihre Bestellung 4600099999")
    pg.locator("[data-erp-beleg]").last.get_by_text("Positionen", exact=True).first.click(); pg.wait_for_timeout(300)
    pg.locator("[data-erp-beleg]").last.locator("[data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-beilagen-drucken]:not([disabled])", timeout=15000)
    pg.locator("[data-erp-beilagen-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pg.evaluate("window.__html = null; window.open = () => ({ document: { open(){}, write(h){ window.__html = h; }, close(){} } })")
    pg.click("[data-erp-vorschau-geraet]"); pg.wait_for_timeout(300)
    html = re.sub(r"<[^>]+>", " ", pg.evaluate("window.__html") or "")
    pruefe("Auftragsbestätigung: 2026000777" in html, "Druck: Auftragsbestätigung 2026000777")
    pruefe("Ihre Bestellung 4600099999 vom 29.10.2026" in html, "Druck: Ihre Bestellung mit Datum")
    pruefe("Gesamtmenge" in html and "5'000" in html, "Druck: Gesamtmenge aus dem Auftrag")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
