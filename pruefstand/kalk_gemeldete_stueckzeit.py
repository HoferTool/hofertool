# Gemeldete Stückzeiten neben „Drehen komplett“ (1.1165.0, Wunsch Patrick 10. Dezember 2026):
# beim Darüberfahren über das Feld Stückzeit ein Fenster wie in der Planwand mit allen
# Meldungen chronologisch samt FA und Auftragsdaten; ohne Meldungen „Noch keine Daten“.
# Erfundene Daten.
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
TEST.daten.kalk_maschinen = [{ id: 'm1', name: 'SW-20', sort: 1, daten: { modus: 'hand', fix: '20', var: '5', ruest: '62' } }];
TEST.daten.kalkulationen = [
  { id: 'w1', nr: '20269901', kunde: 'Muster AG', artikel: '10001-0001', geaendert_am: '2026-01-01T00:00:00Z', daten: { kopf: { kunde: 'Muster AG', artikel: '10001-0001' },
    material: {}, preis: { pe: '100', rundung: '0.01', gewinn: '0' }, staffeln: [{ menge: '1000', lose: '1' }, { menge: '5000', lose: '1' }],
    ags: [{ key: 'd1', art: 'intern', bez: 'Drehen komplett', masch: 'm1', te: '36', erst: '0', folge: '0', fgk: '0', werkzPausch: '500', multi: true },
           { key: 'd2', art: 'intern', bez: 'Drehen komplett', masch: 'm1', te: '36', erst: '2', fgk: '0', satzVar: '9' }] } }];
TEST.daten.kalkulationen.push({ id: 'w2', nr: '20269902', kunde: 'Muster AG', artikel: '10003-0003', geaendert_am: '2026-01-01T00:00:00Z',
  daten: { kopf: { kunde: 'Muster AG', artikel: '10003-0003' }, material: {}, preis: { pe: '100', rundung: '0.01', gewinn: '0' },
    staffeln: [{ menge: '1000', lose: '1' }], ags: [{ key: 'e1', art: 'intern', bez: 'Drehen komplett', masch: 'm1', te: '20', fgk: '0' }] } });
const J0 = TEST.daten.jobs[0];
J0.target_quantity = 4321; J0.started_at = '2026-12-01T07:00:00Z'; J0.ended_at = '2026-12-08T09:00:00Z';
TEST.daten.stueckzeit_meldungen = [
  { id: 2, hoco_nr: '10001-0001', machine_id: TEST.daten.machines[0].id, job_id: J0.id, fa_nr: '2026009999', sekunden: 41, quelle: 'beenden', am: '2026-12-08T10:00:00Z' },
  { id: 1, hoco_nr: '10001-0001', machine_id: TEST.daten.machines[1].id, job_id: null, fa_nr: null, sekunden: 38, quelle: 'bisher', am: '2026-10-20T10:00:00Z' },
  { id: 3, hoco_nr: '10002-0002', machine_id: TEST.daten.machines[0].id, fa_nr: '2026001111', sekunden: 99, quelle: 'pad', am: '2026-12-01T10:00:00Z' }];
const a1 = TEST.daten.erp_artikel.find(x => x.id === 'a1');
a1.daten = { ...(a1.daten || {}), pe: 100, preisliste: { pe: 100, staffeln: [{ ab: 1000, preis: 80, werkz: 500 }, { ab: 50000, preis: 60, werkz: 450 }] } };
const ap1 = TEST.daten.erp_positionen.find(x => x.id === 'ap1');
ap1.daten = { ...ap1.daten, preisAuto: true };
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
    # --- Kalkulation ---
    def oeffnen(nr, kid):
        for _ in range(3):
            if pg.locator(".kalk-huelle").count() == 0: break
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
        pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche"); pg.wait_for_timeout(500)
        pg.fill("#kalk-suche", nr); pg.wait_for_selector("[data-kalk='%s']" % kid); pg.click("[data-kalk='%s']" % kid); pg.wait_for_selector("#kalk-band")
        pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_selector("#kalk-ags")
    oeffnen("20269901", "w1")
    pg.click("[data-ag-auf='1']"); pg.wait_for_selector("#kalk-ag-te-1")
    pg.wait_for_timeout(900)
    pruefe(pg.locator(".kalk-gemeldet").count() == 0, "kein eigenes Feld mehr")
    pruefe(pg.locator(".kalk-gemeldet__fenster").count() == 0, "Fenster erst beim Darüberfahren")
    pg.hover("#kalk-ag-te-1"); pg.wait_for_selector("#kalk-gemeldet-fenster-1")
    e = pg.locator("#kalk-gemeldet-fenster-1 .kalk-gemeldet__eintrag").all_inner_texts()
    print(e)
    pruefe(len(e) == 2, "nur Meldungen dieses Artikels (2)")
    pruefe(len(e) == 2 and "20.10.2026" in e[0] and "08.12.2026" in e[1], "chronologisch, älteste zuerst")
    pruefe(len(e) == 2 and "2026009999" in e[1] and "41 s" in e[1], "FA und Sekunden")
    pruefe(len(e) == 2 and "4'321" in e[1] and "01.12.2026 – 08.12.2026" in e[1], "Auftragsdaten")
    pruefe(len(e) == 2 and "Star" in e[0] and "Star" in e[1], "Maschinennamen")
    box = pg.locator("#kalk-gemeldet-fenster-1").bounding_box()
    pruefe(box and box["x"] >= 0 and box["x"] + box["width"] <= 1440, "Fenster im Bildschirm")
    pg.mouse.move(5, 5); pg.wait_for_timeout(200)
    pruefe(pg.locator(".kalk-gemeldet__fenster").count() == 0, "Fenster geht beim Wegfahren zu")
    pruefe(box and box["width"] >= 500, "Fenster gross genug für Details")
    # ohne Meldungen
    # Gleiche Id schon anderswo (zweite offene Kalkulation): Pop-up muss trotzdem kommen (Fehler 1.1166.0)
    pg.evaluate("""() => { const x = document.createElement('input'); x.id = 'kalk-ag-te-0'; x.style.cssText = 'position:fixed;left:-50px;top:0;width:10px'; document.body.prepend(x); }""")
    oeffnen("20269902", "w2")
    pg.click("[data-ag-auf='0']"); pg.wait_for_selector("#kalk-ag-te-0"); pg.wait_for_timeout(700)
    pg.hover(".kalk-fenster #kalk-ag-te-0"); pg.wait_for_selector("#kalk-gemeldet-fenster-0")
    pruefe("Noch keine Daten" in pg.inner_text("#kalk-gemeldet-fenster-0"), "ohne Meldungen: Noch keine Daten")
    # Handy: Antippen öffnet, kein seitliches Rollen
    pg.mouse.move(5, 5); pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(300)
    oeffnen("20269901", "w1"); pg.click("[data-ag-auf='1']"); pg.wait_for_selector("#kalk-ag-te-1"); pg.wait_for_timeout(900)
    pg.locator("#kalk-ag-te-1").scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.locator("#kalk-ag-te-1").dispatch_event("mouseenter"); pg.wait_for_selector("#kalk-gemeldet-fenster-1")
    box = pg.locator("#kalk-gemeldet-fenster-1").bounding_box()
    pruefe(box and box["x"] >= 0 and box["x"] + box["width"] <= 390, "Handy: Fenster im Bildschirm")
    pruefe(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), "Handy: kein seitliches Rollen")
    pruefe(not PFL, "keine Fehler im Browser: %s" % PFL)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
