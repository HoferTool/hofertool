# Christ & Heiri-Bestellung als PDF (1.1313.0, Patrick 20. Dezember 2026: „und auch christ und heiri … in der
# regel nur einzelbestellungen, aber auch evtl. mit mehreren fälligkeiten“).
# Erfundene Daten, selbst gebautes PDF im Aufbau der Christ-&-Heiri-Bestellung.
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

def pdf(nr, idx2, termine2):
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(842, 842))
    def t(x, y, s): c.drawString(x, y, s)
    t(400, 820, "CHRIST & HEIRI AG I PROBEWEG 1 I 9999 MUSTERDORF I SCHWEIZ")
    t(40, 760, "Hofer & Co."); t(450, 760, "Bestellung")
    t(40, 745, "Alte Bernstrasse 24"); t(450, 745, "Bestell-Nr."); t(560, 745, ": " + nr)
    t(450, 730, "Datum"); t(560, 730, ": 12.12.2026")
    t(450, 715, "Unser Zeichen"); t(560, 715, ": Muster, Erika")
    t(40, 680, "Pos"); t(80, 680, "Menge"); t(150, 680, "Artikel / Benennung"); t(450, 680, "E-Preis Pro"); t(700, 680, "Betrag (SFR)")
    t(40, 660, "1"); t(150, 648, "Ihr Angebot 20269999 vom 01.12.2026 Zeichen: Probe")
    t(80, 633, "2’"); t(92, 633, "000 Stk"); t(150, 633, "Ring Probe 10 x 5"); t(450, 633, "12,50"); t(500, 633, "1"); t(700, 633, "25.000,00")
    t(150, 618, "1.4305 rd 012 mm")
    t(150, 603, "Zeichnung    : 04-99999901-001 / Index: B.1")
    t(150, 588, "Ident-Nr.    : 19998-0001")
    t(150, 573, "Artikel-Code : 9999-0001")
    t(150, 558, "LIEFERPLAN:"); t(150, 543, "Termin(e)"); t(300, 543, "Menge"); t(400, 543, "Bemerkung")
    t(150, 528, "15.01.2027"); t(300, 528, "2’"); t(312, 528, "000 Stk"); t(400, 528, "Lieferung gemäss Absprache")
    t(40, 515, "-" * 60)
    t(40, 500, "2"); t(150, 488, "Ihr Angebot Zeichen: Probe")
    menge = sum(m for _, m in termine2)
    t(80, 473, "%d Stk" % menge); t(150, 473, "Rohling Probe"); t(450, 473, "1,40"); t(500, 473, "1"); t(700, 473, "{:,.2f}".format(menge * 1.4).replace(",", "X").replace(".", ",").replace("X", "."))
    t(150, 458, "Zeichnung    : 04-99999902-001 / Index: " + idx2)
    t(150, 443, "Ident-Nr.    : 04-99999902-001")
    t(150, 428, "LIEFERPLAN:"); t(150, 413, "Termin(e)"); t(300, 413, "Menge"); t(400, 413, "Bemerkung")
    y = 398
    for d, m in termine2:
        t(150, y, d); t(300, y, "%d Stk" % m); y -= 15
    t(500, 300, "Zwischensumme :"); t(700, 300, "1,00")
    c.showPage()
    t(400, 820, "CHRIST & HEIRI AG I PROBEWEG 1 I 9999 MUSTERDORF I SCHWEIZ")
    t(450, 745, "Bestell-Nr."); t(560, 745, ": " + nr)
    t(40, 680, "Pos"); t(80, 680, "Menge"); t(150, 680, "Artikel / Benennung")
    t(400, 600, "Netto-Warenwert in SFR :"); t(700, 600, "1,00")
    t(40, 560, "Zahlungsbedingung : 14 Tage 2% Skonto, 30 Tage netto")
    c.save(); return b.getvalue()

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '19998', name: 'Christ & Heiri Probe AG', aktiv: true, daten: {} },
  { id: 'k2', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [
  { id: 'a1', art: 'hofer', nr: '19998-0001', idx: 'B.1', bezeichnung: 'Ring Probe', zeichnung: '04-99999901-001', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '04-99999901-001' } },
  { id: 'a0', art: 'hofer', nr: '19998-0009', idx: 'A.1', bezeichnung: 'Ring Probe alt', zeichnung: '04-99999901-001', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '04-99999901-001' } },
  { id: 'a2', art: 'hofer', nr: '19998-0002', idx: 'A.2', bezeichnung: 'Rohling Probe', zeichnung: '04-99999902-001', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '04-99999902-001' } }];
