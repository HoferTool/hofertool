# Kalkulationsliste zeigt je Staffel Menge und Preis (1.1138.0, Wunsch
# Patrick 9. Dezember 2026); alte Vorschau ohne „preise“ zeigt weiter einen Preis.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """;\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };
TEST.daten.kalk_maschinen = [];
TEST.daten.kalkulationen = [{ id: 'alt1', nr: '20190001', kunde: 'Altkunde AG', artikel: 'A1', geaendert_am: '2025-01-01T08:00:00Z',
  daten: { kopf: { kunde: 'Altkunde AG', artikel: 'A1' } }, vorschau: { mengen: [500, 1000], preis: 4.5, waehrung: 'CHF', pe: 1 } },
 { id: 'neu2', nr: '20260002', kunde: 'Altkunde AG', artikel: 'A1', geaendert_am: '2026-12-01T08:00:00Z',
  daten: { kopf: { kunde: 'Altkunde AG', artikel: 'A1' } }, vorschau: { mengen: [100, 1000], preis: 9.5, preise: [9.5, 6.25], waehrung: 'CHF', pe: 1 } }];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1400, "height": 1000})
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/kalkulation", wait_until="domcontentloaded")
    pg.wait_for_selector("#kalk-beispiel", timeout=20000)
    pg.click("#kalk-beispiel"); pg.wait_for_selector("#kalk-band .kalk-band__staffel"); pg.wait_for_timeout(600)
    pg.click("#kalk-speichern"); pg.wait_for_timeout(800)
    v = pg.evaluate("() => (TEST.daten.kalkulationen.find(k => k.nr === '20225174') || {}).vorschau")
    pruefe(v and [round(x, 4) for x in v.get("preise", [])] == [3.8, 3.92] and v.get("mengen") == [8000, 2500], "Vorschau speichert Preis je Staffel: %s" % v)
    pg.click("#kalk-zurueck"); pg.wait_for_timeout(400)
    pg.fill("#kalk-suche", "20"); pg.wait_for_timeout(600)
    z = pg.locator(".kalk-liste__zeile[data-kalk]").filter(has_text="20225174")
    t = z.locator(".kalk-liste__preis").inner_text()
    pruefe("8'000 Stk" in t and "3.80" in t and "2'500 Stk" in t and "3.92" in t, "Liste zeigt Menge und Preis je Staffel: %r" % t)
    pruefe(z.locator("[data-staffelpreis]").count() == 2, "zwei Staffelpreise")
    t2 = pg.locator(".kalk-liste__zeile").filter(has_text="20190001").locator(".kalk-liste__preis").inner_text()
    pruefe(t2.strip() == "4.50", "alte Vorschau zeigt einen Preis: %r" % t2)
    pg.screenshot(path="/tmp/kalk-staffelpreise-pc.png")
    pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(400)
    breit = pg.evaluate("document.scrollingElement.scrollWidth")
    pruefe(breit <= 390, "Handy ohne seitliches Rollen: %s" % breit)
    pruefe(not z.locator(".kalk-liste__staffeln").is_visible(), "Handy: Mengen nur einmal (beim Preis)")
    pg.screenshot(path="/tmp/kalk-staffelpreise-handy.png")
    # Frühere Kalkulationen eines Artikels: Staffelpreise und Klick öffnet
    pg.set_viewport_size({"width": 1400, "height": 1000}); pg.wait_for_timeout(300)
    pg.locator(".kalk-liste__zeile").filter(has_text="20190001").click()
    pg.wait_for_selector("[data-kalk-reiter='kopf']"); pg.locator("[data-kalk-reiter='kopf']").click()
    pg.wait_for_selector("#kalk-artikel-da", timeout=10000)
    li = pg.locator("[data-kalk-frueher='neu2']")
    t = li.inner_text() if li.count() else ""
    pruefe("100 Stk 9.50" in t and "1'000 Stk 6.25" in t, "frühere Kalkulation mit Staffelpreisen: %r" % t)
    if li.count(): li.click()
    pg.wait_for_timeout(1500)
    if pg.locator("button[data-w='nein']").count(): pg.click("button[data-w='nein']"); pg.wait_for_timeout(1200)
    pruefe(pg.input_value("#kalk-nr") == "20260002", "Klick öffnet die Kalkulation: %s" % pg.input_value("#kalk-nr"))
    pg.screenshot(path="/tmp/kalk-frueher.png")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
