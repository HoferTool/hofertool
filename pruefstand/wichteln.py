# Wichteln im Pausenraum (1.1229.0, Wunsch Patrick 14. Dezember 2026):
# im Dezember Knopf in der Mitte der Pausenraum-Anzeige, PIN, Drehrad mit
# den Vornamen aus wichtel_namen, Wolke vor dem Halt, Animation, Name mit
# Geschenknummer; Gezogenes bleibt nach dem Neuladen.
import time, os
from datetime import datetime
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("IB_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

NAMEN = ["Anna", "Beat", "Carla", "Dario", "Eva", "Fritz"]
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1920, "height": 1080})
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    MIT = FAKE + ";\nTEST.rpc.wichtel_namen = () => %s;\nTEST.rpc.wichtel_geschenk = () => 17;\n" % str(NAMEN).replace("'", '"')
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=MIT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.clock.set_system_time(datetime(2026, 12, 16, 10, 0))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    pg.evaluate("location.hash='#/pausenraum'"); pg.wait_for_selector(".ib-gestalten--pausenraum"); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-wi='knopf']").count() == 0, "kein Knopf beim Gestalten")
    pg.click("[data-ib='anzeige']"); pg.wait_for_selector(".ib-voll--pausenraum"); pg.wait_for_timeout(1000)
    k = pg.locator("[data-wi='knopf']")
    pruefe(k.count() == 1, "Knopf in der Anzeige")
    b = k.bounding_box()
    # Seit 1.1233.0 in der Mitte der Spiele (Tafel 960/774), grösser
    tb = pg.locator(".ib-voll .ib-blatt").bounding_box(); f = tb["width"] / 1920
    pruefe(abs(b["x"] + b["width"] / 2 - (tb["x"] + 960 * f)) < 3 and abs(b["y"] + b["height"] / 2 - (tb["y"] + 774 * f)) < 3
           and abs(b["width"] - 196 * f) < 2, "Knopf unten mittig: %s" % b)
    pruefe(pg.locator("[data-ib='winter']").count() == 1 and pg.locator(".ib-voll.ib-winter").count() == 1, "Schnee im Dezember")
    pg.screenshot(path=BILD + "/wichteln-knopf.png")
    k.click(); pg.wait_for_selector("[data-wi='pin']")
    for z in "1234": pg.click("[data-wi-taste='%s']" % z)
    pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-wi='rad']").count() == 0, "falsche PIN öffnet nicht")
    pg.wait_for_timeout(900)
    for z in "2027": pg.click("[data-wi-taste='%s']" % z)
    pg.wait_for_selector("[data-wi='rad']", timeout=5000)
    pg.wait_for_timeout(500)
    txt = pg.locator("[data-wi='rad']").text_content()
    pruefe(all(n in txt for n in NAMEN), "alle Namen im Rad")
    pg.screenshot(path=BILD + "/wichteln-rad.png")
    pg.click("[data-wi='drehen']")
    pg.wait_for_selector("[data-wi='wolke']", timeout=12000)
    pruefe(pg.locator("[data-wi='name']").count() == 0, "Wolke kommt vor dem Namen")
    pg.screenshot(path=BILD + "/wichteln-wolke.png")
    pg.wait_for_selector("[data-wi='trommel']", timeout=8000); pg.screenshot(path=BILD + "/wichteln-trommel.png"); pg.wait_for_selector("[data-wi-animation]", timeout=6000)
    pg.wait_for_timeout(2500)
    art = pg.locator("[data-wi-animation]").get_attribute("data-wi-animation")
    pg.screenshot(path=BILD + "/wichteln-animation-%s.png" % art)
    pg.wait_for_selector("[data-wi='name']", timeout=14000); pg.wait_for_timeout(800)
    name = pg.locator(".wi-name__name").inner_text()
    nr = pg.locator("[data-wi='nr']").inner_text()
    pruefe(name in NAMEN and nr.startswith("Nr. ") and int(nr[4:]) == 17, "Name und Nummer aus der Datenbank: %s %s" % (name, nr))
    pg.screenshot(path=BILD + "/wichteln-name.png")
    pg.click("[data-wi='weiter']"); pg.wait_for_timeout(500)
    txt = pg.locator("[data-wi='rad']").text_content()
    pruefe(name not in txt and len([n for n in NAMEN if n in txt]) == 5, "Gezogener nicht mehr im Rad")
    pruefe(name in pg.locator("[data-wi='gezogen']").inner_text(), "Gezogener in der Liste")
    st = pg.evaluate("JSON.parse(localStorage.getItem('hofer.wichteln'))")
    pruefe(len(st["gezogen"]) == 1 and st["gezogen"][0]["name"] == name, "am Gerät gemerkt")
    # Enter dreht, Leertaste bestätigt (1.1233.0)
    pg.keyboard.press("Enter")
    pg.wait_for_selector("[data-wi='wolke']", timeout=10000)
    pg.wait_for_selector("[data-wi='name']", timeout=16000); pg.wait_for_timeout(500)
    pg.keyboard.press(" "); pg.wait_for_timeout(500)
    st = pg.evaluate("JSON.parse(localStorage.getItem('hofer.wichteln'))")
    pruefe(len(st["gezogen"]) == 2 and pg.locator("[data-wi='name']").count() == 0, "Enter dreht, Leertaste weiter: %d" % len(st["gezogen"]))
    name = st["gezogen"][1]["name"] if len(st["gezogen"]) > 1 else name
    # Einstellungen: jemand nicht dabei
    pg.click("[data-wi='einstellen']"); pg.wait_for_selector("[data-wi='einstellungen']")
    anders = [n for n in NAMEN if n not in [x["name"] for x in st["gezogen"]]][0]
    pg.click("[data-wi-name='%s']" % anders); pg.click(".wi-haupt"); pg.wait_for_timeout(300)
    pruefe(anders not in pg.locator("[data-wi='rad']").text_content(), "abwesend nicht im Rad")
    # Escape schliesst nur das Wichteln, nicht die Anzeige
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pruefe(pg.locator(".wi-huelle").count() == 0 and pg.locator(".ib-voll--pausenraum").count() == 1, "Escape schliesst nur das Wichteln")
    pruefe(not pf, "keine Seitenfehler: %s" % pf[:3])
    # Ab Freitag, 18. Dezember 2026, 22:00 ist der Knopf weg, der Schnee bleibt
    pg = br.new_context(viewport={"width": 1920, "height": 1080}).new_page()
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=MIT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.clock.set_system_time(datetime(2026, 12, 18, 22, 1))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    pg.evaluate("location.hash='#/pausenraum'"); pg.wait_for_selector(".ib-gestalten--pausenraum"); pg.wait_for_timeout(500)
    pg.click("[data-ib='anzeige']"); pg.wait_for_selector(".ib-voll--pausenraum"); pg.wait_for_timeout(1000)
    pruefe(pg.locator("[data-wi='knopf']").count() == 0 and pg.locator("[data-ib='winter']").count() == 1, "nach 18.12. 22:00 kein Knopf, Schnee bleibt")
    br.close()

print("Fehler:", "keine" if not fehler else len(fehler))
