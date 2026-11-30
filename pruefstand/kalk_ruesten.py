# Rüsten im Arbeitsgang „Maschine einrichten“ (1.955.0, Wunsch Patrick 28. November 2026):
# Kostenstelle „Maschine rüsten“ wird angelegt, „Rüsten in allen Kalkulationen
# umbauen“ verschiebt Erst-/Folgerüsten samt FGK, der Preis bleibt gleich.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };
TEST.daten.kalk_maschinen = [
  { id: 'm1', name: 'SW-20', sort: 1, daten: { modus: 'hand', fix: '20', var: '5', ruest: '62' } },
  { id: 'm2', name: 'Index', sort: 2, daten: { modus: 'rechnen', anschaffung: '305900', wbf: '1', nd: '10', zins: '6.3', m2: '40', miete: '120', tage: '231', az: '10', laufTag: '16', lohn: '10.27', lohnAnteil: '100', kw: '2.81', strompreis: '0.23', hilfsH: '1.0823', werkzeugH: '2.03', instand: '1.03', ruest: '62' } },
  { id: 'm5', name: 'SB-16 (113)', sort: 2, daten: { modus: 'rechnen', tage: '231', az: '10', laufTag: '16', ruest: '62' } },
  { id: 'm3', name: 'Kontrolle', sort: 3, daten: { modus: 'hand', fix: '0', var: '0', ruest: '64' } },
  { id: 'm4', name: 'WM 508 (401)', sort: 4, daten: { modus: 'rechnen', anschaffung: '305900', wbf: '1', nd: '10', zins: '6.3', m2: '40', miete: '120', tage: '231', az: '10', laufTag: '16', lohn: '10.27', lohnAnteil: '100', kw: '2.81', strompreis: '0.23', hilfsH: '1', werkzeugH: '2', instand: '1', ruest: '82.75' } }];
const ag = (o) => Object.assign({ art: 'intern', te: '0', erst: '0', folge: '0', fgk: '' }, o);
TEST.daten.kalkulationen = [
  { id: 'r1', nr: '20220001', kunde: 'A', artikel: '1', geaendert_am: '2026-01-01T00:00:00Z', daten: { kopf: { kunde: 'A' }, material: {}, preis: { pe: '1', rundung: '0.01', gewinn: '30' },
    staffeln: [{ menge: '1000', lose: '2' }],
    ags: [ag({ bez: 'Maschine einrichten' }), ag({ bez: 'Drehen komplett', masch: 'm2', te: '60', erst: '4', folge: '2', fgk: '56' }), ag({ bez: 'Endkontrolle', masch: 'm3', erst: '0.5', folge: '0.5' })] } },
  { id: 'r2', nr: '20220002', kunde: 'B', artikel: '2', geaendert_am: '2026-01-02T00:00:00Z', daten: { kopf: { kunde: 'B' }, material: {}, preis: { pe: '1', rundung: '0.01', gewinn: '30' },
    staffeln: [{ menge: '500', lose: '1' }, { menge: '2000', lose: '2', ag: { a1: { erst: '6' } } }],
    ags: [ag({ key: 'a1', bez: 'Drehen komplett', masch: 'm2', te: '30', erst: '3', folge: '1', fgk: '56', multi: true })] } },
  { id: 'r3', nr: '20220003', kunde: 'C', artikel: '3', geaendert_am: '2026-01-03T00:00:00Z', daten: { kopf: { kunde: 'C' }, material: {}, preis: { pe: '1', rundung: '0.01', gewinn: '30' },
    staffeln: [{ menge: '100', lose: '1' }],
    ags: [ag({ bez: 'Maschine einrichten' }), ag({ bez: 'Drehen komplett', masch: 'm4', te: '60', erst: '2', folge: '2', fgk: '56' })] } },
  // Gewatec: Platzhalter mit Rüsten, aber ohne Maschine (1.986.1)
  { id: 'r4', nr: '20220004', kunde: 'D', artikel: '4', geaendert_am: '2026-01-04T00:00:00Z', daten: { kopf: { kunde: 'D' }, material: {}, preis: { pe: '1', rundung: '0.01', gewinn: '30' },
    staffeln: [{ menge: '100', lose: '1' }],
    ags: [ag({ key: 'w1', bez: 'Material bereitstellen', erst: '' }), ag({ key: 'w2', bez: 'Maschine einrichten', erst: '5', folge: '' }),
      ag({ key: 'w3', bez: 'Erstteilprüfung', masch: 'm3', erst: '0.5' }), ag({ key: 'w4', bez: 'Drehen komplett', masch: 'm2', te: '50', erst: '5', folge: '', fgk: '56' })] } }];
