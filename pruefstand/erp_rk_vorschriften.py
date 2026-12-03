# Reklamation D5 → Artikel-Vorschriften (1.1042.0, Patrick 3. Dezember 2026):
# Zusatztext je angekreuztem D5-Punkt, beim Speichern kommen die Punkte mit Herkunft
# in Prüfvorgaben/Fertigungshinweise/Verpackung des Artikels, bestehende bleiben.
import time, os, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
BILDER = os.environ.get("RK_BILDER", "")
def pruefe(ok, text):
    print(("ok    " if ok else "FEHLER ") + text)
    if not ok: fehler.append(text)

SAAT = """;
TEST.daten.erp_artikel = (TEST.daten.erp_artikel || []).concat([{ id: 'art301', art: 'hofer', nr: '10000-0301', bezeichnung: 'Bolzen', aktiv: true,
  daten: { vorschriften: { verpackung: 'Geb. HoCo\\neinreihen', pruef: 'AQL 1.0', materialattest: true } } }]);
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-reiter='kalk']", timeout=20000); pg.wait_for_timeout(500)
    pg.evaluate("""() => {
      TEST.daten.reklamationen = [{ id: 'rk1', nr: 'RK26-001', art: 'intern', partner: '', eingang: '2026-12-01', hoco_nr: '10000-0301',
        fehler: 'Durchmesser zu gross', status: 'offen', kopf: {}, dateien: [], achtd: { d5: ['Endkontrolle verschärfen'] } }];
    }""")
    pg.click("[data-erp-reiter='reklamation']"); pg.wait_for_selector("#rk", timeout=15000)
    pg.click("[data-rkstand='alle']"); pg.wait_for_selector("[data-rk='RK26-001']")
    pg.click("[data-rk='RK26-001']"); pg.wait_for_selector("#rk-fenster")
    pg.click("[data-rkschritt='d5']"); pg.wait_for_selector("[data-rk8d='d5']")
    z = pg.locator("[data-rkzusatz='Endkontrolle verschärfen'] input:not([type=file])")
    pruefe(z.count() == 1, "Angekreuzter D5-Punkt hat ein Feld für Zusatztext")
    pruefe(pg.locator("[data-rk8d='d5'] [data-rkzusatz]").count() == 1, "Nur angekreuzte Punkte haben ein Zusatzfeld")
    z.fill("Ø 5 h6 zu 100% messen")
    pg.click("[data-rk8d='d5'] [data-rkhaken='Verpackung anpassen']")
    pg.locator("[data-rkzusatz='Verpackung anpassen'] input:not([type=file])").fill("Teile einzeln in Minigrip")
    pg.click("[data-rk8d='d5'] [data-rkhaken='Dokumente anpassen']")
    # Material → Material Infos, Mitarbeiter informieren nie in den Artikel (1.1057.0)
    pg.click("[data-rk8d='d5'] [data-rkhaken='Materialattest anfordern']")
    pg.click("[data-rk8d='d5'] [data-rkhaken='Mitarbeiter informieren']")
    pruefe("Material Infos" in pg.inner_text("[data-rkzusatz='Materialattest anfordern']"), "Material-Punkt zeigt Material Infos")
    pruefe("Prüfvorgaben" in pg.inner_text("[data-rkzusatz='Endkontrolle verschärfen']"), "Zusatzfeld zeigt den Bereich im Artikel")
    pg.wait_for_timeout(300)
    pruefe("Ø 5 h6 zu 100% messen" in pg.inner_text("#rk-vorschau section[data-s='d5']"), "Zusatztext steht im Bericht")
    if BILDER: pg.screenshot(path=BILDER + "/rk-d5-zusatz.png")
    breite = pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    pruefe(breite, "Kein seitliches Rollen")
    pg.click("#rk-speichern"); pg.wait_for_timeout(1200)
    rk = pg.evaluate("TEST.daten.reklamationen.find(x => x.id === 'rk1').achtd")
    pruefe(rk.get("zusatz", {}).get("d5", {}).get("Endkontrolle verschärfen") == "Ø 5 h6 zu 100% messen", "Zusatztext in der Reklamation gespeichert: %s" % rk)
    vs = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'art301').daten.vorschriften")
    pk = vs.get("punkte", {})
    pruefe(vs.get("pruef") == "AQL 1.0\nEndkontrolle verschärfen: Ø 5 h6 zu 100% messen", "Prüfvorgaben: bestehender Punkt bleibt, D5 kommt dazu: %r" % vs.get("pruef"))
    pruefe(vs.get("verpackung") == "Geb. HoCo\neinreihen\nVerpackung anpassen: Teile einzeln in Minigrip", "Verpackung ergänzt: %r" % vs.get("verpackung"))
    pruefe(any(x.get("rk_nr") == "RK26-001" and x.get("rk_id") == "rk1" for x in pk.get("pruef", [])), "Punkt trägt die Reklamation als Herkunft")
    pruefe("Dokumente" not in json.dumps(vs, ensure_ascii=False), "Gruppe Dokumente kommt nicht in die Vorschriften")
    pruefe(vs.get("materialattest") is True, "Übrige Vorschriften bleiben")
    pruefe(vs.get("material") == "Materialattest anfordern", "Material Infos aus Gruppe Material: %r" % vs.get("material"))
    pruefe("Mitarbeiter informieren" not in json.dumps(vs, ensure_ascii=False), "Mitarbeiter informieren kommt nicht in den Artikel")
    rkm = pg.evaluate("(TEST.daten.rk_massnahmen || []).map(x => x.bereich)")
    pruefe("material" not in rkm, "Material Infos ohne Massnahmen-Verfolgung: %r" % rkm)
    # Nochmals speichern: nichts doppelt
    pg.click("[data-rk='RK26-001']"); pg.wait_for_selector("#rk-fenster")
    pg.click("[data-rkschritt='d5']"); pg.wait_for_selector("[data-rk8d='d5']")
    pg.click("[data-rk8d='d5'] [data-rkhaken='Verpackung anpassen']")
    pruefe(pg.locator("[data-rkzusatz='Verpackung anpassen']").count() == 0, "Abkreuzen nimmt das Zusatzfeld weg")
    pg.click("#rk-speichern"); pg.wait_for_timeout(1200)
    vs = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'art301').daten.vorschriften")
    pruefe(vs.get("verpackung") == "Geb. HoCo\neinreihen" and vs.get("pruef").count("Endkontrolle") == 1, "Erneutes Speichern ersetzt die Punkte der Reklamation: %r / %r" % (vs.get("verpackung"), vs.get("pruef")))
    # Im Artikel: Punkt mit Herkunft sichtbar
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(500)
    such = pg.locator("[data-erp-stamm-inhalt] input[type=search], input[type=search]").first
    such.fill("10000-0301"); pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile='art301']").first.click(); pg.wait_for_selector("[data-erp-artfenster]")
    pg.locator("[data-erp-artfenster] [data-gf-reiter='vorschriften']").click(); pg.wait_for_selector("[data-erp-art-vorschriften]")
    pruefe(pg.locator("[data-erp-vs-punkte='pruef'] [data-erp-vs-rk='RK26-001']").count() == 1, "Artikel zeigt beim Punkt die Reklamation")
    pruefe(pg.locator("[data-erp-vs-punkte='verpackung'] [data-erp-vs-punkt]").count() == 2, "Verpackung: zwei Punkte aus dem alten Text")
    if BILDER: pg.screenshot(path=BILDER + "/artikel-vorschriften.png")
    pruefe(not [f for f in fehler if f.startswith(("SEITENFEHLER", "error"))], "keine Fehler in der Konsole: %s" % [f for f in fehler if f.startswith(("SEITENFEHLER", "error"))])
    br.close()

print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
