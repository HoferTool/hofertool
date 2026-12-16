# Anzahl Exemplare je Formular (1.1273.0, Patrick 16. Dezember 2026: „ich will bei den
# druckeinstellungen der formulare anzahl exemplare bestimmen können“). Die Spalte heisst
# „Exemplare“ und gilt jetzt auch für das Druckfenster dieses Geräts: die Seiten stehen
# n-mal im Druckblatt; in der Vorschau ist die Anzahl immer da und änderbar.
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
TEST.daten.app_config.push({ schluessel: 'erp_druck', wert: JSON.stringify({ standard: { ab: { drucker: 'geraet', vorschau: false, kopien: 3 }, re: { kopien: 2 } } }) });
TEST.daten.druckauftraege = [];
"""
ZAEHLEN = "window.print = function () { try { const t = window.top; t.__gedruckt = (t.__gedruckt || 0) + 1; } catch (e) {} };"

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); ctx.add_init_script(ZAEHLEN)
    pg = ctx.new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    oben = lambda: pg.locator("[data-erp-beleg]").last
    def beleg(reiter, bid):
        pg.click("[data-erp-reiter='%s']" % reiter); pg.wait_for_timeout(300)
        pg.locator("[data-erp-zeile='%s'], [data-erp-zeile^='%s:']" % (bid, bid)).first.click(); oben().wait_for()

    # AB: Druckfenster dieses Geräts ohne Vorschau, 3 Exemplare
    beleg("auftrag", "ab1")
    oben().locator("[data-erp-ab-drucken]").click(); pg.wait_for_timeout(5000)
    ex = pg.evaluate("TEST.exemplare || null")
    pruefe(ex and ex["kopien"] == 3, "AB direkt: 3 Exemplare %s" % ex)
    n = pg.evaluate("(() => { const r = [...document.querySelectorAll('iframe[data-erp-druckrahmen]')].pop(); return r ? (r.srcdoc.match(/class='s'/g) || []).length : 0 })()")
    pruefe(ex and n == 3 * ex["seiten"], "Druckblatt hat %s Seiten (3 x %s)" % (n, ex and ex["seiten"]))
    pruefe(pg.evaluate("window.__gedruckt || 0") >= 1, "Druckfenster aufgerufen")

    # Rechnung: Vorschau mit Feld Exemplare = 2, auch ohne Drucker
    while pg.locator("[data-erp-beleg]").count(): pg.locator("[data-erp-beleg] [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.evaluate("TEST.exemplare = null")
    beleg("rechnung", "re1")
    oben().locator("[data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pruefe(pg.locator("[data-erp-vorschau-kopien]").input_value() == "2", "Vorschau: Exemplare 2 aus den Einstellungen")
    pg.locator("[data-erp-vorschau-kopien]").fill("4")
    with pg.expect_popup() as po: pg.locator("[data-erp-vorschau-geraet]").click()
    w = po.value; pg.wait_for_timeout(1500)
    ex = pg.evaluate("TEST.exemplare || null")
    nw = w.evaluate("document.querySelectorAll('.s').length")
    pruefe(ex and ex["kopien"] == 4 and nw == 4 * ex["seiten"], "Auf diesem Gerät: 4 Exemplare, %s Seiten" % nw)
    w.close()

    # Druckeinstellungen: Spalte heisst Exemplare
    pg.locator("[data-erp-vorschau-einst]").click()
    pg.wait_for_selector("[data-erp-druckeinst]", timeout=8000)
    pruefe("Exemplare" in pg.locator("[data-erp-druckeinst] thead").inner_text(), "Spalte Exemplare in den Druckeinstellungen")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
