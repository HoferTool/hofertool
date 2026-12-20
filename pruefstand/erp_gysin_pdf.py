# Gysin-Bestellung als PDF (1.1311.0, Patrick 20. Dezember 2026): nie Rahmen, eine oder mehrere schon
# terminierte Fälligkeiten, Index steht ohne Titel hinter der Zeichnungsnummer („Zeichnung Nr.: 50999999/02“).
# Erfundene Daten, selbst gebautes PDF im Aufbau der Gysin-Bestellung.
# ECHT_PDF=/pfad/a.pdf liest zusätzlich echte PDFs (nur lokal, nie ins Repository).
import time, io, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def pdf(nr, index, termine):
    b = io.BytesIO(); c = canvas.Canvas(b)
    def t(x, y, s): c.drawString(x, y, s)
    t(200, 820, "@@DokumentenID:%s;99999999-01-01@@" % nr); t(200, 808, "@@IDGysin:5009999-R1@@")
    t(40, 740, "Bestellung Nr. " + nr)
    t(40, 720, "Lieferant"); t(120, 720, "99999"); t(300, 720, "CH - 4452 Itingen, 10.12.2026")
    t(300, 705, "Unsere Referenz"); t(400, 705, "Fritz Muster/XY")
    t(40, 640, "Pos Artikelbezeichnung"); t(300, 640, "Einheit"); t(350, 640, "Mge EP Brutto"); t(450, 640, "EP Netto"); t(520, 640, "Betrag CHF")
    menge = sum(m for _, m in termine)
    t(40, 620, "10"); t(60, 620, "Ritzel Probe aus 1.0000"); t(300, 620, "Stk"); t(350, 620, "%d" % menge); t(390, 620, "2.50")
    t(450, 620, "2.50"); t(520, 620, "{:,.2f}".format(menge * 2.5).replace(",", "'"))
    t(60, 605, "ID-Gysin:"); t(130, 605, "5009999")
    t(60, 590, "WA-Nr."); t(130, 590, "99999999-01-01")
    t(60, 575, "Zeichnung Nr.: 50999999/" + index)
    y = 560
    for d, m in termine:
        t(60, y, "Termin : %s %d Stk -0 / +10" % (d, m)); y -= 15
    t(40, 480, "*** Bitte bei allen Positionen die Chargennummer bekannt geben. ***")
    t(40, 460, "Total MwSt. 8.10% auf 1.00"); t(40, 300, "GYSIN AG")
    c.save(); return b.getvalue()

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '19999', name: 'Gysin Probe AG', aktiv: true, daten: {} },
  { id: 'k2', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '19999-0999', idx: '02', bezeichnung: 'Ritzel Probe', zeichnung: '50999999', einheit: 'Stk', aktiv: true, arbeitsplan: [],
  daten: { ident: '50999999', gewatec: { IdentNr: 'ID 5009999' } } }];
TEST.daten.erp_belege = [{ id: 'au1', typ: 'auftrag', nr: '2026005001', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-05-04', daten: { ihre_nr: '65999001' } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 300, einheit: 'Stk', preis: 2.5, termin: '2026-09-01', daten: { pe: 1, idx: '02' } }];
TEST.daten.erp_beleg_dateien = [];
"""

def werte(pg):
    return pg.evaluate("() => [...document.querySelectorAll('[data-erp-beleg] input')].map(i => i.value)")
def ablegen(pg, name, daten):
    pg.set_input_files("[data-abruf-datei]", files=[{"name": name, "mimeType": "application/pdf", "buffer": daten}])

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(600)

    # 1. Zwei terminierte Fälligkeiten, Index 02 ohne Titel
    ablegen(pg, "65999007.pdf", pdf("65999007", "02", [("29.01.2027", 300), ("26.03.2027", 200)]))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Einzelbestellung 65999007" in t, "als Einzelbestellung erkannt")
    pruefe(pg.locator("[data-erp-einzel-gefunden='']").count() == 1 and "19999-0999" in t, "Artikel über ID-Gysin/Zeichnung gefunden")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='gleich']").count() == 1 and "PDF 02" in t, "Index-Check 02 gleich")
    pruefe("Gysin Probe AG" in t and "Fritz Muster/XY" in t, "Kunde und Ihr Zeichen")
    pruefe(pg.locator("[data-erp-einzel-termine] li").count() == 2, "zwei Fälligkeiten gezeigt")
    pruefe("2026005001" in t, "früherer Auftrag in der Liste")
    pg.screenshot(path="/tmp/gysin-fenster.png")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    w = werte(pg)
    pruefe("65999007" in w and "Fritz Muster/XY" in w and "2026-12-10" in w, "Kopf: Ihre Bestellung, Ihr Zeichen, Bestelldatum (%s)" % w[:8])
    pg.screenshot(path="/tmp/gysin-auftrag.png")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === '65999007')")
    pruefe(neu and neu.get("art") == "einzel" and neu.get("partner_id") == "k1", "Einzelauftrag für Gysin gespeichert")
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.find(p => p.beleg_id === id)", neu["id"] if neu else "")
    ab = ((pos or {}).get("daten") or {}).get("abrufe") or []
    pruefe(pos and pos["menge"] == 500 and pos["preis"] == 2.5 and pos["artikel_id"] == "a1", "Position 500 Stk, 2.50")
    pruefe([(x.get("termin"), x.get("menge")) for x in ab] == [("2027-01-29", 300), ("2027-03-26", 200)], "Lieferplan mit zwei Fälligkeiten (%s)" % ab)
    pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(500)

    # 2. Anderer Index (03): Index-Check anders
    ablegen(pg, "65999008.pdf", pdf("65999008", "03", [("12.02.2027", 400)]))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='anders']").count() == 1, "Index-Check anders (03 gegen 02)")
    pruefe("12.02.2027" in t and pg.locator("[data-erp-einzel-termine]").count() == 0, "eine Fälligkeit als Liefertermin")
    pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)

    for pfad in [x for x in os.environ.get("ECHT_PDF", "").split(",") if x]:
        ablegen(pg, os.path.basename(pfad), open(pfad, "rb").read())
        pg.wait_for_selector("[data-erp-einzel]", timeout=60000); pg.wait_for_timeout(500)
        print("ECHT", pfad, "|", pg.inner_text("[data-erp-einzel]").replace("\n", " | ")[:700])
        pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
