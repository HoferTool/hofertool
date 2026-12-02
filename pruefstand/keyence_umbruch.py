# Keyence-Bericht über mehrere Seiten (1.1027.0, Patrick 3. Dezember 2026:
# „so zeugs darf nicht passieren“, Zeile halb abgeschnitten). Ab Seite 2
# rutschte wegen dem 5-mm-Rand des Briefkopfs alles nach unten. Prüft im
# Bild der PDF-Seiten: jede Seite endet mit einer ganzen Zeile (unterste
# Linie), und der Tabellenkopf steht auf der Folgeseite nochmals.
import time, os, base64, subprocess, tempfile
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    pg.evaluate("""() => { const z = []; for (let i = 1; i <= 60; i++) z.push([String(i), 'POSITION' + String(i).padStart(3, '0'), '0,0029', 'mm', '0,0000', '0,1000', '0,0000', 'OK']);
      const sp = ['Nr.','Messelemente','Messwert','Einheit','Sollwert','Obergr.','Untergrz.','Urteil'];
      TEST.daten.messberichte = [
        { id: 'm1', datei: 'W:/a.csv', hoco_nr: '10007-0589', einstellung: '10007-0589 1. Seite', gemessen_am: '2026-11-06T13:09:25Z', ergebnis: 'OK', kopf: {}, spalten: sp, zeilen: z },
        { id: 'm2', datei: 'W:/b.csv', hoco_nr: '10007-0589', einstellung: '10007-0589 2. Seite', gemessen_am: '2026-11-07T13:09:25Z', ergebnis: 'OK', kopf: {}, spalten: sp, zeilen: z }];
      window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; }""")
    pg.evaluate("location.hash='#qs'"); pg.wait_for_selector("[data-unter='qs/keyence']")
    pg.click("[data-unter='qs/keyence']"); pg.wait_for_selector("[data-keyence-hoco='10007-0589']")
    if pg.locator("[data-keyence-wahl='m1']").count() == 0: pg.click("[data-keyence-hoco='10007-0589']")
    pg.check("[data-keyence-wahl='m1']"); pg.check("[data-keyence-wahl='m2']")
    pg.click("#keyence-wahl-drucken"); pg.wait_for_function("window.__blobs.length > 0", timeout=30000); pg.wait_for_timeout(800)
    b = pg.evaluate("""async () => { const a = new Uint8Array(await window.__blobs[window.__blobs.length-1].arrayBuffer()); let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s); }""")
    br.close()

ordner = tempfile.mkdtemp()
open(os.path.join(ordner, "b.pdf"), "wb").write(base64.b64decode(b))
subprocess.run(["pdftoppm", "-r", "96", "-gray", os.path.join(ordner, "b.pdf"), os.path.join(ordner, "s")], check=True)
from PIL import Image
seiten = sorted(f for f in os.listdir(ordner) if f.startswith("s-"))
pruefe(len(seiten) == 4, "Zwei Berichte mit 60 Zeilen = 4 Seiten (%d)" % len(seiten))
for f in seiten:
    im = Image.open(os.path.join(ordner, f)).convert("L"); w, h = im.size; px = im.load()
    # Waagrechte Tabellenlinien (über die halbe Breite dunkel) im Inhaltsbereich
    linien = [y for y in range(150, h - 60) if sum(1 for x in range(60, w - 60, 3) if px[x, y] < 215) > (w - 120) / 3 * 0.6]
    # Unter der letzten Linie darf bis zum Fuss keine Schrift mehr stehen (sonst halbe Zeile)
    unten = linien[-1] if linien else 0
    rest = sum(1 for y in range(unten + 3, h - 40) for x in range(60, w - 60, 3) if px[x, y] < 150)
    pruefe(rest == 0, "%s: nach der letzten Zeile nichts Angeschnittenes (%d)" % (f, rest))
    if f in (seiten[1], seiten[-1]):  # Seite 3 beginnt mit dem zweiten Bericht
        # Oben (unter dem Briefkopf) steht als Erstes der Tabellenkopf mit grauem Hintergrund
        kopf = [y for y in range(160, 230) if 225 < px[w // 2, y] < 245]
        pruefe(len(kopf) > 5, "%s: Tabellenkopf oben wiederholt" % f)
pruefe(not pf, "Keine Seitenfehler: %s" % pf)
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
