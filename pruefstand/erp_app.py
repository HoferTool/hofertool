# HOFER-ERP als eigene App (1.995.0, Wunsch Patrick 1. Dezember 2026: „können wir
# das hofer erp als eigene app machen? ich möchte es nicht im hofertool im reiter
# haben“). Vorher (1.971.0) eigenes Fenster #/erp/fenster. Eigene Adresse …/erp/
# mit eigenem Manifest und Symbol, ohne Kopf, Menü und Todos; im HoferTool kein
# Reiter mehr, alte Verweise führen in die ERP-App.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pruefe(pg.locator("[data-nav='erp']").count() == 0, "kein Menüpunkt HOFER-ERP im HoferTool")
    # Altes Lesezeichen #/erp führt in die eigene App
    pg.evaluate("location.hash='#/erp'")
    pg.wait_for_url("**/erp/#/erp", timeout=10000)
    pg.wait_for_selector("[data-erp-held]", timeout=15000)
    pruefe("/erp/" in pg.url, "#/erp führt zur ERP-App: " + pg.url)
    pruefe(pg.evaluate("document.querySelector('link[rel=manifest]').href").endswith("/erp/app.webmanifest"), "eigenes Manifest")
    pruefe(pg.evaluate("document.querySelector('link[rel=apple-touch-icon]').href").endswith("/erp/icon-192.png"), "eigenes Symbol")
    pruefe(pg.title() == "HOFER-ERP", "Titel: " + pg.title())
    pruefe(pg.evaluate("document.body.classList.contains('pw-vollbild')"), "ohne Kopf und Menü")
    pg.set_viewport_size({"width": 1600, "height": 900}); pg.wait_for_timeout(300)
    b = pg.evaluate("Math.round(document.querySelector('.erp').getBoundingClientRect().width)")
    pruefe(b > 1400, "ERP nutzt die ganze Breite: %d" % b)
    pruefe(pg.locator(".nav").is_hidden(), "Menü ausgeblendet")
    sicht = pg.evaluate("[...document.querySelectorAll('[class*=todo]')].filter(e => e.offsetParent !== null).length")
    pruefe(sicht == 0, "keine Todos sichtbar (%d)" % sicht)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    pg.evaluate("document.activeElement && document.activeElement.blur()")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pruefe(pg.url.endswith("/erp/#/erp"), "Escape bleibt im ERP: " + pg.url)
    pruefe(pg.locator(".erp > .reiter .reiter__knopf.aktiv").first.get_attribute("data-erp-reiter") != "auftrag", "Escape geht einen Reiter zurück")
    for _ in range(5):
        if "aktiv" in pg.locator(".erp > .reiter .reiter__knopf").first.get_attribute("class"): break
        pg.evaluate("document.activeElement && document.activeElement.blur()")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.evaluate("document.activeElement && document.activeElement.blur()")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pruefe(pg.locator(".dialog-huelle").count() >= 1, "zuoberst fragt Escape nach dem Abmelden")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    # Andere Seiten gibt es in der ERP-App nicht
    pg.evaluate("location.hash='#/planwand'"); pg.wait_for_timeout(800)
    pruefe(pg.url.endswith("#/erp") and pg.locator("[data-erp-held]").count() == 1, "andere Seite führt zurück ins ERP: " + pg.url)
    # Stammdaten → „Zur Kalkulation“ wechselt den Reiter
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='betriebsmittel']")
    k = pg.locator("a:has-text('Zur Kalkulation')"); k.first.wait_for(timeout=8000)
    if True:
        k.first.click(); pg.wait_for_timeout(400)
        pruefe(pg.locator("[data-erp-reiter='kalk'].aktiv").count() == 1, "Zur Kalkulation öffnet den Reiter Kalkulation")
        pruefe(pg.url.endswith("/erp/#/erp"), "bleibt in der ERP-App: " + pg.url)
    br.close()

    # Alter Verweis auf die Kalkulation öffnet in der ERP-App den Reiter Kalkulation
    br, pg, pf = start(p, True)
    pg.evaluate("location.hash='#/kalkulation'")
    pg.wait_for_url("**/erp/**", timeout=10000)
    pg.wait_for_selector("[data-erp-reiter='kalk']", timeout=15000)
    pruefe(pg.locator("[data-erp-reiter='kalk'].aktiv").count() == 1, "#/kalkulation öffnet ERP-App im Reiter Kalkulation")
    pruefe(pg.url.endswith("/erp/#/erp"), "Adresse danach wieder #/erp: " + pg.url)
    br.close()
pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
print("Fehler:", "keine" if not fehler else fehler)
