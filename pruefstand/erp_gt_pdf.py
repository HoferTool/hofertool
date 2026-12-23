# GT Joysticks (Genge & Thoma) als PDF (1.1319.0, Patrick 23. Dezember 2026: „mach mir das einlesen für pdfs auch
# für genge und thoma. es gibt rahmen und einzelbestellungen.“). Erfundene Daten, selbst gebautes PDF im Aufbau der
# GT-Bestellung: BE… = Bestellung (mit „aus Rahmenauftrag ER…“ ein Abruf), ER… = Rahmenauftrag.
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

def pdf(nr, rahmen=None, art="999-001", idx="a", menge="2'000", termin="18.05.2027", gueltig=None, zweite=None):
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(595, 842))
    def t(x, y, s): c.drawString(x, y, s)
    t(40, 800, "HOFER+CO Präzisionsdrehteile AG")
    kopf = "Rahmenauftrag" if nr.startswith("ER") else "Bestellung"
    t(40, 720, kopf + " " + nr)
    t(40, 700, kopf + ": 21.12.2026"); t(300, 700, "Betreff: Probe")
    t(40, 685, "Ihr Beleg:"); t(300, 685, "Rückfragen an: Erika Muster")
    t(300, 670, "em@gtjoysticks.ch")
    if gueltig: t(40, 655, "Gültig bis: " + gueltig)
    t(40, 620, "Pos"); t(70, 620, "Artikel"); t(140, 620, "Bezeichnung"); t(330, 620, "Menge"); t(370, 620, "ME"); t(420, 620, "Einzelpreis"); t(520, 620, "Total")
    y = 600
    if rahmen: t(140, y, "aus Rahmenauftrag " + rahmen + " vom 20.07.2026:"); y -= 20
    t(40, y, "1"); t(70, y, art); t(140, y, "Stange Probe"); t(330, y, menge); t(370, y, "Stk"); t(420, y, "1.38"); t(520, y, "2'760.00")
    if idx: t(140, y - 15, "Index: " + idx)
    if termin: t(140, y - 30, "Eintrefftermin: " + termin)
    if zweite:
        y -= 50; t(40, y, "2"); t(70, y, art); t(140, y, "Stange Probe"); t(330, y, zweite[0]); t(370, y, "Stk"); t(420, y, "1.38"); t(520, y, "1.00")
        t(140, y - 15, "Index: " + idx); t(140, y - 30, "Eintrefftermin: " + zweite[1])
    t(450, 300, "Seite 1 von 2")
    c.showPage()
    t(300, 800, "Zwischensumme CHF"); t(500, 800, "2'760.00")
    t(40, 700, "Freundliche Grüsse"); t(40, 685, "GT Joysticks AG")
    c.save(); return b.getvalue()

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '19997', name: 'GT Joysticks Probe AG', aktiv: true, daten: {} },
  { id: 'k2', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [
  { id: 'a1', art: 'hofer', nr: '19997-0001', idx: 'a', bezeichnung: 'Stange Probe', zeichnung: '999-001a', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '999-001a' } },
  { id: 'a2', art: 'hofer', nr: '19997-0002', idx: 'b', bezeichnung: 'Stift Probe', zeichnung: '999-002', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '999-002' } }];
