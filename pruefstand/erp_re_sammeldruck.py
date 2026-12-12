# Mehrere Rechnungen aus Lieferscheinen: danach Liste mit Öffnen und Sammeldruck im
# Druckfenster des Browsers (1.1203.0, Wunsch Patrick 12. Dezember 2026). Erfundene Daten.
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
TEST.daten.erp_belege_gewatec = [
 { gw_key:'LS1', typ:'lieferschein', nr:'2026015420', datum:'2026-11-28', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:200, einheit:'Stk', preis:3.72, preis_pro:1, betrag:744, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'4600000999', daten:{ pos:1 } },
 { gw_key:'LS2', typ:'lieferschein', nr:'2026015421', datum:'2026-11-29', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:50, einheit:'Stk', preis:3.72, preis_pro:1, betrag:186, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'LS3', typ:'lieferschein', nr:'2026015300', datum:'2026-11-20', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:10, einheit:'Stk', preis:3.72, preis_pro:1, betrag:37.2, erledigt:true, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } }];
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten = { ...((TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten || {}), sammel: false };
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
    pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-gwlswahl]", timeout=10000)
    for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
    for c in pg.locator("[data-erp-gwlswahl] input").all(): c.check()
    pg.locator(".dialog:has([data-erp-gwlswahl]) [data-erp-ja]").click()
    pg.wait_for_selector("[data-erp-neue-re]", timeout=10000)
    zeilen = pg.locator("[data-erp-neue-re-zeile]").evaluate_all("l => l.map(e => e.dataset.erpNeueReZeile)")
    pruefe(len(zeilen) == 2, "Liste mit 2 erstellten Rechnungen: %s" % zeilen)
    pruefe(pg.locator("[data-erp-neue-re-drucken]").inner_text().strip() == "Drucken (2)", "alle vorgewählt")
    # Öffnen und wieder schliessen: zurück in der Liste
    pg.locator("[data-erp-neue-re-oeffnen]").first.click(); pg.wait_for_timeout(600)
    pruefe(pg.locator(".gf").count() >= 2, "Rechnung geht über der Liste auf")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-erp-neue-re]").count() == 1, "nach dem Schliessen wieder in der Liste")
    # Nur eine wählen und drucken
    pg.locator("[data-erp-neue-re-zeile] input").nth(1).uncheck()
    pruefe(pg.locator("[data-erp-neue-re-drucken]").inner_text().strip() == "Drucken (1)", "einzeln abwählbar")
    pg.locator("[data-erp-neue-re-zeile] input").nth(1).check()
    with pg.context.expect_page() as neu:
        pg.locator("[data-erp-neue-re-drucken]").click()
    w = neu.value
    pg.wait_for_function("window.TEST && window.TEST.sammelDruck", timeout=30000)
    sd = pg.evaluate("TEST.sammelDruck")
    pruefe(sd["formulare"] == 2 and sd["seiten"] >= 2, "ein Druckauftrag mit beiden Rechnungen: %s" % sd)
    w.wait_for_timeout(800)
    n = w.evaluate("document.querySelectorAll('.s img').length")
    pruefe(n == sd["seiten"], "Druckfenster zeigt alle Seiten: %s" % n)
    pg.screenshot(path="/tmp/neue-re.png")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
