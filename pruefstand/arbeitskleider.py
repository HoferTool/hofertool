# Einstellungen → Arbeitskleider (seit 1.1238.0): Reiter für alle ausser
# Externen, Personen erfassen, Grössen speichern, Übersicht, Summen,
# Entfernen mit einer Nachfrage, Rückgängig. Mit ausgedachten Namen.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)

SAAT = """(() => { const t = setInterval(() => { if (window.TEST && TEST.daten) {
  TEST.daten.berufskleider = [
    { id: 'b1', name: 'Anna Probe', daten: { bund: { x: true, g: '46', n: '2' }, schuhe: { x: true, g: '42', d: '2025-07-03' } }, erstellt_am: '2026-12-01' },
    { id: 'b2', name: 'Beat Muster', kategorie: 'buero', daten: { bund: { x: true, g: '46' }, hoodie: { x: true, g: 'L', a: '536292', n: '1' }, latz: { g: '50' } }, erstellt_am: '2026-12-01' },
    { id: 'b3', name: 'Cora Leer', daten: {}, erstellt_am: '2026-12-01' } ];
  // a1 (MTEC) ist ein Arbeitskleid, die anderen Artikel Werkzeuge
  const a1 = TEST.daten.articles.find(x => x.id === 'a1'); a1.kleider = true;
  TEST.daten.articles.push(Object.assign({}, a1, { id: 'w9', article_number: 'WZ-999', name: 'Bohrer', kleider: false }));
  TEST.daten.berufskleider_artikel = [
    { id: 'a1', nummer: '536292', bezeichnung: 'Sweatjacke Probe', stueck: 'hoodie', groesse: '', lieferant: 'BRW', beschreibung: '', archiv: false, erstellt_am: '2026-12-01T00:00:01Z' },
    { id: 'a2', nummer: '599421', bezeichnung: 'Fleecejacke Alt', stueck: 'hoodie', groesse: '', lieferant: 'BRW', beschreibung: '', archiv: true, erstellt_am: '2026-12-01T00:00:02Z' },
    { id: 'a3', nummer: 'SP439926', bezeichnung: 'Shorts Probe', stueck: 'shorts', groesse: 'M', lieferant: 'BRW', beschreibung: '', archiv: false, erstellt_am: '2026-12-01T00:00:03Z' },
    { id: 'a4', nummer: '', bezeichnung: 'HOCO Stick', stueck: '', groesse: '', lieferant: 'Texova GmbH', beschreibung: 'Fliederweg 17', archiv: false, erstellt_am: '2026-12-01T00:00:04Z' } ];
  ROLLE
  clearInterval(t); } }, 5); })();"""

def seite(p, rolle, breite=1440, hoehe=900):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script(SAAT.replace("ROLLE", "TEST.daten.profiles.find(x => x.id === 'u1').role = '" + rolle + "';"))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return br, pg, f

