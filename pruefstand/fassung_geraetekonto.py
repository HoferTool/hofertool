# Neue Fassung auch auf Gerätekonten wie QS (1.1275.0, Patrick 16. Dezember
# 2026: „wenn eine neue Fassung kommt, muss auch QS aktualisieren“).
# Ein Gerätekonto meldet sich nie ab. Seit 1.1275.0 schaut es alle fünf
# Minuten nach und lädt jede neue Fassung, nicht nur einmal am Tag; ein
# Tab im Hintergrund lädt gleich, ohne die halbe Minute Ruhe.
import time
from pruefstand import server_starten, FAKE, CH, PORT, tagsueber
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
K = """daten.login_kacheln = [
  { email: 'qs@hoferco.ch', full_name: 'QS', role: 'mitarbeiter', andere_nutzer: true, ohne_passwort: true }];
daten.profiles[0].andere_nutzer = true; daten.profiles[0].email = 'qs@hoferco.ch';
"""
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
HTML = open("../dist/index.html", encoding="utf-8").read()
stand = {"fassung": ""}  # "" = dieselbe wie im Tab
def fassung(r):
    if stand["fassung"] and r.request.method == "GET":
        r.fulfill(status=200, content_type="text/html", body=HTML.replace("assets/index-", "assets/index-" + stand["fassung"]))
    else: r.continue_()

fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FEHLT"), name)
    if not ok: fehler.append(name)

def seite(br):
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    tagsueber(pg)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.route("**/index.html?stand=*", fassung)
    pg.add_init_script("window.OHNE_SITZUNG = false; window.SITZUNG_MAIL = 'qs@hoferco.ch';")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/planwand", wait_until="domcontentloaded"); pg.wait_for_timeout(2300)
    return pg, f

def marke(pg): pg.evaluate("window.__marke = 1")
def neu_geladen(pg): return pg.evaluate("window.__marke === undefined")
def fuenf(pg):
    pg.clock.fast_forward(5 * 60 * 1000 + 2000); pg.wait_for_timeout(1500)
    pg.clock.fast_forward(61 * 1000); pg.wait_for_timeout(2500)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])

    # 1. Zwei Fassungen am selben Tag: beide kommen an
    stand["fassung"] = ""
    pg, f = seite(br)
    marke(pg); stand["fassung"] = "NEU1"
    fuenf(pg)
    pruefe("erste neue Fassung: neu geladen", neu_geladen(pg))
    pruefe("danach angemeldet", pg.evaluate("!document.getElementById('lg-auswahl')"))
    # Der Tab läuft im Test weiter mit der echten Programmdatei; die zweite
    # Fassung muss trotzdem wieder ankommen, ohne Tagesgrenze
    marke(pg); stand["fassung"] = "NEU2"
    fuenf(pg)
    pruefe("zweite Fassung am selben Tag: wieder neu geladen", neu_geladen(pg))
    fehler += f; pg.close()

    # 2. Tab im Hintergrund: gleich beim Wechsel, ohne halbe Minute Ruhe
    stand["fassung"] = ""
    pg, f = seite(br)
    marke(pg)
    pg.clock.fast_forward(2 * 60 * 1000); pg.wait_for_timeout(500)
    stand["fassung"] = "NEU4"
    pg.evaluate("document.body.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}))")
    pg.evaluate("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });"
                "Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });"
                "document.dispatchEvent(new Event('visibilitychange'))")
    pg.wait_for_timeout(3000)
    pruefe("Hintergrund: sofort neu geladen", neu_geladen(pg))
    fehler += f; pg.close()
    br.close()

print("Fehler:", ", ".join(fehler) if fehler else "keine")
