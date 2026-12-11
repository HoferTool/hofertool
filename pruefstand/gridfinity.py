# Gridfinity (1.895.0, Wunsch Patrick 27. November 2026): Boxen und
# Grundplatten nach Gridfinity, 3D-Vorschau, Export STL.
# 1.899.0: Magnet-Sockel in den Ecken. 1.900.0: Anschliessbar wie im
# Gridfinity-Generator (Schienen am Rand, Λ-Klammer). 1.901.0: Distanzstücke.
# Prüft: Externe sehen nichts, Masse nach Norm, Netz geschlossen,
# 3MF und STL lesbar, Handy ohne seitliches Rollen.
import time, os, io, zipfile, struct, re, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("GF_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def start(p, rolle, breite=1440, hoehe=900):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    ctx = br.new_context(viewport={"width": breite, "height": hoehe}, accept_downloads=True)
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).role = '%s';\n" % rolle
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return br, pg, pf

def kanten_geschlossen(tri):
    m = {}
    for a, b, c in tri:
        for x, y in ((a, b), (b, c), (c, a)): m[(x, y)] = m.get((x, y), 0) + 1
    return sum(1 for (x, y), n in m.items() if n != 1 or m.get((y, x)) != 1)

def volumen(v, tri):
    s = 0
    for a, b, c in tri:
        (x1, y1, z1), (x2, y2, z2), (x3, y3, z3) = v[a], v[b], v[c]
        s += (x1 * (y2 * z3 - y3 * z2) - y1 * (x2 * z3 - x3 * z2) + z1 * (x2 * y3 - x3 * y2)) / 6
    return s

def lies_stl(pfad):
    # Binäres STL lesen, gleiche Punkte zusammenführen
    s = open(pfad, "rb").read(); n = struct.unpack("<I", s[80:84])[0]
    assert len(s) == 84 + 50 * n, "STL-Länge"
    idx, v, tri = {}, [], []
    for i in range(n):
        f = struct.unpack("<12f", s[84 + 50 * i:84 + 50 * i + 48])
        t = []
        for k in range(3):
            p = f[3 + 3 * k:6 + 3 * k]
            if p not in idx: idx[p] = len(v); v.append(p)
            t.append(idx[p])
        tri.append(tuple(t))
    return v, tri

def teile_zaehlen(tri):
    # zusammenhängende Körper zählen
    eltern = {}
    def w(x):
        while eltern.setdefault(x, x) != x: x = eltern[x]
        return x
    for a, b, c in tri: eltern[w(b)] = w(a); eltern[w(c)] = w(a)
    return len({w(x) for t in tri for x in t})

def lade_stl(pg, sel="[data-gf-export='haupt']"):
    with pg.expect_download() as d: pg.click(sel)
    v, tri = lies_stl(d.value.path())
    return d.value.suggested_filename, v, tri

def masse(v):
    return [round(max(p[k] for p in v) - min(p[k] for p in v), 2) for k in range(3)]

