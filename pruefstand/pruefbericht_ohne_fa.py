# Berichte ohne FA (seit 1.1090.0, Wunsch Patrick 6. Dezember 2026): Prüfprotokoll ohne
# Fertigungsauftrag anlegen, ausfüllen, später einem FA zuweisen (Liste oder Knopf im
# Protokoll, Auswahl oder FA Nr. von Hand). Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle", "aql", "ll"], "aql": 1.0, "niveau": "II",
         "kopf": {"bezeichnung": "Testwelle", "index": "B", "bestaetigt": {"am": "2026-12-01T10:00:00Z", "visum": "RJ", "name": "Ramona", "index": "B"}},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Messschieber"}, {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"}]}

def zu_pb(pg):
    pg.evaluate("() => { location.hash = '#/start'; }"); pg.wait_for_timeout(400)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(700)

def dialoge_weg(pg, bis="#pb-blatt"):
    # Rückfragen (z. B. Teilegewicht) mit „Später“ / Abbrechen überspringen
    for _ in range(8):
        if pg.locator(bis).count(): return
        if pg.locator(".dialog-huelle").count():
            pg.locator(".dialog-huelle [data-nein]").last.click()
        pg.wait_for_timeout(500)

def neu_ohne_fa(pg, art):
    pg.click("#pb-ausfuellen"); pg.wait_for_selector(".dialog-huelle")
    pg.locator(".dialog-huelle input").first.fill("99999-0001")
    pg.locator(".dialog-huelle select").nth(1).select_option(art)
    pg.locator(".dialog-huelle [data-ja]").click(); pg.wait_for_timeout(800)
    dialoge_weg(pg)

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
        const m = (TEST.daten.machines || [])[0];
        TEST.daten.jobs.push({ id: 'jof1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'ruesten', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: 'X10CrNiS18-9', material_dm: 11 },
                             { id: 'jof2', job_number: '99999-0001', fa_nr: '2025000999', plan_status: 'fertig', planned_from: '2026-11-01', ended_at: '2026-11-10T10:00:00Z', target_quantity: 500 }); }""", STAMM)
    zu_pb(pg)
    pruefe(pg.locator(".qs-titelzeile #pb-ausfuellen").count() == 1, "Knopf „Bericht ausfüllen“ oben rechts")
    pruefe(pg.locator("#pb-ohnefa").count() == 0, "ohne Berichte ohne FA keine Liste")
    # Anstehendes zur Wahl: Erstteil von jof1 (Rüsten)
    pg.click("#pb-ausfuellen"); pg.wait_for_selector(".dialog-huelle select")
    opts = pg.locator(".dialog-huelle select").first.locator("option").all_inner_texts()
    pruefe(any("Erstteilprüfung · 99999-0001 · FA 2026000111" in o for o in opts), "anstehende Erstteilprüfung zur Wahl " + str(opts))
    arten = pg.locator(".dialog-huelle select").nth(1).locator("option").all_inner_texts()
    pruefe(arten == ["Erstteilprüfung", "Zwischenkontrolle", "Endkontrolle", "AQL", "LL Langläufer"], "Arten zur Wahl")
    pg.locator(".dialog-huelle [data-nein]").click(); pg.wait_for_timeout(400)

    # 1. Zwischenkontrolle ohne FA anlegen und ausfüllen
    neu_ohne_fa(pg, "zwischen")
    pruefe(pg.locator("#pb-blatt").count() == 1, "Protokoll ohne FA geht auf")
    pr = pg.evaluate("() => TEST.daten.pruefprotokolle.map(p => ({ job: p.job_id, fa: p.fa_nr, ohne: !!(p.kopf||{}).ohne_fa, k: (p.kopf||{}).kontrolle, art: (p.kopf||{}).art }))")
    pruefe(len(pr) == 1 and not pr[0]["job"] and not pr[0]["fa"] and pr[0]["ohne"] and pr[0]["k"] == "zwischen", "gespeichert ohne job_id und FA Nr. " + str(pr))
    pruefe(pg.locator(".pb-felder .pb-pflicht").count() == 0, "FA Nr. nicht rot")
    pruefe(pg.locator("#pb-fa-zuweisen").inner_text().strip() == "FA zuweisen", "Knopf FA zuweisen im Protokoll")
    pg.locator(".pb-bemerkung textarea").fill("Muster für Kunde, ohne Auftrag"); pg.wait_for_timeout(1300)
    pruefe(pg.evaluate("() => TEST.daten.pruefprotokolle[0].bemerkung") == "Muster für Kunde, ohne Auftrag", "Bemerkung gespeichert")
    pg.click("[data-esc-zurueck]"); pg.wait_for_timeout(900)
    pg.wait_for_selector("#pb-ohnefa")
    pruefe(pg.locator("[data-pbohnefa]").count() == 1, "steht in der Liste Berichte ohne FA")
    pruefe("Muster für Kunde" in pg.locator("#pb-ohnefa-liste").inner_text(), "Liste zeigt die Bemerkung")

    # 2. Aus der Liste einem Auftrag zuweisen
    pg.locator("[data-pbohnefazuweisen]").first.click(); pg.wait_for_selector(".dialog-huelle select")
    opts = pg.locator(".dialog-huelle select option").all_inner_texts()
    pruefe(any("FA 2026000111" in o for o in opts) and any("FA 2025000999" in o for o in opts), "Auswahl zeigt die Aufträge der HOCO Nr. " + str(opts))
    pg.locator(".dialog-huelle select").first.select_option("jof1")
    pg.locator(".dialog-huelle [data-ja]").click(); pg.wait_for_timeout(1200)
    x = pg.evaluate("() => TEST.daten.pruefprotokolle[0]")
    pruefe(x["job_id"] == "jof1" and x["fa_nr"] == "2026000111", "zugewiesen: job_id und FA Nr.")
    pruefe((x["kopf"] or {}).get("material", "").startswith("X10CrNiS18-9") and (x["kopf"] or {}).get("menge") == 800, "Material und Menge aus dem Auftrag")
    pruefe(pg.locator("[data-pbohnefa]").count() == 0, "nicht mehr in der Liste")

    # 3. Zweites Protokoll (AQL): im Protokoll FA Nr. von Hand → Auftrag gefunden; dann Zuweisung lösen
    neu_ohne_fa(pg, "aql")
    pruefe(pg.locator("#pb-blatt").count() == 1, "AQL ohne FA geht auf")
    pg.click("#pb-fa-zuweisen"); pg.wait_for_selector(".dialog-huelle select")
    pg.locator(".dialog-huelle input").last.fill("2025000999")
    pg.locator(".dialog-huelle [data-ja]").click(); pg.wait_for_timeout(1200)
    y = pg.evaluate("() => TEST.daten.pruefprotokolle.find(p => (p.kopf||{}).art === 'aql')")
    pruefe(y["fa_nr"] == "2025000999" and y["job_id"] == "jof2", "FA Nr. von Hand findet den Auftrag")
    pruefe(pg.locator(".pb-felder input").first.input_value() == "2025000999", "Feld FA Nr. zeigt die Zuweisung")
    pruefe(pg.locator("#pb-fa-zuweisen").inner_text().strip() == "FA ändern", "Knopf heisst jetzt FA ändern")
    pg.click("#pb-fa-zuweisen"); pg.wait_for_selector(".dialog-huelle select")
    pg.locator(".dialog-huelle select").first.select_option("-")
    pg.locator(".dialog-huelle [data-ja]").click(); pg.wait_for_timeout(1200)
    y = pg.evaluate("() => TEST.daten.pruefprotokolle.find(p => (p.kopf||{}).art === 'aql')")
    pruefe(not y["fa_nr"] and not y["job_id"], "Zuweisung gelöst")
    # Strg + Z nimmt das Lösen zurück
    pg.click("body", position={"x": 5, "y": 5}); pg.keyboard.press("Control+z"); pg.wait_for_timeout(1200)
    y = pg.evaluate("() => TEST.daten.pruefprotokolle.find(p => (p.kopf||{}).art === 'aql')")
    pruefe(y["fa_nr"] == "2025000999" and y["job_id"] == "jof2", "Rückgängig bringt die Zuweisung zurück")
    pruefe(pg.locator(".pb-felder input").first.input_value() == "2025000999", "offenes Protokoll zeigt nach Rückgängig die Zuweisung")
    pruefe(not pf, "keine Seitenfehler " + str(pf))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
