# Einrichtblatt: Werkzeuge von einem anderen Typ übernehmen mit Liste und
# Häkchen (1.1121.0, Wunsch Patrick 7. Dezember 2026: „Wz blatt von sb auf
# sw übernehmen mit liste und kreuzen“). Gleiche HOCO Nr. von SB-20 auf
# SW-20, Plätze nach Art vorgeschlagen, abgewählte kommen nicht mit.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(was, ok):
    print(("ok   " if ok else "FEHLER ") + was)
    if not ok: fehler.append(was)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 900}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script("""(() => { const iv = setInterval(() => { if (window.TEST && TEST.daten && TEST.daten.machine_types) {
      TEST.daten.machine_types[0].name = 'Star SW-20'; TEST.daten.machine_types[1].name = 'Star SB-20'; clearInterval(iv); } }, 1); })()""")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
    pg.wait_for_selector(".pw-tafel"); pg.wait_for_timeout(1200)
    pg.evaluate("""() => {
      const D = TEST.daten;
      D.machine_types[0].name = 'Star SW-20'; D.machine_types[1].name = 'Star SB-20';
      D.einrichtblatt_app = [{ hoco_nr: '10000-0301', type_id: 't2', programme: { nr: 'O1234' }, kopf: {}, seiten: [],
        plaetze: { T100: { taetigkeit: 'Abstechen' }, T3100: { taetigkeit: 'Querbohren' }, T1100: { taetigkeit: 'Zentrieren' },
          T2100: { taetigkeit: 'Rueckbohren' }, T3421: { taetigkeit: 'Frontfraesen' }, T200: {} } }];
      D.artikel_bild = []; D.eb_bilder = [];
    }""")
    pg.locator("#pw-hoco").click(); pg.wait_for_timeout(1000)
    pg.locator("[data-bereich='10000']").click(); pg.wait_for_timeout(600)
    pg.locator("[data-kunde='10000']").click(); pg.wait_for_timeout(600)
    pg.locator("[data-hoco-auf='10000-0301']").click(); pg.wait_for_timeout(1200)
    pg.locator("[data-blatt-neu='t1']").click(); pg.wait_for_selector("[data-eba-seite]"); pg.wait_for_timeout(500)
    pruefe("Blatt der SW-20 offen", "SW20" in pg.inner_text("[data-eba-seite]"))
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pruefe("Eigene HOCO Nr. vorgegeben", pg.locator(".dialog:has-text('Von anderem Blatt') input").input_value() == "10000-0301")
    pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click()
    pg.wait_for_selector("[data-eb-platzwahl]", timeout=5000)
    d = pg.locator("[data-eb-platzwahl]")
    pruefe("Liste mit 5 Werkzeugen (leere nicht)", d.locator("[data-eb-pw]").count() == 5)
    ziel = lambda k: d.locator(f"[data-eb-pw-ziel='{k}']").input_value()
    vors = {k: ziel(k) for k in ["T100", "T3100", "T1100", "T2100", "T3421"]}
    print(vors)
    pruefe("Vorschlag nach Art", vors == {"T100": "T100", "T3100": "T500", "T1100": "T1600", "T2100": "T2100", "T3421": "T600"})
    pruefe("Alle angekreuzt", d.locator("[data-eb-pw-haken]:checked").count() == 5)
    pruefe("Fenster nicht breiter als Bildschirm", pg.evaluate("document.querySelector('[data-eb-platzwahl]').getBoundingClientRect().right <= innerWidth"))
    d.locator("[data-eb-pw-haken='T2100']").uncheck()
    # Doppelt auf denselben Platz geht nicht
    d.locator("[data-eb-pw-ziel='T3421']").select_option("T500")
    pruefe("Doppelt: Übernehmen aus", d.locator("[data-eb-pw-ok]").is_disabled() and d.locator(".eb-pw-zeile--doppelt").count() == 2)
    d.locator("[data-eb-pw-ziel='T3421']").select_option("T1300")
    pruefe("Wieder frei", d.locator("[data-eb-pw-ok]").is_enabled())
    pg.screenshot(path="/tmp/eb_sb_auf_sw.png")
    d.locator("[data-eb-pw-ok]").click(); pg.wait_for_timeout(800)
    t = pg.inner_text("[data-eba-seite]")
    pruefe("Werkzeuge im Blatt", all(x in t for x in ["Abstechen", "Querbohren", "Zentrieren", "Frontfraesen"]) and "Rueckbohren" not in t)
    pg.locator("[data-eba-prg-rot] [data-rich], [data-eba-prg-rot] input").first.fill("1300"); pg.wait_for_timeout(300)
    pg.click("[data-eba-speichern]"); pg.wait_for_timeout(1000)
    neu = pg.evaluate("TEST.daten.einrichtblatt_app.find(b => b.hoco_nr === '10000-0301' && b.type_id === 't1')")
    pl = (neu or {}).get("plaetze", {})
    print(json.dumps(pl, ensure_ascii=False)[:300])
    pruefe("Gespeichert auf den Zielplätzen", pl.get("T500", {}).get("taetigkeit") == "Querbohren" and pl.get("T1600", {}).get("taetigkeit") == "Zentrieren"
        and pl.get("T1300", {}).get("taetigkeit") == "Frontfraesen" and pl.get("T100", {}).get("taetigkeit") == "Abstechen"
        and "T3100" not in pl and "T2100" not in pl)
    alt = pg.evaluate("TEST.daten.einrichtblatt_app.find(b => b.type_id === 't2')")
    pruefe("SB-Blatt unverändert", alt["plaetze"]["T3100"]["taetigkeit"] == "Querbohren")
    # Schmaler Bildschirm (Handy): Liste ohne seitliches Rollen
    pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(300)
    pg.click("[data-eba-bearbeiten]"); pg.wait_for_timeout(500)
    pg.click("[data-eba-von-anderem]"); pg.wait_for_selector(".dialog:has-text('Von anderem Blatt')")
    pg.locator(".dialog:has-text('Von anderem Blatt') [data-ja]").click()
    pg.wait_for_selector("[data-eb-platzwahl]", timeout=5000)
    pruefe("Häkchen Bisherige entfernen da", pg.locator("[data-eb-pw-ersetzen]:checked").count() == 1)
    pruefe("Handy: nicht breiter", pg.evaluate("(() => { const e = document.querySelector('[data-eb-platzwahl]'); return e.getBoundingClientRect().right <= innerWidth + 1 && e.scrollWidth <= e.clientWidth + 1; })()"))
    pg.wait_for_timeout(800); pg.screenshot(path="/tmp/eb_sb_auf_sw_handy.png")
    br.close()
print("Fehler:", fehler or "keine")
