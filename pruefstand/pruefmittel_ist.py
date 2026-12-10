# Prüfmittel-Nr. im Bericht wählbar (seit 1.1125.0, Wunsch Patrick 8. Dezember 2026):
# Die Nr. der Vorlage ist nur Empfehlung; beim Ausfüllen tippt man die Zelle
# Prüfmittel an und wählt das Stück mit gleichem Mass, das man wirklich hat.
# Die Wahl aus dem Pad (PP QS) steht schon drin, Ausbuchen nimmt die gewählte Nr.
# Im Pad zeigt jede Vorgabe die Stücke mit gleichem Mass. Nur erfundene Daten.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = {"hoco_nr": "99999-0001", "arten": ["erstteil"],
         "kopf": {"bezeichnung": "Testwelle", "bestaetigt": {"am": "2026-12-01T10:00:00Z", "visum": "RJ", "name": "Ramona", "index": ""}},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn 5.45 / 5.55", "pm_art": "pruefmittel", "pm_id": "pmx", "pm_nr": "PM-9"},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"},
                    {"id": "n3", "nr": "3", "soll": "M2", "pm": "Gewindelehrdorn M2 6H", "pm_art": "pruefmittel", "pm_id": "g1", "pm_nr": "G-1"},
                    {"id": "n4", "nr": "4", "soll": "M2", "pm": "Gewindelehrdorn M2 6H", "pm_art": "pruefmittel", "pm_id": "g1", "pm_nr": "G-1"},
                    # Fortlaufend (1.1125.0): Mass ohne Nr. und Seite 2, die wieder bei 1 anfängt
                    {"id": "n5", "nr": "", "soll": "gleichmässiges Drehbild", "pm": "Sichtprüfung"},
                    {"id": "n6", "nr": "1", "soll": "Ra 1.6", "pm": "Sichtprüfung"},
                    {"id": "n7", "nr": "2", "soll": "Rundlauf 0.02", "pm": "Messuhr"}]}
PM = [{"id": "pmx", "nr": "PM-9", "bezeichnung": "Grenzlehrdorn", "mass": "5.45 / 5.55", "ort_art": "maschine", "status": "aktiv"},
      {"id": "pmy", "nr": "PM-10", "bezeichnung": "Grenzlehrdorn", "mass": "5.45 / 5.55", "ort_art": "schrank", "status": "aktiv"},
      {"id": "g1", "nr": "G-1", "bezeichnung": "Gewindelehrdorn", "nennmass": "M2 6H", "ort_art": "schrank", "status": "aktiv"},
      {"id": "g2", "nr": "G-2", "bezeichnung": "Gewindelehrdorn", "nennmass": "M2 6H", "ort_art": "schrank", "status": "aktiv"},
      {"id": "g3", "nr": "G-3", "bezeichnung": "Gewindelehrdorn", "nennmass": "M3 6H", "ort_art": "schrank", "status": "aktiv"}]

