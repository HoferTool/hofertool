# Vorschriften (1.980.0, Patrick 30. November 2026): Beilagen im Kunden (Haken Materialattest,
# Prüfbericht, Text), im Artikel Reiter „Vorschriften“ (Verpackung, Liefervorschriften,
# Prüfvorgaben, Fertigungshinweise, dazu die zwei Haken, beim Anlegen vom Kunden übernommen).
# Der Lieferschein-Druck kreuzt danach vor. Erfundene Daten.
import time, re, os, struct, zlib
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
def png_bauen(b, h):
    def block(art, daten): return struct.pack(">I", len(daten)) + art + daten + struct.pack(">I", zlib.crc32(art + daten) & 0xffffffff)
    zeilen = b"".join(b"\x00" + b"\x30\x60\xa0" * b for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + block(b"IHDR", struct.pack(">IIBBBBB", b, h, 8, 2, 0, 0, 0)) + block(b"IDAT", zlib.compress(zeilen)) + block(b"IEND", b""))

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'ab2', typ: 'auftrag', nr: '2026000700', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-28', daten: { anschrift: { name: 'Muster Antriebe AG' } } },
  { id: 'fa1', typ: 'fertigung', nr: '2026FA01', partner_id: 'k1', status: 'fertig', datum: '2026-11-20', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 100, einheit: 'Stk', preis: 3.72, termin: '2026-12-01', daten: {} },
  { id: 'fp1', beleg_id: 'fa1', pos: 10, artikel_id: 'a2', menge: 600, einheit: 'Stk', daten: {} });