TEST.daten.erp_belege = [{ id: 'au1', typ: 'auftrag', nr: '2026009929', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-07-23', daten: { ihre_nr: 'ER2799904' } },
  { id: 'au2', typ: 'auftrag', nr: '2026009930', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-07-23', daten: { ihre_nr: 'BE2799904' } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 25000, einheit: 'Stk', preis: 1.38, termin: '',
  daten: { pe: 1, idx: 'a', abrufe: [{ termin: '2027-01-15', kw: '02/27', menge: 5000, bemerkung: 'BE2799001 v. 24.07.26' }, { termin: '', kw: '', abruf: true, bis: '2027-12-31', menge: 20000, bemerkung: '' }] } },
  { id: 'p2', beleg_id: 'au2', pos: 1, artikel_id: 'a1', menge: 100, einheit: 'Stk', preis: 1.38, termin: '', daten: { pe: 1, idx: 'a', abrufe: [] } }];
TEST.daten.erp_beleg_dateien = [];
"""

def werte(pg):
    return pg.evaluate("() => [...document.querySelectorAll('[data-erp-beleg] input')].map(i => i.value)")
def ablegen(pg, name, daten):
    pg.set_input_files("[data-abruf-datei]", files=[{"name": name, "mimeType": "application/pdf", "buffer": daten}])
def zu(pg):
    if pg.locator("[data-erp-beleg]").count(): pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(500)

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

    # 1. Abruf aus Rahmen ER2799904 (nicht BE2799904 mit denselben Ziffern): 2'000 Stk, auf Abruf 20'000 → 18'000
    ablegen(pg, "BE2799562.pdf", pdf("BE2799562", rahmen="ER2799904"))
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=15000); pg.wait_for_timeout(600)
    pruefe("2026009929" in pg.inner_text("[data-erp-beleg]"), "Rahmen 2026009929 (ER…) geöffnet, nicht die Bestellung BE…")
    w = werte(pg)
    pruefe("BE2799562 v. 21.12.26" in w, "Fälligkeit mit Bemerkung ohne Pos. (%s)" % [x for x in w if "v." in x])
    pruefe("2027-05-18" in w and "2000" in w and "18000" in w, "18.05.2027, 2000 Stk, auf Abruf 18000")
    h = pg.inner_text("[data-erp-abruf-hinweis]")
    pruefe(pg.locator("[data-erp-abruf-index='gleich']").count() == 1, "Index a = a: " + h.replace("\n", " | ")[:200])
    pruefe("Preis" not in h and "Mehrere" not in h, "Preis passt, nur ein Auftrag")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1500)
    a = pg.evaluate("() => TEST.daten.erp_positionen[0].daten.abrufe")
    pruefe(any(x.get("bemerkung") == "BE2799562 v. 21.12.26" and x.get("menge") == 2000 for x in a) and any(x.get("abruf") and x.get("menge") == 18000 for x in a), "gespeichert (%s)" % a)
    zu(pg)
    ablegen(pg, "BE2799562.pdf", pdf("BE2799562", rahmen="ER2799904")); pg.wait_for_timeout(2500)
    pruefe(pg.locator("[data-erp-abruf-hinweis]").count() == 0 and "Schon eingetragen" in pg.inner_text("body"), "zweites Mal: schon eingetragen")
    zu(pg)

    # 2. Einzelbestellung ohne Rahmen, Artikel 999-002 (Zeichnung ohne Index)
    ablegen(pg, "BE2799600.pdf", pdf("BE2799600", art="999-002", idx="c", menge="350", termin="09.07.2027", zweite=("150", "03.09.2027")))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Einzelbestellung BE2799600" in t and "19997-0002" in t, "Einzelfenster mit Artikel 19997-0002")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='anders']").count() == 2, "Index-Check: PDF c, Artikel b (beide Zeilen)")
    pruefe("GT Joysticks Probe AG" in t and "Erika" in t and "Muster" not in t.split("Ihr Zeichen")[1][:20], "Kunde GT und Ihr Zeichen nur Vorname")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === 'BE2799600')")
    pruefe(neu and neu.get("art") == "einzel" and neu["daten"].get("zeichen") == "Erika" and neu["daten"].get("ihre_datum") == "2026-12-21" and neu.get("partner_id") == "k1", "Einzelauftrag gespeichert (%s)" % (neu or {}).get("daten"))
    pl = pg.evaluate("(id) => TEST.daten.erp_positionen.filter(p => p.beleg_id === id)", neu["id"] if neu else "")
    pos = pl[0] if pl else None
    pruefe(len(pl) == 1 and pos["menge"] == 500 and pos["preis"] == 1.38 and pos["termin"] == "2027-07-09", "eine Position 500 Stk, 1.38, ab 09.07.2027 (%s)" % pl)
    ab = ((pos or {}).get("daten") or {}).get("abrufe") or []
    pruefe([(x.get("termin"), x.get("menge")) for x in ab] == [("2027-07-09", 350), ("2027-09-03", 150)], "zwei Fälligkeiten in einer Position (%s)" % ab)
    zu(pg)

    # 3. Rahmenauftrag ER… ohne Index (wie GT ihn schickt), Artikel 999-001a trotzdem gefunden: neuer Rahmenauftrag, ganze Menge auf Abruf bis Gültigkeit
    ablegen(pg, "ER2799010.pdf", pdf("ER2799010", menge="30'000", termin=None, gueltig="31.12.2027", idx=None))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Rahmenauftrag ER2799010" in t and "Rahmenauftrag erstellen" in t and "19997-0001" in t and "31.12.2027" in t, "Rahmen erkannt mit Artikel und Laufzeit: " + t.replace("\n", " | ")[:160])
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === 'ER2799010')")
    pruefe(neu and neu.get("art") == "rahmen", "Rahmenauftrag gespeichert")
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.find(p => p.beleg_id === id)", neu["id"] if neu else "")
    ab = ((pos or {}).get("daten") or {}).get("abrufe") or []
    pruefe(len(ab) == 1 and ab[0].get("abruf") and ab[0].get("menge") == 30000 and ab[0].get("bis") == "2027-12-31", "ganze Menge auf Abruf (%s)" % ab)
    zu(pg)

    for pfad in [x for x in os.environ.get("ECHT_PDF", "").split(",") if x]:
        ablegen(pg, os.path.basename(pfad), open(pfad, "rb").read()); pg.wait_for_timeout(4000)
        print("ECHT", pfad, "|", pg.inner_text("body").replace("\n", " | ")[-900:])
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
