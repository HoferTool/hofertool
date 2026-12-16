# ZA extern anlegen: Nettogewicht überschreibbar (1.1274.0, Patrick 16. Dezember 2026: „wenn ich einen za extern
# anlege, will ich das nettogewicht noch überschreiben können“). Vorschlag Teilegewicht × Menge, eigener Wert
# wird in der Position gespeichert und gedruckt.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = [{ id: 'l1', art: 'lieferant', nr: '70001', name: 'Stahl AG', aktiv: true, daten: {} }];
TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_bewegungen = [];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: { gewicht: 0.05 } }];
const ap = (zu) => [{ pos: 10, bez: 'Drehen', maschine: '124' }, { pos: 70, bez: 'Härten', code: 'HAERT', extern: true, lieferant_nr: '70001',
  ...(zu ? { erledigt_am: '2026-11-18T08:58:49Z' } : {}) }];
TEST.daten.erp_belege = [
  { id: 'f1', typ: 'fertigung', nr: '2026008559', status: 'abgeschlossen', datum: '2026-11-01', daten: { ap: ap(true) } },
  { id: 'f2', typ: 'fertigung', nr: '2026008600', status: 'offen', datum: '2026-12-01', daten: { ap: ap(false) } },
  { id: 'f3', typ: 'fertigung', nr: '2026008601', status: 'storniert', datum: '2026-12-01', daten: { ap: ap(false) } }];
TEST.daten.erp_positionen = ['f1', 'f2', 'f3'].map((b, i) => ({ id: 'p' + i, beleg_id: b, pos: 1, artikel_id: 'a1', menge: 100, daten: {} }));
TEST.erpAlle = true;
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    if pg.locator("[data-logi-funktion='za-neu']").count() == 0: pg.click("[data-logi-kachel='za-neu']"); pg.wait_for_timeout(300)
    pg.evaluate("TEST.teilegewichtAus = true")
    pg.locator("[data-logi-funktion='za-neu'] .erp-tabelle tbody tr", has_text="2026008600").click()
    pg.wait_for_selector("[data-erp-za-fenster]"); pg.wait_for_timeout(300)
    m = pg.locator("[data-erp-za-fenster]"); nf = m.locator("[data-erp-feld='za_netto']")
    pruefe(nf.input_value() == "5.0" and "Vorschlag" in m.inner_text(), "Vorschlag 100 × 0.05 kg = 5.0: %s" % nf.input_value())
    m.locator("[data-erp-feld='za_menge']").fill("200"); pg.wait_for_timeout(100)
    pruefe(nf.input_value() == "10.0", "Vorschlag folgt der Menge: %s" % nf.input_value())
    nf.fill("7,3"); pg.wait_for_timeout(100)
    pruefe(nf.input_value() == "7,3" and "Überschrieben" in m.inner_text() and "10.0 kg" in m.inner_text(), "überschrieben, Hinweis nennt Vorschlag")
    m.locator("[data-erp-feld='za_menge']").fill("150"); pg.wait_for_timeout(100)
    pruefe(nf.input_value() == "7,3", "eigener Wert bleibt bei Mengenänderung")
    nf.fill(""); pg.wait_for_timeout(100)
    pruefe(nf.input_value() == "7.5", "Feld leeren = wieder Vorschlag: %s" % nf.input_value())
    nf.fill("7,3"); pg.wait_for_timeout(100)
    m.locator("[data-erp-feld='za_termin']").fill("2026-12-30")
    pg.screenshot(path="/tmp/za-netto.png")
    m.locator("[data-erp-za-los]").click(); pg.wait_for_timeout(1500)
    pos = pg.evaluate("""() => { const b = TEST.daten.erp_belege.filter(x => x.typ === 'bestellung').pop();
      return b && TEST.daten.erp_positionen.filter(q => q.beleg_id === b.id).map(q => q.daten); }""")
    pruefe(pos and len(pos) == 1 and pos[0].get("netto_kg") == 7.3, "Nettogewicht 7.3 in der Position gespeichert: %s" % pos)
    pg.evaluate("TEST.letztesFormular = ''"); pg.locator("[data-erp-typ='bestellung'] [data-erp-drucken]").last.click(); pg.wait_for_timeout(1500)
    pg.wait_for_function("() => !!TEST.letztesFormular", timeout=30000); txt = pg.evaluate("TEST.letztesFormular || ''")
    pruefe("7,3 kg" in txt and "7,5 kg" not in txt, "Druck zeigt das eigene Nettogewicht")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("keine" if not fehler else ", ".join(fehler)))
