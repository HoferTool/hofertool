# Lieferplan Liste (Logistik) enger (1.1276.0, Patrick 16. Dezember 2026): Zeilen 27 px am PC,
# auf Touch 32 px (iPad antippbar). Erfundene Daten aus erp_lieferplan_kompakt.py.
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
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push({ id: 'gwa', typ: 'auftrag', nr: '2026009819', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-02-13', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'gp1', beleg_id: 'gwa', pos: 1, artikel_id: 'a2', menge: 33651, einheit: 'Stk', preis: 52, termin: '2027-01-14',
    daten: { pe: 100, abrufe: [{ termin: '2026-03-06', menge: 5000, bemerkung: 'B1' },
               { termin: '2026-04-10', menge: 5000, bemerkung: 'B2' },
               { termin: '2026-06-12', menge: 5000, bemerkung: 'B3' },
               { termin: '2026-07-01', menge: 5651, bemerkung: 'B4' },
               { termin: '2026-10-16', menge: 3000, bemerkung: 'B5' },
               { termin: '2026-11-13', menge: 5000, bemerkung: 'B6' },
               { termin: '2027-01-14', menge: 5000, bemerkung: 'B7' }],
      lieferungen_gw: [{ nr: '2026014400', pos: 1, datum: '2026-03-03', menge: 5010 }, { nr: '2026014401', pos: 1, datum: '2026-04-08', menge: 2000 }, { nr: '2026014402', pos: 1, datum: '2026-04-20', menge: 3000 }, { nr: '2026014403', pos: 1, datum: '2026-06-24', menge: 5010 }, { nr: '2026014404', pos: 1, datum: '2026-07-02', menge: 5000 }, { nr: '2026014405', pos: 1, datum: '2026-08-26', menge: 651 }, { nr: '2026014406', pos: 1, datum: '2026-10-07', menge: 2995 }] } });
"""

with sync_playwright() as p:
    for name, opt, grenze in (("PC", {"viewport": {"width": 1440, "height": 900}}, 29), ("iPad", {**p.devices["iPad (gen 7) landscape"]}, 38)):
        br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
        pg = br.new_context(**opt).new_page()
        pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
        body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
            pg.route(u, lambda r: r.abort())
        print("---", name)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
        pg.click("[data-logi-kachel='lieferplan']"); pg.wait_for_timeout(1000)
        f = "[data-logi-funktion='lieferplan']"
        pg.fill(f + " [data-logi-lp-von]", "2026-01-01"); pg.fill(f + " [data-logi-lp-bis]", "2027-12-31"); pg.wait_for_timeout(600)
        z = pg.locator(f + " .erp-tabelle tbody tr")
        pruefe(z.count() >= 2, "Liste hat Zeilen (%d)" % z.count())
        hs = [z.nth(i).bounding_box()["height"] for i in range(min(z.count(), 6))]
        pruefe(max(hs) <= grenze, "Zeilen eng (%s px)" % hs)
        if name == "iPad": pruefe(min(hs) >= 31, "auf dem iPad antippbar (%s px)" % hs)
        pg.screenshot(path="/tmp/lp-liste-%s.png" % name)
        if name == "PC":
            # Druck „Offene Lieferungen“ enger (1.1277.0): Zeilen höchstens 5,5 mm (vorher 6,6 mm)
            with pg.expect_popup() as pop:
                pg.click(f + " [data-logi-lp-drucken]")
            dr = pop.value; dr.evaluate("window.print = function(){}"); dr.wait_for_timeout(600)
            zh = dr.evaluate("[...document.querySelectorAll('tr.z')].map(function(t){return t.getBoundingClientRect().height*25.4/96})")
            pruefe(zh and max(zh) <= 5.6, "Druckzeilen eng (%s mm)" % [round(x, 1) for x in zh])
            dr.screenshot(path="/tmp/lp-druck.png")
        br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
