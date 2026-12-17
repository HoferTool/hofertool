# Lieferschein „Positionen hinzufügen“: Auftrag der letzten Position zuoberst als Vorschlag (1.1290.0, Patrick
# 17. Dezember 2026: „zeige mir zuoberst dort als vorschlag den auftrag an, für welchen ich die position davor
# erstellt habe“). Erfundene Daten.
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
  { id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 500, einheit: 'Stk', preis: 3.72, termin: '2026-12-01',
    daten: { abrufe: [{ termin: '2026-12-01', menge: 300, bemerkung: 'Abruf BE-4711' }, { termin: '2026-12-15', menge: 200 }] } });
TEST.daten.erp_bewegungen = [
  { id: 'bw1', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA01', menge: 150, art: 'fertig', datum: '2026-11-20' },
  { id: 'bw2', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA02', menge: 400, art: 'fertig', datum: '2026-11-21' }];
TEST.daten.erp_belege.push({ id: 'ab3', typ: 'auftrag', nr: '2026000701', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-29', daten: { ihre_nr: 'BEST-999' } });
TEST.daten.erp_positionen.push({ id: 'ap10', beleg_id: 'ab3', pos: 10, artikel_id: 'a1', menge: 80, einheit: 'Stk', preis: 1, termin: '2026-12-10', daten: {} });
TEST.daten.erp_bewegungen.push({ id: 'bw3', artikel_id: 'a1', idx: 'F', lager_id: 'L1', charge: '2026FA05', menge: 90, art: 'fertig', datum: '2026-11-22' });
TEST.daten.druckauftraege = [];
(TEST.daten.erp_artikel.find(x => x.id === 'a2') || {}).daten = { ...((TEST.daten.erp_artikel.find(x => x.id === 'a2') || {}).daten || {}), gewicht: 0.012 };
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700").first.click()
    pg.wait_for_selector("[data-erp-lspos]")
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click(); pg.wait_for_timeout(1500)
    pg.wait_for_selector("[data-erp-typ='lieferschein'] [data-erp-aktion='lspos']", timeout=10000)
    lsw = pg.locator("[data-erp-typ='lieferschein']")
    lsw.locator("[data-erp-aktion='lspos']").click(); pg.wait_for_selector("h2:has-text('Positionen zu Lieferschein')", timeout=8000)
    dlg = pg.locator(".dialog:has(h2:has-text('Positionen zu Lieferschein'))")
    erste = dlg.locator("[data-erp-lspos]").first
    pruefe("2026000700" in erste.inner_text() and erste.get_attribute("data-erp-ls-vorschlag") == "0", "Auftrag der letzten Position zuoberst: %s" % erste.inner_text()[:60])
    pruefe("Vorschlag" in erste.inner_text(), "als Vorschlag beschriftet")
    pruefe(dlg.locator("[data-erp-ls-vorschlag]").count() == 1, "nur dieser Auftrag markiert")
    fsel = erste.locator("[data-erp-lsfaellig] select")
    pruefe(fsel.count() == 1 and fsel.input_value() == "1", "nächste Fälligkeit vorgewählt: %s" % (fsel.input_value() if fsel.count() else "-"))
    # Andere Position hinzufügen, dann muss deren Auftrag zuoberst stehen
    z = dlg.locator("[data-erp-lspos]", has_text="2026000701")
    z.locator("input[type=checkbox]").check()
    z.locator("[data-erp-lsteil='0'] input").first.fill("30")
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1500)
    lsw.locator("[data-erp-aktion='lspos']").click(); pg.wait_for_selector("h2:has-text('Positionen zu Lieferschein')", timeout=8000)
    erste = dlg.locator("[data-erp-lspos]").first
    pruefe("2026000701" in erste.inner_text() and erste.get_attribute("data-erp-ls-vorschlag") == "0", "danach neuer Auftrag zuoberst: %s" % erste.inner_text()[:60])
    pruefe(dlg.locator("[data-erp-lspos]", has_text="2026000700").get_attribute("data-erp-ls-vorschlag") is None, "alter nicht mehr markiert")
    pg.screenshot(path="/tmp/ls_vorschlag.png")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
