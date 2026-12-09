# Suche im Fenster „Positionen zu Lieferschein“ (1.1147.0, Patrick 9. Dezember 2026: „beim lieferschein position
# hinzufügen, will ich in der liste suchen können“). Angehakte Positionen bleiben beim Filtern erhalten und sichtbar.
# Erfundene Daten.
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
    such = dlg.locator("[data-erp-ls-suche] input[type=search]")
    pruefe(such.count() == 1, "Suchfeld da")
    alle = dlg.locator("[data-erp-lspos]").count()
    pruefe(alle >= 2, "mehrere offene Positionen: %d" % alle)
    such.fill("BEST-999"); pg.wait_for_timeout(200)
    z = dlg.locator("[data-erp-lspos]").all_inner_texts()
    pruefe(len(z) == 1 and "2026000701" in z[0], "Bestellnr. Kunde filtert: %s" % [x[:40] for x in z])
    dlg.locator("[data-erp-lspos] input[type=checkbox]").first.check()
    dlg.locator("[data-erp-lspos] [data-erp-lsteil='0'] input").first.fill("30")
    such.fill("420.0000"); pg.wait_for_timeout(200)
    z = dlg.locator("[data-erp-lspos]").all_inner_texts()
    pruefe(len(z) == 2 and any("2026000701" in x for x in z) and any("2026000700" in x for x in z), "angehakte bleibt sichtbar, Zeichnung filtert: %s" % [x[:40] for x in z])
    pruefe("1 angehakt" in dlg.locator("[data-erp-ls-suche]").inner_text(), "Anzahl angehakt: %s" % dlg.locator("[data-erp-ls-suche]").inner_text())
    such.fill("gibtsnicht"); pg.wait_for_timeout(200)
    pruefe(dlg.locator("[data-erp-lspos]").count() == 1, "nur die angehakte bleibt")
    pg.screenshot(path="/tmp/ls_suche.png")
    such.fill(""); pg.wait_for_timeout(200)
    pruefe(dlg.locator("[data-erp-lspos]").count() == alle, "leere Suche zeigt wieder alle")
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1500)
    lp = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.bezug_id === 'ap10').map(p => p.menge)")
    pruefe(lp == [30], "angehakte Position nach Filtern hinzugefügt: %s" % lp)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
