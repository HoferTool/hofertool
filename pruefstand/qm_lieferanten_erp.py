# Lieferantenbewertung aus dem HOFER-ERP (1.1044.0, Patrick 3. Dezember 2026:
# „die lieferantenbewertung kommt dann jetzt nicht mehr aus dem gewatec“):
# Kategorie A/B/C am ERP-Lieferanten, einmalige Übernahme aus Gewatec-Haken
# und letzter Auswahl, Bestellungen des Jahres zählen, Auswahl und Kategorie
# im QMS ändern, Feld im Lieferantenfenster und Spalte in der Liste.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """;
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { qmSehen: true, erpSehen: true };
TEST.erpAlle = true;
TEST.daten.qma_texte = [{ id: 't25', schluessel: 'lieferanten:2025', gruppe: 'lieferanten', titel: 'Lieferantenbewertung 2025',
  felder: { jahr: 2025, liste: [{ nr: '20002', name: 'Beta Galvanik', anteil: 40 }], auswahl: ['20002'] } }];
TEST.daten.qma_eintraege = [];
TEST.daten.erp_partner = [
  { id: 'p1', art: 'lieferant', nr: '20001', name: 'Alpha Stahl AG', aktiv: true, daten: { gewatec: { Bewertung: '1' } } },
  { id: 'p2', art: 'lieferant', nr: '20002', name: 'Beta Galvanik', aktiv: true, daten: { gewatec: { Bewertung: '0' } } },
  { id: 'p3', art: 'lieferant', nr: '20003', name: 'Gamma Blumen', aktiv: true, daten: {} },
  { id: 'p4', art: 'lieferant', nr: '20004', name: 'Delta Härterei', aktiv: true, daten: {} },
  { id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} } ];
TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_artikel = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
TEST.daten.erp_belege = [
  { id: 'b1', typ: 'bestellung', nr: '2026000001', partner_id: 'p2', datum: '2026-03-01', daten: {} },
  { id: 'b2', typ: 'bestellung', nr: '2026000002', partner_id: 'p3', datum: '2026-04-01', daten: {} },
  { id: 'b3', typ: 'bestellung', nr: '2025000009', partner_id: 'p4', datum: '2025-04-01', daten: {} },
  { id: 'b4', typ: 'auftrag', nr: '2026000003', partner_id: 'k1', datum: '2026-04-01', daten: {} } ];
