# HOFER-ERP: Hauptreiter als Kacheln mit Zeichen, alle in einer Linie, je Person ziehbar (1.1061.0, seit 1.1062.0 zwei Reihen)
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])

def eine_linie(pg, name):
    r = pg.evaluate("""() => { const k = [...document.querySelectorAll('.erp-kachel')];
      k.forEach(e => { const t = e.querySelector('.erp-kachel__titel'); if (t && t.offsetParent && t.scrollWidth > t.clientWidth + 1) window.__abgeschnitten = (window.__abgeschnitten || 0) + 1; });
      const ys = new Set(k.map(e => e.offsetTop));  // offsetTop: die aktive Kachel ist angehoben (1.1160.0)
      return { n: k.length, linien: ys.size, breit: document.documentElement.scrollWidth - innerWidth,
        rechts: Math.max(...k.map(e => e.getBoundingClientRect().right)) - innerWidth }; }""")
    pruefe(r["n"] >= 10 and r["linien"] == 2, "%s: %d Kacheln in %d Reihen" % (name, r["n"], r["linien"]))
    pruefe(not pg.evaluate("window.__abgeschnitten"), "%s: keine Namen abgeschnitten" % name)
    pruefe(r["breit"] <= 1 and r["rechts"] <= 1, "%s: kein seitliches Rollen (%s)" % (name, r))

with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.evaluate("location.hash='#/erp'")
    pg.wait_for_url("**/erp/#/erp", timeout=10000)
    pg.wait_for_selector(".erp-kachel", timeout=15000); pg.wait_for_timeout(500)
    pruefe(pg.locator(".erp-kachel .erp-kachel__zeichen").count() == pg.locator(".erp-kachel").count(), "jede Kachel hat ein Zeichen")
    for name, b, h in [("PC", 1440, 900), ("iPad quer", 1180, 820), ("iPad hoch", 820, 1180), ("Handy", 390, 844)]:
        pg.set_viewport_size({"width": b, "height": h}); pg.wait_for_timeout(300)
        eine_linie(pg, name)
        pg.screenshot(path="/tmp/erp-kacheln-%s.png" % name.replace(" ", "-"), clip={"x": 0, "y": 0, "width": b, "height": min(h, 420)})
    pruefe(pg.locator(".erp-kacheln__name").is_visible(), "Handy: Name des offenen Reiters sichtbar")
    pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(300)
    # Antippen wechselt
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-erp-reiter='auftrag'].aktiv").count() == 1, "Antippen öffnet Aufträge")
    # Ziehen: Statistik ganz nach vorne
    ids = lambda: pg.evaluate("[...document.querySelectorAll('.erp-kachel')].map(e => e.dataset.erpReiter)")
    vorher = ids()
    q = pg.locator("[data-erp-reiter='statistik']").bounding_box(); z = pg.locator(".erp-kachel").first.bounding_box()
    pg.mouse.move(q["x"] + q["width"]/2, q["y"] + q["height"]/2); pg.mouse.down()
    for i in range(1, 16):
        pg.mouse.move(q["x"] + q["width"]/2 + (z["x"] + 5 - q["x"] - q["width"]/2) * i / 15, q["y"] + q["height"]/2 + (z["y"] - q["y"]) * i / 15); pg.wait_for_timeout(20)
    pg.mouse.up(); pg.wait_for_timeout(400)
    nachher = ids()
    erwartet = vorher[:]; i = erwartet.index("statistik"); erwartet[0], erwartet[i] = "statistik", vorher[0]
    pruefe(nachher == erwartet, "Ziehen tauscht nur die zwei Kacheln: %s" % nachher)
    pruefe(pg.locator("[data-erp-reiter='auftrag'].aktiv").count() == 1, "Ziehen wechselt den Reiter nicht")
    gesp = pg.evaluate("(window.TEST && TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen") or {}
    pruefe(str(gesp.get("erpReiterReihe", "")).startswith("statistik,"), "Reihenfolge je Person gespeichert: %s" % gesp.get("erpReiterReihe"))
    # Escape geht auf die erste Kachel zurück
    pg.evaluate("document.activeElement && document.activeElement.blur()")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-erp-reiter='statistik'].aktiv").count() == 1, "Escape geht auf die erste Kachel")
    # 1.1160.0: nicht aktive Kacheln normal (nicht blass), aktive deutlich hervorgehoben
    pg.mouse.move(5, 880); pg.wait_for_timeout(300)
    op = lambda sel: float(pg.evaluate("getComputedStyle(document.querySelector(%r)).opacity" % sel))
    pruefe(op(".erp-kachel.aktiv") == 1, "aktive Kachel voll sichtbar")
    pruefe(op(".erp-kachel:not(.aktiv)") == 1, "nicht aktive Kacheln nicht blass: %s" % op(".erp-kachel:not(.aktiv)"))
    stil = lambda sel, w: pg.evaluate("getComputedStyle(document.querySelector(%r))[%r]" % (sel, w))
    pruefe("255, 200, 61" not in stil(".erp-kachel.aktiv", "boxShadow") and "47, 143, 255" in stil(".erp-kachel.aktiv", "boxShadow"), "aktive Kachel blau hervorgehoben, ohne gelben Balken")
    pruefe(stil(".erp-kachel.aktiv", "transform") != "none", "aktive Kachel angehoben")
    pg.screenshot(path="/tmp/erp-kacheln-hell.png", clip={"x": 0, "y": 0, "width": 1440, "height": 420})
    # Dunkler Modus
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(200)
    pruefe(op(".erp-kachel:not(.aktiv)") == 1, "dunkel: nicht aktive Kacheln nicht blass")
    pruefe("124, 196, 255" in stil(".erp-kachel.aktiv", "boxShadow"), "dunkel: aktive Kachel hervorgehoben")
    pg.screenshot(path="/tmp/erp-kacheln-dunkel.png", clip={"x": 0, "y": 0, "width": 1440, "height": 420})
    br.close()
pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
print("Fehler:", "keine" if not fehler else fehler)
