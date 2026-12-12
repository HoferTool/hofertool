# Suchlisten im Test ERP: Kopf, Kacheln, Suche und Spaltenkopf bleiben stehen,
# nur die Zeilen rollen (1.1205.0, Patrick 12. Dezember 2026). Erfundene Daten.
import time, re, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
for (let i = 0; i < 60; i++) {
  TEST.daten.erp_belege.push({ id: 'au' + i, typ: 'auftrag', nr: '2026AU9' + (100 + i), partner_id: 'k1', status: 'offen', datum: '2026-12-01', daten: {} });
  TEST.daten.erp_artikel.push({ id: 'ka' + i, art: 'hofer', nr: '10099-0' + (400 + i), bezeichnung: 'Probebolzen ' + i, aktiv: true, daten: {} });
}
"""
INFO = """() => { const h = document.querySelector('.liste-fixiert'); if (!h) return null;
  const th = h.querySelector('thead th'), k = [...document.querySelectorAll('.mat-kopf')].filter(x => x.querySelector('input[type=search]')).pop();
  return { h: h.clientHeight, sh: h.scrollHeight, st: h.scrollTop, th: Math.round(th.getBoundingClientRect().top),
    such: Math.round(k.getBoundingClientRect().top), unten: Math.round(h.getBoundingClientRect().bottom), win: scrollY,
    breit: document.documentElement.scrollWidth, vh: innerHeight, pos: getComputedStyle(th).position,
    th2: getComputedStyle(h.querySelector('thead th:nth-child(2)')).boxShadow }; }"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for name, w, hh in [("PC", 1440, 900), ("iPad quer", 1024, 768), ("iPad hoch", 768, 1024), ("Handy", 390, 844)]:
        pg = br.new_context(viewport={"width": w, "height": hh}).new_page()
        pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
        body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        for reiter in ("auftrag", "artikel"):
            pg.click(f"[data-erp-reiter='{reiter}']"); pg.wait_for_timeout(500)
            pg.evaluate("window.scrollTo(0, 0)")
            pg.locator(".mat-kopf input").first.fill("10" if reiter == "artikel" else "2026"); pg.wait_for_timeout(700)
            t = name + " " + reiter + ": "
            a = pg.evaluate(INFO)
            pruefe(a is not None, t + "Liste rollt in eigener Hülle")
            if not a: continue
            pruefe(a["pos"] == "sticky", t + "Spaltenkopf klebt")
            pruefe("inset" in a["th2"], t + "Spaltenkopf weiter abwechselnd hinterlegt")
            pruefe(a["sh"] > a["h"] and (a["unten"] <= a["vh"] + 1 or a["h"] >= 240), t + "Liste endet am Bildrand (" + str(a["unten"]) + "/" + str(a["vh"]) + ")")
            pruefe(a["breit"] <= w, t + "kein seitliches Rollen")
            pruefe(a["h"] >= min(240, hh * 0.3), t + "genug Platz für die Liste (" + str(a["h"]) + " px)")
            if w < 700: pg.evaluate("window.scrollTo(0, 99999)"); pg.wait_for_timeout(200)
            v = pg.evaluate(INFO)
            pg.eval_on_selector(".liste-fixiert", "h => h.scrollTop = 1500"); pg.wait_for_timeout(200)
            n = pg.evaluate(INFO)
            pruefe(n["st"] > 0, t + "Zeilen rollen")
            pruefe(n["th"] == v["th"] and n["such"] == v["such"] and n["win"] == v["win"], t + "Suche und Spaltenkopf bleiben stehen")
            if w < 700: pruefe(-5 <= n["such"] <= 5 and n["unten"] <= hh and n["h"] >= hh * 0.45, t + "Handy: Liste nimmt den Bildschirm, Suche gleich darüber")
            if os.environ.get("BILD"): pg.screenshot(path="/tmp/liste-" + reiter + "-" + str(w) + ".png")
        # Dunkel: Spaltenkopf deckend, Zeilen scheinen nicht durch
        pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(150)
        bg = pg.eval_on_selector(".liste-fixiert thead th", "e => getComputedStyle(e).backgroundColor")
        pruefe(bg.startswith("rgb(") , name + " dunkel: Spaltenkopf deckend (" + bg + ")")
        pg.evaluate("document.body.classList.remove('dunkel')")
        # In Fenstern rollt das Fenster selbst, die Liste bleibt wie bisher
        if w == 1440:
            pg.locator("[data-erp-zeile]").first.dblclick(); pg.wait_for_timeout(800)
            n = pg.evaluate("() => document.querySelectorAll('.dialog .liste-fixiert, [role=dialog] .liste-fixiert').length")
            pruefe(n == 0, "PC: Listen in Fenstern unverändert")
        pg.close()
    pruefe(not PFL, "keine Seitenfehler " + str(PFL[:2]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
