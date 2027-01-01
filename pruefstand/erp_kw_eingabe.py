# KW-Eingabe ohne Schrägstrich (1.1279.0, Wunsch Patrick 17. Dezember 2026):
# „0627“ in einem KW-Feld wird zu „06/27“ und setzt das Datum dieser Woche.
import json
# (Kopf aus erp_test.py) Test ERP (1.672.0, Wunsch Patrick 20. November 2026): nur mit Vermerk
# erpSehen, Kalkulation steht als Reiter im ERP statt im Menü. Ganzer
# Ablauf: Bestellung → Wareneingang, Auftrag → FA → Material → Fertig →
# Lieferschein (nur gleicher Index) → Rechnung → Fibu.
import time, os
from datetime import date
# Montag der KW 50 im laufenden Jahr (bis 2027 fest 2026-12-07, am 1. Januar 2027 rot)
KW50_MONTAG = date.fromisocalendar(date.today().year, 50, 1).isoformat()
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
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True).new_page()
    pf = PFL; pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and pf.append(m.text[:300])); pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = %s;\n" % (
        "{ erpSehen: true, kalkulationSehen: true }" if erp else "{ kalkulationSehen: true }") + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return br, pg, pf


with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='bestellung']")
    pg.click("[data-erp-reiter='bestellung']"); pg.click("[data-erp-neu='bestellung']")
    f = pg.locator("[data-erp-beleg]").last; f.wait_for()
    f.locator("input[data-erp-feld='partner_id']").click(); f.locator("[data-partner-id='l1']").click()
    f.locator("input[data-erp-feld='artikel']").last.fill("X8CrNiS18-9 rd 12")
    f.locator("input[data-erp-feld='menge']").last.fill("50")
    kwf = f.locator("input[data-erp-feld='_kw'], input[data-erp-feld='termin_kw'], input[data-erp-feld='kw']").last
    kwf.click(); kwf.press_sequentially("0627", delay=40); pg.wait_for_timeout(200)
    tf = f.locator("input[data-erp-feld='termin']").last
    pruefe(kwf.input_value() == "06/27", "0627 wird 06/27: %s" % kwf.input_value())
    pruefe(tf.input_value() == "2027-02-08", "Bestellung KW 06/27 = Montag 8.2.2027: %s" % tf.input_value())
    kwf.fill("KW 1227"); pg.wait_for_timeout(200)
    pruefe(kwf.input_value() == "KW 12/27" and tf.input_value() == "2027-03-22", "KW 1227 wird KW 12/27: %s %s" % (kwf.input_value(), tf.input_value()))
    kwf.fill("06/27"); pg.wait_for_timeout(200)
    pruefe(kwf.input_value() == "06/27" and tf.input_value() == "2027-02-08", "06/27 mit Schrägstrich geht weiter")
    kwf.fill("50"); pg.wait_for_timeout(200)
    pruefe(kwf.input_value() == "50" and tf.input_value() == KW50_MONTAG, "KW 50 dieses Jahr geht weiter: %s" % tf.input_value())
    kwf.fill("6027"); pg.wait_for_timeout(200)
    pruefe(kwf.input_value() == "6027", "ungültige Woche 60 bleibt, wie sie ist")
    pg.screenshot(path=BILD + "/erp-kw-eingabe.png")
    pruefe(not pf, "keine Fehler in der Konsole: %s" % pf[:3])
    br.close()
print("Fehler: " + ("keine" if not fehler else "; ".join(fehler)))
