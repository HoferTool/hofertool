# „Drehen komplett“ ohne Erst-/Folgerüsten, Satz fix/var fest und Rüstsatz fest (1.1154.0,
# Wunsch Patrick 9. Dezember 2026), auch in der Tabelle je Staffel; ein Feld mit Wert bleibt
# sichtbar. Werkzeugkosten-Wahl bleibt. Erfundene Daten.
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
    ags: [{ key: 'd1', art: 'intern', bez: 'Drehen komplett', masch: 'm1', te: '36', erst: '0', folge: '0', fgk: '0', werkzPausch: '500', multi: true },
           { key: 'd2', art: 'intern', bez: 'Drehen komplett', masch: 'm1', te: '36', erst: '2', fgk: '0', satzVar: '9' }] } }];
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
    pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_selector("#kalk-ags")
    pg.click("[data-ag-auf='0']"); pg.wait_for_selector("#kalk-ag-wzsep-0")
    da = lambda s: pg.locator(s).count() > 0
    pruefe(da("#kalk-ag-te-0") and da("#kalk-ag-fgk-0") and da("#kalk-ag-wzp-0"), "Stückzeit, FGK, Werkzeugkosten da")
    pruefe(da("#kalk-ag-wzsep-0"), "Werkzeugkosten-Wahl bleibt")
    for f, n in [("er", "Erstrüsten"), ("fr", "Folgerüsten"), ("sf", "Satz fix fest"), ("sv", "Satz var fest"), ("sr", "Rüstsatz fest")]:
        pruefe(not da("#kalk-ag-%s-0" % f), "%s weg" % n)
    tab = pg.inner_text("[data-ag='0'] .kalk-jestaffel")
    for n in ["Rüstsatz", "Erstrüsten", "Folgerüsten", "Satz fix", "Satz var"]:
        pruefe(n not in tab, "Staffeltabelle ohne %s" % n)
    pruefe("Zeit je Stück" in tab and "FGK" in tab, "Staffeltabelle mit Stückzeit und FGK")
    # Arbeitsgang mit Werten: die bleiben sichtbar
    pg.click("[data-ag-auf='1']"); pg.wait_for_selector("#kalk-ag-te-1")
    pruefe(da("#kalk-ag-er-1") and da("#kalk-ag-sv-1"), "Felder mit Wert bleiben sichtbar")
    pruefe(not da("#kalk-ag-sf-1") and not da("#kalk-ag-sr-1"), "leere feste Sätze weg")
    pruefe(not PFL, "keine Fehler im Browser: %s" % PFL)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
