# PP QS im Pad (1.1025.0, Wunsch Patrick 2. Dezember 2026): Auftrag auf
# Rüsten zeigt statt Art. Info die Kachel PP QS; seit 1.1039.0 zeigt ein
# Tipp gleich die Druckvorschau des leeren Protokolls (ohne Masse nach der
# Produktion). Geht der Auftrag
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
        // die Prüfmittel liest das Fenster einmal je Sitzung
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.daten.pruefmittel = [
          { id: 'pm1', nr: '4711', bezeichnung: 'Grenzlehrdorn', nennmass: '6 H7', art: 'lehrdorn', status: 'aktiv' },
          { id: 'pm2', nr: '4712', bezeichnung: 'Grenzlehrdorn', nennmass: '8 H7', art: 'lehrdorn', status: 'aktiv' },
          { id: 'pm3', nr: '900', bezeichnung: 'Messschieber', art: 'messschieber', status: 'aktiv' } ];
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
    # Seit 1.1039.0: Tipp auf PP QS zeigt gleich die Druckvorschau des leeren
    # Protokolls für ein Teil, keine Abhakliste mehr
    pg.evaluate("""() => { window.__pdfHtml = []; new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes)
      if (n.querySelector && n.querySelector('.pbp')) window.__pdfHtml.push(n.innerHTML); }).observe(document.body, {childList: true}); }""")
    pg.wait_for_timeout(500)
    if "3 Masse" not in k.inner_text(): fehler.append("Kachel zeigt Zahl Masse nicht: " + k.inner_text())
    # Seit 1.1104.0 kommt zuerst das Fenster Lehren mit der Vorgabe aus dem Bericht
    k.click(); pg.wait_for_selector("[data-pplehren]", timeout=5000)
    vg = pg.inner_text("[data-pplvorgabe]")
    if "Gewindelehrring M4" not in vg: fehler.append("Vorgabe fehlt: " + vg)
    if "Mikrometer" in vg.split("Weitere")[0]: fehler.append("Mikrometer als Lehre")
    if "Härten" in vg or "HRC" in vg: fehler.append("Vorgabe nach Produktion")
    pg.click("[data-ppldruck]"); pg.wait_for_timeout(3000)
    if pg.locator("#ppqs-fenster").count(): fehler.append("Abhakliste geht noch auf")
    dh = pg.evaluate("() => (window.__pdfHtml || []).join('')")
    if ">Ist</th>" not in dh or "Teil 1" in dh: fehler.append("Druck: nicht eine Spalte Ist")
    if "Toleranz</th>" in dh: fehler.append("Druck: Spalte Toleranz")
    if "pbp-notiz" not in dh: fehler.append("Druck: kein Notizfeld")
    if "Härten" in dh: fehler.append("Druck: Abschnitt nach Produktion")
    if not pg.locator("iframe, embed, object, .betrachter, [class*=betrachter]").count(): fehler.append("Keine Druckvorschau sichtbar")
    pg.screenshot(path=os.environ.get("BILD", "/tmp/ppqs-druck.png"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pg.click("#pad [data-padzu]"); pg.wait_for_timeout(400)
    # Ohne Prüfmasse, nur ein Hinweis im Bericht: GLD aus der Verwaltung und einen
    # freien Prüfstift angeben, gespeichert beim Auftrag (Patrick 7. Dezember 2026)
    pg.evaluate("""(nr) => {
        TEST.daten.pruef_stamm = [{ hoco_nr: nr, arten: ['erstteil'], kopf: {}, zeilen: [
          { id: 'h1', nr: '1', soll: '', pm: 'nur GLD 6 H7 Nr. 4711 verwenden!', pm_art: 'hinweis' } ] }];
        TEST.daten.prod_selbstpruefung = []; }""", nr)
    zumPad(pg)
    k = pg.locator("#pad [data-padfeld='ppqs']")
    if "keine Prüfmasse" not in k.inner_text(): fehler.append("Kachel ohne Masse: " + k.inner_text())
    k.click(); pg.wait_for_selector("[data-pplehren]", timeout=5000)
    if "4711" not in pg.inner_text("[data-pplvorgabe]"): fehler.append("Hinweis GLD nicht sichtbar")
    if pg.locator("[data-ppldruck]").count(): fehler.append("Protokoll-Knopf ohne Masse")
    # Seit 1.1171.0: je Vorgabe ein Feld mit Vorschlag, antippen klappt die Wahl auf
    # (gleiches Mass oder Nr. eingeben); weitere Prüfmittel über „+ Weiteres Prüfmittel“
    pg.click("[data-pplreihewahl='0']"); pg.wait_for_selector("[data-pplwahlfeld]")
    pg.fill("[data-pplwahlfeld]", "6 H7"); pg.wait_for_timeout(300)
    if "empfohlen" not in pg.inner_text("[data-pplwahl]"): fehler.append("4711 nicht als empfohlen markiert")
    pg.click("[data-pplwahlid='4711']"); pg.wait_for_timeout(200)
    if "4711" not in pg.inner_text("[data-pplreihewahl='0']"): fehler.append("Wahl 4711 nicht im Feld: " + pg.inner_text("[data-pplreihewahl='0']"))
    pg.click("[data-pplweiteres]"); pg.wait_for_selector("[data-pplwahlfeld]")
    pg.fill("[data-pplwahlfeld]", "Prüfstift 2.95"); pg.wait_for_timeout(200); pg.click("[data-pplwahlfrei]"); pg.wait_for_timeout(200)
    gw = pg.inner_text("[data-pplgewaehlt]")
    if "2.95" not in gw: fehler.append("Gewählt: " + gw)
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(300)
    pg.screenshot(path=os.environ.get("BILD2", "/tmp/ppqs-lehren-dunkel.png"))
    pg.evaluate("document.body.classList.remove('dunkel')")
    pg.screenshot(path=os.environ.get("BILD3", "/tmp/ppqs-lehren-hell.png"))
    pg.click("[data-pplok]"); pg.wait_for_timeout(1000)
    w = pg.evaluate("(jid) => { const r = (TEST.daten.prod_selbstpruefung || []).find(x => x.job_id === jid); return r && r.werte && r.werte._lehren; }", jid)
    if not w or len(w.get("liste", [])) != 2: fehler.append("Nicht gespeichert: " + str(w))
    elif w["liste"][0].get("pm_id") != "pm1" or w["liste"][1].get("pm_id"): fehler.append("Falsch gespeichert: " + str(w))
    if "2 Prüfmittel" not in k.inner_text(): fehler.append("Kachel zeigt Lehren nicht: " + k.inner_text())
    # Wieder öffnen: Auswahl ist noch da
    k.click(); pg.wait_for_selector("[data-pplehren]", timeout=5000)
    if "2.95" not in pg.inner_text("[data-pplgewaehlt]") or "4711" not in pg.inner_text("[data-pplreihewahl='0']"): fehler.append("Auswahl beim Wiederöffnen weg")
    # Seit 1.1172.0: „✓ Ausgefüllt“ bestätigt das Blatt von Hand mit Visum
    pg.click("[data-pplfertig]"); pg.wait_for_selector(".dialog-huelle select", timeout=5000)
    sel = pg.locator(".dialog-huelle select").last
    opts = [o for o in sel.locator("option").evaluate_all("os => os.map(o => o.value)") if o]
    if opts: sel.select_option(opts[0])
    pg.locator(".dialog-huelle button", has_text="Bestätigen").last.click(); pg.wait_for_timeout(1000)
    r = pg.evaluate("(jid) => (TEST.daten.prod_selbstpruefung || []).find(x => x.job_id === jid)", jid)
    if not opts: fehler.append("Keine Visa zur Wahl")
    elif not r or not r.get("erledigt_am") or r.get("visum") != opts[0]: fehler.append("Ausgefüllt nicht gespeichert: " + str(r and {k: r.get(k) for k in ("visum", "erledigt_am")}))
    if "Ausgefüllt" not in k.inner_text(): fehler.append("Kachel zeigt Ausgefüllt nicht: " + k.inner_text())
    # Seit 1.1237.0: „✓ QS geprüft“, die QS bestätigt mit ihrem Kürzel
    k.click(); pg.wait_for_selector("[data-pplehren]", timeout=5000)
    if "Ausgefüllt" not in pg.inner_text("[data-pplstand]"): fehler.append("Stand Ausgefüllt fehlt im Fenster")
    pg.click("[data-pplqs]"); pg.wait_for_selector(".dialog-huelle select", timeout=5000)
    sel = pg.locator(".dialog-huelle select").last
    qopts = [o for o in sel.locator("option").evaluate_all("os => os.map(o => o.value)") if o]
    if qopts: sel.select_option(qopts[0])
    pg.locator(".dialog-huelle button", has_text="Bestätigen").last.click(); pg.wait_for_timeout(1000)
    r = pg.evaluate("(jid) => (TEST.daten.prod_selbstpruefung || []).find(x => x.job_id === jid)", jid)
    q = r and (r.get("werte") or {}).get("_qs")
    if not qopts: fehler.append("Keine QS-Visa zur Wahl")
    elif not q or q.get("visum") != qopts[0] or not q.get("am"): fehler.append("QS nicht gespeichert: " + str(q))
    if r and len(((r.get("werte") or {}).get("_lehren") or {}).get("liste", [])) != 2: fehler.append("Lehren durch QS-Bestätigung verloren")
    if r and r.get("visum") != opts[0]: fehler.append("Visum Produktion durch QS-Bestätigung verloren")
    if "QS" not in k.inner_text(): fehler.append("Kachel zeigt QS nicht: " + k.inner_text())
    k.click(); pg.wait_for_selector("[data-pplehren]", timeout=5000)
    if "QS geprüft" not in pg.inner_text("[data-pplstand]"): fehler.append("Stand QS fehlt im Fenster")
    pg.screenshot(path=os.environ.get("BILD4", "/tmp/ppqs-qs.png"))
    pg.click("[data-pplehren] [data-nein]"); pg.wait_for_timeout(300)
    pg.click("#pad [data-padzu]"); pg.wait_for_timeout(400)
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