TEST.daten.erp_bewegungen = [
  { id: 'bw1', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA01', menge: 600, art: 'fertig', beleg_id: 'fa1', datum: '2026-11-20' },
  { id: 'bw3', artikel_id: 'r1', lager_id: 'L1', charge: 'WE-2026008791-2', menge: -5, art: 'entnahme', beleg_id: 'fa1', datum: '2026-11-11' },
  { id: 'bw2', artikel_id: 'r1', lager_id: 'L1', charge: 'WE-2026008792-1', menge: -10, art: 'entnahme', beleg_id: 'fa1', datum: '2026-11-10' }];
TEST.daten.material_zertifikate = [
  { id: 'z1', be_nr: '2026008792', pos: 10, name: 'Zeugnis 3.1.png', url: 'https://probe.invalid/zeugnis.png', charge: 'S123', erstellt_am: '2026-11-10T08:00:00Z' },
  { id: 'z5', be_nr: '2026008791', name: 'R1.png', url: 'https://probe.invalid/r1.png', pos: 10, charge: 'H1', erstellt_am: '2026-11-10T08:00:00Z' },
  { id: 'z6', be_nr: '2026008791', name: 'R2.png', url: 'https://probe.invalid/r2.png', pos: 20, charge: 'H2', erstellt_am: '2026-11-11T08:00:00Z' },
  { id: 'z3', be_nr: '2026008790', name: 'A.png', url: 'https://probe.invalid/a.png', charge: 'C1', erstellt_am: '2026-11-10T08:00:00Z' },
  { id: 'z4', be_nr: '2026008790', name: 'B.png', url: 'https://probe.invalid/b.png', charge: 'C2', erstellt_am: '2026-11-11T08:00:00Z' },
  { id: 'z2', be_nr: '2099999999', name: 'Fremd.png', url: 'https://probe.invalid/fremd.png', erstellt_am: '2026-11-10T08:00:00Z' }];
TEST.daten.pruefprotokolle = [
  { id: 'pp1', hoco_nr: '10099-0594', fa_nr: '2026FA01', kopf: { art: 'endkontrolle', zeilen: [] }, werte: {}, entscheid: 'i.O.', abgeschlossen_am: '2026-11-20T10:00:00Z', erstellt_am: '2026-11-20T09:00:00Z' },
  { id: 'pp2', hoco_nr: '10099-0594', fa_nr: '2026FA01', kopf: { art: 'erstteil', zeilen: [] }, werte: {}, erstellt_am: '2026-11-19T09:00:00Z' },
  { id: 'pp3', hoco_nr: '10099-0594', fa_nr: '2026FA99', kopf: { art: 'endkontrolle', zeilen: [] }, werte: {}, erstellt_am: '2026-11-19T09:00:00Z' }];
TEST.daten.druckauftraege = [];
TEST.daten.erp_artikel.find(x => x.id === 'a2').kunde_id = 'k1';
// 1.984.1: Artikel ohne eigene Haken erbt die Beilagen vom Kunden, auch in der Logistik-Liste
TEST.daten.erp_artikel.push({ id: 'a9', art: 'hofer', nr: '10099-0999', bezeichnung: 'Erbtest', kunde_id: 'k1', aktiv: true, daten: { vorschriften: { verpackung: 'Karton erben' } } });
"""
PNG = png_bauen(40, 60)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    pg.route("https://probe.invalid/**", lambda r: r.fulfill(status=200, content_type="image/png", body=PNG, headers={"Access-Control-Allow-Origin": "*"}))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    # 1. Kunde: nur Prüfbericht beilegen
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='kunde']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='k1']").click(); pg.wait_for_selector("[data-erp-partnerfenster]")
    f = pg.locator("[data-erp-partnerfenster]")
    f.locator("[data-gf-reiter='beilagen']").click(); pg.wait_for_selector("[data-erp-partner-beilagen]")
    f.locator("[data-erp-feld='beil_pruef']").check()
    f.locator("[data-erp-feld='beil_text']").fill("Prüfanweisung Kunde")
    f.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(900)
    kb = pg.evaluate("(TEST.daten.erp_partner.find(x => x.id === 'k1').daten || {}).beilagen")
    pruefe(kb == {"materialattest": False, "pruefbericht": True, "text": "Prüfanweisung Kunde"}, "Kunde speichert Beilagen: %s" % kb)
    f.locator("[data-nein]").last.click(); pg.wait_for_timeout(300)
    # 2. Neuer Artikel für diesen Kunden übernimmt die Haken
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-neu='artikel']") if pg.locator("[data-erp-neu='artikel']").count() else None
    pg.wait_for_timeout(500)
    if pg.locator("[data-erp-artfenster='neu']").count():
        g = pg.locator("[data-erp-artfenster='neu']")
        g.locator("[data-erp-feld='kunde_id']").select_option("k1")
        g.locator("[data-gf-reiter='vorschriften']").click(); pg.wait_for_selector("[data-erp-art-vorschriften]")
        pruefe(not g.locator("[data-erp-feld='vs_b_attest']").is_checked() and g.locator("[data-erp-feld='vs_b_pruef']").is_checked(), "Neuer Artikel übernimmt Haken vom Kunden")
        g.locator("[data-nein]").last.click(); pg.wait_for_timeout(300)
        if pg.locator(".dialog-huelle [data-erp-ja], .dialog-huelle button:has-text('Verwerfen')").count():
            pg.locator(".dialog-huelle button:has-text('Verwerfen'), .dialog-huelle [data-erp-ja]").first.click(); pg.wait_for_timeout(300)
    else:
        pruefe(False, "Knopf für neuen Artikel nicht gefunden")
    # 3. Bestehender Artikel: Vorschriften ausfüllen
    pg.locator("[data-erp-zeile='a2']").click(); pg.wait_for_selector("[data-erp-artfenster]")
    g = pg.locator("[data-erp-artfenster]")
    g.locator("[data-gf-reiter='vorschriften']").click(); pg.wait_for_selector("[data-erp-art-vorschriften]")
    pruefe(g.locator("[data-erp-feld='vs_b_pruef']").is_checked(), "Artikel ohne Eintrag zeigt die Kundeneinstellung")
    # 1.1041.0: Vorschriften als einzelne Punkte
    vp = g.locator("[data-erp-vs-punkte='verpackung']")
    pruefe(vp.locator("[data-erp-vs-punkt]").count() == 1, "Leerer Bereich zeigt einen leeren Punkt")
    vp.locator("[data-erp-vs-punkt='0']").fill("Stulpschachtel")
    vp.locator("[data-erp-vs-neu]").click(); pg.wait_for_timeout(100)
    pruefe(pg.evaluate("document.activeElement && document.activeElement.getAttribute('data-erp-vs-punkt')") == "1", "Punkt hinzufügen setzt den Cursor in den neuen Punkt")
    vp.locator("[data-erp-vs-punkt='1']").fill("einreihen")
    vp.locator("[data-erp-vs-punkt='1']").press("Enter"); pg.wait_for_timeout(100)
    vp.locator("[data-erp-vs-punkt='2']").fill("weg damit")
    vp.locator("[data-erp-vs-weg='2']").click(); pg.wait_for_timeout(200)
    pg.locator(".dialog [data-ja]").last.click(); pg.wait_for_timeout(200)
    pruefe(vp.locator("[data-erp-vs-punkt]").count() == 2, "Punkt löschen fragt einmal und entfernt ihn")
    g.locator("[data-erp-vs-punkte='fertigung'] [data-erp-vs-punkt='0']").fill("gratfrei")
    # 1.990.0: Teilegewicht in g/Stk, gespeichert als kg/Stk
    gf = g.locator("[data-erp-feld='gewicht_g']")
    if gf.count() == 0: gf = g.locator("[name='gewicht_g']")
    gf.first.fill("12,5")
    g.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(900)
    gw = pg.evaluate("(TEST.daten.erp_artikel.find(x => x.id === 'a2').daten || {}).gewicht")
    pruefe(gw == 0.0125, "Teilegewicht 12,5 g gespeichert als 0.0125 kg: %s" % gw)
    vs = pg.evaluate("(TEST.daten.erp_artikel.find(x => x.id === 'a2').daten || {}).vorschriften")
    pruefe(vs and vs.get("verpackung") == "Stulpschachtel\neinreihen" and [x.get("text") for x in (vs.get("punkte") or {}).get("verpackung")] == ["Stulpschachtel", "einreihen"]
           and all(str(x.get("rk_id", "")).startswith("hand:") for x in (vs.get("punkte") or {}).get("verpackung")) and vs.get("fertigung") == "gratfrei" and vs.get("pruefbericht") is True and vs.get("materialattest") is False, "Artikel speichert Vorschriften: %s" % vs)
    breite = pg.evaluate("() => document.querySelector('[data-erp-artfenster]').getBoundingClientRect().width")
    pruefe(breite <= 1440, "Fenster nicht breiter als der Bildschirm")
    g.locator("[data-nein]").last.click(); pg.wait_for_timeout(300)
    # 3b. Logistik-Kachel „Verpackungs- und Liefervorschriften“ (1.984.0)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='vorschriften']"); pg.wait_for_selector("[data-logi-funktion='vorschriften']")
    f = pg.locator("[data-logi-funktion='vorschriften']")
    f.locator("input[type=search]").fill("10099-0594"); pg.wait_for_timeout(300)
    z = f.locator("[data-erp-zeile='a2']")
    pruefe(z.count() == 1 and "Stulpschachtel" in z.inner_text() and "Prüfbericht" in z.inner_text(), "Kachel listet Artikel mit Verpackung und Beilagen")
    f.locator("input[type=search]").fill("10099-0999"); pg.wait_for_timeout(300)
    z9 = f.locator("[data-erp-zeile='a9']")
    pruefe(z9.count() == 1 and "Prüfbericht" in z9.inner_text(), "Liste zeigt vom Kunden geerbte Beilagen: %s" % (z9.inner_text() if z9.count() else "-"))
    f.locator("input[type=search]").fill("10099-0594"); pg.wait_for_timeout(300)
    z.click(); pg.wait_for_selector("[data-erp-art-vorschriften]", timeout=5000)
    pruefe(pg.locator("[data-erp-artfenster] [data-erp-vs-punkte='verpackung'] [data-erp-vs-punkt='1']").input_value() == "einreihen", "Antippen öffnet den Artikel im Reiter Vorschriften")
    pg.locator("[data-erp-artfenster] [data-nein]").last.click(); pg.wait_for_timeout(300)
    pg.click("[data-logi-kachel='vorschriften']"); pg.wait_for_timeout(200)
    # 4. Lieferschein: Zertifikat nicht, Prüfbericht schon vorgekreuzt
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700").first.click(); pg.wait_for_selector("[data-erp-lspos]")
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click()
    # Seit 1.991.0 geht der Lieferschein auf, „Drucken“ fragt die Beilagen
    pg.wait_for_selector("[data-erp-typ='lieferschein'] [data-erp-drucken]", timeout=15000)
    pg.locator("[data-erp-typ='lieferschein'] [data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-beilage]", timeout=15000); pg.wait_for_timeout(500)
    ids = pg.evaluate("[...document.querySelectorAll('[data-erp-beilage]')].map(e => e.dataset.erpBeilage + ':' + e.querySelector('input').checked)")
    pruefe("zz1:false" in ids and "ppp1:true" in ids, "Lieferschein kreuzt nach dem Artikel vor: %s" % ids)
    t = pg.locator("[data-erp-beilagen-kunde]").inner_text() if pg.locator("[data-erp-beilagen-kunde]").count() else ""
    pruefe("Prüfbericht" in t and "Prüfanweisung Kunde" in t and "Materialattest" not in t, "Hinweis was verlangt ist: %s" % t)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
