# Knopf „ERP“ links neben der Suche (1.1011.0, Wunsch Patrick 2. Dezember 2026):
# Admin sieht ihn links neben „Suchen“, Klick öffnet die ERP-App-Adresse im Tab
# (ohne Vermerk der installierten App), Mitarbeiter ohne erpSehen und Externe
# sehen ihn nicht; bis 1240 Punkte nur das Symbol, bis 1100 ausgeblendet
# (kein Platz neben dem mittigen Pad Mode), kein Überlappen.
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
    lage = pg.evaluate("""() => { const e = document.querySelector('#kopf-erp'), s = document.querySelector('#kopf-suche');
      if (!e) return null; const a = e.getBoundingClientRect(), b = s.getBoundingClientRect();
      return { links: a.right <= b.left + 1, gleich: Math.abs(a.top - b.top) < 3, text: e.textContent.trim(),
               bild: e.querySelector('img').naturalWidth }; }""")
    pruef(lage and lage["links"] and lage["gleich"] and lage["text"] == "ERP" and lage["bild"] > 0, "Admin: ERP-Knopf links neben Suchen " + str(lage))
    pg.screenshot(path=os.path.join(os.environ.get("SCHUSS", "."), "erp-knopf-pc.png"), clip={"x": 0, "y": 0, "width": 1440, "height": 70})
    with pg.context.expect_page() as neu:
        pg.click("#kopf-erp")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef("/erp/" in t.url and "#/erp" in t.url, "Klick öffnet die ERP-App im Tab: " + t.url)
    t.close()
    # Mit Vermerk „App installiert“ versucht der Knopf die App; geht sie nicht auf,
    # kommt nach 1,5 s doch der Tab und der Vermerk fällt weg
    pg.evaluate("localStorage.setItem('hofer_erp_app', '1')")
    with pg.context.expect_page(timeout=5000) as neu:
        pg.click("#kopf-erp")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    pruef("/erp/" in t.url and pg.evaluate("localStorage.getItem('hofer_erp_app')") is None,
          "App geht nicht auf: doch im Tab, Vermerk weg: " + t.url)
    pg.context.close()
    for rolle in ["mitarbeiter", "extern"]:
        pg = seite(br, rolle)
        pruef(pg.locator("#kopf-erp").count() == 0, rolle + ": kein ERP-Knopf")
        pg.context.close()
    for w in [390, 820, 1024, 1180, 1280]:
        pg = seite(br, None, w, 900, True)
        r = pg.evaluate("""() => { const e = document.querySelector('#kopf-erp'), p = document.querySelector('#pad-knopf');
          const a = e.getBoundingClientRect(), b = p ? p.getBoundingClientRect() : { right: 0 };
          return { w: Math.round(a.width), frei: a.width === 0 || a.left >= b.right - 0.5, quer: document.documentElement.scrollWidth <= innerWidth,
          text: getComputedStyle(e.querySelector('span')).display }; }""")
        gut = r["quer"] and r["frei"] and (r["w"] == 0 if w <= 1100 else (r["w"] <= 50 and r["text"] == "none" if w <= 1240 else r["w"] > 50))
        pruef(gut, f"Breite {w}: passt, überdeckt Pad Mode nicht " + str(r))
        pg.screenshot(path=os.path.join(os.environ.get("SCHUSS", "."), f"erp-knopf-{w}.png"), clip={"x": 0, "y": 0, "width": w, "height": 70})
        pg.context.close()
    br.close()
print("Fehler:", f if f else "keine")
