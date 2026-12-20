# Glutz-Bestellungen als PDF (1.1312.0, Patrick 20. Dezember 2026): Abruf zu einem Rahmen (812… mit Block
# „Abruf Rahmen“), Einzelbestellung (812… ohne) und Rahmenbestellung (815…). Erfundene Nummern und
# Artikel, selbst gebaute PDFs im Aufbau der Glutz-Bestellung (zwei Spalten, „@ CHF 530,00 H“).
import time, io
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def scan(nr):
    # Eingescannte Rahmenbestellung ohne Textebene (wie vom Kopierer): Text als Bild, 300 dpi
    from PIL import Image, ImageDraw, ImageFont
    im = Image.new("L", (2480, 3508), 255); dr = ImageDraw.Draw(im)
    F = lambda g, fett=False: ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans" + ("-Bold" if fett else "") + ".ttf", g)
    def t(x, y, s, g=38, fett=False): dr.text((x, y), s, font=F(g, fett), fill=0)
    t(200, 160, "RAHMENBESTELLUNG: " + nr, 80, True); t(200, 270, "Bestellnummer zwingend auf allen Dokumenten angeben!", 34, True)
    t(200, 330, "Datum: 15.06.2026", 38, True)
    t(1280, 620, "Nr. / Datum   20269999 vom 03.06.2026"); t(1280, 670, "Gültig   01.10.2026 bis 30.09.2027")
    t(200, 900, "Ansprechperson   Muster Fritz"); t(1280, 900, "Ihr Kontakt")
    t(200, 1280, "Artikelnummer"); t(1280, 1280, "Menge, Einheit / Preis pro:")
    t(200, 1330, "Pos.   Artikelbezeichnung"); t(1280, 1330, "E=Einheit H=Hundert T=Tausend"); t(2050, 1330, "Position CHF")
    t(200, 1440, "1,0   299902 10099-0002", 38, True); t(1280, 1440, "10.000 St @ CHF 530,00 H", 38, True); t(2050, 1440, "53.000,00", 38, True)
    t(350, 1495, "5920 Probestift 9x170 mm"); t(1280, 1495, "Mindestmenge: 2.000 St")
    t(350, 1550, "blau verzinkt")
    t(400, 1620, "Glutz Zeichnung      Ausf.", 32); t(400, 1665, "M99902                    2", 38, True)
    t(200, 1780, "Gesamtwert", 38, True); t(1900, 1780, "CHF   53.000,00", 38, True)
    t(200, 3150, "Glutz AG", 44, True)
    bb = io.BytesIO(); im.save(bb, "PNG"); bb.seek(0)
    from reportlab.lib.utils import ImageReader
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(595.3, 841.9)); c.drawImage(ImageReader(bb), 0, 0, 595.3, 841.9); c.save()
    return b.getvalue()

