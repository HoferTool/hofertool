# Datum kurz als TTMMJJ (1.1284.0, Wunsch Patrick 17. Dezember 2026): „150427“ in einem
# Datumsfeld wird 15.04.2027 (statt Jahr 0027), „15042027“ geht weiter, ebenso Text-Datumsfelder.
import json
# (Kopf aus erp_test.py) Test ERP (1.672.0, Wunsch Patrick 20. November 2026): nur mit Vermerk
# erpSehen, Kalkulation steht als Reiter im ERP statt im Menü. Ganzer
# Ablauf: Bestellung → Wareneingang, Auftrag → FA → Material → Fertig →
# Lieferschein (nur gleicher Index) → Rechnung → Fibu.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("ERP_BILDER", "/tmp")
fehler = []
PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = [
  { id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: { adresse: { strasse: 'Weg 1', plz: '4573', ort: 'Lohn' } } },
  { id: 'l1', art: 'lieferant', nr: '70001', name: 'Stahl AG', aktiv: true, daten: {} } ];
TEST.daten.erp_bedingungen = [];
TEST.daten.erp_lager = [{ id: 'lg1', lagerart: 'RM', platz: 'A1', bezeichnung: 'Regal A' }];
TEST.daten.erp_artikel = [
  { id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', preis: 1.5, aktiv: true,
    arbeitsplan: [{ pos: 10, bez: 'Drehen', maschine: '124' }, { pos: 20, bez: 'Waschen', maschine: '' }], daten: {} },
  { id: 'a0', art: 'hofer', nr: '10007-0589', idx: 'A', bezeichnung: 'Bolzen', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} },
  { id: 'r1', art: 'rohmaterial', nr: 'X8CrNiS18-9 rd 12', idx: '', bezeichnung: null, einheit: 'kg', aktiv: true, arbeitsplan: [], daten: {} } ];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = [];
TEST.daten.erp_bewegungen = [{ id: 'bw0', artikel_id: 'a0', charge: 'ALT-A', lager_id: 'lg1', menge: 500, art: 'korrektur', am: '2026-11-01T08:00:00Z' }];
TEST.daten.kalkulationen = [{ id: 'kk1', nr: 'K-1', kunde: 'Muster AG', artikel: '10007-0590',
  daten: { kopf: { artikel: '10007-0590', index: 'C', bezeichnung: 'Hülse', kunde: 'Muster AG' }, ags: [],
    material: { bez: 'X8CrNiS18-9 rd 12' }, preis: { pe: '1000', waehrung: 'CHF', rundung: '0.01' },
    staffeln: [{ menge: '5000', lose: '1', angebot: '200' }, { menge: '1000', lose: '1', angebot: '250' }] } },
  { id: 'kk2', nr: 'K-2', kunde: 'Muster AG', artikel: '10007-0591',
    daten: { kopf: { artikel: '10007-0591', index: '', bezeichnung: 'Stift', kunde: 'Muster AG' }, ags: [],
      material: { bez: 'CuZn39Pb3 rd 8' }, staffeln: [{ menge: '100', lose: '1', angebot: '3.5' }] } }];
