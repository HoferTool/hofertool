# Prüfprotokoll: „Zu beachten: Hinweise aus dem Artikel“ rechts neben dem Blatt
# (seit 1.1099.0, Patrick 6. Dezember 2026: „Rechts von Blatt anzeigen“). Breit: rechts
# daneben, Blatt bleibt gleich breit; schmal (iPad, Handy): darüber. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

HOCO = "77777-0002"
STAMM = {"hoco_nr": HOCO, "arten": ["erstteil", "endkontrolle"], "aql": None, "niveau": None,
         "kopf": {"bezeichnung": "Testhülse", "index": "C", "visum": "RA"},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "5.5 ±0.05", "pm": "Messschieber"}]}

def seite(br, b, h):
    ctx = br.new_context(viewport={"width": b, "height": h}, timezone_id="Europe/Zurich")
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("""s => {
      const vs = { pruef: 'Kantenbruch max. 0.1mm\\nLagersitze frei von Spänen', punkte: { pruef: [{ text: 'Kantenbruch max. 0.1mm' }, { text: 'Lagersitze frei von Spänen' }] } };
      TEST.daten.erp_artikel = [{ id: 'ah1', art: 'hofer', nr: s.hoco_nr, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { vorschriften: vs } }];
      TEST.daten.rk_massnahmen = [];
      TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = [];
      const vor = new Date(Date.now() - 2*86400000).toISOString();
      TEST.daten.pruefprotokolle = [{ id: 'ehr', hoco_nr: s.hoco_nr, fa_nr: '2026000778', job_id: 'jhr1', kopf: { art: 'erstteil' }, werte: {}, entscheid: 'freigabe', abgeschlossen_am: vor, erstellt_am: vor }];
      TEST.daten.jobs.push({ id: 'jhr1', job_number: s.hoco_nr, fa_nr: '2026000778', plan_status: 'fertig', planned_from: '2026-11-20',
        ended_at: new Date(Date.now() - 86400000).toISOString(), target_quantity: 300 }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_timeout(900)
    return pg, pf

def oeffnen(pg):
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(400)
    if pg.locator("[data-pbtodosuche=endkontrolle]").count(): pg.fill("[data-pbtodosuche=endkontrolle]", HOCO); pg.wait_for_timeout(250)
    pg.click("[data-pbtodo=endkontrolle] [data-pbtodoauftrag=jhr1]"); pg.wait_for_timeout(1200)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count():
        pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").last.click(); pg.wait_for_timeout(500)
    for _ in range(10):
        if pg.locator("[data-pbprotokolloffen]").count(): break
        pg.wait_for_timeout(400)
    pg.wait_for_timeout(1500)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for (b, h, rechts, name) in [(1920, 1080, True, "PC"), (1024, 1366, False, "iPad hoch"), (390, 844, False, "Handy")]:
        pg, pf = seite(br, b, h)
        oeffnen(pg)
        offen = pg.locator("[data-pbprotokolloffen]").count() == 1
        pruefe(offen, name + ": Protokoll offen")
        if not offen:
            pg.screenshot(path="/tmp/pbh-" + str(b) + ".png"); continue
        hw = pg.locator("[data-rkm-hinweis]")
        pruefe(hw.count() == 1 and "Kantenbruch" in hw.inner_text(), name + ": Hinweise da")
        r = pg.evaluate("""() => { const h = document.querySelector('[data-rkm-hinweis]').getBoundingClientRect(), bl = document.querySelector('#pb-blatt').getBoundingClientRect();
          return { hl: h.left, hr: h.right, ht: h.top, hb: h.bottom, bl: bl.left, br: bl.right, bt: bl.top, sw: document.documentElement.scrollWidth, iw: innerWidth }; }""")
        if rechts:
            pruefe(r["hl"] >= r["br"] and r["ht"] < r["bt"] + 40, name + ": rechts neben dem Blatt, oben bündig " + str(r))
            pg.mouse.wheel(0, 900); pg.wait_for_timeout(500)
            t = pg.evaluate("document.querySelector('[data-rkm-hinweis]').getBoundingClientRect().top")
            pruefe(50 < t < 200, name + ": bleibt beim Rollen sichtbar (oben " + str(int(t)) + ")")
        else:
            pruefe(r["hb"] <= r["bt"] + 1, name + ": über dem Blatt " + str(r))
        pruefe(r["sw"] <= r["iw"] + 1, name + ": kein seitliches Rollen")
        pg.screenshot(path="/tmp/pbh-" + str(b) + ".png")
        pruefe(not pf, name + ": keine Skriptfehler " + str(pf[:2]))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
