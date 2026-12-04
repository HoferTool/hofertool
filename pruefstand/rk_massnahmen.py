# Massnahmen aus Reklamationen in der Produktion (1.1045.0, Patrick 3. Dezember 2026):
# D5-Punkte im Artikel erscheinen je Arbeitsgang; im Pad blinkt beim Einrichten ein
# Kasten bis „Zur Kenntnis genommen“; Endkontrolle fragt „über die gesamte Menge
# wirksam?“; QMS zeigt alle Massnahmen (KVP).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, qmSehen: true };
const ag = (pos, bez) => ({ pos, bez });
const vs = { fertigung: 'Grat entfernen', pruef: 'AQL 1.0\\nØ 5 zu 100% messen',
  punkte: { fertigung: [{ text: 'Grat entfernen', rk_id: 'rk1', rk_nr: 'RK26-001' }],
            pruef: [{ text: 'AQL 1.0' }, { text: 'Ø 5 zu 100% messen', rk_id: 'rk1', rk_nr: 'RK26-001' }] } };
// Alle offenen Aufträge bekommen den Artikel (für den Pad-Teil)
TEST.daten.erp_artikel = [...new Set(TEST.daten.jobs.map(j => j.job_number))].map((nr, i) =>
  ({ id: 'a' + i, art: 'hofer', nr, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { vorschriften: vs } }));
const j = TEST.daten.jobs[0]; j.fa_nr = '2026008700'; j.plan_status = 'fertig';
const a = TEST.daten.erp_artikel.find(x => x.nr === j.job_number);
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008700', status: 'offen', datum: '2026-12-01', daten: { aus_knopf: true,
  planwand: { job_id: j.id, stand: 'fertig' },
  ap: [ag(10, 'Material bereitstellen'), ag(20, 'Maschine einrichten'), ag(30, 'Erstteilprüfung'), ag(40, 'Drehen komplett'),
       ag(50, 'Waschen fettfrei'), ag(60, 'Endkontrolle'), ag(70, 'Versand/Einlagern')] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: a.id, menge: 100, einheit: 'Stk', daten: {} }];
TEST.daten.erp_bewegungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bedingungen = []; TEST.daten.erp_partner = [];
TEST.daten.rk_massnahmen = [
  { id: 'm1', hoco_nr: j.job_number, rk_id: 'rk1', rk_nr: 'RK26-001', bereich: 'fertigung', text: 'Grat entfernen', status: 'behoben', verlauf: [], erstellt_am: '2026-12-01T08:00:00Z' },
  { id: 'm2', hoco_nr: j.job_number, rk_id: 'rk1', rk_nr: 'RK26-001', bereich: 'pruef', text: 'Ø 5 zu 100% messen', status: 'behoben', verlauf: [], erstellt_am: '2026-12-01T08:00:00Z' }];
TEST.daten.reklamationen = (TEST.daten.reklamationen || []).filter(x => x.id !== 'rk1' && x.id !== 'rk2').concat([
  { id: 'rk1', nr: 'RK26-001', art: 'kunde', status: 'offen', hoco_nr: j.job_number, achtd: {}, kopf: {}, dateien: [], erstellt_am: '2026-12-01T08:00:00Z' },
  { id: 'rk2', nr: 'RK26-002', art: 'kunde', status: 'offen', hoco_nr: 'RKTEST', achtd: {}, kopf: {}, dateien: [], erstellt_am: '2026-12-02T08:00:00Z' }]);
// Massnahme einer gelöschten Reklamation (rk9) und eine der Reklamation rk2, die im Test gelöscht wird
TEST.daten.rk_massnahmen.push(
  { id: 'm9', hoco_nr: 'RKTEST', rk_id: 'rk9', rk_nr: 'RK26-009', bereich: 'fertigung', text: 'Test weg', status: 'offen', verlauf: [], erstellt_am: '2026-12-02T08:00:00Z' },
  { id: 'm8', hoco_nr: 'RKTEST', rk_id: 'rk2', rk_nr: 'RK26-002', bereich: 'liefer', text: 'Test zwei', status: 'behoben', verlauf: [], erstellt_am: '2026-12-02T08:00:00Z' });
