# HOFERTIME-Anmeldung: am PC (Maus) höchstens 160 px grosse Kacheln, auf dem
# iPad (Touch) wie bisher grösser (Wunsch Patrick 2. Dezember 2026).
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
leute = [{"id": "p%d" % i, "email": "p%d@hoferco.ch" % i, "full_name": "Person %02d" % i, "role": "mitarbeiter"} for i in range(23)]
K = "daten.login_kacheln = %s;\n" % json.dumps(leute)
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def breite(br, **ctx):
    pg = br.new_context(**ctx).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script("window.OHNE_SITZUNG = true;")
    pg.goto(f"http://127.0.0.1:{PORT}/hofertime/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(2500)
    w = pg.evaluate("Math.round(document.querySelector('.login__kachel').getBoundingClientRect().width)")
    passt = pg.evaluate("document.documentElement.scrollHeight <= innerHeight + 2")
    pg.screenshot(path="/tmp/kacheln_%d.png" % ctx["viewport"]["width"])
    pg.context.close()
    return w, passt, f
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    w, passt, f = breite(br, viewport={"width": 1920, "height": 1000})
    pruefe("PC: Kachel %d px (≤ 160)" % w, 100 <= w <= 160)
    pruefe("PC: alles ohne Rollen", passt)
    pruefe("PC: keine Seitenfehler " + str(f), not f)
    w2, passt2, f2 = breite(br, viewport={"width": 1366, "height": 1024}, has_touch=True, is_mobile=True)
    pruefe("iPad: Kachel %d px (Touch ohne PC-Grenze, füllt die Höhe)" % w2, w2 > 140)
    pruefe("iPad: keine Seitenfehler " + str(f2), not f2)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
