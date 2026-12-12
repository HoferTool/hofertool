# Rechnung aus einem vom Gewatec übernommenen, offenen Lieferschein: dieser hängt nicht über
# bezug_id am Auftrag, sondern über daten.auftrag_offen. Der Preis muss trotzdem kommen
# (1.1202.1, Patrick 12. Dezember 2026: „warum kommen keine preise in die erstellten rechnungen“).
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
 { id: 'abX', typ: 'auftrag', nr: '2026000777', partner_id: 'k1', status: 'offen', datum: '2026-11-01', daten: {} },
 { id: 'lsX', typ: 'lieferschein', nr: '2026015482', partner_id: 'k1', status: 'offen', datum: '2026-12-11', daten: {} },
 { id: 'lsY', typ: 'lieferschein', nr: '2026015483', partner_id: 'k1', status: 'offen', datum: '2026-12-11', daten: {} });
TEST.daten.erp_positionen.push(
 { id: 'apX', beleg_id: 'abX', pos: 1, artikel_id: 'a2', menge: 5000, einheit: 'Stk', preis: 153, daten: { pe: 100 } },
 { id: 'lpX', beleg_id: 'lsX', pos: 1, artikel_id: 'a2', menge: 1100, einheit: 'Stk', preis: 153, bezug_id: null, daten: { pe: 100, auftrag_offen: 'apX', gewatec: { LSID: '2026015482' } } },
 { id: 'lpY', beleg_id: 'lsY', pos: 1, artikel_id: 'a2', menge: 10000, einheit: 'Stk', preis: 0.52, bezug_id: null, daten: { pe: 1, gewatec: { LSID: '2026015483' } } });
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten.sammel = false;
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
    pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-lswahl]", timeout=10000)
    for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
    for nr in ["2026015482", "2026015483"]:
        pg.locator("[data-erp-lswahl='%s'] input" % nr).check()
    n0 = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').length")
    pg.locator(".dialog:has([data-erp-lswahl]) [data-erp-ja]").click(); pg.wait_for_timeout(1500)
    ids = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').slice(%d).map(b => b.id)" % n0)
    pruefe(len(ids) == 2, "zwei Rechnungen erstellt: %s" % ids)
    rp = pg.evaluate("TEST.daten.erp_positionen.filter(p => %s.includes(p.beleg_id)).map(p => [p.bezug_id, p.menge, Number(p.preis), p.daten.pe]).sort()" % ids)
    pruefe(["lpX", 1100, 153, 100] in rp, "Preis über auftrag_offen aus dem Auftrag, pro 100: %s" % rp)
    pruefe(["lpY", 10000, 0.52, 1] in rp, "ohne Auftrag Preis vom Lieferschein: %s" % rp)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
