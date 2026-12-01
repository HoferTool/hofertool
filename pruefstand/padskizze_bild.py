# Pad Mode Skizze (1.991.0): Bilder einfügen mit Knopf, hineinziehen und
# Strg + V; verschieben, Grösse ändern, mit dem Radierer weg
# (Wunsch Patrick 1. Dezember 2026).
import time, sys
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
                 "daten.pad_skizzen = [];\nif (typeof window !== \"undefined\") window.TEST = TEST;")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def bilder(pg):
    pg.wait_for_timeout(1200)
    return [s for s in pg.evaluate("() => (TEST.daten.pad_skizzen[0] || {}).striche || []") if s.get("i")]

# Kleines Bild als Datei im Browser bauen und auf ein Ereignis legen
BAU = """async ([art, x, y]) => {
  const c = document.createElement('canvas'); c.width = 200; c.height = 100;
  const g = c.getContext('2d'); g.fillStyle = '#e33'; g.fillRect(0, 0, 200, 100);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  const dt = new DataTransfer(); dt.items.add(new File([blob], 'foto.png', { type: 'image/png' }));
  if (art === 'drop') {
    const ziel = document.querySelector('#pad .pad-skizze__flaeche');
    ziel.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
    ziel.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: x, clientY: y }));
  } else {
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }
}"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width":1180,"height":820}, has_touch=True)
    pg = ctx.new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**","**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(2200)
    pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_timeout(1000)
    pg.locator("#pad [data-padwo='parks']").click(); pg.wait_for_timeout(900)
    pg.locator("#pad .pad-kachel").first.click(); pg.wait_for_timeout(900)
    pg.locator("#pad .pad-kachel").first.click(); pg.wait_for_timeout(1500)

    pruefe(pg.locator("[data-skizze='bild']").count() == 1, "Knopf Bild in der Leiste")
    pruefe(pg.locator(".pad-skizze__leiste").bounding_box()["height"] < 45, "Leiste bleibt auf einer Zeile")

    # 1. Mit dem Knopf (Dateifeld)
    pg.locator("[data-skizzebilddatei]").set_input_files({"name": "a.png", "mimeType": "image/png",
        "buffer": bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f00f0004850180848a6c210000000049454e44ae426082")})
    b = bilder(pg)
    pruefe(len(b) == 1 and b[0]["src"] and b[0]["b"] > 0, "Bild mit Knopf eingefügt")
    pruefe(pg.evaluate("() => TEST.protokoll.some(x => x.art === 'upload' && x.ablage === 'zeichnungen' && x.pfad.startsWith('pad-skizze/'))"), "in die Ablage hochgeladen")
    pruefe(pg.locator("#pad .pad-skizze__bild").count() == 1, "Bild auf der Skizze zu sehen")

    # 2. Hineinziehen, dort wo losgelassen
    fl = pg.locator("#pad .pad-skizze__flaeche").bounding_box()
    pg.evaluate(BAU, ["drop", fl["x"] + fl["width"] * 0.7, fl["y"] + fl["height"] * 0.5])
    b = bilder(pg)
    pruefe(len(b) == 2, "Bild hineingezogen")
    if len(b) == 2: pruefe(abs(b[1]["a"] - 0.5) < 0.01 and b[1]["x"] > 0.3, f"am Ablageort, Seitenverhältnis stimmt {b[1]}")

    # 3. Einfügen
    pg.evaluate(BAU, ["paste", 0, 0])
    b = bilder(pg)
    pruefe(len(b) == 3, "Bild mit Strg + V eingefügt")

    # Griffe erst nach dem Antippen, bei allem anderen wieder weg
    pruefe(pg.locator(".pad-skizze__bildgriff").count() == 0, "ohne Antippen keine Griffe")
    def antippen():
        bx = pg.locator("#pad .pad-skizze__bild").nth(2).bounding_box()
        pg.mouse.click(bx["x"] + bx["width"] * 0.6, bx["y"] + bx["height"] * 0.6); pg.wait_for_timeout(200)
    antippen()
    pruefe(pg.locator(".pad-skizze__bildgriff").count() == 2, "Antippen zeigt die zwei Griffe")
    pruefe(len(pg.evaluate("() => TEST.daten.pad_skizzen[0].striche")) == 3, "Antippen malt keinen Punkt")
    pg.mouse.click(5, 400); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pad-skizze__bildgriff").count() == 0, "anderswo tippen blendet sie aus")
    antippen()
    # 4. Verschieben mit dem Griff
    vorher = b[2]
    g = pg.locator("[data-skizzebildzieh='%d']" % (len(pg.evaluate("() => TEST.daten.pad_skizzen[0].striche")) - 1)).bounding_box()
    pg.mouse.move(g["x"] + g["width"] / 2, g["y"] + g["height"] / 2); pg.mouse.down()
    pg.mouse.move(g["x"] + 60, g["y"] + 40, steps=6); pg.mouse.up()
    b = bilder(pg)
    pruefe(b[2]["x"] > vorher["x"] + 0.02 and b[2]["y"] > vorher["y"] + 0.01, "Bild verschoben")
    pruefe(pg.locator(".pad-skizze__bildgriff").count() == 2, "nach dem Verschieben bleiben die Griffe")
    # 5. Grösse
    vorher = b[2]
    g = pg.locator("[data-skizzebildgross='%d']" % (len(pg.evaluate("() => TEST.daten.pad_skizzen[0].striche")) - 1)).bounding_box()
    pg.mouse.move(g["x"] + g["width"] / 2, g["y"] + g["height"] / 2); pg.mouse.down()
    pg.mouse.move(g["x"] - 60, g["y"] - 30, steps=6); pg.mouse.up()
    b = bilder(pg)
    pruefe(b[2]["b"] < vorher["b"] - 0.02, "Bild kleiner gezogen")
    if len(sys.argv) > 1: pg.screenshot(path=sys.argv[1])
    # 6. Radierer auf das Bild tippt es weg
    pg.locator("[data-skizze='radierer']").click()
    bx = pg.locator("#pad .pad-skizze__bild").nth(2).bounding_box()
    pg.mouse.click(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)
    b = bilder(pg)
    pruefe(len(b) == 2, "Radierer nimmt das Bild weg")
    # 7. Rückgängig holt es zurück
    pg.locator("[data-skizze='zurueck']").click()
    pruefe(len(bilder(pg)) == 3, "Rückgängig holt es zurück")
    pruefe(not f, "keine Fehler " + str(f))
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