def pdf(nr, rahmen_nr=None, kopf="BESTELLUNG", index="001", ident="299901", ref="10099-0001", gueltig=None):
    b = io.BytesIO(); c = canvas.Canvas(b)
    def t(x, y, s): c.drawString(x, y, s)
    t(40, 800, kopf + ": " + nr); t(40, 785, "Bestellnummer zwingend auf allen Dokumenten angeben!")
    t(40, 770, "*" + nr + "*"); t(200, 770, "Datum: 27.08.2026")
    t(40, 750, "Bestelladresse"); t(360, 750, "Lieferadresse")
    t(40, 735, "Hofer + Co"); t(360, 735, "Glutz AG")
    t(40, 700, "Ansprechperson"); t(130, 700, "Muster Fritz"); t(360, 700, "Ihr Kontakt")
    if gueltig: t(40, 685, "Gültig bis: " + gueltig)
    t(40, 650, "Artikelnummer"); t(300, 650, "Menge, Einheit / Preis pro:")
    t(40, 638, "Pos."); t(70, 638, "Artikelbezeichnung"); t(300, 638, "E=Einheit H=Hundert T=Tausend"); t(500, 638, "Position CHF")
    t(40, 620, "1,0"); t(70, 620, ident + " > Ihre Ref. " + ref); t(300, 620, "2.000 Stk @ CHF 530,00 H"); t(500, 620, "10.600,00")
    t(70, 606, "5920 Probestift 9x170 mm"); t(300, 606, "Anliefertermin: 06.10.2026")
    t(70, 592, "blau verzinkt"); t(300, 592, "*" + ident + "*")
    t(70, 578, "Glutz Zeichnung Index"); t(200, 578, "Pos."); t(240, 578, "Ausf.")
    t(70, 564, "M99901"); t(140, 564, index); t(200, 564, "0"); t(240, 564, "2")
    if rahmen_nr:
        t(70, 550, "Abruf Rahmen"); t(140, 550, "vom"); t(200, 550, "Offen / Stk")
        t(70, 536, rahmen_nr); t(140, 536, "15.06.2026"); t(200, 536, "8.000")
    t(40, 500, "Gesamtwert"); t(450, 500, "CHF"); t(500, 500, "10.600,00")
    t(40, 480, "Die Bestellung ist ohne Unterschrift verbindlich.")
    t(40, 60, "Glutz AG"); t(500, 60, "1 / 1")
    c.save(); return b.getvalue()

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10099', name: 'Glutz Probe AG', aktiv: true, daten: {} },
  { id: 'k2', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10099-0001', idx: '1', bezeichnung: 'Probestift', zeichnung: 'M99901 Pos.2', einheit: 'Stk', aktiv: true, arbeitsplan: [],
  daten: { ident: 'M99901 Pos.2', gewatec: { IdentNr: '299901' } } },
  { id: 'a2', art: 'hofer', nr: '10099-0002', idx: '000', bezeichnung: 'Anderer Stift', zeichnung: 'M99902', einheit: 'Stk', aktiv: true, arbeitsplan: [],
  daten: { ident: 'M99902', gewatec: { IdentNr: '299902' } } }];