TEST.daten.kalk_maschinen = [];
TEST.erpAlle = true;
"""

def start(p, erp):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage", "--lang=de-CH"],
        env={**os.environ, "LANGUAGE": "de_CH", "LANG": "de_CH.UTF-8"})  # Reihenfolge TT.MM.JJJJ im Datumsfeld
    pg = br.new_context(locale="de-CH", viewport={"width": 1440, "height": 900}, accept_downloads=True).new_page()
    pf = PFL; pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and pf.append(m.text[:300])); pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = %s;\n" % (
        "{ erpSehen: true, kalkulationSehen: true }" if erp else "{ kalkulationSehen: true }") + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return br, pg, pf


def tippen(pg, feld, text):
    feld.focus(); pg.keyboard.type(text, delay=40)

with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='bestellung']")
    pg.click("[data-erp-reiter='bestellung']"); pg.click("[data-erp-neu='bestellung']")
    f = pg.locator("[data-erp-beleg]").last; f.wait_for()
    f.locator("input[data-erp-feld='menge']").last.fill("50")
    tf = f.locator("input[type='date'][data-erp-feld='termin']").last
    pruefe(tf.count() > 0, "Datumsfeld Termin im Lieferplan da")
    tf = tf.element_handle()  # wird beim Tippen kurz zum Textfeld
    tippen(pg, tf, "150427"); pg.wait_for_timeout(100)
    pruefe(tf.evaluate("e => e.type") == "text" and tf.evaluate("e => e.value") == "150427", "unterwegs Textfeld mit 150427: %s" % tf.evaluate("e => e.type + ' ' + e.value"))
    f.locator("input[data-erp-feld='menge']").last.click(); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2027-04-15", "150427 wird beim Verlassen 15.04.2027: %s" % tf.input_value())
    tf.fill(""); tippen(pg, tf, "15042027"); f.locator("input[data-erp-feld='menge']").last.click(); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2027-04-15", "15042027 geht weiter: %s" % tf.input_value())
    tf.fill(""); tippen(pg, tf, "010128"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2028-01-01", "010128 mit Enter wird 1.1.2028: %s" % tf.input_value())
    tf.focus(); pg.keyboard.press("t"); pg.wait_for_timeout(100)
    pruefe(tf.input_value() == "2028-01-02", "Taste T geht weiter: %s" % tf.input_value())
    pg.screenshot(path=BILD + "/datum-kurzeingabe.png")
    # Text-Datumsfeld mit Platzhalter TT.MM.JJ
    pg.evaluate("""() => { const i = document.createElement('input'); i.id = 'txd'; i.placeholder = 'TT.MM.JJ'; document.body.append(i);
      const j = document.createElement('input'); j.id = 'txn'; document.body.append(j); }""")
    pg.fill("#txd", "150427"); pg.focus("#txn"); pg.wait_for_timeout(100)
    pruefe(pg.input_value("#txd") == "15.04.27", "Textfeld TT.MM.JJ: 150427 wird 15.04.27: %s" % pg.input_value("#txd"))
    pg.fill("#txn", "150427"); pg.focus("#txd"); pg.wait_for_timeout(100)
    pruefe(pg.input_value("#txn") == "150427", "gewöhnliches Textfeld bleibt 150427")
    # 1.1295.1 (Patrick: „170327 funktioniert noch nicht“): Felder, die beim Tippen
    # gleich prüfen, setzten das halbe Jahr zurück, z. B. „Bis“ im Auftragsfenster
    # (0002-03-17 liegt vor „Von“ → Bis = Von). Jetzt sieht die App 0002 gar nicht.
    # 1.1300.1 (Patrick: „ich will hier das format 170327 eingeben können“, Fälligkeiten):
    # Klick irgendwo ins Feld (auch aufs Jahr), Neuzeichnen unterwegs leert nicht mehr
    tf.fill(""); box = tf.bounding_box()
    pg.mouse.click(box["x"] + box["width"] * 0.55, box["y"] + box["height"] / 2)
    pg.keyboard.type("1703", delay=40)
    f.locator("input[data-erp-feld='menge']").last.hover(); pg.mouse.move(5, 5); pg.wait_for_timeout(100)
    pg.keyboard.type("27", delay=40)
    pruefe(tf.evaluate("e => e.value") == "170327", "Klick aufs Jahr, Neuzeichnen: Text bleibt 170327: %s" % tf.evaluate("e => e.value"))
    pg.keyboard.press("Tab"); pg.wait_for_timeout(200)
    pruefe(tf.evaluate("e => e.type") == "date" and tf.input_value() == "2027-03-17", "170327 wird 17.03.2027: %s" % tf.input_value())
    kw = f.locator("[data-erp-lp-zeile] input").nth(1)
    tf.focus(); pg.keyboard.type("17.3.27"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2027-03-17", "17.3.27 mit Enter: %s" % tf.input_value())
    tf.focus(); pg.keyboard.type("2"); pg.keyboard.press("Tab"); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2027-03-02", "nur Tag 2 behält Monat und Jahr: %s" % tf.input_value())
    tf.focus(); pg.keyboard.type("99"); pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2027-03-02" and tf.evaluate("e => e.type") == "date", "Escape bricht ab: %s" % tf.input_value())
    pruefe(f.count() > 0 and f.first.is_visible(), "Escape schliesst das Fenster nicht")
    tf.focus(); pg.keyboard.type("310227"); pg.keyboard.press("Tab"); pg.wait_for_timeout(200)
    pruefe(tf.input_value() == "2027-03-02", "ungültiges 31.02. lässt den alten Wert: %s" % tf.input_value())
    pruefe(not pf, "keine Fehler in der Konsole (ERP): %s" % pf[:3])
    br.close()
    br, pg, pf = start(p, False)
    pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken[data-auftrag]"); pg.wait_for_timeout(600)
    pg.locator(".pw-balken[data-auftrag]").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
    pg.fill("#pl-von", "2026-12-14"); pg.wait_for_timeout(100)
    pg.fill("#pl-bis", ""); pg.wait_for_timeout(100)
    tippen(pg, pg.locator("#pl-bis"), "170327"); pg.wait_for_timeout(100)
    pruefe(pg.evaluate("document.querySelector('#pl-bis').value") == "170327", "Bis unterwegs bleibt 170327 stehen: %s" % pg.evaluate("document.querySelector('#pl-bis').value"))
    pg.focus("#pl-tage"); pg.wait_for_timeout(200)
    pruefe(pg.input_value("#pl-bis") == "2027-03-17", "Bis 170327 wird 17.03.2027: %s" % pg.input_value("#pl-bis"))
    pruefe(int(pg.input_value("#pl-tage") or 0) > 50, "Tage rechnen mit 2027: %s" % pg.input_value("#pl-tage"))
    pg.fill("#pl-von", ""); tippen(pg, pg.locator("#pl-von"), "170327"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
    pruefe(pg.input_value("#pl-von") == "2027-03-17", "Von 170327 mit Enter wird 17.03.2027: %s" % pg.input_value("#pl-von"))
    pruefe(not pf, "keine Fehler in der Konsole: %s" % pf[:3])
    br.close()
print("Fehler: " + ("keine" if not fehler else "; ".join(fehler)))
