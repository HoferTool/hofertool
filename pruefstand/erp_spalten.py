# Spalten je Liste selbst anordnen und ausblenden, je Person gemerkt
# (1.1134.0, Patrick 9. Dezember 2026).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = []; TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = [];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
TEST.daten.kalkulationen = []; TEST.daten.kalk_maschinen = [];
TEST.daten.erp_artikel = [];
for (let i = 1; i <= 5; i++) TEST.daten.erp_artikel.push({ id: 'a' + i, art: 'hofer', nr: '10007-000' + i, idx: 'X' + i, bezeichnung: 'Teil ' + i, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} });
TEST.erpAlle = true;
"""

def oeffnen(pg, dunkel=False):
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    if dunkel: pg.evaluate("document.body.classList.add('dunkel')")
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='stamm']")
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(500)

KOPF = "() => [...document.querySelectorAll('.erp-tabelle thead th')].map(t => t.innerText.replace(/[▲▼]/g, '').trim()).filter(t => t && t !== '⋮')"
ZEILE = "() => [...document.querySelector('.erp-tabelle tbody tr').cells].map(c => c.innerText.trim())"

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe in [(1440, 900), (390, 800)]:
        pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
        pf = []
        pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        oeffnen(pg)
        vorher = pg.evaluate(KOPF)
        pruefe(vorher[:3] == ["Artikel-Nr.", "Index", "Bezeichnung"], "%d: Grundordnung %s" % (breite, vorher[:4]))
        pg.click("[data-spalten-knopf]"); pg.wait_for_selector("[data-spalten-fenster]")
        r = pg.evaluate("() => { const b = document.querySelector('[data-spalten-fenster]').getBoundingClientRect(); return [b.left, b.right, innerWidth]; }")
        pruefe(r[0] >= 0 and r[1] <= r[2], "%d: Fenster ganz auf dem Bildschirm %s" % (breite, r))
        if breite == 1440: pg.screenshot(path="/tmp/spalten-pc.png")
        # Bezeichnung ausblenden, Index nach vorne
        pg.locator("[data-spalte-eintrag='Bezeichnung'] input").click(); pg.wait_for_timeout(150)
        pg.locator("[data-spalte-eintrag='Index'] button[title='Nach vorne']").click(); pg.wait_for_timeout(150)
        k = pg.evaluate(KOPF); z = pg.evaluate(ZEILE)
        pruefe(k[:2] == ["Index", "Artikel-Nr."] and "Bezeichnung" not in k, "%d: Index vorne, Bezeichnung weg: %s" % (breite, k[:4]))
        pruefe(z[0] == "X1" and z[1] == "10007-0001" and "Teil 1" not in z, "%d: Zellen folgen den Köpfen: %s" % (breite, z[:3]))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(150)
        pruefe(pg.locator("[data-spalten-fenster]").count() == 0, "%d: Escape schliesst das Spaltenfenster" % breite)
        prot = pg.evaluate("() => JSON.stringify(TEST.protokoll || []).includes('spalten.')")
        pruefe(prot, "%d: Einstellung ans Konto geschickt" % breite)
        # Nach dem Neuladen gleich
        oeffnen(pg)
        k = pg.evaluate(KOPF)
        pruefe(k[:2] == ["Index", "Artikel-Nr."] and "Bezeichnung" not in k, "%d: nach Neuladen gemerkt: %s" % (breite, k[:3]))
        if breite == 1440:
            # Ziehen am Spaltenkopf: Material vor Index
            pg.drag_and_drop(".erp-tabelle th[data-spalte='Material']", ".erp-tabelle th[data-spalte='Index']"); pg.wait_for_timeout(200)
            k = pg.evaluate(KOPF)
            pruefe(k[:2] == ["Material", "Index"], "Ziehen am Kopf verschiebt: %s" % k[:3])
            # Sortieren klappt weiter
            pg.locator(".erp-tabelle th[data-spalte='Artikel-Nr.']").click(); pg.wait_for_timeout(150)
            pg.locator(".erp-tabelle th[data-spalte='Artikel-Nr.']").click(); pg.wait_for_timeout(200)
            z = pg.evaluate(ZEILE)
            pruefe("10007-0005" in z, "Sortieren nach verschobener Spalte: %s" % z[:3])
            oeffnen(pg, dunkel=True)
            pg.click("[data-spalten-knopf]"); pg.wait_for_timeout(200)
            pg.screenshot(path="/tmp/spalten-dunkel.png")
        else:
            pg.click("[data-spalten-knopf]"); pg.wait_for_timeout(200)
        pg.click("[data-spalten-zurueck]"); pg.wait_for_timeout(200)
        k = pg.evaluate(KOPF)
        pruefe(k == vorher, "%d: Zurücksetzen bringt die Grundordnung: %s" % (breite, k[:3]))
        breite_ok = pg.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1")
        pruefe(breite_ok or breite > 1000, "%d: Seite ohne seitliches Rollen" % breite)
        pruefe(not pf, "%d: keine Seitenfehler: %s" % (breite, pf))
        pg.context.close()
    br.close()

print("Fehler:", "keine" if not fehler else fehler)
