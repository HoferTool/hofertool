# Lieferpositionen des Kundenauftrags im Auftragsfenster der Planwand (seit 1.1001.0):
# FA aus dem Gewatec ohne Verknüpfung → Kundenauftrag aus der WBG gelesen, am FA
# verknüpft, Lieferplan (Menge, Datum, Bemerkung) unter der Abrufinformation;
# Hintergrund-Durchgang verknüpft weitere FAs. Externe: Feld ist im Code ausgeschlossen.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ const j = TEST.daten.jobs[0]; j.fa_nr = '2026008598'; j.job_number = '10007-0589'; j.wbg_url = 'https://x.test/wbg-a.pdf';
const k = TEST.daten.jobs[1]; if (k) { k.fa_nr = '2026008597'; k.wbg_url = 'https://x.test/wbg-b.pdf'; }
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} }];
TEST.daten.erp_belege = [{ id: 'f0', typ: 'fertigung', nr: '2026008598', status: 'offen', daten: {} },
  { id: 'f1', typ: 'fertigung', nr: '2026008597', status: 'offen', daten: {} },
  { id: 'au1', typ: 'auftrag', nr: '20260150', status: 'offen', partner_id: 'k1', daten: { ihre_nr: 'B-77' } }];
TEST.daten.erp_positionen = [{ id: 'fp0', beleg_id: 'f0', pos: 10, menge: 1000, daten: {} },
  { id: 'ap1', beleg_id: 'au1', pos: 1, menge: 1000, termin: '2026-12-18', daten: { abrufe: [
    { kw: '02/27', menge: 850, termin: '2027-01-15', bemerkung: 'Restlieferung' },
    { kw: '51', menge: 150, termin: '2026-12-18', bemerkung: '1. Teillieferung' }] } },
  { id: 'ap2', beleg_id: 'au1', pos: 2, menge: 300, termin: '2027-02-01', daten: {} }]; })();
"""
CACHE = json.dumps([["https://x.test/wbg-a.pdf", {"wasch": "", "znr": "", "idx": "", "kauf": "20260150|1"}],
                    ["https://x.test/wbg-b.pdf", {"wasch": "", "znr": "", "idx": "", "kauf": "20260150|2"}]])
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.add_init_script("try { localStorage.setItem('hofer.wbgfelder3', " + json.dumps(CACHE) + ") } catch (e) {}")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "**://x.test/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
    jid = pg.evaluate("TEST.daten.jobs[0].id")
    pg.locator(f".pw-balken[data-auftrag='{jid}']").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
    pg.wait_for_selector("#pl-lieferpos table", timeout=5000)
    txt = pg.inner_text("#pl-lieferpos")
    pruefe("Kopf mit Auftrag, Pos, Kunde, Bestellung", "Auftrag 20260150 / Pos 1" in txt and "Muster AG" in txt and "B-77" in txt)
    zeilen = pg.locator("#pl-lieferpos tbody tr")
    pruefe("zwei Lieferungen", zeilen.count() == 2)
    pruefe("nach Datum, mit Menge und Bemerkung", "150" in zeilen.nth(0).inner_text() and "18.12.2026" in zeilen.nth(0).inner_text()
           and "1. Teillieferung" in zeilen.nth(0).inner_text() and "Restlieferung" in zeilen.nth(1).inner_text())
    pruefe("unter der Abrufinformation", pg.evaluate("!!(document.querySelector('#pl-abruf').compareDocumentPosition(document.querySelector('#pl-lieferpos')) & 4)"))
    fa = pg.evaluate("TEST.daten.erp_belege.find(b => b.id === 'f0')")
    pruefe("FA verknüpft", fa.get("bezug_id") == "au1" and fa["daten"].get("kunde_auftrag", {}).get("position_id") == "ap1")
    pruefe("FA-Position verknüpft", pg.evaluate("TEST.daten.erp_positionen.find(p => p.id === 'fp0').bezug_id") == "ap1")
    # Antippen fragt zuerst, dann öffnet es den Auftrag im ERP bei der Position (1.1002.0)
    pg.evaluate("window.__offen = []; window.open = (u, n) => { window.__offen.push([u, n]); return { focus() {} }; }; 0")
    pg.click("#pl-lieferpos"); pg.wait_for_selector(".dialog-huelle [data-nein]")
    pruefe("fragt vor dem Öffnen", "Auftrag 20260150" in pg.inner_text(".dialog-huelle >> nth=-1"))
    pg.locator(".dialog-huelle [data-nein]").last.click(); pg.wait_for_timeout(300)
    pruefe("Abbrechen öffnet nichts", pg.evaluate("window.__offen.length") == 0)
    pg.click("#pl-lieferpos"); pg.wait_for_selector(".dialog-huelle [data-ja]")
    pg.locator(".dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(300)
    offen = pg.evaluate("window.__offen")
    pruefe("öffnet ERP bei der Position", len(offen) == 1 and offen[0][0].endswith("erp/#/erp/beleg/au1/ap1"))
    pg.click("#pl-nein"); pg.wait_for_timeout(300)
    # Hintergrund verknüpft den zweiten FA
    n = pg.evaluate("TEST.kundenAuftragVerknuepfen()")
    f1 = pg.evaluate("TEST.daten.erp_belege.find(b => b.id === 'f1')")
    pruefe("Hintergrund verknüpft weiteren FA", f1["daten"].get("kunde_auftrag", {}).get("pos") == 2)
    # ERP-App: Adresse mit Beleg und Position öffnet den Auftrag bei dieser Position
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp/beleg/au1/ap2", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-pos-id='ap2']", timeout=8000)
    pruefe("ERP öffnet Auftrag bei Position", pg.locator("[data-erp-pos-id='ap2']").count() == 1 and "20260150" in pg.inner_text("body"))
    pruefe("Adresse wieder #/erp", pg.evaluate("location.hash") == "#/erp")
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
