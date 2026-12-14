# Einstellungen → Arbeitskleider (seit 1.1238.0): Reiter für alle ausser
# Externen, Personen erfassen, Grössen speichern, Übersicht, Summen,
# Entfernen mit einer Nachfrage, Rückgängig. Mit ausgedachten Namen.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)

SAAT = """(() => { const t = setInterval(() => { if (window.TEST && TEST.daten) {
  TEST.daten.berufskleider = [
    { id: 'b1', name: 'Anna Probe', daten: { bund: { g: '46', n: '2' }, schuhe: { g: '42', d: '2025-07-03' } }, erstellt_am: '2026-12-01' },
    { id: 'b2', name: 'Beat Muster', daten: { bund: { g: '46' }, hoodie: { g: 'L', a: '536292', n: '1' } }, erstellt_am: '2026-12-01' },
    { id: 'b3', name: 'Cora Leer', daten: {}, erstellt_am: '2026-12-01' } ];
  ROLLE
  clearInterval(t); } }, 5); })();"""

def seite(p, rolle, breite=1440, hoehe=900):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script(SAAT.replace("ROLLE", "TEST.daten.profiles.find(x => x.id === 'u1').role = '" + rolle + "';"))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return br, pg, f

with sync_playwright() as p:
    # Mitarbeiter sieht und ändert
    br, pg, f = seite(p, "mitarbeiter")
    pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
    pruefe("Reiter Arbeitskleider für Mitarbeiter", pg.locator("[data-einst='arbeitskleider']").count() == 1)
    pg.locator("[data-einst='arbeitskleider']").click(); pg.wait_for_timeout(800)
    txt = pg.inner_text("#einst-inhalt")
    pruefe("drei Personen", "Anna Probe" in txt and "Beat Muster" in txt and "Cora Leer" in txt and "3 Personen" in txt)
    pruefe("eine ohne Grössen", "1 ohne erfasste" in txt)
    pg.locator(".bk__person", has_text="Cora Leer").click(); pg.wait_for_timeout(300)
    pg.select_option("#bk-tshirt-g", "XL"); pg.wait_for_timeout(500)
    d = pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').daten")
    pruefe("T-Shirt XL gespeichert", d.get("tshirt", {}).get("g") == "XL")
    pg.fill("#bk-tshirt-n", "5"); pg.locator("#bk-name").click(); pg.wait_for_timeout(500)
    d = pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').daten")
    pruefe("Anzahl 5 gespeichert", d.get("tshirt", {}).get("n") == "5")
    pg.select_option("#bk-shorts-g", "M"); pg.wait_for_timeout(400)
    pruefe("BRW-Nummer zu Shorts M", "SP439926" in pg.inner_text(".bk__bearbeiten"))
    pg.fill("#bk-name", "Cora Voll"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    pruefe("Name geändert", pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').name") == "Cora Voll")
    # Strg + Z nimmt den Namen zurück
    pg.locator(".bk__teile").click(); pg.keyboard.press("Control+z"); pg.wait_for_timeout(1200)
    pruefe("Rückgängig: Name zurück", pg.evaluate("TEST.daten.berufskleider.find(x => x.id === 'b3').name") == "Cora Leer")

    # Übersicht und Summen
    pg.locator("[data-bk-teil='uebersicht']").click(); pg.wait_for_timeout(300)
    pruefe("Übersicht mit Datum", "03.07.2025" in pg.inner_text(".bk__tabelle"))
    pruefe("Übersicht ohne seitliches Rollen des Fensters",
           pg.evaluate("document.querySelector('.dialog--einstellungen').scrollWidth <= document.querySelector('.dialog--einstellungen').clientWidth + 1"))
    pg.locator("[data-bk-teil='summen']").click(); pg.wait_for_timeout(300)
    s = pg.inner_text(".bk__summen")
    pruefe("Summe Bundhosen 46 = 3", "Bundhosen Planam Norrit3 Stk." in s.replace("\n", "") and "46\n\n3" in s or "463" in s.replace("\n", "").replace(" ", ""))
    pg.locator("[data-bk-teil='nummern']").click(); pg.wait_for_timeout(300)
    pruefe("Bestellnummern", "Texova" in pg.inner_text(".bk__nummern"))

    # Neue Person und entfernen
    pg.locator("[data-bk-teil='erfassen']").click(); pg.wait_for_timeout(200)
    pg.locator("#bk-neu").click(); pg.wait_for_timeout(600)
    pruefe("neue Person angelegt", pg.evaluate("TEST.daten.berufskleider.length") == 4)
    pg.locator("#bk-weg").click(); pg.wait_for_timeout(300)
    pg.locator("[data-ja]").click(); pg.wait_for_timeout(600)
    pruefe("entfernt nach einer Nachfrage", pg.evaluate("TEST.daten.berufskleider.length") == 3)
    pg.screenshot(path="/tmp/bk-pc.png") if os.environ.get("BILD") else None
    pruefe("keine Seitenfehler", not f); print(f) if f else None
    br.close()

    # Externe sehen den Reiter nicht
    br, pg, f = seite(p, "extern")
    vorhanden = pg.evaluate("!!document.querySelector('#kopf-einstellungen')")
    if vorhanden:
        pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
    pruefe("Extern ohne Arbeitskleider", pg.locator("[data-einst='arbeitskleider']").count() == 0)
    br.close()

    # Handy: kein seitliches Rollen
    br, pg, f = seite(p, "admin", 390, 844)
    pg.evaluate("document.querySelector('#kopf-einstellungen') && document.querySelector('#kopf-einstellungen').click()"); pg.wait_for_timeout(600)
    pg.locator("[data-einst='arbeitskleider']").click(); pg.wait_for_timeout(800)
    pruefe("Handy: Fenster nicht breiter als Bildschirm",
           pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"))
    pg.screenshot(path="/tmp/bk-handy.png") if os.environ.get("BILD") else None
    br.close()

print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
