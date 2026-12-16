# Arbeitskleider (seit 1.1253.0): Musterbilder in den Spaltenköpfen der
# Übersicht und Knopf „PDF zum Ausfüllen“ (nur Personen mit Lücken,
# Hofer-Briefkopf). Mit ausgedachten Namen.
import time, os, base64, io
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
from PIL import Image
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)

b = io.BytesIO(); Image.new("RGB", (120, 160), (20, 40, 120)).save(b, "JPEG")
BILD = "data:image/jpeg;base64," + base64.b64encode(b.getvalue()).decode()
SAAT = """(() => { const t = setInterval(() => { if (window.TEST && TEST.daten) {
  TEST.daten.berufskleider = [
    { id: 'b1', name: 'Anna Probe', kategorie: 'qs', daten: { hoodie: { x: true, g: 'M', n: '2' }, tshirt: { x: true, g: 'S' }, bund: { x: true, g: '50' } }, erstellt_am: '2026-12-01' },
    { id: 'b2', name: 'Beat Muster', kategorie: 'buero', daten: { hoodie: { x: true }, tshirt: { x: true, g: 'L' } }, erstellt_am: '2026-12-01' },
    { id: 'b3', name: 'Cora Leer', daten: {}, erstellt_am: '2026-12-01' } ];
  for (let i = 1; i <= 11; i++) TEST.daten.berufskleider.push({ id: 'p' + i, name: 'Prod Person ' + i, kategorie: 'produktion', daten: { hoodie: { x: true, g: 'L', n: '1' } }, erstellt_am: '2026-12-01' });
  TEST.daten.berufskleider_artikel = [
    { id: 'a1', nummer: '536292', bezeichnung: 'Sweatjacke Probe', stueck: 'hoodie', groesse: '', archiv: false, bild: 'BILD', erstellt_am: '2026-12-01T00:00:01Z' },
    { id: 'a9', nummer: '536547.0400', bezeichnung: 'Bundhose Probe', stueck: 'bund', groesse: '48', lieferant: 'Brütsch Rüegger', archiv: false, erstellt_am: '2026-12-01T00:00:02Z' } ];
  TEST.daten.berufskleider.push({ id: 'b9', name: 'Zora Hose', kategorie: 'qs', daten: { bund: { x: true, g: '48', a: '536547.0400' } }, erstellt_am: '2026-12-01' });
  clearInterval(t); } }, 5); })();""".replace("BILD", BILD)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script(SAAT)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
    pg.locator("[data-einst='arbeitskleider']").click(); pg.wait_for_timeout(800)
    pg.locator("[data-bk-teil='uebersicht']").click(); pg.wait_for_timeout(500)
    pruefe("Musterbild im Kopf Hoodie", pg.locator(".bk__ueb th img.bk__ueb-muster").count() == 1)
    if os.environ.get("BILD"): pg.screenshot(path="/tmp/bk-ueb.png")
    # Bestellen eines Artikels, der nur bei den Arbeitskleidern steht: legt ihn im Artikelstamm an
    pg.locator("[data-bk-bestellen-ueb='bund']").first.click()
    try: pg.wait_for_selector("#pd-ja", timeout=5000); offen = True
    except Exception: offen = False
    pruefe("Bestellen ohne Suchfenster", offen)
    st = pg.evaluate("TEST.daten.articles.filter(x => x.article_number === '536547.0400')")
    pruefe("Artikel im Stamm angelegt mit Lieferant", len(st) == 1 and st[0].get("supplier_id") == "s2" and st[0].get("kleider") == True)
    pruefe("verknüpft", pg.evaluate("TEST.daten.berufskleider_artikel.find(x => x.id === 'a9').artikel_id") == st[0]["id"] if st else False)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    with pg.expect_download(timeout=20000) as dl:
        pg.locator("#bk-formular").click()
    pfad = "/tmp/bk-formular.pdf"; dl.value.save_as(pfad)
    roh = open(pfad, "rb").read()
    pruefe("PDF erzeugt", roh[:4] == b"%PDF" and "Ausf" in dl.value.suggested_filename)
    try:
        import fitz
        dok = fitz.open(pfad)
        pruefe("je Abteilung ein Blatt (QS, Produktion, Büro, ohne)", dok.page_count == 4)
        pruefe("Produktion ganz auf einem Blatt", "Produktion" in dok[1].get_text() and "Prod Person 11" in dok[1].get_text())
        txt = "".join(s.get_text() for s in dok)
        pruefe("nur Personen mit Lücken", "Beat Muster" in txt and "Anna Probe" not in txt)
        pruefe("Titel und Felder", "bitte ergänzen" in txt and "hab ich" in txt)
        if os.environ.get("BILD"): [dok[i].get_pixmap(dpi=80).save("/tmp/bk-formular%d.png" % i) for i in range(dok.page_count)]
    except ImportError:
        pass
    # Normales PDF der Übersicht: alle Personen, keine Felder zum Ausfüllen
    with pg.expect_download(timeout=20000) as dl2:
        pg.locator("#bk-pdf").click()
    pfad2 = "/tmp/bk-uebersicht.pdf"; dl2.value.save_as(pfad2)
    try:
        import fitz
        dok2 = fitz.open(pfad2); t2 = "".join(x.get_text() for x in dok2)
        pruefe("Übersicht-PDF mit allen, ohne Ausfüllen", "Anna Probe" in t2 and "Prod Person 11" in t2 and "hab ich" not in t2 and "Übersicht" in t2)
        if os.environ.get("BILD"): dok2[0].get_pixmap(dpi=80).save("/tmp/bk-uebersicht.png")
    except ImportError:
        pass
    pruefe("keine Seitenfehler", not f)
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
