# PP QS im Pad (1.1025.0, Wunsch Patrick 2. Dezember 2026): Auftrag auf
# Rüsten zeigt statt Art. Info die Kachel PP QS mit der Abhakliste der
# Prüfmasse (ohne Masse nach der Produktion); Abweichung mit Wert, Visum
# mit Kürzel; die QS sieht den Stand beim Erstteil. Geht der Auftrag
# danach auf „läuft“, kommt einmal „Freigabe erhalten“ und die Kachel ist
# wieder Art. Info.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []

def seite(br, b, h, mobil=False):
    ctx = br.new_context(viewport={"width": b, "height": h}, has_touch=mobil, is_mobile=mobil)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**",
              "**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return pg

def zumPad(pg):
    pg.evaluate("location.hash='#dashboard'"); pg.wait_for_timeout(700)
    pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_selector("#pad [data-padwo='parks']")
    pg.click("#pad [data-padwo='parks']"); pg.wait_for_selector("#pad [data-park]")
    pg.locator("#pad [data-park]").first.click(); pg.wait_for_timeout(800)
    if pg.locator("#pad [data-padtyp]").count(): pg.locator("#pad [data-padtyp]").first.click(); pg.wait_for_timeout(800)
    pg.locator("#pad .pad-kachel--maschine").filter(has_not_text="kein Auftrag").first.click()
    pg.wait_for_selector("#pad .pad-stk-zahl"); pg.wait_for_timeout(1200)
    return pg.inner_text("#pad .pad-wert--gross")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = seite(br, 1180, 820, True)
    nr = zumPad(pg)
    st = pg.evaluate("(nr) => TEST.daten.jobs.find(x => x.job_number === nr && !x.ended_at).plan_status", nr)
    if st != "ruesten" and pg.locator("#pad [data-padfeld='ppqs']").count(): fehler.append("PP QS bei laufendem Auftrag")
    pg.click("#pad [data-padzu]"); pg.wait_for_timeout(500)
    # Auftrag auf Rüsten, Prüfmasse mit einem Abschnitt nach der Produktion
    jid = pg.evaluate("""(nr) => {
        const j = TEST.daten.jobs.find(x => x.job_number === nr && !x.ended_at);
        TEST.daten.jobs.filter(x => x.machine_id === j.machine_id && x !== j && x.plan_status === 'laeuft').forEach(x => x.plan_status = 'geplant');
        j.plan_status = 'ruesten';
        TEST.daten.pruef_stamm = [{ hoco_nr: nr, arten: ['erstteil'], kopf: {}, zeilen: [
          { abschnitt: 'Drehen' },
          { id: 'n1', nr: '1', soll: 'Ø 5 ±0.05', pm: 'Mikrometer' },
          { id: 'n2', nr: '2', soll: '12.4 ±0.1', pm: 'Messschieber' },
          { id: 'n3', nr: '3', soll: 'M4', pm: 'Gewindelehrring M4' },
          { abschnitt: 'Masse nach dem Härten', nach: true },
          { id: 'n4', nr: '4', soll: 'HRC 58 - 62' } ] }];
        return j.id; }""", nr)
    zumPad(pg)
    k = pg.locator("#pad [data-padfeld='ppqs']")
    if not k.count(): fehler.append("Keine Kachel PP QS auf Rüsten")
    if pg.locator("#pad [data-padfeld='stueckzeit']").count(): fehler.append("Art. Info trotz Rüsten")
    k.click(); pg.wait_for_selector("#ppqs-liste [data-ppqszeile]")
    # Prüfmasse ohne Visum (seit 1.1030.0): gleich beim Öffnen bitten, die Masse zu prüfen
    try:
        pg.wait_for_selector(".dialog-huelle h2:has-text('Prüfmasse noch nicht bestätigt')", timeout=4000)
        pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    except Exception: fehler.append("Kein Hinweis Prüfmasse ohne Visum beim Öffnen")
    if pg.locator("[data-ppqszeile]").count() != 3: fehler.append("Masse: %d statt 3" % pg.locator("[data-ppqszeile]").count())
    if "Härten" in pg.inner_text("#ppqs-fenster"): fehler.append("Abschnitt nach Produktion sichtbar")
    if not pg.locator("#ppqs-fertig[disabled]").count(): fehler.append("Fertig ohne alles abgehakt")
    # Leer drucken (seit 1.1037.0): Protokoll für ein Teil mit Notizfeld, ohne Toleranz
    pg.evaluate("""() => { window.__pdfHtml = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes)
      if (n.querySelector && n.querySelector('.pbp')) window.__pdfHtml.push(n.innerHTML); }).observe(document.body, {childList: true}); }""")
    if not pg.locator("#ppqs-drucken").count(): fehler.append("Kein Knopf Leer drucken")
    else:
        pg.click("#ppqs-drucken"); pg.wait_for_timeout(2500)
        dh = pg.evaluate("() => (window.__pdfHtml || []).join('')")
        if ">Ist</th>" not in dh or "Teil 1" in dh: fehler.append("Leer drucken: nicht eine Spalte Ist")
        if "Toleranz</th>" in dh: fehler.append("Leer drucken: Spalte Toleranz")
        if "pbp-notiz" not in dh: fehler.append("Leer drucken: kein Notizfeld")
        if "Härten" in dh: fehler.append("Leer drucken: Abschnitt nach Produktion")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        if not pg.locator("#ppqs-fenster").count(): fehler.append("Escape schloss PP QS statt nur das PDF")
    pg.click("[data-ppqsok='n1']"); pg.click("[data-ppqsok='n3']")
    pg.click("[data-ppqsabw='n2']"); pg.fill("[data-ppqsist='n2']", "12.6"); pg.wait_for_timeout(300)
    if not pg.locator("[data-ppqsist='n2'].ppqs__ist--schlecht").count(): fehler.append("Abweichung nicht rot")
    pg.screenshot(path=os.environ.get("BILD", "/tmp/ppqs-liste.png"))
    pg.click("#ppqs-fertig"); pg.wait_for_timeout(400)
    # Beim Abschliessen nochmals: „Nein“ lässt PP QS offen, „Ja“ geht weiter
    if not pg.locator(".dialog-huelle h2:has-text('Stimmen alle Masse?')").count(): fehler.append("Keine Frage Stimmen alle Masse")
    else:
        pg.locator(".dialog-huelle button:has-text('Nein, noch nicht')").click(); pg.wait_for_timeout(400)
        if pg.locator(".dialog-huelle h2:has-text('PP QS abschliessen')").count(): fehler.append("Nein fragt trotzdem das Kürzel")
        pg.click("#ppqs-fertig"); pg.wait_for_timeout(400)
        pg.locator(".dialog-huelle button:has-text('Ja, alle Masse stimmen')").click(); pg.wait_for_timeout(400)
    d = pg.locator(".dialog-huelle").last
    d.locator("input").first.fill("jpf")
    d.locator("button:has-text('Visieren')").click(); pg.wait_for_timeout(1200)
    z = pg.evaluate("(jid) => (TEST.daten.prod_selbstpruefung || []).find(x => x.job_id === jid)", jid)
    if not z: fehler.append("Nicht gespeichert")
    else:
        if z.get("visum") != "JPF" or not z.get("erledigt_am"): fehler.append("Visum fehlt: %s" % z)
        if (z.get("werte") or {}).get("n2", {}).get("ist") != "12.6": fehler.append("Wert fehlt: %s" % z.get("werte"))
    pg.wait_for_timeout(500)
    if "erledigt" not in pg.inner_text("#pad [data-padfeld='ppqs']"): fehler.append("Kachel nicht erledigt")
    # QS: Hinweis beim Erstteil
    pg.click("#pad [data-padzu]"); pg.wait_for_timeout(400)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(1500)
    if pg.locator("[data-pbtodo='erstteil']").count():
        t = pg.inner_text("[data-pbtodo='erstteil']")
        if "PP QS ✓ JPF" not in t: fehler.append("Vermerk in anstehend fehlt: " + t[:200])
        pg.locator("[data-pbtodo='erstteil'] [data-pbtodoauftrag='%s']" % jid).click(); pg.wait_for_timeout(1500)
        if not pg.locator("#pb-prod[data-pbprod='erledigt']").count(): fehler.append("Hinweis in Checkliste fehlt")
        elif "12.6" not in pg.inner_text("#pb-prod"): fehler.append("Abweichung fehlt im Hinweis")
        pg.screenshot(path="/tmp/ppqs-qs.png")
    else: fehler.append("QS-Seite ohne Spalte Erstteil")
    # QS stellt auf läuft: Meldung im Pad, Kachel wieder Art. Info
    pg.evaluate("(jid) => { TEST.daten.jobs.find(x => x.id === jid).plan_status = 'laeuft'; }", jid)
    zumPad(pg)
    try:
        pg.wait_for_selector(".dialog-huelle h2:has-text('Freigabe erhalten')", timeout=5000)
        if "Stücklänge" not in pg.inner_text(".dialog-huelle"): fehler.append("Hinweis Stücklänge fehlt")
        pg.locator(".dialog-huelle button:has-text('Später')").click(); pg.wait_for_timeout(400)
    except Exception: fehler.append("Keine Meldung Freigabe erhalten")
    if pg.locator("#pad [data-padfeld='ppqs']").count(): fehler.append("PP QS nach läuft noch da")
    if not pg.locator("#pad .pad-karte2--zeit").count(): fehler.append("Art. Info nicht zurück")
    pg.click("#pad [data-padzu]"); pg.wait_for_timeout(400)
    zumPad(pg)
    if pg.locator(".dialog-huelle h2:has-text('Freigabe erhalten')").count(): fehler.append("Meldung kam zweimal")
    br.close()
print("Pad PP QS | Fehler:", "; ".join(fehler) if fehler else "keine")
