# ERP-Artikel aus dem Auftragsfenster der Planwand (1.1063.0, Wunsch Patrick 4. Dezember 2026:
# „ob ich in hoco Nr. springe, oder direkt in den erp artikel“). Die Adresse
# …/erp/#/erp/artikel/<HOCO Nr.> öffnet den Reiter Artikel und das Artikelfenster.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp/artikel/10007-0589", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-held]", timeout=15000); pg.wait_for_timeout(1500)
    pruefe(pg.url.endswith("/erp/#/erp"), "Adresse danach wieder #/erp: " + pg.url)
    akt = pg.locator(".erp-kacheln .erp-kachel.aktiv").first.get_attribute("data-erp-reiter")
    pruefe(akt == "artikel", "Reiter Artikel: %s" % akt)
    txt = pg.locator(".dialog-huelle").last.inner_text() if pg.locator(".dialog-huelle").count() else ""
    pruefe("10007-0589" in txt, "Artikelfenster offen: " + txt[:80].replace("\n", " "))
    # Neuster Index (B) statt A
    pruefe(pg.evaluate("[...document.querySelectorAll('.dialog-huelle input')].some(i => i.value === 'B')"), "neuster Index B")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    # Bereits offene ERP-App: neue Adresse per hashchange; unbekannte Nummer meldet sich
    pg.evaluate("location.hash = '#/erp/artikel/99999-0000'"); pg.wait_for_timeout(800)
    pruefe("99999-0000" in pg.inner_text("body"), "Meldung ohne ERP-Artikel")
    # Start der installierten App über web+hofererp:artikel/<nr> (1.1066.1): kommt als ?start=…
    pg.goto(f"http://127.0.0.1:{PORT}/erp/?start=web%2Bhofererp%3Aartikel%252F10007-0589", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-held]", timeout=15000); pg.wait_for_timeout(1500)
    txt = pg.locator(".dialog-huelle").last.inner_text() if pg.locator(".dialog-huelle").count() else ""
    pruefe("10007-0589" in txt, "App-Start mit ?start öffnet den Artikel")
    pruefe(pg.url.endswith("/erp/#/erp"), "Adresse danach sauber: " + pg.url)
    br.close()
pruefe(not pf, "keine Seitenfehler: %s" % pf[:3])
print("Fehler:", "keine" if not fehler else fehler)
