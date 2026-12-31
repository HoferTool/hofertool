# Bericht zurücksetzen (seit 1.1326.0, Wunsch Patrick 31. Dezember 2026): Admins setzen einen
# Prüfbericht auf Anfang; Werte, Entscheid, Visum, Checkliste leer, die auf den Auftrag
# ausgebuchten Prüfmittel kommen zurück in den Schrank, danach kommt wieder die Checkliste.
# Seit 1.1327.0 in der Liste neben „Skip“, eine Rückfrage ohne Grund. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

HOCO = "99999-0007"
STAMM = {"hoco_nr": HOCO, "arten": ["erstteil"], "aql": None, "niveau": None,
         "kopf": {"bezeichnung": "Testbolzen", "zeichnung": "Z-7", "index": "A", "bestaetigt": {"visum": "RJ", "name": "Ramona Jordi", "am": "2026-12-01T09:30:00Z", "index": "A"}},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5"}]}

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
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s];
        const m = (TEST.daten.machines || [])[0];
        TEST.daten.jobs.push({ id: 'jzs1', job_number: s.hoco_nr, fa_nr: '2026000777', plan_status: 'ruesten', planned_from: '2026-12-20', target_quantity: 500, machine_id: m && m.id });
        TEST.daten.pruefprotokolle = [{ id: 'ppz1', hoco_nr: s.hoco_nr, fa_nr: '2026000777', job_id: 'jzs1',
          kopf: { art: 'erstteil', zeilen: s.zeilen, vorlage: s.kopf, checkliste: { am: '2026-12-30T08:00:00Z', visum: 'RJ' }, pm_ist: { n1: { pm_id: 'pmz1', nr: 'L-77', text: 'L-77' } } },
          werte: { n1: ['5.51', '5.50'] }, entscheid: 'freigabe', visum: 'RJ', datum: '2026-12-30', bemerkung: 'alt',
          erstellt_am: '2026-12-30T08:00:00Z', geaendert_am: '2026-12-30T08:00:00Z', abgeschlossen_am: null }];
        TEST.daten.pruefmittel = [{ id: 'pmz1', nr: 'L-77', bezeichnung: 'Grenzlehrdorn', mass: 'Ø5.5', status: 'aktiv', ort_art: 'maschine', machine_id: m && m.id, job_id: 'jzs1', einsatz_tage: 2, zaehlt_seit: null },
                                  { id: 'pmz2', nr: 'L-78', bezeichnung: 'Grenzlehrdorn', mass: 'Ø6', status: 'aktiv', ort_art: 'maschine', machine_id: m && m.id, job_id: 'janders', einsatz_tage: 1, zaehlt_seit: null }]; }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-pbzurueck=jzs1]").count() == 1, "Admin sieht Zurücksetzen neben Skip")
    pg.screenshot(path="/tmp/zs-liste.png")
    pg.click("[data-pbzurueck=jzs1]"); pg.wait_for_timeout(1200)
    t = pg.inner_text(".dialog-huelle .dialog") if pg.locator(".dialog-huelle .dialog").count() else ""
    pruefe("Checkliste" in t and "Schrank" in t, "Rückfrage erklärt Checkliste und Schrank")
    pruefe(pg.locator(".dialog-huelle input, .dialog-huelle textarea").count() == 0, "kein Grund nötig")
    pg.screenshot(path="/tmp/zs-frage.png")
    pg.locator(".dialog-huelle button:has-text('Zurücksetzen')").last.click(); pg.wait_for_timeout(1500)
    pruefe(pg.locator(".dialog-huelle .dialog").count() == 0, "nur eine Rückfrage")
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 0, "Protokoll bleibt zu")
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jzs1]"); pg.wait_for_timeout(1200)
    pruefe(pg.locator("[data-pbcheckliste=ppz1]").count() == 1, "beim Öffnen wieder die Checkliste")
    pruefe(pg.locator("#pb-zuruecksetzen").count() == 0, "kein Knopf im Protokoll selber")
    pp = pg.evaluate("TEST.daten.pruefprotokolle.find(x => x.id === 'ppz1')")
    pruefe(not pp["werte"] and not pp.get("entscheid") and not pp.get("visum") and not pp["kopf"].get("checkliste") and not pp["kopf"].get("pm_ist"), "Werte, Entscheid, Visum, Checkliste leer")
    pm = pg.evaluate("TEST.daten.pruefmittel")
    a = [x for x in pm if x["id"] == "pmz1"][0]; b = [x for x in pm if x["id"] == "pmz2"][0]
    pruefe(a["ort_art"] == "schrank" and not a.get("job_id") and a["einsatz_tage"] == 2, "Prüfmittel des Auftrags wieder eingebucht")
    pruefe(b["ort_art"] == "maschine", "fremdes Prüfmittel bleibt an der Maschine")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