// Gewatec-Bestellungen: Positionen, gleiche Nr. zählt einmal; b1 ist schon als eigener Beleg da
TEST.daten.erp_belege_gewatec = [
  { gw_key: 1, typ: 'bestellung', nr: '2026000001', partner_id: 'p2', datum: '2026-03-01' },
  { gw_key: 2, typ: 'bestellung', nr: '2026000010', partner_id: 'p2', datum: '2026-05-01' },
  { gw_key: 3, typ: 'bestellung', nr: '2026000010', partner_id: 'p2', datum: '2026-05-01' },
  { gw_key: 4, typ: 'bestellung', nr: '2026000011', partner_id: 'p3', datum: '2026-06-01' },
  { gw_key: 5, typ: 'wareneingang', nr: '2026000012', partner_id: 'p4', datum: '2026-06-01' } ];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ct = br.new_context(viewport={"width": 1400, "height": 900})
    # Datum fest auf Dezember 2026: dann wird das laufende Jahr bewertet
    ct.add_init_script("(() => { const E = Date; const T = new E('2026-12-03T10:00:00Z').getTime(); const D = class extends E { constructor(...a) { super(...(a.length ? a : [T])); } static now() { return T; } }; window.Date = D; })();")
    pg = ct.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/qmalt", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
    pg.click("[data-qmareiter='lieferant']"); pg.wait_for_selector("#qma-lb")
    pg.click("#qma-lb-erp"); pg.wait_for_selector("#qma-lb-auswahl", timeout=20000); pg.wait_for_timeout(300)
    kat = pg.evaluate("Object.fromEntries(TEST.daten.erp_partner.filter(p => p.art === 'lieferant').map(p => [p.nr, (p.daten.lb || {}).kat]))")
    pruefe(kat == {"20001": "A", "20002": "B", "20003": "C", "20004": "C"}, "Übernahme: Gewatec-Haken A, letzte Auswahl B, sonst C: %s" % kat)
    pruefe(pg.evaluate("TEST.daten.erp_partner.find(p => p.id === 'p1').daten.gewatec.Bewertung") == "1", "übrige Daten am Lieferanten bleiben")
    zeilen = pg.evaluate("[...document.querySelectorAll('[data-qmalbwahl]')].map(x => x.dataset.qmalbwahl)")
    pruefe(zeilen == ["20002", "20003", "20001"], "Liste: mit Bestellungen 2026 nach Anzahl, dazu A ohne Bestellung: %s" % zeilen)
    txt = pg.inner_text("div.qma-lb-auswahl")
    pruefe(txt.count("2 Best.") == 2 and "50.00 %" in txt, "Bestellungen je Nr. einmal gezählt, eigene und Gewatec zusammen (Beta 2, Gamma 2)")
    gew = pg.evaluate("[...document.querySelectorAll('[data-qmalbwahl]')].filter(x => x.checked).map(x => x.dataset.qmalbwahl)")
    pruefe(sorted(gew) == ["20001", "20002"], "angehakt A und B mit Bestellungen: %s" % gew)
    pruefe(pg.input_value("[data-qmalbfeld='jahr']") == "2026", "im Dezember das laufende Jahr")
    # Kategorie im QMS ändern: Gamma auf B → angehakt und im ERP gespeichert
    pg.select_option("[data-qmalbkat='20003']", "B"); pg.wait_for_timeout(500)
    pruefe(pg.evaluate("TEST.daten.erp_partner.find(p => p.id === 'p3').daten.lb.kat") == "B", "Kategorie im ERP gespeichert")
    pruefe(pg.is_checked("[data-qmalbwahl='20003']"), "Gamma jetzt angehakt")
    # Anderes Jahr zählt neu: 2025 nur Delta (C) und Alpha (A)
    pg.fill("[data-qmalbfeld='jahr']", "2025"); pg.wait_for_timeout(1500)
    z25 = pg.evaluate("[...document.querySelectorAll('[data-qmalbwahl]')].map(x => x.dataset.qmalbwahl)")
    pruefe(z25 == ["20004", "20001"], "2025 neu gezählt: %s" % z25)
    pg.fill("[data-qmalbfeld='jahr']", "2026"); pg.wait_for_timeout(1500)
    pg.click("#qma-lb-uebernehmen"); pg.wait_for_selector("#qma-lb-bew", timeout=20000); pg.wait_for_timeout(500)
    t = pg.evaluate("TEST.daten.qma_texte.find(x => x.schluessel === 'lieferanten:2026')")
    pruefe(t and t["felder"]["quelle"] == "erp" and sorted(t["felder"]["auswahl"]) == ["20001", "20002", "20003"] and t["felder"]["total"] == 4,
           "Liste 2026 aus dem ERP gespeichert: %s" % (t and t["felder"]))
    pruefe(pg.locator("[data-qmalbkarte]").count() == 3, "drei Karten zum Bewerten")
    pg.click("#qma-lb-bew [data-zu]"); pg.wait_for_timeout(800)
    # Im ERP: Spalte Bewertung und Feld im Lieferantenfenster. Der Wechsel ins ERP
    # lädt die Testseite neu (Testdaten von vorne), darum Delta hier auf C setzen.
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_timeout(1500)
    pg.evaluate("TEST.daten.erp_partner.find(p => p.id === 'p4').daten.lb = { kat: 'C' }")
    pg.evaluate("location.hash='#/start'"); pg.wait_for_timeout(500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='stamm']", timeout=20000)
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='lieferant']"); pg.wait_for_timeout(300)
    pg.keyboard.type("Delta"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-erp-lbkat='20004']").inner_text() == "C", "Spalte Bewertung in der Lieferantenliste")
    pg.click("[data-erp-lbkat='20004']"); pg.wait_for_timeout(600)
    pg.click("[data-gf-reiter='parameter']"); pg.wait_for_timeout(200)
    pruefe(pg.input_value("[data-erp-feld='lb_kat']") == "C", "Feld Lieferantenbewertung im Fenster")
    pg.select_option("[data-erp-feld='lb_kat']", "A"); pg.click("[data-erp-speichern]"); pg.wait_for_timeout(800)
    lb = pg.evaluate("TEST.daten.erp_partner.find(p => p.id === 'p4').daten.lb")
    pruefe(lb and lb["kat"] == "A" and lb["aus"] == "von Hand", "im Fenster gespeichert: %s" % lb)
    pruefe(not pf, "keine Fehler auf der Seite: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
