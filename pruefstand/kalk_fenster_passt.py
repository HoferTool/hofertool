# Kalkulation, Reiter Preis und Ergebnis (1.1069.0, Wunsch Patrick 4. Dezember 2026):
# die Tabelle füllt das Fenster in Höhe und Breite, Schrift wächst mit, aber nichts rollt.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("KALK_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

MIT = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };\nTEST.daten.kalkulationen = []; TEST.daten.kalk_maschinen = [];\n"
MESSEN = """(id) => { const t = document.getElementById(id); const f = t.closest('.kalk-fenster') || document.scrollingElement;
  const h = t.parentElement; const td = t.querySelector('tbody td');
  return { rollH: f.scrollHeight - f.clientHeight, rollB: h.scrollWidth - h.clientWidth, seite: document.scrollingElement.scrollHeight - innerHeight,
           kz: t.style.getPropertyValue("--kz"), zh: [...t.querySelectorAll("tr")].map(r => Math.round(r.getBoundingClientRect().height)).join(","), schrift: parseFloat(getComputedStyle(td).fontSize), breite: t.getBoundingClientRect().width, fb: f.clientWidth }; }"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for name, vp in [("pc", (1440, 900)), ("pc-klein", (1100, 650)), ("ipad-quer", (1180, 820)), ("ipad-hoch", (820, 1180))]:
        ctx = br.new_context(viewport={"width": vp[0], "height": vp[1]})
        pg = ctx.new_page()
        pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=MIT))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-beispiel")
        pg.click("#kalk-beispiel"); pg.wait_for_selector("#kalk-band .kalk-band__staffel"); pg.wait_for_timeout(600)
        for reiter, tab in [("preis", "kalk-preistab"), ("ergebnis", "kalk-protokoll")]:
            pg.locator("[data-kalk-reiter='%s']" % reiter).click(); pg.wait_for_selector("#" + tab); pg.wait_for_timeout(500)
            m = pg.evaluate(MESSEN, tab)
            pg.screenshot(path="%s/kalk-%s-%s.png" % (BILD, reiter, name))
            pruefe(m["rollH"] <= 1 and m["rollB"] <= 1, "%s %s: nichts rollt %s" % (reiter, name, m))
            pruefe(m["schrift"] >= (12 if vp[1] >= 800 else 9), "%s %s: Schrift grösser als vorher (%s px)" % (reiter, name, m["schrift"]))
            pruefe(m["breite"] >= m["fb"] * 0.9, "%s %s: Tabelle nutzt die Breite" % (reiter, name))
        pruefe(not pf, "%s: keine Seitenfehler %s" % (name, pf))
        ctx.close()
    br.close()
print("Fehler: " + ("keine" if not fehler else str(len(fehler))))
