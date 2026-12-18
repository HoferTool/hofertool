# Schiffe versenken im Pausenraum (1.1309.0, Wunsch Patrick 18. Dezember
# 2026): Flotte aufstellen (Schiff aufnehmen, umsetzen), gegen das
# Spänemonster spielen bis zum Ende, zu zweit mit Schleier beim Wechsel.
import time, os
from datetime import datetime, timedelta
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("IB_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1920, "height": 1080}, has_touch=True)
    pg = ctx.new_page()
    heute = datetime.now()
    pg.clock.set_system_time(datetime(heute.year, heute.month, heute.day, 10, 0) + timedelta(days=(2 - heute.weekday()) % 7))
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.add_style_tag(content=".wi-knopf { display: none !important; }")
    pg.evaluate("location.hash='#/pausenraum'"); pg.wait_for_selector(".ib-gestalten--pausenraum"); pg.wait_for_timeout(1200)
    pg.click("[data-ib='neu-kachel']"); pg.wait_for_selector(".dialog-huelle")
    pg.locator(".dialog-huelle input").first.fill("Spiele")
    pg.locator(".dialog-huelle input").nth(1).fill("🎮")
    pg.locator(".dialog-huelle select").last.select_option("spiel")
    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(500)
    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(1000)
    pg.click("[data-ib='anzeige']"); pg.wait_for_selector(".ib-voll--pausenraum .ib-kachel"); pg.wait_for_timeout(1000)
    pg.locator(".ib-voll [data-ibkachel='Spiele']").click(); pg.wait_for_timeout(800)
    pg.screenshot(path=BILD + "/schiffe-liste.png")
    pruefe(pg.locator("[data-sp='wahl-schiffe']").count() == 1, "Schiffe versenken in der Liste")
    lb = pg.locator("[data-sp='liste']").bounding_box()
    kb = pg.locator("[data-sp='wahl-schiffe']").bounding_box()
    pruefe(kb["y"] + kb["height"] <= lb["y"] + lb["height"] + 1, "Karte passt in die Liste")
    pg.click("[data-sp='wahl-schiffe']"); pg.wait_for_timeout(400)
    pg.screenshot(path=BILD + "/schiffe-start.png")

    # --- gegen das Spänemonster ---
    pg.click("[data-sp='sv-computer']"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-sp='sv-aufstellen']").count() == 1, "Aufstellen offen")
    schiff = pg.locator("[data-sp='sv-auf-feld'] .sv-zelle--schiff")
    n0 = schiff.count()
    pruefe(n0 == 17, "17 Schiffsfelder zufällig gesetzt: %d" % n0)
    # ein Schiff wählen, drehen und an andere Stelle setzen
    schiff.first.dispatch_event("pointerdown"); pg.wait_for_timeout(200)
    gelb = pg.locator("[data-sp='sv-auf-feld'] .sv-zelle--gewaehlt")
    pruefe(gelb.count() >= 2, "Schiff gewählt (gelb): %d Felder" % gelb.count())
    vorher = gelb.evaluate_all("l => l.map(e => e.dataset.sv).join()")
    pg.click("[data-sp='sv-drehen']"); pg.wait_for_timeout(150)
    nachher = gelb.evaluate_all("l => l.map(e => e.dataset.sv).join()")
    pruefe(nachher != vorher or pg.locator("[data-sp='sv-hinweis']").inner_text().startswith("Geht nicht"), "Drehen dreht oder sagt, warum nicht")
    vorher = gelb.evaluate_all("l => l.map(e => e.dataset.sv).join()")
    gesetzt = False
    for i in range(99, -1, -1):
        pg.locator("[data-sv='auf-%d']" % i).dispatch_event("pointerdown"); pg.wait_for_timeout(30)
        if gelb.count() == 0: gesetzt = True; break
    pruefe(gesetzt and schiff.count() == n0, "Schiff an anderer Stelle abgelegt, Flotte vollständig")
    pg.screenshot(path=BILD + "/schiffe-aufstellen.png")
    pg.click("[data-sp='sv-bereit']"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-sp='sv-kampf']").count() == 1, "Kampf beginnt")
    pruefe(pg.locator("[data-sp='sv-ziel'] .sv-zelle--schiff").count() == 0, "Gegnerische Schiffe unsichtbar")
    # Pause hält das Monster an
    geschossen = 0
    for i in range(100):
        if pg.locator("[data-sp='sv-ende']").count(): break
        # warten bis ich dran bin
        for _ in range(60):
            if pg.locator("[data-sp='sv-ziel'] .sv-zelle--ziel").count() or pg.locator("[data-sp='sv-ende']").count(): break
            pg.wait_for_timeout(150)
        if pg.locator("[data-sp='sv-ende']").count(): break
        z = pg.locator("[data-sv='ziel-%d']" % i)
        if "sv-zelle--ziel" in (z.get_attribute("class") or ""):
            z.dispatch_event("pointerdown"); geschossen += 1; pg.wait_for_timeout(40)
        if i == 30:
            pg.screenshot(path=BILD + "/schiffe-kampf.png")
            fl = pg.locator(".sp-flaeche").bounding_box()
            raus = pg.evaluate("""(f) => [...document.querySelectorAll('.sv-feld, .sv-seite, .sv-liste')].filter(e => {
              const r = e.getBoundingClientRect(); return r.left < f.x - 1 || r.right > f.x + f.width + 1 || r.top < f.y - 1 || r.bottom > f.y + f.height + 1;
            }).map(e => e.className)""", fl)
            pruefe(not raus, "Kampf passt in die Spielfläche: %s" % raus)
    pg.wait_for_selector("[data-sp='sv-ende']", timeout=60000)
    pruefe(pg.locator("[data-sp='sv-ende']").count() == 1, "Spiel endet (%d eigene Schüsse)" % geschossen)
    pg.screenshot(path=BILD + "/schiffe-ende.png")
    print("     ", pg.locator("[data-sp='sv-ende'] .sp-ueber__titel").inner_text())

    # --- zu zweit ---
    pg.locator("[data-sp='sv-ende'] .sp-klein").click(); pg.wait_for_timeout(300)
    pg.click("[data-sp='sv-zwei']"); pg.wait_for_timeout(300)
    pg.click("[data-sp='sv-bereit']"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-sp='sv-schleier']").count() == 1, "Schleier vor Spieler 2")
    pg.click("[data-sp='sv-weiter']"); pg.wait_for_timeout(300)
    pruefe("Spieler 2" in pg.locator(".sv-titel").inner_text(), "Spieler 2 stellt auf")
    pg.click("[data-sp='sv-bereit']"); pg.wait_for_timeout(300)
    pg.click("[data-sp='sv-weiter']"); pg.wait_for_timeout(300)
    # bis Wasser schiessen, dann Schleier
    for i in range(100):
        pg.locator("[data-sv='ziel-%d']" % i).dispatch_event("pointerdown"); pg.wait_for_timeout(40)
        if "Wasser" in pg.locator("[data-sp='sv-meldung']").inner_text(): break
    pg.wait_for_timeout(1700)
    pruefe(pg.locator("[data-sp='sv-schleier']").count() == 1, "Nach Wasser Schleier zum Wechsel")
    pg.click("[data-sp='sv-weiter']"); pg.wait_for_timeout(300)
    pruefe("Spieler 2" in pg.locator("[data-sp='sv-kampf']").inner_text(), "Spieler 2 schiesst")
    pg.screenshot(path=BILD + "/schiffe-zweit.png")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()

print("Fehler:", "keine" if not fehler else fehler)
