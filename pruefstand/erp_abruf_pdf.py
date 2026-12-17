# Abruf-PDF (Faulhaber) in den Lieferplan (1.1301.0, Patrick 17. Dezember 2026). Erfundene Daten und ein
# selbst gebautes PDF im Aufbau der SAP-Bestellung (keine echte Kundenbestellung im Repository).
import time, io
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def pdf(bestellnr, index, menge="1.000", offen="3.000", ohne_pe=False):
    b = io.BytesIO(); c = canvas.Canvas(b)
    def t(x, y, s): c.drawString(x, y, s)
    t(300, 800, "Bestellung"); t(60, 780, "MUSTER SA, 9999 Musterhausen")
    t(300, 760, "Bestellnummer"); t(460, 760, bestellnr)
    t(60, 745, "Hofer & Co"); t(300, 745, "Datum"); t(460, 745, "15.12.2026")
    t(60, 700, "9999 Musterhausen"); t(300, 700, "Liefertermin"); t(460, 700, "17.03.2027")
    t(40, 600, "Pos."); t(80, 600, "Material"); t(180, 600, "Bezeichnung"); t(280, 600, "Menge EH"); t(380, 600, "Preis Wäh Preis pro"); t(500, 600, "Wert in CHF")
    t(40, 580, "00010"); t(80, 580, "420.9999.03"); t(200, 580, "G_GEHAEUSE TEST ROH")
    if ohne_pe: t(240, 565, menge + " ST"); t(340, 565, "0,54 CHF"); t(520, 565, "540,00")
    else: t(240, 565, menge + " ST"); t(340, 565, "54,00 CHF"); t(420, 565, "100 ST"); t(520, 565, "540,00")
    t(80, 550, "Anlage: Zeichnungsnummer 420.9999.03 Index " + index)
    t(80, 535, "Abruf zu Kontrakt 4600099999 Position 00010")
    t(60, 520, "offene Menge: " + offen + " ST")
    t(80, 480, "Gesamtnettowert ohne Mwst"); t(500, 480, "540,00")
    c.save(); return b.getvalue()

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-9999', idx: 'D', bezeichnung: 'Gehäuse Probe', zeichnung: '420.9999.03', einheit: 'Stk', aktiv: true, arbeitsplan: [],
  daten: { ident: '420.9999.03' } }];
TEST.daten.erp_belege = [{ id: 'au1', typ: 'auftrag', nr: '2026009991', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-08-21', daten: { ihre_nr: '4600099999' } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 5000, einheit: 'Stk', preis: 54, termin: '2026-11-20',
  daten: { pe: 100, idx: 'D', abrufe: [{ termin: '2026-11-20', kw: '47/26', menge: 1000, bemerkung: '4501000001 Pos. 10 v. 07.09.26' },
    { termin: '', kw: '', abruf: true, bis: '2027-12-31', menge: 4000, bemerkung: '' }] } }];
