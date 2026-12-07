# 1.1117.0: Hintergrund hinter offenen Fenstern abgedunkelt und unscharf
# (Wunsch Patrick 7. Dezember 2026). Prüfmittel-Fenster (frei, gross) hell,
# dunkel und am iPad; bei zwei Fenstern nur hinter dem vordersten.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("SCHLEIER_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def starten(br, w, h, touch=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, timezone_id="Europe/Zurich", has_touch=touch)
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return pg, pf

STIL = """() => { const h = document.querySelector('#pm-fenster').closest('.dialog-huelle'); const s = getComputedStyle(h);
  return { frei: h.classList.contains('dialog-huelle--frei'), schleier: h.classList.contains('dialog-huelle--schleier'),
           blur: s.backdropFilter, bg: s.backgroundColor, pe: s.pointerEvents }; }"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for name, w, h, touch in [("pc", 1440, 900, False), ("ipad", 1180, 820, True)]:
        pg, pf = starten(br, w, h, touch)
        pg.evaluate("""() => { const j = new Date().toISOString(); (TEST.daten.pruefmittel = TEST.daten.pruefmittel || []).push(
          { id: 'pm-s1', nr: '02.853', bezeichnung: 'Bügelmessschraube', art: 'messschraube', intervall_monate: 12, status: 'aktiv', ort_art: 'schrank', erstellt_am: j }); }""")
        pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-tabelle"); pg.wait_for_timeout(600)
        pg.click('[data-pm="pm-s1"]'); pg.wait_for_selector("#pm-fenster"); pg.wait_for_timeout(600)
        s = pg.evaluate(STIL); print(name, s)
        pruefe(s["schleier"] and "blur" in s["blur"], f"{name}: Hintergrund unscharf")
        pruefe(s["bg"] not in ("rgba(0, 0, 0, 0)", "transparent"), f"{name}: Hintergrund abgedunkelt")
        if s["frei"]: pruefe(s["pe"] == "none", f"{name}: freie Hülle lässt Klicks durch")
        pg.screenshot(path=f"{BILD}/schleier-{name}-hell.png")
        pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(300)
        s = pg.evaluate(STIL)
        pruefe("blur" in s["blur"] and s["bg"] != "rgba(0, 0, 0, 0)", f"{name}: dunkel unscharf ({s['bg']})")
        pg.screenshot(path=f"{BILD}/schleier-{name}-dunkel.png")
        pruefe(not pf, f"{name}: keine Seitenfehler {pf}")
        if name == "pc":
            # Zweites Fenster darüber: Schleier wandert, kein doppeltes Grau
            pg.evaluate("""() => { const h = document.createElement('div'); h.className = 'dialog-huelle'; h.id = 'test-f2';
              h.innerHTML = '<div class="dialog" style="width:620px;height:200px"><h2>Zweites</h2></div>';
              h.__hoferZu = () => h.remove(); document.body.appendChild(h); }""")
            pg.wait_for_timeout(1300)
            v = pg.evaluate("() => [...document.querySelectorAll('body > .dialog-huelle')].map(h => h.classList.contains('dialog-huelle--schleier'))")
            print("zwei", v)
            pruefe(v.count(True) == 1 and v[-1], "nur vorderstes Fenster mit Schleier")
            pg.evaluate("document.getElementById('test-f2').remove()"); pg.wait_for_timeout(1300)
            pruefe(pg.evaluate(STIL)["schleier"], "Schleier zurück beim Prüfmittel-Fenster")
        pg.context.close()
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
