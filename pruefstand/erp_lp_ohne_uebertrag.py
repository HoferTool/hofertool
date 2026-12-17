# Lieferplan ohne Übertrag (1.1285.0, Patrick 17. Dezember 2026): Eine Lieferung zählt nur zu ihrer gewählten
# Fälligkeit. Überlieferung erledigt die Fälligkeit, deckt aber nicht die nächste; Unterlieferung fragt
# „Teillieferung“ oder „Fälligkeit erledigen“. Erfundene Daten.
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
TEST.daten.erp_belege.push(
  { id: 'ab2', typ: 'auftrag', nr: '2026000700', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-28', daten: { anschrift: { name: 'Muster Antriebe AG' } } },
  { id: 'ls1', typ: 'lieferschein', nr: '2026000801', partner_id: 'k1', bezug_id: 'ab2', status: 'offen', datum: '2026-12-02', daten: {} },
  { id: 'ls2', typ: 'lieferschein', nr: '2026000802', partner_id: 'k1', bezug_id: 'ab2', status: 'offen', datum: '2026-12-10', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 1000, einheit: 'Stk', preis: 3.72, termin: '2026-12-01',
    daten: { abrufe: [{ termin: '2026-12-01', menge: 250 }, { termin: '2026-12-15', menge: 250 }, { termin: '2027-01-15', menge: 250 }, { termin: '2027-02-15', menge: 250 }] } },
  { id: 'lp1', beleg_id: 'ls1', pos: 1, artikel_id: 'a2', menge: 260, einheit: 'Stk', bezug_id: 'ap9', daten: { charge: '2026FA01', idx: 'A', faelligkeit: { i: 0, termin: '2026-12-01' } } },
  { id: 'lp2', beleg_id: 'ls2', pos: 1, artikel_id: 'a2', menge: 19, einheit: 'Stk', bezug_id: 'ap9', daten: { charge: '2026FA01', idx: 'A', faelligkeit: { i: 1, termin: '2026-12-15' } } });
TEST.daten.erp_bewegungen = [
  { id: 'bw2', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA02', menge: 400, art: 'fertig', datum: '2026-11-21' }];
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
    def auftrag():
        pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
        while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
        pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
        pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000700").first.click(); pg.wait_for_timeout(800)
        return pg.locator("ul.erp-abrufe li").all_inner_texts()
    li = auftrag()
    print(li)
    pruefe(len(li) == 4 and "✓" in li[0], "260 auf 250: erste Fälligkeit erledigt")
    pruefe("(19 geliefert)" in li[1], "Überlieferung 10 zählt nicht auf die zweite: %s" % li[1:2])
    pruefe("geliefert" not in li[2] and "✓" not in li[2], "dritte unberührt")
    offen = pg.locator("[data-erp-offen]").first.inner_text() if pg.locator("[data-erp-offen]").count() else ""
    # 231 + 250 + 250
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    zt = pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000700").first.inner_text()
    pruefe("731" in zt, "Offen 231 + 250 + 250 = 731: %s" % zt.replace("\n", " ")[:160])
    # Lieferschein: 100 auf die dritte Fälligkeit, Frage → Fälligkeit erledigen
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700").first.click()
    pg.wait_for_selector("[data-erp-lspos]")
    sel = pg.locator("[data-erp-lsfaellig] select")
    opt = sel.locator("option").all_inner_texts()
    pruefe(len(opt) == 3, "zweite (Rest), dritte, vierte wählbar: %s" % opt)
    sel.select_option("2"); pg.wait_for_timeout(200)
    pg.locator("[data-erp-lsteil='0'] input").first.fill("100")
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click(); pg.wait_for_timeout(500)
    fr = pg.locator("[data-unterlieferung]")
    pruefe(fr.count() == 1 and "150" in fr.inner_text(), "Frage nennt fehlende 150: %s" % (fr.inner_text().replace("\n", " ")[:200] if fr.count() else ""))
    pruefe(pg.locator("[data-unter-ab]").inner_text() == "Fälligkeit erledigen", "Knopf Fälligkeit erledigen")
    pg.locator("[data-unter-ab]").click(); pg.wait_for_timeout(1500)
    f = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.bezug_id === 'ap9' && p.menge === 100).map(p => p.daten.faelligkeit)")
    pruefe(len(f) == 1 and f[0].get("i") == 2 and f[0].get("erledigt") is True, "Fälligkeit als erledigt gemerkt: %s" % f)
    li = auftrag()
    print(li)
    pruefe("✓" in li[2] and "Unterlieferung (100 geliefert)" in li[2], "dritte erledigt mit Unterlieferung: %s" % li[2:3])
    pruefe("✓" not in li[3] and "geliefert" not in li[3], "vierte bleibt ganz offen")
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    zt = pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000700").first.inner_text()
    pruefe("481" in zt, "Offen danach 231 + 250 = 481: %s" % zt.replace("\n", " ")[:160])
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
