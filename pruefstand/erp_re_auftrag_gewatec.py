# Rechnungsliste: Spalte „Auftrag“ auch bei Rechnungen aus dem Gewatec, deren Lieferschein nicht am
# Auftrag hängt; die Auftragsnr. kommt dann aus gewatec.ABID der Rechnungsposition (1.1190.2). Erfundene Daten.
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
  { id: 'ls9', typ: 'lieferschein', nr: '2026015499', partner_id: 'k1', status: 'abgeschlossen', datum: '2026-12-11', daten: {} },
  { id: 're9', typ: 'rechnung', nr: '2026009699', partner_id: 'k1', status: 'abgeschlossen', datum: '2026-12-11', daten: { gewatec: { Auftrag: '7172' } } });
TEST.daten.erp_positionen.push(
  { id: 'lp9', beleg_id: 'ls9', pos: 1, artikel_id: 'a2', menge: 10, einheit: 'Stk', daten: {} },
  { id: 'rp9', beleg_id: 're9', pos: 1, artikel_id: 'a2', menge: 10, einheit: 'Stk', preis: 3.72, bezug_id: 'lp9',
    daten: { pe: 1, gewatec: { ABID: '2026000640', ABPosNr: '20', LSID: '2026015499' } } });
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
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector(\"[data-erp-reiter='rechnung']\").click()"); pg.wait_for_timeout(400)
    suche = pg.locator(".mat-kopf input[type=search], .mat-kopf input").first
    suche.fill("2026009699"); pg.wait_for_timeout(800)
    zeile = pg.locator("tr:has-text('2026009699')").first
    au = zeile.locator("[data-erp-re-auftrag]").inner_text() if zeile.count() else ""
    ls = zeile.locator("[data-erp-re-ls]").inner_text() if zeile.count() else ""
    best = zeile.locator("[data-erp-bestellnr]").inner_text() if zeile.count() else ""
    pruefe(ls == "2026015499", "Lieferschein steht: %r" % ls)
    pruefe(au == "2026000640", "Auftrag aus gewatec.ABID: %r" % au)
    pruefe("4600000425" in best, "Bestellnr. Kunde vom Auftrag: %r" % best)
    suche.fill("2026009600"); pg.wait_for_timeout(800)
    z2 = pg.locator("tr:has-text('2026009600')").first
    au2 = z2.locator("[data-erp-re-auftrag]").inner_text() if z2.count() else ""
    pruefe(au2 == "2026000640", "verknüpfte Rechnung weiterhin mit Auftrag: %r" % au2)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
