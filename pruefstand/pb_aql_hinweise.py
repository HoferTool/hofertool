# Hinweise aus dem Artikel auch im AQL-Bericht (seit 1.1292.0, Patrick 17. Dezember 2026:
# bei 10844-0001 stand in den Prüfvorgaben neu „Ø 13 auf Grate überprüfen“, im AQL-Bericht
# kam es nirgends). AQL zeigt die Prüfhinweise wie eine Endkontrolle. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

HOCO = "88888-0001"
STAMM = {"hoco_nr": HOCO, "arten": ["aql"], "aql": None, "niveau": None, "kopf": {"bezeichnung": "Testbolzen", "index": "A"},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø13 ±0.05", "pm": "Messschieber", "aql": True}]}

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}, timezone_id="Europe/Zurich").new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("""s => {
      const vs = { pruef: 'Endkontrolle nach AQL 0.65\\nAchtung Ø 13 auf Grate überprüfen !!', punkte: { pruef: [{ text: 'Endkontrolle nach AQL 0.65' },
        { text: 'Achtung Ø 13 auf Grate überprüfen !!', rk_id: 'hand:t1', hand_von: 'Test', hand_am: '2026-12-17T10:00:00Z' }] } };
      TEST.daten.erp_artikel = [{ id: 'ah1', art: 'hofer', nr: s.hoco_nr, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { vorschriften: vs } }];
      TEST.daten.rk_massnahmen = [{ id: 'mh1', hoco_nr: s.hoco_nr, rk_id: 'hand:t1', rk_nr: 'von Hand', bereich: 'pruef', text: 'Achtung Ø 13 auf Grate überprüfen !!', status: 'offen', verlauf: [], erstellt_am: '2026-12-17T10:00:00Z' }];
      TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
      const m = (TEST.daten.machines || [])[0];
      TEST.daten.jobs.push({ id: 'jah1', job_number: s.hoco_nr, fa_nr: '2026000901', plan_status: 'laeuft', planned_from: '2026-12-10', target_quantity: 500, machine_id: m && m.id }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    if pg.locator("[data-pbtodosuche=aql]").count(): pg.fill("[data-pbtodosuche=aql]", HOCO); pg.wait_for_timeout(300)
    z = pg.locator("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jah1]")
    pruefe(z.count() == 1, "AQL steht an")
    z.click(); pg.wait_for_timeout(1200)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    pg.wait_for_selector("#pb-aql-wahl"); pg.click("#pb-aql-fertig"); pg.wait_for_timeout(1500)
    hw = pg.locator("[data-rkm-hinweis]")
    pruefe(hw.count() == 1 and "Grate" in hw.inner_text(), "AQL-Bericht zeigt die Prüfhinweise")
    pruefe(hw.count() == 1 and pg.get_attribute("[data-rkm-hinweis]", "data-rkm-hinweis") == "end", "wie Endkontrolle")
    pruefe(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), "kein seitliches Rollen")
    pruefe(not pf, "keine Skriptfehler " + str(pf[:2]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
