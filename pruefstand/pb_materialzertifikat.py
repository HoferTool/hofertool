# Materialzertifikat im Prüfbericht (seit 1.1286.0, Wunsch Patrick 17. Dezember 2026):
# Knopf „Materialzertifikat“ im Kopf des Berichts findet das Zertifikat über die
# Bestellnummer beim Material des Planwand-Auftrags (Funktion qs_materialzertifikate),
# zeigt es im Betrachter, „Eintragen“ schreibt die Charge in „Mat. Charge“. Nur erfundene Daten.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

ZEILEN = [{"id": "n2", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Messschieber"}]
STAMM = {"hoco_nr": "99999-0008", "arten": ["erstteil", "endkontrolle"], "kopf": {"bezeichnung": "Testbolzen", "index": "A"}, "zeilen": ZEILEN}

def oeffnen(pg, pid, job):
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    pg.evaluate("j => { const b = document.querySelector('[data-pbtodoauftrag=' + j + ']'); b && b.click(); }", job); pg.wait_for_timeout(1500)
    for _ in range(3):
        if pg.locator(".dialog-huelle").count():
            print("  Dialog:", pg.locator(".dialog-huelle").last.inner_text()[:160].replace("\n", " "))
            pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(600)
    pg.wait_for_selector("#pb-blatt", timeout=8000); pg.wait_for_timeout(800)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe, name in ((1440, 900, "pc"), (390, 844, "handy")):
        ctx = br.new_context(viewport={"width": breite, "height": hoehe}, timezone_id="Europe/Zurich")
        pg = ctx.new_page()
        pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "**://example.invalid/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("""s => { const zeilen = s.zeilen;
          TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = [];
          TEST.daten.pruefprotokolle = [{ id: 'emz1', hoco_nr: s.hoco_nr, fa_nr: '2026000881', job_id: 'jmz1', kopf: { art: 'erstteil', zeilen, vorlage: { bezeichnung: 'Testbolzen', index: 'A' }, checkliste: { am: '2026-12-02T08:00:00Z' } },
            werte: {}, datum: '2026-12-17', erstellt_am: new Date().toISOString() }];
          TEST.daten.jobs.push({ id: 'jmz1', job_number: s.hoco_nr, fa_nr: '2026000881', plan_status: 'ruesten', planned_from: '2026-12-10', target_quantity: 300,
            material_bez: '1.4305 rd 8 mm', material_menge: '400 kg · Testlieferant 2026009991' });
          // Nachbau von sql/qs-materialzertifikate.sql
          window.__zert = [{ id: 'z1', be_nr: '2026009991', charge: '', name: 'zert-a.pdf', url: 'https://example.invalid/zert-test-a.pdf', erstellt_am: '2026-12-11T08:00:00Z' },
                           { id: 'z2', be_nr: '2026009991', charge: 'S-4711', name: 'zert-b.pdf', url: 'https://example.invalid/zert-test-b.pdf', erstellt_am: '2026-12-10T08:00:00Z' },
                           { id: 'z3', be_nr: '2026000000', charge: 'X', name: 'anders.pdf', url: 'https://example.invalid/zert-test-c.pdf', erstellt_am: '2026-12-10T08:00:00Z' }];
          TEST.rpc.qs_materialzertifikate = (a) => window.__zert.filter(z => (a.p_be_nrn || []).includes(z.be_nr)); }""", STAMM)
        oeffnen(pg, "emz1", "jmz1")
        pg.wait_for_function("document.querySelector('#pb-materialzertifikat') && document.querySelector('#pb-materialzertifikat').dataset.pbzertanzahl !== ''", timeout=8000)
        k = pg.locator("#pb-materialzertifikat")
        pruefe(k.get_attribute("data-pbzertanzahl") == "2", name + ": zwei Zertifikate zur Bestellung gefunden, das fremde nicht")
        aufruf = pg.evaluate("() => TEST.protokoll.filter(x => x.art === 'rpc' && x.name === 'qs_materialzertifikate').map(x => x.args).pop()")
        pruefe(aufruf and "2026009991" in aufruf["p_be_nrn"] and aufruf["p_fa"] == "2026000881", name + ": Bestellnummer aus „Menge vorhanden oder bestellt“ und FA mitgegeben")
        k.click(); pg.wait_for_selector(".betrachter [data-pbzertleiste]", timeout=5000); pg.wait_for_timeout(500)
        pruefe(pg.locator("[data-pbzertwahl] option").count() == 2, name + ": Wahl zwischen zwei Zertifikaten")
        pg.select_option("[data-pbzertwahl]", "1"); pg.wait_for_timeout(400)
        pruefe(pg.input_value("[data-pbzertcharge]") == "S-4711", name + ": Charge aus dem Zertifikat vorgeschlagen")
        breit = pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1")
        pruefe(breit, name + ": Betrachter ohne seitliches Rollen")
        pg.screenshot(path=f"/tmp/pb_zert_{name}.png")
        pg.fill("[data-pbzertcharge]", "H-12345"); pg.click("[data-pbzerteintragen]"); pg.wait_for_timeout(600)
        pruefe(pg.locator(".betrachter").count() == 0, name + ": Betrachter nach Eintragen zu")
        pruefe(pg.input_value("#pb-mat-charge") == "H-12345", name + ": Charge in „Mat. Charge“ eingetragen")
        # Ohne Zertifikat: Hinweis statt Betrachter
        pg.evaluate("() => { window.__zert = []; }")
        pg.evaluate("() => { const b = [...document.querySelectorAll('button')].find(x => /Prüfberichte/.test(x.textContent) && x.dataset.escZurueck !== undefined); b && b.click(); }"); pg.wait_for_timeout(800)
        oeffnen(pg, "emz1", "jmz1"); pg.wait_for_timeout(600)
        pg.click("#pb-materialzertifikat"); pg.wait_for_timeout(600)
        txt = pg.evaluate("() => document.body.innerText")
        pruefe(pg.locator(".betrachter").count() == 0 and "noch kein Materialzertifikat" in txt, name + ": ohne Zertifikat Hinweis mit Bestellnummer")
        pruefe(not pf, name + ": keine Seitenfehler " + str(pf[:2]))
        ctx.close()
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
