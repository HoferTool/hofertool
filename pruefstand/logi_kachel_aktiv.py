# Aktive Logistik-Kachel deutlich markiert wie die ERP-Hauptkachel (1.1195.0, Patrick 12. Dezember 2026:
# „man soll auch bei den logistik kacheln deutlich sehen, welche aktiv ist, wie bei den hauptkacheln“).
# Prüft: aktive Kachel angehoben, heller Verlauf, weisser Rand; andere nicht; kein seitliches Rollen
# an PC, iPad und Handy, hell und dunkel. Bilder nach /tmp/logi-aktiv-*.png.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
STIL = """(sel) => { const k = document.querySelector(sel); const s = getComputedStyle(k);
  return { t: s.transform, bg: s.backgroundImage, rand: s.borderTopColor, breite: s.borderTopWidth }; }"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']")
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_selector("[data-logi-kachel='einlagern']")
    pg.click("[data-logi-kachel='einlagern']"); pg.wait_for_timeout(500)
    a = pg.evaluate(STIL, "[data-logi-kachel='einlagern']")
    n = pg.evaluate(STIL, "[data-logi-kachel='wbg']")
    pruefe("aktiv" in pg.get_attribute("[data-logi-kachel='einlagern']", "class"), "Kachel aktiv")
    pruefe(a["t"] != "none", "aktive Kachel angehoben: %s" % a["t"])
    pruefe("47, 143, 255" in a["bg"], "aktive Kachel heller Verlauf")
    pruefe(a["rand"] == "rgb(255, 255, 255)" and a["breite"] == "2px", "weisser Rand: %s" % a)
    pruefe(n["t"] == "none" and "47, 143, 255" not in n["bg"], "andere Kachel normal")
    for dunkel in (False, True):
        pg.evaluate("(d) => document.body.classList.toggle('dunkel', d)", dunkel)
        for name, b, h in (("pc", 1440, 900), ("ipad", 820, 1180), ("handy", 390, 844)):
            pg.set_viewport_size({"width": b, "height": h}); pg.wait_for_timeout(300)
            pg.locator(".logi-kacheln").scroll_into_view_if_needed()
            sw = pg.evaluate("document.documentElement.scrollWidth")
            pruefe(sw <= b, "%s ohne seitliches Rollen (%s > %s)" % (name, sw, b))
            pg.screenshot(path="/tmp/logi-aktiv-%s-%s.png" % (name, "dunkel" if dunkel else "hell"))
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
