# Prüfmasse im Masse-Blatt: Typ der Zeile (Mass/Abschnitt), „Schnitt …“ erkennen,
# Form- und Lagetoleranz als offene Liste ersetzen, Schalter abhaken/Zahl (1.1102.0).
# Nur erfundene Daten.
import json, time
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
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"},
                    {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H", "ll": True},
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
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = [];
        // Nötige Prüfungen kommen seit 1.1091.0 aus den Vorschriften des ERP-Artikels
        TEST.daten.erp_artikel = [{ id: 'eapb', art: 'hofer', nr: '99999-0001', daten: { vorschriften: { pruef: 'AQL 1.0, LL Langläufer' } } }]; TEST.daten.pruefprotokolle = [];
        TEST.daten.pruefmittel = [{ id: 'pmx', nr: 'PM-9', bezeichnung: 'Grenzlehrdorn', mass: '5.45 / 5.55', ort_art: 'schrank', status: 'aktiv' }, { id: 'pst1', nr: 'PS-1', bezeichnung: 'Prüfstift', mass: '2.98', ort_art: 'schrank', status: 'aktiv' }, { id: 'pst2', nr: 'PS-2', bezeichnung: 'Prüfstift', mass: '3.02', ort_art: 'schrank', status: 'aktiv' }];
        TEST.rpc.pruefmittel_pruefstand_lesen = () => [{ id: 'pmx', intervall_monate: 12, letzte_pruefung: '2024-01-01' }];
        const m = (TEST.daten.machines || [])[0];
        // Nachbau der Funktionen aus sql/pruefmittel-ausbuchen-alle.sql
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.rpc.pruefmittel_schrank_lesen = () => TEST.daten.pruefmittel.filter(p => p.ort_art === 'schrank');
        TEST.rpc.pruefmittel_ausbuchen = (a) => { const j = TEST.daten.jobs.find(x => x.id === a.p_job); let n = 0;
          TEST.daten.pruefmittel.forEach(p => { if (a.p_ids.includes(p.id) && p.ort_art === 'schrank') { p.ort_art = 'maschine'; p.machine_id = j.machine_id; p.job_id = j.id; n++; } }); return n; };
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'ruesten', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: 'X10CrNiS18-9 rd 011 mm h8', material_dm: 11 },
                             { id: 'jpb2', job_number: '99999-0001', fa_nr: '2025000999', plan_status: 'fertig', planned_from: '2026-11-01', ended_at: new Date(Date.now() - 3*86400000).toISOString(), target_quantity: 500 }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { TEST.daten.pruef_stamm[0].zeilen.push({ id: 'n6', nr: '6', soll: 'Schnitt A-A', pm: '' }, { id: 'n7', nr: '7', soll: '○ 0.02', pm: 'Messuhr' }); delete TEST.daten.pruef_stamm[0].kopf.bestaetigt; const n3 = TEST.daten.pruef_stamm[0].zeilen.find(z => z.id === 'n3'); if (n3) n3.art = 'io'; }")
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    suche(pg)
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]"); pg.wait_for_selector("[data-pbcheckliste]"); pg.wait_for_timeout(300)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    pg.click("#pb-check-vorlage"); pg.wait_for_selector("[data-pstblatt] [data-pstseite]", timeout=8000); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-pstformlage] [data-formlage-knopf]").count() == 20, "Form und Lage als offene Liste links")
    pruefe(pg.locator("[data-formlage-auf]").count() == 0, "kein Aufklapp-Knopf mehr")
    # Vermutete Abschnitte
    pruefe(pg.locator("[data-pstvermutet]").count() == 1 and "Schnitt A-A" in pg.inner_text("[data-pstvermutet]"), "„Schnitt A-A“ als Abschnitt vermutet")
    pg.screenshot(path="/tmp/pst_typ_1.png")
    pg.click("[data-pstvermutet]"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-abschnitt input[value='Schnitt A-A']").count() == 1, "umgewandelt in Abschnitt")
    # Typ links: Zeile antippen, Mass ↔ Abschnitt
    pg.locator(".pst-soll").nth(1).click()
    pruefe("pst-typ--an" in (pg.get_attribute("[data-psttyp-knopf=mass]", "class") or ""), "Typ Mass leuchtet bei einem Mass")
    # 1.1103.1: im dunklen Modus muss die Schrift auf dem weissen Knopf dunkel sein
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(600)
    fb = pg.evaluate("() => { const b = document.querySelector('[data-psttyp-knopf=mass]'); const s = getComputedStyle(b); return [s.color, s.backgroundColor]; }")
    pruefe(fb[0] != fb[1] and fb[0] == "rgb(0, 56, 132)", "Dunkel: Knopf Mass lesbar %s" % fb)
    pg.screenshot(path="/tmp/pst_typ_dunkel.png")
    pg.evaluate("document.body.classList.remove('dunkel')")
    pg.click("[data-psttyp-knopf=abschnitt]"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-abschnitt input[value='12.0 +0.1/-0']").count() == 1, "Mass zu Abschnitt gemacht")
    pg.click("[data-psttyp-knopf=mass]"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-abschnitt input[value='12.0 +0.1/-0']").count() == 0 and pg.locator(".pst-soll[value='12.0 +0.1/-0']").count() == 1 and pg.locator("[data-pstzeile=n2] .pst-c-nr input").input_value() == "2", "und wieder zurück zu Mass, Nr. bleibt 2")
    # Symbol ersetzen: Rundheit → Zylinderform
    soll7 = pg.locator(".pst-soll[value='○ 0.02']")
    soll7.click()
    pg.click("[data-pstformlage] [data-formlage-knopf='⌭']"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-soll[value='⌭ 0.02']").count() == 1, "Rundheit durch Zylinderform ersetzt")
    pg.click("[data-pstformlage] [data-formlage-knopf='Ⓜ']"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-soll[value*='⌭']").first.input_value().count("Ⓜ") == 1, "Zusatz Ⓜ wird eingesetzt, nicht ersetzt")
    # Schalter ☐ / 123 ist seit 1.1110.0 weg (Patrick: „das weg“)
    pruefe(pg.locator("[data-pstmessart]").count() == 0, "kein Schalter ☐ / 123 mehr")
    pg.screenshot(path="/tmp/pst_typ_2.png")
    pg.click("#pst-blatt-zu"); pg.wait_for_timeout(800)
    if pg.locator(".dialog-huelle [data-ja]").count(): pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(600)
    z = pg.evaluate("() => TEST.daten.pruef_stamm[0].zeilen")
    n3 = [x for x in z if x.get("id") == "n3"]
    pruefe(n3 and n3[0].get("art") == "io", "alte Art abhaken bleibt: %s" % (n3[0] if n3 else z))
    pruefe(any(x.get("abschnitt") == "Schnitt A-A" for x in z), "Abschnitt gespeichert")
    # Im Protokoll: Knopf statt Zahlenfeld
    pg.wait_for_selector("[data-pbcheckliste]", timeout=8000)
    pg.evaluate("TEST.teile = 5")  # seit 1.1173.0 nur 2 Teile; dieser Test braucht 5 Spalten
    for c in pg.locator("[data-pbcheck]").all(): c.check()
    pg.click("#pb-check-quittieren"); pg.wait_for_timeout(400)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click()
    pg.wait_for_selector("#pb-blatt", timeout=8000); pg.wait_for_timeout(400)
    io = pg.locator("button.pb-io--feld[data-pbist='n3-0']")
    pruefe(io.count() == 1, "Protokoll: Mass 3 zum Abhaken")
    io.click(); pg.wait_for_timeout(150)
    pruefe(io.inner_text() == "i.O.", "Antippen gibt i.O.: " + io.inner_text())
    io.click(); pg.wait_for_timeout(150)
    pruefe(io.inner_text() == "n.i.O." and "pb-ist--schlecht" in io.get_attribute("class"), "nochmals n.i.O. rot")
    pruefe(pg.locator("input[data-pbist='n1-0']").count() == 1, "andere Masse mit Zahl")
    # OK/n.i.O.-Pad (1.1114.0) statt Knöpfe je Mass
    pruefe(pg.locator("[data-pboknio]").count() == 0, "keine Knöpfe je Mass mehr")
    pruefe(pg.locator("#okp-pad").count() == 1 and pg.locator("#okp-pad").is_visible(), "Pad sichtbar")
    bb = pg.locator("#okp-pad").bounding_box(); bl = pg.locator("#pb-blatt").bounding_box()
    pruefe(bb["x"] + bb["width"] <= bl["x"] + 1, "Pad links neben dem Blatt: %s %s" % (bb, bl))
    pg.locator("input[data-pbist='n1-0']").click()
    pg.click("#okp-ok"); pg.wait_for_timeout(150)
    pruefe(pg.locator("input[data-pbist='n1-0']").input_value() == "OK" and "pb-ist--gut" in pg.get_attribute("input[data-pbist='n1-0']", "class"), "OK füllt das Feld mit Cursor grün")
    pruefe(pg.evaluate("document.activeElement.dataset.pbist") == "n1-1", "springt zum nächsten Feld: %s" % pg.evaluate("document.activeElement.dataset.pbist"))
    pg.click("#okp-nio"); pg.wait_for_timeout(150)
    pruefe(pg.locator("input[data-pbist='n1-1']").input_value() == "n.i.O." and "pb-ist--schlecht" in pg.get_attribute("input[data-pbist='n1-1']", "class"), "n.i.O. füllt das nächste rot")
    pg.locator("input[data-pbist='n1-3']").click()
    pg.click("#okp-ok"); pg.wait_for_timeout(150)
    pruefe(pg.locator("input[data-pbist='n1-3']").input_value() == "OK", "angetipptes Feld wird gefüllt")
    pruefe(pg.locator("input[data-pbist='n1-2']").input_value() == "", "Feld dazwischen bleibt leer")
    pruefe(pg.evaluate("document.activeElement.dataset.pbist") == "n1-4", "weiter zu n1-4")
    # Abhak-Knopf (alte Art io) nimmt Pad-Werte an
    pg.locator("button[data-pbist='n3-1']").dispatch_event("pointerdown")
    pg.evaluate("document.activeElement.blur()")
    pg.click("#okp-ok"); pg.wait_for_timeout(150)
    pruefe(pg.locator("button[data-pbist='n3-1']").inner_text() == "OK", "Abhak-Knopf mit OK: " + pg.locator("button[data-pbist='n3-1']").inner_text())
    pruefe(pg.locator("[data-pbist='n3-2'][data-padziel]").count() == 1, "ohne Cursor nur markiert (iPad)")
    # Verschieben merkt den Platz
    t = pg.locator(".okp-titel").bounding_box()
    pg.mouse.move(t["x"] + 20, t["y"] + 5); pg.mouse.down(); pg.mouse.move(600, 400, steps=5); pg.mouse.up()
    pl = pg.evaluate("JSON.parse(localStorage.getItem('oknio_platz'))")
    pruefe(pl and abs(pl["x"] - 580) < 30 and abs(pl["y"] - 395) < 30, "Platz gespeichert: %s" % pl)
    pg.dblclick(".okp-titel"); pg.wait_for_timeout(100)
    pruefe(pg.evaluate("localStorage.getItem('oknio_platz')") is None, "Doppelklick stellt zurück")
    # Mehrere Felder markieren (1.1115.0): überziehen n2-0 bis n4-1 (Rechteck, 3 Masse x 2 Teile)
    a = pg.locator("input[data-pbist='n2-0']").bounding_box(); b = pg.locator("input[data-pbist='n4-1']").bounding_box()
    pg.mouse.move(a["x"] + 5, a["y"] + 5); pg.mouse.down(); pg.mouse.move(b["x"] + 5, b["y"] + 5, steps=6); pg.mouse.up(); pg.wait_for_timeout(100)
    pruefe(pg.locator("[data-padwahl]").count() == 6, "Überziehen markiert 6 Felder: %d" % pg.locator("[data-padwahl]").count())
    pruefe(pg.inner_text("#okp-wahl") == "6 Felder", "Pad zeigt Anzahl")
    vorher = pg.inner_text("button[data-pbist='n3-1']")
    pg.click("#okp-ok"); pg.wait_for_timeout(200)
    werte = pg.evaluate("[...document.querySelectorAll('[data-pbist]')].filter(x => /^n[24]-[01]$/.test(x.dataset.pbist)).map(x => x.value)")
    pruefe(werte == ["OK"] * 4, "alle markierten Zahlenfelder OK: %s" % werte)
    pruefe(pg.inner_text("button[data-pbist='n3-0']") == "OK" and pg.inner_text("button[data-pbist='n3-1']") == "OK", "Abhak-Knöpfe auch OK")
    pruefe(pg.locator("[data-padwahl]").count() == 0, "Markierung danach weg")
    pg.keyboard.down("Control"); pg.locator("input[data-pbist='n5-0']").click(); pg.locator("input[data-pbist='n5-2']").click(); pg.keyboard.up("Control")
    pruefe(pg.locator("[data-padwahl]").count() == 2, "Strg-Klick markiert 2: %d" % pg.locator("[data-padwahl]").count())
    pg.click("#okp-nio"); pg.wait_for_timeout(200)
    pruefe(pg.input_value("input[data-pbist='n5-0']") == "n.i.O." and pg.input_value("input[data-pbist='n5-2']") == "n.i.O." and pg.input_value("input[data-pbist='n5-1']") == "", "Strg-Klick-Felder n.i.O., dazwischen leer")
    pg.evaluate("document.body.classList.add('dunkel')")
    a = pg.locator("input[data-pbist='n7-0']").bounding_box(); b = pg.locator("input[data-pbist='n7-3']").bounding_box()
    pg.mouse.move(a["x"] + 5, a["y"] + 5); pg.mouse.down(); pg.mouse.move(b["x"] + 5, b["y"] + 5, steps=6); pg.mouse.up(); pg.wait_for_timeout(100)
    pg.screenshot(path="/tmp/pst_wahl_dunkel.png")
    pg.keyboard.press("Escape"); pg.evaluate("document.body.classList.remove('dunkel')")
    pruefe(pg.locator("[data-padwahl]").count() == 0, "Escape hebt Markierung auf")
    # iPad hoch: kein Platz links, Pad unten rechts im Bild
    pg.set_viewport_size({"width": 810, "height": 1080}); pg.wait_for_timeout(600)
    bb = pg.locator("#okp-pad").bounding_box()
    pruefe(bb and bb["x"] + bb["width"] <= 810 and bb["y"] + bb["height"] <= 1080 and bb["x"] > 500, "iPad: Pad unten rechts %s" % bb)
    pg.screenshot(path="/tmp/pst_typ_ipad.png")
    pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(600)
    pg.locator("input[data-pbist='n1-4']").fill("12.05")
    pruefe(pg.locator("input[data-pbist='n1-4']").input_value() == "12.05", "Zahl eintippen geht weiterhin")
    # Pfeiltasten und Entf wie in Excel (1.1120.0)
    akt = lambda: pg.evaluate("document.activeElement.dataset.pbist || ''")
    pg.locator("input[data-pbist='n2-2']").click()
    pg.keyboard.press("ArrowUp"); pruefe(akt() == "n1-2", "Pfeil hoch: " + akt())
    pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); pruefe(akt() == "n3-2", "Pfeil runter auf Abhak-Knopf: " + akt())
    pg.keyboard.press("ArrowDown"); pruefe(akt() == "n4-2", "Pfeil runter weiter: " + akt())
    pg.keyboard.press("ArrowRight"); pruefe(akt() == "n4-3", "Pfeil rechts: " + akt())
    pg.keyboard.press("ArrowLeft"); pg.keyboard.press("ArrowLeft"); pruefe(akt() == "n4-1", "Pfeil links: " + akt())
    pg.locator("input[data-pbist='n1-4']").click(); pg.keyboard.press("End")
    pg.keyboard.press("ArrowLeft"); pruefe(akt() == "n1-4", "Cursor mitten im Wert: links bleibt im Feld")
    pg.keyboard.press("Home"); pg.keyboard.press("ArrowLeft"); pruefe(akt() == "n1-3", "am Anfang springt links: " + akt())
    pg.keyboard.press("ArrowRight"); pruefe(akt() == "n1-4", "ganz markiert springt rechts: " + akt())
    pg.keyboard.press("Delete"); pg.wait_for_timeout(100)
    pruefe(pg.input_value("input[data-pbist='n1-4']") == "", "Entf leert das Feld")
    pg.keyboard.type("12.05"); pg.evaluate("document.activeElement.setSelectionRange(2, 2)")
    pg.keyboard.press("Delete"); pg.wait_for_timeout(100)
    pruefe(pg.input_value("input[data-pbist='n1-4']") == "1205", "Entf mitten im Wert löscht nur ein Zeichen: " + pg.input_value("input[data-pbist='n1-4']"))
    pg.locator("input[data-pbist='n2-0']").click()
    pg.keyboard.press("Shift+ArrowRight"); pg.keyboard.press("Shift+ArrowDown"); pg.wait_for_timeout(100)
    pruefe(pg.locator("[data-padwahl]").count() == 4, "Shift + Pfeil markiert 4: %d" % pg.locator("[data-padwahl]").count())
    pg.keyboard.press("Delete"); pg.wait_for_timeout(200)
    pruefe(pg.input_value("input[data-pbist='n2-0']") == "" and pg.input_value("input[data-pbist='n2-1']") == "" and pg.inner_text("button[data-pbist='n3-1']") == "☐" and pg.inner_text("button[data-pbist='n3-0']") == "☐", "Entf leert alle markierten")
    pruefe(pg.input_value("input[data-pbist='n1-0']") == "OK", "nicht markierte bleiben")
    pg.keyboard.press("Escape")
    pg.locator("button[data-pbist='n3-2']").focus(); pg.keyboard.press("Delete"); pg.wait_for_timeout(100)
    pruefe(pg.inner_text("button[data-pbist='n3-2']") == "☐", "Entf leert Abhak-Knopf")
    pg.locator("input[data-pbist='n2-0']").click(); pg.keyboard.type("5"); pg.keyboard.press("Enter")
    pruefe(akt() == "n2-1", "Enter springt weiter wie bisher: " + akt())
    pg.screenshot(path="/tmp/pst_typ_3.png")
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(200)
    pg.screenshot(path="/tmp/pst_typ_4.png")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
