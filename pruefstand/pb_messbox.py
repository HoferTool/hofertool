# Messbox direkt ohne Winmux (seit 1.1098.0, Wunsch Patrick 6. Dezember 2026):
# Metro Mux4 per Web Serial, Werte „V2:#mm#…-00001.250000“ landen aufgeräumt
# im Messfeld, Sprung ins nächste; Gerät wählen schickt „@*N3“. Die Box ist
# hier nachgebaut (navigator.serial). Nur erfundene Daten.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
FAKE_SERIAL = """
(() => {
  let ctrl = null; window.__geschrieben = []; window.__ports = [];
  const port = {
    readable: null, writable: null,
    async open(o) { window.__offen = o;
      this.readable = new ReadableStream({ start(c) { ctrl = c; } });
      this.writable = new WritableStream({ write(ch) { window.__geschrieben.push(new TextDecoder().decode(ch)); } }); },
    async close() {},
  };
  window.__senden = (t) => ctrl.enqueue(new TextEncoder().encode(t));
  Object.defineProperty(navigator, 'serial', { configurable: true, value: {
    requestPort: async () => { window.__ports = [port]; return port; },
    getPorts: async () => window.__ports, addEventListener() {} } });
})();
"""
def suche(pg, text="99999-0001"):
    # Seit 1.870.0 zeigen die Spalten erst mit HOCO Nr. in der Suche etwas
    for sp in ("erstteil", "endkontrolle", "aql", "ll"):
        if pg.locator(f"[data-pbtodosuche={sp}]").count():
            pg.fill(f"[data-pbtodosuche={sp}]", text)
    pg.wait_for_timeout(250)

def unterschreiben(pg, nur_sig=False):
    # Seit 1.982.0: beim Abschliessen Datum, Name und Unterschrift
    for _ in range(4):
        pg.wait_for_timeout(500)
        if pg.locator("#pb-sig").count():
            # Seit 1.1007.0 Visum wählen, Unterschrift wie bei der Bestellung
            if not pg.locator("#pb-sig-visum").input_value(): pg.select_option("#pb-sig-visum", "Ramona")
            pg.wait_for_timeout(600)
            pg.click("#pb-sig-ok"); pg.wait_for_timeout(1000)
            # danach noch offene Rückfragen bestätigen
            for _ in range(2):
                if pg.locator(".dialog-huelle").count():
                    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
            return True
        if not nur_sig and pg.locator(".dialog-huelle").count():
            pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click()
    return False

