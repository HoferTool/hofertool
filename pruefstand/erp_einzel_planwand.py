# Einzelbestellung/Rahmen aus PDF (1.1310.0, Patrick 20. Dezember 2026): Geht das Übersichtsfenster
# auf, markiert die offene Planwand im HoferTool gleich den letzten Auftrag dieses Artikels.
# Erfundene Daten, PDF im Aufbau der SAP-Bestellung (wie erp_einzel_pdf.py).
import time, io
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def pdf(nr, material):
    b = io.BytesIO(); c = canvas.Canvas(b)
    def t(x, y, s): c.drawString(x, y, s)
    t(300, 800, "Bestellung"); t(60, 780, "MUSTER SA, 9999 Musterhausen")
    t(300, 760, "Bestellnummer"); t(460, 760, nr)
    t(60, 745, "Hofer & Co"); t(300, 745, "Datum"); t(460, 745, "14.12.2026")
    t(300, 730, "Ansprechpartner/in"); t(460, 730, "Mr. Muster")
    t(300, 700, "Liefertermin"); t(460, 700, "04.03.2027")
    t(40, 600, "Pos."); t(80, 600, "Material"); t(180, 600, "Bezeichnung"); t(280, 600, "Menge EH"); t(380, 600, "Preis Wäh Preis pro"); t(500, 600, "Wert in CHF")
    t(40, 580, "00010"); t(80, 580, material); t(200, 580, "FLANSCH TEST")
    t(240, 565, "500 ST"); t(340, 565, "656,00 CHF"); t(420, 565, "100 ST"); t(520, 565, "3.280,00")
    t(80, 550, "Anlage: Zeichnungsnummer " + material + " Index A")
    t(80, 480, "Gesamtnettowert ohne Mwst"); t(500, 480, "3.280,00")
    c.save(); return b.getvalue()

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
TEST.daten.jobs[1].job_number = '10007-0999'; TEST.daten.jobs[1].planned_from = '2026-03-02';
TEST.daten.jobs[4].job_number = '10007-0999';
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10007', name: 'Muster Faulhaber Probe SA', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0999', idx: 'A', bezeichnung: 'Flansch Probe', zeichnung: '416.9999.06', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '416.9999.06' } },
  { id: 'a2', art: 'hofer', nr: '10007-0888', idx: 'A', bezeichnung: 'Ohne Planwand', zeichnung: '416.8888.06', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { ident: '416.8888.06' } }];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_beleg_dateien = []; TEST.daten.hoco_parts = []; TEST.daten.kalkulationen = [];
TEST.daten.erp_belege_gewatec = [{ gw_key: 'g1', typ: 'auftrag', nr: '2025001111', datum: '2025-08-20', artikel_id: 'a1', menge: 2500, preis: 1.39, preis_pro: 1, ihre_nr: '4500000222', daten: {} },
  { gw_key: 'g2', typ: 'lieferschein', nr: '2025002222', datum: '2025-09-20', artikel_id: 'a1', menge: 2500, daten: {} }];
window.J5 = TEST.daten.jobs[4].id;
"""

def angewaehlt(pg):
    return pg.evaluate("[...document.querySelectorAll('.pw-balken--angewaehlt')].map(e => e.dataset.auftrag)")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        ctx.route(u, lambda r: r.abort())
    tool = ctx.new_page()
    tool.on("pageerror", lambda e: PFL.append("TOOL " + str(e)[:200]))
    tool.goto(f"http://127.0.0.1:{PORT}/index.html#/planwand", wait_until="domcontentloaded")
    tool.wait_for_selector(".pw-balken", timeout=15000); tool.wait_for_timeout(800)
    j5 = tool.evaluate("J5")
    erp = ctx.new_page()
    erp.on("pageerror", lambda e: PFL.append("ERP " + str(e)[:200]))
    erp.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); erp.wait_for_timeout(1500)
    erp.click("[data-erp-reiter='auftrag']"); erp.wait_for_timeout(600)

    # 1) Einzelbestellung: letzter Auftrag (jüngster Balken mit der Artikelnummer) wird markiert
    erp.set_input_files("[data-abruf-datei]", files=[{"name": "PO_4501999989.pdf", "mimeType": "application/pdf", "buffer": pdf("4501999989", "416.9999.06")}])
    erp.wait_for_selector("[data-erp-einzel]", timeout=15000)
    erp.wait_for_selector("[data-erp-einzel-planwand='anderes']", timeout=8000)
    t = erp.inner_text("[data-erp-einzel-planwand]")
    pruefe("ist markiert" in t, "Hinweis im Fenster: " + t)
    erp.wait_for_function("document.querySelector('[data-erp-einzel-frueher]') && document.querySelector('[data-erp-einzel-frueher]').innerText.includes('2025001111')", timeout=8000)
    f = erp.inner_text("[data-erp-einzel-frueher]")
    pruefe("Gewatec" in f and "2025002222" not in f, "Frühere Aufträge aus dem Gewatec-Verlauf (nur Aufträge)")
    pruefe("letzter Auftrag 2025001111 1.39" in erp.inner_text("[data-erp-einzel]"), "Preis-Hinweis gegen Gewatec-Auftrag")
    tool.wait_for_selector(".pw-balken--angewaehlt", timeout=8000); tool.wait_for_timeout(300)
    pruefe(angewaehlt(tool) == [j5], "Planwand markiert den letzten Auftrag %s (%s)" % (j5, angewaehlt(tool)))
    pruefe(tool.locator(".auftrag-dialog, [data-auftragsfenster]").count() == 0, "Auftragsfenster nicht geöffnet")
    erp.keyboard.press("Escape"); erp.wait_for_timeout(400)

    # 2) Artikel ohne Planwand-Auftrag: nur Hinweis
    erp.set_input_files("[data-abruf-datei]", files=[{"name": "PO_4501999990.pdf", "mimeType": "application/pdf", "buffer": pdf("4501999990", "416.8888.06")}])
    erp.wait_for_selector("[data-erp-einzel-planwand='ohne']", timeout=15000)
    pruefe(True, "ohne Planwand-Auftrag: Hinweis „noch kein Auftrag“")
    erp.keyboard.press("Escape"); erp.wait_for_timeout(400)

    # 3) Kein HoferTool-Fenster offen: Knopf „Planwand öffnen“
    tool.close(); erp.wait_for_timeout(300)
    erp.set_input_files("[data-abruf-datei]", files=[{"name": "PO_4501999991.pdf", "mimeType": "application/pdf", "buffer": pdf("4501999991", "416.9999.06")}])
    erp.wait_for_selector("[data-erp-einzel-planwand='keiner'] [data-erp-einzel-planwand-oeffnen], [data-erp-einzel-planwand-oeffnen]", timeout=15000)
    pruefe(True, "ohne HoferTool-Fenster: Knopf Planwand öffnen")
    br.close()

pruefe(not PFL, "keine Seitenfehler " + str(PFL))
print("Fehler:", ", ".join(fehler) if fehler else "keine")
