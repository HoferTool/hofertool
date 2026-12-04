# Lieferplan aus dem Gewatec vollständig (1.1070.0, Patrick 4. Dezember 2026 mit 2026006819: „es müssen
# alle daten drin sein inkl. lieferungen“): erledigte Fälligkeiten und Gewatec-Lieferungen zählen wie im
# Gewatec (Lieferungen 520, Offen 500, Überlieferung 20, Fälligkeiten 1'000). Erfundene Daten.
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
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'gwa', typ: 'auftrag', nr: '2026009819', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-05-13', daten: { gewatec: { Auftrag: '1' } } },
  { id: 'gwl', typ: 'lieferschein', nr: '2026019369', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-09', daten: { gewatec: {} } });
TEST.daten.erp_positionen.push(
  { id: 'gp1', beleg_id: 'gwa', pos: 1, artikel_id: 'a2', menge: 1000, einheit: 'Stk', preis: 52, termin: '2027-02-26',
    daten: { pe: 100, gewatec: { AuftragsPosition: '8406' },
      abrufe: [{ kw: '47/26', termin: '2026-11-19', menge: 250, bemerkung: 'Abruf X1', erledigt: true, geliefert: 260 },
               { kw: '47/26', termin: '2026-11-19', menge: 250, bemerkung: 'Abruf X2', erledigt: true, geliefert: 260 },
               { kw: '08/27', termin: '2027-02-26', menge: 500, bemerkung: 'Abruf X3' }],
      lieferungen_gw: [{ nr: '2026019369', pos: 1, datum: '2026-11-09', menge: 260 }, { nr: '2026019369', pos: 2, datum: '2026-11-09', menge: 260 }] } },
  // Lieferschein aus dem Abgleich, noch nicht verknüpft (auftrag_offen)
  { id: 'gl1', beleg_id: 'gwl', pos: 1, artikel_id: 'a2', menge: 260, einheit: 'Stk', daten: { auftrag_offen: 'gp1' } },
  { id: 'gl2', beleg_id: 'gwl', pos: 2, artikel_id: 'a2', menge: 260, einheit: 'Stk', daten: { auftrag_offen: 'gp1' } });
"""

def lauf(p, verknuepft):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    # zweiter Lauf: Lieferschein-Positionen fest verknüpft, dürfen nicht doppelt zählen
    if verknuepft: body += "\nTEST.daten.erp_positionen.forEach(p => { if (p.daten && p.daten.auftrag_offen === 'gp1') { p.bezug_id = 'gp1'; delete p.daten.auftrag_offen; } });\n"
    print("--- Lauf", "verknüpft" if verknuepft else "Gewatec-Lieferungen")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026009819"); pg.wait_for_timeout(500)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026009819").first.click(); pg.wait_for_timeout(800)
    pg.locator("[data-erp-typ='auftrag'] [data-erp-zeile]").first.click(); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-erp-lp]", timeout=8000)
    lp = pg.locator("[data-erp-lp]").first
    pruefe(lp.locator("[data-erp-lp-zeile]").count() == 3, "drei Fälligkeiten")
    pruefe(lp.locator("[data-erp-lp-zeile].lp-gut").count() == 2, "zwei erledigt (grün)")
    pruefe(lp.locator("[data-erp-lp-lief]").count() == 2, "zwei Lieferungen (%d)" % lp.locator("[data-erp-lp-lief]").count())
    pruefe(lp.locator("[data-erp-lp-ls='2026019369'] , button[data-erp-lp-ls='2026019369']").count() >= 1, "Lieferschein-Nr. bei der Lieferung")
    t = lambda s: lp.locator(s).inner_text().strip()
    oz = [lp.locator("[data-erp-lp-zeile]").nth(i).locator("td").nth(6).inner_text().strip() for i in range(3)]
    pruefe(oz == ["", "", "500"], "Spalte Offen wie im Gewatec: %s" % oz)
    pruefe(t("[data-erp-lp-lieferungen]") == "520", "Lieferungen 520: %s" % t("[data-erp-lp-lieferungen]"))
    pruefe(t("[data-erp-lp-offen]") == "500", "Offen 500: %s" % t("[data-erp-lp-offen]"))
    pruefe(t("[data-erp-lp-ueber]") == "20", "Überlieferung 20: %s" % t("[data-erp-lp-ueber]"))
    pruefe(t("[data-erp-lp-rueck]") == "0", "keine Rückstände: %s" % t("[data-erp-lp-rueck]"))
    pruefe(lp.locator("button[data-erp-lp-ls='2026019369']").count() == 2, "Lieferschein im HOFER-ERP lässt sich öffnen")
    pg.screenshot(path="/tmp/lp-gewatec.png")
    br.close()

with sync_playwright() as p:
    lauf(p, False)
    lauf(p, True)

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