TEST.daten.erp_belege = [{ id: 'au1', typ: 'auftrag', nr: '2026009881', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-06-19', daten: { ihre_nr: '81599901' } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 10000, einheit: 'Stk', preis: 530, termin: '',
  daten: { pe: 100, idx: '001', abrufe: [{ termin: '', kw: '', abruf: true, menge: 10000, bemerkung: '' }] } }];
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

    # 1. Abruf zum Rahmen 81599901: Fälligkeit „81299901 v. 27.08.26“, auf Abruf 10'000 → 8'000
    ablegen(pg, "81299901.pdf", pdf("81299901", rahmen_nr="81599901"))
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=15000); pg.wait_for_timeout(600)
    w = werte(pg)
    pruefe("81299901 v. 27.08.26" in w, "Fälligkeit mit Bemerkung ohne Pos. (%s)" % [x for x in w if "v." in x])
    pruefe("2026-10-06" in w and "2000" in w and "8000" in w and "10000" not in w, "06.10.2026, 2000 Stk, auf Abruf 8000")
    h = pg.inner_text("[data-erp-abruf-hinweis]")
    pruefe(pg.locator("[data-erp-abruf-index='gleich']").count() == 1, "Index 001 = 001: " + h.replace("\n", " | ")[:200])
    pruefe("Preis" not in h and "offen" not in h.lower().replace("auf abruf", ""), "Preis und offene Menge passen")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1500)
    a = pg.evaluate("() => TEST.daten.erp_positionen[0].daten.abrufe")
    pruefe(len(a) == 2 and any(x.get("bemerkung") == "81299901 v. 27.08.26" and x.get("menge") == 2000 for x in a) and any(x.get("abruf") and x.get("menge") == 8000 for x in a), "gespeichert (%s)" % a)
    zu(pg)
    # nochmals: schon eingetragen
    ablegen(pg, "81299901.pdf", pdf("81299901", rahmen_nr="81599901")); pg.wait_for_timeout(2500)
    pruefe(pg.locator("[data-erp-abruf-hinweis]").count() == 0 and "Schon eingetragen" in pg.inner_text("body"), "zweites Mal: schon eingetragen")
    zu(pg)

    # 2. Einzelbestellung (kein „Abruf Rahmen“): Fenster, Artikel über „Ihre Ref.“, Preis pro 100 bleibt
    ablegen(pg, "81299902.pdf", pdf("81299902", index="002"))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Einzelbestellung 81299902" in t and "10099-0001" in t, "Einzelfenster mit Artikel 10099-0001")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='anders']").count() == 1, "Index-Check: PDF 002, Artikel 1")
    pruefe("Muster Fritz" in t and "Glutz Probe AG" in t, "Ihr Zeichen und Kunde Glutz")
    pruefe("2026009881" in t, "früherer Auftrag (Rahmen) in der Liste")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === '81299902')")
    pruefe(neu and neu.get("art") == "einzel" and neu["daten"].get("zeichen") == "Muster Fritz" and neu.get("partner_id") == "k1", "Einzelauftrag gespeichert (%s)" % neu)
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.find(p => p.beleg_id === id)", neu["id"] if neu else "")
    pruefe(pos and pos["menge"] == 2000 and pos["preis"] == 530 and str(pos["daten"].get("pe")) == "100" and pos["termin"] == "2026-10-06", "Position 2000 Stk, 530.00 pro 100, 06.10.2026 (%s)" % pos)
    zu(pg)

    # 3. Rahmenbestellung 815…: neuer Rahmenauftrag, ganze Menge auf Abruf
    ablegen(pg, "81599903.pdf", pdf("81599903", kopf="RAHMENBESTELLUNG", ident="299902", ref="10099-0002", index="000", gueltig="31.12.2027"))
    pg.wait_for_selector("[data-erp-einzel]", timeout=15000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("Rahmenauftrag erstellen" in t and "10099-0002" in t and "31.12.2027" in t, "Rahmen erkannt mit Artikel und Laufzeit")
    pg.click("[data-erp-einzel-erstellen]")
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=10000); pg.wait_for_timeout(600)
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1800)
    neu = pg.evaluate("() => TEST.daten.erp_belege.find(b => (b.daten || {}).ihre_nr === '81599903')")
    pruefe(neu and neu.get("art") == "rahmen", "Rahmenauftrag gespeichert")
    pos = pg.evaluate("(id) => TEST.daten.erp_positionen.find(p => p.beleg_id === id)", neu["id"] if neu else "")
    ab = ((pos or {}).get("daten") or {}).get("abrufe") or []
    pruefe(len(ab) == 1 and ab[0].get("abruf") and ab[0].get("menge") == 2000 and ab[0].get("bis") == "2027-12-31", "ganze Menge auf Abruf (%s)" % ab)
    zu(pg)

    # 4. Eingescannte Rahmenbestellung (1.1314.0): Texterkennung, Gültig bis, Mindestmenge, kein Index
    ablegen(pg, "81599904.pdf", scan("81599904"))
    pg.wait_for_selector("[data-erp-einzel]", timeout=180000); pg.wait_for_timeout(500)
    t = pg.inner_text("[data-erp-einzel]")
    pruefe("81599904" in t and "Rahmenauftrag erstellen" in t and "10099-0002" in t, "Scan: Rahmen mit Artikel erkannt: " + t.replace("\n", " | ")[:200])
    pruefe("30.09.2027" in t and "2'000" in t and "Muster Fritz" in t, "Scan: gültig bis, Mindestmenge, Ansprechperson")
    pruefe("03.06.2026" in t, "Scan: Bestelldatum = Vertragsdatum")
    pruefe(pg.locator("[data-erp-einzel] [data-erp-abruf-index='ohne']").count() == 1, "Scan: ohne Index nur Hinweis")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
