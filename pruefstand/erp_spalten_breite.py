# Spaltenbreite je Person am Spaltenrand ziehen, gemerkt (1.1144.0,
# Patrick 9. Dezember 2026). Getrennt vom Verschieben der Spalte.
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

TH = ".erp-tabelle th[data-spalte='Bezeichnung']"
BR = "() => Math.round(document.querySelector(\"" + TH.replace("'", "\\'") + "\").getBoundingClientRect().width)"
BR = "() => Math.round(document.querySelector(\".erp-tabelle th[data-spalte='Bezeichnung']\").getBoundingClientRect().width)"

def ziehen(pg, dx):
    pg.evaluate("() => document.querySelector(\".erp-tabelle [data-breite-griff='Bezeichnung']\").scrollIntoView({ inline: 'center', block: 'nearest' })")
    g = pg.locator(".erp-tabelle [data-breite-griff='Bezeichnung']").bounding_box()
    x, y = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + dx / 2, y, steps=4); pg.mouse.move(x + dx, y, steps=4); pg.mouse.up()
    pg.wait_for_timeout(200)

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
        vorher_k = pg.evaluate(KOPF); vorher_z = pg.evaluate(ZEILE); w0 = pg.evaluate(BR)
        pruefe(pg.locator(".erp-tabelle [data-breite-griff]").count() >= 3, "%d: Griffe an den Spaltenköpfen" % breite)
        ziehen(pg, 120)
        w1 = pg.evaluate(BR)
        pruefe(w1 >= w0 + 100, "%d: breiter gezogen %d -> %d" % (breite, w0, w1))
        pruefe(pg.evaluate(KOPF) == vorher_k, "%d: Ziehen am Rand verschiebt keine Spalte" % breite)
        pruefe(pg.evaluate(ZEILE) == vorher_z, "%d: Ziehen am Rand sortiert nicht" % breite)
        prot = pg.evaluate("() => JSON.stringify(TEST.protokoll || [])")
        fach = '\\"bh\\"' if breite < 700 else '\\"b\\"'
        pruefe("spalten." in prot and fach in prot, "%d: Breite ans Konto geschickt (%s)" % (breite, fach))
        ziehen(pg, -60)
        w2 = pg.evaluate(BR)
        pruefe(w2 < w1 - 40, "%d: schmaler gezogen %d -> %d" % (breite, w1, w2))
        oeffnen(pg)
        w3 = pg.evaluate(BR)
        pruefe(abs(w3 - w2) <= 2, "%d: nach Neuladen gemerkt %d / %d" % (breite, w2, w3))
        if breite == 1440:
            pg.screenshot(path="/tmp/breite-pc.png")
            # Verschieben am Kopf geht weiter
            pg.drag_and_drop(".erp-tabelle th[data-spalte='Material']", ".erp-tabelle th[data-spalte='Index']"); pg.wait_for_timeout(200)
            k = pg.evaluate(KOPF)
            pruefe(k[:3] == ["Artikel-Nr.", "Material", "Index"], "Verschieben am Kopf geht weiter: %s" % k[:3])
            pruefe(abs(pg.evaluate(BR) - w2) <= 2, "Breite bleibt beim Verschieben")
            # Doppelklick auf den Rand: wieder selbstständig
            pg.locator(".erp-tabelle [data-breite-griff='Bezeichnung']").dblclick(); pg.wait_for_timeout(200)
            pruefe(pg.locator(TH + "[data-breite]").count() == 0, "Doppelklick gibt die Breite frei")
            ziehen(pg, 80)
        else:
            breite_ok = pg.evaluate("() => document.documentElement.scrollWidth <= innerWidth + 1")
            pruefe(breite_ok, "390: Seite ohne seitliches Rollen")
            pg.screenshot(path="/tmp/breite-handy.png")
        pg.click("[data-spalten-knopf]"); pg.wait_for_timeout(200)
        pg.click("[data-spalten-zurueck]"); pg.wait_for_timeout(200)
        pruefe(pg.locator(".erp-tabelle th[data-breite]").count() == 0 and pg.evaluate(KOPF) == vorher_k, "%d: Zurücksetzen setzt auch Breiten zurück" % breite)
        pruefe(not pf, "%d: keine Seitenfehler: %s" % (breite, pf))
        pg.context.close()
    br.close()

print("Fehler:", "keine" if not fehler else fehler)
