# Positionsnummern (1.1059.1, Patrick 4. Dezember 2026: „warum gibt es hier einen auftrag mit
# pos 10. der auftrag hat nur 1 position“): Speichern nummeriert nicht mehr 10, 20 … neu,
# Gewatec-Aufträge bekommen ihre Gewatec-Nummer zurück, neue Positionen zählen 1, 2, 3 weiter.
# Erfundene Daten.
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
  { id: 'ab7', typ: 'auftrag', nr: '2026000771', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-16', daten: { gewatec: { Auftrag: '1' } } },
  { id: 'ab8', typ: 'auftrag', nr: '2026000772', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-16', daten: { gewatec: { Auftrag: '2' } } });
TEST.daten.erp_positionen.push(
  { id: 'p71', beleg_id: 'ab7', pos: 10, artikel_id: 'a2', menge: 305, einheit: 'Stk', preis: 3.6, daten: { gewatec: { AuftragsPosNr: '1' } } },
  { id: 'p81', beleg_id: 'ab8', pos: 1, artikel_id: 'a2', menge: 100, einheit: 'Stk', preis: 3.6, daten: { gewatec: { AuftragsPosNr: '1' } } },
  { id: 'p82', beleg_id: 'ab8', pos: 2, artikel_id: 'a2', menge: 200, einheit: 'Stk', preis: 3.6, daten: { gewatec: { AuftragsPosNr: '2' } } });
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    posnr = lambda bid: pg.evaluate("TEST.daten.erp_positionen.filter(p => p.beleg_id === '%s').map(p => p.pos).sort((a, b) => a - b)" % bid)
    def speichern(nr):
        while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
        pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
        pg.locator("#inhalt input[type=search]").first.fill(nr); pg.wait_for_timeout(400)
        pg.locator("#inhalt .erp-tabelle tbody tr", has_text=nr).first.click(); pg.wait_for_timeout(800)
        pg.locator("[data-erp-bearbeiten]").last.click(); pg.wait_for_timeout(500)
        pg.locator("[data-erp-speichern]").last.click(); pg.wait_for_timeout(1500)
    speichern("2026000771")
    pruefe(posnr("ab7") == [1], "Gewatec-Auftrag mit Pos. 10 bekommt Pos. 1 zurück: %s" % posnr("ab7"))
    speichern("2026000772")
    pruefe(posnr("ab8") == [1, 2], "Pos. 1 und 2 bleiben beim Speichern: %s" % posnr("ab8"))
    # Neue Position in der Ansicht zählt 1, 2, 3 weiter
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000772").first.click(); pg.wait_for_timeout(800)
    pg.locator("[data-erp-ansicht-neupos]").last.click(); pg.wait_for_timeout(600)
    f = pg.locator("[data-erp-posfenster]")
    pruefe(f.count() >= 1 and f.last.get_attribute("data-erp-posfenster") == "3", "neue Position wird Pos. 3: %s" % (f.last.get_attribute("data-erp-posfenster") if f.count() else None))
    pruefe(not PFL, "keine Seitenfehler %s" % PFL)
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