TEST.daten.erp_artikel = [{ id: 'ea1', art: 'hofer', nr: '10001-0001', idx: '', aktiv: true, daten: {},
  arbeitsplan: [{ pos: 10, bez: 'Material bereitstellen', maschine: '' }, { pos: 20, bez: 'Maschine einrichten', maschine: 'Maschine rüsten', ruest: '5' },
    { pos: 30, bez: 'Erstteilprüfung', maschine: 'Kontrolle' }, { pos: 40, bez: 'Maschine einrichten', maschine: 'Maschine rüsten', ruest: '4' },
    { pos: 50, bez: 'Drehen komplett', maschine: 'Index', te: '50' }] }];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1400, "height": 1000})
    ctx.add_init_script("localStorage.setItem('ht_session', JSON.stringify({ user: { id: 'u1' } }))")
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche"); pg.wait_for_timeout(500)
    st = pg.evaluate("TEST.daten.kalk_maschinen.filter(m => m.name === 'Maschine rüsten')")
    wm = pg.evaluate("TEST.daten.kalk_maschinen.filter(m => m.name.startsWith('Maschine rüsten WM'))")
    pruefe(len(wm) == 1 and wm[0]["daten"]["ruest"] == "82.75" and wm[0]["daten"]["fuer"] == "m4", "eigene Kostenstelle für WM 508 mit 82.75: %s" % wm)
    pruefe(len(st) == 1 and st[0]["daten"]["ruest"] == "62" and st[0]["daten"]["modus"] == "hand", "Kostenstelle Maschine rüsten mit Rüstsatz 62: %s" % st)
    # Preis vorher (Rechnung über die Seite: r1 öffnen)
    pg.fill("#kalk-suche", "20220001"); pg.wait_for_selector("[data-kalk='r1']"); pg.click("[data-kalk='r1']"); pg.wait_for_selector("#kalk-band")
    vorher = pg.locator("#kalk-band .kalk-band__staffel b").all_inner_texts()
    pruefe("Nicht gespeichert" in pg.inner_text("#kalk-stand"), "beim Öffnen umgebaut, als ungespeichert markiert")
    # Knopf Schliessen fragt nach Speichern (1.956.1)
    pg.click("#kalk-schliessen"); pg.wait_for_selector("button:has-text('Nicht speichern')"); pg.click("button:has-text('Nicht speichern')")
    pg.wait_for_selector(".kalk-huelle", state="detached")
    pg.wait_for_selector("#kalk-ruest-umbauen")
    pruefe(len(pg.evaluate("TEST.daten.kalk_maschinen.filter(m => m.name.startsWith('Maschine rüsten'))")) == 2, "Kostenstellen nur einmal angelegt")
    pg.click("#kalk-ruest-umbauen"); pg.wait_for_selector(".dialog-huelle [data-ja]"); pg.click(".dialog-huelle [data-ja]")
    pg.wait_for_function("!document.querySelector('#kalk-ruest-umbauen')", timeout=15000)
    k = {x["id"]: x["daten"] for x in pg.evaluate("TEST.daten.kalkulationen")}
    sid = st[0]["id"] if st else None
    a1 = k["r1"]["ags"]
    pruefe([x["bez"] for x in a1] == ["Maschine einrichten", "Drehen komplett", "Endkontrolle"], "r1 nutzt das leere Einrichten: %s" % [x["bez"] for x in a1])
    pruefe(a1[0]["masch"] == sid and a1[0]["erst"] == "4" and a1[0]["folge"] == "2" and a1[0]["fgk"] == "56", "r1 Einrichten: %s" % a1[0])
    pruefe(a1[1]["erst"] == "0" and a1[1]["folge"] == "0" and a1[1]["fgk"] == "56", "r1 Drehen ohne Rüsten, FGK bleibt")
    pruefe(a1[2]["erst"] == "0.5", "Kontrolle behält ihr Rüsten")
    a2 = k["r2"]["ags"]
    pruefe(len(a2) == 2 and a2[0]["bez"] == "Maschine einrichten" and a2[0].get("multi") and a2[0]["erst"] == "3", "r2 neues Einrichten davor: %s" % a2)
    s2 = k["r2"]["staffeln"][1]["ag"]
    a3 = k["r3"]["ags"]
    pruefe(wm and a3[0]["masch"] == wm[0]["id"] and a3[0]["erst"] == "2", "r3 Einrichten mit Kostenstelle WM 508: %s" % a3[0])
    a4 = k["r4"]["ags"]
    pruefe([x["bez"] for x in a4] == ["Material bereitstellen", "Maschine einrichten", "Erstteilprüfung", "Drehen komplett"], "r4 kein doppeltes Einrichten: %s" % [x["bez"] for x in a4])
    pruefe(a4[1]["masch"] == sid and a4[1]["erst"] == "5" and a4[3]["erst"] == "0", "r4 Einrichten mit Rüsten der Maschine: %s" % a4[1])
    ap = pg.evaluate("TEST.daten.erp_artikel[0].arbeitsplan")
    pruefe([x["bez"] for x in ap] == ["Material bereitstellen", "Maschine einrichten", "Erstteilprüfung", "Drehen komplett"] and ap[1]["ruest"] == "4" and ap[3]["pos"] == 40,
      "ERP-Arbeitsplan bereinigt: %s" % [(x["pos"], x["bez"], x.get("ruest")) for x in ap])
    pruefe(s2.get(a2[0]["key"], {}).get("erst") == "6" and "erst" not in s2.get("a1", {}), "Erstrüsten je Staffel wandert mit: %s" % s2)
    # Preis nach dem Umbau gleich
    pg.fill("#kalk-suche", "20220001"); pg.wait_for_selector("[data-kalk='r1']"); pg.click("[data-kalk='r1']"); pg.wait_for_selector("#kalk-band")
    nachher = pg.locator("#kalk-band .kalk-band__staffel b").all_inner_texts()
    pruefe(vorher == nachher and "Nicht gespeichert" not in pg.inner_text("#kalk-stand"), "Preis gleich: %s / %s" % (vorher, nachher))
    # Drehen auf die WM 508 stellen: Einrichten folgt mit seiner Kostenstelle
    pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_selector("#kalk-ags")
    pg.click("[data-ag-auf='1']"); pg.select_option("#kalk-ag-m-1", "m4"); pg.wait_for_timeout(300)
    pg.click("[data-ag-auf='0']"); pg.wait_for_timeout(300)
    pruefe("WM 508" in pg.inner_text("#kalk-ag-stelle-0") and "82.75" in pg.inner_text("#kalk-ag-stelle-0"), "Einrichten folgt der Maschine: %s" % pg.inner_text("#kalk-ag-stelle-0"))
    pg.select_option("#kalk-ag-m-1", "m2"); pg.wait_for_timeout(300)
    pruefe("WM 508" not in pg.inner_text("#kalk-ag-stelle-0"), "zurück auf Standard")
    # Neue Kalkulation: Einrichten mit Standard-Rüstzeit 5 h (1.955.1)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    if pg.locator("button:has-text('Nicht speichern')").count(): pg.click("button:has-text('Nicht speichern')")
    pg.wait_for_selector(".kalk-huelle", state="detached")
    pg.click("#kalk-neu"); pg.wait_for_selector("#kalk-kunde"); pg.wait_for_timeout(500)
    neu = [x for x in pg.evaluate("TEST.daten.kalkulationen") if x["id"] not in ("r1", "r2", "r3", "r4")]
    e = [a for a in (neu[0]["daten"]["ags"] if neu else []) if a["bez"] == "Maschine einrichten"]
    pruefe(len(e) == 1 and e[0]["erst"] == "5" and e[0]["folge"] == "5" and e[0]["masch"] == sid and e[0]["fgk"] == "56", "neue Kalkulation: Einrichten 5 h: %s" % e)
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
