# Reiter „Stückliste“ im ERP-Artikel (1.1159.0, Patrick 9. Dezember 2026: Panikstifte sind Baugruppen,
# Stücklisten aus dem Gewatec in die Artikel). Zeigt die Teile, Teil hinzufügen, Speichern schreibt
# daten.stueckliste mit Artikel-ID. Erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10000', name: 'Muster AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [
  { id: 'bg', art: 'hofer', nr: '10000-0596', kunde_id: 'k1', idx: 'A', bezeichnung: 'Panikstift montiert', aktiv: true, arbeitsplan: [],
    daten: { stueckliste: [{ pos: 1, nr: '10000-0291', artikel_id: 't1', menge: 1, pro: 1 }] } },
  { id: 't1', art: 'hofer', nr: '10000-0291', kunde_id: 'k1', idx: 'A', bezeichnung: 'Panikdorn', aktiv: true, daten: {}, arbeitsplan: [] },
  { id: 't2', art: 'hofer', nr: '10000-0589', kunde_id: 'k1', idx: 'A', bezeichnung: 'Bolzen', aktiv: true, daten: {}, arbeitsplan: [] }];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp/artikel", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.locator("input.erp-suche").first.fill("10000-0596"); pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile='bg']").first.click(); pg.wait_for_selector("[data-erp-artfenster]"); pg.wait_for_timeout(700)
    reiter = pg.locator("[data-erp-artfenster] button", has_text="Stückliste")
    pruefe(reiter.count() == 1 and "(1)" in reiter.first.inner_text(), "Reiter Stückliste mit Anzahl: %s" % reiter.all_inner_texts())
    reiter.first.click(); pg.wait_for_selector("[data-erp-art-stueckliste]")
    pruefe("Panikdorn" in pg.locator("[data-erp-sl-zeile='0']").inner_text(), "Teil mit Bezeichnung")
    pg.click("[data-erp-sl-neu]")
    pg.fill("[data-erp-sl-zeile='1'] [data-erp-sl-feld='nr']", "10000-0589")
    pg.fill("[data-erp-sl-zeile='1'] [data-erp-sl-feld='menge']", "2")
    pg.wait_for_timeout(200)
    pruefe("Bolzen" in pg.locator("[data-erp-sl-zeile='1']").inner_text(), "neues Teil zeigt Bezeichnung")
    pg.click("[data-erp-speichern]"); pg.wait_for_timeout(1200)
    sl = pg.evaluate("(TEST.daten.erp_artikel.find(a => a.id === 'bg').daten || {}).stueckliste")
    pruefe(sl and len(sl) == 2 and sl[1]["artikel_id"] == "t2" and sl[1]["menge"] == 2, "gespeichert mit Artikel-ID und Menge: %s" % sl)
    b = pg.locator("[data-erp-artfenster]").bounding_box()
    pruefe(b and b["width"] <= 1440, "Fenster nicht breiter als der Bildschirm")
    pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
