# Lieferantenprotokolle ZA extern (1.1186.0, Patrick 11. Dezember 2026: „schichtdicken protokolle …
# scannen wir das begleitblatt zum za extern zusammen mit dem protokoll ein … kannst du sie dann zuweisen?“).
# Prüft: QR-Code auf dem Begleitblatt und auf der Bestellung ZA extern; ein neuer Scan mit QR-Code FA
# wird der Bestellung ZA extern des FA zugewiesen, einer mit QR-Code Bestellung direkt dieser; ohne
# Code „nicht erkannt“ und von Hand zuweisbar; Anzeige in der Logistik, im FA und in der Bestellung,
# Spalte „Zertifikat / Prüfbericht“ im Wareneingang ZA. Erfundene Daten, PDFs mit reportlab erzeugt.
import os, io; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
from reportlab.pdfgen import canvas
from reportlab.graphics.barcode import qr
from reportlab.graphics.shapes import Drawing
from reportlab.graphics import renderPDF

def pdf(seiten):
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(595, 842))
    for s in seiten:
        c.setFont("Helvetica", 14); c.drawString(60, 780, s["text"])
        if s.get("qr"):
            w = qr.QrCodeWidget(s["qr"]); x1, y1, x2, y2 = w.getBounds()
            dr = Drawing(60, 60, transform=[60 / (x2 - x1), 0, 0, 60 / (y2 - y1), 0, 0]); dr.add(w)
            renderPDF.draw(dr, c, 420, 740)
        c.showPage()
    c.save(); return b.getvalue()

