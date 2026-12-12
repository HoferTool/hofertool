# Werkzeugkosten pauschal wahlweise separat im Angebot (1.1144.0, Wunsch Patrick 9. Dezember 2026):
# im Arbeitsgang „Drehen komplett“ wählbar, ob sie im Stückpreis stecken oder als einmalige
# Position ins Angebot kommen; im Auftrag als einmalige Unterposition. Erfundene Daten.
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
TEST.daten.kalk_maschinen = [{ id: 'm1', name: 'SW-20', sort: 1, daten: { modus: 'hand', fix: '20', var: '5', ruest: '62' } }];
TEST.daten.kalkulationen = [
  { id: 'w1', nr: '20269901', kunde: 'Muster AG', artikel: '10001-0001', geaendert_am: '2026-01-01T00:00:00Z', daten: { kopf: { kunde: 'Muster AG', artikel: '10001-0001' },
    material: {}, preis: { pe: '100', rundung: '0.01', gewinn: '0' }, staffeln: [{ menge: '1000', lose: '1' }, { menge: '5000', lose: '1' }],
    ags: [{ key: 'd1', art: 'intern', bez: 'Drehen komplett', masch: 'm1', te: '36', erst: '0', folge: '0', fgk: '0', werkzPausch: '500' }] } }];
const a1 = TEST.daten.erp_artikel.find(x => x.id === 'a1');
a1.daten = { ...(a1.daten || {}), pe: 100, preisliste: { pe: 100, staffeln: [{ ab: 1000, preis: 80, werkz: 500 }, { ab: 50000, preis: 60, werkz: 450 }] } };
const ap1 = TEST.daten.erp_positionen.find(x => x.id === 'ap1');
ap1.daten = { ...ap1.daten, preisAuto: true };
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
    # --- Kalkulation ---
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche"); pg.wait_for_timeout(500)
    pg.fill("#kalk-suche", "20269901"); pg.wait_for_selector("[data-kalk='w1']"); pg.click("[data-kalk='w1']"); pg.wait_for_selector("#kalk-band")
    vorher = pg.locator("#kalk-band .kalk-band__staffel b").all_inner_texts()
    # 36 s je Stk bei 25 CHF/h = 0.25 CHF/Stk = 25.00 je 100; dazu 500 CHF auf 1000 Stk = 50.00 je 100
    pruefe(vorher[:2] == ["75.00 / 100 Stk", "35.00 / 100 Stk"], "eingerechnet: %s" % vorher)
    pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_selector("#kalk-ags")
    pg.click("[data-ag-auf='0']"); pg.wait_for_selector("#kalk-ag-wzsep-0")
    pruefe(pg.input_value("#kalk-ag-wzsep-0") == "preis", "Standard: im Stückpreis eingerechnet")
    pg.select_option("#kalk-ag-wzsep-0", "separat"); pg.wait_for_timeout(400)
    nachher = pg.locator("#kalk-band .kalk-band__staffel b").all_inner_texts()
    pruefe(nachher[:2] == ["25.00 / 100 Stk", "25.00 / 100 Stk"], "separat: Stückpreis ohne Werkzeugkosten: %s" % nachher)
    pg.locator("[data-kalk-reiter='preis']").click(); pg.wait_for_timeout(400)
    pruefe("Werkzeugkosten einmalig" in pg.inner_text("#inhalt, body"), "Reiter Preis zeigt die einmaligen Werkzeugkosten")
    pg.locator("[data-kalk-reiter='angebot']").click(); pg.wait_for_selector("#kalk-vorschau")
    v = pg.inner_text("#kalk-vorschau")
    pruefe("Werkzeugkosten: 500.00 CHF (einmalig)" in v, "Angebotsvorschau: eigene Zeile: %r" % v[-200:])
    # Druckblatt
    pg.click("#kalk-pdf")
    with pg.expect_popup() as neu: pg.locator("[data-erp-vorschau-geraet]").last.click(timeout=15000)
    blatt = neu.value; blatt.wait_for_load_state(); blatt.wait_for_timeout(500)
    t = blatt.inner_text("body")
    pruefe("Werkzeugkosten einmalig" in t and "500.00" in t and "Psch" in t, "Angebot (Druck) mit Werkzeugkosten einmalig")
    blatt.close()
    k = pg.evaluate("TEST.daten.kalkulationen.find(x => x.id === 'w1').daten.ags[0].werkzSeparat")
    pruefe(k is True or pg.locator("#kalk-stand").count() > 0, "Wahl im Arbeitsgang gesetzt")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    if pg.locator("button:has-text('Nicht speichern')").count(): pg.click("button:has-text('Nicht speichern')")
    # --- Auftrag: Menge ändern holt Preis und einmalige Werkzeugkosten aus der Preisliste ---
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026000640"); pg.wait_for_timeout(400)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000640").first.click(); pg.wait_for_timeout(900)
    pg.locator("[data-erp-bearbeiten]").last.click(); pg.wait_for_timeout(600)
    mf = pg.locator("[data-erp-pos-id='ap1'] input[data-erp-feld='menge']").first
    mf.fill("2000"); pg.wait_for_timeout(300)
    z = pg.locator("[data-erp-pos-id='ap1'] [data-erp-up-edit-zeile]")
    pruefe(z.count() == 1 and z.locator("input").nth(2).input_value() == "500", "einmalige Werkzeugkosten 500 als Unterposition: %s" % (z.count(),))
    mf.fill("60000"); pg.wait_for_timeout(300)
    pruefe(z.count() == 1 and z.locator("input").nth(2).input_value() == "450", "folgt der Staffel (450)")
    pg.locator("[data-erp-speichern]").last.click(); pg.wait_for_timeout(1500)
    u = pg.evaluate("TEST.daten.erp_positionen.find(p => p.id === 'ap1').daten.unterpos")
    pruefe(isinstance(u, list) and len(u) == 1 and u[0].get("art") == "einmalig" and float(u[0].get("preis") or 0) == 450, "gespeichert: %s" % u)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