with sync_playwright() as p:
    br, pg, pf = start(p, "extern")
    pg.evaluate("location.hash='#/gridfinity'"); pg.wait_for_timeout(800)
    pruefe(pg.locator("a[href='#/gridfinity']").count() == 0 and pg.locator("[data-gf-3d]").count() == 0, "Extern: kein Menüpunkt, keine Seite")
    br.close()

    br, pg, pf = start(p, "admin")
    pg.evaluate("localStorage.removeItem('hofer.gridfinity'); location.hash='#/gridfinity'")
    pg.wait_for_selector("[data-gf-3d] canvas", timeout=30000); pg.wait_for_timeout(800)
    pruefe("83,5 × 41,5 × 24,9" in pg.inner_text("[data-gf-masse]"), "Vorgabe-Box 2×1×3: " + pg.inner_text("[data-gf-masse]").split("\n")[0])
    name, v, tri = lade_stl(pg)
    pruefe(name == "gridfinity-box-2x1x3.stl", "Dateiname " + name)
    # Neue Box leer (1.1073.0): keine Fächer, kein Scoop
    pruefe(pg.locator("[data-gf-element]").count() == 0, "neue Box ohne Fächer und Scoop")
    # Schätzung Filament und Zeit (1.1074.0)
    pg.wait_for_selector("[data-gf-schaetzung]", timeout=15000)
    t = pg.inner_text("[data-gf-schaetzung]")
    m = re.search(r"ca\. ([\d,]+) g PLA, ca\. (?:(\d+) h )?(\d+) min", t)
    pruefe(m and 8 < float(m.group(1).replace(",", ".")) < 40, "Schätzung Box 2×1×3: " + t)
    # Fingerloch vorne (1.1074.0): Netz bleibt geschlossen, vorne oben fehlt Material
    vol0 = volumen(v, tri)
    pg.click("[data-gf='griff']"); pg.wait_for_timeout(500)
    name, vg, tg = lade_stl(pg)
    pruefe(kanten_geschlossen(tg) == 0 and masse(vg) == masse(v), "Fingerloch: Netz geschlossen, Masse gleich %s" % masse(vg))
    vorne = [p for p in vg if p[1] < -20.5 and p[2] > 20 and abs(p[0]) < 5]
    pruefe(not vorne, "Fingerloch: vorne in der Mitte oben kein Material (%d Punkte)" % len(vorne))
    # Fingerloch auf der Seite (1.1127.0): links und rechts, Netz geschlossen
    for seite, test in [("links", lambda p: p[0] < -41 and p[2] > 20 and abs(p[1]) < 4), ("rechts", lambda p: p[0] > 41 and p[2] > 20 and abs(p[1]) < 4)]:
        pg.click("[data-gf-griffseite-wahl='%s']" % seite); pg.wait_for_timeout(500)
        name, vs, ts = lade_stl(pg)
        weg = [p for p in vs if test(p)]
        if seite == "links": pg.screenshot(path=BILD + "/gf-fingerloch-seite.png")
        # vorne bleibt die Wand ganz: oben vorne gibt es Punkte beidseits der Mitte (Ecken)
        vorn2 = [p for p in vs if p[1] < -20.5 and p[2] > 24]
        pruefe(kanten_geschlossen(ts) == 0 and masse(vs) == masse(v) and not weg and min(abs(p[0]) for p in vorn2) > 30, "Fingerloch %s: geschlossen %d, Seite offen (%d), Masse %s" % (seite, kanten_geschlossen(ts), len(weg), masse(vs)))
    pg.click("[data-gf-griffseite-wahl='vorne']"); pg.wait_for_timeout(300)
    # STEP (1.1140.0): Datei fürs CAD, jede Kante genau einmal je Richtung (Hülle geschlossen)
    with pg.expect_download() as d: pg.click("[data-gf-export='step']")
    st = open(d.value.path(), encoding="ascii").read()
    kn = {}
    for k, o in re.findall(r"ORIENTED_EDGE\('',\*,\*,(#\d+),\.(T|F)\.", st): kn.setdefault(k, []).append(o)
    pruefe(d.value.suggested_filename.endswith(".step") and st.startswith("ISO-10303-21;") and "MANIFOLD_SOLID_BREP" in st and kn and all(sorted(v) == ["F", "T"] for v in kn.values()),
           "STEP: %s, %d Kanten, geschlossen" % (d.value.suggested_filename, len(kn)))
    pg.click("[data-gf='griff']"); pg.wait_for_timeout(300)
    pruefe(masse(v) == [83.5, 41.5, 24.9], "STL Masse %s" % masse(v))
    pruefe(kanten_geschlossen(tri) == 0 and volumen(v, tri) > 0, "Box geschlossen, Flächen nach aussen (Volumen %.0f mm³)" % volumen(v, tri))
    pg.screenshot(path=BILD + "/gf-box.png")

    # Grösser, Magnete, ohne Stapelrand
    bild = lambda: pg.evaluate("() => document.querySelector('[data-gf-3d] canvas').toDataURL()")
    vor = bild()
    pg.click("[aria-label='Tiefe grösser']"); pg.fill("[data-gf='u']", "6"); pg.press("[data-gf='u']", "Enter")
    pg.click("[data-gf='magnete']"); pg.click("[data-gf='rand']"); pg.wait_for_timeout(500)
    pruefe(bild() != vor, "Vorschau zeichnet neu")
    pruefe("83,5 × 83,5 × 42" in pg.inner_text("[data-gf-masse]"), "2×2×6 ohne Rand: " + pg.inner_text("[data-gf-masse]").split("\n")[0])
    name, v, tri = lade_stl(pg)
    pruefe(masse(v) == [83.5, 83.5, 42.0] and kanten_geschlossen(tri) == 0 and volumen(v, tri) > 0, "2×2×6 mit Magneten geschlossen %s" % masse(v))
    # Strg + Z nimmt den Rand-Schalter zurück
    pg.click("h1.seitentitel"); pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    pruefe(pg.is_checked("[data-gf='rand']"), "Strg + Z nimmt die letzte Änderung zurück")
    # Fächer wie bei Gridfinity (1.906.0): ein Fach je Feld, Griffmulde, keine Beschriftungsleiste
    pruefe(pg.locator("[data-gf='leiste']").count() == 0, "Beschriftungsleiste ist weg")
    pg.click("[data-gf-jefeld]"); pg.wait_for_timeout(400)
    pruefe(pg.input_value("[data-gf='fx']") == pg.input_value("[data-gf='nx']") and pg.input_value("[data-gf='fy']") == pg.input_value("[data-gf='ny']"), "Ein Fach je Feld")
    name, v, tri = lade_stl(pg)
    mit = volumen(v, tri)
    pruefe(kanten_geschlossen(tri) == 0 and mit > 0, "Fächer geschlossen")
    pruefe("Scoop" not in pg.inner_text("[data-gf-elemente]"), "Fächer als Vorlage ohne Scoop (1.1153.2)")
    # Elemente (1.911.0): Hinzufügen Wand, Leiste, Scoop; anklicken und ziehen in der Vorschau
    vorher = pg.locator("[data-gf-element]").count()
    for t in ("wand", "leiste", "scoop"):
        pg.click("[data-gf-hinzu-knopf]"); pg.click("[data-gf-hinzu='%s']" % t); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-gf-element]").count() == vorher + 3, "drei Elemente hinzugefügt")
    name, v, tri = lade_stl(pg)
    pruefe(kanten_geschlossen(tri) == 0 and volumen(v, tri) > mit, "Box mit neuen Elementen geschlossen")
    # neue Wand wählen, in der Vorschau eine Stelle mit Griff suchen und ziehen
    # Scoop-Radius selbst wählen (1.1127.0): kleiner Radius = weniger Material, Netz geschlossen
    vol_auto = volumen(v, tri); sc = vorher + 2
    if "aktiv" not in (pg.get_attribute("[data-gf-element='%d']" % sc, "class") or ""): pg.click("[data-gf-element='%d']" % sc); pg.wait_for_timeout(300)
    pruefe("Automatisch" in pg.inner_text("[data-gf-elemente]"), "Scoop: Radius zuerst automatisch")
    pg.fill("[data-gf='scoopR']", "4"); pg.press("[data-gf='scoopR']", "Enter"); pg.wait_for_timeout(500)
    pg.locator("[data-gf='scoopR']").scroll_into_view_if_needed(); pg.screenshot(path=BILD + "/gf-scoop-radius.png")
    name, vr, tr = lade_stl(pg)
    pruefe(kanten_geschlossen(tr) == 0 and volumen(vr, tr) < vol_auto - 20, "Scoop Radius 4 mm: weniger Material (%.0f < %.0f)" % (volumen(vr, tr), vol_auto))
    pg.click("[data-gf-scoop-auto]"); pg.wait_for_timeout(500)
    name, vr, tr = lade_stl(pg)
    pruefe(abs(volumen(vr, tr) - vol_auto) < 1, "Scoop: zurück auf automatisch")
    pg.wait_for_timeout(800)
    wand = vorher
    pg.click("[data-gf-element='%d']" % wand); pg.wait_for_timeout(300)
    text0 = pg.inner_text("[data-gf-element='%d']" % wand)
    pg.evaluate("() => document.querySelector('[data-gf-3d]').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(300)
    kasten = pg.locator("[data-gf-3d] canvas").bounding_box(); stelle = None
    for yy in range(20, 90, 4):
        for xx in range(20, 90, 3):
            x = kasten["x"] + kasten["width"] * xx / 100; y = kasten["y"] + kasten["height"] * yy / 100
            pg.mouse.move(x, y)
            if pg.evaluate("() => document.querySelector('[data-gf-3d] canvas').style.cursor") == "grab":
                stelle = (x, y); break
        if stelle: break
    pruefe(stelle is not None, "Element in der Vorschau greifbar")
    if stelle:
        pg.mouse.down(); pg.wait_for_timeout(200)
        text0 = pg.inner_text("[data-gf-element].aktiv"); nr = pg.get_attribute("[data-gf-element].aktiv", "data-gf-element")
        pg.mouse.move(stelle[0] + 40, stelle[1] + 110, steps=10); pg.mouse.up(); pg.wait_for_timeout(400)
        text1 = pg.inner_text("[data-gf-element='%s']" % nr)
        pruefe(text1 != text0, "Ziehen verschiebt das Element: %s → %s" % (text0.replace("\n", " "), text1.replace("\n", " ")))
        if text1 != text0:
            pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
            pruefe(pg.inner_text("[data-gf-element='%s']" % nr) == text0, "Strg + Z nimmt das Ziehen zurück")
    pg.click("[data-gf-element='%d']" % wand)
    pg.click("[data-gf-drehen]"); pg.wait_for_timeout(300)
    pruefe("quer" in pg.inner_text("[data-gf-element='%d']" % wand), "Drehen macht die Wand quer")
    pg.click("[data-gf-loeschen]"); pg.wait_for_timeout(300)
    pg.locator(".dialog-huelle button:has-text('Löschen')").click(); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-gf-element]").count() == vorher + 2, "Löschen nach einer Nachfrage")
    pg.screenshot(path=BILD + "/gf-elemente.png")
    # Projekte (1.916.0): speichern, ändern, wieder öffnen, löschen
    pg.fill("[data-gf-projektname]", "Prüfbox Elemente"); pg.click("[data-gf-projekt-speichern]"); pg.wait_for_timeout(500)
    n_el = pg.locator("[data-gf-element]").count()
    pruefe(any(x.get("name") == "Prüfbox Elemente" for x in pg.evaluate("() => TEST.daten.gridfinity_projekte || []")), "Projekt in der Datenbank gespeichert")
    pg.click("[data-gf-projekt-neu]"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-gf-element]").count() != n_el, "Neu setzt die Box zurück")
    pg.click("[data-gf-projekte-knopf]"); pg.wait_for_timeout(400)
    pg.click("[data-gf-projekt-oeffnen='Prüfbox Elemente']"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-gf-element]").count() == n_el and pg.input_value("[data-gf-projektname]") == "Prüfbox Elemente", "Projekt öffnet mit allen Elementen")
    # Vorlagen (1.1076.0): Box als Vorlage ablegen, nicht in der Projektliste, mit einem Klick zurück
    pg.click("[data-gf-vorlagen-knopf]"); pg.wait_for_timeout(300)
    pg.fill("[data-gf-vorlagename]", "Prüfvorlage"); pg.click("[data-gf-vorlage-speichern]"); pg.wait_for_timeout(500)
    vl = [x for x in pg.evaluate("() => TEST.daten.gridfinity_projekte || []") if x.get("name") == "Prüfvorlage"]
    pruefe(len(vl) == 1 and vl[0]["daten"].get("vorlage") is True and len(vl[0]["daten"]["box"]["elemente"]) == n_el, "Vorlage gespeichert")
    pruefe(pg.locator("[data-gf-vorlage-nehmen='Prüfvorlage']").count() == 1 and pg.locator("[data-gf-projekt-oeffnen='Prüfvorlage']").count() == 0, "Vorlage in der Vorlagenliste, nicht bei den Projekten")
    pg.click("[data-gf-projekt-neu]"); pg.wait_for_timeout(400)
    if pg.locator("[data-gf-vorlage-nehmen='Prüfvorlage']").count() == 0: pg.click("[data-gf-vorlagen-knopf]"); pg.wait_for_timeout(300)
    pg.click("[data-gf-vorlage-nehmen='Prüfvorlage']"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-gf-element]").count() == n_el, "Vorlage übernimmt die Box mit allen Fächern")
    pg.locator("[data-gf-vorlagen]").scroll_into_view_if_needed(); pg.screenshot(path=BILD + "/gf-vorlagen.png")
    pg.click("[data-gf-projekte-knopf]"); pg.wait_for_timeout(400)
    pg.click("[data-gf-projekt-oeffnen='Prüfbox Elemente']"); pg.wait_for_timeout(500)
    # Vorlage in der Schublade (1.1076.0): Name wird gleich zum Inhalt
    pg.click("[data-gf-art='schublade']"); pg.wait_for_selector("[data-gf-oben]")
    pg.click("[data-gf-shinzu]"); pg.click("[data-gf-sneu='vorlage']"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-gf-swahl-name='Prüfbox Elemente']").count() == 0, "Schublade: Vorlagenliste ohne Projekte")
    pg.click("[data-gf-swahl-name='Prüfvorlage']"); pg.wait_for_timeout(400)
    teile = pg.evaluate("() => JSON.parse(localStorage.getItem('hofer.gridfinity')).schublade.teile")
    pruefe(teile[-1].get("inhalt") == "Prüfvorlage" and teile[-1].get("box"), "Schublade: Teil aus Vorlage mit Inhalt")
    pg.wait_for_timeout(800); pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    pruefe(len(pg.evaluate("() => JSON.parse(localStorage.getItem('hofer.gridfinity')).schublade.teile")) == len(teile) - 1, "Strg + Z nimmt das Teil aus der Vorlage zurück")
    pg.click("[data-gf-art='box']"); pg.wait_for_timeout(400)
    pg.click("[data-gf-projekte-knopf]"); pg.wait_for_timeout(300)
    pg.click("[data-gf-projekt-loeschen='Prüfbox Elemente']"); pg.wait_for_timeout(300)
    pg.locator(".dialog-huelle button:has-text('Löschen')").click(); pg.wait_for_timeout(500)
    pruefe(not any(x.get("name") == "Prüfbox Elemente" for x in pg.evaluate("() => TEST.daten.gridfinity_projekte || []")), "Projekt gelöscht nach einer Nachfrage")
    # Einlage als Inhalt der Box (1.919.0): Taschen aus dem Einlagen Generator im Boden
    pg.evaluate("""() => { TEST.daten.einlagen = TEST.daten.einlagen || []; TEST.daten.einlagen.push({ id: 'e-probe', name: 'Probe-Einlage', geaendert_am: new Date().toISOString(),
      daten: { app: 'x', version: 1, name: 'Probe-Einlage', base: { W: 125.5, H: 83.5, T: 20, R: 3.75 }, newDepth: 12,
        items: [{ id: 1, name: 'Probe', polys: [{ outer: [[-30,-10],[30,-10],[30,10],[-30,10]], holes: [] }], x: 60, y: 40, ang: 0, depth: 12, grips: [] }],
        conn: { grid: { on: true } } } }); }""")
    name, v, tri = lade_stl(pg); ohne = volumen(v, tri)
    pg.click("[data-gf-einlage-knopf]"); pg.wait_for_timeout(500)
    pg.click("[data-gf-einlage-wahl='Probe-Einlage']")
    pg.wait_for_function("() => /Taschen sind im Boden/.test(document.querySelector('[data-gf-einlage]')?.textContent || '')", timeout=40000)
    pruefe(pg.input_value("[data-gf='nx']") == "3" and pg.input_value("[data-gf='ny']") == "2" and pg.input_value("[data-gf='u']") == "4", "Box passt sich der Einlage an: 3 × 2 × 4")
    pruefe(pg.locator("[data-gf-elemente]").count() == 0, "mit Einlage keine Fächer-Elemente")
    name, v, tri = lade_stl(pg)
    mit = volumen(v, tri)
    pruefe(kanten_geschlossen(tri) == 0 and mit > 0, "Box mit Einlage geschlossen (%.0f mm³)" % mit)
    pruefe(teile_zaehlen(tri) >= 2 and masse(v)[:2] == [125.5, 83.5], "Einlage sitzt in der Box %s" % masse(v))
    pg.screenshot(path=BILD + "/gf-einlage.png")
    pg.click("[data-gf-einlage-weg]"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-gf-elemente]").count() == 1, "Einlage herausnehmen: Fächer wieder da")
    # STEP-Datei als Einlage (1.1184.0): hochladen, Körper 60 × 30 × 10 mittig auf den Boden, Box passt sich an, drehen
    pg.evaluate("""() => { TEST.stepLesen = () => { const p = [], ix = [], [x0,x1,y0,y1,z0,z1] = [-30,30,100,130,5,15];
      [[x0,y0,z0],[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1]].forEach(e => p.push(...e));
      [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]].forEach(t => ix.push(...t));
      return { success: true, meshes: [{ attributes: { position: { array: p } }, index: { array: ix } }] }; }; }""")
    stp = os.path.join(BILD, "probe-koerper.step"); open(stp, "w").write("ISO-10303-21;\nEND-ISO-10303-21;\n")
    with pg.expect_file_chooser() as fc: pg.click("[data-gf-step-einlage]")
    fc.value.set_files(stp); pg.wait_for_timeout(1200)
    up = [x for x in pg.evaluate("TEST.protokoll") if x.get("art") == "upload"]
    t = pg.inner_text("[data-gf-einlage]")
    pruefe(up and up[-1]["ablage"] == "zeichnungen" and up[-1]["pfad"].startswith("gridfinity/") and "probe-koerper" in t and "60 × 30 mm, 10 mm hoch" in t,
           "STEP-Einlage abgelegt und gelesen: %s | %s" % (up[-1]["pfad"] if up else "-", t))
    pruefe((pg.input_value("[data-gf='nx']"), pg.input_value("[data-gf='ny']"), pg.input_value("[data-gf='u']")) == ("2", "1", "3"), "Box passt sich dem STEP-Körper an")
    name, vs, ts = lade_stl(pg)
    innen = [p for p in vs if abs(abs(p[0]) - 30) < 0.01 and abs(abs(p[1]) - 15) < 0.01 and p[2] > 4.5]
    pruefe(masse(vs)[:2] == [83.5, 41.5] and len(innen) >= 8, "STL mit STEP-Körper mittig in der Box (%d Ecken)" % len(innen))
    pg.click("[data-gf-step-dreh='X']"); pg.wait_for_timeout(1000)
    pruefe("60 × 10 mm, 30 mm hoch" in pg.inner_text("[data-gf-einlage]") and pg.input_value("[data-gf='u']") == "6", "STEP-Körper um X gedreht: " + pg.inner_text("[data-gf-einlage]"))
    pg.click("[data-gf-einlage-weg]"); pg.wait_for_timeout(400)

    pruefe(pg.locator("[data-gf-export='stl'], [data-gf-export='3mf']").count() == 0, "nur noch ein Knopf STL")

    # Schublade layouten (1.922.0): Masse, Raster, Boxen und Einlagen ziehen
    pg.click("[data-gf-art='schublade']"); pg.wait_for_selector("[data-gf-oben]")
    pruefe("10 × 7 Felder" in pg.inner_text("[data-gf-sraster]"), "Schublade 430×309 = 10 × 7: " + pg.inner_text("[data-gf-sraster]"))
    pg.click("[data-gf-shinzu]"); pg.click("[data-gf-sneu='box']"); pg.wait_for_timeout(200)
    pg.fill("[data-gf='snx']", "2"); pg.press("[data-gf='snx']", "Enter"); pg.wait_for_timeout(200)
    pg.click("[data-gf-shinzu]"); pg.click("[data-gf-sneu='einlage']"); pg.wait_for_timeout(400)
    pg.click("[data-gf-swahl-name='Probe-Einlage']"); pg.wait_for_timeout(400)
    teile = pg.evaluate("() => JSON.parse(localStorage.getItem('hofer.gridfinity')).schublade.teile")
    pruefe(len(teile) == 2 and teile[0]["nx"] == 2 and teile[1]["typ"] == "einlage" and (teile[1]["nx"], teile[1]["ny"], teile[1]["x"]) == (3, 2, 2),
           "Box 2×1 und Einlage 3×2 daneben: %s" % [(t["typ"], t["nx"], t["ny"], t["x"], t["y"]) for t in teile])
    pg.wait_for_timeout(800)   # Strg + Z fasst Änderungen innert 0,7 s zusammen
    # Box mit der Maus um 4 Felder nach rechts und 2 nach hinten ziehen
    bx = pg.locator("[data-gf-sblock='Box']").bounding_box()
    sv = pg.locator("[data-gf-oben]").bounding_box()
    feld = pg.evaluate("() => document.querySelector('[data-gf-oben]').getScreenCTM().a * 42")
    pg.mouse.move(bx["x"] + 15, bx["y"] + bx["height"] - 10); pg.mouse.down()
    for k in range(1, 9): pg.mouse.move(bx["x"] + 15 + k * feld * 0.75, bx["y"] + bx["height"] - 10 - k * feld * 0.25)
    pg.mouse.up(); pg.wait_for_timeout(300)
    teile = pg.evaluate("() => JSON.parse(localStorage.getItem('hofer.gridfinity')).schublade.teile")
    pruefe((teile[0]["x"], teile[0]["y"]) == (6, 2), "Box gezogen auf Feld 6/2: %s" % [(t["x"], t["y"]) for t in teile])
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    teile = pg.evaluate("() => JSON.parse(localStorage.getItem('hofer.gridfinity')).schublade.teile")
    pruefe(len(teile) == 2 and (teile[0]["x"], teile[0]["y"]) == (0, 0), "Strg + Z holt die Box zurück")
    pg.screenshot(path=BILD + "/gf-schublade.png")
    pg.click("[data-gf-sansicht='3d']"); pg.wait_for_selector("[data-gf-3d] canvas", timeout=30000); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-gf-schublade] [data-gf-3d] canvas").count() == 1, "3D-Ansicht der Schublade")
    # Inhalt je Teil und ganze Schublade als Bambu-Projekt (1.1074.0)
    pg.click("[data-gf-steil='Box']"); pg.wait_for_timeout(200)
    if not pg.locator("[data-gf-sinhalt]").count(): pg.click("[data-gf-steil='Box']"); pg.wait_for_timeout(200)
    pg.fill("[data-gf-sinhalt]", "Schrauben M6"); pg.wait_for_timeout(300)
    pruefe("Schrauben M6" in pg.inner_text("[data-gf-steil='Box']"), "Inhalt in der Teileliste")
    pg.wait_for_selector("[data-gf-schublade] [data-gf-schaetzung]", timeout=40000)
    pruefe("g PLA" in pg.inner_text("[data-gf-schublade] [data-gf-schaetzung]"), "Schätzung ganze Schublade: " + pg.inner_text("[data-gf-schublade] [data-gf-schaetzung]"))
    with pg.expect_download(timeout=60000) as d: pg.click("[data-gf-export='sbambu']")
    zf = zipfile.ZipFile(d.value.path()); ms = zf.read("Metadata/model_settings.config").decode()
    n_obj = len([x for x in zf.namelist() if x.startswith("3D/Objects/")])
    pruefe(n_obj == 4 + 4 + 17 + 2 and "Box: Schrauben M6" in ms and "Probe-Einlage" in ms, "Ganze Schublade: %d Teile, %s" % (n_obj, d.value.suggested_filename))
    pg.click("[data-gf-sansicht='oben']")
    # Projekt mit der Schublade speichern
    pg.fill("[data-gf-projektname]", "Prüfschublade"); pg.click("[data-gf-projekt-speichern]"); pg.wait_for_timeout(400)
    pr = [x for x in pg.evaluate("() => TEST.daten.gridfinity_projekte || []") if x.get("name") == "Prüfschublade"]
    pruefe(pr and pr[0]["daten"]["art"] == "schublade" and len(pr[0]["daten"]["schublade"]["teile"]) == 2, "Schublade im Projekt gespeichert")
    pg.click("[data-gf-steil='Probe-Einlage']"); pg.click("[data-gf-soeffnen]")
    pg.wait_for_function("() => /Taschen sind im Boden/.test(document.querySelector('[data-gf-einlage]')?.textContent || '')", timeout=40000)
    pruefe(pg.locator("[data-gf-art='box'].aktiv").count() == 1 and pg.input_value("[data-gf='nx']") == "3", "Einlage im Reiter Box geöffnet")
    pg.click("[data-gf-art='schublade']"); pg.click("[data-gf-splatte]"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-gf-art='platte'].aktiv").count() == 1 and "10 × 7 Felder" in pg.inner_text("[data-gf-felder]"), "Grundplatte zur Schublade geöffnet")
    pg.click("[data-gf-projekt-neu]"); pg.click("[data-gf-art='box']"); pg.wait_for_timeout(300)

    # Grundplatte aus Schubladenmass
    pg.click("[data-gf-art='platte']"); pg.click("[data-gf-platte='schublade']")
    pg.fill("[data-gf='breite']", "300"); pg.press("[data-gf='breite']", "Enter")
    pg.fill("[data-gf='tiefe']", "200"); pg.press("[data-gf='tiefe']", "Enter"); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-gf-felder]")
    pruefe("7 × 4 Felder" in t, "Schublade 300×200 = 7×4 Felder: " + t)
    pruefe(pg.locator("[data-gf-warnung]").count() == 1, "Hinweis Druckbett bei 299,5 mm")
    name, v, tri = lade_stl(pg)
    pruefe(masse(v) == [299.5, 199.5, 4.4] and kanten_geschlossen(tri) == 0 and volumen(v, tri) > 0, "Platte geschlossen %s, %s" % (masse(v), name))
    pruefe(pg.locator("[data-gf-teilhinweis]").count() == 1, "Mit Rand zu gross: Hinweis Distanzstücke")
    # Distanzstücke (1.902.0): eigene Option, lose Klötze, Platte nach Drucker geteilt
    pg.fill("[data-gf='breite']", "430"); pg.press("[data-gf='breite']", "Enter")
    pg.fill("[data-gf='tiefe']", "309"); pg.press("[data-gf='tiefe']", "Enter")
    pg.click("[data-gf='distanz']"); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-gf-felder]") + " | " + pg.inner_text("[data-gf-distanz]")
    pruefe("10 × 7 Felder (420 × 294 mm)" in t and "4 lose Winkel" in t and "4,6 / 7,1 mm dick" in t, "Distanzstücke: " + t)
    with pg.expect_download() as d: pg.click("[data-gf-export='distanz']")
    vd, td = lies_stl(d.value.path()); zu = kanten_geschlossen(td) == 0; obj = range(teile_zaehlen(td))
    pruefe(len(obj) == 4 and zu and masse(vd)[0] < 250 and masse(vd)[2] == 4.4, "4 einzelne Eckwinkel %s, %s" % (masse(vd), d.value.suggested_filename))
    # Ganzer Rand (1.904.0): Winkel plus Leisten dazwischen, jede druckbar
    pg.click("[data-gf-distanzart='rand']"); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-gf-distanz]")
    pruefe("4 lose Winkel" in t and "6 Leisten" in t and "213,4 / 169,5 mm lang" in t, "Ganzer Rand: " + t)
    with pg.expect_download() as d: pg.click("[data-gf-export='distanz']")
    vd, td = lies_stl(d.value.path()); zu = kanten_geschlossen(td) == 0; obj = range(teile_zaehlen(td))
    pruefe(len(obj) == 10 and zu and masse(vd)[0] <= 252, "10 Randteile, Reihen so breit wie das Bett %s" % masse(vd))
    pg.fill("[data-gf='schenkel']", "500"); pg.press("[data-gf='schenkel']", "Enter"); pg.wait_for_timeout(300)
    pruefe(pg.input_value("[data-gf='schenkel']") == "146", "Schenkel begrenzt: " + pg.input_value("[data-gf='schenkel']"))
    pg.fill("[data-gf='schenkel']", "40"); pg.press("[data-gf='schenkel']", "Enter")
    pg.click("[data-gf-distanzart='ecken']"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-gf-druckerwahl]").count() == 1, "Druckerwahl zuoberst")
    # X1 Carbon: 10 × 7 wird 2 × 5×4 und 2 × 5×3
    t = pg.inner_text("[data-gf-stuecke]")
    pruefe("4 Stücke" in t and "2 × 5 × 4 Felder" in t and "2 × 5 × 3 Felder" in t and "17 Klammern" in t, "Aufteilung X1C: " + t)
    pruefe(pg.locator("[data-gf-export='haupt']").count() == 0, "Geteilt: nur Stücke speichern")
    with pg.expect_download() as d: pg.click("[data-gf-stueck='5x4']")
    v, tri = lies_stl(d.value.path())
    pruefe(masse(v)[:2] == [210.0, 168.0] and kanten_geschlossen(tri) == 0 and d.value.suggested_filename == "gridfinity-platte-5x4-stueck.stl", "Stück 5×4 %s %s" % (masse(v), d.value.suggested_filename))
    pg.screenshot(path=BILD + "/gf-geteilt.png")
    pruefe("Alle 17 Klammern STL" in pg.inner_text("[data-gf-stuecke]"), "Knopf alle Klammern beim Aufteilen")
    # Bambu-Studio-Projekt (1.1071.0): alle Stücke, Distanzstücke, Klammern, mit Profil
    def bambu():
        with pg.expect_download(timeout=60000) as d: pg.click("[data-gf-export='bambu']")
        zf = zipfile.ZipFile(d.value.path())
        pr = json.loads(zf.read("Metadata/project_settings.config"))
        ms = zf.read("Metadata/model_settings.config").decode()
        return d.value.suggested_filename, pr, ms, zf.namelist()
    n, pr, ms, liste = bambu()
    teile = len([x for x in liste if x.startswith("3D/Objects/")])
    pruefe(n.endswith("-x1c.3mf") and pr["layer_height"] == "0.28" and pr["printer_settings_id"] == "Bambu Lab X1 Carbon 0.4 nozzle"
           and pr["filament_settings_id"] == ["Bambu PLA Matte @BBL X1C"] and pr["sparse_infill_pattern"] == "lightning" and pr["enable_support"] == "0",
           "Bambu X1C: Profil %s %s" % (n, pr.get("print_settings_id")))
    pruefe(teile == 4 + 4 + 17 and ms.count("<plate>") == 4, "Bambu X1C: %d Teile auf %d Platten" % (teile, ms.count("<plate>")))
    # Distanzstücke anklipsen (1.1150.0): Taschen mit Schiene, je eine Klammer mehr
    pg.click("[data-gf='distanzKlipp']"); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-gf-distanzklipp]")
    pruefe("8 Klammern" in t, "Anklipsen: " + t)
    pg.screenshot(path=BILD + "/gf-distanz-klipp.png")
    # Alle Klammern herunterladen (1.1155.0): 17 am Stoss + 8 für die Distanzstücke
    with pg.expect_download() as d: pg.click("[data-gf-export='klammern']")
    vk, tk = lies_stl(d.value.path())
    pruefe(teile_zaehlen(tk) == 25 and kanten_geschlossen(tk) == 0 and masse(vk)[0] <= 252 and d.value.suggested_filename == "gridfinity-klammern-25stk.stl",
           "Alle Klammern: %d Stück %s %s" % (teile_zaehlen(tk), masse(vk), d.value.suggested_filename))
    n, pr, ms, liste = bambu()
    teile = len([x for x in liste if x.startswith("3D/Objects/")])
    pruefe(teile == 4 + 4 + 17 + 8, "Bambu mit angeklipsten Distanzstücken: %d Teile" % teile)
    with pg.expect_download() as d: pg.click("[data-gf-export='distanz']")
    vd, td = lies_stl(d.value.path())
    pruefe(kanten_geschlossen(td) == 0 and masse(vd)[2] == 4.4, "Distanzstücke mit Taschen geschlossen %s" % masse(vd))
    pg.click("[data-gf-distanzart='rand']"); pg.wait_for_timeout(400)
    pruefe("34 Klammern" in pg.inner_text("[data-gf-distanzklipp]"), "Ganzer Rand angeklipst: " + pg.inner_text("[data-gf-distanzklipp]"))
    pg.click("[data-gf-distanzart='ecken']"); pg.click("[data-gf='distanzKlipp']"); pg.wait_for_timeout(400)
    pg.click("[data-gf-drucker='h2d']"); pg.wait_for_timeout(400)
    n, pr, ms, liste = bambu()
    pruefe(n.endswith("-h2d.3mf") and pr["layer_height"] == "0.24" and pr["printer_model"] == "Bambu Lab H2D Pro", "Bambu H2D Pro: %s %s" % (n, pr.get("print_settings_id")))
    pg.click("[data-gf-drucker='x1c']"); pg.wait_for_timeout(300)
    pg.click("[data-gf-drucker='h2d']"); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-gf-stuecke]")
    pruefe("2 Stücke" in t and "2 × 5 × 7 Felder" in t and "7 Klammern" in t, "Aufteilung H2D: " + t)
    pg.click("[data-gf-drucker='x1c']")
    pg.click("[data-gf='distanz']")
    pg.click("[data-gf-platte='felder']"); pg.click("[data-gf='pmagnete']"); pg.wait_for_timeout(400)
    name, v, tri = lade_stl(pg)
    pruefe(masse(v) == [168.0, 126.0, 7.9] and kanten_geschlossen(tri) == 0 and volumen(v, tri) > 0, "Platte 4×3 mit Magnet-Sockeln %s" % masse(v))
    # Anschliessbar (1.899.0): Kerben am Rand, Verbinder als eigene Datei
    pg.fill("[data-gf='magD']", "6,2"); pg.press("[data-gf='magD']", "Enter")
    pg.click("[data-gf='anschluss']"); pg.wait_for_timeout(400)
    pruefe("4 an der Seite mit 4" in pg.inner_text("[data-gf-verbinder]"), "Klammern je Stoss: " + pg.inner_text("[data-gf-verbinder]"))
    name, v2, tri2 = lade_stl(pg)
    pruefe(kanten_geschlossen(tri2) == 0 and volumen(v2, tri2) > 0 and masse(v2) == masse(v), "anschliessbar geschlossen %s" % masse(v2))
    with pg.expect_download() as d: pg.click("[data-gf-export='verbinder']")
    vv, tv = lies_stl(d.value.path())
    pruefe(d.value.suggested_filename == "gridfinity-klammer.stl" and masse(vv) == [4.3, 3.67, 19.6], "Klammer %s %s" % (d.value.suggested_filename, masse(vv)))
    pg.screenshot(path=BILD + "/gf-platte.png")
    pg.reload(); pg.wait_for_selector("[data-gf-3d] canvas", timeout=30000)
    pruefe(pg.locator("[data-gf-art='platte'].aktiv").count() == 1, "nach Neuladen wieder bei der Grundplatte")
    # Alles auf einen Bildschirm (1.923.0): die Seite rollt nicht, nur die Einstellungen für sich
    for art in ["box", "platte", "schublade"]:
        pg.click("[data-gf-art='%s']" % art); pg.wait_for_timeout(400)
        h = pg.evaluate("() => [document.documentElement.scrollHeight, innerHeight]")
        pruefe(h[0] <= h[1] + 1, "%s passt auf den Bildschirm %s" % (art, h))
    pruefe(not pf, "keine Fehler auf der Seite: %s" % pf)
    br.close()

    br, pg, pf = start(p, "admin", 390, 844)
    pg.evaluate("location.hash='#/gridfinity'"); pg.wait_for_selector("[data-gf-3d] canvas", timeout=30000); pg.wait_for_timeout(500)
    breit = pg.evaluate("() => document.documentElement.scrollWidth")
    pruefe(breit <= 390, "Handy: kein seitliches Rollen (%d)" % breit)
    pg.screenshot(path=BILD + "/gf-handy.png", full_page=True)
    br.close()

print("Fehler:", ", ".join(fehler) if fehler else "keine")