PDFS = {
    "a.pdf": pdf([{ "text": "Fertigungsauftrag - Weiterbearbeitung", "qr": "HOFER-FA:260123" }, { "text": "Schichtdickenprotokoll 12 um" }]),
    "b.pdf": pdf([{ "text": "Messprotokoll Harteloxal" }, { "text": "Auftrag / Lieferschein", "qr": "HOFER-ZA:2026009002" }]),
    "c.pdf": pdf([{ "text": "Protokoll ohne Code" }]),
    "d.pdf": pdf([{ "text": "Fertigungsauftrag FA Nr. 260124" }, { "text": "Schichtdicke" }]),
    # 15.12.2026: Bestellung aus dem Gewatec, FA nur in der Position (daten.gewatec.faid)
    "e.pdf": pdf([{ "text": "Fertigungsauftrag - Weiterbearbeitung", "qr": "HOFER-FA:260125" }]),
}
if os.environ.get("ZA_ECHTER_SCAN"): PDFS["e.pdf"] = open(os.environ["ZA_ECHTER_SCAN"], "rb").read()
SAAT += """
TEST.daten.erp_partner.push({ id:'l2', art:'lieferant', nr:'70002', name:'Galvano AG', aktiv:true, daten:{} });
TEST.daten.erp_belege = [
  { id:'fa1', typ:'fertigung', nr:'260123', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-22', daten:{} },
  { id:'fa2', typ:'fertigung', nr:'260124', partner_id:'k1', art:'einzel', status:'offen', datum:'2026-11-23', daten:{} },
  { id:'fa3', typ:'fertigung', nr:'260125', partner_id:'k1', art:'einzel', status:'abgeschlossen', datum:'2026-11-24', daten:{} },
  { id:'za3', typ:'bestellung', nr:'2026009003', partner_id:'l2', art:'einzel', status:'offen', datum:'2026-12-03', daten:{ fremdleistung:true, quelle:'Gewatec Fremdleistung' } },
  { id:'za1', typ:'bestellung', nr:'2026009001', partner_id:'l2', art:'einzel', status:'offen', datum:'2026-12-01', daten:{ fremdleistung:true, fa_id:'fa1', fa_nr:'260123', ag_pos:30 } },
  { id:'za2', typ:'bestellung', nr:'2026009002', partner_id:'l2', art:'einzel', status:'offen', datum:'2026-12-02', daten:{ fremdleistung:true, fa_id:'fa2', fa_nr:'260124', ag_pos:30 } } ];
TEST.daten.erp_positionen = [
  { id:'fp1', beleg_id:'fa1', pos:10, artikel_id:'a1', menge:5000, einheit:'Stk', daten:{ idx:'B' } },
  { id:'fp2', beleg_id:'fa2', pos:10, artikel_id:'a1', menge:100, einheit:'Stk', daten:{ idx:'B' } },
  { id:'zp1', beleg_id:'za1', pos:10, artikel_id:'a1', menge:5000, einheit:'Stk', termin:'2026-12-20', daten:{ idx:'B' } },
  { id:'zp2', beleg_id:'za2', pos:10, artikel_id:'a1', menge:100, einheit:'Stk', termin:'2026-12-20', daten:{ idx:'B' } },
  { id:'zp3', beleg_id:'za3', pos:10, artikel_id:'a1', menge:1100, einheit:'Stk', termin:'2026-12-16', daten:{ idx:'A', gewatec:{ faid:'260125' } } } ];
TEST.daten.za_protokolle = [
  { id:'zp-a', kennung:'a.pdf|1|x', name:'Scan_001.pdf', url:'https://x.test/a.pdf', zustand:'neu', erstellt_am:'2026-12-11T08:00:00Z' },
  { id:'zp-b', kennung:'b.pdf|1|x', name:'Scan_002.pdf', url:'https://x.test/b.pdf', zustand:'neu', erstellt_am:'2026-12-11T08:01:00Z' },
  { id:'zp-c', kennung:'c.pdf|1|x', name:'Scan_003.pdf', url:'https://x.test/c.pdf', zustand:'neu', erstellt_am:'2026-12-11T08:02:00Z' },
  { id:'zp-d', kennung:'d.pdf|1|x', name:'Scan_004.pdf', url:'https://x.test/d.pdf', zustand:'neu', erstellt_am:'2026-12-11T08:03:00Z' },
  { id:'zp-e', kennung:'e.pdf|1|x', name:'Scan_005.pdf', url:'https://x.test/e.pdf', zustand:'neu', erstellt_am:'2026-12-11T08:04:00Z' } ];
"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    def liefern(r):
        n = r.request.url.split("/")[-1]
        if n in PDFS: r.fulfill(status=200, body=PDFS[n], headers={ "content-type": "application/pdf", "access-control-allow-origin": "*" })
        else: r.abort()
    pg.route("**://x.test/**", liefern)
    # Erkennung direkt: QR-Code FA → Bestellung ZA extern des FA; QR-Code Bestellung auf Seite 2
    n = pg.evaluate("TEST.zaProtokolleZuweisen()")
    pruefe(n == 5, "fünf neue Protokolle gelesen (%s)" % n)
    e = pg.evaluate("TEST.daten.za_protokolle.find(z => z.id === 'zp-e')")
    pruefe(e["zustand"] == "zugewiesen" and e["erkannt"] == "qr" and e["be_nr"] == "2026009003",
           "Gewatec-Bestellung (FA nur in gewatec.faid) gefunden: %s" % e)
    a = pg.evaluate("TEST.daten.za_protokolle.find(z => z.id === 'zp-a')")
    b = pg.evaluate("TEST.daten.za_protokolle.find(z => z.id === 'zp-b')")
    pruefe(a["zustand"] == "zugewiesen" and a["fa_nr"] == "260123" and a["be_nr"] == "2026009001" and a["beleg_id"] == "za1"
           and a["erkannt"] == "qr" and a["begleit_seite"] == 1, "QR-Code FA → FA 260123, Bestellung 2026009001, Seite 1: %s" % a)
    pruefe(b["zustand"] == "zugewiesen" and b["be_nr"] == "2026009002" and b["fa_nr"] == "260124" and b["begleit_seite"] == 2,
           "QR-Code Bestellung → 2026009002 / FA 260124, Seite 2: %s" % b)
    # Ohne Code: wird (nach Texterkennung) „nicht erkannt“
    c = pg.evaluate("TEST.daten.za_protokolle.find(z => z.id === 'zp-c')")
    pruefe(c["zustand"] == "unklar", "ohne Code nicht erkannt: %s" % c.get("notiz"))
    dd = pg.evaluate("TEST.daten.za_protokolle.find(z => z.id === 'zp-d')")
    pruefe(dd["zustand"] == "zugewiesen" and dd["erkannt"] == "text" and dd["fa_nr"] == "260124" and dd["be_nr"] == "2026009002" and dd["begleit_seite"] == 1,
           "älteres Begleitblatt ohne QR: FA Nr. aus dem Text: %s" % dd)
    # Logistik-Kachel: Liste, nicht erkannte rot, von Hand zuweisen
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']")
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-logi-kachel='za-prot']").count() == 1, "Kachel Lieferantenprotokolle ZA")
    # Die Seite lädt neu (frische Daten, alle wieder „neu“): die Kachel liest beim Öffnen selbst
    pg.click("[data-logi-kachel='za-prot']"); pg.wait_for_selector("[data-za-prot-zustand='unklar']", timeout=60000); pg.wait_for_timeout(500)
    f = "[data-logi-funktion='za-prot']"
    pruefe(pg.locator(f + " tbody tr").count() == 5, "fünf Protokolle in der Liste")
    pruefe(pg.locator(f + " [data-za-prot-zustand='unklar']").count() == 1, "eines nicht erkannt")
    pruefe(pg.locator(f + " [data-za-prot-be='2026009001']").count() == 1, "Bestellnummer verlinkt")
    pg.locator(f + " tbody tr", has_text="Scan_003").first.click(); pg.wait_for_selector("[data-za-prot-zuweisen]")
    pg.fill("[data-za-prot-nr]", "260123"); pg.wait_for_timeout(200)
    pruefe("2026009001" in pg.inner_text("[data-za-prot-vorschau]"), "Vorschau zeigt Bestellung zum FA")
    pg.click("[data-za-prot-speichern]"); pg.wait_for_timeout(800)
    c = pg.evaluate("TEST.daten.za_protokolle.find(z => z.id === 'zp-c')")
    pruefe(c["zustand"] == "zugewiesen" and c["erkannt"] == "hand" and c["be_nr"] == "2026009001", "von Hand zugewiesen")
    # Wareneingang ZA: Spalte Zertifikat / Prüfbericht zeigt das Protokoll
    pg.click("[data-logi-kachel='we-za']"); pg.wait_for_timeout(1500)
    zeile = pg.locator("[data-logi-funktion='we-za'] tbody tr", has_text="2026009001")
    pruefe(zeile.locator("[data-erp-pruef-link='za']").count() == 2, "Wareneingang ZA: Lieferantenprotokolle beim FA (%s)" % zeile.locator("[data-erp-pruef-link='za']").count())
    # Bestellung ZA extern zeigt ihre Protokolle
    pg.locator("[data-logi-funktion='we-za'] [data-logi-beleg='2026009001']").first.click(); pg.wait_for_timeout(1200)
    pruefe(pg.locator("[data-za-prot-gruppe='2026009001'] [data-za-prot-link]").count() == 2, "Bestellung: zwei Protokolle")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    # Begleitblatt und Bestellung ZA extern haben einen QR-Code
    pg.context.close(); br.close()
# QR-Code im gebauten Formular-Code
import glob
js = "".join(open(f, encoding="utf-8").read() for f in glob.glob("../dist/assets/*.js"))
pruefe("HOFER-FA:" in js and "HOFER-ZA:" in js, "QR-Inhalt auf Begleitblatt und Bestellung ZA im Code")
pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
