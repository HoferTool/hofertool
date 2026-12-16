# Mehrseitiger Lieferschein (Patrick 9. Dezember 2026): „Ware erhalten / Datum /
# Unterschrift“ nur auf der letzten Seite; Folgeseiten beginnen auf der Höhe der
# Anschrift von Seite 1 statt direkt unter dem Briefkopf. Geprüft an den
# Seitenbildern (Vorschau/Pool-Druck) und am Druckfenster des Browsers (PDF).
import time, re, os, subprocess, tempfile
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_belege.push({ id: 'ls9', typ: 'lieferschein', nr: '2026015499', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: {} });
for (let i = 1; i <= 9; i++) TEST.daten.erp_positionen.push({ id: 'll' + i, beleg_id: 'ls9', pos: i * 10, artikel_id: 'a2', menge: 10 * i, einheit: 'Stk', daten: { charge: 'C' + i } });
"""
AUS = os.environ.get("DRUCK_BILDER") or tempfile.mkdtemp()
from PIL import Image

def erste_dunkle_zeile(img, y0, y1):
    g = img.convert("L"); w, h = g.size
    for y in range(y0, y1):
        if min(g.getpixel((x, y)) for x in range(int(w * .08), int(w * .92), 3)) < 128: return y
    return None
def dunkel_im_band(img, y0, y1):
    g = img.convert("L"); w, h = g.size
    return any(min(g.getpixel((x, y)) for x in range(int(w * .08), int(w * .70), 3)) < 128 for y in range(y0, y1))

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='lieferschein']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='ls9']").click(); pg.locator("[data-erp-beleg]").last.wait_for()
    pg.locator("[data-erp-beleg]").last.locator("[data-erp-drucken]").click()
    # „Drucken“ fragt beim Lieferschein zuerst die Beilagen
    pg.wait_for_selector("[data-erp-beilagen-drucken]:not([disabled])", timeout=15000)
    pg.locator("[data-erp-beilagen-drucken]").click()
    try: pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    except Exception:
        print("DEBUG", pg.locator("[data-erp-vorschau]").all_inner_texts(), PFL, pg.locator(".meldung, #meldung").all_inner_texts()); raise
    n = int(pg.locator("[data-erp-vorschau-seiten]").get_attribute("data-erp-vorschau-seiten"))
    pruefe(n >= 2, "langer Lieferschein: %d Seiten" % n)
    import base64
    bilder = []
    for i, d in enumerate(pg.evaluate("Promise.all([...document.querySelectorAll('.erp-vorschau__seite')].map(i => fetch(i.src).then(r => r.blob()).then(b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(b); }))))")):
        f = AUS + "/bild%d.jpg" % (i + 1); open(f, "wb").write(base64.b64decode(d.split(",")[1])); bilder.append(Image.open(f))
    # Massstab: 2808 px = 297 mm; Briefkopf endet bei 35 mm, Anschrift seit 1.1275.1 49 pt (17 mm) tiefer (vorher 77 pt)
    mm = bilder[0].size[1] / 297
    ende_brief = int(36 * mm)
    for i, b in enumerate(bilder[1:], 2):
        y = erste_dunkle_zeile(b, ende_brief, b.size[1])
        pruefe(y is not None and y >= int(35 * mm + 15 * mm), "Bild Seite %d: Text beginnt %.0f mm unter dem Briefkopf" % (i, (y - 35 * mm) / mm if y else -1))
    unten = lambda b: dunkel_im_band(b, int(b.size[1] - 30 * mm), int(b.size[1] - 10 * mm))
    for i, b in enumerate(bilder[:-1], 1): pruefe(not unten(b), "Bild Seite %d: ohne Unterschriftsblock unten" % i)
    pruefe(unten(bilder[-1]), "Bild letzte Seite: Unterschriftsblock unten")

    # Druckfenster des Browsers: HTML abfangen und als PDF drucken
    pg.evaluate("window.__html = null; window.open = () => ({ document: { open(){}, write(h){ window.__html = h; }, close(){} } })")
    pg.click("[data-erp-vorschau-geraet]"); pg.wait_for_timeout(300)
    html = pg.evaluate("window.__html")
    pruefe(bool(html), "Druckfenster-HTML abgefangen")
    p2 = br.new_page()
    p2.set_content(re.sub(r"<script>[\s\S]*?</script>", "", html)); p2.wait_for_timeout(500)
    p2.emulate_media(media="print")
    pdf = AUS + "/druck.pdf"; p2.pdf(path=pdf, prefer_css_page_size=True, print_background=True)
    subprocess.run(["pdftoppm", "-r", "60", "-png", pdf, AUS + "/pdf"], check=True)
    pdfs = sorted(f for f in os.listdir(AUS) if f.startswith("pdf") and f.endswith(".png"))
    pruefe(len(pdfs) >= 2, "Browser-Druck: %d Seiten" % len(pdfs))
    pb = [Image.open(AUS + "/" + f) for f in pdfs]
    mm2 = pb[0].size[1] / 297
    for i, b in enumerate(pb[1:], 2):
        y = erste_dunkle_zeile(b, int(36 * mm2), b.size[1])
        pruefe(y is not None and y >= int(50 * mm2), "PDF Seite %d: Text beginnt %.0f mm unter dem Briefkopf" % (i, (y - 35 * mm2) / mm2 if y else -1))
    txt = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout.split("\f")
    seiten_txt = [t for t in txt if t.strip()]
    pruefe(sum("Unterschrift" in t for t in seiten_txt) == 1 and "Unterschrift" in seiten_txt[-1], "Browser-Druck: Unterschrift nur auf der letzten Seite")
    br.close()

print("Bilder in", AUS)
pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
