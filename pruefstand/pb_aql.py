# AQL (seit 1.1077.0, Wunsch Patrick 4. Dezember 2026): beim Start jedes Mal
# Losgrösse, AQL, Niveau, Prüfart und Masse wählen, Vorschlag aus der
# ERP-Vorschrift; Tabelle 2 mit allen Einzelmessungen, Tabelle 1 rechnet sich
# daraus. Unten die alte Kopfzeile des Vorbilds:
# Prüfberichte (seit 1.779.0, Wunsch Patrick 24. November 2026): was nötig ist
# und die Masse stehen in den Stammdaten der HOCO Nr. (pruef_stamm); im Reiter
# Todos Erstteil / AQL / LL, Liste der zuletzt bearbeiteten, „+ Protokoll“ mit
# Wahl der Art, Protokoll als A4-Blatt, drucken, löschen. Nur erfundene Daten.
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
    # Seit 1.1107.0: Tabelle 1 (Bericht) mit allen Massen, nur 3 gewählte zum Ausfüllen
    alle_m = pg.evaluate("TEST.daten.pruef_stamm[0].zeilen.filter(z => !z.abschnitt).length")
    pruefe(pg.locator("[data-pbt1]").count() == alle_m, "Tabelle 1 mit allen %d Massen" % alle_m)
    pruefe(pg.locator("[data-pbt1]:not([data-pbohnewahl])").count() == 3, "davon 3 gewählt mit Werten")
    pruefe(pg.locator("[data-pbohnewahl] input").count() == 0, "nicht gewählte ohne Eingabefelder")
    pruefe(pg.locator("#pb-aql-messdaten tbody tr").count() == 20, "Tabelle 2 mit 20 Teilen")
    # Seit 1.1294.0: im AQL springt Enter/Pedal vorgewählt RUNTER (gleiches Mass, nächstes Teil)
    # Winmux tippt „+00012.050000“ und Enter: im Feld steht 12.05, Sprung ins nächste leere Messfeld
    pg.locator('[data-pbm="0-0"]').click(); pg.keyboard.type("+00012.050000", delay=5); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    pruefe(pg.input_value('[data-pbm="0-0"]') == "12.05", "Winmux-Wert aufgeräumt: " + pg.input_value('[data-pbm="0-0"]'))
    akt = pg.evaluate("document.activeElement.dataset.pbm")
    pruefe(akt == "0-1", "AQL vorgewählt: Enter springt runter zum nächsten Teil: %s" % akt)
    hat_leiste = pg.locator("#mbx-sprung").count() == 1
    if hat_leiste:
        pruefe(pg.locator("[data-mbxsprung=runter].mbx-sprung__knopf--an").count() == 1, "Leiste zeigt ↓ vorgewählt")
    # ohne Enter: springt nach kurzer Pause selbst (runter)
    pg.keyboard.type("+00012.010000", delay=5); pg.wait_for_timeout(700)
    pruefe(pg.input_value('[data-pbm="0-1"]') == "12.01" and pg.evaluate("document.activeElement.dataset.pbm") == "0-2", "Winmux ohne Enter springt selbst runter: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    # Letztes Teil: weiter oben im nächsten Mass (Knopf-Spalte übersprungen)
    pg.locator('[data-pbm="0-19"]').click(); pg.keyboard.type("12.03"); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    pruefe(pg.evaluate("document.activeElement.dataset.pbm") == "2-0", "am Spaltenende ins nächste Mass oben: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    pg.locator('[data-pbm="0-19"]').fill("")
    # Umschalten auf → (Lese-Reihenfolge wie Erstteil); bleibt gemerkt
    if hat_leiste:
        pg.click("[data-mbxsprung=rechts]"); pg.wait_for_timeout(100)
    else:
        pg.evaluate("localStorage.setItem('pb_sprung_aql','rechts')")
    pg.locator('[data-pbm="0-2"]').click()
    pg.keyboard.type("-00000.004000", delay=5); pg.keyboard.press("Tab"); pg.wait_for_timeout(100)
    pruefe(pg.input_value('[data-pbm="0-2"]') == "0.004" and pg.evaluate("document.activeElement.dataset.pbm") == "2-2", "→ gewählt: Minus weg, Tab springt seitwärts: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    pg.keyboard.type("+00009.900000", delay=5); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    pruefe(pg.evaluate("document.activeElement.dataset.pbm") == "0-3", "→ gewählt: am Zeilenende runter zum nächsten Teil: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    pruefe(pg.evaluate("localStorage.getItem('pb_sprung_aql')") == "rechts", "Wahl je Protokollart gemerkt")
    pg.evaluate("localStorage.removeItem('pb_sprung_aql')")
    # Pfeiltasten in der Messdatentabelle (1.1120.0): runter = nächstes Teil, rechts = nächstes Mass
    pg.locator('[data-pbm="0-0"]').click(); pg.keyboard.press("ArrowDown")
    pruefe(pg.evaluate("document.activeElement.dataset.pbm") == "0-1", "AQL Pfeil runter: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    pg.keyboard.press("ArrowRight"); pruefe(pg.evaluate("document.activeElement.dataset.pbm") in ("1-1", "2-1"), "AQL Pfeil rechts: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    for i in range(1, 20): pg.locator(f'[data-pbm="0-{i}"]').fill("12.2" if i == 7 else "12.0" + str(i % 10))
    # 1.1299.0: erstes OK in einer leeren Lehren-Spalte füllt die ganze Spalte
    pg.locator('[data-pbm="1-5"]').click(); pg.wait_for_timeout(200)
    io = pg.evaluate("[...document.querySelectorAll('#pb-aql-messdaten [data-pbm^=\"1-\"]')].map(b => b.dataset.wert)")
    pruefe(len(io) == 20 and all(x == "i.O." for x in io), "ein OK füllt die ganze Lehren-Spalte: %s" % io[:4])
    pg.click("[data-pballeio=n3]"); pg.wait_for_timeout(200)
    pg.locator('[data-pbm="1-3"]').click(); pg.wait_for_timeout(100)
    pruefe(pg.inner_text('[data-pbm="1-3"]') == "n.i.O.", "Antippen schaltet auf n.i.O.")
    pg.locator('[data-pbm="1-3"]').click(); pg.locator('[data-pbm="1-3"]').click(); pg.wait_for_timeout(100)
    pruefe(pg.inner_text('[data-pbm="1-3"]') == "i.O.", "und wieder i.O.: " + pg.inner_text('[data-pbm="1-3"]'))
    # OK/n.i.O.-Pad (1.1114.0) statt Knöpfe im Spaltenkopf
    pruefe(pg.locator("[data-pboknio]").count() == 0 and pg.locator("#okp-pad").is_visible(), "AQL: Pad statt Knöpfe je Spalte")
    pg.locator('[data-pbm="1-4"]').click(); pg.locator('[data-pbm="1-4"]').click(); pg.wait_for_timeout(100)
    pg.click("#okp-nio"); pg.wait_for_timeout(150)
    pruefe(pg.inner_text('[data-pbm="1-4"]') == "n.i.O.", "AQL: Pad n.i.O. ins angetippte Feld: " + pg.inner_text('[data-pbm="1-4"]'))
    pg.click("#okp-ok"); pg.wait_for_timeout(150)
    pruefe(pg.locator("[data-pbm][data-padziel]").count() == 1, "AQL: nächstes Feld markiert")
    pg.locator('[data-pbm="1-4"]').click(); pg.click("#okp-ok"); pg.wait_for_timeout(150)
    pruefe(pg.inner_text('[data-pbm="1-4"]') == "OK", "AQL: Pad OK: " + pg.inner_text('[data-pbm="1-4"]'))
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
    # Seit 1.1109.0: Bemerkung je Mass, PDF im Querformat mit Spalte Bemerkung
    pg.locator("[data-pbbem=n2]").fill("Teil 8 zu gross"); pg.wait_for_timeout(1500)
    aq = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("art") == "aql"]
    pruefe(((aq[-1].get("werte") or {}).get("n2") or {}).get("bem") == "Teil 8 zu gross", "Bemerkung je Mass gespeichert")
    pg.evaluate("""() => { window.__pdfs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { if (b && b.type === 'application/pdf') window.__pdfs.push(b); return o.call(URL, b); }; }""")
    # Seit 1.1122.0 nur ein Knopf „Drucken“ und Hochformat
    pruefe(pg.locator("#pb-pdf-kunde").count() == 0 and pg.locator("#pb-drucken").inner_text().strip() == "🖨 Drucken", "nur ein Knopf Drucken")
    pg.click("#pb-drucken"); pg.wait_for_timeout(3000)
    mb = pg.evaluate("async () => { const b = window.__pdfs[0]; if (!b) return ''; const t = await b.text(); const m = t.match(/MediaBox \\[([^\\]]+)\\]/); return m ? m[1] : 'ohne'; }")
    import base64
    pdf64 = pg.evaluate("async () => { const b = window.__pdfs[0]; const a = new Uint8Array(await b.arrayBuffer()); let s=''; for (const x of a) s += String.fromCharCode(x); return btoa(s); }")
    open("/tmp/pb_aql_quer.pdf", "wb").write(base64.b64decode(pdf64))
    pruefe(mb.split()[2:3] and mb.split()[2].startswith("595"), "AQL-PDF im Hochformat: %s" % mb)
    # Arbeitstabelle (Tabelle 2) quer, auf eigener Seite
    import re as _re
    roh = base64.b64decode(pdf64).decode("latin-1")
    boxen = [b.split()[2][:3] for b in _re.findall(r"MediaBox\s*\[([^\]]+)\]", roh)]
    pruefe("595" in boxen and "841" in boxen, "Tabelle 2 quer, Rest hoch: %s" % boxen)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(500)
    sb = pg.evaluate("document.documentElement.scrollWidth")
    pruefe(sb <= 392, "Handy ohne seitliches Rollen: %s" % sb)
    pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(300)
    pg.locator("#pb-tabelle").scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path="/tmp/pb_aql.png", full_page=False)
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
