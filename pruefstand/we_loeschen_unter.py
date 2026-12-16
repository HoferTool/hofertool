# Wareneingang löschen hebt den Abschluss mit Unterlieferung auf (1.1270.0, Patrick 16. Dezember 2026: Rest
# soll beim Wareneingang offen bleiben oder abgeschlossen werden; Löschen eines Eingangs macht den Rest wieder
# offen). Gleiche Daten wie we_loeschen.py, Position mit daten.erledigt_unter. Erfundene Daten.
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
TEST.daten.erp_lager = [{ id: 'L1', lagerart: 'R', platz: '3', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'wb', typ: 'bestellung', nr: '2026009771', partner_id: 'l1', art: 'einzel', status: 'abgeschlossen', datum: '2026-12-01', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'wp1', beleg_id: 'wb', pos: 10, artikel_id: 'a2', menge: 1000, einheit: 'Stk', preis: 1, termin: '2026-12-01',
    daten: { pe: 1, erledigt_unter: { am: '2026-12-15T10:00:00Z', von: 'Test' }, abrufe: [{ termin: '2026-12-01', menge: 1000, bemerkung: '' }],
      lieferungen_gw: [{ nr: 'GW77', datum: '2026-12-02', menge: 50, gw: 9 }],
      eingaenge_rm: [{ k: 'k1', datum: '2026-12-10', menge: 300, ls: 'WE-2026009771-10b', direkt: true, am: '2026-12-10T08:00:00Z' }] } });
TEST.daten.erp_bewegungen.push({ id: 'bw1', artikel_id: 'a2', lager_id: 'L1', charge: 'WE-2026009771-10', menge: 600, art: 'eingang',
  beleg_id: 'wb', position_id: 'wp1', created_at: '2026-12-16T09:00:00Z' });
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
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026009771"); pg.wait_for_timeout(500)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026009771").first.click(); pg.wait_for_timeout(800)
    pg.locator("[data-erp-typ='bestellung'] [data-erp-zeile]").first.click(); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-erp-lp]", timeout=8000)
    lp = pg.locator("[data-erp-lp]").first
    t = lambda s: lp.locator(s).inner_text().strip()
    D = lambda tab: pg.evaluate("() => TEST.daten.%s" % tab)
    D = lambda tab: pg.evaluate("() => TEST.daten.%s" % tab)
    # Mit Unterlieferung abgeschlossen: Lieferplan zeigt nichts mehr offen und keinen Rückstand (1.1274.2)
    pruefe(t("[data-erp-lp-offen]") == "0" and t("[data-erp-lp-rueck]") == "0", "abgeschlossen: Offen %s, Rückstände %s" % (t("[data-erp-lp-offen]"), t("[data-erp-lp-rueck]")))
    lp.locator("[data-erp-we-weg='WE-2026009771-10']").click(); pg.wait_for_selector(".dialog [data-ja]")
    txt = pg.locator(".dialog").last.inner_text()
    pruefe("Unterlieferung wird aufgehoben" in txt, "Rückfrage nennt die Unterlieferung: %s" % txt.replace("\n", " ")[:250])
    pg.click(".dialog [data-ja]"); pg.wait_for_timeout(1500)
    pos = [x for x in D("erp_positionen") if x["id"] == "wp1"][0]
    pruefe(not (pos["daten"] or {}).get("erledigt_unter"), "Abschluss mit Unterlieferung aufgehoben")
    pruefe(len((pos["daten"] or {}).get("eingaenge_rm") or []) == 1, "anderer Eingang bleibt")
    st = [b for b in D("erp_belege") if b["id"] == "wb"][0]["status"]
    pruefe(st == "offen", "Bestellung wieder offen: %s" % st)
    o = pg.locator("[data-erp-lp] [data-erp-lp-offen]").first.inner_text().strip()
    pruefe(o != "0", "danach wieder offen im Lieferplan: %s" % o)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
