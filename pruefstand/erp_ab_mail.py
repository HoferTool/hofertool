# AB wie die Rechnung (1.1217.0, Patrick 13. Dezember 2026): Kundenbestellung (PDF) hineinziehen,
# beim Drucken und bei „PDF + Mail“ kommt sie im selben Dokument unter die AB; das PDF heisst
# „Auftragsbestätigung <Nr>.pdf“ und liegt im Auftragsordner. Erfundene Daten.
import time, re, os, tempfile
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

# Kleine Bestellung mit zwei Seiten (Hoch- und Querformat)
def mini_pdf():
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 5 0 R >>"]
    strom = "0 0 1 rg 50 50 200 100 re f"
    objs.append("<< /Length %d >>\nstream\n%s\nendstream" % (len(strom), strom))
    out = "%PDF-1.4\n"; pos = []
    for i, o in enumerate(objs):
        pos.append(len(out)); out += "%d 0 obj\n%s\nendobj\n" % (i + 1, o)
    x = len(out)
    out += "xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + "".join("%010d 00000 n \n" % p for p in pos)
    out += "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x)
    return out.encode("latin-1")
PDF = os.path.join(tempfile.mkdtemp(), "Bestellung 4600000425.pdf")
open(PDF, "wb").write(mini_pdf())

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.app_config.push({ schluessel: 'erp_druck', wert: JSON.stringify({ standard: { ab: { drucker: 'geraet', vorschau: false } } }) });
TEST.daten.druckauftraege = [];
TEST.daten.erp_beleg_dateien = [];
{ const k = TEST.daten.erp_partner.find(x => x.id === 'k1') || {};
  k.daten = { ...(k.daten || {}), mail: 'info@muster.invalid', kontakte: [{ name: 'Muster', mail: 'einkauf@muster.invalid' }] }; }
