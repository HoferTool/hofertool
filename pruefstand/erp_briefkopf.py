# Briefkopf wählbar (1.1225.0, Wunsch Patrick 14. Dezember 2026: „bei allen drucken
# in den druckeinstellungen wählen können, ob der briefkopf gedruckt wird“):
# Druckeinstellungen je Formular „Briefkopf ja/nein“, die Vorschau zeigt und druckt
# danach und kann es für einen Druck umschalten. Erfundene Musterdaten wie erp_druck.py.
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
// Lange Rechnung für mehrere Seiten
TEST.daten.erp_belege.push({ id: 're2', typ: 'rechnung', nr: '2026009601', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: { zahlung: 'b2' } });
for (let i = 1; i <= 45; i++) TEST.daten.erp_positionen.push({ id: 'rl' + i, beleg_id: 're2', pos: i * 10, artikel_id: 'a2', menge: 10 * i, einheit: 'Stk', preis: 3.5, text: 'Muster-Zeile ' + i, daten: { pe: 1 } });
TEST.daten.app_config.push({ schluessel: 'druck_status', wert: JSON.stringify({ gesehen: new Date().toISOString(), rechner: 'PC-PROBE',
  drucker: ['\\\\\\\\srv\\\\Buero', '\\\\\\\\srv\\\\Spedition'], standard: '\\\\\\\\srv\\\\Buero', excel: false,
  faecher: { '\\\\\\\\srv\\\\Buero': ['Automatisch', 'Fach 1', 'Fach 2'], '\\\\\\\\srv\\\\Spedition': ['Fach 1'] } }) });
TEST.daten.app_config.push({ schluessel: 'erp_gruppen', wert: JSON.stringify([{ id: 'g1', name: 'Spedition', rechte: {} }]) });
TEST.daten.druckauftraege = [];
"""
BUERO = "\\\\srv\\Buero"; SPED = "\\\\srv\\Spedition"

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    oben = lambda: pg.locator("[data-erp-beleg]").last
    auftraege = lambda: pg.evaluate("TEST.daten.druckauftraege")
    def beleg(reiter, bid):
        pg.click("[data-erp-reiter='%s']" % reiter); pg.wait_for_timeout(300)
        pg.locator("[data-erp-zeile='%s']" % bid).click(); oben().wait_for()
    def zu():
        while pg.locator("[data-erp-beleg]").count(): pg.locator("[data-erp-beleg] [data-nein]").last.click(); pg.wait_for_timeout(200)

    blau = lambda: pg.evaluate("""(() => { const i = document.querySelector('.erp-vorschau__seite'); const c = document.createElement('canvas');
      c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0);
      const d = g.getImageData(1000, 80, 1, 1).data; return d[2] > 100 && d[0] < 60; })()""")
    def vorschau():
        beleg("rechnung", "re1")
        oben().locator("[data-erp-drucken]").click()
        pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000); pg.wait_for_timeout(300)
        return pg.locator("[data-erp-vorschau]")

    # Ohne Einstellung: Briefkopf da
    v = vorschau()
    pruefe(v.locator("[data-erp-vorschau-briefkopf]").is_checked(), "Vorschau: Häkchen Briefkopf gesetzt")
    pruefe(blau(), "Vorschau: blauer Briefkopf auf der Seite")
    pruefe("data-ohne-briefkopf" not in pg.evaluate("TEST.letztesFormular"), "Formular mit Briefkopf")
    v.locator("[data-nein]").click(); pg.wait_for_timeout(300); zu()

    # Einstellung: Rechnung ohne Briefkopf
    pg.click("[data-erp-druckeinst-knopf]"); pg.wait_for_selector("[data-erp-druckeinst] [data-erp-druckeinst-form='re']")
    f = pg.locator("[data-erp-druckeinst]")
    pruefe(f.locator("th", has_text="Briefkopf").count() == 1, "Druckeinstellungen: Spalte Briefkopf")
    f.locator("[data-erp-druckeinst-fuer]").select_option("standard")
    f.locator("[data-erp-druckeinst-form='re'] [data-feld='briefkopf']").select_option("nein")
    f.locator("[data-erp-druckeinst-speichern]").click(); pg.wait_for_timeout(400)
    pg.locator(".dialog-huelle").last.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    e = pg.evaluate("JSON.parse((TEST.daten.app_config.find(x => x.schluessel === 'erp_druck') || {}).wert || '{}')")
    pruefe(e.get("standard", {}).get("re") == {"briefkopf": False}, "gespeichert: %s" % e.get("standard"))
    pruefe(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Einstellungen ohne seitliches Rollen")
    f.locator("[data-nein]").click(); pg.wait_for_timeout(300)

    v = vorschau()
    pruefe(not v.locator("[data-erp-vorschau-briefkopf]").is_checked(), "Vorschau: Häkchen Briefkopf aus")
    pruefe(not blau(), "Vorschau: kein Briefkopf")
    pruefe("data-ohne-briefkopf" in pg.evaluate("TEST.letztesFormular"), "Formular ohne Briefkopf")
    v.locator("[data-erp-vorschau-briefkopf]").check()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000); pg.wait_for_timeout(500)
    pruefe(blau(), "Vorschau umgeschaltet: Briefkopf wieder da")
    v.locator("[data-nein]").click(); pg.wait_for_timeout(300); zu()

    # Person: wieder mit Briefkopf, obwohl der Standard nein sagt
    pg.click("[data-erp-druckeinst-knopf]"); pg.wait_for_selector("[data-erp-druckeinst] [data-erp-druckeinst-form='re']")
    f = pg.locator("[data-erp-druckeinst]")
    f.locator("[data-erp-druckeinst-fuer]").select_option("p:u1")
    f.locator("[data-erp-druckeinst-form='re'] [data-feld='briefkopf']").select_option("ja")
    f.locator("[data-erp-druckeinst-speichern]").click(); pg.wait_for_timeout(600)
    pruefe(pg.locator(".dialog-huelle", has_text="Für alle speichern").count() == 0, "nur für die Person: keine Nachfrage")
    e = pg.evaluate("JSON.parse((TEST.daten.app_config.find(x => x.schluessel === 'erp_druck') || {}).wert || '{}')")
    pruefe(e.get("personen", {}).get("u1", {}).get("re") == {"briefkopf": True} and e.get("standard", {}).get("re") == {"briefkopf": False}, "Person gespeichert, Standard unverändert: %s" % e)
    f.locator("[data-nein]").click(); pg.wait_for_timeout(300)
    v = vorschau()
    pruefe(v.locator("[data-erp-vorschau-briefkopf]").is_checked() and blau(), "Person vor Standard: mit Briefkopf")
    v.locator("[data-nein]").click(); pg.wait_for_timeout(300); zu()

    pruefe(not PFL, "keine Fehler auf der Seite: %s" % PFL[:3])
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
