# Unterpositionen im Auftrag (1.1130.0, Wunsch Patrick 9. Dezember 2026): einmalige Werkzeugkosten
# kommen nur mit der ersten Rechnung, „pro gelieferte Einheit“ mit jeder. Anzeige und Bearbeiten im
# Auftrag. Erfundene Daten.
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
TEST.daten.erp_belege_gewatec = [
 { gw_key:'LS1', typ:'lieferschein', nr:'2026015420', datum:'2026-11-28', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:200, einheit:'Stk', preis:3.72, preis_pro:1, betrag:744, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'LS2', typ:'lieferschein', nr:'2026015421', datum:'2026-11-29', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:50, einheit:'Stk', preis:3.72, preis_pro:1, betrag:186, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } }];
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten = { ...((TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten || {}), sammel: false };
TEST.daten.erp_positionen.find(x => x.id === 'ap2').daten.unterpos = [
  { gw: '77', nr: 1, text: 'Werkzeugkosten einmalig', menge: 1, preis: 800, pe: 1, art: 'einmalig' },
  { nr: 2, text: 'Zuschlag Kleinmenge', menge: 1, preis: 0.1, pe: 1, art: 'einheit' }];
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    def zu():
        while pg.locator(".dialog [data-nein], .gf [data-nein]").count(): pg.locator(".dialog [data-nein], .gf [data-nein]").last.click(); pg.wait_for_timeout(200)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    def rechnung(nr):
        pg.evaluate("document.querySelector(\"[data-erp-reiter='rechnung']\").click()"); pg.wait_for_timeout(400)
        pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-gwlswahl]", timeout=10000)
        for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
        pg.locator("[data-erp-gwlswahl='%s'] input" % nr).check()
        n0 = pg.evaluate("TEST.daten.erp_belege.length")
        pg.locator(".dialog:has([data-erp-gwlswahl]) [data-erp-ja]").click(); pg.wait_for_timeout(1200)
        re_ = pg.evaluate("TEST.daten.erp_belege.slice(%d).filter(b => b.typ === 'rechnung')" % n0)
        rid = re_[0]["id"] if re_ else ""
        return pg.evaluate("TEST.daten.erp_positionen.filter(p => p.beleg_id === '%s').sort((a, b) => a.pos - b.pos).map(p => [p.menge, p.preis, p.artikel_id || null, (p.daten.up || {}).k || null])" % rid)
    r1 = rechnung("2026015420")
    pruefe(r1 == [[200, 3.72, "a2", None], [1, 800, None, "gw77"], [200, 0.1, None, "n2"]], "erste Rechnung: Teil, einmalige Werkzeugkosten, Zuschlag je Stk: %s" % r1)
    zu()
    r2 = rechnung("2026015421")
    pruefe(r2 == [[50, 3.72, "a2", None], [50, 0.1, None, "n2"]], "zweite Rechnung ohne Werkzeugkosten, Zuschlag für 50 Stk: %s" % r2)
    zu()
    # Auftrag ansehen: Unterpositionen mit „verrechnet“
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026000640"); pg.wait_for_timeout(400)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000640").first.click(); pg.wait_for_timeout(900)
    up = pg.locator("[data-erp-up]").first.inner_text() if pg.locator("[data-erp-up]").count() else ""
    pruefe("Werkzeugkosten einmalig" in up and "verrechnet (RE" in up and "pro gelieferte Einheit" in up, "Ansicht zeigt Unterpositionen: %r" % up[:200])
    # Bearbeiten: neue Unterposition an Pos. 10 (ap1), speichern
    pg.locator("[data-erp-bearbeiten]").last.click(); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-erp-up-edit-zeile]").count() == 2, "Bearbeiten zeigt beide Unterpositionen")
    pg.locator("[data-erp-pos-id='ap1'] [data-erp-up-neu]").click(); pg.wait_for_timeout(300)
    z = pg.locator("[data-erp-pos-id='ap1'] [data-erp-up-edit-zeile]")
    pruefe(z.count() == 1, "neue Unterposition erscheint")
    z.locator("input").nth(2).fill("450"); pg.wait_for_timeout(100)
    pg.locator("[data-erp-speichern]").last.click(); pg.wait_for_timeout(1500)
    u = pg.evaluate("TEST.daten.erp_positionen.find(p => p.id === 'ap1').daten.unterpos")
    pruefe(isinstance(u, list) and len(u) == 1 and u[0].get("art") == "einmalig" and float(u[0].get("preis") or 0) == 450, "gespeichert: %s" % u)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
