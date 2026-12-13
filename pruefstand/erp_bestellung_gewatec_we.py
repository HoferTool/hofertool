# Wareneingänge aus dem Gewatec an der Bestellung (1.1220.0, Patrick 13. Dezember 2026 zu 2021005184:
# „warum sind hier keine lieferungen eingetragen?“): Rahmenbestellung 75'000 auf Abruf mit vier
# Gewatec-Lieferungen (9'954) zeigt sie unter Lieferungen und Offen 65'046; eine im Gewatec ausgelieferte
# Position (erledigt_gewatec) ist nicht mehr offen. Erfundene Daten.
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
  { id: 'gwb', typ: 'bestellung', nr: '2021009184', partner_id: 'l1', art: 'rahmen', status: 'offen', datum: '2021-12-01', daten: { gewatec: { Bestellung: '1' } } });
TEST.daten.erp_positionen.push(
  { id: 'bp1', beleg_id: 'gwb', pos: 10, artikel_id: 'a2', menge: 75000, einheit: 'Stk', preis: 0.45,
    daten: { pe: 1, bestellt: 75000, gewatec: { BestellPosition: '5573' },
      abrufe: [{ kw: '', bis: '2022-02-28', abruf: true, menge: 75000, termin: '', bemerkung: '1. Teillieferung' }],
      lieferungen_gw: [{ nr: '5228607', datum: '2022-01-28', menge: 2470, gw: 1 }, { nr: '528704', datum: '2022-02-02', menge: 1441, gw: 2 },
                       { nr: '528716', datum: '2022-02-07', menge: 1088, gw: 3 }, { nr: '528819', datum: '2022-03-04', menge: 4955, gw: 4 }] } },
  { id: 'bp2', beleg_id: 'gwb', pos: 20, artikel_id: 'a2', menge: 500, einheit: 'Stk', preis: 1,
    daten: { pe: 1, erledigt_gewatec: true, gewatec: { BestellPosition: '5574' }, lieferungen_gw: [{ nr: '9', datum: '2022-03-04', menge: 300, gw: 5 }] } });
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
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2021009184"); pg.wait_for_timeout(500)
    zeile = pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2021009184").first
    pruefe("teilweise eingegangen" in zeile.inner_text(), "Stand in der Liste: teilweise eingegangen (%s)" % zeile.inner_text().replace("\n", " ")[:160])
    zeile.click(); pg.wait_for_timeout(800)
    pg.locator("[data-erp-typ='bestellung'] [data-erp-zeile]").first.click(); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-erp-lp]", timeout=8000)
    lp = pg.locator("[data-erp-lp]").first
    t = lambda s: lp.locator(s).inner_text().strip()
    pruefe(lp.locator("[data-erp-lp-lief='gewatec']").count() == 4, "vier Lieferungen aus dem Gewatec (%d)" % lp.locator("[data-erp-lp-lief]").count())
    pruefe(lp.locator("[data-erp-lp-ls='528819']").count() == 1, "Lieferschein des Lieferanten bei der Lieferung")
    pruefe(t("[data-erp-lp-lieferungen]") == "9'954", "Lieferungen 9'954: %s" % t("[data-erp-lp-lieferungen]"))
    pruefe(t("[data-erp-lp-offen]") == "65'046", "Offen 65'046: %s" % t("[data-erp-lp-offen]"))
    pg.screenshot(path="/tmp/be-lieferungen.png")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
