# FA: Begleitblatt Weiterbearbeitung und WBG aus dem FA (1.994.0, Patrick 1. Dezember 2026).
# Begleitblatt: nur die externen Arbeitsgänge (Reihenfolge des Arbeitsplans), ZA extern mit Lieferant und Bestellung, Vorschriften.
# WBG: PDF im Format der Gewatec-WBG mit Waschprogramm aus dem Arbeitsgang Waschen (CNC-Programm Nr.),
# Werkstoff-Nr. und Verpackung aus dem Artikel; „Beim Auftrag ablegen“ legt sie beim Auftrag ab. Erfundene Daten.
import time, re, os, base64, subprocess, tempfile
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_artikel.find(x => x.id === 'r1').daten.werkstoff = '1.0737';
TEST.daten.erp_artikel.push({ id: 'a9', art: 'hofer', nr: '10099-0999', idx: '002', bezeichnung: 'Mutter Ø 14 x 18 verzinkt', zeichnung: '6230000', kunde_id: 'k1', einheit: 'Stk', aktiv: true,
  arbeitsplan: [{ pos: 50, ag_code: '5 WASCHEN', bez: 'Waschen fettfrei', cnc: '9/9' }],
  daten: { zeichnung_nr: '3120000 Vers.002', rohmaterial_id: 'r1',
    vorschriften: { waschprog: '11/3', verpackung: 'Geb. HoCo klein', liefer: 'chargenrein', pruef: '100% Sichtkontrolle', materialattest: true } } });
TEST.daten.erp_belege.push(
  { id: 'f1', typ: 'fertigung', nr: '2026008601', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: {
    planwand: { maschine: 'SR-20', maschine_nr: '110' },
    ap: [{ pos: 10, ag_code: '1 MATERIAL', bez: 'Material bereitstellen' }, { pos: 20, ag_code: '2 EINR', bez: 'Maschine einrichten' },
      { pos: 40, ag_code: '4 DREH CNC', bez: 'Drehen komplett', maschine: '110 SR-20' },
      { pos: 50, ag_code: '5 WASCHEN', bez: 'Waschen fettfrei', maschine: '1002 Reinigungsanlage', cnc: '7/7' },
      { pos: 70, ag_code: 'GALV015', bez: 'Verzinken', maschine: 'Finish Oberflächen AG', extern: true, pauschal: 5, pauschal_einheit: 'Tag' },
      { pos: 80, ag_code: '7 ENDKONTR', bez: 'Endkontrolle', maschine: '1000 Kontrolle' }] } },
  { id: 'bz1', typ: 'bestellung', nr: '2026008799', partner_id: 'l2', art: 'einzel', status: 'offen', datum: '2026-11-29', daten: { bestellart: 'za', fa_id: 'f1', ag_pos: 70 } });
TEST.daten.erp_positionen.push({ id: 'fp1', beleg_id: 'f1', pos: 10, artikel_id: 'a9', menge: 2000, einheit: 'Stk', termin: '2026-12-04', daten: { idx: '002' } });
TEST.daten.jobs.push({ id: 'j-fa', job_number: '10099-0999', fa_nr: '2026008601', plan_status: 'laeuft', planned_from: '2026-11-28', planned_days: 3 });
"""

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
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile='f1']").click()
    fa = pg.locator("[data-erp-beleg='2026008601']"); fa.wait_for()
    pruefe("Programm 7/7" in fa.inner_text(), "Arbeitsplan im FA zeigt das CNC-Programm")

    # Begleitblatt
    fa.locator("[data-erp-fa-begleitblatt]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    v = pg.locator("[data-erp-vorschau]")
    pruefe(v.locator("[data-erp-vorschau-seiten]").get_attribute("data-erp-vorschau-seiten") == "1", "Begleitblatt: eine Seite")
    if os.environ.get("DRUCK_BILDER"):
        b64 = pg.evaluate("""(async () => { const i = document.querySelector('.erp-vorschau__seite'); const r = await fetch(i.src); const b = await r.blob();
          return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(b); }); })()""")
        open(os.environ["DRUCK_BILDER"] + "/begleitblatt.jpg", "wb").write(base64.b64decode(b64))
    v.locator("[data-nein]").click(); pg.wait_for_timeout(300)

    # WBG
    fa.locator("[data-erp-fa-wbg]").click()
    pg.wait_for_selector("[data-erp-wbg-ablegen]", timeout=20000); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-abrufhinweis]").count() == 0, "WBG: nichts fehlt im Artikel")
    pg.locator("[data-erp-wbg-ablegen]").click(); pg.wait_for_timeout(1500)
    dok = pg.evaluate("TEST.daten.dokumente.filter(x => x.art === 'wbg')")
    pruefe(len(dok) == 1 and dok[0].get("hoco_nr") == "10099-0999" and "2026008601" in (dok[0].get("dateiname") or ""), "WBG beim Auftrag abgelegt: %s" % [(x.get('hoco_nr'), x.get('dateiname')) for x in dok])
    job = pg.evaluate("TEST.daten.jobs.find(x => x.id === 'j-fa')")
    pruefe(bool(job.get("wbg_url")), "Auftrag hat die WBG")
    b64 = pg.evaluate("""(async () => { const k = Object.keys(TEST.dateien || {}).find(x => x.endsWith('.pdf')); if (!k) return '';
      const b = TEST.dateien[k]; return await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result.split(',')[1]); f.readAsDataURL(b); }); })()""")
    text = ""
    if b64:
        d = tempfile.mkdtemp(); pfad = os.path.join(d, "wbg.pdf"); open(pfad, "wb").write(base64.b64decode(b64))
        text = subprocess.run(["pdftotext", "-layout", pfad, "-"], capture_output=True, text=True).stdout
        groesse = subprocess.run(["pdfinfo", pfad], capture_output=True, text=True).stdout
        pruefe("419.52 x 297.6" in groesse, "WBG-Format wie im Gewatec (148 × 105 mm quer)")
        if os.environ.get("DRUCK_BILDER"): open(os.environ["DRUCK_BILDER"] + "/wbg.pdf", "wb").write(base64.b64decode(b64))
    zeilen = re.sub(r"[ \t]+", " ", text)
    for teil in ["WBG 2026008601", "Ho+Co Nr. 10099-0999", "11SMnPb37 rd 014 mm h9", "Mutter Ø 14 x 18 verzinkt", "Z-Nr.: 6230000 Ind. 002",
                 "K-Art. -Nr.: 3120000 Vers.002", "Material: 1.0737", "Waschprog-Nr.: 11/3", "Verpackungsart: Geb. HoCo klein"]:
        pruefe(teil in zeilen, "WBG enthält „%s“" % teil)
    pruefe("Kunden-Auftrag" not in zeilen, "Kunden-Auftrag Nr. vorerst weggelassen")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
