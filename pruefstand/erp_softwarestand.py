# HOFER-ERP Kopf zeigt unter „System online“ Softwarestand und Bauzeit (1.1157.0,
# Patrick 9. Dezember 2026).
import os, re; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.set_viewport_size({"width": 1400, "height": 900})
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-softwarestand]", timeout=8000)
    t = pg.inner_text("[data-erp-softwarestand]")
    ver = re.search(r'APP_VERSION = "([^"]+)"', open("../src/alt/app.js", encoding="utf-8").read()).group(1)
    pruefe(ver in t, "Version steht da: " + t)
    pruefe(re.search(r"\d\d\.\d\d\.\d{4} \d\d:\d\d", t) is not None, "Datum und Zeit stehen da: " + t)
    pg.screenshot(path="/tmp/erp-stand.png", clip={"x": 900, "y": 0, "width": 500, "height": 260})
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
