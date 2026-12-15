# Planungshinweise im Artikel (1.1248.0, Wunsch Patrick 15. Dezember 2026): früher „Notiz“, jetzt Punkte
# wie die Vorschriften; bestehende Notiz wird Zeile für Zeile zu Punkten; neue Punkte sind „zuerst“.
# Wählt man den Artikel in einem Auftrag oder einer Kalkulation, geht ein Fenster auf, die neuen
# Punkte zuoberst und hervorgehoben zum einzeln Abhaken. Erfundene Daten.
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
TEST.daten.erp_artikel.find(x => x.id === 'a2').daten = { ...(TEST.daten.erp_artikel.find(x => x.id === 'a2').daten || {}), notiz: 'Alte Zeile eins\\n- Alte Zeile zwei' };
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    # Artikel öffnen
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(500)
    pg.locator("input[type=search]").first.fill("10099-0594"); pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile='a2']").click(); pg.wait_for_selector("[data-erp-artfenster]")
    g = pg.locator("[data-erp-artfenster]")
    ph = g.locator("[data-erp-vs-punkte='ph']")
    pruefe(ph.count() == 1 and "Planungshinweise" in ph.inner_text(), "Bereich heisst Planungshinweise")
    pruefe(g.locator("textarea[data-erp-feld='notiz'], textarea[name='notiz']").count() == 0, "kein Notiz-Textfeld mehr")
    werte = [ph.locator("[data-erp-vs-punkt='%d']" % i).input_value() for i in range(ph.locator("[data-erp-vs-punkt]").count())]
    pruefe(werte == ["Alte Zeile eins", "Alte Zeile zwei"], "bestehende Notiz als Punkte: %s" % werte)
    pruefe(g.locator("[data-ph-schild]").count() == 0, "bestehende ohne Schild zuerst")
    ph.locator("[data-erp-vs-neu]").click(); pg.wait_for_timeout(100)
    ph.locator("[data-erp-vs-punkt='2']").fill("Material beim Kunden anfragen")
    pruefe(g.locator("[data-ph-schild]").count() == 1, "neuer Punkt mit Schild zuerst")
    # Dateien je Punkt (1.1249.0)
    PNG = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
    ph.locator("[data-ph-datei-dazu='2']").set_input_files([{"name": "foto.png", "mimeType": "image/png", "buffer": PNG},
        {"name": "Plan.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4 test"}]); pg.wait_for_timeout(800)
    pruefe(ph.locator("[data-ph-datei]").count() == 2 and ph.locator(".ph-datei--bild img").count() == 1, "Punkt zeigt Bild und Datei")
    ph.locator("[data-ph-datei-dazu='0']").set_input_files([{"name": "weg.png", "mimeType": "image/png", "buffer": PNG}]); pg.wait_for_timeout(600)
    ph.locator("[data-erp-vs-punkt='0']").locator("xpath=..").locator("[data-ph-datei-weg='0']").click(); pg.wait_for_timeout(200)
    pruefe(ph.locator("[data-ph-datei]").count() == 2, "Datei entfernen")
    ph.locator("[data-erp-vs-neu]").click(); pg.wait_for_timeout(100)
    ph.locator("[data-erp-vs-punkt='3']").fill("Toleranz mit Kunde klären")
    g.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(1200)
    d = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'a2').daten")
    pk = d.get("planungshinweise", {}).get("punkte", [])
    pruefe(len(pk) == 4 and not pk[0].get("erst") and pk[2].get("erst") and pk[3].get("erst") and pk[2].get("hand_am"), "gespeichert, neuer Punkt zuerst: %s" % pk)
    pruefe(len(pk) == 4 and len(pk[2].get("dateien", [])) == 2 and not pk[0].get("dateien"), "Dateien im Punkt gespeichert")
    pruefe(d.get("notiz") == "Alte Zeile eins\nAlte Zeile zwei\nMaterial beim Kunden anfragen\nToleranz mit Kunde klären", "Notiz als Text nachgeführt")
    g.locator("[data-nein]").last.click(); pg.wait_for_timeout(300)
    for _ in range(3):
        if pg.locator(".dialog-huelle").count() == 0: break
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    # Auftrag: Artikel wählen → Fenster
    pg.click("[data-erp-reiter='auftrag']"); pg.click("[data-erp-neu='auftrag']")
    f = pg.locator("[data-erp-beleg]").last; f.wait_for()
    f.locator("input[data-erp-feld='partner_id']").click(); f.locator("[data-partner-id='k1']").click()
    f.locator("input[data-erp-feld='artikel']").last.fill("10099-0594"); pg.wait_for_timeout(800)
    fe = pg.locator("[data-ph-fenster]")
    pruefe(fe.count() == 1, "Auftrag: Fenster Planungshinweise geht auf")
    if fe.count():
        pg.screenshot(path="/tmp/ph-auftrag.png")
        erst = fe.locator("[data-ph-erst]")
        pruefe(erst.count() == 1 and "Material beim Kunden anfragen" in erst.inner_text(), "neuer Punkt zuoberst hervorgehoben")
        pruefe(fe.locator("[data-ph-bekannt] [data-ph-punkt]").count() == 2, "bekannte Punkte darunter")
        pruefe(erst.locator("[data-ph-datei]").count() == 2 and erst.locator(".ph-datei--bild img").count() == 1, "Fenster zeigt Dateien am Punkt")
        # 1.1258.0: jeder Punkt hat seinen eigenen Knopf und speichert sofort
        pruefe(fe.locator("[data-ph-ok='0']").count() == 1 and fe.locator("[data-ph-ok='0']").is_enabled(), "Knopf je Punkt")
        fe.locator("[data-ph-ok='0']").click(); pg.wait_for_timeout(800)
        pk = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'a2').daten.planungshinweise.punkte")
        pruefe(pk[2].get("kenntnis_am") and not pk[3].get("kenntnis_am") and len(pk) == 4, "nur dieser Punkt zur Kenntnis genommen")
        pruefe(fe.locator("[data-ph-erst]").count() == 1 and fe.locator("[data-ph-ok='1']").is_enabled() and fe.locator("[data-ph-ok='0']").count() == 0, "zweiter Punkt bleibt offen")
        pruefe("Später" in fe.locator("[data-ph-zu]").inner_text(), "Später solange einer offen")
        pg.screenshot(path="/tmp/ph-einzeln.png")
        fe.locator("[data-ph-ok='1']").click(); pg.wait_for_timeout(800)
        pk = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'a2').daten.planungshinweise.punkte")
        pruefe(pk[3].get("kenntnis_am"), "zweiter Punkt gespeichert")
        pruefe(fe.locator("[data-ph-erst]").count() == 0 and fe.locator("[data-ph-bekannt] [data-ph-punkt]").count() == 4, "Abschnitt zuerst weg, Punkte bei den bekannten")
        fe.locator("[data-ph-zu]").click(); pg.wait_for_timeout(300)
        pruefe(pg.locator("[data-ph-fenster]").count() == 0, "Fenster zu")
    # Kalkulation: Artikel wählen → Fenster ohne zuerst-Punkte
    # neue Seite mit dem gespeicherten Artikel (der Prüfstand vergisst die Daten beim Neuladen)
    stand = pg.evaluate("JSON.stringify(TEST.daten.erp_artikel.find(x => x.id === 'a2').daten)")
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body2 = body + ";TEST.daten.erp_artikel.find(x => x.id === 'a2').daten = " + stand + ";"
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body2))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='kalk']"); pg.wait_for_timeout(500)
    pg.click("#kalk-neu"); pg.wait_for_selector("#kalk-kunde")
    pg.fill("#kalk-artikel", "10099-0594"); pg.wait_for_timeout(1000)
    fe = pg.locator("[data-ph-fenster]")
    if fe.count() == 0 and pg.locator("[data-kalk-wahl='kalk-artikel'] [data-kalk-wahl-id='a2']").count():
        pg.click("[data-kalk-wahl='kalk-artikel'] [data-kalk-wahl-id='a2']"); pg.wait_for_timeout(800)
    pruefe(fe.count() == 1 and fe.locator("[data-ph-erst]").count() == 0 and fe.locator("[data-ph-punkt]").count() == 4, "Kalkulation: Fenster, alle bekannt")
    pg.screenshot(path="/tmp/ph-kalk.png")
    br.close()
fehler += ["SEITENFEHLER " + x for x in PFL]
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
