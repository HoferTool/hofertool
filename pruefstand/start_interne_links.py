# Startseite (seit 1.1256.0): Meldungen „Neue Links für alle PCs“ und
# „HOFER-ERP statt Gewatec“; „Nicht mehr zeigen“ je Gerät, Externe sehen nichts
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
EXTERN = "(() => { daten.profiles[0].role = 'extern'; })();\n"
def seite(br, extern=False, dunkel=False, breite=1440):
    pg = br.new_context(viewport={"width": breite, "height": 900}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    body = FAKE if not extern else FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
        EXTERN + "if (typeof window !== \"undefined\") window.TEST = TEST;")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(900)
    return pg
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = seite(br)
    pruefe("Links-Karte da", pg.locator("#db-interne-links").count() == 1)
    pruefe("Gewatec-Karte da", pg.locator("#db-gewatec-weg").count() == 1)
    t = pg.locator("#db-interne-links").inner_text()
    pruefe("Chrome nicht Edge", "Chrome" in t and "nicht Edge" in t)
    pruefe("nur PCs", "Nur PCs" in t and "iPads" in t)
    pruefe("drei Links", pg.locator("#db-interne-links li a[href^='https://api.hofertool.ch:9443/']").count() == 3)
    pg.locator("#db-gewatec-weg").screenshot(path="/tmp/bild/gewatec.png")
    pg.locator("#db-interne-links").screenshot(path="/tmp/bild/links.png")
    pg.click("#db-interne-links-weg"); pg.wait_for_timeout(200)
    pruefe("Links-Karte weg", pg.locator("#db-interne-links").count() == 0)
    pg.click("#db-gewatec-weg-zu"); pg.wait_for_timeout(200)
    pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(900)
    pruefe("nach Neuladen beide weg", pg.locator("#db-interne-links, #db-gewatec-weg").count() == 0)
    pg = seite(br, breite=390)
    w = pg.evaluate("document.documentElement.scrollWidth")
    pruefe("Handy ohne seitliches Rollen", w <= 390)
    pg = seite(br, extern=True)
    pruefe("Externe sehen nichts", pg.locator("#db-interne-links, #db-gewatec-weg").count() == 0)
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
