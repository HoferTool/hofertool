# Fenster ohne Änderung schliessen fragt nicht nach Speichern (1.988.1,
# Wunsch Patrick 1. Dezember 2026: „wenn ein fenster geschlossen wird, obwohl
# nichts geändert wurde, warum fragt es dann nach speichern oder verwerfen?“)
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("ARTFELD = []")[0]); ARTFELD = []
SAAT += """
TEST.daten.erp_partner[0].daten = { adresse: { strasse: 'Weg 1', plz: '4573', ort: 'Lohn' }, zahlung: 30, notiz: null };
TEST.daten.erp_artikel[0].preis = 1.5; TEST.daten.erp_artikel[0].daten = { kunden_nr: null, staffeln: [{ ab: 100, preis: 1.2 }] };
"""
def frage_da(pg):
    pg.wait_for_timeout(400)
    return pg.locator(".dialog:has-text('Nicht gespeichert')").count() > 0
def zu(pg, wie):
    if wie == "esc": pg.keyboard.press("Escape")
    else: pg.locator(".gf").last.locator(".gf-zu").click()
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-reiter='stamm']")
    for stamm, zeile, sel in [("artikel", "a1", "[data-erp-artfenster]"), ("artikel", "a0", "[data-erp-artfenster]"),
                              ("kunde", "k1", ".gf"), ("lieferant", "l1", ".gf")]:
        for wie in ["x", "esc"]:
            pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(200)
            pg.click("[data-erp-stamm='%s']" % stamm); pg.wait_for_timeout(300)
            pg.locator("[data-erp-zeile='%s']" % zeile).first.click(); pg.wait_for_selector(sel); pg.wait_for_timeout(1500)
            zu(pg, wie)
            d = frage_da(pg)
            pruefe(not d, "%s %s ohne Änderung schliessen (%s): keine Frage" % (stamm, zeile, wie))
            if d: pg.locator(".dialog-huelle [data-verwerfen], .dialog-huelle [data-ja]").first.click(); pg.wait_for_timeout(300)
            pruefe(pg.locator(".gf").count() == 0, "Fenster zu")
    # Beleg: Auftrag anlegen, wieder öffnen, Bearbeiten, ohne Änderung schliessen
    neuer_beleg(pg, "auftrag", "k1", "10007-0589", "100", "1.5")
    while pg.locator(".gf").count(): pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    for wie in ["x", "esc"]:
        pg.locator("[data-erp-zeile]").first.click(); pg.wait_for_selector("[data-erp-bearbeiten]")
        pg.click("[data-erp-bearbeiten]"); pg.wait_for_timeout(1000)
        zu(pg, wie); d = frage_da(pg)
        pruefe(not d, "Beleg im Bearbeiten ohne Änderung schliessen (%s): keine Frage" % wie)
        if d: pg.locator("[data-verwerfen]").first.click(); pg.wait_for_timeout(300)
        while pg.locator(".gf").count(): pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    # Mit Änderung fragt es weiterhin
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(200)
    pg.click("[data-erp-stamm='kunde']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='k1']").first.click(); pg.wait_for_selector(".gf"); pg.wait_for_timeout(800)
    pg.locator(".gf input[data-erp-feld]").first.fill("geändert"); zu(pg, "x")
    pruefe(frage_da(pg), "mit Änderung fragt es")
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