TEST.daten.erp_artikel.push({ id: 'aRK', art: 'hofer', nr: 'RKTEST', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { vorschriften: {
  fertigung: 'Bleibt\\nTest weg', liefer: 'Test zwei', punkte: { fertigung: [{ text: 'Bleibt' }, { text: 'Test weg', rk_id: 'rk9', rk_nr: 'RK26-009' }],
  liefer: [{ text: 'Test zwei', rk_id: 'rk2', rk_nr: 'RK26-002' }] } } } });
})();
TEST.erpImTool = true;
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def qs(pg):
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(300); pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(1200)
def seite(br, b, h, mobil=False):
    pg = br.new_context(viewport={"width": b, "height": h}, has_touch=mobil, is_mobile=mobil).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    return pg
def zumPad(pg):
    pg.evaluate("location.hash='#dashboard'"); pg.wait_for_timeout(700)
    pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_selector("#pad [data-padwo='parks']")
    pg.click("#pad [data-padwo='parks']"); pg.wait_for_selector("#pad [data-park]")
    pg.locator("#pad [data-park]").first.click(); pg.wait_for_timeout(800)
    if pg.locator("#pad [data-padtyp]").count(): pg.locator("#pad [data-padtyp]").first.click(); pg.wait_for_timeout(800)
    pg.locator("#pad .pad-kachel--maschine").filter(has_not_text="kein Auftrag").first.click()
    pg.wait_for_selector("#pad .pad-stk-zahl"); pg.wait_for_timeout(1500)
    return pg.inner_text("#pad .pad-wert--gross")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    # ---------- Endkontrolle in der QS ----------
    pg = seite(br, 1400, 950)
    qs(pg)
    pruefe("Endkontrolle steht an", pg.locator("[data-pbfa='2026008700'][data-pbfa-art='end']").count() == 1)
    pg.click("[data-pbfa-starten='2026008700']"); pg.wait_for_timeout(1000)
    pg.click("[data-pbfa-quittieren='2026008700']"); pg.wait_for_selector(".dialog-huelle select")
    pg.locator(".dialog-huelle select").last.select_option("T.E"); pg.click(".dialog-huelle [data-ja]")
    pg.wait_for_selector("[data-rkm-frage]", timeout=8000)
    pruefe("Frage zeigt beide Massnahmen", pg.locator("[data-rkm-fragepunkt]").count() == 2)
    pruefe("Frage wirksam", "gesamte Menge wirksam" in pg.inner_text("[data-rkm-frage]"))
    pruefe("Speichern erst nach allen Antworten", pg.locator("[data-rkm-speichern]").is_disabled())
    pg.click("[data-rkm-ja='0']"); pg.click("[data-rkm-nein='1']")
    pruefe("Frage braucht Person", pg.locator("[data-rkm-speichern]").is_disabled())
    pg.locator("[data-rkm-frage] select[data-rkm-person]").select_option(index=1)
    pg.click("[data-rkm-speichern]"); pg.wait_for_timeout(1000)
    m = pg.evaluate("Object.fromEntries(TEST.daten.rk_massnahmen.map(x => [x.id, x]))")
    pruefe("Ja: wirksam", m["m1"]["status"] == "wirksam" and m["m1"]["verlauf"][-1]["fa_nr"] == "2026008700")
    pruefe("Nein: wieder offen", m["m2"]["status"] == "offen" and m["m2"]["verlauf"][-1]["ja"] is False)
    # ---------- FA im ERP: Hinweise je Arbeitsgang ----------
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    pg.locator("tr:has-text('2026008700'), [data-erp-zeile]:has-text('2026008700')").first.click(); pg.wait_for_timeout(1500)
    h = pg.locator("[data-erp-ag-hinweise]")
    pruefe("FA: Hinweise bei Arbeitsgängen", h.count() >= 2)
    if h.count():
        t = pg.inner_text("[data-erp-ag-hinweise='1']") if pg.locator("[data-erp-ag-hinweise='1']").count() else ""
        pruefe("FA: Einrichten zeigt Fertigung", "Grat entfernen" in t)
        pruefe("FA: Endkontrolle zeigt Prüfung", "AQL 1.0" in pg.inner_text("[data-erp-ag-hinweise='5']"))
    pruefe("FA: kein seitliches Rollen", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    # ---------- QMS: Massnahmen (KVP) ----------
    pg.evaluate("location.hash='#/qmalt'"); pg.wait_for_timeout(1500)
    if pg.locator("[data-qmareiter='kvp']").count():
        pg.click("[data-qmareiter='kvp']"); pg.wait_for_selector("[data-qma-kvp]")
        pg.wait_for_timeout(800)
        pruefe("KVP: nicht abgeschlossene", pg.locator("[data-kvp-zeile]").count() == 2)
        pg.click("[data-kvp-filter='alle']"); pg.wait_for_timeout(200)
        pruefe("KVP: alle (ohne gelöschte Reklamation)", pg.locator("[data-kvp-zeile]").count() == 3)
        r = pg.evaluate("""() => { const a = TEST.daten.erp_artikel.find(x => x.daten.vorschriften.punkte.fertigung.length);
          return { m: TEST.daten.rk_massnahmen.some(x => x.rk_id === 'rk9'),
                   vs: TEST.daten.erp_artikel.some(x => JSON.stringify(x.daten.vorschriften).includes('Test weg')) }; }""")
        pruefe("KVP: Reste gelöschter Reklamation aufgeräumt", not r["m"] and not r["vs"])
        # Zeile öffnet die Reklamation
        pg.click("[data-kvp-zeile]:has-text('Test zwei') td:nth-child(4)"); pg.wait_for_timeout(1500)
        pruefe("KVP: Zeile öffnet Reklamation", pg.locator("#rk-loeschen").count() == 1)
        # Reklamation löschen nimmt Massnahme und Vorschriften-Punkt mit
        pg.click("#rk-loeschen"); pg.click(".dialog [data-ja]"); pg.wait_for_timeout(1500)
        r = pg.evaluate("""() => ({ m: TEST.daten.rk_massnahmen.some(x => x.rk_id === 'rk2'), rk: TEST.daten.reklamationen.some(x => x.id === 'rk2'),
                   vs: TEST.daten.erp_artikel.some(x => JSON.stringify(x.daten.vorschriften).includes('Test zwei')) })""")
        pruefe("Löschen: Reklamation weg", not r["rk"])
        pruefe("Löschen: Massnahme weg", not r["m"])
        pruefe("Löschen: Vorschriften-Punkt weg", not r["vs"])
        pruefe("Löschen: eigene Punkte bleiben", pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'aRK').daten.vorschriften.fertigung") == "Bleibt")
        pg.wait_for_timeout(800)
        pruefe("KVP: Liste ohne gelöschte", pg.locator("[data-kvp-zeile]:has-text('Test zwei')").count() == 0)
        pg.click("[data-kvp-aktivieren='m1']"); pg.click(".dialog [data-ja]"); pg.wait_for_timeout(800)
        z = pg.evaluate("TEST.daten.rk_massnahmen.find(x => x.id === 'm1')")
        pruefe("KVP: wieder aktiviert", z["status"] == "offen" and z["verlauf"][-1]["schritt"] == "reaktiviert")
    else:
        pruefe("QMS Reiter KVP da", False)
    pg.context.close()

    # ---------- Pad: blinkt beim Einrichten ----------
    pg = seite(br, 1180, 820, True)
    # Alle offenen Aufträge auf Rüsten, keine Massnahmen gespeichert: neue Punkte
    pg.evaluate("""() => { TEST.daten.jobs.filter(x => !x.ended_at).forEach(x => { if (x.plan_status === 'laeuft') x.plan_status = 'ruesten'; });
      TEST.daten.rk_massnahmen = []; }""")
    nr = zumPad(pg)
    b = pg.locator("[data-padrkm-blinken]")
    pruefe("Pad: Kasten blinkt beim Einrichten", b.count() == 1 and "Grat entfernen" in b.inner_text())
    pruefe("Pad: Prüfpunkt erst ab Erstteil", b.count() == 1 and "100%" not in b.inner_text())
    pruefe("Pad: neue Punkte einzeln mit Person", pg.locator("[data-padrkm-haken]").count() == 1 and pg.locator("[data-padrkm-neu] [data-rkm-person]").count() == 1)
    pruefe("Pad: OK erst nach Haken und Person", pg.locator("[data-padrkm-ok]").is_disabled())
    pg.screenshot(path="/tmp/rkm-pad.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pruefe("Pad: Escape schliesst nicht", pg.locator("[data-padrkm-blinken]").count() == 1)
    pg.click("[data-padrkm-haken='0']")
    pruefe("Pad: ohne Person noch gesperrt", pg.locator("[data-padrkm-ok]").is_disabled())
    w = pg.locator("[data-padrkm-neu] select[data-rkm-person] option").nth(1).get_attribute("value")
    pg.locator("[data-padrkm-neu] select[data-rkm-person]").select_option(w)
    pg.click("[data-padrkm-ok]"); pg.wait_for_timeout(1200)
    r = pg.evaluate("(nr) => TEST.daten.rk_massnahmen.filter(x => x.hoco_nr === nr)", nr)
    pruefe("Pad: Kenntnis mit Person gespeichert", len(r) == 1 and r[0]["status"] == "kenntnis" and r[0]["verlauf"][-1]["wer"] == w)
    # Danach: bekannte Hinweise gesamthaft
    pruefe("Pad: bekannte Liste mit einem Klick", pg.locator("[data-padrkm-bekannt]").count() == 1 and pg.locator("[data-padrkm-neu]").count() == 0)
    pruefe("Pad: keine Kontrollpunkte an der Maschine", "AQL" not in pg.inner_text("[data-padrkm-bekannt]"))
    pg.screenshot(path="/tmp/rkm-pad2.png")
    pg.click("[data-padrkm-alle]"); pg.wait_for_timeout(500)
    pruefe("Pad: Kasten weg", pg.locator("[data-padrkm-blinken]").count() == 0)
    pg.click("#pad [data-padrkm]"); pg.wait_for_selector("[data-rkm-nochmals]")
    pg.click("[data-rkm-nochmals]"); pg.wait_for_timeout(1200)
    pruefe("Pad: bekannte Hinweise wieder aktiviert", pg.locator("[data-padrkm-bekannt]").count() == 1)
    pg.click("[data-padrkm-alle]"); pg.wait_for_timeout(500)
    # Drehen komplett abmelden: die beim Einrichten abgehakte Massnahme kommt nochmals
    pg.click("#pad [data-padstatus='wechseln']"); pg.wait_for_selector(".dialog [data-w='fertig']")
    pg.click(".dialog [data-w='fertig']"); pg.wait_for_timeout(300); pg.click(".dialog [data-ja]")
    pg.wait_for_selector("[data-rkm-drehen]", timeout=8000)
    pruefe("Drehen: Frage nochmals", pg.locator("[data-rkm-drehen-haken]").count() == 1 and pg.locator("[data-rkm-drehen-ok]").is_disabled())
    pg.click("[data-rkm-drehen-haken='0']"); pg.locator("[data-rkm-drehen] select[data-rkm-person]").select_option(index=1)
    pg.click("[data-rkm-drehen-ok]"); pg.wait_for_timeout(1500)
    r = pg.evaluate("(nr) => TEST.daten.rk_massnahmen.filter(x => x.hoco_nr === nr)", nr)
    pruefe("Drehen: bestätigt gespeichert", r[0]["verlauf"][-1]["schritt"] == "drehen" and r[0]["status"] == "kenntnis")
    # Danach geht das Beenden normal weiter (hier fehlt im Prüfstand die Art. Info)
    pruefe("Drehen: Beenden geht weiter", pg.locator(".dialog:has-text('Art. Info')").count() > 0 or pg.evaluate("(nr) => TEST.daten.jobs.some(x => x.job_number === nr && x.plan_status === 'fertig')", nr))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.wait_for_timeout(800)
    if pg.locator("[data-padrkm-blinken]").count(): pg.click("[data-padrkm-alle]") if pg.locator("[data-padrkm-alle]").count() else None
    # Seit 1.1059.0 fest in der Auftragskachel unter der Info, kein Knopf oben
    pg.wait_for_selector(".pad-karte2--hoco .pad-rkm-feld [data-rkm-punkt]", timeout=8000)
    f = pg.locator(".pad-karte2--hoco .pad-rkm-feld")
    pruefe("Pad: Hinweise fest unter der Info", f.count() == 1 and "Grat entfernen" in f.inner_text() and "AQL" not in f.inner_text()
           and pg.locator(".pad__kopf [data-padrkm]").count() == 0)
    pruefe("Pad: Info kleiner als Kachel", pg.evaluate("""() => { const i = document.querySelector('#pad .pad-info'), f = document.querySelector('#pad .pad-rkm-feld');
      if (!i || !f) return true; return f.getBoundingClientRect().top >= i.getBoundingClientRect().bottom - 1; }"""))
    pg.screenshot(path="/tmp/rkm-pad-feld.png")
    pg.click("#pad [data-padrkm]"); pg.wait_for_selector("[data-rkm-fenster]")
    pruefe("Pad: Hinweise-Fenster mit Stand, nur Fertigung", "zur Kenntnis genommen" in pg.inner_text("[data-rkm-fenster]") and "AQL 1.0" not in pg.inner_text("[data-rkm-fenster]"))
    pruefe("Pad: kein seitliches Rollen", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
    pg.context.close()
    # ---------- Planwand: Auftragsfenster zeigt die Vorschriften, neue markiert ----------
    for (bw, bh) in [(1920, 1080), (1024, 768), (390, 844)]:
        pg = seite(br, bw, bh)
        pg.evaluate("TEST.daten.rk_massnahmen = []")
        pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
        jid = pg.evaluate("""() => { const nrs = new Set(TEST.daten.erp_artikel.map(a => a.nr));
          const ids = new Map(TEST.daten.planwand.map(j => [j.id, j]));
          const b = [...document.querySelectorAll('.pw-balken[data-auftrag]')].find(b => ids.has(b.dataset.auftrag) && nrs.has(ids.get(b.dataset.auftrag).job_number)
            && b.getBoundingClientRect().width > 30 && b.getBoundingClientRect().left > 0 && b.getBoundingClientRect().right < innerWidth);
          return b ? b.dataset.auftrag : null; }""")
        if not jid: pruefe(f"{bw}: Balken", False); pg.context.close(); continue
        el = pg.locator(f".pw-balken[data-auftrag='{jid}']").first
        el.click(); pg.wait_for_timeout(80); el.click(); pg.wait_for_timeout(1500)
        a = pg.locator("[data-auf-rkm]")
        pruefe(f"{bw}: Auftragsfenster zeigt Vorschriften", a.count() == 1 and "AQL 1.0" in a.inner_text())
        pruefe(f"{bw}: neue Punkte markiert", pg.locator("[data-auf-rkm] [data-rkm-neu]").count() == 2)
        pruefe(f"{bw}: Neue und bekannte Vorgaben getrennt", pg.locator("[data-auf-rkm-neu] [data-rkm-punkt]").count() == 2
          and pg.locator("[data-auf-rkm-bekannt] [data-rkm-punkt]").count() == 1 and "Hinweise aus dem Artikel" in a.inner_text())
        pruefe(f"{bw}: Fenster ohne seitliches Rollen", pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth"))
        pg.screenshot(path=f"/tmp/rkm-auftrag-{bw}.png")
        pg.context.close()
    br.close()

print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
