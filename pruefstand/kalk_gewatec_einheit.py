# „So hat Gewatec gerechnet“ mit Stückzahleinheit 100 (1.999.1, Patrick 1. Dezember 2026):
# WinKalk gibt Einsatz und Kosten je 100 Stk an, nicht je Stück. Erfundene Daten.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };
TEST.daten.kalk_maschinen = [];
TEST.daten.erp_artikel = []; TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10332', name: 'Gysin AG', aktiv: true, daten: { adresse: { strasse: 'Stammweg 1', plz: '4500', ort: 'Solothurn', land: 'CH' } } }];
const kk = (id, nr, art, bez, sammel, preis) => ({ id, nr, kunde: 'Gysin AG', artikel: art, geaendert_am: '2026-11-0' + nr.slice(-1) + 'T08:00:00Z',
  daten: { kopf: { kunde: 'Gysin Alt', kundencode: '10332', strasse: 'Altweg 9', plz: '9999', ort: 'Altdorf', artikel: art, bezeichnung: bez, sammel, anfrage_nr: 'AN-9' }, material: { bez: '1.4305' }, ags: [],
    preis: { pe: '1', waehrung: 'CHF', rundung: '0.01' }, staffeln: [{ menge: '1000', lose: '1', angebot: preis }] } });
TEST.daten.kalkulationen = [Object.assign(kk('kk9', '20269999', '10332-0799', 'Scheibe', '', '238'), { winkalk: { kopf: { Stueckzahleinheit: '100', MaterialEinsatz: '0.4500', Fertiggewicht: '0.0986', MatTextZeile1: '11SMnPb37' },
  staffeln: [{ Stueckzahl: '500', FertigungsLose: '1', AnzahlStangen: '0.84', EinsatzMeter: '2.53', EinsatzKilogramm: '2.25', Materialpreis: '2.5', MaterialEinzelkosten: '1.125', MaterialGesamtkosten1: '21.125' }] } }),kk('kk1', '20260021', '10332-0706', 'Ring Gear', '', '3.65'), kk('kk2', '20260022', '10332-0707', 'Sun Gear', 'Gysin Nov', '4.10'),
  kk('kk3', '20260023', '10332-0708', 'Planet', 'andere', '1.00')];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 1000}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche")
    pg.fill("#kalk-suche", "20269999"); pg.wait_for_selector("[data-kalk='kk9']"); pg.wait_for_timeout(400)
    pg.click("[data-kalk='kk9']"); pg.wait_for_selector("[data-kalk-reiter='material']"); pg.wait_for_timeout(500)
    pg.locator("[data-kalk-reiter='material']").click(); pg.wait_for_selector("#kalk-gewatec-mat")
    t = pg.locator("#kalk-gewatec-mat").inner_text()
    pruefe("0.4500 kg je 100 Stk = 0.0045 kg/Stk" in t, "Einsatz je 100 Stk und je Stück: %s" % t[:200].replace("\n", " | "))
    pruefe("Einzelkosten je 100 Stk" in t and "Material gesamt je 100 Stk" in t and "je Stück\t" not in t, "Kosten als je 100 Stk beschriftet")
    br.close()
    pruefe(not pf, "keine Fehler: %s" % pf[:2])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
