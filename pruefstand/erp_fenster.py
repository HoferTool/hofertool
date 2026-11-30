# HOFER-ERP im eigenen Fenster (1.971.0, Wunsch Patrick 30. November 2026):
# Menüpunkt öffnet am Computer #/erp/fenster als eigenes Browserfenster ohne
# Kopf und Menü; Escape führt dort nicht zur Startseite.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    # Das neue Fenster braucht dieselbe nachgebildete Datenbank
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.context.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.context.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/dashboard"); pg.wait_for_selector("[data-nav='erp']")
    with pg.context.expect_page() as neu:
        pg.click("[data-nav='erp']")
    w = neu.value; w.wait_for_load_state("domcontentloaded")
    pruefe("#/erp/fenster" in w.url, "eigenes Fenster mit ERP: " + w.url)
    pruefe("#/erp" not in pg.url, "Hauptfenster bleibt, wo es war: " + pg.url)
    w.wait_for_selector("[data-erp-held]", timeout=10000)
    pruefe(w.evaluate("document.body.classList.contains('pw-vollbild')"), "ohne Kopf und Menü")
    # 1.971.2: die Seite nutzt die ganze Breite (vorher machte die Klasse erp-fenster den body 760px schmal)
    w.set_viewport_size({"width": 1600, "height": 900}); w.wait_for_timeout(300)
    br_ = w.evaluate("Math.round(document.querySelector('.erp').getBoundingClientRect().width)")
    pruefe(br_ > 1400, "ERP nutzt die ganze Breite: %d" % br_)
    pruefe(w.locator(".nav").is_hidden(), "Menü ausgeblendet")
    sicht = w.evaluate("[...document.querySelectorAll('[class*=todo]')].filter(e => e.offsetParent !== null).length")
    pruefe(sicht == 0, "keine Todos sichtbar (%d)" % sicht)
    w.keyboard.press("Escape"); w.wait_for_timeout(400)
    pruefe("#/erp/fenster" in w.url, "Escape bleibt im ERP")
    pruefe("HOFER-ERP" in w.title(), "Fenstertitel: " + w.title())
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
