# Prüfberichte (seit 1.779.0, Wunsch Patrick 24. November 2026): was nötig ist
# und die Masse stehen in den Stammdaten der HOCO Nr. (pruef_stamm); im Reiter
# Todos Erstteil / AQL / LL, Liste der zuletzt bearbeiteten, „+ Protokoll“ mit
# Wahl der Art, Protokoll als A4-Blatt, drucken, löschen. Nur erfundene Daten.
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
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]").count() == 1, "auch ohne Suche sichtbar (1.871.0)")
    suche(pg)
    pruefe(pg.locator("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]").count() == 1, "Erstteil steht an")
    pruefe(pg.locator("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]").count() == 0, "AQL erst bei läuft")
    pruefe(pg.locator("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb1]").count() == 0, "Endkontrolle nicht beim Rüsten")
    pruefe(pg.locator("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb2]").count() == 0, "ohne Erstteilprüfung keine Endkontrolle (1.1020.0)")
    # Mit abgeschlossener Erstteilprüfung erscheint er (alt, damit „Zuletzt bearbeitet“ leer bleibt)
    pg.evaluate("() => TEST.daten.pruefprotokolle.push({ id: 'etjpb2', hoco_nr: '99999-0001', fa_nr: '2025000999', job_id: 'jpb2', kopf: { art: 'erstteil' }, werte: {}, entscheid: 'freigabe', abgeschlossen_am: '2026-11-01T09:00:00+00:00', erstellt_am: '2026-11-01T08:00:00+00:00' })")
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(500); pg.evaluate("() => { location.hash = '#/qs'; }"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb2]").count() == 1, "fertiger Auftrag mit Erstteilprüfung bei Endkontrolle")
    # Nur ein Suchfeld je Karte, auch bei den Vorlagen (1.1020.0)
    pruefe(pg.locator("#pb-masse-hoco").count() == 0 and pg.locator("#pb-masse-auf").count() == 0, "kein Knopf Prüfmasse bearbeiten mehr (1.1026.0)")
    # „Zuletzt bearbeitet“ ist weg (1.1024.0, Patrick: „finde ich unnötig“)
    pruefe(pg.locator("#pb-liste").count() == 0 and pg.locator("#pb-suche").count() == 0 and "Zuletzt bearbeitet" not in pg.inner_text("#pb-listen"), "keine Liste „Zuletzt bearbeitet“ mehr")
    pruefe(pg.locator("#pb-hochladen").count() == 0, "kein Excel-Hochladen im Reiter")
    pruefe(pg.locator("#pb-neu").count() == 0, "kein Knopf + Protokoll")
    # Suche je Spalte filtert nur ihre Spalte
    pg.fill("[data-pbtodosuche=endkontrolle]", "99999-0001"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb2]").count() == 1, "Suche findet HOCO Nr. in Endkontrolle")
    pg.fill("[data-pbtodosuche=endkontrolle]", "gibtsnicht"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb2]").count() == 0, "Suche blendet aus")
    pruefe(pg.locator("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]").count() == 1, "andere Spalte unberührt")
    pg.fill("[data-pbtodosuche=endkontrolle]", "99999-0001"); pg.wait_for_timeout(200)
    hoehen = pg.eval_on_selector_all("[data-pbtodosuche]", "els => els.map(e => e.offsetHeight)")
    pruefe(len(hoehen) == 3 and max(hoehen) < 50, f"Suchfeld in allen Spalten, klein {hoehen}")
    # Erstteil aus dem Todo
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]"); pg.wait_for_selector("[data-pbcheckliste]"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-pbcheck]").count() >= 3, "Checkliste mit Zeichnung, Lehren, sauber: %d" % pg.locator("[data-pbcheck]").count())
    pruefe(pg.locator("[data-pbcheck^='m']").count() == 0, "keine Messmittel als Prüfpunkt")
    pruefe(pg.locator("[data-pbcheckliste] [data-pbpm='PM-9']").count() >= 1, "Checkliste zeigt Prüfmittel PM-9 aus der Verwaltung")
    ct = pg.inner_text("[data-pbcheckliste]")
    pruefe("Isoma" not in ct and "Prüfstift" not in ct, "Isoma und Prüfstift nicht zum Checken")
    pruefe(pg.locator("#pb-check-quittieren").is_disabled(), "Quittieren erst wenn alles abgehakt")
    # Anpassen: Masse der Stammdaten öffnen, zurück, Haken sind zurückgesetzt
    pg.locator("[data-pbcheck]").first.check()
    pg.click("#pb-check-vorlage"); pg.wait_for_selector("[data-pstblatt] [data-pstseite]", timeout=8000)
    pruefe(pg.locator("#pst-blatt-auf").count() == 0, "Anpassen öffnet gleich das Masse-Blatt, ohne Zwischenseite")
    pg.click("#pst-blatt-zu"); pg.wait_for_timeout(300)
    if pg.locator(".dialog-huelle button:has-text('Trotzdem schliessen')").count():
        print("info  Rückfrage beim Schliessen: " + pg.inner_text(".dialog-huelle:has-text('Trotzdem schliessen')")[:120].replace("\n", " "))
        pg.locator(".dialog-huelle button:has-text('Trotzdem schliessen')").click()
    pg.wait_for_selector("[data-pbcheckliste]", timeout=8000); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-pbcheck]:checked").count() == 0 and pg.locator("[data-pbcheckliste] [data-pbpm='PM-9']").count() >= 1, "nach Anpassen Liste neu, ohne Haken")
    for c in pg.locator("[data-pbcheck]").all(): c.check()
    pg.click("#pb-check-quittieren"); pg.wait_for_selector("#pb-blatt"); pg.wait_for_timeout(300)
    pmo = pg.evaluate("() => TEST.daten.pruefmittel.find(p => p.id === 'pmx').ort_art")
    pruefe(pmo == "schrank", "Checkliste quittieren bucht noch nicht aus: %s" % pmo)
    bb = pg.evaluate("() => { const r = document.querySelector('#pb-blatt').getBoundingClientRect(); return [r.width, r.height]; }")
    pruefe(780 < bb[0] < 810 and bb[1] > 1000, "A4-Blatt: %s" % bb)
    # Seit 1.1173.0 nur noch 2 Teile (Patrick 10. Dezember 2026)
    pruefe(pg.locator("#pb-tabelle thead th").all_inner_texts()[2:-1] == ["Teil 1", "Teil 2"], "nur Teil 1 und 2: %s" % pg.locator("#pb-tabelle thead th").all_inner_texts())
    pg.fill("[data-pbist='n1-0']", "5.52"); pg.fill("[data-pbist='n1-1']", "5.60"); pg.mouse.move(5, 5); pg.wait_for_timeout(300)
    k0 = pg.get_attribute("[data-pbist='n1-0']", "class"); k1 = pg.get_attribute("[data-pbist='n1-1']", "class")
    pg.screenshot(path="/tmp/pb_protokoll.png")
    pruefe("pb-ist--gut" in k0 and "pb-ist--schlecht" in k1, "gut/schlecht")
    pruefe("rd 011" in pg.inner_text("#pb-blatt"), "Material mit Durchmesser im Kopf")
    pg.wait_for_timeout(1300)
    pp = pg.evaluate("() => TEST.daten.pruefprotokolle.filter(x => x.id !== 'etjpb2')")
    pruefe(len(pp) == 1 and pp[0].get("fa_nr") == "2026000111" and pp[0].get("job_id") == "jpb1", "Erstteil mit FA und Auftrag")
    pg.locator("input[name=pb-entscheid]").first.check(); pg.locator("[data-pbvisum]").last.select_option("Ramona"); pg.wait_for_timeout(200)
    pruefe(pg.locator("select[data-pbmaschinewahl]").count() == 1, "Maschine als Auswahlliste")
    mw = pg.eval_on_selector("select[data-pbmaschinewahl]", "e => e.value")
    pruefe(mw and any(ch.isdigit() for ch in mw.split()[-1]) and len(mw.split()) >= 2, "Maschine mit Nummer: %s" % mw)
    pg.evaluate("() => { window.__toasts = []; new MutationObserver(() => document.querySelectorAll('.toast-bereich > *').forEach(t => window.__toasts.includes(t.textContent) || window.__toasts.push(t.textContent))).observe(document.body, { childList: true, subtree: true }); }")
    pg.click("#pb-abschliessen"); pruefe(unterschreiben(pg), "Unterschrift-Fenster beim Abschliessen")
    pp = pg.evaluate("() => TEST.daten.pruefprotokolle.filter(x => x.id !== 'etjpb2')")
    ab = [((x.get("kopf") or {}).get("abschluss") or {}) for x in pp if x.get("abgeschlossen_am")]
    # Seit 1.1106.0 nur Initialen (Ramona Jordi = RJ), keine Unterschrift
    pruefe(ab and ab[0].get("name") == "RJ" and not ab[0].get("sig") and ab[0].get("visum") == "Ramona", "Visum und Initialen gespeichert: %s" % ab[:1])
    pruefe(pg.inner_text("[data-pbabschluss='Erstteilprüfung'] [data-pbvisumkurz]").strip() == "RJ" and pg.inner_text("[data-pbabschluss='Endkontrolle'] [data-pbvisumkurz]").strip() == "", "Block unten: Erstteil RJ, Endkontrolle leer")
    # Rückgängig öffnet das Protokoll wieder, die Einträge bleiben (1.1079.0)
    pid = pg.evaluate("() => (TEST.daten.pruefprotokolle.find(x => x.abgeschlossen_am && x.id !== 'etjpb2') || {}).id")
    werte0 = pg.evaluate("id => JSON.stringify((TEST.daten.pruefprotokolle.find(x => x.id === id) || {}).werte || {})", pid)
    pg.evaluate("() => document.activeElement && document.activeElement.blur && document.activeElement.blur()")
    pg.click("#rueck-knopf"); pg.wait_for_timeout(1500)
    if pg.locator(".dialog [data-ja]").count(): pg.click(".dialog [data-ja]"); pg.wait_for_timeout(1000)
    x = pg.evaluate("id => TEST.daten.pruefprotokolle.find(x => x.id === id)", pid)
    pruefe(x and not x.get("abgeschlossen_am") and json.dumps(x.get("werte") or {}, separators=(",", ":")) != "{}" and werte0 != "{}", "Rückgängig: wieder offen, Einträge behalten")
    pruefe(pg.locator("#pb-abschliessen").count() == 1, "Knopf Abschliessen wieder da")
    pg.click("#pb-abschliessen"); unterschreiben(pg)
    opts = pg.locator("[data-pbvisum]").last.locator("option").all_inner_texts()
    pruefe(opts[1:] == ["RJ", "FW", "NL", "PH", "RSB"], "Visum nur Initialen der QS-Leute: %s" % opts)
    pruefe(pp and pp[0].get("abgeschlossen_am"), "abgeschlossen")
    pg.locator("button:has-text('← Prüfberichte')").click(); pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(600); suche(pg)
    pruefe(pg.locator("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]").count() == 0, "Erstteil nicht mehr offen")
    st1 = pg.evaluate("() => TEST.daten.jobs.find(j => j.id === 'jpb1').plan_status")
    pruefe(st1 == "laeuft", "Freigabe stellt jpb1 auf läuft: %s" % st1)
    pmx = pg.evaluate("() => TEST.daten.pruefmittel.find(p => p.id === 'pmx')")
    pruefe(pmx.get("ort_art") == "maschine" and pmx.get("job_id") == "jpb1", "nach Freigabe ausgebucht: %s %s" % (pmx.get("ort_art"), pmx.get("job_id")))
    tt = " | ".join(pg.evaluate("() => window.__toasts || []")); pruefe("bald zur Kontrolle" in tt, "Meldung bei fälligem Prüfmittel: %s" % tt[:200])
    pruefe(pg.locator("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]").count() == 1, "AQL steht an bei läuft")
    # Endkontrolle als Zwischenkontrolle: nichts muss ausgefüllt sein, Auftrag bleibt bei Endkontrolle
    pg.evaluate("""() => { const j = TEST.daten.jobs.find(x => x.id === 'jpb2'); TEST.daten.erp_belege = (TEST.daten.erp_belege || []).concat([{ id: 'fa2', typ: 'fertigung', nr: String(j.fa_nr), status: 'offen',
        daten: { ap: [{ pos: 10, bez: 'Drehen komplett' }, { pos: 20, bez: 'Schleifen' }, { pos: 30, bez: 'Waschen fettfrei' }, { pos: 40, bez: 'Zwischenkontrolle' }, { pos: 50, bez: 'Härten extern' }, { pos: 60, bez: 'Zwischenkontrolle' }, { pos: 70, bez: 'Endkontrolle' }] } }]); }""")
    pg.click("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb2]"); pg.wait_for_selector("#pb-kontrolle")
    pg.click("[data-pbkontrolle=zwischen]"); pg.wait_for_timeout(300)
    pruefe("Zwischenkontrolle" in pg.inner_text("#pb-blatt"), "Titel Zwischenkontrolle")
    # Spalte Hinweis mit Vorschlag aus dem Arbeitsplan im ERP: alle Schritte seit der letzten Kontrolle (seit 1.1171.0)
    pg.wait_for_timeout(1200)
    hw = pg.locator("[data-pbhinweis=Zwischenkontrolle] input")
    pruefe(hw.count() == 1 and hw.input_value() == "nach Drehen komplett, Schleifen", "Hinweis-Vorschlag aus dem ERP: %s" % (hw.input_value() if hw.count() else "kein Feld"))
    zt = [x.get_attribute("data-pbabschluss") for x in pg.locator("[data-pbabschluss]").all()]
    # So viele Zwischenkontrollen wie im Arbeitsplan, die zweite mit vorgeschriebenem Hinweis (seit 1.1171.0)
    pruefe(zt == ["Erstteilprüfung", "Zwischenkontrolle", "Zwischenkontrolle", "Endkontrolle"], "Zeilen Erstteil, 2 × Zwischen, End: %s" % zt)
    pruefe("nach Härten extern" in pg.locator("[data-pbhinweis=Zwischenkontrolle]").nth(1).inner_text(), "Hinweis 2. Zwischenkontrolle aus dem Arbeitsplan")
    hw.fill("nach Schleifen Pos. 30"); pg.wait_for_timeout(1200)
    zw = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("kontrolle") == "zwischen"]
    pruefe(zw and zw[0]["kopf"].get("hinweis") == "nach Schleifen Pos. 30", "Hinweis gespeichert")
    pg.locator("input[name=pb-entscheid]").first.check(); pg.locator("[data-pbvisum]").last.select_option("Ramona"); pg.wait_for_timeout(200)
    pg.click("#pb-abschliessen"); pg.wait_for_timeout(1000)
    leerfrage = pg.locator(".dialog-huelle:has-text('leer')").count()
    pruefe(leerfrage == 0, "keine Frage nach leeren Feldern")
    unterschreiben(pg)
    if pg.locator(".dialog-huelle").count():
        pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
    zw = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("kontrolle") == "zwischen"]
    pruefe(zw and zw[0].get("abgeschlossen_am"), "Zwischenkontrolle abgeschlossen")
    pg.locator("button:has-text('← Prüfberichte')").click(); pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(600); suche(pg)
    pruefe(pg.locator("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jpb2]").count() == 1, "nach Zwischenkontrolle weiter bei Endkontrolle")
    # LL aus dem Todo
    pg.click("[data-pbtodo=aqlll] [data-pbtodoart=ll][data-pbtodoauftrag=jpb1]")
    # Seit 1.978.0 zuerst die Masse wählen, vorgewählt die mit Häkchen LL
    pg.wait_for_selector("#pb-ll-wahl"); pg.wait_for_timeout(300)
    pruefe(pg.locator("#pb-ll-wahl input:checked").count() == 2, "LL-Wahl: zwei Masse vorgewählt")
    pg.click("#pb-ll-fertig"); pg.wait_for_selector("#pb-ll-probe"); pg.wait_for_timeout(300)
    pruefe(pg.locator("#pb-tabelle tbody tr").count() == 3, "LL-Arbeitsliste mit den zwei gewählten Massen")
    pruefe("offen" in pg.inner_text("#pb-ll-heute"), "LL zeigt offene Messung von heute")
    pg.click("#pb-ll-probe"); pg.wait_for_timeout(1300)
    pg.click("#pb-ll-probe"); pg.wait_for_timeout(1300)
    pp = pg.evaluate("() => TEST.daten.pruefprotokolle")
    ll = [x for x in pp if (x.get("kopf") or {}).get("art") == "ll"]
    pr = (ll[0].get("werte") or {}).get("proben") or [] if ll else []
    pruefe(len(pr) == 1, "LL: je Halbtag nur eine Messung: %d" % len(pr))
    pruefe(pr and pr[0].get("runde") in ("vm", "nm"), "LL-Messung mit Morgen/Nachmittag")
    pruefe((ll[0].get("kopf") or {}).get("liste") is True if ll else False, "LL-Liste gemerkt")
    # Drucken öffnet den Betrachter
    pg.click("#pb-drucken"); pg.wait_for_timeout(4000)
    pruefe(pg.locator(".betrachter, .bt, [class*=betrachter]").count() > 0 or pg.locator("canvas").count() > 0, "Drucken zeigt das PDF")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    # Löschen
    pg.click("#pb-loeschen"); pg.wait_for_selector(".dialog-huelle"); pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle .knopf--gefahr, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
    pp = pg.evaluate("() => TEST.daten.pruefprotokolle.filter(x => x.id !== 'etjpb2')")
    pruefe(len(pp) == 2, "LL gelöscht: %d" % len(pp))
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(400); suche(pg)
    # Auftrag im Rüsten: Erstteil mit Freigabe stellt ihn auf läuft
    pg.evaluate("() => TEST.daten.jobs.push({ id: 'jpb3', job_number: '99999-0001', fa_nr: '2026000333', plan_status: 'ruesten', planned_from: '2026-11-24', target_quantity: 300 })")
    pg.locator("button:has-text('← Prüfberichte'), [data-qs=pruefberichte]").count()
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(500); pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); suche(pg)
    pg.wait_for_selector("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb3]")
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb3]"); pg.wait_for_selector("[data-pbcheckliste]")
    pg.click("button:has-text('Alle abhaken')"); pg.click("#pb-check-quittieren"); pg.wait_for_selector("#pb-blatt")
    pg.locator("input[name=pb-entscheid]").first.check(); pg.locator("[data-pbvisum]").last.select_option("Ramona"); pg.wait_for_timeout(200)
    pg.click("#pb-abschliessen"); unterschreiben(pg)
    pg.wait_for_timeout(1000)
    st = pg.evaluate("() => TEST.daten.jobs.find(j => j.id === 'jpb3').plan_status")
    pruefe(st == "laeuft", "nach Freigabe läuft der Auftrag: %s" % st)
    pg.locator("button:has-text('← Prüfberichte')").click(); pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(600); suche(pg)
    pruefe(pg.locator("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb3]").count() == 0, "Erstteil jpb3 nicht mehr in der Liste")
    pg.screenshot(path="/tmp/pb_uebersicht.png")
    # Stammdaten: Karte Prüfung mit Masse-Blatt
    # Ohne „Zuletzt bearbeitet“ (1.1024.0): das Protokoll über die Suche der Seite öffnen
    pg.evaluate("() => { const p = TEST.daten.pruefprotokolle.find(x => x.job_id === 'jpb3'); window.__pbHoco = p && p.hoco_nr; }")
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(400)
    pg.keyboard.type(pg.evaluate("() => window.__pbHoco") or "99999-0001"); pg.wait_for_timeout(500)
    tr = pg.locator(".suche-alles__treffer:has-text('Erstteil')")
    if tr.count(): tr.first.click()
    else: pg.keyboard.press("Enter")
    pg.wait_for_selector("#pb-blatt", timeout=8000); pg.wait_for_timeout(300)
    # Knopf „Vorlage öffnen“ statt „Stammdaten“ (1.1099.1): Masse-Blatt gleich hier, zurück zum Protokoll
    pruefe(pg.locator("button:text-is('Stammdaten')").count() == 0, "kein Knopf Stammdaten mehr im Protokoll")
    pg.click("#pb-vorlage-oeffnen"); pg.wait_for_selector("[data-pstblatt] [data-pstseite]", timeout=8000)
    pruefe(True, "Vorlage öffnen zeigt das Masse-Blatt")
    pg.click("#pst-blatt-zu"); pg.wait_for_timeout(300)
    if pg.locator(".dialog-huelle button:has-text('Trotzdem schliessen')").count():
        pg.locator(".dialog-huelle button:has-text('Trotzdem schliessen')").click()
    pg.wait_for_timeout(500)
    if not pg.locator("#pb-blatt").count() and pg.locator("button:has-text('Zurück zum Protokoll')").count():
        pg.locator("button:has-text('Zurück zum Protokoll')").first.click()
    pg.wait_for_selector("#pb-blatt", timeout=8000)
    pruefe(True, "zurück im Protokoll")
    # HOCO-Fenster jetzt über den Ordner im Kopf
    hn = pg.evaluate("() => window.__pbHoco")
    pg.locator("#pw-hoco").click(); pg.wait_for_timeout(1000)
    pg.fill("#hoco-such", hn); pg.wait_for_timeout(600)
    pg.locator("[data-hoco-auf='%s']" % hn).first.click()
    pg.wait_for_selector("#pst-zu-qs", timeout=8000)
    pruefe(pg.locator("#pst-blatt-auf").count() == 0, "Stammdaten ohne eigenes Masse-Blatt, nur Knopf Prüfbericht")
    pruefe(pg.locator("[data-hocoangabe=bezeichnung]").count() == 1 and pg.locator("[data-hocoangabe=alltol]").count() == 1, "Stammdaten zeigen Artikel und Allg. Toleranz")
    # Material bearbeitbar (seit 1.967.6)
    pg.click("#hoco-material-knopf"); pg.wait_for_selector(".dialog-huelle input[id$='-v']")
    pg.fill(".dialog-huelle input[id$='-v']", "1.4305 rd 15 h9"); pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(600)
    m = pg.evaluate("() => (TEST.daten.hoco_parts || []).map(x => x.material)")
    pruefe("1.4305 rd 15 h9" in m, "Material gespeichert")
    pruefe("Zum Prüfbericht" in pg.locator("#pst-zu-qs").inner_text(), "Knopf heisst Zum Prüfbericht")
    # 1.1091.0: keine Häkchen und kein Speichern mehr, nur was laut ERP nötig ist
    pg.wait_for_function("() => { const e = document.querySelector('[data-psterp]'); return e && !/geladen/.test(e.textContent); }", timeout=8000)
    t = pg.inner_text("[data-psterp]")
    pruefe(pg.locator("#pst [data-pstart], #pst #pst-speichern").count() == 0 and "Erstteilprüfung" in t and "AQL-Stichprobe 1" in t and "LL" in t, "Stammdaten: Prüfung laut ERP ohne Häkchen: " + t)
    pg.click("#pst-zu-qs")
    # Blatt geht direkt auf, ohne Klick auf „Masse-Blatt öffnen“ (1.1021.0)
    pg.wait_for_selector("[data-pstblatt] [data-pstseite]", timeout=8000)
    # Keine Zwischenseite mehr; AQL und Prüfniveau stehen oben im Blatt (1.1022.0)
    pruefe(pg.locator("#pst-blatt-auf").count() == 0, "keine Zwischenseite Prüfmasse")
    # AQL und Prüfniveau seit 1.1029.0 nicht mehr im Blatt (kommt später)
    pruefe(pg.locator("[data-pstblatt] [data-aqleingabe], [data-pstblatt] [data-niveaueingabe]").count() == 0 and pg.locator("[data-pstblatt] [data-pstkopffeld=alltol]").count() == 1, "ohne AQL/Niveau, mit Kopf im Blatt")
    pruefe(pg.locator("[data-pstseite]").count() == 1 and pg.locator("[data-pstblatt] tbody tr").count() == 5, "Masse-Blatt mit 5 Massen")
    # Werkzeuge und Hinweise links neben dem Blatt, nicht mehr im Blatt (1.1029.0)
    pruefe(pg.locator("[data-pstseitenleiste] #pst-mass-neu").count() == 1 and pg.locator("[data-pstseite] [data-pstzusatz]").count() == 0, "Werkzeuge in der Seitenleiste, nichts Zusätzliches im Blatt")
    lb = pg.evaluate("() => { const a = document.querySelector('[data-pstseitenleiste]').getBoundingClientRect(), s = document.querySelector('[data-pstseite]').getBoundingClientRect(); return [a.right, s.left]; }")
    pruefe(lb[0] <= lb[1], "Seitenleiste links neben dem Blatt: %s" % lb)
    pg.screenshot(path="/tmp/pst_seitenleiste.png")
    mins = pg.evaluate("() => [...document.querySelectorAll('[data-psttol$=\":min\"]')].map(i => i.value)")
    pruefe(len(mins) >= 1 and any(m for m in mins), "Toleranz Min/Max vorausgefüllt: %s" % mins[:3])
    # Prüfmittel/Hinweis über das kleine Fenster wählen
    pruefe(pg.locator("[data-pstblatt] th:has-text('Prüfmittel/Hinweis')").count() == 1, "Spalte heisst Prüfmittel/Hinweis")
    # Dunkler Modus: Zeile unter der Maus bleibt hell auf dem weissen Blatt (1.1010.1)
    pg.evaluate("() => document.body.classList.add('dunkel')")
    pg.locator("[data-pstblatt] tbody tr").nth(1).locator("td.pst-c-soll").hover()
    hg = pg.evaluate("() => getComputedStyle(document.querySelectorAll('[data-pstblatt] tbody tr')[1].querySelector('td.pst-c-soll')).backgroundColor")
    pruefe(hg in ("rgb(245, 248, 252)",), "dunkler Modus: Zeile unter der Maus hell (%s)" % hg)
    pg.evaluate("() => document.body.classList.remove('dunkel')")
    pg.mouse.move(0, 0)
    pg.locator("[data-pstpm]").nth(0).click(); pg.wait_for_selector("[data-pmwahl]")
    pg.click("[data-pmwart=pruefmittel]"); pg.wait_for_selector("[data-pmwid='PM-9']"); pg.click("[data-pmwid='PM-9']"); pg.click("[data-pmwok]"); pg.wait_for_timeout(200)
    v0 = pg.locator("[data-pstpm]").nth(0).input_value()
    pruefe("PM-9" in v0 and "GLD" in v0, "Prüfmittel gewählt, mit Nr. und abgekürzt: %s" % v0)
    pg.locator("[data-pstpm]").nth(1).click(); pg.wait_for_selector("[data-pmwahl]")
    pg.click("[data-pmwart=stift]"); pg.click("[data-pmwstift='PS-1']"); pg.click("[data-pmwstift='PS-2']"); pg.click("[data-pmwok]"); pg.wait_for_timeout(200)
    v1 = pg.locator("[data-pstpm]").nth(1).input_value()
    pruefe("Prüfstift" in v1 and "2.98" in v1 and "3.02" in v1, "zwei Prüfstifte gewählt: %s" % v1)
    # Prüfstifte ohne Verwaltung: aus der Toleranz vorgeschlagen (1.1119.0)
    pg.locator(".pst-soll").nth(3).fill("Ø14.5 -0.1")
    pg.locator("[data-pstpm]").nth(3).click(); pg.wait_for_selector("[data-pmwahl]")
    pg.click("[data-pmwart=stift]"); pg.wait_for_selector("[data-pmwstiftvor=gut]")
    vt = pg.inner_text("[data-pmwstifte]")
    pruefe("Gut 14.40" in vt and "Ausschuss 14.50" in vt, "Stifte aus Toleranz vorgeschlagen: %s" % vt.replace("\n", " "))
    pg.evaluate("() => document.body.classList.add('dunkel')"); pg.locator("[data-pmwahl]").screenshot(path="/tmp/pmw_vor.png"); pg.evaluate("() => document.body.classList.remove('dunkel')")
    pg.fill("[data-pmwstiftfrei]", "14.45"); pg.click("[data-pmwstiftdazu]"); pg.click("[data-pmwok]"); pg.wait_for_timeout(200)
    v3 = pg.locator("[data-pstpm]").nth(3).input_value()
    pruefe(v3 == "Prüfstift 14.40 / 14.50 / 14.45", "Prüfstifte ohne Verwaltung übernommen: %s" % v3)
    # Hinweisfeld normal hoch, auch dunkel (1.1119.0)
    pg.evaluate("() => document.body.classList.add('dunkel')")
    pg.locator("[data-pstpm]").nth(2).click(); pg.wait_for_selector("[data-pmwahl]")
    pg.click("[data-pmwart=hinweis]"); pg.wait_for_timeout(200)
    h = pg.evaluate("() => { const i = document.querySelector('[data-pmwhinweis]'); return [i.getBoundingClientRect().height, getComputedStyle(i).borderTopStyle, getComputedStyle(i).backgroundColor]; }")
    pruefe(h[0] >= 38 and h[1] == "solid" and h[2] == "rgb(19, 32, 44)", "Hinweisfeld normal hoch, dunkel sauber: %s" % h)
    pg.screenshot(path="/tmp/pmw_hinweis_dunkel.png")
    pg.click("[data-pmwart=stift]"); pg.wait_for_timeout(200); pg.screenshot(path="/tmp/pmw_stift_dunkel.png")
    pg.evaluate("() => document.body.classList.remove('dunkel')"); pg.wait_for_timeout(100); pg.screenshot(path="/tmp/pmw_stift_hell.png")
    pg.click("[data-pmwart=hinweis]"); pg.fill("[data-pmwhinweis]", "Sichtprüfung"); pg.click("[data-pmwok]"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-pstpm]").nth(2).input_value() == "Sichtprüfung", "Hinweis gesetzt")
    # Hinweis „Grenzlehrdorn“ + Soll: das passende Mittel wird gleich vorgewählt
    pg.locator(".pst-soll").nth(4).fill("Ø5.5 ±0.05")
    pg.locator("[data-pstpm]").nth(4).click(); pg.wait_for_selector("[data-pmwahl]")
    pg.click("[data-pmwart=hinweis]"); pg.fill("[data-pmwhinweis]", "Grenzlehrdorn"); pg.click("[data-pmwok]"); pg.wait_for_timeout(200)
    pg.locator("[data-pstpm]").nth(4).click(); pg.wait_for_selector("[data-pmwid='PM-9']"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-pmwid='PM-9']").is_checked(), "Grenzlehrdorn aus Hinweis und Mass gefunden")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pg.locator("[data-pstpm]").nth(3).click(); pg.wait_for_selector("[data-pmwahl]"); pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-pmwahl]").count() == 0 and pg.locator("[data-pstblatt]").count() == 1, "Escape schliesst nur das kleine Fenster")
    # Leiste wie beim EB, Spalte AQL, Vorschau (seit 1.943.0)
    pruefe(pg.locator(".pst-blattleiste.betrachter__kopf .betrachter__titel").count() == 1, "obere Leiste wie beim EB")
    # Spalten LL und AQL weg (1.1108.0): Masse für AQL wählt die AQL-Vorlage, für LL der LL-Start
    pruefe(pg.locator("[data-pstblatt] th:text-is('AQL')").count() == 0 and pg.locator("[data-pstblatt] th:text-is('LL')").count() == 0, "keine Spalten LL und AQL im Masse-Blatt")
    pruefe(pg.locator("[data-pstmessart]").count() == 0, "Schalter Abhaken/Zahl ist weg (1.1110.0)")
    pruefe(pg.locator("[data-pstblatt] td.pst-c-kn").count() == 0, "keine Zeilenknöpfe mehr neben dem Blatt")
    pg.click("#pst-vorschau"); pg.wait_for_timeout(200)
    pruefe(pg.locator("#pst-mass-neu").count() == 0 and pg.locator("[data-pstblatt] td.pst-c-kn").count() == 0 and pg.locator("[data-pstkopf]").count() == 0, "Vorschau ohne Bearbeiten-Knöpfe")
    pg.screenshot(path="/tmp/pst_vorschau.png")
    pruefe(pg.locator("[data-pstblatt] .pst-tol").count() == 0 and pg.locator("[data-pstblatt] th:text-is('AQL')").count() == 0
           and pg.locator("[data-pstblatt] th:text-is('LL')").count() == 0, "Vorschau ohne Min/Max, LL und AQL wie das Protokoll")
    pg.click("#pst-vorschau"); pg.wait_for_timeout(200)
    pruefe(pg.locator("#pst-mass-neu").count() == 1, "zurück zum Bearbeiten")
    for i in range(18):
        pg.click("#pst-mass-neu")
    pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-pstseite]").count() == 2, "zweite Seite bei 23 Massen: %d" % pg.locator("[data-pstseite]").count())
    pg.click("#pst-abschnitt-neu"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-abschnitt").count() >= 1, "Abschnitt angelegt")
    pg.locator("[data-pstkopf]").nth(2).click(); pg.wait_for_timeout(900)
    pg.locator("[data-pstabschnittdavor]").first.click(); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-abschnitt").count() >= 2, "Abschnitt davor eingefügt")
    # Strg + Z nimmt den eben eingefügten Abschnitt wieder weg, auch mit Fokus im Feld (seit 1.967.5)
    n_ab = pg.locator(".pst-abschnitt").count()
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(200)
    pruefe(pg.locator(".pst-abschnitt").count() == n_ab - 1, "Strg + Z nimmt den Abschnitt zurück: %d" % pg.locator(".pst-abschnitt").count())
    pg.locator("[data-pstkopf]").nth(2).click(); pg.wait_for_timeout(900)
    pg.locator("[data-pstabschnittdavor]").first.click(); pg.wait_for_timeout(200)
    # Ganze Zeilen am Griff links ziehen (seit 1.1023.0, Pfeile oben sind weg):
    # die Zeilen wandern beim Ziehen schon mit, Strg + Z nimmt zurück
    k0 = pg.locator("[data-pstkopf]"); g = pg.locator("[data-pstgriff]")
    pruefe(pg.locator("#pst-mark-hoch").count() == 0 and g.count() > 5, "Griff an jeder Zeile, keine Pfeile oben")
    ids = lambda: pg.evaluate("() => [...document.querySelectorAll('[data-pstblatt] tbody tr[data-pstzeile]')].slice(0, 6).map(t => t.dataset.pstzeile)")
    k0.nth(4).click(); k0.nth(5).click(modifiers=["Shift"]); pg.wait_for_timeout(900)  # sonst zählt Strg + Z die Schritte davor mit
    v = ids(); a = g.nth(4).bounding_box(); z = k0.nth(0).bounding_box()
    pg.mouse.move(a["x"] + 5, a["y"] + 5); pg.mouse.down()
    pg.mouse.move(a["x"] + 5, z["y"] + 4, steps=12); pg.wait_for_timeout(150)
    n = ids()
    pruefe(pg.locator("tr.pst-gepackt").count() == 2 and n[:2] == v[4:6], "Zeilen wandern beim Ziehen mit: %s" % n)
    pg.screenshot(path="/tmp/pst_ziehen.png")
    pg.mouse.up(); pg.wait_for_timeout(200)
    n = ids()
    pruefe(n[:2] == v[4:6] and n[2:6] == v[0:4] and pg.locator("tr.pst-gepackt").count() == 0, "zwei Zeilen nach oben gezogen: %s -> %s" % (v, n))
    pruefe(pg.locator("tr.pst-markiert").count() == 2, "bleiben markiert")
    pg.wait_for_timeout(800); pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    pruefe(ids() == v, "Strg + Z nimmt das Ziehen zurück: %s" % ids())
    # Eine einzelne, nicht markierte Zeile am Griff nach unten ziehen
    pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
    v = ids(); a = g.nth(0).bounding_box(); z = k0.nth(2).bounding_box()
    pg.mouse.move(a["x"] + 5, a["y"] + 5); pg.mouse.down()
    pg.mouse.move(a["x"] + 5, z["y"] + z["height"] - 4, steps=12); pg.mouse.up(); pg.wait_for_timeout(200)
    n = ids()
    pruefe(n[0] == v[1] and n.index(v[0]) >= 1, "einzelne Zeile nach unten gezogen: %s -> %s" % (v, n))
    pg.wait_for_timeout(800); pg.keyboard.press("Control+z"); pg.wait_for_timeout(300)
    # Antippen einer markierten Zeile ohne Ziehen: nur noch diese markiert
    k0.nth(4).click(); k0.nth(5).click(modifiers=["Shift"]); k0.nth(5).click(); pg.wait_for_timeout(100)
    pruefe(pg.locator("tr.pst-markiert").count() == 1, "Antippen markiert nur noch eine")
    # Eingabefelder haben einen sichtbaren Rahmen
    rahmen = pg.evaluate("() => getComputedStyle(document.querySelector('[data-pstblatt] .pst-soll')).borderTopStyle")
    pruefe(rahmen == "solid", "Soll-Feld hat Rahmen: %s" % rahmen)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(100)
    # Zeilen markieren wie Excel: Kopf antippen, Shift bis zur vierten, leeren, dann löschen
    k = pg.locator("[data-pstkopf]")
    k.nth(1).click(); k.nth(3).click(modifiers=["Shift"]); pg.wait_for_timeout(150)
    pruefe(pg.locator("tr.pst-markiert").count() == 3, "3 Zeilen markiert: %d" % pg.locator("tr.pst-markiert").count())
    pg.click("#pst-mark-leeren"); pg.wait_for_timeout(150)
    leer = pg.evaluate("() => [...document.querySelectorAll('tr.pst-markiert input:not([type=checkbox])')].every(i => !i.value)")
    pruefe(leer, "markierte Zeilen geleert")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
    pruefe(pg.locator("tr.pst-markiert").count() == 0 and pg.locator("[data-pstblatt]").count() == 1, "Escape hebt Markierung auf, Blatt bleibt")
    k.nth(1).click(); k.nth(2).click(modifiers=["Shift"]); pg.click("#pst-mark-weg"); pg.wait_for_timeout(200)
    pg.locator(".dialog-huelle button:has-text('Löschen')").click(); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-pstblatt] tbody tr").count() == 23, "2 Zeilen gelöscht: %d" % pg.locator("[data-pstblatt] tbody tr").count())
    pg.screenshot(path="/tmp/pst_blatt.png")
    # Kein Knopf Speichern mehr, Schliessen speichert (seit 1.1029.0)
    pruefe(pg.locator("#pst-blatt-speichern").count() == 0, "kein Knopf Speichern im Blatt")
    pg.click("#pst-blatt-zu"); pg.wait_for_timeout(600)
    pruefe(pg.locator(".dialog-huelle:has-text('Trotzdem schliessen')").count() == 0, "Schliessen fragt nicht, sondern speichert")
    # anderer Index als in den Stammdaten: Rückfrage, „Ja“ übernimmt ihn in die Stammdaten
    frage = pg.locator(".dialog-huelle:has-text('Neuer Index')").count()
    if frage: pg.locator(".dialog-huelle button:has-text('Ja, neuer Index')").click(); pg.wait_for_timeout(800)
    hp = pg.evaluate("() => (TEST.daten.hoco_parts || []).find(x => x.hoco_nr === '99999-0001') || {}")
    pruefe(not frage or hp.get("index_nr") == "B", "Index-Rückfrage übernimmt in die Stammdaten: %s %s" % (frage, hp.get("index_nr")))
    st = pg.evaluate("() => TEST.daten.pruef_stamm[0]")
    pruefe(len(st.get("zeilen") or []) == 23, "gespeichert: %d Zeilen" % len(st.get("zeilen") or []))
    # Masse für AQL setzt seit 1.1106.0 nur noch die AQL-Vorlage: hier wie von dort zwei Masse wählen
    pg.evaluate("() => { const m = TEST.daten.pruef_stamm[0].zeilen.filter(z => !('abschnitt' in z)); m[3].aql = true; m[4].aql = true; }")
    pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-pstblatt]").count() == 0 and pg.locator("#pst").count() == 0, "Blatt nach dem Speichern zu, zurück in den Prüfberichten")
    # AQL-Protokoll nimmt nur die Masse mit Häkchen AQL (seit 1.943.0)
    for _ in range(3):
        if pg.locator("#pb-todo").count() or not pg.locator("button:has-text('← Prüfberichte')").count(): break
        pg.locator("button:has-text('← Prüfberichte')").first.click(); pg.wait_for_timeout(600)
    pg.wait_for_selector("#pb-todo", timeout=8000); pg.wait_for_timeout(600); suche(pg)
    pg.click("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]"); pg.wait_for_timeout(1000)
    # Masse geändert, Visum der Prüfmasse weg: Hinweis beim Öffnen (seit 1.1030.0)
    pruefe(pg.locator(".dialog-huelle h2:has-text('Prüfmasse noch nicht bestätigt')").count() == 1, "Hinweis Prüfmasse ohne Visum beim Öffnen")
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    aq = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("art") == "aql"]
    zz = [z for z in ((aq[-1].get("kopf") or {}).get("zeilen") or []) if "abschnitt" not in z] if aq else []
    aw = (aq[-1].get("kopf") or {}).get("auswahl") or [] if aq else []
    pruefe(len(aw) == 2 and len(zz) >= 5, "AQL: 2 Masse mit Häkchen AQL vorgewählt, alle 5 zum Wählen: %d/%d" % (len(aw), len(zz)))
    pg.wait_for_selector("#pb-aql-wahl"); pg.click("#pb-aql-fertig"); pg.wait_for_selector("#pb-aql-arbeit"); pg.wait_for_timeout(300)
    # Los 800 (Kennbuchstabe J), AQL 1.0, Prüfart reduziert (Vorgabe seit 1.1093.0):
    # ISO 2859-1 Tabelle 2-C, J reduziert 32 Stück, bei 1.0 Pfeil hinunter → 50 Stück, Ac 1 / Re 2
    pruefe("50 Teile" in pg.inner_text("#pb-aql-arbeit"), "AQL-Arbeitsliste nennt die Stichprobe: " + pg.inner_text("#pb-aql-arbeit"))
    pruefe(pg.locator("[data-pbergwahl]").count() == 2 and pg.locator("[data-pbnio]").count() == 0, "AQL-Tabelle nur mit den gewählten Massen, ohne Spalte n.i.O.")
    pruefe("davon n.i.O." not in pg.inner_text("#pb-tabelle"), "Spalte „davon n.i.O.“ weg")
    for el in pg.locator("[data-pbergwahl]").all(): el.select_option("OK")
    pg.wait_for_timeout(1200)
    pruefe("annehmen" in pg.inner_text("#pb-aql-ergebnis"), "AQL: Los annehmen")
    aq = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("art") == "aql"]
    wv = aq[-1].get("werte") or {}
    pruefe(all((wv.get(i) or {}).get("geprueft") == "50" for i in aw), "Geprüft von selbst 50: %s" % json.dumps(wv)[:200])
    pg.locator("[data-pbergwahl]").first.select_option("n.i.O."); pg.wait_for_timeout(300)
    pruefe("zurückweisen" in pg.inner_text("#pb-aql-ergebnis"), "AQL: n.i.O. gewählt weist zurück")
    # AQL ohne Prüf-Entscheid und ohne Erstteil/Endkontrolle unten (seit 1.1109.0)
    pruefe(pg.locator("input[name=pb-entscheid]").count() == 0 and pg.locator("#pb-aql-vorschlag").count() == 0, "AQL ohne Prüf-Entscheid")
    zt = [x.get_attribute("data-pbabschluss") for x in pg.locator("[data-pbabschluss]").all()]
    pruefe(len(zt) == 1 and zt[0].startswith("AQL"), "AQL-Abschluss nur mit eigener Zeile: %s" % zt)
    # AQL eintippen, gilt auch für die Stammdaten (seit 1.981.0; Prüfniveau seit 1.1093.0 immer II)
    pg.fill("#pb-aql [data-aqleingabe], [data-aqleingabe]", "2"); pg.wait_for_timeout(200)
    pruefe("1.5" in pg.inner_text("[data-aqlstufe]") if pg.locator("[data-aqlstufe]").count() else False, "AQL 2 rechnet mit Stufe 1.5")
    pg.locator("[data-aqleingabe]").first.blur(); pg.wait_for_timeout(1500)
    # Los 800, AQL 1.5, reduziert: J → 32 Stück, Ac 1 / Re 2
    pruefe("32 Stück" in pg.inner_text("#pb-aql"), "AQL 1.5 reduziert, Stichprobe 32: " + pg.inner_text("#pb-aql")[:80])
    stx = pg.evaluate("() => TEST.daten.pruef_stamm[0]")
    pruefe(stx.get("aql") == 2 and stx.get("niveau") == "II", "AQL/Niveau in die Stammdaten übernommen: %s %s" % (stx.get("aql"), stx.get("niveau")))
    # Auftrag fertig: LL schliesst sich von selbst ab
    pg.evaluate("() => { TEST.daten.pruefprotokolle.push({ id: 'llauto', hoco_nr: '99999-0001', fa_nr: '2026000111', job_id: 'jpb1', kopf: { art: 'll', zeilen: [], auswahl: [] }, werte: { proben: [] }, erstellt_am: new Date().toISOString() });"
                " TEST.daten.jobs.find(j => j.id === 'jpb1').plan_status = 'fertig'; }")
    pg.locator("button:has-text('← Prüfberichte')").first.click(); pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(1500)
    ll = [x for x in pg.evaluate("() => TEST.daten.pruefprotokolle") if (x.get("kopf") or {}).get("art") == "ll"]
    pruefe(ll and ll[0].get("abgeschlossen_am") and (ll[0].get("kopf") or {}).get("autoZu"), "LL nach fertig von selbst abgeschlossen: %s" % json.dumps([{k: x.get(k) for k in ("job_id", "fa_nr", "abgeschlossen_am")} for x in ll]))
    # Liste „Artikel ohne Bericht“ (seit 1.983.0, als Liste neben den anderen seit 1.1012.0)
    pg.evaluate("() => TEST.daten.jobs.push({ id: 'jpb9', job_number: '88888-0001', fa_nr: '2026000999', plan_status: 'geplant', planned_from: '2026-12-03', target_quantity: 100 })")
    pg.evaluate("() => TEST.daten.jobs.push({ id: 'jpb11', job_number: '99999-0001', fa_nr: '2026000997', plan_status: 'geplant', planned_from: '2026-12-05', target_quantity: 100 })")
    pg.evaluate("() => TEST.daten.jobs.push({ id: 'jpb10', job_number: '77777-0002', fa_nr: '2026000998', plan_status: 'geplant', planned_from: '2026-12-04', target_quantity: 100 })")
    # Protokoll ohne Masse in den Stammdaten: die Vorlage bleibt trotzdem (1.1025.1)
    pg.evaluate("() => TEST.daten.pruefprotokolle.push({ id: 'pv1', hoco_nr: '77777-0002', kopf: { art: 'erstteil' }, werte: {}, erstellt_am: new Date().toISOString() })")
    pg.evaluate("() => TEST.daten.pruefbericht_dateien.push({ id: 'dv1', hoco_nr: '77777-0002', name: '77777-0002 Pruefbericht.xlsx', url: 'http://127.0.0.1/x.xlsx', quelle: 'ordner', geaendert: '2026-10-01T08:00:00Z' })")
    pruefe(pg.locator("#pb-ohne-bericht").count() == 0, "Knopf „Art. ohne Bericht“ ist weg")
    pg.locator("button:has-text('Prüfberichte')").first.click(); pg.wait_for_timeout(300)
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(500); pg.evaluate("() => { location.hash = '#/qs'; }"); pg.wait_for_timeout(1500)
    pg.wait_for_selector("#pb-listen #pb-ohne [data-pbohne]", timeout=8000)
    lage = pg.evaluate("() => ['#pb-ohne', '#pb-letzte-liste'].map(s => { const e = document.querySelector(s); return e ? Math.round(e.closest('.pb-karte').getBoundingClientRect().top) : null; })")
    pruefe(lage[0] is not None and lage[0] == lage[1], "Listen stehen nebeneinander: %s %s" % (lage, pg.inner_text("#pb-listen")[:300].replace("\n", " | ")))
    import os
    if os.environ.get("PB_BILDER"):
        for b, h in ((1600, 1000), (1024, 1366), (390, 844)):
            pg.set_viewport_size({"width": b, "height": h}); pg.wait_for_timeout(400)
            pg.locator("#pb-listen").scroll_into_view_if_needed()
            pg.screenshot(path="/tmp/pb_listen_%d.png" % b)
            pruefe(pg.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1"), "kein seitliches Rollen bei %d" % b)
        pg.set_viewport_size({"width": 1400, "height": 900})
    # Alte Protokolle löschen (seit 1.1013.0)
    pg.evaluate("() => TEST.daten.pruefprotokolle.push({ id: 'uralt', hoco_nr: '77777-0001', kopf: { art: 'erstteil' }, werte: {}, erstellt_am: '2026-11-01T08:00:00+00:00' })")
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(500); pg.evaluate("() => { location.hash = '#/qs'; }"); pg.wait_for_timeout(1500)
    if pg.locator("#pb-alte-weg").count():
        pg.click("#pb-alte-weg"); pg.wait_for_timeout(400)
        pg.locator(".dialog button:has-text('Löschen')").last.click(); pg.wait_for_timeout(1500)
        pruefe(not any(x.get("id") == "uralt" for x in pg.evaluate("() => TEST.daten.pruefprotokolle")), "„Alte löschen“ löscht das alte Protokoll")
    else:
        pruefe(False, "Knopf „Alte löschen“ fehlt")
    pg.screenshot(path="/tmp/pb_ohne.png")
    pruefe(pg.locator("[data-pbohne='88888-0001']").count() == 1, "geplanter Artikel ohne Masse in der Liste")
    # Seit 1.1075.0 „Nächste Berichte“: alles, was noch rot ist (auch mit Massen oder Excel)
    pruefe(pg.locator("[data-pbohne='99999-0001'] [data-pbohneknopf='Bestätigen']").count() == 1, "Artikel mit unbestätigten Massen in der Liste, Knopf Bestätigen")
    pruefe(pg.locator("[data-pbohne='88888-0001'] [data-pbohneknopf='Anlegen']").count() == 1, "Artikel ohne alles: Knopf Anlegen")
    farbe = pg.eval_on_selector("[data-pbohne='88888-0001'] b", "e => getComputedStyle(e).color")
    pruefe(farbe == "rgb(198, 40, 40)", "HOCO Nr. ohne Bericht rot wie ungeprüfte Vorlagen: " + farbe)
    pruefe(pg.locator("[data-pbohne='77777-0002']").count() == 1 and pg.locator("[data-pbletzte='77777-0002']").count() == 1, "Artikel mit Excel links (rot) und rechts als Vorlage")
    # Bestätigt (Visum) fällt weg
    pg.evaluate("() => { const s = TEST.daten.pruef_stamm.find(x => x.hoco_nr === '99999-0001'); s.kopf = { ...(s.kopf || {}), bestaetigt: { visum: 'RJ', am: new Date().toISOString() } }; }")
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(500); pg.evaluate("() => { location.hash = '#/qs'; }"); pg.wait_for_timeout(1500)
    pg.wait_for_selector("#pb-ohne [data-pbohne]", timeout=8000)
    pruefe(pg.locator("[data-pbohne='99999-0001']:not([data-pbohneaql])").count() == 0, "bestätigte Prüfmasse nicht mehr in der Liste")
    # Mit Excel öffnet Tippen die Vorlage (mit „Prüfmasse OK“)
    pg.click("[data-pbohne='77777-0002']"); pg.wait_for_timeout(1500)
    pruefe(pg.locator("[data-pbvorlage='77777-0002']").count() == 1, "mit Excel: Tippen öffnet die Vorlage")
    # Die Test-Datei ist nicht lesbar: zurück über den Knopf „← Prüfberichte“
    pg.click("[data-pbvorlage='77777-0002'] [data-esc-zurueck]"); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-pbohne='88888-0001']", timeout=8000)
    # AQL-Zeilen (seit 1.1094.0, Knopf „Einrichten“) prüft pb_naechste_aql.py
    # Reihenfolge und Farben (1.1078.0): Anlegen zuoberst, dann nach Termin; rot < 7 Tage, orange < 14 Tage
    pg.evaluate("""() => { const t = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
      TEST.daten.pruef_stamm.push({ hoco_nr: '66666-0001', arten: ['erstteil'], zeilen: [{ id: 'a', nr: '1', soll: '5' }], kopf: {} },
                                  { hoco_nr: '66666-0002', arten: ['erstteil'], zeilen: [{ id: 'a', nr: '1', soll: '5' }], kopf: {} },
                                  { hoco_nr: '66666-0003', arten: ['erstteil'], zeilen: [{ id: 'a', nr: '1', soll: '5' }], kopf: {} });
      TEST.daten.jobs.push({ id: 'je1', job_number: '66666-0003', plan_status: 'geplant', planned_from: t(30) },
                           { id: 'je2', job_number: '66666-0002', plan_status: 'geplant', planned_from: t(10) },
                           { id: 'je3', job_number: '66666-0001', plan_status: 'geplant', planned_from: t(3) }); }""")
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(500); pg.evaluate("() => { location.hash = '#/qs'; }"); pg.wait_for_timeout(1500)
    pg.wait_for_selector("[data-pbohne='66666-0003']", timeout=8000)
    reihe = pg.evaluate("() => [...document.querySelectorAll('#pb-ohne-liste tr[data-pbohne]:not([data-pbohneaql])')].map(r => r.dataset.pbohne + ':' + r.dataset.pbeile + ':' + (r.querySelector('[data-pbohneknopf]') || {}).dataset.pbohneknopf)")
    erste_bestaetigen = next(i for i, x in enumerate(reihe) if x.endswith("Bestätigen"))
    pruefe(all(x.endswith("Anlegen") for x in reihe[:erste_bestaetigen]) and all(x.endswith("Bestätigen") for x in reihe[erste_bestaetigen:]), "Anlegen zuoberst: %s" % reihe)
    pos = [next(i for i, x in enumerate(reihe) if x.startswith(h)) for h in ["66666-0001", "66666-0002", "66666-0003"]]
    pruefe(pos == sorted(pos), "nach Termin sortiert")
    pruefe(any(x.startswith("66666-0001:rot") for x in reihe) and any(x.startswith("66666-0002:orange") for x in reihe) and any(x.startswith("66666-0003::") for x in reihe), "Farben rot / orange / keine")
    bg = pg.eval_on_selector("[data-pbohne='66666-0001'] td", "e => getComputedStyle(e).backgroundColor")
    pruefe(bg == "rgb(253, 236, 234)", "rot nur leicht: " + bg)
    # Zeichnung nur oben in einem Bericht, nicht auf der Startseite (1.1079.1)
    pruefe(pg.locator("#pb-listen [data-pbzeichnung], #pb-todo [data-pbzeichnung]").count() == 0, "Startseite ohne Knopf Zeichnung (1.1079.1)")
    # 1.1080.0: laufende nicht, HOCO Nr. aus Text, ✕ nach unten zu „Nicht dringend“, ↩ zurück
    pg.evaluate("""() => { const t = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
      TEST.daten.pruef_stamm.push({ hoco_nr: '44444-0001', arten: ['erstteil', 'll'], zeilen: [{ id: 'a', nr: '1', soll: '5' }], kopf: {} });
      TEST.daten.jobs.push({ id: 'jl2', job_number: '44444-0001', plan_status: 'laeuft', planned_from: t(-5) });
      TEST.daten.pruef_stamm.push({ hoco_nr: '33333-0001', arten: ['erstteil'], zeilen: [{ id: 'a', nr: '1', soll: '5' }], kopf: {} });
      TEST.daten.jobs.push({ id: 'jl3', job_number: '33333-0001', plan_status: 'laeuft', planned_from: t(-3) });
      TEST.daten.erp_artikel = TEST.daten.erp_artikel || [];
      TEST.daten.erp_artikel.push({ id: 'ea1', art: 'hofer', nr: '33333-0001', daten: { vorschriften: { pruef: 'Prüfung nach AQL 1.0 II' } } });
      TEST.daten.jobs.push({ id: 'jl1', job_number: '55555-0001', plan_status: 'laeuft', planned_from: t(-20) },
                           { id: 'jt1', job_number: '66666-0003 NEUTEIL TESTSERIE ?', plan_status: 'geplant', planned_from: t(1) }); }""")
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(500); pg.evaluate("() => { location.hash = '#/qs'; }"); pg.wait_for_timeout(1500)
    pg.wait_for_selector("[data-pbohne='66666-0003']", timeout=8000)
    pruefe(pg.locator("[data-pbohne='55555-0001']").count() == 0, "laufender Auftrag nicht in der Liste")
    # Seit 1.1091.0 zählen die Häkchen der Stammdaten nicht mehr, nur das ERP
    pruefe(pg.locator("[data-pbohne='44444-0001']").count() == 0, "LL nur in den Stammdaten zählt nicht mehr (1.1091.0)")
    pruefe(pg.locator("[data-pbohne='33333-0001'] [data-pbimlauf]").count() == 1 and "AQL" in pg.inner_text("[data-pbohne='33333-0001'] [data-pbimlauf]"), "laufend mit AQL in den ERP-Vorschriften steht drin (1.1083.0)")
    pruefe(pg.locator("[data-pbohne*='NEUTEIL']").count() == 0 and pg.locator("[data-pbohne='66666-0003'] [data-pbohneknopf='Bestätigen']").count() == 1, "HOCO Nr. aus Text erkannt, Masse gefunden")
    pruefe(pg.get_attribute("[data-pbohne='66666-0003']", "data-pbeile") == "rot", "nächster Termin aus dem Text-Auftrag (rot)")
    pg.click("[data-pbndknopf='66666-0001']"); pg.wait_for_timeout(400)
    reihe = pg.evaluate("() => [...document.querySelectorAll('#pb-ohne-liste tr[data-pbohne]')].map(r => r.dataset.pbohne)")
    pruefe(reihe and reihe[-1] == "66666-0001" and pg.locator("#pb-ohne-liste .pb-nd-titel").count() == 1, "✕: ganz nach unten unter „Nicht dringend“")
    pruefe(pg.evaluate("() => (localStorage.getItem(Object.keys(localStorage).find(k => /qsNichtDringend/.test(k))) || '')") == "66666-0001", "je Person gemerkt")
    xb = pg.locator("[data-pbndknopf='66666-0002']").bounding_box(); zb = pg.locator("[data-pbohne='66666-0002'] td").last.bounding_box()
    pruefe(xb and zb and xb["y"] - zb["y"] < 8 and (zb["x"] + zb["width"]) - (xb["x"] + xb["width"]) < 8, "✕ oben rechts in der Zeile")
    pg.click("[data-pbndknopf='66666-0001']"); pg.wait_for_timeout(400)
    pruefe(pg.locator("#pb-ohne-liste .pb-nd-titel").count() == 0 and pg.get_attribute("[data-pbohne='66666-0001']", "data-pbnd") is None, "↩ holt sie zurück")
    # Knöpfe am Zeilenende nie abgeschnitten (Patrick 4. Dezember 2026: „die Hälfte ist ja abgeschnitten“)
    for b, hh in [(1440, 900), (1280, 800), (820, 1180), (390, 844)]:
        pg.set_viewport_size({"width": b, "height": hh}); pg.wait_for_timeout(500)
        pruefe(pg.evaluate("() => { const l = [...document.querySelectorAll('#pb-ohne-liste button, #pb-letzte-liste button')]; return l.length > 0 && l.every(b => { const r = b.getBoundingClientRect(), k = b.closest('.pb-listen__rollen').getBoundingClientRect(); return r.right <= k.right + 1; }); }"), "Knöpfe nicht abgeschnitten bei %d" % b)
    pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(400)
    pg.click("[data-pbohne='88888-0001']"); pg.wait_for_timeout(1000)
    pruefe("88888-0001" in pg.inner_text("[data-pstblatt] .betrachter__titel") if pg.locator("[data-pstblatt]").count() else False, "Tippen öffnet gleich das Masse-Blatt")
    pruefe(pg.locator("[data-pstblatt] [data-pbzeichnung]").count() == 1, "Masse-Blatt hat oben den Knopf Zeichnung")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
