# Faulhaber-Einzelbestellung (45… ohne Kontrakt) und Mengenkontrakt (46…) als neuer Auftrag (1.1304.0,
# Patrick 18. Dezember 2026). Erfundene Daten, selbst gebaute PDFs im Aufbau der SAP-Bestellung.
# ECHT_PDF=/pfad/a.pdf,/pfad/b.pdf liest zusätzlich echte PDFs (nur lokal, nie ins Repository).
import time, io, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def pdf(nr, index, kontrakt=False, zeichnung_idx=None):
    b = io.BytesIO(); c = canvas.Canvas(b)
    def t(x, y, s): c.drawString(x, y, s)
    t(300, 800, "Mengenkontrakt" if kontrakt else "Bestellung"); t(60, 780, "MUSTER SA, 9999 Musterhausen")
    t(300, 760, "Bestellnummer"); t(460, 760, nr)
    t(60, 745, "Hofer & Co"); t(300, 745, "Datum"); t(460, 745, "14.12.2026")
    t(300, 730, "Ansprechpartner/in"); t(460, 730, "Planning 1" if kontrakt else "Mr. Muster")
    t(300, 715, "eMail"); t(420, 715, "XY.POB@muster.ch" if kontrakt else "Fritz.Muster@muster.ch")
    if kontrakt: t(300, 700, "Laufzeitende"); t(460, 700, "31.12.2027")
    else: t(300, 700, "Liefertermin"); t(460, 700, "04.03.2027")
    t(40, 600, "Pos."); t(80, 600, "Material"); t(180, 600, "Bezeichnung"); t(280, 600, "Menge EH"); t(380, 600, "Preis Wäh Preis pro"); t(500, 600, "Wert in CHF")
    t(40, 580, "00010"); t(80, 580, "416.9999.06"); t(200, 580, "FLANSCH TEST")
    t(240, 565, "500 ST"); t(340, 565, "656,00 CHF"); t(420, 565, "100 ST"); t(520, 565, "3.280,00")
    t(80, 550, "Anlage: Zeichnungsnummer 416.9999.06 " + ("INDEX " if kontrakt else "Index ") + index)
    t(80, 480, "Gesamtnettowert ohne Mwst"); t(500, 480, "3.280,00")
    if zeichnung_idx:
        # Beigelegte Zeichnung als eigene Seite mit Schriftfeld
        c.showPage(); t = lambda x, y, s: c.drawString(x, y, s)
        t(300, 120, "General tol."); t(400, 120, "Material specification")
        t(300, 100, "All dimensions in mm"); t(400, 100, "Drawing number"); t(500, 100, "Index")
        t(400, 85, "416.9999.00"); t(500, 85, zeichnung_idx)
    c.save(); return b.getvalue()

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0999', idx: 'A', bezeichnung: 'Flansch Probe', zeichnung: '416.9999.06', einheit: 'Stk', aktiv: true, arbeitsplan: [],
  daten: { ident: '416.9999.06' } }];
