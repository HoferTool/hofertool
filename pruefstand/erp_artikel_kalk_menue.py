# Kalkulationen per Rechtsklick auf die Artikel-Nr. im ERP-Artikel (1.1064.0, Wunsch
# Patrick 4. Dezember 2026). Menü zeigt die Kalkulationen zum Artikel, Wahl öffnet sie
# im Reiter Kalkulation. Langes Drücken (iPad) öffnet dasselbe Menü. Erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };
TEST.daten.kalk_maschinen = [{ id: 'm1', name: 'SW-20', sort: 1, daten: { modus: 'hand', fix: '50', var: '20', ruest: '60' } }];
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10332', name: 'Gysin AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'z-hofer', art: 'hofer', nr: '10332-0706', kunde_id: 'k1', idx: '02', bezeichnung: 'Ring Gear', aktiv: true,
  kalkulation_id: 'kk1', daten: {}, arbeitsplan: [] },
  { id: 'z-leer', art: 'hofer', nr: '10332-0999', kunde_id: 'k1', bezeichnung: 'Ohne Kalk', aktiv: true, daten: {}, arbeitsplan: [] }];
TEST.daten.kalkulationen = [
  { id: 'kk1', nr: '20260011', kunde: 'Gysin AG', artikel: '10332-0706', geaendert_am: '2026-10-01T08:00:00Z',
    daten: { kopf: { artikel: '10332-0706', bezeichnung: 'Ring Gear', kunde: 'Gysin AG' }, staffeln: [], ags: [] } },
  { id: 'kk4', nr: '20260044', kunde: 'Gysin AG', artikel: '10332-0706', geaendert_am: '2026-11-15T08:00:00Z',
    daten: { kopf: { artikel: '10332-0706', bezeichnung: 'Ring Gear neu', kunde: 'Gysin AG' }, staffeln: [], ags: [] } },
  { id: 'kk2', nr: '20260012', kunde: 'Muster AG', artikel: '55555-0001', geaendert_am: '2026-10-02T08:00:00Z',
    daten: { kopf: { artikel: '55555-0001' }, ags: [] } } ];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for art in ["pc", "ipad"]:
        if art == "pc":
            ctx = br.new_context(viewport={"width": 1440, "height": 900})
        else:
            ctx = br.new_context(viewport={"width": 1024, "height": 1366}, has_touch=True, is_mobile=True)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp/artikel", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        pg.locator("input.erp-suche").first.fill("10332"); pg.wait_for_timeout(400)
        pg.locator("[data-erp-zeile='z-hofer']").first.click(); pg.wait_for_selector("[data-erp-artfenster]"); pg.wait_for_timeout(700)
        feld = pg.locator("[data-erp-artfenster] [data-erp-feld='nr']")
        if art == "pc":
            feld.click(button="right")
        else:
            b = feld.bounding_box()
            x, y = b["x"] + 20, b["y"] + b["height"] / 2
            pg.evaluate("""([x, y]) => { const el = document.elementFromPoint(x, y);
              el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch', clientX: x, clientY: y, isPrimary: true })); }""", [x, y])
            pg.wait_for_timeout(800)
        pg.wait_for_timeout(300)
        eintraege = pg.locator(".gf-menue [data-gf-menue]").all_inner_texts()
        kalk = [t for t in eintraege if t.startswith("🧮")]
        pruefe(len(kalk) == 2, art + ": Menü zeigt 2 Kalkulationen: %s" % kalk)
        pruefe(kalk and "20260044" in kalk[0], art + ": neueste zuerst")
        pruefe(any("20260011" in t and "✓" in t for t in kalk), art + ": übernommene mit Häkchen")
        pruefe(not any("20260012" in t for t in eintraege), art + ": fremde Kalkulation nicht im Menü")
        pruefe(any("Artikel-Cockpit" in t for t in eintraege), art + ": bisherige Einträge bleiben")
        pg.locator(".gf-menue [data-gf-menue]", has_text="20260044").click()
        pg.wait_for_selector(".kalk-huelle", timeout=8000); pg.wait_for_timeout(1500)
        txt = pg.locator(".kalk-huelle").inner_text()
        pruefe("20260044" in txt or "Ring Gear neu" in txt or pg.locator(".kalk-huelle input[value='Ring Gear neu']").count() > 0, art + ": gewählte Kalkulation geht auf")
        pruefe(pg.locator("[data-erp-reiter='kalk'].aktiv").count() == 1, art + ": ERP steht im Reiter Kalkulation")
        if art == "pc":
            pg.screenshot(path="/tmp/kalk_menue_offen.png")
        ctx.close()
    # Artikel ohne Kalkulation
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); pg = ctx.new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp/artikel", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.locator("input.erp-suche").first.fill("10332"); pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile='z-leer']").first.click(); pg.wait_for_selector("[data-erp-artfenster]"); pg.wait_for_timeout(700)
    pg.locator("[data-erp-artfenster] [data-erp-feld='nr']").click(button="right"); pg.wait_for_timeout(300)
    t = pg.locator(".gf-menue").inner_text()
    pruefe("Keine Kalkulation" in t, "ohne Kalkulation: Hinweis im Menü")
    pg.screenshot(path="/tmp/kalk_menue_leer.png")
    br.close()
pruefe(not PFL, "keine Seitenfehler: %s" % PFL)
print("Fehler:", "; ".join(fehler) if fehler else "keine")
