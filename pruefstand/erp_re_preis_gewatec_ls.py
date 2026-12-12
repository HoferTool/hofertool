# Rechnung aus einem vom Gewatec übernommenen, offenen Lieferschein: dieser hängt nicht über
# bezug_id am Auftrag, sondern über daten.auftrag_offen. Der Preis muss trotzdem kommen
# (1.1202.1, Patrick 12. Dezember 2026: „warum kommen keine preise in die erstellten rechnungen“).
# Seit 1.1204.0: Preis nur aus dem Auftrag, ohne Auftrag keine Rechnung. Erfundene Daten.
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
    def oeffnen(nrn):
        pg.evaluate("document.querySelector(\"[data-erp-reiter='rechnung']\").click()"); pg.wait_for_timeout(400)
        pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-lswahl]", timeout=10000)
        for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
        for nr in nrn: pg.locator("[data-erp-lswahl='%s'] input" % nr).check()
        pg.locator(".dialog:has([data-erp-lswahl]) [data-erp-ja]").click(); pg.wait_for_timeout(1500)
    n0 = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').length")
    # Ohne Auftrag: keine Rechnung, Meldung nennt den Lieferschein
    oeffnen(["2026015483"])
    n1 = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').length")
    txt = pg.evaluate("document.body.innerText")
    pruefe(n1 == n0 and "2026015483" in txt and "kein Auftrag" in txt, "ohne Auftrag keine Rechnung, mit Meldung")
    while pg.locator(".dialog [data-nein], .gf [data-nein]").count(): pg.locator(".dialog [data-nein], .gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    # Über auftrag_offen: Preis aus dem Auftrag
    oeffnen(["2026015482"])
    ids = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').slice(%d).map(b => b.id)" % n0)
    pruefe(len(ids) == 1, "eine Rechnung erstellt: %s" % ids)
    rp = pg.evaluate("TEST.daten.erp_positionen.filter(p => %s.includes(p.beleg_id)).map(p => [p.bezug_id, p.menge, Number(p.preis), p.daten.pe])" % ids)
    pruefe(rp == [["lpX", 1100, 153, 100]], "Preis über auftrag_offen aus dem Auftrag, pro 100: %s" % rp)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
