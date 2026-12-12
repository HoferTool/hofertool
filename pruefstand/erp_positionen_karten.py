# Positionen in Belegen klar getrennt (1.1191.0, Wunsch Patrick 12. Dezember 2026): im Bearbeiten
# jede Position als Karte mit Kopf (Nummer, Artikel, Entfernen), in der Ansicht kräftigere Trennung.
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
    for name, vp in [("pc", {"width": 1440, "height": 900}), ("ipad", {"width": 820, "height": 1180})]:
      for dunkel in [False, True]:
        pg = br.new_context(viewport=vp).new_page()
        pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
        body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        if dunkel: pg.evaluate("document.body.classList.add('dunkel')")
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
        pg.locator("#inhalt input[type=search]").first.fill("2026000640"); pg.wait_for_timeout(400)
        pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000640").first.click(); pg.wait_for_timeout(900)
        pruefe(pg.locator("tr.erp-posreihe").count() >= 2, name + (" dunkel" if dunkel else "") + ": Ansicht mit getrennten Positionszeilen")
        if not dunkel and name == "pc": pg.screenshot(path="/tmp/pos-ansicht.png")
        pg.locator("[data-erp-bearbeiten]").last.click(); pg.wait_for_timeout(600)
        k = pg.locator(".erp-pos .erp-pos__kopf")
        pruefe(k.count() >= 2, "Karten mit Kopf: %d" % k.count())
        nr = k.first.locator(".erp-pos__nr").inner_text()
        pruefe(nr.startswith("Position"), "Kopf zeigt Nummer: %r" % nr)
        pruefe(k.first.locator("[data-erp-pos-weg]").count() == 1, "Entfernen im Kopf")
        rand = pg.evaluate("getComputedStyle(document.querySelector('.erp-liste .erp-pos')).borderLeftWidth")
        pruefe(rand == "5px", "Karte mit Rand links: " + rand)
        breit = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        pruefe(breit, name + ": kein seitliches Rollen")
        if dunkel: pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(200)
        pg.locator(".erp-pos").first.scroll_into_view_if_needed()
        pg.screenshot(path="/tmp/pos-%s-%s.png" % (name, "dunkel" if dunkel else "hell"))
        pg.context.close()
    br.close()

pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
