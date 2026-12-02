# Abwesenheit in den Betriebsferien (1.1005.0, Patrick 2. Dezember 2026:
# Kompensieren 21.–24.12.2026 erschien in HOFERTIME nicht und auf der
# Planwand ab 4. Januar). Der Eintrag bleibt auf seinen Tagen, HOFERTIME
# zeigt ihn dort und zieht die Sollzeit ab; die Planwand zeigt ihn nicht
# im Januar. Ohne Eintrag bleiben die Betriebsferien ohne Soll.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

EINST = [{"person_id": "u1", "lohnart": "monat", "soll_woche_h": 42.5, "pensum": 100, "saldo_start_tag": "2026-12-01",
          "saldo_start_min": 0, "ferien_tage_jahr": 25, "ferien_uebertrag": 0}]
KOMP = {"id": "v1", "person": "Test", "von": "2026-12-21", "tage": 4, "zeile": 1, "abwesenheit": "kompensieren", "planwand": True, "genehmigt": True}

def start(p, adresse, zeit, extra=""):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:300]))
    pg.clock.set_fixed_time(zeit)
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).role = 'admin';\n" + \
        "TEST.daten.zeit_stempel = []; TEST.daten.zeit_personen = %s; TEST.daten.zeit_verlauf = [];\n" % json.dumps(EINST) + \
        "TEST.daten.vacations = [%s]; TEST.rpc.zeit_abwesenheiten = () => [%s];\n" % (json.dumps(KOMP), json.dumps(KOMP)) + extra
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/{adresse}", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt", state="attached"); pg.wait_for_timeout(1200)
    return br, pg, pf

with sync_playwright() as p:
    # HOFERTIME am 30.12.: Dezember als Monat
    br, pg, pf = start(p, "hofertime/index.html", "2026-12-30T10:00:00+01:00")
    pg.evaluate("location.hash='#/zeit'"); pg.wait_for_selector("#ze-knopf")
    pg.click("#ze-monat"); pg.wait_for_timeout(800)
    for t in ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]:
        z = pg.locator("[data-ze-tag='%s']" % t)
        txt = z.inner_text() if z.count() else ""
        pruefe("Kompensieren" in txt and "8:30" in txt, t + " Kompensieren mit Soll 8:30: " + txt.replace("\n", " ")[:80])
    z = pg.locator("[data-ze-tag='2026-12-28']")
    txt = z.inner_text() if z.count() else ""
    pruefe("Kompensieren" not in txt and "8:30" not in txt, "28.12. ohne Eintrag frei: " + txt.replace("\n", " ")[:80])
    pruefe(not pf, "keine Seitenfehler: " + str(pf[:2]))
    br.close()

    # Planwand: nichts am 4. Januar
    br, pg, pf = start(p, "index.html#planwand", "2026-12-14T10:00:00+01:00")
    pg.wait_for_selector(".pw-tafel"); pg.wait_for_timeout(1500)
    vons = pg.evaluate("[...document.querySelectorAll('[data-ferien]')].map(e => e.dataset.ferien + '|' + (e.dataset.von || ''))")
    pruefe(not any(v.startswith("v1|") for v in vons), "Planwand zeigt den Eintrag nicht im Januar: " + str(vons[:4]))
    da = pg.evaluate("[...document.querySelectorAll('[data-zelle]')].some(z => z.dataset.zelle.endsWith('|2027-01-04'))")
    pruefe(da, "4. Januar ist auf der Tafel")
    pruefe(not pf, "keine Seitenfehler: " + str(pf[:2]))
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
