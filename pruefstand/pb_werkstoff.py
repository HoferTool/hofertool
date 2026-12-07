# Werkstoff aus der Vorlage in der Material-Zeile (seit 1.1113.0, Patrick 7. Dezember 2026:
# „das soll alles in Zeile eins ohne Teil 1–5“). Die Vorlagen-Zeile „CuNi7Zn39Pb3Mn2“ ist
# kein Mass mehr mit Teil 1–5, ihr Text steht oben nach „Material“. Nur erfundene Daten.
import time, base64, subprocess
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

ZEILEN = [{"id": "w1", "nr": "1", "soll": "CuNi7Zn39Pb3Mn2", "pm": ""},
          {"id": "n2", "nr": "2", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5"},
          {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H"},
          {"id": "n4", "nr": "4", "soll": "1.5", "tol": "±0.1", "pm": "Messschieber"}]
STAMM = {"hoco_nr": "99999-0007", "arten": ["erstteil"], "kopf": {"bezeichnung": "Testhülse", "index": "C"}, "zeilen": ZEILEN}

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
    pg.evaluate("""s => { const zeilen = s.zeilen;
      TEST.daten.pruef_stamm = [s];
      TEST.daten.pruefprotokolle = [{ id: 'etws', hoco_nr: s.hoco_nr, fa_nr: '2026000779', job_id: 'jws1', kopf: { art: 'erstteil', zeilen, vorlage: { bezeichnung: 'Testhülse', index: 'C' }, checkliste: { am: '2026-12-02T08:00:00Z' } },
        werte: { w1: ['n.i.O.', '', '', '', ''] }, datum: '2026-12-07', erstellt_am: new Date().toISOString() }];
      TEST.daten.pruefbericht_dateien = [];
      TEST.daten.jobs.push({ id: 'jws1', job_number: s.hoco_nr, fa_nr: '2026000779', plan_status: 'ruesten', planned_from: '2026-11-20', target_quantity: 300 });
      window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    pg.evaluate("() => { const b = document.querySelector('[data-pbtodoauftrag=jws1]'); b && b.click(); }"); pg.wait_for_timeout(1500)
    for _ in range(3):
        if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(600)
    pg.wait_for_selector("#pb-blatt", timeout=8000)
    mat = pg.inner_text("#pb-mat")
    pruefe(pg.locator("#pb-mat-werkstoff").count() == 1 and "CuNi7Zn39Pb3Mn2" in mat, "Werkstoff in der Material-Zeile: " + mat.replace("\n", " "))
    pruefe(pg.input_value("#pb-mat-mpl") == "MPL", "MPL bleibt")
    tab = pg.inner_text("#pb-blatt table")
    pruefe("CuNi7Zn39Pb3Mn2" not in tab, "Werkstoff nicht mehr als Mass mit Teil 1–5")
    pruefe("M6" in tab and "Ø5.5" in tab and "1.5" in tab, "andere Masse bleiben (auch 1.5 mit Toleranz)")
    pg.evaluate("document.querySelector('#pb-mat').scrollIntoView({block:'center'})"); pg.wait_for_timeout(200); pg.screenshot(path="/tmp/pb_ws.png")
    pg.evaluate("() => document.querySelector('#pb-drucken').click()"); pg.wait_for_function("window.__blobs.length > 0", timeout=30000); pg.wait_for_timeout(500)
    b = pg.evaluate("""async () => { const a = new Uint8Array(await window.__blobs[window.__blobs.length-1].arrayBuffer()); let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s); }""")
    open("/tmp/pb_ws.pdf", "wb").write(base64.b64decode(b))
    pruefe(not pf, "keine Seitenfehler " + str(pf[:2]))
    br.close()
subprocess.run(["pdftoppm", "-r", "60", "-png", "-f", "1", "-l", "1", "/tmp/pb_ws.pdf", "/tmp/pb_ws_pdf"])
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
