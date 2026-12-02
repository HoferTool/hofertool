# Protokoll mit noch nicht visierten Prüfmassen (seit 1.1030.0, Wunsch Patrick
# 2. Dezember 2026): beim Öffnen gleich bitten, die Masse zu prüfen; beim
# Abschliessen nochmals fragen, ob alle Masse stimmen. „Nein“ öffnet die
# Prüfmasse, „Ja“ setzt mit dem Visum des Protokolls auch das Visum der
# Prüfmasse. Mit Visum keine Fragen. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

HOCO = "77777-0001"
STAMM = {"hoco_nr": HOCO, "arten": ["erstteil", "endkontrolle"], "aql": None, "niveau": None,
         "kopf": {"bezeichnung": "Testhülse", "index": "C"},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "5.5 ±0.05", "pm": "Messschieber"},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"}]}
dlg = lambda pg, t: pg.locator(".dialog-huelle h2:has-text('%s')" % t).count() > 0
knopf = lambda pg, t: (pg.locator(".dialog-huelle button:has-text('%s')" % t).last.click(), pg.wait_for_timeout(500))

def todo(pg):
    for _ in range(6):
        if pg.locator("#pb-todo").count(): break
        if pg.locator("button:has-text('← Prüfberichte')").count(): pg.locator("button:has-text('← Prüfberichte')").first.click()
        pg.wait_for_timeout(700)
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(400)
    if pg.locator("[data-pbtodosuche=endkontrolle]").count(): pg.fill("[data-pbtodosuche=endkontrolle]", HOCO); pg.wait_for_timeout(250)
    pg.click("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jov1]"); pg.wait_for_timeout(1200)

def abschliessen_bis_frage(pg):
    pg.click("#pb-abschliessen"); pg.wait_for_timeout(500)
    if dlg(pg, "Noch leere Felder"): knopf(pg, "Abschliessen")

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
    pg.evaluate("""() => { window.ET = (h) => ({ id: 'etov', hoco_nr: h, fa_nr: '2026000777', job_id: 'jov1', kopf: { art: 'erstteil' }, werte: {}, entscheid: 'freigabe',
      abgeschlossen_am: new Date(Date.now() - 2*86400000).toISOString(), erstellt_am: new Date(Date.now() - 2*86400000).toISOString() }); }""")
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefprotokolle = [ET(s.hoco_nr)]; TEST.daten.pruefbericht_dateien = [];
      TEST.daten.jobs.push({ id: 'jov1', job_number: s.hoco_nr, fa_nr: '2026000777', plan_status: 'fertig', planned_from: '2026-11-20',
        ended_at: new Date(Date.now() - 86400000).toISOString(), target_quantity: 300 }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")

    # 1. Öffnen ohne Visum: Hinweis vor dem Ausfüllen, „Zurück“ schliesst das Protokoll
    todo(pg)
    pruefe(dlg(pg, "Prüfmasse noch nicht bestätigt"), "Hinweis beim Öffnen")
    pruefe("Index C" in pg.inner_text(".dialog-huelle .dialog"), "Hinweis nennt HOCO Nr. und Index")
    knopf(pg, "Zurück"); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 0, "Zurück schliesst das Protokoll")
    # 2. Nochmals öffnen, ausfüllen
    todo(pg)
    pruefe(dlg(pg, "Prüfmasse noch nicht bestätigt"), "Hinweis wieder, solange nicht bestätigt")
    knopf(pg, "Geprüft, ausfüllen")
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 1, "Protokoll offen zum Ausfüllen")
    pg.locator("input[name=pb-entscheid]").first.check(); pg.wait_for_timeout(300)
    # 3. Abschliessen: Frage, „Nein“ öffnet die Prüfmasse
    abschliessen_bis_frage(pg)
    pruefe(dlg(pg, "Stimmen alle Masse?"), "Frage beim Abschliessen")
    knopf(pg, "Nein, noch nicht"); pg.wait_for_timeout(800)
    pruefe(pg.locator("#pb-sig").count() == 0, "Nein: kein Abschliessen")
    pruefe(pg.locator("[data-pstblatt]").count() == 1, "Nein öffnet die Prüfmasse")
    pg.click("#pst-blatt-zu"); pg.wait_for_timeout(1000)
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 1 and not dlg(pg, "Prüfmasse noch nicht bestätigt"), "zurück im Protokoll, ohne neuen Hinweis")
    # 4. „Ja“: Unterschrift, danach Visum der Prüfmasse gesetzt
    abschliessen_bis_frage(pg)
    knopf(pg, "Ja, alle Masse stimmen")
    pg.wait_for_selector("#pb-sig", timeout=5000)
    if not pg.locator("#pb-sig-visum").input_value(): pg.select_option("#pb-sig-visum", "Ramona")
    pg.wait_for_timeout(500); pg.click("#pb-sig-ok"); pg.wait_for_timeout(1500)
    pp = pg.evaluate("h => TEST.daten.pruefprotokolle.find(x => x.hoco_nr === h && x.id !== 'etov')", HOCO) or {}
    pruefe(bool(pp.get("abgeschlossen_am")), "Protokoll abgeschlossen")
    b = pg.evaluate("h => ((TEST.daten.pruef_stamm.find(x => x.hoco_nr === h) || {}).kopf || {}).bestaetigt", HOCO) or {}
    pruefe(bool(b.get("am")) and b.get("visum") and b.get("index") == "C", "Visum der Prüfmasse gesetzt: %s" % b)
    # 5. Mit Visum: neues Protokoll ohne Fragen
    pg.evaluate("""h => { TEST.daten.pruefprotokolle = [ET(h)]; TEST.daten.jobs.find(x => x.id === 'jov1').ended_at = new Date().toISOString(); }""", HOCO)
    pg.locator("button:has-text('← Prüfberichte')").first.click(); pg.wait_for_timeout(800)
    pg.evaluate("location.hash='#/'"); pg.wait_for_timeout(500); pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    todo(pg)
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 1 and not dlg(pg, "Prüfmasse noch nicht bestätigt"), "mit Visum: kein Hinweis beim Öffnen")
    pg.locator("input[name=pb-entscheid]").first.check(); pg.wait_for_timeout(300)
    abschliessen_bis_frage(pg)
    pruefe(not dlg(pg, "Stimmen alle Masse?") and pg.locator("#pb-sig").count() == 1, "mit Visum: keine Frage beim Abschliessen")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Prüfprotokoll ohne Visum | Fehler:", "; ".join(fehler) if fehler else "keine")