TEST.daten.erp_belege = [{ id: 'au1', typ: 'auftrag', nr: '2026005001', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-05-04', daten: { ihre_nr: '4501000111' } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 300, einheit: 'Stk', preis: 6.4, termin: '2026-09-01', daten: { pe: 1, idx: 'A' } }];
TEST.daten.erp_beleg_dateien = [];
TEST.daten.hoco_parts = [{ hoco_nr: '10007-0999', index_nr: 'B', zeichnung_url: 'data:image/png;base64,iVBORw0KGgo=' }];
TEST.daten.kalkulationen = [{ id: 'kk1', nr: '2026000042', kunde: 'Muster SA', artikel: '10007-0999 Flansch', geaendert_am: '2026-11-02T08:00:00Z', vorschau: {} }];
"""

def werte(pg):
    return pg.evaluate("() => [...document.querySelectorAll('[data-erp-beleg] input')].map(i => i.value)")

def ablegen(pg, name, daten):
    pg.set_input_files("[data-abruf-datei]", files=[{"name": name, "mimeType": "application/pdf", "buffer": daten}])

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    # ECHT_ARTIKEL=nr:ident:idx legt passende Artikel nur für diesen Lauf an (echte PDFs, nur lokal)
    for e in [x for x in os.environ.get("ECHT_ARTIKEL", "").split(",") if x]:
        nr, ident, idx = e.split(":")
        SAAT += "TEST.daten.erp_artikel.push({ id: 'e%s', art: 'hofer', nr: '%s', idx: '%s', bezeichnung: 'Echt', zeichnung: '%s', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '%s' } });\n" % (nr, nr, idx, ident, ident)
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(600)

    # 1. Einzelbestellung: Fenster mit Artikel, Index-Check, früheren Aufträgen
    ablegen(pg, "PO_4501999989.pdf", pdf("4501999989", "A"))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe(pg.locator("[data-erp-einzel-gefunden='']").count() == 1 and "10007-0999" in t, "Artikel gefunden")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='gleich']").count() == 1, "Index-Check gleich")
    pruefe("2026005001" in t, "früherer Auftrag in der Liste")
    pruefe("Mr. Muster" in t, "Ihr Zeichen = Ansprechpartner/in")
    pruefe(pg.locator("[data-erp-einzel-zindex='anders']").count() == 1, "Warnung: Zeichnung im ERP Index B, Artikel A")
    pruefe("6.56 pro Stk" in t and "Preis: letzter Auftrag" in t, "Preis pro Stk und Hinweis auf anderen Preis")
    pruefe("2026000042" in pg.inner_text("[data-erp-einzel-kalk]") if pg.locator("[data-erp-einzel-kalk]").count() else False, "Kalkulation zum Artikel in der Liste")
    pg.screenshot(path="/tmp/einzel-fenster.png")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    w = werte(pg)
    pruefe("4501999989" in w and "Mr. Muster" in w and "2026-12-14" in w, "Kopf: Ihre Bestellung, Ihr Zeichen, Bestelldatum (%s)" % w[:8])
    pruefe("2027-03-04" in w and "500" in w and "6.56" in w, "Fälligkeit 04.03.2027, 500 Stk, Preis 6.56")
    pruefe(pg.locator("[data-erp-speichern]").count() == 1, "neuer Auftrag offen im Bearbeiten")
    pg.screenshot(path="/tmp/einzel-auftrag.png")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === '4501999989')")
    pruefe(neu and neu.get("art") == "einzel" and neu["daten"].get("zeichen") == "Mr. Muster" and neu["daten"].get("ihre_datum") == "2026-12-14", "Einzelauftrag gespeichert")
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.find(p => p.beleg_id === id)", neu["id"] if neu else "")
    pruefe(pos and pos["menge"] == 500 and pos["preis"] == 6.56 and pos["termin"] == "2027-03-04" and pos["artikel_id"] == "a1", "Position 500 Stk, 6.56, 04.03.2027")
    pg.wait_for_timeout(800)
    pruefe(pg.evaluate("(id) => TEST.daten.erp_beleg_dateien.filter(x => x.beleg_id === id).length", neu["id"] if neu else "") == 1, "PDF beim neuen Auftrag abgelegt")
    pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(500)

    # 2. Gleiche Bestellung nochmals: Warnung „steht schon in Auftrag …“
    ablegen(pg, "PO_4501999989.pdf", pdf("4501999989", "B"))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-erp-einzel-schon]").count() == 1, "Warnung: Bestellung schon erfasst")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='anders']").count() == 1, "Index-Check anders (B gegen A)")
    pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)

    # 3. Mengenkontrakt 46…: Rahmenauftrag, ganze Menge auf Abruf
    ablegen(pg, "Einkaufskontrakt_4600099270.pdf", pdf("4600099270", "A", kontrakt=True))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Mengenkontrakt" in t and "Rahmenauftrag erstellen" in t and "31.12.2027" in t, "Kontrakt erkannt mit Laufzeit")
    pruefe("Planning 1" in t, "Ihr Zeichen beim Kontrakt: Planning 1")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-erp-beleg] [data-erp-lp-abruf]").count() >= 1, "Lieferplan: auf Abruf")
    pg.screenshot(path="/tmp/kontrakt-auftrag.png")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === '4600099270')")
    pruefe(neu and neu.get("art") == "rahmen", "Rahmenauftrag gespeichert")
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.find(p => p.beleg_id === id)", neu["id"] if neu else "")
    ab = ((pos or {}).get("daten") or {}).get("abrufe") or []
    pruefe(len(ab) == 1 and ab[0].get("abruf") and ab[0].get("menge") == 500 and ab[0].get("bis") == "2027-12-31", "ganze Menge auf Abruf bis 31.12.2027 (%s)" % ab)
    pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(500)

    # 3b. Zeichnung im PDF: Index aus der Zeichnung zählt vor dem der Bestellung (1.1305.5)
    ablegen(pg, "PO_4501999966.pdf", pdf("4501999966", "A", zeichnung_idx="C"))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(400)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='anders']").count() == 1 and "aus Zeichnung" in t and "PDF C" in t, "Index aus der Zeichnung (C) statt Bestellung (A): " + t.replace("\n", " | ")[:160])
    pruefe("Zeichnung: PDF" not in t, "keine Zeichnungs-Warnung mehr")
    pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)

    # 4. Korb an, Datei irgendwo über der Seite: kein Korb, Feld leuchtet, Loslassen daneben geht ins Feld (1.1305.1)
    import base64
    b64 = base64.b64encode(pdf("4501999977", "A")).decode()
    pg.evaluate("() => { window.TEST.korb = true; }")
    r = pg.evaluate("""(b64) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const dt = new DataTransfer(); dt.items.add(new File([bytes], 'PO_4501999977.pdf', { type: 'application/pdf' }));
      const el = document.querySelector('[data-erp-liste], table') || document.body;
      const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 700, clientY: 600 };
      const ziel = document.elementFromPoint(700, 600) || document.body;
      ziel.dispatchEvent(new DragEvent('dragenter', o)); ziel.dispatchEvent(new DragEvent('dragover', o));
      const korb = !!document.querySelector('.dz-korb.dz-an, .dz-ball.dz-an, .dz-an');
      const bereit = !!document.querySelector('[data-abruf-ablage].dz-feld-bereit');
      ziel.dispatchEvent(new DragEvent('drop', o));
      return { korb, bereit };
    }""", b64)
    pruefe(not r["korb"], "kein Basketball-Korb, solange das Feld frei ist")
    pruefe(r["bereit"], "Feld leuchtet schon beim Hereinziehen")
    pg.wait_for_timeout(2500)
    pruefe(pg.locator("[data-erp-einzel='4501999977']").count() == 1, "Loslassen neben dem Feld öffnet trotzdem das Fenster")
    pruefe("Daneben" not in pg.inner_text("body"), "kein „Daneben!“")
    if pg.locator("[data-erp-einzel]").count(): pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)

    # Echte PDFs (nur lokal): lesen und Fenster zeigen
    for pfad in [x for x in os.environ.get("ECHT_PDF", "").split(",") if x]:
        ablegen(pg, os.path.basename(pfad), open(pfad, "rb").read())
        pg.wait_for_selector("[data-erp-einzel]", timeout=120000); pg.wait_for_timeout(500)
        print("ECHT", pfad, "|", pg.inner_text("[data-erp-einzel]").replace("\n", " | ")[:900])
        pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
