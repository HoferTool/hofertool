# Wareneingang wieder löschen (1.1268.0, Patrick 16. Dezember 2026: „ich muss einen wareneingang auch wieder
# löschen können“). Bestellung 1'000 Stk, abgeschlossen, mit einem gebuchten Eingang (600, Lagerbuchung), einem
# Eingang „Direkt zum nächsten ZA“ (300, ohne Lagerbuchung) und einer Gewatec-Lieferung (50, ohne Löschknopf).
# Prüft: Rückfrage, Lagerbuchung weg, Eingang aus daten.eingaenge_rm weg, Lieferungen/Offen neu, Bestellung
# wieder offen, Speichern danach schreibt den gelöschten Eingang nicht zurück. Erfundene Daten.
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
    daten: { pe: 1, abrufe: [{ termin: '2026-12-01', menge: 1000, bemerkung: '' }],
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
    pruefe(t("[data-erp-lp-lieferungen]") == "950", "vorher Lieferungen 950: %s" % t("[data-erp-lp-lieferungen]"))
    pruefe(t("[data-erp-lp-offen]") == "50", "vorher Offen 50: %s" % t("[data-erp-lp-offen]"))
    pruefe(lp.locator("[data-erp-we-weg]").count() == 2, "zwei Löschknöpfe, keiner bei Gewatec (%d)" % lp.locator("[data-erp-we-weg]").count())
    pg.screenshot(path="/tmp/we-weg-vorher.png")
    # Abbrechen löscht nichts
    lp.locator("[data-erp-we-weg='WE-2026009771-10']").click(); pg.wait_for_selector(".dialog [data-ja]")
    txt = pg.locator(".dialog").last.inner_text()
    pruefe("Lagerbuchung" in txt and "wieder auf offen" in txt, "Rückfrage nennt Lagerbuchung und offen: %s" % txt.replace("\n", " ")[:200])
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pruefe(len(D("erp_bewegungen")) == 1, "Abbrechen lässt die Buchung")
    # Gebuchten Eingang löschen
    lp.locator("[data-erp-we-weg='WE-2026009771-10']").click(); pg.wait_for_selector(".dialog [data-ja]"); pg.click(".dialog [data-ja]"); pg.wait_for_timeout(1500)
    pruefe(not any(b["id"] == "bw1" for b in D("erp_bewegungen")), "Lagerbuchung gelöscht")
    st = [b for b in D("erp_belege") if b["id"] == "wb"][0]["status"]
    pruefe(st == "offen", "Bestellung wieder offen: %s" % st)
    lp = pg.locator("[data-erp-lp]").first
    pruefe(t("[data-erp-lp-lieferungen]") == "350", "Lieferungen 350: %s" % t("[data-erp-lp-lieferungen]"))
    pruefe(t("[data-erp-lp-offen]") == "650", "Offen 650: %s" % t("[data-erp-lp-offen]"))
    # Direkt-Eingang löschen
    lp.locator("[data-erp-we-weg='WE-2026009771-10b']").click(); pg.wait_for_selector(".dialog [data-ja]")
    pruefe("keine Lagerbuchung" in pg.locator(".dialog").last.inner_text(), "Rückfrage: keine Lagerbuchung")
    pg.click(".dialog [data-ja]"); pg.wait_for_timeout(1500)
    pos = [x for x in D("erp_positionen") if x["id"] == "wp1"][0]
    pruefe((pos["daten"] or {}).get("eingaenge_rm") == [], "Eingang an der Position weg: %s" % (pos["daten"] or {}).get("eingaenge_rm"))
    lp = pg.locator("[data-erp-lp]").first
    pruefe(t("[data-erp-lp-lieferungen]") == "50", "Lieferungen 50: %s" % t("[data-erp-lp-lieferungen]"))
    pruefe(lp.locator("[data-erp-we-weg]").count() == 0, "keine Löschknöpfe mehr")
    pg.screenshot(path="/tmp/we-weg-nachher.png")
    # Speichern schreibt den Eingang nicht zurück
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1500)
    pos = [x for x in D("erp_positionen") if x["id"] == "wp1"][0]
    pruefe(not (pos["daten"] or {}).get("eingaenge_rm"), "nach Speichern bleibt der Eingang weg: %s" % (pos["daten"] or {}).get("eingaenge_rm"))
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
