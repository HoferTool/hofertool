# Prüfberichte im dunklen Modus (1.1100.1, Patrick 6. Dezember 2026: „sind
# manche Sachen immer noch nicht lesbar wegen Darkmode, z. B. Visum anwählen“).
# Geht Übersicht, AQL mit Messbox, Erstteil, Abschliessen mit Visum, Keyence-
# Leiste und Stammdaten durch und misst Schrift (auch Felder und die Einträge
# der Auswahllisten) gegen ihre Fläche. Nur erfundene Daten.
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

MESSEN = open(__import__('os').path.join(__import__('os').path.dirname(__file__), 'kontrast_messen.js')).read()
gefunden = {}
def messen(pg, wo, bild=None):
    pg.wait_for_timeout(700)
    for x in pg.evaluate(MESSEN):
        gefunden.setdefault(x["cls"], (wo, x["k"], x["t"]))
    if bild: pg.screenshot(path=bild, full_page=True)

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
    pg.evaluate("document.body.classList.add('dunkel')")
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
        TEST.daten.pruefmittel = [{ id: 'pmx', nr: 'PM-9', bezeichnung: 'Grenzlehrdorn', mass: '5.45 / 5.55', ort_art: 'schrank', status: 'aktiv' }];
        TEST.rpc.pruefmittel_pruefstand_lesen = () => [{ id: 'pmx', intervall_monate: 12, letzte_pruefung: '2024-01-01' }];
        TEST.rpc.pruefmittel_suchen_lesen = () => TEST.daten.pruefmittel;
        TEST.rpc.pruefmittel_schrank_lesen = () => TEST.daten.pruefmittel;
        const m = (TEST.daten.machines || [])[0], m2 = (TEST.daten.machines || [])[1] || m;
        TEST.daten.erp_artikel = [{ id: 'ea1', art: 'hofer', nr: '99999-0001', daten: { vorschriften: { pruef: 'Materialattest\\nAQL 0.65 Red.' } } }];
        TEST.daten.jobs.push({ id: 'jpb1', job_number: '99999-0001', fa_nr: '2026000111', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 800, machine_id: m && m.id, material_bez: 'X10CrNiS18-9 rd 011 mm h8', material_dm: 11 },
                             { id: 'jpb3', job_number: '99999-0001', fa_nr: '2026000222', plan_status: 'ruesten', planned_from: '2026-11-25', target_quantity: 300, machine_id: m2 && m2.id }); }""", STAMM)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
    messen(pg, "Übersicht leer")
    suche(pg); messen(pg, "Übersicht", "/tmp/dk/b_uebersicht.png")
    # AQL mit Startkasten und Messbox
    pg.click("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jpb1]"); pg.wait_for_timeout(1200)
    if pg.locator(".dialog-huelle").count(): messen(pg, "AQL Rückfrage", "/tmp/dk/b_aql_frage.png")
    if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
    pg.wait_for_selector("#pb-aql-wahl"); messen(pg, "AQL Start", "/tmp/dk/b_aql_start.png")
    pg.click("#pb-aql-fertig"); pg.wait_for_selector("#pb-aql-messdaten")
    pg.click("#mbx-verbinden"); pg.wait_for_selector("#mbx-messen", timeout=3000)
    pg.locator('[data-pbm="0-0"]').click(); pg.evaluate("__senden('V2:#mm#######+00012.050000\\r\\n')"); pg.wait_for_timeout(200)
    pg.evaluate("__senden('N12:E1\\r\\n')")
    messen(pg, "AQL Messdaten", "/tmp/dk/b_aql_mess.png")
    # Keyence-Leiste
    if pg.locator("#pb-keyence-anfuegen").count():
        pg.click("#pb-keyence-anfuegen"); pg.wait_for_timeout(800); messen(pg, "Keyence", "/tmp/dk/b_keyence.png")
        if pg.locator("#pb-keyence-seite-zu").count(): pg.click("#pb-keyence-seite-zu")
    # Abschliessen mit Visum
    if pg.locator("input[name=pb-entscheid]").count(): pg.locator("input[name=pb-entscheid]").first.check()
    pg.click("#pb-abschliessen"); pg.wait_for_timeout(800)
    for _ in range(3):
        if pg.locator("#pb-sig").count(): break
        if pg.locator(".dialog-huelle").count():
            messen(pg, "Abschluss Rückfrage", "/tmp/dk/b_abschluss_frage.png")
            pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
    if pg.locator("#pb-sig").count():
        messen(pg, "Visum leer", "/tmp/dk/b_sig_leer.png")
        pg.select_option("#pb-sig-visum", "Ramona"); messen(pg, "Visum gewählt", "/tmp/dk/b_sig.png")
        pg.locator("button:has-text('Abbrechen'):visible").last.click(); pg.wait_for_timeout(600)
    else: gefunden["KEIN Unterschrift-Fenster"] = ("Abschluss", 0, "")
    # Erstteil (Rüsten): Checkliste und Blatt
    pg.locator("button:has-text('← Prüfberichte')").click(); pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(600); suche(pg)
    pg.click("[data-pbtodo=erstteil] [data-pbtodoauftrag=jpb3]"); pg.wait_for_timeout(1200)
    messen(pg, "Erstteil Checkliste", "/tmp/dk/b_check.png")
    # Masse-Blatt der Stammdaten (Anpassen) als weisses A4-Blatt
    if pg.locator("#pb-check-anpassen").count():
        pg.click("#pb-check-anpassen"); pg.wait_for_selector("[data-pstblatt] [data-pstseite]", timeout=8000)
        pg.locator("[data-pstblatt] tbody tr").nth(1).locator("td").first.click(); pg.wait_for_timeout(300)
        messen(pg, "Masse-Blatt", "/tmp/dk/b_masse.png")
        pg.click("#pst-blatt-zu"); pg.wait_for_timeout(300)
        if pg.locator(".dialog-huelle button:has-text('Trotzdem schliessen')").count(): pg.locator(".dialog-huelle button:has-text('Trotzdem schliessen')").click()
        pg.wait_for_selector("[data-pbcheckliste]", timeout=8000); pg.wait_for_timeout(400)
    for c in pg.locator("[data-pbcheck]").all(): c.check()
    if pg.locator("#pb-check-quittieren").count(): pg.click("#pb-check-quittieren"); pg.wait_for_selector("#pb-blatt")
    messen(pg, "Erstteil Blatt", "/tmp/dk/b_erstteil.png")
    # Stammdaten
    k = pg.locator("button:has-text('Stammdaten'):visible, button:has-text('Vorlage'):visible")
    if k.count(): k.first.click(); pg.wait_for_timeout(1500); messen(pg, "Stammdaten/Vorlage", "/tmp/dk/b_stamm.png")
    pruefe(not pf, "keine Seitenfehler: %s" % pf[:2])
    br.close()
# Leuchtschrift auf der Werkstofffarbe und Ladeanzeige sind gewollt
GEWOLLT = ("boot",)
for cls, (wo, k, t) in sorted(gefunden.items()):
    print(f"     {k:5} {wo:20} {cls[:90]} | {t}")
    if not any(g in cls for g in GEWOLLT): pruefe(False, f"lesbar: {cls[:70]} ({wo})")
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
