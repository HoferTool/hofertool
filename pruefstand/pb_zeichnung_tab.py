# Zeichnung im eigenen Tab (seit 1.1295.0, Wunsch Patrick 17. Dezember 2026):
# Öffnen eines Prüfberichts am PC öffnet die Zeichnung der HOCO Nr. von selbst
# in einem eigenen Tab „hofer-zeichnung“. Nur erfundene Daten.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def suche(pg, text="99999-0001"):
    # Seit 1.870.0 zeigen die Spalten erst mit HOCO Nr. in der Suche etwas
    for sp in ("erstteil", "endkontrolle", "aql", "ll"):
        if pg.locator(f"[data-pbtodosuche={sp}]").count():
            pg.fill(f"[data-pbtodosuche={sp}]", text)
    pg.wait_for_timeout(250)

def unterschreiben(pg, nur_sig=False):
    # Seit 1.982.0: beim Abschliessen Datum, Name und Unterschrift
    for _ in range(4):
        pg.wait_for_timeout(500)
        if pg.locator("#pb-sig").count():
            # Seit 1.1007.0 Visum wählen, Unterschrift wie bei der Bestellung
            if not pg.locator("#pb-sig-visum").input_value(): pg.select_option("#pb-sig-visum", "Ramona")
            pg.wait_for_timeout(600)
            pg.click("#pb-sig-ok"); pg.wait_for_timeout(1000)
            # danach noch offene Rückfragen bestätigen
            for _ in range(2):
                if pg.locator(".dialog-huelle").count():
                    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
            return True
        if not nur_sig and pg.locator(".dialog-huelle").count():
            pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click()
    return False

def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle", "aql", "ll"], "aql": 1.0, "niveau": "II",
         "kopf": {"bezeichnung": "Testwelle", "zeichnung": "Z-123", "index": "B", "bestaetigt": {"am": "2026-12-01T10:00:00Z", "visum": "RJ", "name": "Ramona", "index": "B"}},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5", "ll": True},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber", "aql": True},
                    {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H", "ll": True, "aql": True},
                    {"id": "n4", "nr": "4", "soll": "8.0 ±0.02", "pm": "Isoma"},
                    {"id": "n5", "nr": "5", "soll": "Ø3.0 H7", "pm": "Prüfstift Ø3.00"}]}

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
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
        TEST.daten.hoco_parts = (TEST.daten.hoco_parts || []).filter(h => h.hoco_nr !== '99999-0001');
        TEST.daten.hoco_parts.push({ id: 'hpz', hoco_nr: '99999-0001', zeichnung_url: 'https://beispiel.invalid/zeichnung-test.pdf' });
        const m = (TEST.daten.machines || [])[0];
        TEST.daten.erp_artikel = [{ id: 'ea1', art: 'hofer', nr: '99999-0001', daten: { vorschriften: { pruef: 'AQL 0.65' } } }];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    suche(pg)
    tabs = []
    ctx.on("page", lambda t: tabs.append(t))
    ctx.route("**://beispiel.invalid/**", lambda r: r.fulfill(status=200, content_type="application/pdf", body=b"%PDF-1.4"))
    pg.click("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]"); pg.wait_for_timeout(1500)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(1000)
    pruefe(len(tabs) == 1, "beim Öffnen genau ein neuer Tab: %d" % len(tabs))
    if tabs:
        t = tabs[0]; t.wait_for_timeout(800)
        pruefe(t.title() == "Zeichnung 99999-0001", "Titel des Tabs: " + t.title())
        src = t.evaluate("() => { const f = document.querySelector('iframe'); return f ? f.getAttribute('src') : ''; }")
        pruefe(src.startswith("https://beispiel.invalid/zeichnung-test.pdf"), "Zeichnung im Tab: " + src)
    # Zurück und nochmals öffnen: derselbe Tab, kein zweiter
    pg.wait_for_timeout(500)
    zur = pg.locator("button:has-text('Zurück'), [data-zurueck]").first
    if zur.count(): zur.click(); pg.wait_for_timeout(1000)
    suche(pg)
    ziel = pg.locator("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]")
    if ziel.count(): ziel.click(); pg.wait_for_timeout(1200)
    pruefe(len(tabs) == 1, "zweites Öffnen nimmt denselben Tab: %d Tabs neu" % len(tabs))
    pruefe(not pf, "keine Seitenfehler: %s" % pf[:2])
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
