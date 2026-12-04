# Suche oben „Auch im HOFER-ERP suchen“ (1.1082.0, Wunsch Patrick 4. Dezember 2026):
# Haken merken, Treffer aus Artikel, Kunden und Belegen, ein Treffer öffnet die ERP-App
# beim passenden Fenster; Planwand-Suche zeigt ERP-Treffer unter dem Feld; Externe ohne.
# Erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.erpOhneApp = true;
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10332', name: 'Gysin AG', aktiv: true, daten: {} },
  { id: 'l1', art: 'lieferant', nr: '20001', name: 'Stahl Muster', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10332-0706', kunde_id: 'k1', idx: '02', bezeichnung: 'Ring Gear', aktiv: true, daten: {}, arbeitsplan: [] },
  { id: 'a2', art: 'werkzeug', nr: 'VHM 3/8 Bohrer', idx: '', bezeichnung: 'Zahnkranzfräser', aktiv: true, daten: {}, arbeitsplan: [] }];
TEST.daten.erp_belege = [{ id: 'b1', typ: 'auftrag', nr: '500123', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-20', daten: { ihre_nr: 'PO-7788' } },
  { id: 'b2', typ: 'bestellung', nr: '700045', partner_id: 'l1', art: 'einzel', status: 'offen', datum: '2026-11-21', daten: {} }];
"""
def seite(br, saat=SAAT):
    # Am Kontext, damit auch das neue Fenster der ERP-App die Testdaten bekommt
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    ctx.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + saat))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        ctx.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return pg

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = seite(br)
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(500)
    pruefe(pg.locator("#suche-alles-erp").count() == 1, "Haken „Auch im HOFER-ERP“ da")
    pruefe(not pg.locator("#suche-alles-erp input").is_checked(), "Haken anfangs aus")
    pg.fill("#suche-alles-feld", "Gysin"); pg.wait_for_timeout(500)
    pruefe("HOFER-ERP" not in pg.inner_text("#suche-alles-liste"), "ohne Haken keine ERP-Treffer")
    pg.locator("#suche-alles-erp input").check(); pg.wait_for_timeout(1000)
    liste = pg.inner_text("#suche-alles-liste")
    pruefe("kunden und lieferanten" in liste.lower() and "Gysin AG" in liste, "Kunde gefunden")
    pruefe("10332-0706" in liste, "Artikel des Kunden gefunden")
    pruefe("Auftrag 500123" in liste, "Auftrag des Kunden gefunden")
    pruefe("700045" not in liste and "VHM" not in liste, "Fremdes nicht dabei")
    pruefe(pg.evaluate("document.activeElement && document.activeElement.id") == "suche-alles-feld", "Fokus wieder im Feld")
    # Ein Klick auf den Kunden öffnet die ERP-App mit dem Kundenfenster
    with pg.context.expect_page() as neu:
        pg.locator("[data-treffer]", has_text="Kunde 10332").first.click()
    erp = neu.value; erp.wait_for_load_state("domcontentloaded")
    pruefe("/erp/#/erp/partner/k1" in erp.url, "ERP-Adresse mit Kunde: " + erp.url)
    erp.wait_for_selector(".dialog-huelle", timeout=15000); erp.wait_for_timeout(500)
    pruefe("Gysin AG" in erp.evaluate("[...document.querySelectorAll('.dialog-huelle')].map(d => d.innerText).join(' ')"), "Kundenfenster offen")
    erp.close()

    # Haken bleibt gemerkt; eindeutiger Treffer: Enter öffnet ihn (Werkzeug über die id)
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(500)
    pruefe(pg.locator("#suche-alles-erp input").is_checked(), "Haken gemerkt")
    pg.keyboard.type("Zahnkranz")
    with pg.context.expect_page() as neu:
        pg.keyboard.press("Enter")
    erp = neu.value; erp.wait_for_load_state("domcontentloaded")
    pruefe("/erp/#/erp/artikelid/a2" in erp.url, "Enter beim einen Treffer öffnet Werkzeug: " + erp.url)
    erp.wait_for_selector(".dialog-huelle", timeout=15000); erp.wait_for_timeout(500)
    pruefe(erp.evaluate("[...document.querySelectorAll('[data-erp-artfenster] input')].some(i => i.value === 'VHM 3/8 Bohrer') || (document.querySelector('[data-erp-artfenster]') || {}).innerText.includes('VHM 3/8 Bohrer')"), "Artikelfenster Werkzeug offen")
    erp.close()

    # Beleg nach „Ihre Nr.“
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(500)
    pg.fill("#suche-alles-feld", "po-7788"); pg.wait_for_timeout(1000)
    pruefe("Auftrag 500123" in pg.inner_text("#suche-alles-liste"), "Beleg über Ihre Nr. gefunden")
    with pg.context.expect_page() as neu:
        pg.locator("[data-treffer]", has_text="500123").first.click()
    erp = neu.value; erp.wait_for_load_state("domcontentloaded")
    pruefe("/erp/#/erp/beleg/b1" in erp.url, "Beleg-Adresse: " + erp.url)
    erp.close()

    # Planwand-Suche: Treffer unter dem Feld
    pg.evaluate("location.hash = '#planwand'"); pg.wait_for_selector("#pw-inhalt"); pg.wait_for_timeout(1200)
    pg.keyboard.press("Control+f"); pg.wait_for_timeout(500)
    pruefe(pg.locator("#su-erp input").is_checked(), "Planwand: Haken da und gemerkt")
    pg.fill("#su-text", "Ring Gear"); pg.wait_for_timeout(1000)
    pruefe("10332-0706" in pg.inner_text("#su-erp-liste"), "Planwand: ERP-Artikel unter dem Feld")
    with pg.context.expect_page() as neu:
        pg.locator("[data-erp-treffer]").first.click()
    erp = neu.value; erp.wait_for_load_state("domcontentloaded")
    pruefe("/erp/#/erp/artikel/10332-0706" in erp.url, "Planwand: Hofer-Artikel über die Nr.: " + erp.url)
    erp.close()

    # Externe: kein Haken
    ext = seite(br, SAAT + "\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).role = 'extern';")
    ext.keyboard.press("Control+f"); ext.wait_for_timeout(500)
    pruefe(ext.locator("#suche-alles-erp").count() == 0 and ext.locator("#su-erp").count() == 0, "Externe: kein ERP-Haken")
    br.close()

for x in PFL: print("Seitenfehler:", x)
print("Fehler:", "keine" if not fehler and not PFL else len(fehler) + len(PFL))
