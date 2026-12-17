# Lieferscheinliste: eine Zeile je Position mit Kunden-Art.-Nr. und Zeichnungsnr., Suche danach zeigt nur die
# passende Position (1.1207.0, Patrick 13. Dezember 2026: „die suchleiste der lieferscheine soll in lieferschein
# positionen gesplittet sein …“). Erfundene Daten.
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
TEST.daten.erp_belege.push(
 { id: 'abX', typ: 'auftrag', nr: '2026000777', partner_id: 'k1', status: 'offen', datum: '2026-11-01', daten: { ihre_nr: '4600099999', ihre_datum: '2026-10-29' } },
 { id: 'lsX', typ: 'lieferschein', nr: '2026015482', partner_id: 'k1', status: 'offen', datum: '2026-12-11', daten: {} },
 { id: 'faX', typ: 'fertigung', nr: '2026990011', partner_id: null, status: 'offen', datum: '2026-11-02', bezug_id: 'abX', daten: {} },
 { id: 'lsY', typ: 'lieferschein', nr: '2026015483', partner_id: 'k1', status: 'offen', datum: '2026-12-11', daten: {} });
TEST.daten.erp_positionen.push(
 { id: 'apX', beleg_id: 'abX', pos: 1, artikel_id: 'a2', menge: 5000, einheit: 'Stk', preis: 153, daten: { pe: 100 } },
 { id: 'lpX', beleg_id: 'lsX', pos: 1, artikel_id: 'a2', menge: 1100, einheit: 'Stk', preis: 153, bezug_id: null, daten: { pe: 100, auftrag_offen: 'apX', gewatec: { LSID: '2026015482' } } },
 { id: 'fpX', beleg_id: 'faX', pos: 1, artikel_id: 'a2', menge: 5000, einheit: 'Stk', bezug_id: 'apX', daten: {} },
 { id: 'lpY', beleg_id: 'lsY', pos: 1, artikel_id: 'a2', menge: 10000, einheit: 'Stk', preis: 0.52, bezug_id: null, daten: { pe: 1, gewatec: { LSID: '2026015483' } } });
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten.sammel = false;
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
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='lieferschein']"); pg.wait_for_timeout(300)
    suche = pg.locator(".mat-kopf input[type=search], .mat-kopf input").first
    suche.fill("2026015407"); pg.wait_for_timeout(800)
    z = pg.locator("tr:has-text('2026015407')")
    pruefe(z.count() == 2, "zwei Zeilen für zwei Positionen: %d" % z.count())
    if z.count() == 2:
        ka = [z.nth(i).locator("[data-erp-kunden-art]").inner_text() for i in range(2)]
        zn = [z.nth(i).locator("[data-erp-zeichnung]").inner_text() for i in range(2)]
        pruefe(ka == ["416.0000.02", "420.0000.02"], "Kunden-Art.-Nr. je Position %r" % ka)
        pruefe(zn == ["416.0000.02", "420.0000.00"], "Zeichnungsnr. je Position %r" % zn)
        bz = [z.nth(i).locator("[data-erp-bezeichnung]").inner_text() for i in range(2)]
        pruefe(bz == ["Getriebedeckel Ø 16 x 7 blank", "Gehäuse Ø 32 x 24.85 blank"], "Bezeichnung je Position %r" % bz)
    kopf = pg.locator("table thead").first.inner_text()
    pruefe("Bezeichnung" in kopf and "Kunden-Art.-Nr." in kopf and "Zeichnungsnr." in kopf and "Pos." in kopf, "Spaltenköpfe")
    suche.fill("420.0000.02"); pg.wait_for_timeout(800)
    z = pg.locator("tr:has-text('2026015407')")
    pruefe(z.count() == 1 and "420.0000.00" in z.first.inner_text(), "Suche nach Kunden-Art.-Nr. zeigt nur Pos. 20")
    suche.fill("420.0000.00"); pg.wait_for_timeout(800)
    pruefe(pg.locator("tr:has-text('2026015407')").count() == 1, "Suche nach Zeichnungsnr. findet die Position")
    # Teilebezeichnung (1.1278.0, Patrick 17. Dezember 2026)
    suche.fill("getriebedeckel"); pg.wait_for_timeout(800)
    z = pg.locator("tr:has-text('2026015407')")
    pruefe(z.count() == 1 and "Getriebedeckel" in z.first.inner_text(), "Suche nach Teilebezeichnung zeigt nur Pos. 10")
    suche.fill("Gehäuse 32"); pg.wait_for_timeout(800)
    pruefe(pg.locator("tr:has-text('2026015407')").count() == 1, "Suche mit zwei Wörtern der Bezeichnung")
    pg.locator("[data-erp-zeile='ls1']").click(); pg.locator("[data-erp-beleg]").last.wait_for(timeout=8000)
    pruefe(pg.locator("[data-erp-beleg]").count() >= 1, "Klick öffnet den Lieferschein")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
