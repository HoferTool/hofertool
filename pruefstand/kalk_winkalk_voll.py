# WinKalk-Übernahme vollständig (1.1123.0, Patrick 8. Dezember 2026, Kalkulation 20267595):
# Material-GK pauschal je Staffel, FGK pauschal, Werkzeugverschleiss und Laufzeit je Staffel.
# Erfundene Zahlen, von Hand nachgerechnet.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

# Erfundene Maschine: Fixkosten 10'000 CHF im Jahr, 200 Tage, kein variabler Satz.
# Bei 1 Std/Tag = 50 CHF/h, bei 10 Std/Tag = 5 CHF/h; Rüsten 50 CHF/h.
MASCH = [
  {"id": "m1", "name": "Testdreher", "sort": 0, "daten": {"modus": "rechnen", "anschaffung": "100000", "nd": "10", "wbf": "1", "zins": "0",
    "m2": "0", "miete": "0", "lohn": "0", "az": "8", "tage": "200", "laufTag": "16", "kw": "0", "strompreis": "0", "hilfsH": "0",
    "werkzeugH": "0", "instand": "0", "ruest": "50"}},
  {"id": "m2", "name": "Spedition", "sort": 1, "daten": {"modus": "hand", "fix": "0", "var": "0", "ruest": "0"}},
]
# 10 Stk: Material 10 × 0.01 kg × 10 CHF + 50 GK pauschal = 51 → 5.10; Drehen (1 h × 50 + 10 × 0.20) × 1.5
# = 78 → 7.80; Versand FGK pauschal 10 → 1.00; Herstellkosten 13.90, Grenzkosten 0.10 + (2 + 10) / 10 = 1.30.
# 100 Stk: Material 60 → 0.60; Drehen (10 h × 5 + 20) × 1.5 = 105 → 1.05; Versand 20 → 0.20;
# Herstellkosten 1.85, Grenzkosten 0.10 + (20 + 20) / 100 = 0.50.
KALK = {"kopf": {"kunde": "Muster AG", "artikel": "10999-0001", "bezeichnung": "Testteil"},
  "material": {"bez": "Teststahl", "modus": "hand", "einsatz": "0.01", "preis": "10"},
  "preis": {"pe": "1", "rundung": "0.01", "waehrung": "CHF"},
  "ags": [{"key": "w1", "art": "intern", "bez": "Drehen komplett", "masch": "m1", "te": "360", "erst": "", "folge": "", "fgk": "50", "multi": True, "laufTag": ""},
          {"key": "w2", "art": "intern", "bez": "Versand/Einlagern", "masch": "m2", "te": "", "erst": "", "folge": "", "fgk": "", "multi": True, "laufTag": ""}],
  "staffeln": [
    {"menge": "10", "lose": "1", "mat": {"gkPausch": "50"}, "preis": {}, "ag": {"w1": {"laufTag": "1", "werkz": "0.2"}, "w2": {"fgkPausch": "10"}}},
    {"menge": "100", "lose": "1", "mat": {"gkPausch": "50"}, "preis": {}, "ag": {"w1": {"laufTag": "10", "werkz": "0.2"}, "w2": {"fgkPausch": "20"}}}]}
SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };
TEST.daten.kalk_maschinen = %s;
TEST.daten.kalkulationen = [{ id: 'kw1', nr: '20269990', kunde: 'Muster AG', artikel: '10999-0001', geaendert_am: '2026-12-08T06:00:00Z', daten: %s }];
""" % (json.dumps(MASCH), json.dumps(KALK))
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 1000}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche")
    pg.fill("#kalk-suche", "20269990"); pg.wait_for_selector("[data-kalk='kw1']"); pg.wait_for_timeout(400)
    pg.click("[data-kalk='kw1']"); pg.wait_for_selector("[data-kalk-reiter='preis']"); pg.wait_for_timeout(500)
    pg.locator("[data-kalk-reiter='preis']").click(); pg.wait_for_timeout(600)
    t = pg.locator(".kalk-fenster").first.inner_text() if pg.locator(".kalk-fenster").count() else pg.inner_text("body")
    for w in ["13.9000", "1.8500"]:
        pruefe(w in t, "Herstellkosten " + w)
    for w in ["1.3000", "0.5000"]:
        pruefe(w in t, "Grenzkosten " + w)
    pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_timeout(400)
    if pg.get_attribute("[data-ag-auf='0']", "aria-expanded") != "true": pg.click("[data-ag-auf='0']")
    pg.wait_for_timeout(400)
    pruefe(pg.locator("#kalk-ag-wz-0").count() == 1 and pg.locator("#kalk-ag-fgkp-0").count() == 1, "Felder Werkzeugverschleiss und FGK pauschal beim Arbeitsgang")
    pruefe(pg.locator("#kalk-ag-s0-werkz-0").input_value() == "0.2" and pg.locator("#kalk-ag-s0-laufTag-0").input_value() == "1", "je Staffel: Werkzeugverschleiss 0.2, Laufzeit 1 Std/Tag")
    br.close()
    pruefe(not pf, "keine Fehler: %s" % pf[:2])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