with sync_playwright() as p:
    # Mitarbeiter sieht und ändert
    br, pg, f = seite(p, "mitarbeiter")
    pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
    pruefe("Reiter Arbeitskleider für Mitarbeiter", pg.locator("[data-einst='arbeitskleider']").count() == 1)
    pg.locator("[data-einst='arbeitskleider']").click(); pg.wait_for_timeout(800)
    pruefe("startet mit Übersicht", pg.locator("[data-bk-teil='uebersicht'][aria-selected='true']").count() == 1)
    pg.locator("[data-bk-teil='erfassen']").click(); pg.wait_for_timeout(300)
    txt = pg.inner_text("#einst-inhalt")
    pruefe("drei Personen", "Anna Probe" in txt and "Beat Muster" in txt and "Cora Leer" in txt and "3 Personen" in txt)
    pruefe("eine ohne Kleider", "1 ohne angekreuzte" in txt)
    pg.locator(".bk__person", has_text="Beat Muster").click(); pg.wait_for_timeout(300)
    pruefe("Beat: nur angekreuzte Stücke", pg.locator(".bk__zeile[data-stueck]").count() == 2 and pg.locator("#bk-latz-g").count() == 0)
    pg.locator(".bk__person", has_text="Cora Leer").click(); pg.wait_for_timeout(300)
    pruefe("Cora: ohne Häkchen keine Zeilen", pg.locator(".bk__zeile[data-stueck]").count() == 0)
    pg.locator("#bk-x-tshirt").check(); pg.wait_for_timeout(400)
    pg.locator("#bk-x-shorts").check(); pg.wait_for_timeout(400)
    pg.locator("#bk-x-hoodie").check(); pg.wait_for_timeout(400)
    pruefe("Auswahl: alle Artikel ohne Archiv", pg.locator("#bk-hoodie-a option", has_text="599421").count() == 0
           and pg.locator("#bk-hoodie-a option", has_text="SP439926").count() == 1 and pg.locator("#bk-hoodie-a optgroup").count() == 2)
    pg.locator("#bk-x-hoodie").uncheck(); pg.wait_for_timeout(400)
    pruefe("Häkchen gespeichert", pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').daten.tshirt.x") == True)
    pg.select_option("#bk-tshirt-g", "XL"); pg.wait_for_timeout(500)
    d = pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').daten")
    pruefe("T-Shirt XL gespeichert", d.get("tshirt", {}).get("g") == "XL")
    pg.fill("#bk-tshirt-n", "5"); pg.locator("#bk-name").click(); pg.wait_for_timeout(500)
    d = pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').daten")
    pruefe("Anzahl 5 gespeichert", d.get("tshirt", {}).get("n") == "5")
    pg.select_option("#bk-shorts-g", "M"); pg.wait_for_timeout(400)
    pruefe("Artikelnummer zu Shorts M", "BRW SP439926" in pg.inner_text(".bk__bearbeiten"))
    pg.select_option("#bk-tshirt-a", "HOCO Stick"); pg.fill("#bk-tshirt-d", "2026-12-01"); pg.wait_for_timeout(500)
    d = pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').daten")
    pruefe("Art und zuletzt bezogen gespeichert", d["tshirt"].get("a") == "HOCO Stick" and d["tshirt"].get("d") == "2026-12-01")
    pg.locator("#bk-x-shorts").uncheck(); pg.wait_for_timeout(400)
    pruefe("Häkchen weg: Zeile weg", pg.locator("#bk-shorts-g").count() == 0)
    pg.screenshot(path="/tmp/bk-haken.png") if os.environ.get("BILD") else None
    pg.fill("#bk-name", "Cora Voll"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    pruefe("Name geändert", pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').name") == "Cora Voll")
    # Strg + Z nimmt den Namen zurück
    pg.locator(".bk__teile").click(); pg.keyboard.press("Control+z"); pg.wait_for_timeout(1200)
    pruefe("Rückgängig: Name zurück", pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').name") == "Cora Leer")

    # Übersicht und Summen
    pg.locator("[data-bk-teil='uebersicht']").click(); pg.wait_for_timeout(300)
    t = pg.inner_text(".bk__ueb")
    pruefe("Übersicht mit Datum und Art", "03.07.25" in t and "536292" in t and "HOCO Stick" in t)
    pg.screenshot(path="/tmp/bk-ueb.png") if os.environ.get("BILD") else None
    pruefe("Übersicht ohne nicht angekreuzte Latzhose", "Latzhosen" not in pg.inner_text(".bk__ueb thead"))
    pruefe("Übersicht ohne seitliches Rollen des Fensters",
           pg.evaluate("document.querySelector('.dialog--einstellungen').scrollWidth <= document.querySelector('.dialog--einstellungen').clientWidth + 1"))
    pruefe("kein Reiter Summen", pg.locator("[data-bk-teil='summen']").count() == 0)
    pruefe("kein Reiter Bestellnummern", pg.locator("[data-bk-teil='nummern']").count() == 0)
    pg.locator("[data-bk-teil='artikel']").click(); pg.wait_for_timeout(300)
    pruefe("Archiv zu Beginn zu", pg.locator(".bk__artikeltabelle tr.bk__archiv").count() == 0)
    pg.locator("label.feld-haken", has_text="Archiv zeigen").locator("input").check(); pg.wait_for_timeout(300)
    pruefe("Artikel: 3 aktiv + Archiv", pg.locator(".bk__artikeltabelle tbody tr[data-artikel]").count() == 4 and pg.locator(".bk__artikeltabelle tr.bk__archiv").count() == 1)
    # Neuer Artikel wie im Pad Mode: im Fenster der Bestellungen wählen
    pg.locator("#bk-artikel-neu").click(); pg.wait_for_selector("#pd-such")
    pg.fill("#pd-such", "WZ-999"); pg.wait_for_timeout(1200)
    pruefe("Werkzeuge nicht in der Kleider-Ablage", pg.locator("#pd-treffer [data-w='w9']").count() == 0)
    pg.fill("#pd-such", "MTEC"); pg.wait_for_selector("#pd-treffer [data-w='a1']", timeout=5000)
    pg.click("#pd-treffer [data-w='a1']"); pg.wait_for_timeout(200)
    pg.locator("[data-werkzeugwahl] button", has_text="Übernehmen").click(); pg.wait_for_timeout(500)
    pg.locator("[role=dialog] form select[id$='stueck']").select_option("tshirt")
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(400)
    pruefe("Hinzufügen fragt nach", pg.locator("[role=dialog]", has_text="Artikel hinzufügen?").count() == 1)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(700)
    neu = pg.evaluate("TEST.daten.berufskleider_artikel.find(x => x.artikel_id === 'a1')")
    pruefe("neuer Artikel aus den Bestellungen", neu and neu["nummer"] == "MTEC-452410" and neu["stueck"] == "tshirt")
    # Bestellen: Fenster Neue Bestellposition mit dem Artikel, Ziel Arbeitskleider
    vorher = pg.evaluate("(TEST.daten.order_items || []).length")
    pg.locator("tr[data-artikel='MTEC-452410'] [data-bk-bestellen]").click(); pg.wait_for_selector("#pd-ja")
    pruefe("Ziel Arbeitskleider vorgegeben, Menge leer", pg.input_value("#pd-zielfrei") == "Arbeitskleider"
           and pg.input_value("#pd-menge") == "")
    pg.fill("#pd-menge", "2")
    pg.click("#pd-ja"); pg.wait_for_timeout(800)
    pruefe("Position in Bestellungen (Offen)", pg.evaluate("(TEST.daten.order_items || []).length") == vorher + 1
           and pg.evaluate("TEST.daten.order_items.at(-1).article_id") == "a1")
    pg.locator("tr[data-artikel='536292'] [data-bk-archiv]").click(); pg.wait_for_timeout(300)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    pruefe("ins Archiv gelegt", pg.evaluate("TEST.daten.berufskleider_artikel.find(x => x.id === 'a1').archiv") == True)
    pg.locator("tr[data-artikel='536292'] [data-bk-bild] input").set_input_files("../public/icon-192.png")
    pg.wait_for_timeout(1200)
    pruefe("Musterbild gespeichert", (pg.evaluate("TEST.daten.berufskleider_artikel.find(x => x.id === 'a1').bild") or "").startswith("data:image/jpeg"))
    # Lieferant aus den Bestellungen wählen (mit Logo in der Liste)
    pg.locator("tr[data-artikel='SP439926'] [data-bk-bearbeiten]").click(); pg.wait_for_timeout(300)
    pruefe("Lieferanten der Bestellungen zur Auswahl", pg.locator("[role=dialog] form select option", has_text="Brütsch Rüegger").count() == 1)
    pg.locator("[role=dialog] form select[id$='lieferant_id']").select_option("s2")
    pg.locator("[role=dialog] form input[id$='preis']").fill("23,50")
    pg.locator("[role=dialog] form input[id$='bezeichnung']").fill("Shorts Neu")
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    pruefe("Lieferant gespeichert", pg.evaluate("TEST.daten.berufskleider_artikel.find(x => x.id === 'a3').lieferant") == "Brütsch Rüegger")
    a3 = pg.evaluate("TEST.daten.berufskleider_artikel.find(x => x.id === 'a3')")
    pruefe("Preis und Bezeichnung gespeichert", a3["preis"] == 23.5 and a3["bezeichnung"] == "Shorts Neu")
    pruefe("Preis in der Liste", "CHF 23.50" in pg.inner_text("tr[data-artikel='SP439926']"))
    pruefe("Lieferant mit Logo/Kürzel", pg.locator("tr[data-artikel='SP439926'] .bk__lief .bs-kuerzel, tr[data-artikel='SP439926'] .bk__lief .bs-logo").count() == 1)
    pruefe("Neuer Artikel mit Lieferant", pg.evaluate("TEST.daten.articles.find(x => x.id === 'a1').supplier_id") is not None)
    pg.locator("tr[data-artikel='HOCO Stick'] [data-bk-loeschen]").click(); pg.wait_for_timeout(300)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    pruefe("Artikel gelöscht nach einer Nachfrage", pg.evaluate("TEST.daten.berufskleider_artikel.length") == 4)
    pg.screenshot(path="/tmp/bk-artikel.png") if os.environ.get("BILD") else None
    pg.locator("[data-bk-teil='erfassen']").click(); pg.wait_for_timeout(200)
    pg.locator(".bk__person", has_text="Cora").click(); pg.wait_for_timeout(300)
    pruefe("T-Shirt jetzt mit Artikelauswahl", pg.locator("select#bk-tshirt-a option", has_text="MTEC-452410").count() == 1)

    # Bestellen aus der Person: Menge leer (nicht der Bestand), Ziel mit Namen
    pg.select_option("#bk-tshirt-a", label=pg.locator("select#bk-tshirt-a option", has_text="MTEC-452410").inner_text())
    pg.wait_for_timeout(400)
    pg.locator("[data-bk-bestellen='tshirt']").click(); pg.wait_for_selector("#pd-ja")
    pruefe("Bestellen aus der Person: Menge leer und Ziel", pg.input_value("#pd-zielfrei") == "Arbeitskleider Cora Leer"
           and pg.input_value("#pd-menge") == "")
    pg.wait_for_timeout(400)
    pruefe("Mengenfeld hat den Fokus", pg.evaluate("document.activeElement && document.activeElement.id") == "pd-menge")
    vorher = pg.evaluate("(TEST.daten.order_items || []).length")
    pg.evaluate("document.getElementById('pd-ja').click()"); pg.wait_for_timeout(300)
    pruefe("ohne Menge nichts bestellt", pg.evaluate("(TEST.daten.order_items || []).length") == vorher
           and pg.locator("#pd-ja").count() == 1)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

    # Kategorie
    pg.locator(".bk__person", has_text="Anna Probe").click(); pg.wait_for_timeout(300)
    pg.select_option("#bk-kategorie", "qs"); pg.wait_for_timeout(500)
    pruefe("Kategorie gespeichert", pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b1').kategorie") == "qs")
    l = pg.inner_text(".bk__personen ul").upper()
    pruefe("Liste nach Kategorie", l.index("QS") < l.index("ANNA") < l.index("BÜRO") < l.index("BEAT") < l.index("OHNE KATEGORIE") < l.index("CORA"))
    pg.locator("[data-bk-kat='buero']").click(); pg.wait_for_timeout(200)
    pruefe("Kategorie eingeklappt", pg.locator(".bk__person", has_text="Beat").count() == 0)
    pg.locator("[data-bk-kat='buero']").click(); pg.wait_for_timeout(200)
    pruefe("Kategorie wieder offen", pg.locator(".bk__person", has_text="Beat").count() == 1)
    pg.locator("[data-bk-teil='groessen']").click(); pg.wait_for_timeout(300)
    g = pg.inner_text(".bk__groessen").upper()
    pruefe("Grössentabelle Planam", "SCHLANKE GRÖSSEN" in g and "OBERSCHENKELWEITE" in g and "68/70" in g)
    pg.screenshot(path="/tmp/bk-groessen.png") if os.environ.get("BILD") else None
    pg.locator("[data-bk-teil='erfassen']").click(); pg.wait_for_timeout(200)

    # Neue Person und entfernen
    pg.locator("[data-bk-teil='erfassen']").click(); pg.wait_for_timeout(200)
    pg.locator("#bk-neu").click(); pg.wait_for_timeout(600)
    pruefe("neue Person angelegt", pg.evaluate("TEST.daten.berufskleider.length") == 4)
    pg.locator("#bk-weg").click(); pg.wait_for_timeout(300)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    pruefe("entfernt nach einer Nachfrage", pg.evaluate("TEST.daten.berufskleider.length") == 3)
    pg.screenshot(path="/tmp/bk-pc.png") if os.environ.get("BILD") else None
    pruefe("keine Seitenfehler", not f); print(f) if f else None
    br.close()

    # Externe sehen den Reiter nicht
    br, pg, f = seite(p, "extern")
    vorhanden = pg.evaluate("!!document.querySelector('#kopf-einstellungen')")
    if vorhanden:
        pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
    pruefe("Extern ohne Arbeitskleider", pg.locator("[data-einst='arbeitskleider']").count() == 0)
    br.close()

    # Handy: kein seitliches Rollen
    br, pg, f = seite(p, "admin", 390, 844)
    pg.evaluate("document.querySelector('#kopf-einstellungen') && document.querySelector('#kopf-einstellungen').click()"); pg.wait_for_timeout(600)
    pg.locator("[data-einst='arbeitskleider']").click(); pg.wait_for_timeout(800)
    pruefe("startet mit Übersicht", pg.locator("[data-bk-teil='uebersicht'][aria-selected='true']").count() == 1)
    pg.locator("[data-bk-teil='erfassen']").click(); pg.wait_for_timeout(300)
    pruefe("Handy: Fenster nicht breiter als Bildschirm",
           pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
    pg.screenshot(path="/tmp/bk-handy.png") if os.environ.get("BILD") else None
    br.close()

print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
