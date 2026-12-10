# Handy und iPad bleiben in allen Apps angemeldet (1.1177.0, Wunsch Patrick
# 10. Dezember 2026): keine Abmeldung nach 5 Minuten und nach 4 Stunden, das
# Gerät merkt sich die Anmeldung. Am PC bleibt alles wie vorher.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
K = """daten.login_kacheln = [
  { email: 'saheesan.hudson@hoferco.ch', full_name: 'Marco Steiner', role: 'langdreher', andere_nutzer: false }];
"""
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
SITZ = "window.OHNE_SITZUNG = false; window.SITZUNG_MAIL = 'saheesan.hudson@hoferco.ch';"

def seite(br, geraet, vorher=SITZ):
    if geraet == "pc": ctx = br.new_context(viewport={"width": 1440, "height": 900})
    elif geraet == "ipad": ctx = br.new_context(viewport={"width": 1024, "height": 1366}, has_touch=True, is_mobile=True)
    else: ctx = br.new_context(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    pg = ctx.new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.clock.install()
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script(vorher)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(2300)
    return pg, f

def angemeldet(pg):
    return pg.evaluate("!document.getElementById('lg-auswahl') && !document.getElementById('lp')")

fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FEHLT"), name)
    if not ok: fehler.append(name)

STD = 60 * 60 * 1000
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for geraet in ["ipad", "handy"]:
        pg, f = seite(br, geraet)
        pruefe(geraet + ": Finger erkannt", pg.evaluate("matchMedia('(pointer: coarse)').matches"))
        pruefe(geraet + ": angemeldet", angemeldet(pg))
        g = pg.evaluate("JSON.parse(localStorage.getItem('hofer.geraet.sitzungen') || '{}')")
        pruefe(geraet + ": Gerät merkt sich die Anmeldung", bool(g.get("saheesan.hudson@hoferco.ch")))
        pg.clock.fast_forward(10 * 60 * 1000); pg.wait_for_timeout(1500)
        pruefe(geraet + ": nach 10 Minuten noch angemeldet", angemeldet(pg))
        pg.clock.fast_forward(6 * STD); pg.wait_for_timeout(1500)
        pruefe(geraet + ": nach 6 Stunden noch angemeldet", angemeldet(pg))
        fehler += f; pg.close()
    # Öffnen nach 5 Stunden ohne Bedienung: am iPad weiter angemeldet
    vor5 = "if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', 1); localStorage.setItem('hofer.zuletztAktiv', JSON.stringify({ u1: Date.now() - 5 * 3600000 })); }"
    pg, f = seite(br, "ipad", SITZ + vor5)
    pruefe("ipad: nach 5 Stunden geöffnet noch angemeldet", angemeldet(pg))
    fehler += f; pg.close()
    # PC wie bisher: nach 5 Minuten abgemeldet
    pg, f = seite(br, "pc")
    pruefe("pc: angemeldet", angemeldet(pg))
    pg.clock.fast_forward(6 * 60 * 1000); pg.wait_for_timeout(1500)
    pruefe("pc: nach 6 Minuten abgemeldet", not angemeldet(pg))
    fehler += f; pg.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
