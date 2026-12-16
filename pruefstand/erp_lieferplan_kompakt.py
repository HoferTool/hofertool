# Lieferplan kompakt (1.1262.0, Patrick 16. Dezember 2026): jede Lieferung rechts auf der Höhe ihrer
# Fälligkeit, Darüberfahren hebt das Paar hervor. Erfundene Daten nach dem Muster von Patricks Bild:
# kleine Überlieferungen (5'010 auf 5'000), eine Restlieferung (651) und zwei Lieferungen auf einer Fälligkeit.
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

# erwartete Fälligkeit je Lieferung (nach Datum): 5'010→1, 2'000+3'000→2, 5'010→3, 5'000→4, 651→4, 2'995→5
ERW = [0, 1, 1, 2, 3, 3, 4]
with sync_playwright() as p:
    for breite, hoehe in ((1440, 900), (1024, 768)):
        br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
        pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
        pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
        body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
            pg.route(u, lambda r: r.abort())
        print("---", breite)
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
        pg.locator("#inhalt input[type=search]").first.fill("2026009819"); pg.wait_for_timeout(500)
        pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026009819").first.click(); pg.wait_for_timeout(800)
        pg.locator("[data-erp-typ='auftrag'] [data-erp-zeile]").first.click(); pg.wait_for_timeout(800)
        pg.wait_for_selector("[data-erp-lp]", timeout=8000)
        lp = pg.locator("[data-erp-lp]").first
        lp.scroll_into_view_if_needed()
        lief = lp.locator("[data-erp-lp-lief]")
        zu = [int(lief.nth(i).get_attribute("data-erp-lp-zu")) for i in range(lief.count())]
        pruefe(zu == ERW, "Zuordnung der Lieferungen %s" % zu)
        pruefe(lp.locator("[data-erp-lp-zeile]").count() == 7, "sieben Fälligkeiten")
        pruefe(lp.locator("[data-erp-lp-fuell]").count() >= 2, "Füllzeilen für zweite Lieferungen")
        # gleiche Höhe: die n-te Zeile links und rechts haben dieselbe Oberkante
        links = lp.locator(".lp-teil").nth(0).locator("tbody tr")
        rechts = lp.locator(".lp-teil").nth(1).locator("tbody tr")
        ab = []
        for i in range(rechts.count()):
            a, b = links.nth(i).bounding_box(), rechts.nth(i).bounding_box()
            ab.append(round(abs(a["y"] - b["y"]) + abs(a["height"] - b["height"]), 1))
        pruefe(max(ab) <= 1.5, "Zeilen links und rechts auf gleicher Höhe (Abweichung %s)" % ab)
        h = links.nth(0).bounding_box()["height"]
        pruefe(h <= 29, "Zeilen kompakt (%.1f px)" % h)
        # Darüberfahren rechts hebt die Fälligkeit hervor
        lief.nth(5).hover(); pg.wait_for_timeout(150)
        pruefe("lp-hell" in (lp.locator("[data-erp-lp-zeile='3']").get_attribute("class") or ""), "Lieferung 651 hebt Fälligkeit 4 hervor")
        pruefe(lp.locator("[data-erp-lp-zeile].lp-hell").count() == 1, "nur eine Fälligkeit hervorgehoben")
        pg.screenshot(path="/tmp/lp-hover-%d.png" % breite)
        # umgekehrt: Fälligkeit 2 hebt beide Lieferungen hervor
        lp.locator("[data-erp-lp-zeile='1'] td").nth(1).hover(); pg.wait_for_timeout(150)
        pruefe(lp.locator("[data-erp-lp-lief].lp-hell").count() == 2, "Fälligkeit 2 hebt beide Lieferungen hervor")
        # Fälligkeit ohne Lieferung hebt nichts hervor
        lp.locator("[data-erp-lp-zeile='6'] td").nth(1).hover(); pg.wait_for_timeout(150)
        pruefe(lp.locator(".lp-hell").count() == 0, "Fälligkeit ohne Lieferung: nichts hervorgehoben")
        br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
