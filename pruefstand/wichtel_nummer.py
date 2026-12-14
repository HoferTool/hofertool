# Wichtel-Nummer in HOFERTIME (1.1235.0, Wunsch Patrick 14. Dezember 2026):
# im Dezember Knopf „🎁 Wichteln“, zeigt die eigene geheime Nummer aus
# wichtel_meine_nummer mit Anleitung; Escape schliesst nur das Fenster.
import time, json
from datetime import date, datetime, timedelta
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

EINST = [{"person_id": "u1", "erfasst": True, "lohnart": "monat", "soll_woche_h": 42.5, "pensum": 100,
          "saldo_start_tag": "2026-12-01", "saldo_start_min": 0, "ferien_tage_jahr": 25, "ferien_uebertrag": 0}]
def start(p, monat):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1200, "height": 850}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:300]))
    body = FAKE + ";\nTEST.daten.zeit_stempel = []; TEST.daten.zeit_personen = %s; TEST.daten.zeit_verlauf = [];\n" % json.dumps(EINST) + \
        "TEST.rpc.zeit_abwesenheiten = () => []; TEST.rpc.wichtel_meine_nummer = () => 17;\n"
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.clock.set_system_time(datetime(2026, monat, 15, 10, 0))
    pg.goto(f"http://127.0.0.1:{PORT}/hofertime/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt", state="attached"); pg.wait_for_timeout(1000)
    pg.evaluate("location.hash='#/zeit'"); pg.wait_for_selector("#ze-knopf")
    return br, pg, pf

with sync_playwright() as p:
    br, pg, pf = start(p, 12)
    pruefe(pg.locator("#ze-wichtel-knopf").count() == 1, "Knopf Wichteln im Dezember")
    pg.click("#ze-wichtel-knopf"); pg.wait_for_selector("#ze-wichtel-nr")
    pruefe(pg.inner_text("#ze-wichtel-nr") == "17", "eigene Nummer angezeigt")
    pruefe("Freitagmittag" in pg.inner_text("#ze-wichtel") and "Post-it" in pg.inner_text("#ze-wichtel") and "niemandem" in pg.inner_text("#ze-wichtel"), "Anleitung dabei")
    pg.screenshot(path="/tmp/wichtel-nummer.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pruefe(pg.locator("#ze-wichtel").count() == 0 and pg.locator("#ze-knopf").count() == 1, "Escape schliesst nur das Fenster")
    pruefe(not pf, "keine Seitenfehler: %s" % pf[:2])
    br.close()
    br, pg, pf = start(p, 11)
    pruefe(pg.locator("#ze-wichtel-knopf").count() == 0, "kein Knopf im November")
    br.close()
print("Fehler:", "keine" if not fehler else len(fehler))
