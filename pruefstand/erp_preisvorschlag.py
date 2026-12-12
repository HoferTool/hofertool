# Preisvorschläge im Auftrag (1.1197.0, Wunsch Patrick 12. Dezember 2026): Antippen des Preisfelds
# zeigt die bekannten Preise mit Mengen (Kalkulation, bisherige Aufträge, Gewatec); ohne eigenen
# Preis schlägt die Gesamtmenge der Fälligkeiten den Preis mit der nächstgelegenen Menge vor.
# Erfundene Daten.
import time, re, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.kalkulationen = [{ id: 'k9', nr: '1234', kunde: 'Muster', artikel: '10099-0594 Gehäuse', geaendert_am: '2026-10-01T08:00:00Z',
  vorschau: { mengen: [1000, 5000], preise: [4.1, 3.5], preis: 4.1, waehrung: 'CHF', pe: 1 }, daten: {} }];
TEST.daten.erp_belege_gewatec = [
 { gw_key:'AU1', typ:'auftrag', nr:'2025001111', datum:'2025-05-02', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'10099-0594',
   text:'Teil', menge:10000, einheit:'Stk', preis:3.2, preis_pro:1, betrag:32000, erledigt:true, charge:'', bezug:'', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'BE1', typ:'bestellung', nr:'2025009999', datum:'2025-06-02', partner_id:'l2', partner:'Finish Oberflächen AG', artikel_id:'a2', artikelcode:'10099-0594',
   text:'Teil', menge:20000, einheit:'Stk', preis:0.15, preis_pro:1, betrag:3000, erledigt:true, charge:'', bezug:'', ihre_nr:'', daten:{ pos:1 } }];
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for name, vp in [("pc", {"width": 1440, "height": 900}), ("handy", {"width": 390, "height": 844})]:
        pg = br.new_context(viewport=vp).new_page()
        pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
        body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        pg.click("[data-erp-reiter='auftrag']"); pg.click("[data-erp-neu='auftrag']")
        f = pg.locator("[data-erp-beleg]").last; f.wait_for()
        f.locator("select[data-erp-feld='partner_id']").select_option("k1")
        pruefe(f.locator("input[data-erp-feld='artikel']").count() == 1, "Auftrag neu: erste Position gleich offen (1.1198.0)")
        f.locator("input[data-erp-feld='artikel']").last.fill("10099-0594"); pg.wait_for_timeout(300)
        preis = f.locator("input[data-erp-feld='preis']").last
        z = f.locator("[data-erp-lp-zeile]")
        z.nth(0).locator("input[data-erp-feld='menge']").fill("900"); pg.wait_for_timeout(500)
        h = f.locator("[data-erp-pv-hinweis]")
        pruefe(preis.input_value() == "", name + ": Vorschlag nicht ins Feld geschrieben (1.1197.2): %r" % preis.input_value())
        pruefe(h.count() == 1 and "4.10" in h.inner_text() and "Kalkulation 1234" in h.inner_text(), "900 Stk → Info zeigt Kalkulation 1'000 Stk 4.10: %r" % (h.inner_text() if h.count() else ""))
        z.nth(0).locator("input[data-erp-feld='menge']").fill("6000")
        f.locator("[data-erp-lp-neu]").click(); pg.wait_for_timeout(100)
        z.nth(1).locator("input[data-erp-feld='menge']").fill("2000"); pg.wait_for_timeout(500)
        pruefe(preis.input_value() == "" and "3.20" in h.inner_text(), "Gesamtmenge 8'000 → Info Gewatec-Auftrag 10'000 Stk 3.20: %r" % h.inner_text())
        h.click(); pg.wait_for_timeout(300)
        pruefe(preis.input_value() == "3.2" and h.count() == 0, "Antippen der Info übernimmt 3.20, Info weg")
        # Liste beim Antippen
        preis.click(); pg.wait_for_timeout(300)
        l = f.locator("[data-erp-preisvorschlaege]")
        pruefe(l.count() == 1, "Liste erscheint beim Antippen")
        pruefe(l.locator("[data-erp-pv-zeile='kalk']").count() == 2, "zwei Staffeln aus der Kalkulation")
        pruefe(l.locator("[data-erp-pv-zeile='auftrag']").count() == 2, "bisheriger Auftrag und Gewatec-Auftrag: %d" % l.locator("[data-erp-pv-zeile='auftrag']").count())
        pruefe(l.locator(".erp-pv__zeile--passend").count() == 1 and "10'000" in l.locator(".erp-pv__zeile--passend").inner_text(), "passende Menge markiert")
        breit = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        pruefe(breit, name + ": kein seitliches Rollen")
        l.scroll_into_view_if_needed(); pg.screenshot(path="/tmp/pv-%s.png" % name)
        l.locator(".erp-pv__zeile", has_text="528").first.click(); pg.wait_for_timeout(300)
        pruefe(preis.input_value() == "3.72", "Wahl übernimmt 3.72: %r" % preis.input_value())
        pruefe(f.locator("[data-erp-preisvorschlaege]").count() == 0, "Liste zu nach Wahl")
        z.nth(1).locator("input[data-erp-feld='menge']").fill("200"); pg.wait_for_timeout(500)
        pruefe(preis.input_value() == "3.72", "gewählter Preis bleibt bei anderer Menge")
        preis.fill("5"); z.nth(1).locator("input[data-erp-feld='menge']").fill("20000"); pg.wait_for_timeout(500)
        pruefe(preis.input_value() == "5", "eingetippter Preis bleibt")
        preis.click(); pg.wait_for_timeout(200); pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        pruefe(f.locator("[data-erp-preisvorschlaege]").count() == 0 and pg.locator("[data-erp-beleg]").count() >= 1, "Escape schliesst nur die Liste")
        # Bestellung (seit 1.1198.0): nur bisherige Bestellungen, keine Verkaufspreise
        pg.on("dialog", lambda dl: dl.accept())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/start", wait_until="domcontentloaded"); pg.reload(wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        pg.click("[data-erp-reiter='bestellung']"); pg.click("[data-erp-neu='bestellung']")
        f = pg.locator("[data-erp-beleg]").last; f.wait_for()
        f.locator("select[data-erp-feld='partner_id']").select_option("l2")
        if f.locator("[data-erp-pos]").count() == 0: f.locator("[data-erp-neupos]").click()
        f.locator("input[data-erp-feld='artikel']").last.fill("10099-0594"); pg.wait_for_timeout(300)
        preis = f.locator("input[data-erp-feld='preis']").last
        f.locator("[data-erp-lp-zeile]").nth(0).locator("input[data-erp-feld='menge']").fill("15000"); pg.wait_for_timeout(500)
        h = f.locator("[data-erp-pv-hinweis]")
        pruefe(preis.input_value() == "" and h.count() == 1 and "0.15" in h.inner_text() and "Bestellung 2025009999" in h.inner_text(),
               name + ": Bestellung → Info mit bisheriger Bestellung 0.15: %r" % (h.inner_text() if h.count() else ""))
        preis.click(); pg.wait_for_timeout(300)
        l = f.locator("[data-erp-preisvorschlaege]")
        pruefe(l.count() == 1 and l.locator("[data-erp-pv-zeile='kalk']").count() == 0 and l.locator("[data-erp-pv-zeile='auftrag']").count() >= 1 and "Kalkulation" not in l.inner_text(),
               "Bestellung: Liste nur mit Bestellungen, ohne Kalkulation")
        pg.context.close()
    br.close()

pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