TEST.daten.erp_belege = [];
TEST.daten.erp_positionen = [];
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

    # 1. Zwei Positionen: Ident-Nr. = unsere Artikelnummer bzw. = Zeichnung; Pos. 2 mit zwei Fälligkeiten
    ablegen(pg, "2026699991.pdf", pdf("2026699991", "A.2", [("10.02.2027", 6000), ("10.04.2027", 8000)]))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Einzelbestellung 2026699991" in t, "als Einzelbestellung erkannt")
    pruefe(pg.locator("[data-erp-einzel-gefunden='']").count() == 2 and "19998-0001" in t and "19998-0002" in t, "beide Artikel gefunden (Ident-Nr. und Zeichnung)")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='gleich']").count() == 2 and "PDF B.1" in t, "Index-Check B.1 und A.2 gleich")
    pruefe("Christ & Heiri Probe AG" in t and "E. Muster" in t, "Kunde über den Namen und Ihr Zeichen E. Muster")
    pruefe("2’000" in t or "2'000" in t, "Menge 2'000 trotz getrenntem Apostroph")
    pruefe(pg.locator("[data-erp-einzel-termine] li").count() == 2, "zwei Fälligkeiten bei Pos. 2")
    pg.screenshot(path="/tmp/christ-fenster.png")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    w = werte(pg)
    pruefe("2026699991" in w and "E. Muster" in w and "2026-12-12" in w, "Kopf: Ihre Bestellung, Ihr Zeichen, Bestelldatum")
    pg.screenshot(path="/tmp/christ-auftrag.png")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === '2026699991')")
    pruefe(neu and neu.get("art") == "einzel" and neu.get("partner_id") == "k1", "Einzelauftrag für Christ & Heiri gespeichert")
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.filter(p => p.beleg_id === id).sort((a, b) => a.pos - b.pos)", neu["id"] if neu else "")
    pruefe(len(pos) == 2 and pos[0]["artikel_id"] == "a1" and pos[0]["menge"] == 2000 and pos[0]["preis"] == 12.5, "Pos. 1: 19998-0001, 2'000 Stk, 12.50")
    ab1 = ((pos[0] if pos else {}).get("daten") or {}).get("abrufe") or []
    ab2 = ((pos[1] if len(pos) > 1 else {}).get("daten") or {}).get("abrufe") or []
    pruefe([(x.get("termin"), x.get("menge")) for x in ab1] == [("2027-01-15", 2000)], "Pos. 1 eine Fälligkeit (%s)" % ab1)
    pruefe(len(pos) > 1 and pos[1]["artikel_id"] == "a2" and pos[1]["menge"] == 14000 and pos[1]["preis"] == 1.4, "Pos. 2: 19998-0002, 14'000 Stk, 1.40")
    pruefe([(x.get("termin"), x.get("menge")) for x in ab2] == [("2027-02-10", 6000), ("2027-04-10", 8000)], "Pos. 2 zwei Fälligkeiten (%s)" % ab2)
    pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(500)

    # 2. Anderer Index (A.3 gegen A.2): Index-Check anders
    ablegen(pg, "2026699992.pdf", pdf("2026699992", "A.3", [("12.02.2027", 400)]))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='anders']").count() == 1, "Index-Check anders (A.3 gegen A.2)")
    pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)

    for pfad in [x for x in os.environ.get("ECHT_PDF", "").split(",") if x]:
        ablegen(pg, os.path.basename(pfad), open(pfad, "rb").read())
        pg.wait_for_selector("[data-erp-einzel]", timeout=60000); pg.wait_for_timeout(500)
        print("ECHT", pfad, "|", pg.inner_text("[data-erp-einzel]").replace("\n", " | ")[:700])
        pg.click("[data-erp-einzel] [data-nein]"); pg.wait_for_timeout(400)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
