# Druckfenster des eigenen PCs ohne Vorschau (1.1208.0, Patrick 13. Dezember 2026:
# „ich will den AB auswählen können“). Steht ein Formular auf „Druckfenster auf diesem
# Gerät“ und Vorschau „nein“, geht gleich das Druckfenster des Browsers auf (unsichtbarer
# Rahmen, kein neuer Tab, keine Vorschau); dort sind die Drucker des PCs wählbar. Die
# Druckeinstellungen erklären, woher ihre Druckerliste kommt.
import time, re, os, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.app_config.push({ schluessel: 'druck_status', wert: JSON.stringify({ gesehen: new Date().toISOString(), rechner: 'PC-PROBE',
  drucker: ['\\\\\\\\srv\\\\Buero'], standard: '\\\\\\\\srv\\\\Buero', excel: false, faecher: {} }) });
TEST.daten.app_config.push({ schluessel: 'erp_druck', wert: JSON.stringify({ standard: { ab: { drucker: 'geraet', vorschau: false } } }) });
TEST.daten.druckauftraege = [];
"""
# print() in jedem Rahmen zählen statt das Druckfenster zu öffnen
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

    # Auftragsbestätigung (wie live eingestellt): Druckfenster gleich, keine Vorschau, kein Tab, kein Pool-Auftrag
    beleg("auftrag", "ab1")
    n0 = len(pg.context.pages)
    oben().locator("[data-erp-ab-drucken]").click(); pg.wait_for_timeout(3000)
    pruefe(pg.locator("[data-erp-vorschau]").count() == 0, "keine Vorschau")
    pruefe(len(pg.context.pages) == n0, "kein neuer Tab")
    pruefe(pg.evaluate("TEST.rahmenDruck || 0") == 1 and pg.locator("iframe[data-erp-druckrahmen]").count() == 1, "unsichtbarer Druckrahmen")
    pruefe(pg.evaluate("window.__gedruckt || 0") >= 1, "Druckfenster aufgerufen: %s" % pg.evaluate("window.__gedruckt || 0"))
    pruefe(not pg.evaluate("TEST.daten.druckauftraege.length"), "kein Auftrag an den Druck-Rechner")
    pg.locator("[data-erp-beleg-druckeinst]").last.click()
    pg.wait_for_selector("[data-erp-druckeinst]", timeout=8000)
    pruefe(True, "Knopf Druckeinstellungen neben Drucken im Beleg")
    pg.locator("[data-erp-druckeinst] [data-nein]").click(); pg.wait_for_timeout(300)
    pruefe("AUFTRAGSBEST" in pg.evaluate("TEST.letztesFormular || ''").upper(), "Formular ist die Auftragsbestätigung")

    # Rechnung ohne Einstellung: weiter die Vorschau
    while pg.locator("[data-erp-beleg]").count(): pg.locator("[data-erp-beleg] [data-nein]").last.click(); pg.wait_for_timeout(200)
    beleg("rechnung", "re1")
    oben().locator("[data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pruefe(pg.locator("[data-erp-vorschau]").count() == 1, "ohne Einstellung: Vorschau wie bisher")
    pg.locator("[data-erp-vorschau-einst]").click()
    pg.wait_for_selector("[data-erp-druckeinst-pc]", timeout=8000)
    t = pg.locator("[data-erp-druckeinst-pc]").inner_text()
    pruefe("PC-PROBE" in t and "AB" in t, "Druckeinstellungen erklären die Druckerliste: %s" % t[:80])

    # Auftrag im eigenen Browserfenster: das Druckfenster geht dort auf, nicht im Hauptfenster dahinter
    # dazu als Mitarbeiter (nicht Admin): Druckeinstellungen sehen alle mit ERP (1.1209.1)
    body3 = body + ";\nTEST.eigenesFenster = true;\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).role = 'mitarbeiter';\n"
    pg.unroute("**/cdn.jsdelivr.net/**")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body3))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    with pg.expect_popup() as po: pg.locator("[data-erp-zeile='ab1'], [data-erp-zeile^='ab1:']").first.click()
    w = po.value; w.wait_for_selector("[data-erp-ab-drucken]", timeout=10000)
    pruefe(w.locator("[data-erp-beleg-druckeinst]").count() == 1, "Mitarbeiter sieht Knopf Druckeinstellungen")
    w.locator("[data-erp-ab-drucken]").click(); pg.wait_for_timeout(3000)
    pruefe(w.locator("iframe[data-erp-druckrahmen]").count() == 1 and pg.locator("iframe[data-erp-druckrahmen]").count() == 0, "eigenes Fenster: Druckrahmen dort, nicht im Hauptfenster")
    pruefe(w.title().startswith("Auftragsbestätigung") and "Gesamtwert" not in w.title(), "Fenstertitel beim Drucken = Formular (PDF-Name): %s" % w.title())
    pruefe(w.evaluate("window.__gedruckt || 0") >= 1 and not pg.evaluate("window.__gedruckt || 0"), "eigenes Fenster: Druckfenster dort aufgerufen")
    # Strg + P im abgelösten Fenster druckt wie der Knopf (die AB), nicht den Bildschirm
    vorher = w.evaluate("document.querySelectorAll('iframe[data-erp-druckrahmen]').length")
    w.locator("[data-erp-beleg]").last.click(position={"x": 5, "y": 5}); w.keyboard.press("Control+p"); pg.wait_for_timeout(3000)
    pruefe(w.evaluate("document.querySelectorAll('iframe[data-erp-druckrahmen]').length") == vorher + 1, "Strg + P im eigenen Fenster druckt die AB")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
