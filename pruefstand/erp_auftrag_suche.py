# Reiter Aufträge: Bezeichnung, Kunden-Artikelnr. und Zeichnungsnr. in Liste und Suche (1.1053.0,
# Patrick 3. Dezember 2026). Erfundene Daten.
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
    such = pg.locator(".mat-kopf input").first
    def zeilen(w):
        such.fill(w); pg.wait_for_timeout(500)
        return pg.inner_text("table") if pg.locator("table").count() else ""
    kopf = pg.inner_text("table thead") if pg.locator("table thead").count() else ""
    t = zeilen("KID-55501")
    pruefe("2026AU901" in t and "Hülse" not in t, "Suche nach Kunden-Artikelnr. (AU902 nur mit Pos. 20)")
    pruefe("Kunden-Art.-Nr." in pg.inner_text("table thead") and "Zeichnungsnr." in pg.inner_text("table thead") and "Bezeichnung" in pg.inner_text("table thead"), "Spaltenköpfe da")
    pruefe("ZX-77123" in t and "Lagerbolzen Probe" in t, "Zeichnungsnr. und Bezeichnung in der Zeile")
    t = zeilen("ZX-88000")
    pruefe("2026AU902" in t and "2026AU901" not in t, "Suche nach Zeichnungsnr.")
    t = zeilen("Hülse")
    pruefe("2026AU902" in t and "2026AU901" not in t, "Suche nach Bezeichnung")
    t = zeilen("CW614N")
    pruefe("2026AU901" in t and "Hülse" not in t, "Suche nach Material")
    pruefe("Messing Probestab CW614N" in t and "Material" in pg.inner_text("table thead"), "Spalte Material")
    t = zeilen("BEST-K-3344")
    pruefe("2026AU901" in t and "Bestellnr. Kunde" in pg.inner_text("table thead"), "Spalte Bestellnr. Kunde")
    # Eine Zeile je Position (1.1055.0)
    t = zeilen("AU902")
    n = pg.locator("tbody tr").count()
    pruefe(n == 2 and pg.locator("tbody tr.erp-pos-folge").count() == 1, "Auftrag mit 2 Positionen = 2 Zeilen (%d)" % n)
    pruefe("Pos." in pg.inner_text("table thead"), "Spalte Pos.")
    t = zeilen("AU902 ABRUF-77")
    pruefe(pg.locator("tbody tr").count() == 1 and "Lagerbolzen Probe" in t and "Hülse Probe" not in t, "Suche zeigt nur die passende Position")
    t = zeilen("Lagerbolzen")
    pruefe(pg.locator("tbody tr").count() == 2 and "2026AU901" in t and "2026AU902" in t and "Hülse" not in t, "Suche über Aufträge: nur passende Positionen")
    zeilen("Probe"); pg.screenshot(path="/tmp/auftrag.png")
    # Reiter Artikel: Suche nach Kunden-Artikelnr. und Material
    pg.click("[data-erp-reiter='artikel']") if pg.locator("[data-erp-reiter='artikel']").count() else None
    pg.wait_for_timeout(500)
    such = pg.locator(".mat-kopf input").first
    t = zeilen("KID-66602")
    pruefe("10099-0412" in t and "10099-0411" not in t, "Artikel: Suche nach Kunden-Artikelnr.")
    pruefe("KID-66602" in t, "Artikel: Spalte Kunden-Art.-Nr.")
    pruefe(pg.locator("text=Aus HoferTool übernehmen").count() == 0, "Knopf Aus HoferTool übernehmen weg")
    t = zeilen("CW614N")
    pruefe("10099-0411" in t and "10099-0412" not in t and "Messing Probestab" in t, "Artikel: Suche und Spalte Material")
    pg.click("[data-erp-reiter='rechnung']"); pg.wait_for_timeout(500)
    such = pg.locator(".mat-kopf input").first
    t = zeilen("LS4711")
    pruefe("2026RE901" in t and "2026RE902" not in t, "Rechnungen: Suche nach Lieferscheinnummer")
    t = zeilen("AU901")
    pruefe("2026RE901" in t and "2026RE902" not in t, "Rechnungen: Suche nach Auftragsnummer")
    t = zeilen("BEST-K-3344")
    pruefe("2026RE901" in t and "2026RE902" not in t, "Rechnungen: Suche nach Bestellnr. Kunde")
    pruefe("2026LS4711" in t and "2026AU901" in t and "BEST-K-3344" in t, "Rechnungen: Spalten Lieferschein, Auftrag, Bestellnr.")
    pruefe(not PFL, "keine Seitenfehler %s" % PFL[:2])
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
