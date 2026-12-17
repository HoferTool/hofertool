# Patrick 17. Dezember 2026: Meldungen („Gespeichert“ usw.) lagen unten
# genau auf Speichern/Beenden. Sie stehen jetzt oben in der Mitte und
# lassen jeden Klick zum Knopf darunter durch. Geprüft an PC, iPad, Handy.
import time, sys
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(was, ok):
    print(("ok   " if ok else "FEHLT") + " " + was)
    if not ok: fehler.append(was)
BILD = sys.argv[1] if len(sys.argv) > 1 else None

# Meldung wie meldung() in app.js, dazu ein Knopf genau darunter
MELDEN = """() => {
  let box = document.querySelector('.toast-bereich');
  if (!box) { box = document.createElement('div'); box.className = 'toast-bereich'; document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast toast--ok'; t.textContent = 'Gespeichert'; box.appendChild(t);
  const r = t.getBoundingClientRect();
  const k = document.createElement('button'); k.id = 'probeknopf'; k.textContent = 'Speichern';
  k.style.cssText = 'position:fixed;z-index:1;left:' + (r.left + 10) + 'px;top:' + (r.top + 5) + 'px;width:80px;height:24px';
  k.onclick = () => { window.__geklickt = (window.__geklickt || 0) + 1; };
  document.body.appendChild(k);
  return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight };
}"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for name, vp in [("PC", (1440, 900)), ("iPad", (820, 1180)), ("Handy", (390, 844))]:
        ctx = br.new_context(viewport={"width": vp[0], "height": vp[1]}, has_touch=name != "PC")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
        r = pg.evaluate(MELDEN); pg.wait_for_timeout(400)
        mitte = (r["l"] + r["r"]) / 2
        pruefe(f"{name}: Meldung oben ({round(r['t'])} px)", r["t"] < 140)
        pruefe(f"{name}: Meldung in der Mitte", abs(mitte - r["w"] / 2) < 3)
        pruefe(f"{name}: nicht breiter als der Bildschirm", r["l"] >= 0 and r["r"] <= r["w"])
        pg.click("#probeknopf", force=True)
        pruefe(f"{name}: Klick geht durch die Meldung zum Knopf", pg.evaluate("window.__geklickt") == 1)
        if BILD: pg.screenshot(path=f"{BILD}-{name}.png")
        ctx.close()
    br.close()
print("Fehler: " + ("keine" if not fehler else "; ".join(fehler)))
