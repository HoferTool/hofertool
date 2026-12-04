# Knopf „ERP“ links neben der Suche (1.1011.0, Wunsch Patrick 2. Dezember 2026):
# Admin sieht ihn links neben „Suchen“, Klick öffnet die ERP-App-Adresse im Tab
# (ohne Vermerk der installierten App), Mitarbeiter ohne erpSehen und Externe
# sehen ihn nicht; bis 1240 Punkte nur das Symbol, bis 1100 ausgeblendet
# (kein Platz neben dem mittigen Pad Mode), kein Überlappen.
# Seit 1.1017.0 nur Text „ERP“, ohne Symbol, daneben gleich gestaltet „TIME“ (HOFERTIME).
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
f = []
def seite(br, rolle=None, w=1440, h=900, handy=False):
    body = FAKE
    if rolle:
        body = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
            "daten.profiles[0].role = '" + rolle + "';\nif (typeof window !== \"undefined\") window.TEST = TEST;")
    pg = br.new_context(viewport={"width": w, "height": h}, has_touch=handy, is_mobile=handy).new_page()
    pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(2000)
    return pg
def pruef(ok, text):
    print("ok   " if ok else "FEHLT", text)
    if not ok: f.append(text)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = seite(br)
    lage = pg.evaluate("""() => { const e = document.querySelector('#kopf-erp'), t = document.querySelector('#kopf-time'), s = document.querySelector('#kopf-suche');
      if (!e || !t) return null; const a = e.getBoundingClientRect(), c = t.getBoundingClientRect(), b = s.getBoundingClientRect();
      const ge = getComputedStyle(e), gt = getComputedStyle(t);
      return { reihe: a.right <= c.left + 1 && c.right <= b.left + 1, gleich: Math.abs(a.top - b.top) < 3 && Math.abs(c.top - b.top) < 3,
               text: e.textContent.trim() + "|" + t.textContent.trim(), bilder: e.querySelectorAll('img,svg').length + t.querySelectorAll('img,svg').length,
               stil: ge.height === gt.height && ge.borderRadius === gt.borderRadius && ge.fontSize === gt.fontSize && ge.backgroundColor === gt.backgroundColor }; }""")
    pruef(lage and lage["reihe"] and lage["gleich"] and lage["text"] == "ERP|TIME" and lage["bilder"] == 0 and lage["stil"],
          "Admin: ERP und TIME nur Text, gleich gestaltet, links neben Suchen " + str(lage))
    pg.screenshot(path=os.path.join(os.environ.get("SCHUSS", "."), "erp-knopf-pc.png"), clip={"x": 0, "y": 0, "width": 1440, "height": 70})
    with pg.context.expect_page() as neu:
        pg.click("#kopf-erp")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef("/erp/" in t.url and "#/erp" in t.url, "Klick öffnet die ERP-App im Tab: " + t.url)
    t.close()
    with pg.context.expect_page() as neu:
        pg.click("#kopf-time")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef("/hofertime/" in t.url and "#/zeit" in t.url, "TIME öffnet HOFERTIME im Tab: " + t.url)
    t.close()
    # Mit Vermerk „App installiert“ versucht der Knopf die App; geht sie nicht auf,
    # kommt nach 2,5 s doch der Tab; der Vermerk fällt erst nach drei Fehlstarts in Folge weg (seit 1.1081.1)
    pg.evaluate("localStorage.setItem('hofer_erp_app', '1'); localStorage.setItem('hofer_erp_app_fehl', '2')")
    with pg.context.expect_page(timeout=5000) as neu:
        pg.click("#kopf-erp")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef("/erp/" in t.url and pg.evaluate("localStorage.getItem('hofer_erp_app')") is None,
          "App geht nicht auf: doch im Tab, Vermerk weg: " + t.url)
    pg.context.close()
    pg = seite(br)
    pg.evaluate("localStorage.setItem('hofer_zeit_app', '1')")
    with pg.context.expect_page(timeout=5000) as neu:
        pg.click("#kopf-time")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef(pg.evaluate("localStorage.getItem('hofer_zeit_app')") == "1" and pg.evaluate("localStorage.getItem('hofer_zeit_app_fehl')") == "1",
          "Ein Fehlstart: Tab, Vermerk bleibt")
    pg.context.close()
    pg = seite(br)
    pg.evaluate("localStorage.setItem('hofer_zeit_app', '1'); localStorage.setItem('hofer_zeit_app_fehl', '2')")
    with pg.context.expect_page(timeout=5000) as neu:
        pg.click("#kopf-time")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef("/hofertime/" in t.url and pg.evaluate("localStorage.getItem('hofer_zeit_app')") is None,
          "HOFERTIME-App geht nicht auf: doch im Tab, Vermerk weg: " + t.url)
    pg.context.close()
    for rolle in ["mitarbeiter", "extern"]:
        pg = seite(br, rolle)
        pruef(pg.locator("#kopf-erp").count() == 0, rolle + ": kein ERP-Knopf")
        pruef(pg.locator("#kopf-time").count() == (1 if rolle == "mitarbeiter" else 0), rolle + ": TIME-Knopf " + ("da" if rolle == "mitarbeiter" else "weg"))
        pg.context.close()
    for w in [390, 820, 1024, 1101, 1140, 1180, 1240, 1280, 1320, 1366, 1440]:
        pg = seite(br, None, w, 900, True)
        r = pg.evaluate("""() => { const e = document.querySelector('#kopf-erp'), t = document.querySelector('#kopf-time'), p = document.querySelector('#pad-knopf');
          const a = e.getBoundingClientRect(), c = t.getBoundingClientRect(), b = p ? p.getBoundingClientRect() : { right: 0 };
          const s = document.querySelector('#kopf-suche').getBoundingClientRect();
          return { w: Math.round(a.width + c.width), frei: a.width === 0 || a.left >= b.right + 4, quer: document.documentElement.scrollWidth <= innerWidth,
          suche: Math.round(s.width), padR: Math.round(b.right), erpL: Math.round(a.left) }; }""")
        gut = r["quer"] and r["frei"] and (r["w"] == 0 if w <= 1100 else r["w"] > 60)
        pruef(gut, f"Breite {w}: passt, überdeckt Pad Mode nicht " + str(r))
        pg.screenshot(path=os.path.join(os.environ.get("SCHUSS", "."), f"erp-knopf-{w}.png"), clip={"x": 0, "y": 0, "width": w, "height": 70})
        pg.context.close()
    br.close()
print("Fehler:", f if f else "keine")
