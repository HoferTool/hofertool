# QS Check im Pad Mode (1.16.0, Wunsch Patrick 10. Oktober 2026):
# Knopf unter „Maschinen“, Liste aller Maschinen mit dem Auftrag, der
# dran ist, Zustand am Ende der Zeile direkt wechseln. Dazu Bilder am
# Computer, auf dem iPad und am Handy.
import time, os
from pruefstand import art_info, kein_rest, server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
BILDER = os.environ.get("QS_BILDER", "")

def seite(br, b, h, mobil=False):
    ctx = br.new_context(viewport={"width": b, "height": h}, timezone_id="Europe/Zurich",
                         has_touch=mobil, is_mobile=mobil)
    pg = ctx.new_page()
    pg.clock.set_fixed_time("2026-10-13T14:00:00+02:00")
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**",
              "**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    pg.evaluate("""() => {
      const D = TEST.daten;
      const m = D.machines.find(x => x.id === 'm-k1');
      if (!m.type_id) m.type_id = 't1';
      D.jobs = D.jobs.filter(j => j.machine_id !== 'm-k1');
      const basis = { machine_id: 'm-k1', ended_at: null, planned_days: 3, target_quantity: 1000 };
      D.jobs.push({ ...basis, id: 'qA', job_number: '10444-0001', plan_status: 'ruesten',
        started_at: '2026-10-01T04:00:00Z', planned_from: '2026-10-01' });
      // So viele Maschinen wie im Betrieb (28): Kurz 6, Lang 20, Extern 2
      if (!D.machine_parks.find(x => x.id === 'p-ext'))
        D.machine_parks.push({ id: 'p-ext', name: 'Extern', is_active: true });
      const zahl = (pk) => D.machines.filter(x => x.park_id === pk && x.is_active !== false).length;
      for (const [pk, soll, vor] of [['p-lang', 20, 'L'], ['p-kurz', 6, 'K'], ['p-ext', 2, 'E']]) {
        for (let i = zahl(pk); i < soll; i++) {
          const id = 'mx-' + pk + i;
          D.machines.push({ id, park_id: pk, name: 'Citizen L20-' + i, machine_number: vor + '-' + (3000 + i),
            is_active: true, sort_order: 100 + i, type_id: null });
          D.jobs.push({ id: 'jx' + id, machine_id: id, job_number: '10' + (500 + i) + '-0' + (100 + i),
            plan_status: ['laeuft', 'ruesten', 'laeuft', 'geplant'][i % 4], ended_at: null,
            planned_from: '2026-10-0' + (1 + i % 9), started_at: '2026-10-01T04:00:00Z', target_quantity: 1200 });
        }
      }
      // Nummern wie im Betrieb: dreistellig
      D.machines.forEach((x, i) => { x.machine_number = String(101 + i); });
      D.jobs.push({ ...basis, id: 'qB', job_number: '10444-0002', plan_status: 'geplant',
        started_at: '2026-09-01T04:00:00Z', planned_from: '2026-10-20' });
    }""")
    # Uhr eine Minute weiter: die App merkt sich Maschinen 30 s (stammGemerkt);
    # lud sie sie vor den Daten oben, blieb bei stehender Uhr die alte Liste
    pg.clock.set_fixed_time("2026-10-13T14:01:00+02:00")
    pg.evaluate("location.hash='#dashboard'"); pg.wait_for_timeout(800)
    pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_selector("#pad [data-padwo='qs']")
    return pg

def zustand(pg, i):
    return pg.evaluate(f"TEST.daten.jobs.find(j => j.id === '{i}').plan_status")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = seite(br, 1500, 950)
    if BILDER: pg.screenshot(path=BILDER + "/qs-start.png")
    # Bei „Maschinen“ steht auf jeder Park-Kachel die Zahl der Maschinen
    pg.click("#pad [data-padwo='parks']"); pg.wait_for_selector("#pad [data-park='p-lang']"); pg.wait_for_timeout(700)
    t = pg.inner_text("#pad [data-park='p-lang']")
    if "20 Maschinen" not in t: fehler.append("Maschinen-Parks ohne Anzahl: " + t)
    if BILDER: pg.screenshot(path=BILDER + "/maschinen-parks.png")
    pg.click("#pad [data-padzurueck]"); pg.wait_for_selector("#pad [data-padwo='qs']")
    # Seit 1.62.0 ohne Parkwahl: alle Maschinen zusammen
    pg.click("#pad [data-padwo='qs']"); pg.wait_for_selector("#pad .pad-ak__karte")
    pg.wait_for_timeout(600)
    if pg.locator("#pad [data-qspark]").count(): fehler.append("Parkwahl noch da")
    n = pg.locator("#pad .pad-ak__karte").count()
    # Seit 1.757.0 zeigt das Pad den Park Extern nur noch Externen, auch Admins nicht
    nm = pg.evaluate("(() => { const ext = new Set(TEST.daten.machine_parks.filter(p => /extern|lohn|fremd/i.test(p.name || '')).map(p => p.id)); return TEST.daten.machines.filter(m => m.is_active !== false && !ext.has(m.park_id)).length; })()")
    if n != nm: fehler.append(f"Alle {nm} Maschinen erwartet: {n}")
    # Zeichnung und WBG öffnen den Betrachter
    pg.locator("#pad [data-qsmaschine='m-k1'] [data-qsdok='zeichnung']").click()
    pg.wait_for_selector(".betrachter"); t = pg.inner_text(".betrachter__titel")
    if "10444-0001" not in t: fehler.append("Zeichnung: falscher Titel " + t)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pg.locator("#pad [data-qsmaschine='m-k1'] [data-qsdok='wbg']").click()
    pg.wait_for_selector(".betrachter"); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    z = pg.locator("#pad [data-qsmaschine='m-k1']")
    if "10444-0001" not in z.inner_text(): fehler.append("Auftrag fehlt in der Zeile: " + z.inner_text())
    if "pad-zustand--ruesten" not in (z.locator("[data-qszustand='ruesten']").get_attribute("class") or ""):
        fehler.append("Rüsten nicht hervorgehoben")
    if BILDER: pg.screenshot(path=BILDER + "/qs-liste.png")

    # „QS Check“ als Zustand ist seit 1.77.0 weg
    if z.locator("[data-qszustand='qs']").count(): fehler.append("Zustand QS Check noch da")
    z.locator("[data-qszustand='geplant']").click(); pg.wait_for_timeout(1200)
    if zustand(pg, "qA") != "geplant": fehler.append("Geplant nicht gesetzt: " + zustand(pg, "qA"))
    # Geplant heisst seit 1.1074.0: Maschine frei, Knopf „Nächster Auftrag richten“
    z = pg.locator("#pad [data-qsmaschine='m-k1']")
    if not z.locator("[data-qsrichten]").count(): fehler.append("Liste nach Wechsel nicht neu (kein Richten-Knopf)")
    z.locator("[data-qsrichten]").click()
    pg.wait_for_selector(".dialog-huelle [data-ja]"); pg.click(".dialog-huelle [data-ja]"); pg.wait_for_timeout(1500)
    if pg.locator(".dialog-huelle [data-nein]").count(): pg.click(".dialog-huelle [data-nein]"); pg.wait_for_timeout(500)
    if zustand(pg, "qA") != "ruesten": fehler.append("Richten: nicht auf Rüsten " + zustand(pg, "qA"))
    z.locator("[data-qszustand='laeuft']").click(); pg.wait_for_timeout(1200)
    if zustand(pg, "qA") != "laeuft": fehler.append("Läuft nicht gesetzt")

    # Beenden: Rückfrage, Stückzeit, nächster auf Rüsten und in der Zeile
    pg.locator("#pad [data-qsmaschine='m-k1'] [data-qszustand='fertig']").click()
    pg.wait_for_selector(".dialog-huelle [data-ja]"); pg.click(".dialog-huelle [data-ja]")
    pg.wait_for_timeout(700)
    # Letzte Stückzahl (seit 1.25.0) überspringen, dann Art. Info
    if pg.locator(".zifferblock h2:has-text('Letzte Stückzahl')").count():
        pg.click(".zifferblock [data-zbnein]")
    art_info(pg, 3, 7); kein_rest(pg); pg.wait_for_timeout(1500)
    if zustand(pg, "qA") != "fertig": fehler.append("nicht beendet: " + zustand(pg, "qA"))
    # Seit 1.1074.0 bleibt der nächste geplant, die Maschine ist frei
    if zustand(pg, "qB") != "geplant": fehler.append("Nächster nicht mehr geplant: " + zustand(pg, "qB"))
    z = pg.locator("#pad [data-qsmaschine='m-k1']")
    if z.locator("[data-qszustand]").count(): fehler.append("Freie Maschine zeigt noch Zustände")
    if "frei" not in z.inner_text() or "10444-0002" not in z.inner_text():
        fehler.append("Frei / als Nächstes fehlt: " + z.inner_text())
    if BILDER: pg.screenshot(path=BILDER + "/qs-frei.png")
    z.locator("[data-qsrichten]").click()
    pg.wait_for_selector(".dialog-huelle [data-ja]"); pg.click(".dialog-huelle [data-ja]")
    pg.wait_for_timeout(1500)
    if pg.locator(".dialog-huelle [data-nein]").count(): pg.click(".dialog-huelle [data-nein]"); pg.wait_for_timeout(500)
    if zustand(pg, "qB") != "ruesten": fehler.append("Richten setzt nicht auf Rüsten: " + zustand(pg, "qB"))
    if "10444-0002" not in pg.locator("#pad [data-qsmaschine='m-k1']").inner_text():
        fehler.append("Nächster steht nach Richten nicht in der Zeile")

    # Neu laden oben: danach wieder dieselbe Liste
    with pg.expect_navigation():
        pg.click("#pad [data-padneu]")
    pg.wait_for_selector("#pad [data-qsmaschine='m-k1']", timeout=15000)
    pg.click("#pad [data-padzurueck]"); pg.wait_for_selector("#pad [data-padwo='qs']")

    for name, b, h, mob in [("ipad", 1180, 820, True), ("ipad10", 1080, 810, True), ("ipad13", 1366, 1024, True), ("ipad-hoch", 820, 1180, True), ("handy", 390, 844, True)]:
        q = seite(br, b, h, mob)
        q.click("#pad [data-padwo='qs']"); q.wait_for_selector("#pad .pad-ak__karte"); q.wait_for_timeout(700)
        if q.locator("#pad .pad-ak__karte").count() != nm: fehler.append(name + ": nicht alle Maschinen")
        breit = q.evaluate("document.querySelector('#pad .pad-ak').scrollWidth - document.querySelector('#pad .pad-ak').clientWidth")
        if breit > 1: fehler.append(f"{name}: ragt seitlich {breit}px heraus")
        # Kein Text in den Tasten abgeschnitten
        ab = q.evaluate("[...document.querySelectorAll('#pad .pad-ak__knopf span:last-child, #pad .pad-ak__dok')].filter(e => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().width > e.closest('button').getBoundingClientRect().width + 1).length")
        if ab: fehler.append(f"{name}: {ab} Tasten mit abgeschnittenem Text")
        hb = q.evaluate("[...document.querySelectorAll('#pad .pad-ak__hoco, #pad .pad-ak__nr')].filter(e => e.scrollWidth > e.clientWidth + 1).length")
        if hb: fehler.append(f"{name}: {hb} HOCO- oder Maschinen-Nr. abgeschnitten")
        if name.startswith("ipad") and name != "ipad-hoch":
            hoch = q.evaluate("(() => { const e = document.querySelector('#pad .pad-ak'); return e.scrollHeight - e.clientHeight; })()")
            if hoch > 1: fehler.append(f"iPad quer: nicht alles auf einem Bildschirm, {hoch}px zu viel")
        if BILDER: q.screenshot(path=f"{BILDER}/qs-{name}.png")
        q.context.close()
    br.close()

print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
