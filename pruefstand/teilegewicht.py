# Teilegewicht nachfragen (1.1065.0, Wunsch Patrick 4. Dezember 2026): fehlt im ERP-Artikel
# das Teilegewicht, fragt ein Fenster bei Erstteilprüfung und beim Lieferschein danach.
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
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'ab2', typ: 'auftrag', nr: '2026000700', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-28', daten: { anschrift: { name: 'Muster Antriebe AG' } } });
TEST.daten.erp_positionen.push({ id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 300, einheit: 'Stk', preis: 3.72, termin: '2026-12-01', daten: {} });
TEST.daten.erp_bewegungen = [{ id: 'bw1', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA01', menge: 400, art: 'fertig', datum: '2026-11-20' }];
TEST.teilegewichtAus = false;
{ const a = TEST.daten.erp_artikel.find(x => x.id === 'a2'); a.daten = { ...(a.daten || {}) }; delete a.daten.gewicht; }
"""
STAMM = {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle"], "kopf": {"bezeichnung": "Testwelle", "index": "B"},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Messschieber"}]}

def neu(p, body):
    pg = p.new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return pg

def gewicht_fenster(pg):
    try: pg.wait_for_selector(".dialog-huelle input[id$='gramm']", timeout=5000); return True
    except Exception: return False

with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich")
    # ---------- A: Erstteilprüfung ----------
    pg = neu(ctx, FAKE)
    pg.evaluate("""s => { TEST.teilegewichtAus = false; TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
        TEST.daten.erp_artikel = (TEST.daten.erp_artikel || []).concat([{ id: 'ta1', art: 'hofer', nr: '99999-0001', idx: 'B', aktiv: true, bezeichnung: 'Testwelle', daten: {} }]);
        // Nachbau von sql/teilegewicht-setzen.sql
        TEST.rpc.artikel_gewicht_setzen = (a) => { const x = TEST.daten.erp_artikel.find(y => y.id === a.p_id); if (!x) return 'fehlt';
          if (Number((x.daten || {}).gewicht) > 0) return 'schon'; x.daten = { ...(x.daten || {}), gewicht: a.p_kg }; return 'ok'; };
        const m = (TEST.daten.machines || [])[0];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'ruesten', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]")
    pruefe(gewicht_fenster(pg), "Erstteil: Fenster Teilegewicht geht auf")
    txt = pg.inner_text(".dialog-huelle") if pg.locator(".dialog-huelle").count() else ""
    pruefe("99999-0001" in txt and "Erstteilprüfung" in txt and "Später" in txt, "Fenster nennt Artikel und Anlass: %s" % txt[:160].replace("\n", " "))
    pg.screenshot(path="/tmp/teilegewicht_fenster.png")
    pg.fill(".dialog-huelle input[id$='gramm']", "12,5"); pg.click(".dialog-huelle [data-ja]")
    pg.wait_for_selector("[data-pbcheckliste], #pb-blatt", timeout=8000); pg.wait_for_timeout(400)
    g = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'ta1').daten.gewicht")
    pruefe(g == 0.0125, "Gewicht am Artikel gespeichert (kg/Stk): %s" % g)
    rp = pg.evaluate("TEST.protokoll.filter(x => x.art === 'rpc' && x.name === 'artikel_gewicht_setzen').length")
    pruefe(rp == 1, "über die Server-Funktion gespeichert (%d)" % rp)
    pruefe(pg.locator("[data-pbcheckliste], #pb-blatt").count() >= 1, "Prüfung geht danach weiter")
    pg.close()
    # ---------- B: Lieferschein (ohne Server-Funktion, direkt) ----------
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg = neu(ctx, body)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700").first.click()
    pg.wait_for_selector("[data-erp-lspos]")
    pruefe(gewicht_fenster(pg), "Lieferschein: Fenster Teilegewicht geht auf")
    pg.fill(".dialog-huelle input[id$='gramm']", "12"); pg.locator(".dialog-huelle:has(input[id$='gramm']) [data-ja]").click(); pg.wait_for_timeout(800)
    g = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'a2').daten.gewicht")
    pruefe(g == 0.012, "Gewicht am Artikel gespeichert: %s" % g)
    nt = pg.locator("[data-erp-ls-netto]").inner_text()
    pruefe("3.6 kg" in nt, "Nettogewicht gleich mit neuem Gewicht: %s" % nt)
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click(); pg.wait_for_timeout(1500)
    pruefe(pg.locator(".dialog-huelle input[id$='gramm']").count() == 0, "beim Erstellen nicht nochmals gefragt")
    ls = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.bezug_id === 'ap9').length")
    pruefe(ls == 1, "Lieferschein erstellt (%d Position)" % ls)
    pg.close()
    # ---------- C: „Später“ hält nichts auf ----------
    pg = neu(ctx, body)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700").first.click()
    pg.wait_for_selector("[data-erp-lspos]")
    pruefe(gewicht_fenster(pg), "wieder gefragt, solange kein Gewicht da ist")
    pg.locator(".dialog-huelle:has(input[id$='gramm']) [data-nein]").click(); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-erp-lspos]").count() == 1, "nach „Später“ bleibt das Lieferschein-Fenster offen")
    pg.close()
    br.close()

for e in PFL: print("JS-Fehler: " + e)
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
