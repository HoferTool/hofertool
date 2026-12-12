# Suchlisten: jede zweite Spalte leicht hinterlegt, hell und dunkel (1.1200.0,
# Patrick 12. Dezember 2026). Erfundene Daten.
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
TEST.daten.erp_artikel.push({ id: 'ka1', art: 'hofer', nr: '10099-0411', bezeichnung: 'Lagerbolzen Probe', zeichnung: 'ZX-77123', aktiv: true, daten: { kunden_nr: 'KID-55501', rohmaterial_id: 'rm1' } },
  { id: 'rm1', art: 'rohmaterial', nr: 'R-1', bezeichnung: 'Messing Probestab CW614N', aktiv: true, daten: {} },
  { id: 'ka2', art: 'hofer', nr: '10099-0412', bezeichnung: 'Hülse Probe', zeichnung: 'ZX-88000', aktiv: true, daten: { kunden_nr: 'KID-66602' } });
TEST.daten.erp_belege.push({ id: 'au1', typ: 'auftrag', nr: '2026AU901', partner_id: 'k1', status: 'offen', datum: '2026-12-01', daten: { ihre_nr: 'BEST-K-3344' } },
  { id: 'ls1', typ: 'lieferschein', nr: '2026LS4711', partner_id: 'k1', status: 'offen', datum: '2026-12-02', bezug_id: 'au1', daten: {} },
  { id: 're1', typ: 'rechnung', nr: '2026RE901', partner_id: 'k1', status: 'offen', datum: '2026-12-02', daten: {} },
  { id: 're2', typ: 'rechnung', nr: '2026RE902', partner_id: 'k1', status: 'offen', datum: '2026-12-02', daten: {} },
  { id: 'au2', typ: 'auftrag', nr: '2026AU902', partner_id: 'k1', status: 'offen', datum: '2026-12-02', daten: {} });
TEST.daten.erp_positionen.push({ id: 'aup1', beleg_id: 'au1', pos: 10, artikel_id: 'ka1', menge: 100, daten: {} },
  { id: 'lsp1', beleg_id: 'ls1', pos: 10, artikel_id: 'ka1', menge: 10, bezug_id: 'aup1', daten: {} },
  { id: 'rep1', beleg_id: 're1', pos: 10, artikel_id: 'ka1', menge: 10, preis: 1, bezug_id: 'lsp1', daten: { ls: '2026LS4711' } },
  { id: 'rep2', beleg_id: 're2', pos: 10, artikel_id: 'ka2', menge: 10, preis: 1, daten: { ls: '2026LS4712' } },
  { id: 'aup2', beleg_id: 'au2', pos: 10, artikel_id: 'ka2', menge: 50, daten: {} },
  { id: 'aup3', beleg_id: 'au2', pos: 20, artikel_id: 'ka1', menge: 70, daten: { abrufe: [{ bemerkung: 'ABRUF-77' }] } });
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(500)
    pg.locator(".mat-kopf input").first.fill("2026"); pg.wait_for_timeout(600)
    schatten = lambda sel: pg.eval_on_selector(sel, "e => getComputedStyle(e).boxShadow")
    for dunkel in (False, True):
        pg.evaluate("d => document.body.classList.toggle('dunkel', d)", dunkel)
        pg.wait_for_timeout(200)
        t = "dunkel" if dunkel else "hell"
        z1 = schatten("table tbody tr td:nth-child(1)"); z2 = schatten("table tbody tr td:nth-child(2)")
        k2 = schatten("table thead tr th:nth-child(2)")
        pruefe(z1 == "none", t + ": erste Spalte ohne Schatten")
        pruefe("inset" in z2 and "inset" in k2, t + ": zweite Spalte und Kopf leicht hinterlegt")
        a = re.search(r"rgba\([^)]*,\s*([0-9.]+)\)", z2)
        pruefe(a and float(a.group(1)) <= 0.07, t + ": dezent (Deckkraft " + (a.group(1) if a else "?") + ")")
        if os.environ.get("BILD"): pg.screenshot(path="/tmp/spalten-" + t + ".png")
    pruefe(not PFL, "keine Seitenfehler " + str(PFL[:2]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))