def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle", "aql", "ll"], "aql": 1.0, "niveau": "II",
         "kopf": {"bezeichnung": "Testwelle", "zeichnung": "Z-123", "index": "B", "bestaetigt": {"am": "2026-12-01T10:00:00Z", "visum": "RJ", "name": "Ramona", "index": "B"}},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5", "ll": True},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber", "aql": True},
                    {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H", "ll": True, "aql": True},
                    {"id": "n4", "nr": "4", "soll": "8.0 ±0.02", "pm": "Isoma"},
                    {"id": "n5", "nr": "5", "soll": "Ø3.0 H7", "pm": "Prüfstift Ø3.00"}]}

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich")
    ctx.add_init_script(FAKE_SERIAL)
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
        TEST.daten.pruefmittel = [{ id: 'pmx', nr: 'PM-9', bezeichnung: 'Grenzlehrdorn', mass: '5.45 / 5.55', ort_art: 'schrank', status: 'aktiv' }, { id: 'pst1', nr: 'PS-1', bezeichnung: 'Prüfstift', mass: '2.98', ort_art: 'schrank', status: 'aktiv' }, { id: 'pst2', nr: 'PS-2', bezeichnung: 'Prüfstift', mass: '3.02', ort_art: 'schrank', status: 'aktiv' }];
        TEST.rpc.pruefmittel_pruefstand_lesen = () => [{ id: 'pmx', intervall_monate: 12, letzte_pruefung: '2024-01-01' }];
        const m = (TEST.daten.machines || [])[0];
        // Nachbau der Funktionen aus sql/pruefmittel-ausbuchen-alle.sql
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.rpc.pruefmittel_schrank_lesen = () => TEST.daten.pruefmittel.filter(p => p.ort_art === 'schrank');
        TEST.rpc.pruefmittel_ausbuchen = (a) => { const j = TEST.daten.jobs.find(x => x.id === a.p_job); let n = 0;
          TEST.daten.pruefmittel.forEach(p => { if (a.p_ids.includes(p.id) && p.ort_art === 'schrank') { p.ort_art = 'maschine'; p.machine_id = j.machine_id; p.job_id = j.id; n++; } }); return n; };
        TEST.daten.erp_artikel = [{ id: 'ea1', art: 'hofer', nr: '99999-0001', daten: { vorschriften: { pruef: 'Materialattest\\nAQL 0.65 Red.' } } }];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: 'X10CrNiS18-9 rd 011 mm h8', material_dm: 11 },
                             { id: 'jpb2', job_number: '99999-0001', fa_nr: '2025000999', plan_status: 'fertig', planned_from: '2026-11-01', ended_at: new Date(Date.now() - 3*86400000).toISOString(), target_quantity: 500 }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    suche(pg)
    pg.click("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]"); pg.wait_for_timeout(1200)
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    pg.wait_for_selector("#pb-aql-wahl")
    pg.click("#pb-aql-fertig"); pg.wait_for_selector("#pb-aql-messdaten"); pg.wait_for_timeout(300)
    pruefe(pg.locator("#mbx-verbinden").count() == 1, "Knopf Messbox verbinden da")
    pg.click("#mbx-verbinden"); pg.wait_for_selector("#mbx-messen", timeout=3000)
    pruefe(pg.locator("[data-mbx]").count() == 4 and pg.locator("#mbx-wahl").count() == 0, "vier Messmittel als Liste, kein Auswahlfeld")
    lb, bb = pg.locator("#mbx-leiste").bounding_box(), pg.locator("#pb-blatt").bounding_box()
    pruefe(lb["x"] + lb["width"] <= bb["x"], "Leiste links neben dem Blatt")
    pruefe(pg.evaluate("window.__offen.baudRate") == 9600, "9600 Baud")
    pruefe(any("@*N1" in g for g in pg.evaluate("window.__geschrieben")), "Messmittel 1 vorgewählt (@*N1)")
    pg.locator('[data-pbm="0-0"]').click()
    pg.evaluate("__senden('V2:#mm#######+00012.050000\\r\\n')"); pg.wait_for_timeout(200)
    pruefe(pg.input_value('[data-pbm="0-0"]') == "12.05", "Wert aus der Box im Feld: " + pg.input_value('[data-pbm="0-0"]'))
    akt = pg.evaluate("document.activeElement.dataset.pbm")
    pruefe(akt == "0-1", "springt ins nächste Messfeld: %s" % akt)
    pg.evaluate("__senden('V1:#mm#######-0000'); setTimeout(() => __senden('9.900000\\r\\n'), 50)"); pg.wait_for_timeout(300)
    pruefe(pg.input_value('[data-pbm="0-1"]') == "9.9", "geteilte Zeile, ohne Minus: " + pg.input_value('[data-pbm="0-1"]'))
    pruefe("9.9" in pg.inner_text("#mbx-letzter"), "letzter Wert angezeigt")
    pg.evaluate("__senden('N12:E1\\r\\n')"); pg.wait_for_timeout(200)
    pruefe(pg.locator("#mbx-text").count() == 1, "Fehler der Box angezeigt")
    pg.click("[data-mbx='3']"); pg.wait_for_timeout(200)
    pruefe("mbx-geraet--an" in pg.get_attribute("[data-mbx='3']", "class"), "Messmittel 3 markiert")
    pruefe(any("@*N3" in g for g in pg.evaluate("window.__geschrieben")), "Gerät 3 gewählt (@*N3)")
    pg.click("#mbx-messen"); pg.wait_for_timeout(200)
    pruefe(any("@*LD" in g for g in pg.evaluate("window.__geschrieben")), "Messen schickt @*LD")
    pg.locator('[data-pbm="0-2"]').click()
    pg.evaluate("__senden('V3:#mm#######+00000.000000\\r\\n')"); pg.wait_for_timeout(200)
    pruefe(pg.input_value('[data-pbm="0-2"]') == "0.000", "0 als 0.000: " + pg.input_value('[data-pbm="0-2"]'))
    # 1.1101.0: Zifferntasten wechseln das Messmittel, Cursor bleibt im Messfeld
    akt = pg.evaluate("document.activeElement.dataset.pbm")
    pg.keyboard.press("Digit2"); pg.wait_for_timeout(150)
    pruefe("mbx-geraet--an" in pg.get_attribute("[data-mbx='2']", "class") and pg.input_value('[data-pbm="%s"]' % akt) == "", "Taste 2 wählt Gerät 2, tippt nichts ins Feld")
    pg.keyboard.press("Numpad4"); pg.wait_for_timeout(150)
    pruefe("mbx-geraet--an" in pg.get_attribute("[data-mbx='4']", "class") and any("@*N4" in g for g in pg.evaluate("window.__geschrieben")), "Ziffernblock 4 wählt Gerät 4")
    pg.click("[data-mbx='1']"); pg.wait_for_timeout(150)
    pruefe(pg.evaluate("document.activeElement.dataset.pbm") == akt, "Klick aufs Messmittel lässt den Cursor im Messfeld: %s" % pg.evaluate("document.activeElement.dataset.pbm"))
    pg.keyboard.press("5"); pg.wait_for_timeout(100)
    # 1.1107.1: Ziffern sehen aus wie Tastaturtasten (Rahmen), hell und dunkel
    st = pg.evaluate("getComputedStyle(document.querySelector('[data-mbx=\\'2\\'] > b')).borderTopStyle")
    pruefe(st == "solid", "Ziffer als Taste umrandet: " + st)
    pg.locator("#mbx-leiste").screenshot(path="/tmp/mbx-hell.png")
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(100)
    pg.locator("#mbx-leiste").screenshot(path="/tmp/mbx-dunkel.png")
    pg.evaluate("document.body.classList.remove('dunkel')")
    pruefe(pg.input_value('[data-pbm="%s"]' % akt) == "5", "andere Ziffern tippen normal")
    # Leiste am Titel verschieben, Platz bleibt gespeichert
    t = pg.locator("#mbx-leiste .mbx-titel").bounding_box()
    pg.mouse.move(t["x"] + 20, t["y"] + 8); pg.mouse.down(); pg.mouse.move(700, 450, steps=5); pg.mouse.move(720, 460, steps=3); pg.mouse.up(); pg.wait_for_timeout(200)
    lb = pg.locator("#mbx-leiste").bounding_box()
    pruefe(650 < lb["x"] < 720 and 400 < lb["y"] < 460, "Leiste verschoben: %s/%s" % (lb["x"], lb["y"]))
    pruefe('"x":%d' % round(lb["x"]) in (pg.evaluate("localStorage.getItem('messbox_platz')") or ""), "Platz gespeichert: %s" % pg.evaluate("localStorage.getItem('messbox_platz')"))
    pg.mouse.wheel(0, 400); pg.wait_for_timeout(200)
    lb2 = pg.locator("#mbx-leiste").bounding_box()
    pruefe(abs(lb2["y"] - lb["y"]) < 2, "bleibt beim Rollen stehen")
    pg.dblclick("#mbx-leiste .mbx-titel"); pg.wait_for_timeout(200)
    pruefe(pg.evaluate("localStorage.getItem('messbox_platz')") is None, "Doppelklick stellt zurück")
    pruefe(not pf, "keine Seitenfehler: %s" % pf[:2])
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
