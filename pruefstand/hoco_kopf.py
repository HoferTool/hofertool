# Ordner der HOCO Nummern in der Kopfzeile (1.1008.0): nur das Ordnerzeichen,
# von jeder Seite aus erreichbar, nicht mehr auf der Planwand, nicht für Externe.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
EXTERN = "(() => { daten.profiles[0].role = 'extern'; })();\n"
def seite(br, breite, hoehe, extern=False):
    pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    body = FAKE if not extern else FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
        EXTERN + "if (typeof window !== \"undefined\") window.TEST = TEST;")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    return pg, f
sichtbar = "(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }"
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe, name in [(1440, 900, "PC"), (1024, 768, "iPad"), (390, 844, "Handy")]:
        pg, f = seite(br, breite, hoehe)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
        pg.wait_for_selector(".pw-tafel"); pg.wait_for_timeout(1500)
        pruefe(name + ": Knopf in der Kopfzeile", pg.locator("header.kopf #pw-hoco").count() == 1 and pg.evaluate(sichtbar, "#pw-hoco"))
        pruefe(name + ": kein Text im Knopf", pg.inner_text("#pw-hoco").strip() == "")
        pruefe(name + ": Planwand ohne eigenen HOCO-Knopf", pg.locator(".pw-eck#pw-hoco, .pw-tafel ~ * #pw-hoco").count() == 0)
        pg.screenshot(path=f"/tmp/hoco_kopf_{name}.png")
        pg.evaluate("location.hash='#/bestellungen'"); pg.wait_for_timeout(1500)
        pg.locator("#pw-hoco").click(); pg.wait_for_timeout(1200)
        pruefe(name + ": öffnet auf Bestellungen", pg.locator("#hoco-fensterinhalt").count() == 1)
        pruefe(name + ": bleibt auf Bestellungen", "bestellungen" in pg.evaluate("location.hash"))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        pruefe(name + ": Escape schliesst", pg.locator("#hoco-fensterinhalt").count() == 0)
        pruefe(name + ": Seitenfehler " + str(f), not f)
        pg.context.close()
    pg, f = seite(br, 1440, 900, extern=True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(2500)
    pruefe("Extern: kein Ordner-Knopf", not pg.evaluate(sichtbar, "#pw-hoco"))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
