# Arbeitsgänge in der Kalkulation am Griff umsortieren, auch im eigenen
# Browserfenster, in dem die Kalkulation seit 1.886.0 aufgeht (1.1139.0, Patrick 9. Dezember 2026:
# „in der kalkulation können die arbeitsgänge nicht verschoben werden“)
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
  { id: 'r4', nr: '20220004', kunde: 'D', artikel: '4', geaendert_am: '2026-01-04T00:00:00Z', daten: { kopf: { kunde: 'D' }, material: {}, preis: { pe: '100', rundung: '0.01', gewinn: '30' },
    staffeln: [{ menge: '100', lose: '1' }],
    ags: [ag({ key: 'w1', bez: 'Material bereitstellen', erst: '' }), ag({ key: 'w2', bez: 'Maschine einrichten', erst: '5', folge: '' }),
      ag({ key: 'w3', bez: 'Erstteilprüfung', masch: 'm3', erst: '0.5' }), ag({ key: 'w4', bez: 'Drehen komplett', masch: 'm2', te: '50', erst: '5', folge: '', fgk: '56', werkz: '0.05' }),
      ag({ key: 'w5', bez: 'Waschen fettfrei', masch: 'm3', erst: '2', folge: '' })] } }];
TEST.eigenesFenster = true;
TEST.daten.erp_artikel = [{ id: 'ea1', art: 'hofer', nr: '10001-0001', idx: '', aktiv: true, daten: {},
  arbeitsplan: [{ pos: 10, bez: 'Material bereitstellen', maschine: '' }, { pos: 20, bez: 'Maschine einrichten', maschine: 'Maschine rüsten', ruest: '5' },
    { pos: 30, bez: 'Erstteilprüfung', maschine: 'Kontrolle' }, { pos: 40, bez: 'Maschine einrichten', maschine: 'Maschine rüsten', ruest: '4' },
    { pos: 50, bez: 'Drehen komplett', maschine: 'Index', te: '50' }] }];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for vp in [{"width": 1400, "height": 1000}, {"width": 1024, "height": 768}]:
        ctx = br.new_context(viewport=vp)
        ctx.add_init_script("localStorage.setItem('ht_session', JSON.stringify({ user: { id: 'u1' } }))")
        pg = ctx.new_page()
        pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche"); pg.wait_for_timeout(500)
        pg.fill("#kalk-suche", "20220004"); pg.wait_for_selector("[data-kalk='r4']")
        with pg.expect_popup() as po: pg.click("[data-kalk='r4']")
        hp = pg; pg = po.value; pg.wait_for_selector("#kalk-band"); pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_selector("#kalk-ags")
        pg.wait_for_timeout(500)
        bez = lambda: pg.eval_on_selector_all("#kalk-ags .kalk-ag__bez", "l => l.map(x => x.value)")
        vor = bez()
        g = pg.locator("#kalk-ags [data-griff]").first
        pruefe(g.count() == 1 and g.is_visible(), "Griff sichtbar (%s)" % vp["width"])
        b = g.bounding_box()
        ziel = pg.locator("#kalk-ags .ziehliste__zeile").nth(2).bounding_box()
        print("Griff", b, "Ziel", ziel)
        el = pg.evaluate("(() => { const r = document.querySelector('#kalk-ags [data-griff]').getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width/2, r.y + r.height/2); return e ? e.outerHTML.slice(0, 120) : null; })()")
        print("Oben liegt:", el)
        pg.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2); pg.mouse.down()
        for s in range(1, 11):
            pg.mouse.move(b["x"] + b["width"] / 2, b["y"] + b["height"] / 2 + (ziel["y"] + ziel["height"] / 2 - b["y"] - b["height"] / 2 + 5) * s / 10)
            pg.wait_for_timeout(20)
        pg.mouse.up(); pg.wait_for_timeout(600)
        nach = bez()
        pruefe(nach == vor[1:3] + [vor[0]] + vor[3:], "Arbeitsgang 1 nach Platz 3 gezogen: %s -> %s" % (vor, nach))
        # Material bereitstellen (jetzt AG 30) nur mit Kommentar, Einrichten ohne Satz fix/var fest
        pg.click("[data-ag-auf='2']"); pg.click("[data-ag-auf='0']"); pg.wait_for_timeout(300)
        pruefe(pg.locator("#kalk-ag-kom-2").count() == 1 and pg.locator("#kalk-ag-te-2, #kalk-ag-m-2, #kalk-ag-fgk-2").count() == 0, "Material bereitstellen nur mit Kommentar")
        pg.fill("#kalk-ag-kom-2", "Stangen 3 m")
        pruefe(pg.locator("#kalk-ag-sf-0, #kalk-ag-sv-0").count() == 0 and pg.locator("#kalk-ag-sr-0").count() == 1, "Maschine einrichten ohne Satz fix/var fest, Rüstsatz bleibt")
        # Erstteilprüfung (jetzt AG 20): nur sechs Felder, Werkzeugverschleiss heisst „Aufwand pro Einheit“
        pg.click("[data-ag-auf='1']"); pg.wait_for_timeout(300)
        ids = pg.eval_on_selector_all("[data-ag='1'] .kalk-reihe input, [data-ag='1'] .kalk-reihe select", "l => l.map(x => x.id)")
        pruefe(ids == ["kalk-ag-er-1", "kalk-ag-fr-1", "kalk-ag-fgk-1", "kalk-ag-wz-1", "kalk-ag-fgkp-1", "kalk-ag-sr-1", "kalk-ag-multi-1"], "Erstteilprüfung nur sechs Felder: %s" % ids)
        pruefe("Aufwand pro Einheit" in pg.inner_text("[data-ag='1'] .kalk-reihe"), "Aufwand pro Einheit statt Werkzeugverschleiss")
        pg.click("[data-ag-auf='4']"); pg.wait_for_timeout(300)
        ids = pg.eval_on_selector_all("[data-ag='4'] .kalk-reihe input", "l => l.map(x => x.id)")
        t = pg.inner_text("[data-ag='4'] .kalk-reihe")
        pruefe(ids == ["kalk-ag-er-4", "kalk-ag-multi-4"] and "Anzahl Waschchargen" in t and "Eine Charge kostet 64.00 CHF" in t, "Waschen nur Anzahl Waschchargen: %s / %s" % (ids, t.replace(chr(10), " ")))
        pg.check("#kalk-ag-multi-4"); pg.wait_for_timeout(300)
        t = pg.inner_text("[data-ag='4'] .kalk-jestaffel")
        pruefe(pg.locator("#kalk-ag-s0-erst-4").count() == 1 and "Anzahl Waschchargen" in t and "Auslastung" not in t, "Waschen multimaschinell: Chargen je Staffel: %s" % t.replace(chr(10), " ")[:200])
        # Pro 100 Stk: Werkzeugverschleiss 0.05 CHF/Stk steht als 5 CHF/100 Stk, Eingabe 7 speichert 0.07 je Stk
        pg.click("[data-ag-auf='3']"); pg.wait_for_timeout(300)
        wz = pg.locator("#kalk-ag-wz-3")
        lab = pg.inner_text("label:has(#kalk-ag-wz-3)")
        pruefe(wz.input_value() == "5" and "100 Stk" in lab, "Werkzeugverschleiss je 100 Stk: %s / %s" % (wz.input_value(), lab.replace(chr(10), " ")))
        wz.fill("7"); pg.wait_for_timeout(200); pg.locator("#kalk-ag-wz-3").blur(); pg.wait_for_timeout(200)
        pruefe(wz.input_value() == "7", "Eingabe 7 bleibt 7: %s" % wz.input_value())
        lab1 = pg.inner_text("label:has(#kalk-ag-wz-1)")
        pruefe("Aufwand pro Einheit" in lab1 and "100 Stk" in lab1, "Aufwand pro Einheit je 100 Stk: %s" % lab1.replace(chr(10), " "))
        pg = hp; pruefe(not pf, "keine Seitenfehler: %s" % pf)
        pruefe(len(ctx.pages) == 2, 'Kalkulation im eigenen Browserfenster'); ctx.close()
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")

