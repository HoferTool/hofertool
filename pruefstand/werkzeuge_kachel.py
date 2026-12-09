# 1.1153.0 (Wunsch Patrick 9. Dezember 2026): Kachel „Werkzeuge“ unter
# Hilfsprogramme neben Rechner, öffnet 508 Werkzeuge im Pad Mode; Zurück schliesst.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("NAV_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
D = """;
(function(){ TEST.daten.profiles[0].einstellungen = Object.assign({}, TEST.daten.profiles[0].einstellungen || {}, { neuerLook: true }); })();
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for dunkel in (False, True):
        ctx = br.new_context(viewport={"width": 1280, "height": 860})
        pg = ctx.new_page(); pf = []
        pg.on("pageerror", lambda e: pf.append(str(e)[:300]))
        ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + D + (";TEST.daten.profiles[0].einstellungen.dunkel=true;" if dunkel else "")))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            ctx.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/hilfsprogramme", wait_until="domcontentloaded")
        pg.wait_for_selector("#hp-wahl", timeout=20000); pg.wait_for_timeout(800)
        reihe = pg.eval_on_selector_all("#hp-wahl [data-hp]", "l => l.map(a => a.dataset.hp)")
        pruefe("werkzeuge" in reihe and reihe.index("werkzeuge") == reihe.index("rechner") + 1, "Kachel Werkzeuge gleich nach Rechner: " + str(reihe))
        pruefe(pg.locator("#hp-wahl [data-hp='werkzeuge'] svg image").count() == 1, "Symbol mit Logo-Plakette")
        pg.screenshot(path=BILD + f"/werkzeuge-kachel{'-dunkel' if dunkel else ''}.png")
        pg.click("#hp-wahl [data-hp='werkzeuge']")
        pg.wait_for_selector("#pad #pad-wz5", timeout=8000)
        pruefe(True, "Pad mit 508 Werkzeuge offen")
        pruefe(location := pg.evaluate("location.hash") == "#/hilfsprogramme", "Adresse bleibt Hilfsprogramme")
        pg.click("#pad [data-padzurueck]"); pg.wait_for_timeout(600)
        pruefe(pg.locator("#pad").count() == 0 and pg.locator("#hp-wahl").count() == 1, "Zurück schliesst das Pad, Kacheln wieder da")
        # Menüeintrag unter Rechner
        nav = pg.evaluate("(document.querySelector('nav, .nav, aside') || document.body).innerText")
        pruefe("Rechner\nWerkzeuge" in nav, "Menüeintrag Werkzeuge gleich unter Rechner")
        pruefe(not pf, "keine Seitenfehler " + str(pf[:2]))
        ctx.close()
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
