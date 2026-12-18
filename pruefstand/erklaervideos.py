# Erklärvideos (seit 1.1307.0): Fenster nach der Anmeldung und Karte auf
# der Startseite, bis „Nicht mehr anzeigen“; ein fehlendes Video fehlt
# in der Auswahl; Neuladen im selben Tab zeigt das Fenster nicht nochmals
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def laden(pg):
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(2500)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe, name in [(1440, 900, "pc"), (390, 844, "handy")]:
        ctx = br.new_context(viewport={"width": breite, "height": hoehe})
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
        pg.add_init_script("window.TEST_ERKLAERVIDEOS = ['hofertool-einfach.mp4', 'hofertool-technik.mp4'];")
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        laden(pg)
        pruefe(name + ": Fenster nach Start", pg.locator("#ev-fenster video[src*='hofertool-einfach.mp4']").count() == 1)
        pruefe(name + ": zwei Videos zur Wahl", pg.locator("#ev-fenster [data-ev-wahl]").count() == 2)
        breit = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        pruefe(name + ": kein seitliches Rollen", breit)
        pg.screenshot(path=f"/tmp/ev-{name}-fenster.png")
        pg.click("[data-ev-wahl='technik']"); pg.wait_for_timeout(200)
        pruefe(name + ": Technik-Video", pg.locator("#ev-fenster video[src*='hofertool-technik.mp4']").count() == 1)
        pg.click("#ev-zu"); pg.wait_for_timeout(300)
        pruefe(name + ": Karte auf der Startseite", pg.locator("#db-erklaervideos").count() == 1)
        pg.locator("#db-erklaervideos").screenshot(path=f"/tmp/ev-{name}-karte.png")
        pg.reload(wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(2500)
        pruefe(name + ": Neuladen ohne Fenster", pg.locator("#ev-fenster").count() == 0)
        pruefe(name + ": Karte bleibt", pg.locator("#db-erklaervideos").count() == 1)
        pg.click("[data-ev-los='technik']"); pg.wait_for_timeout(400)
        pruefe(name + ": Karte öffnet Video", pg.locator("#ev-fenster video[src*='hofertool-technik.mp4']").count() == 1)
        pg.click("#ev-aus"); pg.wait_for_timeout(400)
        pruefe(name + ": Nicht mehr anzeigen: Karte weg", pg.locator("#db-erklaervideos").count() == 0)
        aus = pg.evaluate("JSON.stringify(TEST.protokoll.filter(x => JSON.stringify(x).includes('erklaervideos_aus')).length > 0 || JSON.stringify(TEST.daten.profiles || []).includes('erklaervideos_aus'))")
        pruefe(name + ": Vermerk am Konto", aus == "true")
        ctx.close()
    # Nur ein Video in der Ablage: keine Wahl
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); pg = ctx.new_page()
    pg.add_init_script("window.TEST_ERKLAERVIDEOS = ['hofertool-einfach.mp4'];")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    laden(pg)
    pruefe("ein Video: Fenster ohne Wahl", pg.locator("#ev-fenster video").count() == 1 and pg.locator("[data-ev-wahl]").count() == 0)
    ctx.close()
    # Ohne Videos in der Ablage: nichts
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); pg = ctx.new_page()
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    laden(pg)
    pruefe("ohne Videos: kein Fenster, keine Karte", pg.locator("#ev-fenster, #db-erklaervideos").count() == 0)
    ctx.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
