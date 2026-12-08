# Index vom Auftrag (seit 1.1126.0, Wunsch Patrick 8. Dezember 2026: „Index soll von
# Auftrag kommen, falls neuer Index muss eine Prüfung gemacht werden durch QS, soll aber
# alle Berichte in einem anzeigen, aber mit Index wählbar“). Prüft: Auftrag mit neuem
# Index verlangt zuerst „Prüfmasse OK“ für diesen Index, der alte Index bleibt im Archiv
# mit eigenem Visum, das Protokoll trägt den Index des Auftrags, die Vorlagen-Liste hat
# eine Zeile je HOCO Nr. mit wählbarem Index. Nur erfundene Daten.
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
         "kopf": {"bezeichnung": "Testhülse", "index": "C",
                  "bestaetigt": {"am": "2026-12-01T08:00:00Z", "visum": "RJ", "name": "Ramona Jordi", "index": "C"}},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "5.5 ±0.05", "pm": "Messschieber"},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"}]}
dlg = lambda pg, t: pg.locator(".dialog-huelle h2:has-text('%s')" % t).count() > 0
knopf = lambda pg, t: (pg.locator(".dialog-huelle button:has-text('%s')" % t).last.click(), pg.wait_for_timeout(600))
stamm = lambda pg: pg.evaluate("h => TEST.daten.pruef_stamm.find(x => x.hoco_nr === h)", HOCO) or {}

def qs(pg):
    pg.evaluate("location.hash='#/'"); pg.wait_for_timeout(500); pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(600)

def todo(pg):
    if pg.locator("[data-pbtodosuche=endkontrolle]").count(): pg.fill("[data-pbtodosuche=endkontrolle]", HOCO); pg.wait_for_timeout(250)
    pg.click("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jix1]"); pg.wait_for_timeout(1300)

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
    pg.evaluate("""s => { const alt = new Date(Date.now() - 2*86400000).toISOString();
      TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = [];
      TEST.daten.pruefprotokolle = [
        { id: 'etix', hoco_nr: s.hoco_nr, fa_nr: '2026000888', job_id: 'jix1', kopf: { art: 'erstteil' }, werte: {}, entscheid: 'freigabe', abgeschlossen_am: alt, erstellt_am: alt },
        { id: 'altc', hoco_nr: s.hoco_nr, fa_nr: '2026000111', job_id: null, kopf: { art: 'endkontrolle', vorlage: { index: 'C' } }, werte: {}, entscheid: 'freigabe', abgeschlossen_am: alt, erstellt_am: alt }];
      TEST.daten.jobs.push({ id: 'jix1', job_number: s.hoco_nr, fa_nr: '2026000888', plan_status: 'fertig', planned_from: '2026-11-20',
        ended_at: new Date(Date.now() - 86400000).toISOString(), target_quantity: 300, wbg_index: 'D' }); }""", STAMM)
    qs(pg)

    # 1. Auftrag mit Index D, Prüfmasse gelten für C: zuerst Prüfung durch die QS
    todo(pg)
    pruefe(dlg(pg, "Neuer Index D"), "Frage „Neuer Index D“")
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 0, "noch kein Protokoll offen")
    knopf(pg, "Prüfmasse prüfen"); pg.wait_for_timeout(800)
    pruefe(pg.locator("#pb-vorlage-neuidx").count() == 1, "Vorlage zeigt: neuer Index, Masse von C übernommen")
    pruefe(pg.locator("#pb-vorlage-index").count() == 1, "Index wählbar in der Vorlage")
    opts = pg.evaluate("() => [...document.querySelectorAll('#pb-vorlage-index option')].map(o => o.value)")
    pruefe(set(opts) == {"C", "D"} and pg.input_value("#pb-vorlage-index") == "D", "Wahl C und D, D gewählt: %s" % opts)
    # 2. Prüfmasse OK für D: alter Index C bleibt mit seinem Visum
    pg.click("#pb-vorlage-ok"); pg.wait_for_selector(".dialog-huelle select"); pg.wait_for_timeout(200)
    pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(1500)
    if dlg(pg, "Neuer Index?"): knopf(pg, "Ja")
    s = stamm(pg); k = s.get("kopf") or {}
    pruefe(k.get("index") == "D", "Stammdaten jetzt Index D (%s)" % k.get("index"))
    pruefe((k.get("bestaetigt") or {}).get("index") == "D", "Visum für D")
    a = (k.get("_indexe") or {}).get("C") or {}
    pruefe(len(a.get("zeilen") or []) == 2, "Masse von Index C im Archiv")
    pruefe(((a.get("kopf") or {}).get("bestaetigt") or {}).get("visum") == "RJ", "Index C behält sein Visum RJ")
    # Wechsel auf C in der Vorlage zeigt den früheren Index
    pg.select_option("#pb-vorlage-index", "C"); pg.wait_for_timeout(1200)
    pruefe(pg.locator("#pb-vorlage-frueher").count() == 1, "Index C als früherer Index")
    pruefe("RJ" in pg.inner_text("#pb-vorlage-visum"), "Index C zeigt Visum RJ")
    pruefe("Index C" in pg.inner_text("#pb-fertige"), "abgeschlossene Protokolle zeigen ihren Index")

    # 3. Zurück, Auftrag nochmals: jetzt ohne Frage, Protokoll mit Index D
    pg.click("#pst-blatt-zu"); pg.wait_for_timeout(1000)
    if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(500)
    qs(pg); todo(pg)
    pruefe(not dlg(pg, "Neuer Index"), "keine Frage mehr nach Prüfung")
    pp = pg.evaluate("h => TEST.daten.pruefprotokolle.find(x => x.hoco_nr === h && x.job_id === 'jix1' && x.kopf.art === 'endkontrolle')", HOCO) or {}
    pruefe(((pp.get("kopf") or {}).get("vorlage") or {}).get("index") == "D", "Protokoll trägt Index D vom Auftrag")
    pruefe("_indexe" not in ((pp.get("kopf") or {}).get("vorlage") or {}), "Archiv nicht im Protokoll")

    # 4. Vorlagen-Liste: eine Zeile je HOCO Nr., Index wählbar
    pg.locator("button:has-text('← Prüfberichte')").first.click(); pg.wait_for_timeout(1000)
    pg.wait_for_selector("#pb-letzte-liste"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-pbletzte='%s']" % HOCO).count() == 1, "eine Zeile für die HOCO Nr.")
    pruefe(pg.locator("[data-pbletzteindex='%s']" % HOCO).count() == 1, "Index-Wahl in der Zeile")
    pruefe(pg.get_attribute("[data-pbletzte='%s']" % HOCO, "data-pbletzteidx") == "D", "vorgewählt Index D")
    pg.select_option("[data-pbletzteindex='%s']" % HOCO, "C"); pg.wait_for_timeout(300)
    pruefe(pg.get_attribute("[data-pbletzte='%s']" % HOCO, "data-pbletzteidx") == "C", "Wahl C")
    pruefe(pg.inner_text("[data-pbletzte='%s'] [data-pbletztevisum]" % HOCO).strip() == "RJ", "C zeigt Visum RJ")
    pruefe(pg.locator("[data-pbletzte] [data-pbletzteprot]").first.inner_text().strip() == "1", "C: ein abgeschlossenes Protokoll")
    pruefe(pg.locator("[data-pbprotokolloffen]").count() == 0, "Wahl öffnet nichts")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Index vom Auftrag | Fehler:", "; ".join(fehler) if fehler else "keine")
