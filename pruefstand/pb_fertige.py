# Bericht (seit 1.1072.0, Wunsch Patrick 4. Dezember 2026): „Bericht“ öffnet die Vorlage,
# links die abgeschlossenen Protokolle mit FA Nr., nur als PDF. Aufbau wie pb_letzte.py.
# Grundlage wie pruefberichte.py (seit 1.779.0, Wunsch Patrick 24. November 2026): was nötig ist
# und die Masse stehen in den Stammdaten der HOCO Nr. (pruef_stamm); im Reiter
# Todos Erstteil / AQL / LL, Liste der zuletzt bearbeiteten, „+ Protokoll“ mit
# Wahl der Art, Protokoll als A4-Blatt, drucken, löschen. Nur erfundene Daten.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle", "aql", "ll"], "aql": 1.0, "niveau": "II",
         "kopf": {"bezeichnung": "Testwelle", "zeichnung": "Z-123", "index": "B"},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5", "ll": True},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"},
                    {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H", "ll": True}]}

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich")
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = [{id:'d1',hoco_nr:'88888-0001',name:'88888-0001 Pruefbericht.xlsx',url:'http://127.0.0.1/x.xlsx',quelle:'ordner',geaendert:'2026-10-01T08:00:00Z'},{id:'d2',hoco_nr:'99999-0001',name:'99999-0001 alt.xlsx',url:'http://127.0.0.1/y.xlsx',quelle:'ordner',geaendert:'2026-10-02T08:00:00Z'}]; TEST.daten.pruefprotokolle = [{id:'pp1',hoco_nr:'99999-0001',fa_nr:'2026000111',kopf:{art:'erstteil'},werte:{},erstellt_am:'2026-11-24T08:00:00Z',geaendert_am:'2026-11-24T08:00:00Z',abgeschlossen_am:'2026-11-24T10:00:00Z',datum:'2026-11-24',visum:'RJ',entscheid:'freigabe'},{id:'pp2',hoco_nr:'99999-0001',fa_nr:'2026000222',kopf:{art:'endkontrolle'},werte:{},erstellt_am:'2026-11-25T08:00:00Z'}];
        const m = (TEST.daten.machines || [])[0];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: 'X10CrNiS18-9 rd 011 mm h8', material_dm: 11 },
                             { id: 'jpb2', job_number: '99999-0001', fa_nr: '2025000999', plan_status: 'fertig', planned_from: '2025-05-01', target_quantity: 500 }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(800)
    pruefe(pg.inner_text("[data-pbletzte='99999-0001'] [data-pbletzteprot]").strip() == "1", "ein abgeschlossenes Protokoll gezählt")
    pg.click("[data-pbletzte='99999-0001'] [data-pbletzteansehen]")
    pg.wait_for_selector("#pb-fertige", timeout=8000); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-pstseite]").count() >= 1, "Vorlage (Masse-Blatt) ist offen")
    t = pg.inner_text("#pb-fertige")
    pruefe("FA 2026000111" in t and "RJ" in t, "abgeschlossenes Protokoll mit FA Nr. und Visum links")
    pruefe("2026000222" not in t, "offenes Protokoll steht nicht da")
    bx = pg.locator("#pb-fertige").bounding_box(); sb = pg.locator("[data-pstseite]").first.bounding_box()
    pruefe(bx and sb and bx["x"] + bx["width"] <= sb["x"], "Liste steht links neben dem Blatt")
    pg.click("[data-pbfertig='pp1']")
    pg.wait_for_timeout(4000)
    pruefe(pg.evaluate("() => !!document.querySelector('.betrachter, [class*=betrachter]') && [...document.querySelectorAll('.betrachter__titel')].some(x => /FA 2026000111/.test(x.textContent))"), "PDF geht im Betrachter auf")
    pruefe(pg.locator(".betrachter input:not([type=search]), .betrachter textarea").count() == 0, "nichts zum Ändern im PDF")
    # Handy: Liste steht im Streifen oben und bleibt im Bild
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(600)
    pruefe(pg.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1"), "Handy: kein seitliches Rollen")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
