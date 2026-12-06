# AQL-Vorlagen in „Nächste Berichte“ (seit 1.1094.0, Patrick 6. Dezember 2026: „bei nächste
# Berichte sollen natürlich auch AQL stehen, falls sie nächstens gebraucht werden und nicht
# ready sind“). Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = [
  {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle"], "aql": None, "niveau": None,
   "kopf": {"bezeichnung": "Testwelle", "index": "B", "bestaetigt": {"am": "2026-12-01T10:00:00Z", "visum": "RJ", "name": "Ramona", "index": "B"}},
   "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5"},
              {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"},
              {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H"}]},
  {"hoco_nr": "99999-0003", "arten": ["erstteil", "endkontrolle", "aql"], "aql": 1.0, "niveau": "II", "kopf": {},
   "zeilen": [{"id": "m1", "nr": "1", "soll": "Ø4 ±0.1", "pm": "Messschieber", "aql": True}]},
]
ERP = [{"id": "ea1", "art": "hofer", "nr": "99999-0001", "daten": {"vorschriften": {"pruef": "Materialattest\nAQL 0.65 Red."}}},
       {"id": "ea2", "art": "hofer", "nr": "99999-0002", "daten": {"vorschriften": {"verpackung": "Beutel", "pruef": "Prüfung nach AQL 1,0 Niveau II"}}},
       {"id": "ea3", "art": "hofer", "nr": "99999-0009", "daten": {"vorschriften": {"pruef": "Messbericht ohne Stichprobe"}}},
       {"id": "ea4", "art": "kunde", "nr": "K-1", "daten": {"vorschriften": {"pruef": "AQL 1.0"}}}]

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe in ((1440, 900), (390, 844)):
        ctx = br.new_context(viewport={"width": breite, "height": hoehe}, timezone_id="Europe/Zurich")
        pg = ctx.new_page()
        pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("""([s, e]) => { TEST.daten.pruef_stamm = s; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
            TEST.daten.erp_artikel = e;
            const m = (TEST.daten.machines || [])[0];
            const heute = new Date(); const in3 = new Date(heute.getTime() + 3 * 864e5).toISOString().slice(0, 10);
            TEST.daten.jobs.push({ id: 'jna1', job_number: '99999-0001', fa_nr: '2026000222', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 1000, machine_id: m && m.id });
            TEST.daten.jobs.push({ id: 'jna2', job_number: '99999-0002', fa_nr: '2026000223', plan_status: 'geplant', planned_from: in3, target_quantity: 500, machine_id: m && m.id });
            TEST.daten.jobs.push({ id: 'jna3', job_number: '99999-0009', fa_nr: '2026000224', plan_status: 'geplant', planned_from: in3, target_quantity: 500, machine_id: m && m.id }); }""", [STAMM, ERP])
        pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
        pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
        pg.wait_for_selector("#pb-ohne-liste"); pg.wait_for_timeout(800)
        aql = pg.locator("#pb-ohne-liste [data-pbohneaql]")
        hocos = sorted(aql.nth(i).get_attribute("data-pbohne") for i in range(aql.count()))
        pruefe(hocos == ["99999-0001", "99999-0002"], f"{breite}: AQL-Zeilen nur mit AQL im ERP: {hocos}")
        pruefe(pg.get_attribute("[data-pbohneaql][data-pbohne='99999-0002']", "data-pbohneaql") == "ohne", f"{breite}: 0002 ohne Prüfmasse")
        pruefe(pg.get_attribute("[data-pbohneaql][data-pbohne='99999-0001']", "data-pbohneaql") == "offen", f"{breite}: 0001 offen")
        pruefe(pg.locator("[data-pbohneaql][data-pbohne='99999-0001'] [data-pbohneknopf=Einrichten]").count() == 1, f"{breite}: Knopf Einrichten")
        pruefe(pg.locator("#pb-ohne-liste tr[data-pbohne='99999-0009']:not([data-pbohneaql])").count() == 1, f"{breite}: normaler Bericht 0009 bleibt")
        pruefe(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), f"{breite}: kein seitliches Rollen")
        if breite == 390:
            pruefe(not pf, "keine Seitenfehler: " + "; ".join(pf)); ctx.close(); continue
        # Nicht dringend wirkt nur auf die AQL-Zeile
        pg.click("[data-pbndknopf='aql:99999-0002']"); pg.wait_for_timeout(300)
        pruefe(pg.get_attribute("[data-pbohneaql][data-pbohne='99999-0002']", "data-pbnd") == "1", "AQL-Zeile nicht dringend")
        pg.click("[data-pbndknopf='aql:99999-0002']"); pg.wait_for_timeout(300)
        # Tippen öffnet die AQL-Vorlage, einrichten, dann ist die Zeile weg
        pg.click("[data-pbohneaql][data-pbohne='99999-0001'] [data-pbohneknopf=Einrichten]"); pg.wait_for_selector("#pb-aqlv-liste"); pg.wait_for_timeout(400)
        pruefe(True, "AQL-Vorlage geht auf")
        pg.locator("[data-pbaqlvmass=n2]").check()
        pg.click("#pb-aqlv-speichern"); pg.wait_for_timeout(800)
        pg.click("[data-pbaqlvorlage] [data-esc-zurueck]"); pg.wait_for_selector("#pb-ohne-liste"); pg.wait_for_timeout(1000)
        pruefe(pg.locator("[data-pbohneaql][data-pbohne='99999-0001']").count() == 0, "nach Einrichten keine AQL-Zeile mehr")
        pruefe(pg.locator("[data-pbohneaql][data-pbohne='99999-0002']").count() == 1, "0002 noch da")
        pruefe(not pf, "keine Seitenfehler: " + "; ".join(pf))
        ctx.close()
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
