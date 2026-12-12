# Startseite anpassen (1.1202.0): Bereiche je Person aus- und einblenden und
# per Ziehen anordnen, Standard wiederherstellen; bleibt nach Neuladen.
import sys, time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
    "TEST.neuesMenue = true;\nif (typeof window !== \"undefined\") window.TEST = TEST;")
fehler = []

def reihe(pg):
    return pg.evaluate("[...document.querySelectorAll('.sn2-spalten > [data-karte]')].map(z => z.dataset.karte)")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1280, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("Seitenfehler: " + str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(3000)
    vorher = reihe(pg)
    print("Standard:", vorher)
    if not pg.locator("[data-start-anpassen]").count(): fehler.append("kein Knopf Startseite anpassen")
    pg.locator("[data-start-anpassen]").click(); pg.wait_for_timeout(600)
    if not pg.locator("#start-anpassen").count(): fehler.append("Fenster geht nicht auf")
    liste = pg.evaluate("[...document.querySelectorAll('#sa-karten [data-zieh]')].map(z => z.dataset.zieh)")
    print("Im Fenster:", liste)
    # Einkaufsliste und Solaranlage ausblenden
    pg.locator("[data-sa-an='einkauf']").click(); pg.locator("[data-sa-an='solar']").click(); pg.wait_for_timeout(500)
    if "einkauf" in reihe(pg): fehler.append("Einkauf noch sichtbar")
    if pg.locator(".sn2 .solar, .sn2 #db-solar").count(): print("Hinweis: Solar-Element noch da?")
    # Notizen vor die Batterien ziehen
    pg.locator("[data-griff='notizen']").scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    g = pg.locator("[data-griff='notizen']").bounding_box(); z = pg.locator("[data-zieh='batterien']").bounding_box()
    pg.mouse.move(g["x"] + 10, g["y"] + 10); pg.mouse.down()
    for i in range(1, 16): pg.mouse.move(g["x"] + 10, g["y"] + 10 + (z["y"] - g["y"] - 10) * i / 15); pg.wait_for_timeout(20)
    pg.mouse.up(); pg.wait_for_timeout(700)
    pg.screenshot(path=f"{BILD}/sa-fenster.png")
    nachher = reihe(pg)
    print("Nach Ziehen:", nachher)
    erwartet = [k for k in vorher if k not in ("notizen", "einkauf")]
    erwartet.insert(erwartet.index("batterien"), "notizen")
    if nachher != erwartet: fehler.append("Reihenfolge nach Ziehen falsch")
    pg.locator("#start-anpassen [data-zu]").click(); pg.wait_for_timeout(400)
    pg.reload(wait_until="domcontentloaded"); pg.wait_for_timeout(3000)
    neu = reihe(pg)
    print("Nach Neuladen:", neu)
    if neu != erwartet: fehler.append("nach Neuladen nicht gemerkt")
    pg.screenshot(path=f"{BILD}/sa-start.png")
    pg.locator("[data-start-anpassen]").click(); pg.wait_for_timeout(500)
    pg.locator("[data-sa-standard]").click(); pg.wait_for_timeout(600)
    if reihe(pg) != vorher: fehler.append("Standard nicht wiederhergestellt: " + str(reihe(pg)))
    print("aktiv:", pg.evaluate("document.activeElement && document.activeElement.outerHTML.slice(0,80)"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    if pg.locator("#start-anpassen").count(): fehler.append("Escape schliesst nicht")
    # Handy: Fenster passt ohne seitliches Rollen
    hp = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True).new_page()
    hp.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        hp.route(u, lambda r: r.abort())
    hp.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); hp.wait_for_timeout(3000)
    hp.locator("[data-start-anpassen]").tap(); hp.wait_for_timeout(600)
    b = hp.evaluate("document.querySelector('#start-anpassen').getBoundingClientRect().width")
    print("Handy Breite Fenster:", b)
    if b > 390: fehler.append("Fenster am Handy zu breit")
    hp.screenshot(path=f"{BILD}/sa-handy.png")
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
