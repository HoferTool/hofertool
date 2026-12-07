# Material-Zeile (seit 1.1104.0, Wunsch Patrick 7. Dezember 2026): erste Zeile
# jedes Prüfberichts „Material“ mit Vorgabe MPL und „Mat. Charge“ (Schmelze).
# Nur erfundene Daten.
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
        TEST.daten.pruefmittel = [{ id: 'pmx', nr: 'PM-9', bezeichnung: 'Grenzlehrdorn', mass: '5.45 / 5.55', ort_art: 'schrank', status: 'aktiv' }, { id: 'pst1', nr: 'PS-1', bezeichnung: 'Prüfstift', mass: '2.98', ort_art: 'schrank', status: 'aktiv' }, { id: 'pst2', nr: 'PS-2', bezeichnung: 'Prüfstift', mass: '3.02', ort_art: 'schrank', status: 'aktiv' }];
        TEST.rpc.pruefmittel_pruefstand_lesen = () => [{ id: 'pmx', intervall_monate: 12, letzte_pruefung: '2024-01-01' }];
        const m = (TEST.daten.machines || [])[0];
        // Nachbau der Funktionen aus sql/pruefmittel-ausbuchen-alle.sql
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.rpc.pruefmittel_schrank_lesen = () => TEST.daten.pruefmittel.filter(p => p.ort_art === 'schrank');
        TEST.rpc.pruefmittel_ausbuchen = (a) => { const j = TEST.daten.jobs.find(x => x.id === a.p_job); let n = 0;
          TEST.daten.pruefmittel.forEach(p => { if (a.p_ids.includes(p.id) && p.ort_art === 'schrank') { p.ort_art = 'maschine'; p.machine_id = j.machine_id; p.job_id = j.id; n++; } }); return n; };
        TEST.daten.erp_artikel = [{ id: 'ea1', art: 'hofer', nr: '99999-0001', daten: { vorschriften: { pruef: 'Materialattest\\nAQL 0.65 Red.' } } }];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: 'X10CrNiS18-9 rd 011 mm h8', material_dm: 11 },
                             { id: 'jpb2', job_number: '99999-0001', fa_nr: '2025000999', plan_status: 'fertig', planned_from: '2026-11-01', ended_at: new Date(Date.now() - 3*86400000).toISOString(), target_quantity: 500 }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    suche(pg)
    pg.click("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]"); pg.wait_for_timeout(1200)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    pg.wait_for_selector("#pb-aql-wahl")
    pg.click("#pb-aql-fertig"); pg.wait_for_selector("#pb-aql-messdaten"); pg.wait_for_timeout(300)
    pg.wait_for_selector("#pb-blatt")
    pruefe(pg.locator("#pb-mat").count() == 1, "Material-Zeile im Blatt")
    pruefe(pg.input_value("#pb-mat-mpl") == "MPL", "Vorgabe MPL")
    # steht vor der Masstabelle
    vor = pg.evaluate("() => { const m = document.querySelector('#pb-mat'), t = document.querySelector('#pb-blatt table'); return !!(m && t && (m.compareDocumentPosition(t) & 4)); }")
    pruefe(vor, "Material-Zeile vor der Tabelle")
    pg.fill("#pb-mat-charge", "Schmelze 4711"); pg.wait_for_timeout(2500)
    gesp = pg.evaluate("() => (TEST.daten.pruefprotokolle || []).map(p => p.kopf && p.kopf.mat_charge).filter(Boolean)")
    pruefe("Schmelze 4711" in gesp, "Charge gespeichert")
    breit = pg.evaluate("() => { const m = document.querySelector('#pb-mat'); const c = document.querySelector('#pb-mat-charge'); const p = document.querySelector('#pb-mat-mpl'); return [c.offsetWidth, p.offsetWidth]; }")
    pruefe(breit[0] > breit[1] * 2, f"Charge-Feld länger als MPL ({breit})")
    pg.evaluate("document.querySelector('#pb-mat').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200); pg.screenshot(path="/tmp/pb_mat_hell.png")
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(200)
    farbe = pg.evaluate("() => getComputedStyle(document.querySelector('#pb-mat-charge')).color")
    pruefe(farbe != "rgb(255, 255, 255)", "dunkel: Schrift im Blatt nicht weiss (" + farbe + ")")
    pg.evaluate("document.querySelector('#pb-mat').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200); pg.screenshot(path="/tmp/pb_mat_dunkel.png")
    pg.evaluate("document.body.classList.remove('dunkel')")
    # Druck: HTML für das PDF abfangen
    pg.evaluate("() => { window.__pdf = null; }")
    pg.click("#pb-drucken"); pg.wait_for_timeout(4000)
    pg.screenshot(path="/tmp/pb_mat_druck.png")
    pruefe(not pf, "keine Seitenfehler " + str(pf[:2]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
