# Reiter Aufträge: Spalte „Offene Menge“ je Position, sortierbar (1.1196.0, Patrick 12. Dezember 2026). Erfundene Daten.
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
    such = pg.locator("input[placeholder^='Nr., Kunde']").first
    such.fill("Probe"); pg.wait_for_timeout(600)
    kopfT = pg.inner_text("table thead")
    pruefe("Offene Menge" in kopfT, "Spaltenkopf Offene Menge")
    def offen_von(nr, artikel):
        for r in pg.locator("tbody tr").all():
            t = r.inner_text()
            if nr in t and artikel in t:
                return r.locator("[data-erp-offen]").inner_text().strip()
        return None
    pruefe(offen_von("2026AU901", "Lagerbolzen") == "90", "AU901: 100 bestellt, 10 geliefert = 90 offen (%s)" % offen_von("2026AU901", "Lagerbolzen"))
    pruefe(offen_von("2026AU902", "Hülse") == "50", "AU902 Pos. 10: 50 offen")
    pruefe(offen_von("2026AU902", "Lagerbolzen") == "70", "AU902 Pos. 20 (Lieferplan ohne Menge): 70 offen")
    # Sortieren nach dem Spaltenkopf
    pg.locator("table thead th", has_text="Offene Menge").first.click(); pg.wait_for_timeout(400)
    w1 = [x.inner_text().strip() for x in pg.locator("tbody [data-erp-offen]").all()]
    pg.locator("table thead th", has_text="Offene Menge").first.click(); pg.wait_for_timeout(400)
    w2 = [x.inner_text().strip() for x in pg.locator("tbody [data-erp-offen]").all()]
    zahlen = lambda l: [float(v.replace("'", "")) for v in l]
    pruefe(len(w1) == 3 and (zahlen(w1) == sorted(zahlen(w1)) or zahlen(w1) == sorted(zahlen(w1), reverse=True)) and w2 == list(reversed(w1)), "sortierbar %s / %s" % (w1, w2))
    pg.screenshot(path="/tmp/offen.png")
    pruefe(not PFL, "keine Seitenfehler %s" % PFL[:2])
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
