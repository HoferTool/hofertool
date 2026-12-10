# Hinweis Endkontrolle beim Lieferschein (1.1179.0, Patrick 10. Dezember 2026): ist zum FA
# der Charge die Endkontrolle offen oder n.i.O., steht ein Hinweis im Lieferschein-Fenster
# und bei den Beilagen; erstellen geht trotzdem. Aufbau wie erp_beilagen.py, erfundene Daten.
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
  { id: 'pp1', hoco_nr: '10099-0594', fa_nr: '2026FA01', kopf: { art: 'endkontrolle', zeilen: [] }, werte: {}, entscheid: 'nacharbeit', abgeschlossen_am: '2026-11-20T10:00:00Z', erstellt_am: '2026-11-20T09:00:00Z' },
  { id: 'pp2', hoco_nr: '10099-0594', fa_nr: '2026FA01', kopf: { art: 'erstteil', zeilen: [] }, werte: {}, erstellt_am: '2026-11-19T09:00:00Z' },
  { id: 'pp3', hoco_nr: '10099-0594', fa_nr: '2026FA99', kopf: { art: 'endkontrolle', zeilen: [] }, werte: {}, erstellt_am: '2026-11-19T09:00:00Z' }];
TEST.daten.druckauftraege = [];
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
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    z = pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700")
    z.first.click(); pg.wait_for_selector("[data-erp-lspos]")
    pg.wait_for_selector("[data-erp-ls-endkontrolle]", timeout=8000)
    t = pg.inner_text("[data-erp-ls-endkontrolle]")
    pruefe("FA 2026FA01" in t and "n.i.O." in t and "Nacharbeit" in t, "Lieferschein-Fenster: Hinweis n.i.O. zum FA: " + t)
    pruefe(not pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").is_disabled(), "Erstellen bleibt möglich")
    # Position abwählen: Hinweis verschwindet
    pg.locator("[data-erp-lspos] input[type=checkbox]").first.uncheck(); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-erp-ls-endkontrolle]").count() == 0, "ohne gewählte Charge kein Hinweis")
    pg.locator("[data-erp-lspos] input[type=checkbox]").first.check(); pg.wait_for_timeout(600)
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click()
    pg.wait_for_selector("[data-erp-typ='lieferschein'] [data-erp-drucken]", timeout=15000)
    pruefe(pg.locator("[data-erp-typ='lieferschein']").count() == 1, "Lieferschein trotz Hinweis erstellt")
    pg.locator("[data-erp-typ='lieferschein'] [data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-beilagen-endkontrolle]", timeout=15000)
    t = pg.inner_text("[data-erp-beilagen-endkontrolle]")
    pruefe("FA 2026FA01" in t and "n.i.O." in t, "Beilagen: Hinweis n.i.O.: " + t)
    pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
