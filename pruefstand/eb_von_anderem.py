# Einrichtblatt in der App: ohne Blatt ein anderes übernehmen (1.248.0).
# Die Werkzeuge kommen mit, gespeichert wird unter der eigenen HOCO Nr.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def liste_ok(pg):
    # Von einem anderen Typ kommt seit 1.1121.0 die Liste mit Häkchen
    pg.wait_for_timeout(300)
    if pg.locator("[data-eb-pw-ok]").count(): pg.click("[data-eb-pw-ok]"); pg.wait_for_timeout(600)
def pruefe(was, ok):
    print(("ok   " if ok else "FEHLER ") + was)
    if not ok: fehler.append(was)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
    pg.wait_for_selector(".pw-tafel"); pg.wait_for_timeout(1200)
    pg.evaluate("""() => {
      const D = TEST.daten;
      D.einrichtblatt_app = [{ hoco_nr: '10000-0399', type_id: 't1', programme: { p1: 'O1234' }, kopf: { bilder: [{ id: 'b1', url: 'x.png', x: 1, y: 1, w: 10 }] },
        seiten: [{ name: 'GEO-OFFSET', quer: false, html: '<p>FREMDGEO</p>', nc: { nr: '4234' } }, { name: 'Notizen', quer: false, html: '<p>FREMDSEITE</p>' }],
        plaetze: { T100: { taetigkeit: 'Abstechen', werkzeug: 'Utilis 5002' }, T200: { taetigkeit: 'Vordrehen' } },
        bemerkung: 'Abgreifen mit Zange', gut_am: '2026-10-28T08:00:00Z' }];
      D.artikel_bild = []; D.eb_bilder = [];
    }""")
    pg.locator("#pw-hoco").click(); pg.wait_for_timeout(1000)
    pg.locator("[data-bereich='10000']").click(); pg.wait_for_timeout(600)
    pg.locator("[data-kunde='10000']").click(); pg.wait_for_timeout(600)
    pg.locator("[data-hoco-auf='10000-0301']").click(); pg.wait_for_timeout(1200)
    k = pg.locator("[data-blatt-neu='t1']")
    pruefe("Knopf Neu in der App bei der HOCO Nr.", k.count() == 1)
    k.click(); pg.wait_for_selector("[data-eba-seite]"); pg.wait_for_timeout(500)
    pruefe("Knopf Von anderem Blatt übernehmen", pg.locator("[data-eba-von-anderem]").count() == 1)
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0398"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800)
    pruefe("Unbekannte Nummer gemeldet", "kein Einrichtblatt" in pg.inner_text("body"))
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0399"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800)
    pruefe("Hinweis übernommen", pg.locator("[data-eba-vorgelesen]:has-text('Von 10000-0399 übernommen')").count() == 1)
    t = pg.inner_text("[data-eba-seite]")
    pruefe("Werkzeuge im Blatt", "Abstechen" in t and "Vordrehen" in t)
    pruefe("Keine Zusatzseiten mitkopiert", pg.locator("[data-eba-seite-nr='1']").count() == 0 and "FREMD" not in pg.inner_text("body"))
    pruefe("Keine freien Bilder mitkopiert", pg.locator(".eba-frei-bild, [data-frei-bild]").count() == 0)
    pruefe("Eigene HOCO Nr. im Blatt", "10000-0301" in t and "10000-0399" not in t)
    # Programm-Nr. kommt nicht mit, Feld rot, Speichern erst mit Nummer (1.348.0)
    pruefe("Programm-Nr. leer und rot", pg.locator("[data-eba-prg-rot]").count() >= 1)
    pg.click("[data-eba-speichern]"); pg.wait_for_timeout(600)
    pruefe("Ohne Programm-Nr. nicht gespeichert", not pg.evaluate("TEST.daten.einrichtblatt_app.some(b => b.hoco_nr === '10000-0301')"))
    # Von einem anderen Typ (seit 1.344.0): nur auf t2 vorhanden, kommt ohne Wahl
    pg.evaluate("TEST.daten.einrichtblatt_app.push({ hoco_nr: '10000-0397', type_id: 't2', programme: {}, kopf: {}, seiten: [], plaetze: { T100: { taetigkeit: 'Gewindedrehen' } } })")
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0397"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800); liste_ok(pg)
    pruefe("Von anderem Typ übernommen", "Gewindedrehen" in pg.inner_text("[data-eba-seite]") and "Blatt vom Typ Tornos" in pg.inner_text("body"))
    # Auf mehreren anderen Typen: Wahl
    pg.evaluate("TEST.daten.einrichtblatt_app.push({ hoco_nr: '10000-0396', type_id: 't2', programme: {}, kopf: {}, seiten: [], plaetze: { T100: { taetigkeit: 'Typ2' } } }, { hoco_nr: '10000-0396', type_id: 't9', programme: {}, kopf: {}, seiten: [], plaetze: { T100: { taetigkeit: 'Typ9' } } })")
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0396"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800)
    wahl = pg.locator(".dialog:has-text('Von welchem Typ')")
    pruefe("Wahl des Typs bei mehreren", wahl.count() == 1 and wahl.locator("[data-w]").count() == 2)
    if wahl.count(): wahl.locator("button:has-text('Tornos')").click(); pg.wait_for_timeout(800); liste_ok(pg)
    pruefe("Gewählter Typ übernommen", "Typ2" in pg.inner_text("[data-eba-seite]"))
    # Zurück auf das Blatt vom eigenen Typ für die Prüfungen unten
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0399"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800)
    pg.locator("[data-eba-prg-rot] [data-rich], [data-eba-prg-rot] input").first.fill("1234"); pg.wait_for_timeout(300)
    pruefe("Nach Eintragen nicht mehr rot", pg.locator("[data-eba-prg-rot]").count() == 0)
    pass
    pg.click("[data-eba-speichern]"); pg.wait_for_timeout(1000)
    neu = pg.evaluate("TEST.daten.einrichtblatt_app.find(b => b.hoco_nr === '10000-0301')")
    print(json.dumps(neu, ensure_ascii=False)[:300])
    pruefe("Unter neuer Nr. gespeichert, nicht bestätigt", bool(neu) and neu["plaetze"]["T100"]["taetigkeit"] == "Abstechen" and not neu.get("gut_am") and "1234" in json.dumps(neu.get("programme")))
    alt = pg.evaluate("TEST.daten.einrichtblatt_app.find(b => b.hoco_nr === '10000-0399')")
    pruefe("Altes Blatt unverändert", alt["plaetze"]["T200"]["taetigkeit"] == "Vordrehen" and alt["gut_am"])
    # Seit 1.1006.0 auch bei schon vorhandenem Blatt: Werkzeuge ersetzt,
    # eigene Programm-Nr. bleibt, Abbrechen lässt alles wie vorher
    pg.click("[data-eba-bearbeiten]"); pg.wait_for_timeout(500)
    pruefe("Knopf auch bei vorhandenem Blatt", pg.locator("[data-eba-von-anderem]").count() == 1)
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pruefe("Hinweis Programm-Nr. bleibt", pg.locator(".dialog:has-text('Programm-Nr. und Zusatzseiten bleiben')").count() == 1)
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0397"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800); liste_ok(pg)
    pruefe("Werkzeuge ersetzt", "Gewindedrehen" in pg.inner_text("[data-eba-seite]") and "Abstechen" not in pg.inner_text("[data-eba-seite]"))
    pruefe("Eigene Programm-Nr. nicht rot", pg.locator("[data-eba-prg-rot]").count() == 0)
    pg.click("[data-eba-abbrechen]"); pg.wait_for_timeout(500)
    pruefe("Abbrechen: altes Blatt", "Abstechen" in pg.inner_text("[data-eba-seite]"))
    pg.evaluate("TEST.daten.einrichtblatt_app.find(b => b.hoco_nr === '10000-0301').gut_am = '2026-12-01T08:00:00Z'")
    pg.click("[data-eba-bearbeiten]"); pg.wait_for_timeout(500)
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') input").fill("10000-0397"); pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click(); pg.wait_for_timeout(800); liste_ok(pg)
    pg.click("[data-eba-speichern]"); pg.wait_for_timeout(1000)
    neu = pg.evaluate("TEST.daten.einrichtblatt_app.find(b => b.hoco_nr === '10000-0301')")
    pruefe("Ersetzt gespeichert, Prg.-Nr. behalten, wieder unbestätigt", neu["plaetze"]["T100"]["taetigkeit"] == "Gewindedrehen" and "T200" not in neu["plaetze"] and "1234" in json.dumps(neu.get("programme")) and not neu.get("gut_am"))
    br.close()
print("Fehler:", fehler or "keine")
