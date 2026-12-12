# Artikelliste: Knopf „Neuer Index“ kompakt, Zeile nicht höher als der Text (1.1199.1, Patrick
# 12. Dezember 2026: „mach den button neue Index kleiner, damit die zeilen weniger hoch werden“).
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    for breite, hoehe in [(1920, 1000), (1024, 1366)]:
        pg.set_viewport_size({"width": breite, "height": hoehe})
        pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp", wait_until="domcontentloaded")
        pg.wait_for_selector("[data-erp-held]", timeout=15000); pg.wait_for_timeout(1200)
        pg.click("[data-erp-reiter='artikel']"); pg.wait_for_timeout(800)
        k = pg.locator(".erp-idx-knopf")
        pruefe(k.count() > 0, f"{breite}: Knopf da")
        if not k.count(): continue
        m = k.first.evaluate("""b => { const tr = b.closest('tr') || b.parentElement.parentElement;
          return { kh: b.getBoundingClientRect().height, zh: tr.getBoundingClientRect().height }; }""")
        pruefe(m["kh"] <= 24, f"{breite}: Knopf niedrig {m}")
        if breite > 1400: pruefe(m["zh"] <= 40, f"{breite}: Zeile niedrig {m}")  # schmal bricht der Text um
        if breite == 1920: pg.screenshot(path="/tmp/artikel_knopf.png", clip={"x": 0, "y": 0, "width": 1920, "height": 700})
        k.first.click(); pg.wait_for_timeout(700)
        pruefe(pg.get_by_text("Neuer Index für").count() > 0, f"{breite}: Klick öffnet Neuer Index")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    br.close()
pruefe(not pf, "keine Seitenfehler: %s" % pf[:3])
print("Fehler:", "keine" if not fehler else fehler)