def seite(br, b=1440, h=900, mobil=False):
    ctx = br.new_context(viewport={"width": b, "height": h}, has_touch=mobil, is_mobile=mobil, timezone_id="Europe/Zurich")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return pg

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = seite(br)
    pg.evaluate("""([s, pm]) => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
        TEST.daten.erp_artikel = [{ id: 'eapb', art: 'hofer', nr: '99999-0001', daten: { vorschriften: { pruef: '' } } }];
        TEST.daten.pruefmittel = pm;
        TEST.rpc.pruefmittel_pruefstand_lesen = () => [];
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.rpc.pruefmittel_schrank_lesen = () => TEST.daten.pruefmittel.filter(p => p.ort_art === 'schrank');
        TEST.rpc.pruefmittel_ausbuchen = (a) => { const j = TEST.daten.jobs.find(x => x.id === a.p_job); let n = 0;
          TEST.daten.pruefmittel.forEach(p => { if (a.p_ids.includes(p.id) && p.ort_art === 'schrank') { p.ort_art = 'maschine'; p.machine_id = j.machine_id; p.job_id = j.id; n++; } }); return n; };
        const m = (TEST.daten.machines || [])[0];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'ruesten', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: '1.4305', material_dm: 12 });
        // Im Pad hat die Produktion G-2 als benutzte Lehre angegeben
        TEST.daten.prod_selbstpruefung = [{ id: 'ps1', job_id: 'jpb1', hoco_nr: '99999-0001', werte: { _lehren: { liste: [{ text: 'Gewindelehrdorn M2 6H', pm_id: 'g2', nr: 'G-2' }] } } }]; }""", [STAMM, PM])
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('.nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    for sp in ("erstteil",):
        if pg.locator(f"[data-pbtodosuche={sp}]").count(): pg.fill(f"[data-pbtodosuche={sp}]", "99999-0001")
    pg.wait_for_timeout(300)
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb1]"); pg.wait_for_selector("[data-pbcheckliste]"); pg.wait_for_timeout(300)
    pg.click("button:has-text('Alle abhaken')"); pg.click("#pb-check-quittieren"); pg.wait_for_selector("#pb-blatt"); pg.wait_for_timeout(1500)
    pruefe(pg.locator("[data-pbpmist='n2']").count() == 0, "Messschieber ohne Wahl")
    mt = pg.inner_text("#pb-mat-werkstoff") if pg.locator("#pb-mat-werkstoff").count() else ""
    pruefe("1.4305 rd 12 mm" in mt, "Material-Zeile mit Durchmesser (1.1125.1): " + mt)
    nrn = pg.eval_on_selector_all("#pb-tabelle tbody tr:not(.pb-abschnitt) td:first-child", "els => els.map(e => e.textContent.trim())")
    pruefe(nrn == ["1", "2", "3", "4", "5", "6", "7"], "fortlaufend nummeriert: %s" % nrn)
    t1 = pg.inner_text("[data-pbpmist='n1']")
    pruefe("PM-9" in t1 and "empfohlen" in t1, "Empfehlung PM-9 sichtbar: " + t1)
    t3 = pg.inner_text("[data-pbpmist='n3']"); t4 = pg.inner_text("[data-pbpmist='n4']")
    pruefe("G-2" in t3 and "G-2" in t4 and "empfohlen" not in t3, "Wahl aus dem Pad G-2 übernommen: %s / %s" % (t3, t4))
    # PM-9 ist an einer anderen Maschine: PM-10 wählen
    pg.click("[data-pbpmist='n1']"); pg.wait_for_selector("[data-pbiwahl-fenster]")
    fw = pg.inner_text("[data-pbiwahl-fenster]")
    pruefe("PM-10" in fw and "PM-9" in fw and "empfohlen" in fw and "G-1" not in fw, "Fenster zeigt Stücke mit gleichem Mass: " + fw.replace("\n", " | ")[:200])
    pg.screenshot(path=os.environ.get("BILD", "/tmp/pb_pmist_fenster.png"))
    pg.click("[data-pbiwahl='PM-10']"); pg.wait_for_timeout(1500)
    t1 = pg.inner_text("[data-pbpmist='n1']")
    pruefe("PM-10" in t1 and "empfohlen" not in t1, "PM-10 gewählt: " + t1)
    # M2: G-1 statt G-2, gilt für beide Masse
    pg.click("[data-pbpmist='n3']"); pg.wait_for_selector("[data-pbiwahl-fenster]")
    fw = pg.inner_text("[data-pbiwahl-fenster]")
    pruefe("Empfohlen ist Nr. G-1" in fw, "Empfehlung bleibt G-1 trotz Wahl G-2")
    pruefe("G-1" in fw and "G-2" in fw and "G-3" not in fw, "M2: nur G-1, G-2: " + fw.replace("\n", " | ")[:200])
    pg.click("[data-pbiwahl='G-1']"); pg.wait_for_timeout(1500)
    pruefe("G-1" in pg.inner_text("[data-pbpmist='n4']"), "Wahl gilt für alle Masse mit derselben Lehre")
    pp = pg.evaluate("() => TEST.daten.pruefprotokolle[0]")
    ist = ((pp or {}).get("kopf") or {}).get("pm_ist") or {}
    pruefe(ist.get("n1", {}).get("pm_id") == "pmy" and ist.get("n3", {}).get("pm_id") == "g1", "gespeichert in kopf.pm_ist: %s" % ist)
    st = pg.evaluate("() => TEST.daten.pruef_stamm[0].zeilen[0].pm_nr")
    pruefe(st == "PM-9", "Vorlage bleibt bei der Empfehlung: %s" % st)
    # Zurück zur Empfehlung und wieder PM-10
    pg.click("[data-pbpmist='n1']"); pg.wait_for_selector("[data-pbileer]"); pg.click("[data-pbileer]"); pg.wait_for_timeout(400)
    pruefe("empfohlen" in pg.inner_text("[data-pbpmist='n1']"), "Zurück zur Empfehlung")
    pg.click("[data-pbpmist='n1']"); pg.wait_for_selector("[data-pbiwahl-fenster]"); pg.click("[data-pbiwahl='PM-10']"); pg.wait_for_timeout(1200)
    # Abschliessen mit Freigabe: ausgebucht wird PM-10, nicht PM-9
    pg.locator("input[name=pb-entscheid]").first.check(); pg.locator("[data-pbvisum]").last.select_option("Ramona"); pg.wait_for_timeout(200)
    pg.click("#pb-abschliessen")
    for _ in range(8):
        pg.wait_for_timeout(500)
        if pg.locator("#pb-sig").count():
            if not pg.locator("#pb-sig-visum").input_value(): pg.select_option("#pb-sig-visum", "Ramona")
            pg.wait_for_timeout(500); pg.click("#pb-sig-ok"); pg.wait_for_timeout(1000)
            for _ in range(2):
                if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
            break
        if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click()
    pg.wait_for_timeout(1500)
    pm = pg.evaluate("() => Object.fromEntries(TEST.daten.pruefmittel.map(p => [p.nr, p.job_id || '']))")
    pruefe(pm.get("PM-10") == "jpb1" and pm.get("G-1") == "jpb1" and not pm.get("G-2"), "Ausgebucht die gewählten: %s" % pm)
    pg.context.close()

    # Pad: je Vorgabe die Stücke mit gleichem Mass
    pg = seite(br, 1180, 820, True)
    def zumPad():
        pg.evaluate("location.hash='#dashboard'"); pg.wait_for_timeout(700)
        pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_selector("#pad [data-padwo='parks']")
        pg.click("#pad [data-padwo='parks']"); pg.wait_for_selector("#pad [data-park]")
        pg.locator("#pad [data-park]").first.click(); pg.wait_for_timeout(800)
        if pg.locator("#pad [data-padtyp]").count(): pg.locator("#pad [data-padtyp]").first.click(); pg.wait_for_timeout(800)
        pg.locator("#pad .pad-kachel--maschine").filter(has_not_text="kein Auftrag").first.click()
        pg.wait_for_selector("#pad .pad-stk-zahl"); pg.wait_for_timeout(1000)
        return pg.inner_text("#pad .pad-wert--gross")
    nr = zumPad()
    pg.click("#pad [data-padzu]"); pg.wait_for_timeout(400)
    jid = pg.evaluate("""([nr, s, pm]) => {
        const j = TEST.daten.jobs.find(x => x.job_number === nr && !x.ended_at);
        TEST.daten.jobs.filter(x => x.machine_id === j.machine_id && x !== j && x.plan_status === 'laeuft').forEach(x => x.plan_status = 'geplant');
        j.plan_status = 'ruesten';
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.daten.pruefmittel = pm; TEST.daten.prod_selbstpruefung = [];
        TEST.daten.pruef_stamm = [{ ...s, hoco_nr: nr }];
        return j.id; }""", [nr, STAMM, PM])
    zumPad()
    pg.wait_for_selector("#pad [data-padfeld='ppqs']"); pg.wait_for_timeout(800)
    pg.click("#pad [data-padfeld='ppqs']"); pg.wait_for_selector("[data-pplehren]"); pg.wait_for_timeout(1200)
    # Seit 1.1171.0: je Vorgabe steht ein Vorschlag, antippen zeigt alle mit gleichem Mass
    reihen = pg.locator("[data-pplreihe]")
    m2 = [i for i in range(reihen.count()) if "M2" in reihen.nth(i).inner_text()]
    pruefe(len(m2) == 1, "Pad: Vorgabe M2 da")
    i = str(m2[0]) if m2 else "0"
    pruefe(pg.inner_text("[data-pplreihewahl='%s']" % i).find("G-") >= 0, "Pad: M2 hat einen Vorschlag: " + pg.inner_text("[data-pplreihewahl='%s']" % i))
    pg.click("[data-pplreihewahl='%s']" % i); pg.wait_for_selector("[data-pplwahl]")
    pruefe(pg.locator("[data-pplwahlid='G-1']").count() == 1 and pg.locator("[data-pplwahlid='G-2']").count() == 1 and pg.locator("[data-pplwahlid='G-3']").count() == 0, "Pad: M2-Stücke G-1, G-2 zur Wahl")
    pg.click("[data-pplwahlid='G-2']"); pg.wait_for_timeout(200)
    pruefe("G-2" in pg.inner_text("[data-pplreihewahl='%s']" % i), "Pad: G-2 gewählt")
    pg.screenshot(path=os.environ.get("BILD2", "/tmp/pad_stuecke.png"))
    pg.click("[data-pplok]"); pg.wait_for_timeout(1000)
    w = pg.evaluate("(jid) => { const r = (TEST.daten.prod_selbstpruefung || []).find(x => x.job_id === jid); return r && r.werte && r.werte._lehren; }", jid)
    ids = [x.get("pm_id") for x in (w or {}).get("liste", [])]
    pruefe("g2" in ids and "g1" not in ids, "Pad: G-2 gespeichert: %s" % w)
    br.close()
print("Prüfmittel wirklich benutzt | Fehler:", "; ".join(fehler) if fehler else "keine")
