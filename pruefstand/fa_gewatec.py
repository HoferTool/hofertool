# FA-Buchungen aus dem Gewatec (seit 1.1132.0): daten.fertig_gw an der FA-Position zählt bei
# eingebucht/offen mit und steht unter „Bisher eingebucht“, ohne den Lagerbestand zu ändern
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
TEST.daten.erp_partner = [];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008600', status: 'offen', datum: '2026-11-30', daten: { ap: [] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 1000, einheit: 'Stk', daten: { idx: 'B',
  fertig_gw: [{ gw: 1, am: '2026-11-20T08:00:00+00:00', menge: 300, lager: 'FL', idx: 'B', wer: 'jfe' },
              { gw: 2, am: '2026-11-27T08:00:00+00:00', menge: 250, lager: 'FL', idx: 'B', wer: 'jfe' }] } }];
TEST.daten.erp_bewegungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bedingungen = []; })();
TEST.erpImTool = true;
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    pg.locator("tr:has-text('2026008600')").first.click(); pg.wait_for_selector("[data-erp-aktion='fertig']")
    pg.locator("[data-erp-beleg]").last.locator("[data-erp-aktion='fertig']").click(); pg.wait_for_selector(".dialog[data-erp-fenster='fertig'] input")
    kopf = pg.inner_text(".dialog[data-erp-fenster='fertig'] p")
    print(kopf)
    pruefe("eingebucht 550, offen 450", "eingebucht 550" in kopf and "offen 450" in kopf)
    pruefe("Vorschlag Menge = offen", pg.input_value(".dialog[data-erp-fenster='fertig'] [data-erp-feld='menge']") == "450")
    liste = pg.inner_text(".dialog[data-erp-fenster='fertig'] [data-erp-fm-liste]")
    print(liste)
    pruefe("Liste mit zwei Gewatec-Buchungen", pg.locator(".dialog[data-erp-fenster='fertig'] [data-erp-fm-liste] tbody tr").count() == 2
      and "Gewatec (jfe)" in liste and "FL" in liste and "300" in liste and "2026008600" in liste)
    summe = pg.inner_text(".dialog[data-erp-fenster='fertig'] [data-erp-fm-summe]")
    print(summe)
    pruefe("Aufsummierung: Total 550, fehlt 450", "550" in summe and "Fehlt noch 450" in summe)
    pruefe("laufende Summe 300 und 550", "550" in pg.inner_text(".dialog[data-erp-fenster='fertig'] [data-erp-fm-liste] tbody tr:last-child"))
    pruefe("keine Lagerbuchung angelegt", pg.evaluate("TEST.daten.erp_bewegungen.length") == 0)
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
