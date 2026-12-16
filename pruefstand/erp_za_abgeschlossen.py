# ZA extern anlegen: Haken „Auch abgeschlossene anzeigen“ (1.1267.0/1.1267.1, Patrick 16. Dezember 2026: FAs, die aus
# dem Gewatec fälschlich als abgeschlossen kamen, sollen trotzdem einen ZA extern bekommen können)
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = [{ id: 'l1', art: 'lieferant', nr: '70001', name: 'Stahl AG', aktiv: true, daten: {} }];
TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bewegungen = [];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
const ap = (zu) => [{ pos: 10, bez: 'Drehen', maschine: '124' }, { pos: 70, bez: 'Härten', code: 'HAERT', extern: true, lieferant_nr: '70001',
  ...(zu ? { erledigt_am: '2026-11-18T08:58:49Z' } : {}) }];
TEST.daten.erp_belege = [
  { id: 'f1', typ: 'fertigung', nr: '2026008559', status: 'abgeschlossen', datum: '2026-11-01', daten: { ap: ap(true) } },
  { id: 'f2', typ: 'fertigung', nr: '2026008600', status: 'offen', datum: '2026-12-01', daten: { ap: ap(false) } },
  { id: 'f3', typ: 'fertigung', nr: '2026008601', status: 'storniert', datum: '2026-12-01', daten: { ap: ap(false) } }];
TEST.daten.erp_positionen = ['f1', 'f2', 'f3'].map((b, i) => ({ id: 'p' + i, beleg_id: b, pos: 1, artikel_id: 'a1', menge: 100, daten: {} }));
TEST.erpAlle = true;
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    if pg.locator("[data-logi-funktion='za-neu']").count() == 0: pg.click("[data-logi-kachel='za-neu']"); pg.wait_for_timeout(300)
    z = pg.locator("[data-logi-funktion='za-neu'] .erp-tabelle tbody tr")
    pruefe(z.count() == 1 and "2026008600" in z.first.inner_text(), "ohne Haken nur der offene FA")
    pruefe(pg.locator("[data-logi-za-abgeschlossen]").inner_text().strip() == "Auch abgeschlossene anzeigen", "Haken mit Beschriftung da")
    pg.check("[data-logi-za-abgeschlossen] input"); pg.wait_for_timeout(300)
    t = pg.locator("[data-logi-funktion='za-neu'] .erp-tabelle tbody").inner_text()
    pruefe(z.count() == 2 and "2026008559" in t and "(abgeschlossen)" in t and "2026008601" not in t, "mit Haken auch abgeschlossener FA, stornierter nicht")
    # Seit 1.1267.1: auch wenn im Gewatec schon eine ZA-Bestellung zum abgeschlossenen FA besteht (FA 2026008559)
    pg.evaluate("""() => { TEST.daten.erp_belege.push({ id: 'gw1', typ: 'bestellung', nr: '2026008770', status: 'abgeschlossen', partner_id: 'l1', datum: '2026-11-20', daten: {} });
      TEST.daten.erp_positionen.push({ id: 'gwp', beleg_id: 'gw1', pos: 1, menge: 10, daten: { gewatec: { faid: '2026008559' } } }); }""")
    pg.evaluate("location.hash='#/'"); pg.wait_for_timeout(500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    if pg.locator("[data-logi-funktion='za-neu']").count() == 0: pg.click("[data-logi-kachel='za-neu']"); pg.wait_for_timeout(300)
    if not pg.locator("[data-logi-za-abgeschlossen] input").is_checked(): pg.check("[data-logi-za-abgeschlossen] input"); pg.wait_for_timeout(300)
    t = pg.locator("[data-logi-funktion='za-neu'] .erp-tabelle tbody").inner_text()
    pruefe("2026008559" in t and "schon bestellt" in t, "abgeschlossener FA mit Gewatec-Bestellung trotzdem da, mit Vermerk")
    # Seit 1.1269.0: Haken „Auch schon bestellte“ zeigt bestellte Arbeitsgänge offener FAs (Teil-/Staffelbestellungen)
    pg.uncheck("[data-logi-za-abgeschlossen] input"); pg.wait_for_timeout(200)
    pg.evaluate("""() => { TEST.daten.erp_positionen.push({ id: 'gwp2', beleg_id: 'gw1', pos: 2, menge: 10, daten: { gewatec: { faid: '2026008600' } } }); }""")
    pg.evaluate("location.hash='#/'"); pg.wait_for_timeout(500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    if pg.locator("[data-logi-funktion='za-neu']").count() == 0: pg.click("[data-logi-kachel='za-neu']"); pg.wait_for_timeout(300)
    pruefe(z.count() == 0, "offener FA mit Bestellung ohne Haken weg")
    pg.check("[data-logi-za-bestellte] input"); pg.wait_for_timeout(300)
    t = pg.locator("[data-logi-funktion='za-neu'] .erp-tabelle tbody").inner_text()
    pruefe(z.count() == 1 and "2026008600" in t and "schon bestellt" in t, "mit Haken „Auch schon bestellte“ offener FA mit Vermerk da")
    pg.check("[data-logi-za-abgeschlossen] input"); pg.wait_for_timeout(300)
    pg.screenshot(path="/tmp/za-abgeschlossen.png")
    pg.locator("[data-logi-funktion='za-neu'] .erp-tabelle tbody tr", has_text="2026008559").click()
    pg.wait_for_selector("[data-erp-za-fenster]"); pg.wait_for_timeout(300)
    m = pg.locator("[data-erp-za-fenster]")
    pruefe("Stahl AG" in m.locator("[data-erp-feld='za_lieferant']").input_value(), "Maske für abgeschlossenen FA geht auf")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("keine" if not fehler else ", ".join(fehler)))
