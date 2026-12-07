# Tabelle Prüfung/Datum/Name/Unterschrift unten im Bericht (seit 1.1092.0, Patrick
# 6. Dezember 2026: „wieso ist das leer ohne Visum, Name, Datum“): der eigene
# Bericht mit Entscheid, Datum und Visum füllt seine Zeile, ein früher
# abgeschlossenes Erstteil ohne gespeicherten Abschluss bekommt Name und
# Unterschrift aus dem Visum. Ablauf wie pb_aql.py, nur erfundene Daten.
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
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.app_config = (TEST.daten.app_config || []).filter(x => x.schluessel !== 'qs_visum').concat([{ schluessel: 'qs_visum', wert: JSON.stringify(['Ramona Testfrau', 'Flavia Beispiel', 'Rita']) }]); TEST.daten.pruefprotokolle = [{ id: 'et1', hoco_nr: '99999-0001', fa_nr: '2026000111', job_id: 'jpb1', kopf: { art: 'erstteil', zeilen: [] }, werte: {}, entscheid: 'freigabe', visum: 'Flavia', datum: '2026-12-05', abgeschlossen_am: '2026-12-05T08:00:00Z', erstellt_am: '2026-12-05T07:00:00Z' }];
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
    pruefe("AQL 0.65 Red." in pg.inner_text("#pb-aql-erp") if pg.locator("#pb-aql-erp").count() else False, "Vorschlag aus der ERP-Vorschrift angezeigt")
    pruefe(pg.input_value("#pb-aql-start [data-aqleingabe]") == "0.65", "AQL 0.65 aus ERP: " + pg.input_value("#pb-aql-start [data-aqleingabe]"))
    pruefe(pg.input_value("#pb-aql-start [data-pbpruefart]") == "reduziert", "Prüfart reduziert aus ERP")
    pruefe(pg.locator("[data-pbwahl] input:checked").count() == 2, "Masse mit Häkchen AQL vorgewählt")
    pruefe("20 Stück" in pg.inner_text("#pb-aql-startplan"), "Los 800 reduziert 0.65: " + pg.inner_text("#pb-aql-startplan"))
    pg.select_option("#pb-aql-start [data-pbpruefart]", "normal"); pg.fill("#pb-aql-start [data-pblos]", "100"); pg.wait_for_timeout(200)
    pruefe("20 Stück" in pg.inner_text("#pb-aql-startplan") and "zurückweisen ab 1" in pg.inner_text("#pb-aql-startplan"), "Los 100 normal 0.65: " + pg.inner_text("#pb-aql-startplan"))
    pg.select_option("#pb-aql-start [data-pbpruefart]", "verschaerft"); pg.wait_for_timeout(150)
    pruefe("32 Stück" in pg.inner_text("#pb-aql-startplan"), "verschärft: " + pg.inner_text("#pb-aql-startplan"))
    pg.select_option("#pb-aql-start [data-pbpruefart]", "normal"); pg.wait_for_timeout(150)
    pg.locator("[data-pbwahl=n4] input").check(); pg.wait_for_timeout(150)
    pg.click("#pb-aql-fertig"); pg.wait_for_selector("#pb-aql-messdaten"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-pbt1]:not([data-pbohnewahl])").count() == 3, "Tabelle 1 mit 3 Massen")
    pruefe(pg.locator("#pb-aql-messdaten tbody tr").count() == 20, "Tabelle 2 mit 20 Teilen")
    # Mass 2 (Spalte 0): 19 gut, eines zu gross; Enter springt zum nächsten Teil
    pg.locator('[data-pbm="0-0"]').fill("12.05"); pg.keyboard.press("Enter")
    pruefe(pg.evaluate("document.activeElement.dataset.pbm") == "2-0", "Enter springt seitwärts zum nächsten Mass")
    for i in range(1, 20): pg.locator(f'[data-pbm="0-{i}"]').fill("12.2" if i == 7 else "12.0" + str(i % 10))
    pg.click("[data-pballeio=n3]"); pg.wait_for_timeout(200)
    pg.locator('[data-pbm="1-3"]').click(); pg.wait_for_timeout(100)
    pruefe(pg.inner_text('[data-pbm="1-3"]') == "n.i.O.", "Antippen schaltet auf n.i.O.")
    pg.locator('[data-pbm="1-3"]').click(); pg.locator('[data-pbm="1-3"]').click(); pg.wait_for_timeout(100)
    pruefe(pg.inner_text('[data-pbm="1-3"]') == "i.O.", "und wieder i.O.: " + pg.inner_text('[data-pbm="1-3"]'))
    pg.wait_for_timeout(1500)
    pruefe(pg.inner_text("[data-pbgeprueft=n2]").strip() == "20" and pg.locator("[data-pbnio]").count() == 0, "Tabelle 1 zählt 20, ohne Spalte n.i.O.")
    pruefe(pg.inner_text("[data-pberg=n2]") == "n.i.O." and pg.inner_text("[data-pberg=n3]") == "OK", "Ergebnis n.i.O. / OK")
    t1 = pg.inner_text("[data-pbt1=n2]")
    pruefe("12.00" in t1 and "12.2" in t1, "Min und Max gerechnet: " + t1.replace("\n", " | "))
    pruefe(pg.inner_text("[data-pbmw=n2]").startswith("12.0"), "Mittelwert: " + pg.inner_text("[data-pbmw=n2]"))
    pruefe("zurückweisen" in pg.inner_text("#pb-aql-ergebnis"), "Los zurückweisen")
    aq = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("art") == "aql"]
    wv = (aq[-1].get("werte") or {}).get("n2") or {}
    pruefe(len(wv.get("m") or []) == 20 and wv.get("nio") == "1", "Einzelwerte gespeichert")
    pruefe((aq[-1].get("kopf") or {}).get("pruefart") == "normal", "Prüfart gespeichert")
    z = lambda t: pg.inner_text(f"[data-pbabschluss='{t}']").replace("\n", " | ").replace("\t", " | ")
    # Seit 1.1106.0 nur Initialen, keine Unterschrift, kein ganzer Name
    pruefe(z("AQL-Stichprobe").strip().endswith("AQL-Stichprobe") or "RT" not in z("AQL-Stichprobe"), "ohne Visum noch leer: " + z("AQL-Stichprobe"))
    # AQL hat keinen Prüf-Entscheid mehr (seit 1.1109.0): Visum und Datum reichen
    pruefe(pg.locator("input[name=pb-entscheid]").count() == 0, "AQL ohne Prüf-Entscheid")
    pg.locator("[data-pbvisum]").last.select_option("Ramona"); pg.wait_for_timeout(1500)
    pruefe(pg.inner_text("[data-pbabschluss='AQL-Stichprobe'] [data-pbvisumkurz]").strip() == "RT", "AQL mit Visum: nur Initialen RT: " + z("AQL-Stichprobe"))
    pruefe("Testfrau" not in z("AQL-Stichprobe") and pg.locator("#pb-abschluss .pb-sigschrift, #pb-abschluss img").count() == 0, "kein ganzer Name, keine Unterschrift: " + z("AQL-Stichprobe"))
    pruefe("Unterschrift" not in pg.inner_text("#pb-abschluss thead"), "Spalte Unterschrift weg: " + pg.inner_text("#pb-abschluss thead"))
    opt = pg.locator("[data-pbvisum]").last.locator("option:checked").inner_text()
    pruefe(opt == "RT", "Visum-Auswahl nur Initialen: " + opt)
    # Im AQL-Bericht keine Zeilen Erstteil und Endkontrolle (seit 1.1109.0)
    zt = [x.get_attribute("data-pbabschluss") for x in pg.locator("[data-pbabschluss]").all()]
    pruefe(zt == ["AQL-Stichprobe"], "AQL-Abschluss nur mit eigener Zeile: %s" % zt)
    pg.locator("#pb-blatt").scroll_into_view_if_needed()
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
