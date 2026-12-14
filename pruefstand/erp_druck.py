# Formulardruck mit Vorschau und Druckeinstellungen (1.972.0, Wunsch Patrick
# 30. November 2026): je Formular Drucker, Fach, Kopien und Vorschau, für alle,
# je ERP-Gruppe oder je Person. „Drucken“ zeigt die Seitenbilder, „Drucken auf …“
# legt sie als JPG über den Pool-Rechner auf den Drucker (druckauftraege, Fach in
# „blatt“), ohne Vorschau gleich. Erfundene Musterdaten wie formulare_gewatec.py.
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

    # Ohne Einstellung: Vorschau mit Hinweis, kein Tab
    beleg("rechnung", "re1")
    n0 = len(pg.context.pages)
    oben().locator("[data-erp-drucken]").click()
    try: pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    except Exception:
        print("DEBUG", pg.locator("[data-erp-vorschau]").all_inner_texts(), PFL, pg.locator(".meldung, #meldung").all_inner_texts()); raise
    v = pg.locator("[data-erp-vorschau]")
    pruefe(len(pg.context.pages) == n0, "Drucken öffnet keinen Tab mehr")
    pruefe(v.locator(".erp-vorschau__hinweis").count() == 1 and v.locator("[data-erp-vorschau-drucken]").count() == 0, "ohne Drucker: Hinweis, nur Druckfenster des Geräts")
    pruefe(v.locator("[data-erp-vorschau-seiten]").get_attribute("data-erp-vorschau-seiten") == "1", "Rechnung: eine Seite in der Vorschau")
    gr = pg.evaluate("(() => { const i = document.querySelector('.erp-vorschau__seite'); return [i.naturalWidth, i.naturalHeight]; })()")
    pruefe(abs(gr[0] - 1985) <= 2 and abs(gr[1] - 2808) <= 2, "Seitenbild A4 mit 240 dpi: %s" % gr)
    pruefe(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Vorschau ohne seitliches Rollen")
    v.locator("[data-nein]").click(); pg.wait_for_timeout(300)
    zu()

    # Einstellungsfenster: Standard Rechnung auf Büro, Fach 2, 2 Kopien
    pg.click("[data-erp-druckeinst-knopf]"); pg.wait_for_selector("[data-erp-druckeinst] [data-erp-druckeinst-form='re']")
    f = pg.locator("[data-erp-druckeinst]")
    z = f.locator("[data-erp-druckeinst-form='re']")
    pruefe(z.locator("[data-feld='drucker'] option").count() == 4, "Druckerliste vom Pool-Rechner")
    # Seit 1.1232.0 startet das Fenster auf der eigenen Person, „Alle“ nur bewusst
    pruefe(f.locator("[data-erp-druckeinst-fuer]").input_value().startswith("p:"), "Fenster startet auf der eigenen Person")
    f.locator("[data-erp-druckeinst-fuer]").select_option("standard")
    z.locator("[data-feld='drucker']").select_option(BUERO)
    z.locator("[data-feld='fach']").select_option("Fach 2")
    z.locator("[data-feld='kopien']").fill("2")
    # Gruppe Spedition: Lieferschein ohne Vorschau auf Spedition
    f.locator("[data-erp-druckeinst-fuer]").select_option("g:g1")
    zl = f.locator("[data-erp-druckeinst-form='ls']")
    zl.locator("[data-feld='drucker']").select_option(SPED)
    zl.locator("[data-feld='vorschau']").select_option("nein")
    f.locator("[data-erp-druckeinst-speichern]").click(); pg.wait_for_timeout(400)
    pruefe(pg.locator(".dialog-huelle", has_text="Für alle speichern").count() == 1, "„Alle“ geändert: fragt einmal nach")
    pg.locator(".dialog-huelle").last.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    e = pg.evaluate("JSON.parse((TEST.daten.app_config.find(x => x.schluessel === 'erp_druck') || {}).wert || '{}')")
    pruefe(e.get("standard", {}).get("re") == {"drucker": BUERO, "fach": "Fach 2", "kopien": 2}, "Standard gespeichert: %s" % e.get("standard"))
    pruefe(e.get("gruppen", {}).get("g1", {}).get("ls") == {"drucker": SPED, "vorschau": False}, "Gruppe gespeichert: %s" % e.get("gruppen"))
    pruefe(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), "Einstellungen ohne seitliches Rollen")
    f.locator("[data-nein]").click(); pg.wait_for_timeout(300)

    # Rechnung mit Vorschau auf den Büro-Drucker
    beleg("rechnung", "re1")
    oben().locator("[data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    k = pg.locator("[data-erp-vorschau-drucken]")
    pruefe("Buero, Fach 2" in k.inner_text() and pg.locator("[data-erp-vorschau-kopien]").input_value() == "2", "Vorschau: Drucken auf Buero, Fach 2, 2 Kopien")
    k.click(); pg.wait_for_timeout(1500)
    a = auftraege()
    pruefe(len(a) == 1 and a[0]["drucker"] == BUERO and a[0]["blatt"] == "Fach 2" and a[0]["kopien"] == 2 and a[0].get("a4") is True and a[0]["art"] == "bilder" and a[0]["seiten"] == 1,
           "Druckauftrag mit Drucker, Fach, Kopien: %s" % [{k2: x.get(k2) for k2 in ["drucker", "blatt", "kopien", "a4", "seiten"]} for x in a])
    pruefe(pg.locator("[data-erp-vorschau]").count() == 0, "Vorschau geht nach dem Senden zu")
    zu()

    # Lange Rechnung: mehrere Seiten
    beleg("rechnung", "re2")
    oben().locator("[data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    n = int(pg.locator("[data-erp-vorschau-seiten]").get_attribute("data-erp-vorschau-seiten"))
    pruefe(n >= 2, "lange Rechnung: %d Seiten" % n)
    if os.environ.get("DRUCK_BILDER"):
        import base64
        for i, d in enumerate(pg.evaluate("Promise.all([...document.querySelectorAll('.erp-vorschau__seite')].map(i => fetch(i.src).then(r => r.blob()).then(b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }))))")):
            open(os.environ["DRUCK_BILDER"] + "/seite%d.jpg" % (i + 1), "wb").write(base64.b64decode(d.split(",")[1]))
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    zu()

    # Person in Gruppe Spedition: Lieferschein geht ohne Vorschau gleich auf Spedition
    # Neu laden mit der Person in der Gruppe (die Testdaten fangen dabei neu an)
    e_json = pg.evaluate("(TEST.daten.app_config.find(x => x.schluessel === 'erp_druck') || {}).wert")
    body2 = body.replace("einstellungen = { erpSehen: true,", "einstellungen = { erpGruppe: 'g1', erpSehen: true,") + ";\nTEST.daten.app_config.push({ schluessel: 'erp_druck', wert: %s });" % __import__("json").dumps(e_json)
    pg.unroute("**/cdn.jsdelivr.net/**")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body2))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    gruppe = pg.evaluate("TEST.daten.profiles.find(x => x.id === 'u1').einstellungen.erpGruppe")
    beleg("lieferschein", "ls1")
    oben().locator("[data-erp-drucken]").click()
    # Seit den Beilagen (1.974.0) fragt der Lieferschein zuerst nach Beilagen
    try: pg.locator("[data-erp-beilagen-drucken]").click(timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(4000)
    a = auftraege()
    pruefe(pg.locator("[data-erp-vorschau]").count() == 0 and len(a) >= 1 and a[-1]["drucker"] == SPED and a[-1]["kopien"] == 1,
           "Gruppe: Lieferschein ohne Vorschau auf Spedition (%s): %s" % (gruppe, [x["drucker"] for x in a]))
    zu()
    # Knopf „Vorschau“ (seit 1.1227.0): zeigt den Lieferschein trotz „Vorschau nein“, druckt nichts
    vorher = len(auftraege())
    beleg("lieferschein", "ls1")
    oben().locator("[data-erp-vorschau-knopf]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pg.wait_for_timeout(1500)
    pruefe(len(auftraege()) == vorher and pg.locator("[data-erp-beilagen-drucken]").count() == 0, "Vorschau-Knopf: Vorschau offen, kein Druckauftrag")
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    # Danach druckt „Drucken“ wieder direkt (der Schalter gilt nur einmal)
    oben().locator("[data-erp-drucken]").click()
    try: pg.locator("[data-erp-beilagen-drucken]").click(timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(4000)
    pruefe(pg.locator("[data-erp-vorschau]").count() == 0 and len(auftraege()) == vorher + 1, "nach der Vorschau druckt Drucken wieder direkt")
    zu()
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
