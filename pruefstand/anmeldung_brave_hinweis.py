# Anmeldung: Hinweis, wenn Brave die Anmeldung vergisst (1.1084.0). Nur in
# Brave ohne gemerkte Konten, nie in anderen Browsern oder wenn das Gerät
# schon Konten kennt; nichts darf seitlich rollen.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
leute = [{"id": "p%d" % i, "email": "p%d@hoferco.ch" % i, "full_name": "Person %02d" % i, "role": "mitarbeiter"} for i in range(8)]
K = "daten.login_kacheln = %s;\n" % json.dumps(leute)
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def lauf(br, brave, konten, bild=None, **ctx):
    pg = br.new_context(**ctx).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "**://api.hofertool.ch/**"]:
        pg.route(u, lambda r: r.abort())
    s = "window.OHNE_SITZUNG = true;"
    if brave: s += "navigator.brave = { isBrave: () => Promise.resolve(true) };"
    if konten: s += "localStorage.setItem('hofer.geraet.konten', JSON.stringify(['p1@hoferco.ch']));"
    pg.add_init_script(s)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(2500)
    da = pg.evaluate("!!document.getElementById('lg-speicher')")
    text = pg.evaluate("(document.getElementById('lg-speicher')||{}).textContent || ''")
    breit = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    if bild: pg.screenshot(path=bild)
    pg.context.close()
    return da, text, breit, f
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    da, text, breit, f = lauf(br, True, False, "/tmp/brave_pc.png", viewport={"width": 1920, "height": 1000})
    pruefe("Brave ohne Konten: Hinweis da", da and "Vergiss mich" in text)
    pruefe("PC: kein seitliches Rollen", breit)
    pruefe("keine Seitenfehler " + str(f), not f)
    da, text, breit, f = lauf(br, True, False, "/tmp/brave_handy.png", viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True)
    pruefe("Handy: Hinweis da, kein seitliches Rollen", da and breit)
    da, *_ = lauf(br, True, True, viewport={"width": 1920, "height": 1000})
    pruefe("Brave mit gemerktem Konto: kein Hinweis", not da)
    da, *_ = lauf(br, False, False, viewport={"width": 1920, "height": 1000})
    pruefe("Chrome: kein Hinweis", not da)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
