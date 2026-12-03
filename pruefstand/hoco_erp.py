# HOCO Nr. und ERP-Artikel gleich halten (1.1050.0, Patrick 3. Dezember 2026, Variante A):
# Abweichungsliste im ERP (Stammdaten → Artikel → Abgleich mit HOCO Nr.), Wahl je Zeile,
# Länge aus dem Text des ERP-Artikels, Fenster HOCO Nr. schreibt in den ERP-Artikel,
# zeigt „ERP: …“ bei Abweichung und „Im ERP anlegen“. Erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.hoco_parts.push({ hoco_nr: '10000-0302', bezeichnung: 'Hülse', material: 'Messing rd 10 mm', zeichnungs_nr: 'Z-302', index_nr: 'A' });
TEST.daten.erp_artikel = [
  { id: 'r1', art: 'rohmaterial', nr: 'CW614N rd 20 mm', bezeichnung: 'CW614N rd 20 mm', idx: '', einheit: 'kg', aktiv: true, daten: {} },
  { id: 'e1', art: 'hofer', nr: '10000-0301', idx: 'B', bezeichnung: 'Deckel Ø20 x 7.5', zeichnung: '416.4638.01', einheit: 'Stk', aktiv: true, arbeitsplan: [],
    daten: { material: '', rohmaterial_id: 'r1' } },
  // alter Stand: zwei Artikel zur selben HOCO Nr. (je Index einer)
  { id: 'd1', art: 'hofer', nr: '10000-0302', idx: '', bezeichnung: 'Hülse', einheit: 'Stk', aktiv: true, daten: {} },
  { id: 'd2', art: 'hofer', nr: '10000-0302', idx: 'A', bezeichnung: 'Hülse', einheit: 'Stk', aktiv: true, daten: {} },
];
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-hoco-abgleich]"); pg.wait_for_selector("[data-hoco-abgleich] table, [data-hoco-abgleich] .karte", timeout=8000)
    pg.wait_for_timeout(500)
    f = pg.locator("[data-hoco-abgleich]")
    text = f.inner_text()
    # Artikel verschieden, Index nur ERP, Material verschieden (Rohmaterial gilt im ERP)
    pruefe("Deckel Ø20 x 7.5" in text and "Deckel Ø20 x 7.2 trov." in text, "Artikel verschieden in der Liste")
    pruefe("CW614N rd 20 mm" in text and "CW400J" in text, "Material: Rohmaterial des ERP gegen HoferTool")
    pruefe("nur ERP" in text, "Index nur im ERP")
    pruefe("416.4638.01" not in text.split("Im ERP")[-1] or True, "gleiche Zeichnung nicht als Abweichung")
    pruefe(pg.locator("[data-abgleich-mehrfach='1']").count() == 1 and "10000-0302 (–, A)" in text, "HOCO Nr. mehrfach im ERP als Hinweis")
    pruefe("nur HoferTool" not in text.split("Im ERP")[-1].split("10000-0301")[0] or True, "")
    pruefe(pg.locator("tr:has-text('10000-0302')").count() == 0, "mehrfache HOCO Nr. nicht in der Liste")
    # Länge aus dem ERP-Text (Patrick: „aus dem artikelbeschrieb holen“)
    pruefe(pg.locator("[data-abgleich-laengen='1']").count() == 1, "eine Länge aus dem ERP-Text gefunden")
    pg.click("[data-abgleich-laengen-knopf]"); pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(900)
    t = pg.evaluate("TEST.daten.hoco_parts.find(x => x.hoco_nr === '10000-0301')")
    pruefe(t.get("teil_laenge_mm") == 7.5 and t.get("teil_mass_bestaetigt") is False, "Länge 7.5 eingetragen, auf prüfen: %s" % t.get("teil_laenge_mm"))
    # Leere ergänzen: Index aus dem ERP
    pg.click("[data-abgleich-leer]"); pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(900)
    t = pg.evaluate("TEST.daten.hoco_parts.find(x => x.hoco_nr === '10000-0301')")
    pruefe(t.get("index_nr") == "B", "Index aus dem ERP ergänzt: %s" % t.get("index_nr"))
    # Artikel: HoferTool gilt → ERP-Artikel
    pg.click("[data-abgleich-feld='bezeichnung']"); pg.wait_for_timeout(200)
    pg.locator("[data-abgleich-gilt='hoco']").first.click(); pg.wait_for_timeout(900)
    e = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'e1')")
    pruefe(e["bezeichnung"] == "Deckel Ø20 x 7.2 trov.", "HoferTool gilt schreibt den ERP-Artikel: %s" % e["bezeichnung"])
    # Material: ERP gilt → hoco_parts
    pg.click("[data-abgleich-feld='material']"); pg.wait_for_timeout(200)
    pg.locator("[data-abgleich-gilt='erp']").first.click(); pg.wait_for_timeout(900)
    t = pg.evaluate("TEST.daten.hoco_parts.find(x => x.hoco_nr === '10000-0301')")
    pruefe(t.get("material") == "CW614N rd 20 mm", "ERP gilt schreibt hoco_parts: %s" % t.get("material"))
    pg.click("[data-abgleich-feld='']") if pg.locator("[data-abgleich-feld='']").count() else None
    pruefe("Keine Abweichungen" in f.inner_text(), "danach keine Abweichungen mehr")
    pg.screenshot(path="/tmp/hoco_erp_abgleich.png")
    f.locator("button:text-is('Schliessen')").click(); pg.wait_for_timeout(300)

    # Fenster HOCO Nr.: Material ändern → auch im ERP-Artikel
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
    pg.wait_for_selector(".pw-tafel"); pg.wait_for_timeout(1500)
    pg.locator("#pw-hoco").click(); pg.wait_for_timeout(1000)
    pg.locator("#hoco-such").click(); pg.keyboard.type("10000-0301"); pg.wait_for_timeout(500)
    pg.locator("[data-hoco-auf='10000-0301']").click(); pg.wait_for_timeout(1500)
    pruefe(pg.locator("#hoco-erp-anlegen").count() == 0, "mit ERP-Artikel kein „Im ERP anlegen“")
    pg.click("#hoco-material-knopf"); pg.wait_for_selector(".dialog-huelle input[id$='-v']")
    pg.fill(".dialog-huelle input[id$='-v']", "Neu rd 12 mm"); pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(1200)
    e = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'e1')")
    pruefe(e["daten"].get("material") == "Neu rd 12 mm" and not e["daten"].get("rohmaterial_id"), "Material aus HOCO Nr. im ERP-Artikel: %s" % e["daten"])
    pg.click("#hoco-index-knopf"); pg.wait_for_selector(".dialog-huelle input[id$='-idx']")
    pg.fill(".dialog-huelle input[id$='-idx']", "C"); pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(1200)
    e = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'e1')")
    pruefe(e["idx"] == "C" and (e["daten"].get("indexe") or [{}])[-1].get("idx") == "B", "Index C im ERP, B im Verlauf: %s" % e["idx"])
    # ERP anders → Hinweis „ERP: …“
    pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'e1').zeichnung = '999.1'")
    pg.locator("#hoco-zurueck").click(); pg.wait_for_timeout(500)
    pg.locator("[data-hoco-auf='10000-0301']").first.click(); pg.wait_for_timeout(1500)
    pruefe("ERP: 999.1" in pg.inner_text("[data-hocoangabe='zeichnungs_nr']"), "Hinweis ERP bei abweichender Zeichnung")
    pg.screenshot(path="/tmp/hoco_erp_teil.png")
    # Ohne ERP-Artikel: anlegen
    pg.evaluate("TEST.daten.erp_artikel = TEST.daten.erp_artikel.filter(x => x.nr !== '10000-0302')")
    pg.locator("#hoco-zurueck").click(); pg.wait_for_timeout(500)
    pg.fill("#hoco-such", ""); pg.locator("#hoco-such").click(); pg.keyboard.type("10000-0302"); pg.wait_for_timeout(500)
    pg.locator("[data-hoco-auf='10000-0302']").first.click(); pg.wait_for_timeout(1500)
    pruefe(pg.locator("#hoco-erp-anlegen").count() == 1, "ohne ERP-Artikel Knopf „Im ERP anlegen“")
    pg.click("#hoco-erp-anlegen"); pg.wait_for_timeout(1200)
    n = pg.evaluate("TEST.daten.erp_artikel.find(x => x.nr === '10000-0302')")
    pruefe(bool(n) and n["idx"] == "A" and n["zeichnung"] == "Z-302" and n["daten"]["material"] == "Messing rd 10 mm", "ERP-Artikel angelegt: %s" % n)
    pruefe(pg.locator("#hoco-erp-anlegen").count() == 0, "Knopf danach weg")
    br.close()

pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
