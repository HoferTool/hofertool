# Warndreieck auf dem Balken (1.1085.x, Patrick 4. Dezember 2026: „die
# position ist komisch, nicht mittig, und die andern sachen dan auch so
# komisch“): Das Dreieck steht senkrecht mittig im Balken, und Nummer,
# PDF/WBG und zweite Zeile stehen genau gleich wie bei Balken ohne Problem.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(was, ok):
    print(("ok   " if ok else "FEHLT") + " " + was)
    if not ok: fehler.append(was)

MESSEN = """() => { const b = [...document.querySelectorAll('.pw-balken__warnung')].map(e => e.closest('.pw-balken')).sort((a, c) => c.offsetWidth - a.offsetWidth)[0]; document.querySelectorAll('#warn-balken').forEach(e => e.removeAttribute('id')); b.id = 'warn-balken';
  const r = b.getBoundingClientRect(), d = b.querySelector('.pw-warnsymbol').getBoundingClientRect();
  const nr = b.querySelector('.pw-balken__nr').getBoundingClientRect(), z2 = b.querySelector('.pw-zeile2').getBoundingClientRect();
  const andere = [...document.querySelectorAll('.pw-balken[data-auftrag]')].filter(x => !x.querySelector('.pw-balken__warnung') && x.getBoundingClientRect().width > 120 && x.querySelector('.pw-zeile2').textContent.trim())[0];
  const ar = andere.getBoundingClientRect(), anr = andere.querySelector('.pw-balken__nr').getBoundingClientRect();
  const z = [...b.querySelectorAll('.pw-balken__zeichen')].filter(e => e.offsetWidth).map(e => { const q = e.getBoundingClientRect(); return (q.top + q.bottom) / 2 - (nr.top + nr.bottom) / 2; });
  return { mitte: (d.top + d.bottom) / 2 - (r.top + r.bottom) / 2, oben: d.top - r.top, unten: r.bottom - d.bottom,
    nrOben: nr.top - r.top, andereNrOben: anr.top - ar.top, z2unten: r.bottom - z2.bottom, ueberlapptNr: d.left < nr.right - 1,
    zeichenVersatz: z, h: r.height }; }"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-balken__warnung"); pg.wait_for_timeout(900)
    # Wie bei Patrick: Auftrag mit Stückzahl (zwei Zeilen), PDF und WBG
    pg.evaluate("() => { for (const t of ['jobs', 'planwand']) for (const j of TEST.daten[t]) { j.problem = null; if (j.target_quantity === 1200) { j.problem = 'Test'; j.drawing_url = j.drawing_url || 'x.pdf'; } } }")
    pg.evaluate("location.hash='#start'"); pg.wait_for_timeout(600)
    pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken__warnung"); pg.wait_for_timeout(900)
    for hoehe in (100, 60, 160):
        pg.evaluate("(w) => { const r = document.getElementById('pw-hoehe'); r.value = w; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); }", hoehe)
        pg.wait_for_timeout(500)
        m = pg.evaluate(MESSEN)
        print(f"     {hoehe}%:", m)
        pruefe(f"{hoehe}%: Dreieck senkrecht mittig (±2 px)", abs(m["mitte"]) <= 2)
        pruefe(f"{hoehe}%: Dreieck ragt nicht aus dem Balken", m["oben"] >= 0 and m["unten"] >= 0)
        pruefe(f"{hoehe}%: Nummer steht gleich hoch wie ohne Problem", abs(m["nrOben"] - m["andereNrOben"]) <= 1.5)
        pruefe(f"{hoehe}%: PDF/WBG auf der Höhe der Nummer", all(abs(v) <= 2.5 for v in m["zeichenVersatz"]))
        pruefe(f"{hoehe}%: Dreieck überdeckt die Nummer nicht", not m["ueberlapptNr"])
        # Nur ein Bild zum Ansehen: die Tafel zeichnet den Balken nach der
        # Höhenänderung manchmal neu, dann ist er kurz weg (auf GitHub beim
        # ersten Versuch fast immer). Darum warten und nicht daran scheitern.
        try: pg.locator("#warn-balken").screenshot(path=f"/tmp/warn_{hoehe}.png", timeout=10000)
        except Exception as e: print("Hinweis: kein Bild", str(e).splitlines()[0][:80])
    br.close()
print("Fehler:", "keine" if not fehler else fehler[:12])