TEST.daten.erp_beleg_dateien = [];
"""

def werte(pg):
    return pg.evaluate("() => [...document.querySelectorAll('[data-erp-beleg] input')].map(i => i.value)")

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
    pruefe(pg.locator("[data-abruf-ablage]").count() == 1, "Ablage „Abruf-PDF“ in den Aufträgen")

    # 1. Index gleich: Auftrag geht im Bearbeiten auf, Fälligkeit drin, nichts gespeichert
    pg.set_input_files("[data-abruf-datei]", files=[{"name": "PO_4501999999.pdf", "mimeType": "application/pdf", "buffer": pdf("4501999999", "D")}])
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=15000); pg.wait_for_timeout(600)
    w = werte(pg)
    pruefe("4501999999 Pos. 10 v. 15.12.26" in w, "neue Fälligkeit mit Bemerkung im Lieferplan")
    pruefe("2027-03-17" in w and "1000" in w, "Datum 17.03.2027 und Menge 1000")
    pruefe("3000" in w and "4000" not in w, "auf Abruf 4000 → 3000 (%s)" % [x for x in w if x.isdigit()])
    pruefe(pg.locator("[data-erp-speichern]").count() == 1, "Auftrag im Bearbeiten")
    h = pg.inner_text("[data-erp-abruf-hinweis]")
    pruefe(pg.locator("[data-erp-abruf-index='gleich']").count() == 1 and "Index: PDF D, Auftrag D" in h, "Index-Abgleich gleich")
    ab = pg.evaluate("() => TEST.daten.erp_positionen[0].daten.abrufe.length")
    pruefe(ab == 2, "noch nichts gespeichert (%s)" % ab)
    pg.screenshot(path="/tmp/abruf-offen.png")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1500)
    a = pg.evaluate("() => TEST.daten.erp_positionen[0].daten.abrufe")
    pruefe(len(a) == 3 and any(x.get("bemerkung") == "4501999999 Pos. 10 v. 15.12.26" and x.get("menge") == 1000 and x.get("termin") == "2027-03-17" for x in a), "gespeichert mit neuer Fälligkeit")
    pruefe(any(x.get("abruf") and x.get("menge") == 3000 for x in a), "auf Abruf gespeichert 3000")
    pruefe(pg.evaluate("() => TEST.daten.erp_positionen[0].menge") == 5000, "Rahmenmenge bleibt 5000")
    pg.wait_for_timeout(800)
    pruefe(pg.evaluate("() => TEST.daten.erp_beleg_dateien.length") == 1, "PDF als Bestellung beim Auftrag abgelegt")
    pruefe("PO_4501999999" in pg.inner_text("[data-erp-beleg]"), "PDF hängt für den Druck an")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    if pg.locator("[data-erp-beleg]").count(): pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(500)

    # 2. Dieselbe Bestellung nochmals: kein Fenster, Meldung
    pg.set_input_files("[data-abruf-datei]", files=[{"name": "PO_4501999999.pdf", "mimeType": "application/pdf", "buffer": pdf("4501999999", "D")}])
    pg.wait_for_timeout(2500)
    pruefe(pg.locator("[data-erp-abruf-hinweis]").count() == 0, "schon eingetragen: kein Fenster")
    pruefe("Schon eingetragen" in pg.inner_text("body"), "Meldung „Schon eingetragen“")

    # 3. Anderer Index: rot
    pg.set_input_files("[data-abruf-datei]", files=[{"name": "PO_4501999998.pdf", "mimeType": "application/pdf", "buffer": pdf("4501999998", "E", "500", "2.500")}])
    pg.wait_for_selector("[data-erp-abruf-hinweis]", timeout=15000); pg.wait_for_timeout(500)
    h = pg.inner_text("[data-erp-abruf-hinweis]")
    pruefe(pg.locator("[data-erp-abruf-index='anders']").count() == 1 and "verlangt E" in h, "Index anders rot: " + h.replace("\n", " | ")[:200])
    pg.screenshot(path="/tmp/abruf-index.png")
    pg.click("[data-erp-beleg] .gf-zu"); pg.wait_for_timeout(400)
    if pg.locator("[data-nein]").count(): pg.locator("[data-nein]").last.click(); pg.wait_for_timeout(400)
    pg.evaluate("() => { while (document.querySelector('[data-erp-beleg]')) document.querySelector('[data-erp-beleg]').closest('.fenster-schleier, .dialog-huelle, body > div')?.remove(); }")

    # 4. Mit Basketball-Korb an: Hineinziehen ins Feld geht direkt, ohne Korbwurf
    import base64
    b64 = base64.b64encode(pdf("4501999997", "D", "200", "2.300", ohne_pe=True)).decode()
    pg.evaluate("() => { window.TEST.korb = true; }")
    pg.evaluate("""(b64) => {
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const dt = new DataTransfer(); dt.items.add(new File([bytes], 'PO_4501999997.pdf', { type: 'application/pdf' }));
      const el = document.querySelector('[data-abruf-ablage]'); const r = el.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.x + 20, clientY: r.y + 10 };
      el.dispatchEvent(new DragEvent('dragenter', o)); el.dispatchEvent(new DragEvent('dragover', o));
      window.__korb = !!document.querySelector('.dz-an, .dz-korb.dz-sichtbar');
      el.dispatchEvent(new DragEvent('drop', o));
    }""", b64)
    pg.wait_for_timeout(3000)
    t = pg.inner_text("body")
    pruefe("Daneben" not in t, "kein „Daneben!“ beim Ablegen ins Feld")
    pruefe("4501999997" in " ".join(werte(pg)) if pg.locator("[data-erp-abruf-hinweis]").count() else False, "Ablegen ins Feld öffnet den Auftrag mit der Fälligkeit")
    pruefe("200 Stk" in pg.inner_text("[data-erp-abruf-hinweis]") and "Preis" not in pg.inner_text("[data-erp-abruf-hinweis]"), "Menge ohne „Preis pro“ gelesen (800 ST 1,65 CHF), Preis passt")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
