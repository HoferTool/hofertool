# Lieferplan Liste: Kundenfilter (1.1280.0, Patrick 17. Dezember 2026). Erfundene Daten.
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

SAAT += """
TEST.daten.erp_partner.push({ id: 'k2', art: 'kunde', nr: '10098', name: 'Probe Mechanik GmbH', aktiv: true, daten: {} });
TEST.daten.erp_belege.push({ id: 'gwb', typ: 'auftrag', nr: '2026009820', partner_id: 'k2', art: 'normal', status: 'offen', datum: '2026-02-13', daten: {} });
TEST.daten.erp_positionen.push({ id: 'gp2', beleg_id: 'gwb', pos: 1, artikel_id: 'a2', menge: 700, einheit: 'Stk', preis: 1, termin: '2026-12-20', daten: {} });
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
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='lieferplan']"); pg.wait_for_timeout(1000)
    f = "[data-logi-funktion='lieferplan']"
    pg.fill(f + " [data-logi-lp-von]", "2026-01-01"); pg.fill(f + " [data-logi-lp-bis]", "2027-12-31"); pg.wait_for_timeout(600)
    z = pg.locator(f + " .erp-tabelle tbody tr")
    n_alle = z.count()
    opts = pg.locator(f + " [data-logi-lp-kunde] option").all_inner_texts()
    pruefe(len(opts) == 3 and opts[0] == "Alle Kunden", "Auswahl: Alle + 2 Kunden (%s)" % opts)
    pruefe("Probe Mechanik" in pg.inner_text(f + " .erp-tabelle") and "Muster Antriebe" in pg.inner_text(f + " .erp-tabelle"), "ohne Filter beide Kunden (%d Zeilen)" % n_alle)
    pg.select_option(f + " [data-logi-lp-kunde]", "k2"); pg.wait_for_timeout(400)
    t = pg.inner_text(f + " .erp-tabelle tbody")
    pruefe(z.count() == 1 and "Probe Mechanik" in t and "Muster Antriebe" not in t, "nur Probe Mechanik (%d Zeilen)" % z.count())
    with pg.expect_popup() as pop:
        pg.click(f + " [data-logi-lp-drucken]")
    dr = pop.value; dr.evaluate("window.print = function(){}"); dr.wait_for_timeout(600)
    dt = dr.inner_text("body")
    pruefe("Probe Mechanik" in dt and "Muster Antriebe" not in dt, "Druck nur mit gewähltem Kunden")
    dr.close()
    pg.select_option(f + " [data-logi-lp-kunde]", ""); pg.wait_for_timeout(400)
    pruefe(z.count() == n_alle, "Alle Kunden zeigt wieder alles")
    pg.select_option(f + " [data-logi-lp-kunde]", "k1"); pg.wait_for_timeout(300)
    pg.screenshot(path="/tmp/lp-kunde.png")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
