# Einstellungen → Arbeitskleider → Lieferanten (seit 1.1257.0): eigene
# Lieferantenliste nur für Kleider (Vermerk suppliers.kleider), Hinzufügen
# aus den Bestellungen, Neuer Lieferant mit Vermerk, Herausnehmen ohne
# Löschen, Auswahl im Artikel-Fenster nur Kleider-Lieferanten.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)

SAAT = """(() => { const t = setInterval(() => { if (window.TEST && TEST.daten) {
  TEST.daten.berufskleider = [{ id: 'b1', name: 'Anna Probe', daten: {}, erstellt_am: '2026-12-01' }];
  TEST.daten.suppliers.find(x => x.id === 's2').kleider = true;
  TEST.daten.berufskleider_artikel = [
    { id: 'k1', nummer: 'SP1', bezeichnung: 'Shorts Probe', stueck: 'shorts', groesse: 'M', lieferant: 'Brütsch Rüegger', beschreibung: '', archiv: false, erstellt_am: '2026-12-01T00:00:03Z' } ];
  TEST.daten.profiles.find(x => x.id === 'u1').role = 'admin';
  clearInterval(t); } }, 5); })();"""

def seite(p, breite=1440, hoehe=900):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script(SAAT)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("document.querySelector('#kopf-einstellungen') && document.querySelector('#kopf-einstellungen').click()"); pg.wait_for_timeout(600)
    pg.locator("[data-einst='arbeitskleider']").click(); pg.wait_for_timeout(800)
    pg.locator("[data-bk-teil='lieferanten']").click(); pg.wait_for_timeout(600)
    return br, pg, f

with sync_playwright() as p:
    br, pg, f = seite(p)
    pruefe("Unterreiter Lieferanten da", pg.locator("[data-bk-teil='lieferanten'][aria-selected='true']").count() == 1)
    pruefe("nur Kleider-Lieferant", pg.locator(".bs-lief").count() == 1 and pg.locator(".bs-lief", has_text="Brütsch").count() == 1)
    # Aus Bestellungen hinzufügen
    pg.locator("#lf-dazu").click(); pg.wait_for_timeout(300)
    pg.locator("[role=dialog] form select").select_option("s1")
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(800)
    pruefe("hinzugefügt (Vermerk)", pg.evaluate("TEST.daten.suppliers.find(x => x.id === 's1').kleider") == True)
    pruefe("jetzt 2 in der Liste", pg.locator(".bs-lief").count() == 2)
    # Herausnehmen löscht nicht
    pg.locator("[data-lfraus='s1']").click(); pg.wait_for_timeout(300)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(800)
    pruefe("herausgenommen, nicht gelöscht", pg.evaluate("TEST.daten.suppliers.find(x => x.id === 's1').kleider") == False
           and pg.locator(".bs-lief").count() == 1)
    pruefe("kein Löschen-Knopf", pg.locator("[data-lfweg]").count() == 0)
    # Neuer Lieferant bekommt den Vermerk
    pg.locator("#lf-neu").click(); pg.wait_for_timeout(300)
    pg.locator("[role=dialog] form input").first.fill("Textil Probe AG")
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(800)
    pruefe("neuer Lieferant mit Vermerk", pg.evaluate("(TEST.daten.suppliers.find(x => x.name === 'Textil Probe AG') || {}).kleider") == True
           and pg.locator(".bs-lief").count() == 2)
    # Artikel-Fenster: nur Kleider-Lieferanten zur Auswahl
    pg.locator("[data-bk-teil='artikel']").click(); pg.wait_for_timeout(500)
    pg.locator("tr[data-artikel='SP1'] [data-bk-bearbeiten]").click(); pg.wait_for_timeout(400)
    opt = pg.evaluate("[...document.querySelectorAll('[role=dialog] select')].map(s => [...s.options].map(o => o.text).join('|')).find(t => t.includes('kein Lieferant')) || ''")
    pruefe("Auswahl nur Kleider-Lieferanten", "Brütsch" in opt and "Textil Probe" in opt and "Vischer" not in opt)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pruefe("keine Seitenfehler", not f)
    br.close()

    br, pg, f = seite(p, 390, 844)
    pruefe("Handy: nicht breiter als Bildschirm", pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
    pg.screenshot(path="/tmp/bk-lief-handy.png") if os.environ.get("BILD") else None
    br.close()
    br, pg, f = seite(p)
    pg.screenshot(path="/tmp/bk-lief-pc.png") if os.environ.get("BILD") else None
    br.close()

print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