"""
ZAEHLEN = "window.print = function () { try { const t = window.top; t.__gedruckt = (t.__gedruckt || 0) + 1; } catch (e) {} };"

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True); ctx.add_init_script(ZAEHLEN)
    pg = ctx.new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    oben = lambda: pg.locator("[data-erp-beleg]").last
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='ab1'], [data-erp-zeile^='ab1:']").first.click(); oben().wait_for()

    pruefe(oben().locator("[data-erp-ab-best]").count() == 1 and oben().locator("[data-erp-ab-mail]").count() == 1, "Feld „Bestellung anhängen“ und „PDF + Mail“ in der AB")

    # Hineinziehen (Drop auf das Feld)
    daten = list(open(PDF, "rb").read())
    oben().locator("[data-erp-ab-best]").evaluate("""(el, b) => { const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(b)], 'Bestellung 4600000425.pdf', { type: 'application/pdf' }));
      el.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""", daten)
    pg.wait_for_timeout(300)
    pruefe("Bestellung 4600000425.pdf" in oben().locator("[data-erp-ab-best]").inner_text(), "Bestellung per Ziehen angehängt")

    # Drucken: ein Druckauftrag mit AB und Bestellung, Titel = Auftragsbestätigung <Nr>
    oben().locator("[data-erp-ab-drucken]").click()
    pg.wait_for_function("(TEST.rahmenTitel || []).length >= 1", timeout=20000); pg.wait_for_timeout(1500)
    titel = pg.evaluate("TEST.rahmenTitel")
    pruefe(titel[-1] == "Auftragsbestätigung 2026000640", "Druckauftrag heisst „Auftragsbestätigung 2026000640“: %s" % titel)
    bilder = pg.evaluate("(() => { const r = [...document.querySelectorAll('iframe[data-erp-druckrahmen]')].pop(); return r ? (r.srcdoc.match(/<img /g) || []).length : 0; })()")
    pruefe(bilder >= 3, "Druck enthält AB und beide Seiten der Bestellung: %s Seiten" % bilder)
    pruefe(pg.locator("[data-erp-vorschau]").count() == 0 and not pg.evaluate("TEST.daten.druckauftraege.length"), "keine Vorschau, kein Pool-Auftrag")

    # PDF + Mail: Ordner, PDF mit Bestellung darunter, .eml an den Ansprechpartner
    pg.evaluate("""() => { window.__abgelegt = []; window.__dateien = {}; TEST.abOrdner = { name: 'Auftrag', getFileHandle: async (n, o) => {
      if (!window.__dateien[n] && !(o && o.create)) throw new DOMException('fehlt', 'NotFoundError');
      return { getFile: async () => window.__dateien[n], createWritable: async () =>
      ({ write: async (b) => { window.__abgelegt.push([n, b.size]); window.__dateien[n] = new File([b], n, { type: 'application/pdf' }); }, close: async () => {} }) }; } }; }""")
    # Abfrage „ablegen?“ (1.1224.0): „Nein“ macht nur die Mail, der Ordner bleibt leer
    oben().locator("[data-erp-ab-mail]").click()
    pg.locator(".dialog [data-w='nein']").wait_for(timeout=5000)
    pruefe("G:\\Auftrag" in pg.locator(".dialog").last.inner_text(), "Abfrage nennt G:\\Auftrag")
    with pg.expect_download(timeout=30000) as dl0:
        pg.locator(".dialog [data-w='nein']").click()
    pruefe(dl0.value.suggested_filename.endswith(".eml") and pg.evaluate("window.__abgelegt.length") == 0, "„Nein“: Mail ja, nichts im Ordner")
    # Escape bricht ganz ab
    oben().locator("[data-erp-ab-mail]").click(); pg.locator(".dialog [data-w='ja']").wait_for(timeout=5000)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    pruefe(pg.evaluate("window.__abgelegt.length") == 0 and pg.locator(".dialog [data-w]").count() == 0, "Escape: abgebrochen, nichts abgelegt")
    with pg.expect_download(timeout=30000) as dl:
        oben().locator("[data-erp-ab-mail]").click(); pg.locator(".dialog [data-w='ja']").click()
    name = dl.value.suggested_filename
    eml = open(dl.value.path(), "rb").read().decode("latin-1")
    pruefe(name == "Auftragsbestätigung 2026000640.eml", "Mail-Datei: %s" % name)
    ab = pg.evaluate("window.__abgelegt")
    pruefe(len(ab) == 1 and ab[0][0] == "Auftragsbestätigung 2026000640.pdf", "PDF im Auftragsordner: %s" % ab)
    s = pg.evaluate("TEST.abSeiten")
    pruefe(s and s["gesamt"] == s["ab"] + 2, "Bestellung im selben PDF unter der AB: %s" % s)
    pruefe("To: einkauf@muster.invalid" in eml and "X-Unsent: 1" in eml, "Mail an den Ansprechpartner aus „Ihr Zeichen“, als Entwurf")
    m = pg.evaluate("TEST.abMail")
    pruefe("Auftragsbestätigung 2026000640" in m["text"] and "4600000425" in m["text"], "Mailtext nennt AB und Bestellung")

    # Verlauf: zweite AB (z.B. Abruf) kommt hinten an die Datei im Ordner, die Mail hat nur die neue
    with pg.expect_download(timeout=30000) as dl3:
        oben().locator("[data-erp-ab-mail]").click(); pg.locator(".dialog [data-w='ja']").click()
    v = pg.evaluate("TEST.abVerlauf"); s3 = pg.evaluate("TEST.abSeiten")
    pruefe(v and v["vorher"] == 4 and v["gesamt"] == 8 and s3["gesamt"] == 4, "Datei im Ordner um die neue AB erweitert (%s), Mail nur neu (%s)" % (v, s3))
    pruefe(len(pg.evaluate("Object.keys(window.__dateien)")) == 1, "weiterhin eine Datei im Ordner")

    # Entfernen
    oben().locator("[data-erp-ab-best-weg]").click(); pg.wait_for_timeout(200)
    pruefe("Bestellung anhängen" in oben().locator("[data-erp-ab-best]").inner_text(), "Bestellung wieder entfernt")

    # Dauerhaft beim Auftrag (1.1219.0): Zeile in erp_beleg_dateien, Datei in der Ablage, im Kopf zu öffnen
    gesp = pg.evaluate("TEST.daten.erp_beleg_dateien.map(x => ({ beleg_id: x.beleg_id, name: x.name, pfad: x.pfad }))")
    pruefe(len(gesp) == 1 and gesp[0]["name"] == "Bestellung 4600000425.pdf" and gesp[0]["pfad"].startswith("erp/bestellungen/"), "Bestellung beim Auftrag gespeichert: %s" % gesp)
    pruefe(oben().locator("[data-erp-ab-gesp-knopf]").count() == 1 and "(1)" in oben().locator("[data-erp-ab-gesp-knopf]").inner_text(), "Knopf „Bestellungen (1)“ sichtbar, auch nach Entfernen fürs Drucken")
    oben().locator("[data-erp-ab-gesp-knopf]").click(); pg.wait_for_timeout(200)
    pruefe(oben().locator("[data-erp-ab-gesp-oeffnen]").count() == 1 and "4600000425" in oben().locator("[data-erp-ab-gesp]").inner_text(), "Liste klappt auf und zeigt die Bestellung")
    oben().locator("[data-erp-ab-gesp-oeffnen]").first.click(); pg.wait_for_timeout(600)
    pruefe(pg.locator(".betrachter").count() >= 1, "Klick öffnet die gespeicherte Bestellung")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    # Fenster zu und wieder auf: Bestellung bleibt
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    if pg.locator("[data-erp-beleg]").count(): pg.locator("[data-erp-beleg]").last.locator("[data-fenster-zu], .fenster-zu").first.click(); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='ab1'], [data-erp-zeile^='ab1:']").first.click(); oben().wait_for(); pg.wait_for_timeout(600)
    pruefe(oben().locator("[data-erp-ab-gesp-knopf]").count() == 1, "nach Neuöffnen ist die Bestellung noch da")
    oben().locator("[data-erp-ab-gesp-knopf]").click(); pg.wait_for_timeout(200)
    pruefe("Bestellung anhängen" in oben().locator("[data-erp-ab-best]").inner_text(), "gespeicherte kommt nicht von selbst in den Druck")
    oben().locator("[data-erp-ab-gesp-weg]").first.click(); pg.wait_for_timeout(300)
    pg.locator(".dialog-huelle").last.locator(".knopf--gefahr").click(); pg.wait_for_timeout(600)
    pruefe(pg.evaluate("TEST.daten.erp_beleg_dateien.length") == 0 and oben().locator("[data-erp-ab-gesp-knopf]").count() == 0, "Löschen nach einer Nachfrage")

    # Auftrag im eigenen Browserfenster: die Datei gehört dorthin (Fehler „`pdf` must be of type …“, 1.1217.1)
    body2 = body + ";\nTEST.eigenesFenster = true;\n"
    pg.unroute("**/cdn.jsdelivr.net/**")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body2))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    with pg.expect_popup() as po: pg.locator("[data-erp-zeile='ab1'], [data-erp-zeile^='ab1:']").first.click()
    w = po.value; w.wait_for_selector("[data-erp-ab-best]", timeout=10000)
    w.locator("[data-erp-ab-best]").evaluate("""(el, b) => { const dt = new DataTransfer();
      dt.items.add(new File([new Uint8Array(b)], 'Bestellung.pdf', { type: 'application/pdf' }));
      el.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }""", daten)
    w.wait_for_timeout(300)
    pg.evaluate("""() => { window.__abgelegt = []; TEST.abSeiten = null; window.__dateien = {}; TEST.abOrdner = { name: 'Auftrag', getFileHandle: async (n, o) => {
      if (!window.__dateien[n] && !(o && o.create)) throw new DOMException('fehlt', 'NotFoundError');
      return { getFile: async () => window.__dateien[n], createWritable: async () =>
      ({ write: async (b) => { window.__abgelegt.push([n, b.size]); window.__dateien[n] = new File([b], n, { type: 'application/pdf' }); }, close: async () => {} }) }; } }; }""")
    with w.expect_download(timeout=30000) as dl2:
        w.locator("[data-erp-ab-mail]").click(); w.locator(".dialog [data-w='ja']").click()
    s2 = pg.evaluate("TEST.abSeiten")
    pruefe(dl2.value.suggested_filename.endswith(".eml") and s2 and s2["gesamt"] == s2["ab"] + 2, "eigenes Fenster: Mail mit Bestellung im PDF: %s" % s2)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
