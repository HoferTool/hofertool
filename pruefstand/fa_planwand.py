# FA erstellen aus dem Auftragsfenster der Planwand (seit 1.986.0): Menge
# vorgeschlagen und überschreibbar, FA im HOFER-ERP mit Arbeitsplan, Kunde,
# Index und Planwand-Angaben, FA Nr. danach am Auftrag; ohne Artikel nur Hinweis
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ const j = TEST.daten.jobs[0]; j.fa_nr = null; j.fa_erstellt = false; j.job_number = '10007-0589'; j.target_quantity = 1200;
const k = TEST.daten.jobs[1]; if (k) { k.fa_nr = null; k.job_number = '19999-0001'; }
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} }];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', kunde_id: 'k1', aktiv: true,
  arbeitsplan: [{ pos: 10, bez: 'Drehen', maschine: '124' }, { pos: 20, bez: 'Waschen' }], daten: {} }];
TEST.daten.erp_belege = [{ id: 'f0', typ: 'fertigung', nr: '2026008598', status: 'offen', daten: {} }];
TEST.daten.erp_belege.push({ id: 'au1', typ: 'auftrag', nr: '20260150', status: 'offen', partner_id: 'k1', daten: { ihre_nr: 'B-77' } });
TEST.daten.erp_positionen = [{ id: 'ap1', beleg_id: 'au1', pos: 20, artikel_id: 'a1', menge: 5000, termin: '2026-12-20', daten: {} }]; })();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
    jid = pg.evaluate("TEST.daten.jobs[0].id")
    pg.locator(f".pw-balken[data-auftrag='{jid}']").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
    pruefe("Knopf da ohne FA Nr.", pg.locator("#pl-fa-erstellen").count() == 1)
    pg.click("#pl-fa-erstellen"); pg.wait_for_selector(".dialog-huelle [data-ja]")
    feld = pg.locator(".dialog-huelle input").last
    pruefe("Menge vorgeschlagen", feld.input_value() == "1200")
    wahl = pg.locator(".dialog-huelle select").last
    pruefe("Auftrag zur Wahl", "Auftrag 20260150" in wahl.inner_text() and "Lager-FA" in wahl.inner_text())
    wahl.select_option("ap1")
    feld.fill("1000"); pg.click(".dialog-huelle [data-ja]")
    # Seit 1.1250.0: Fenster mit dem Arbeitsplan zum Anpassen, Waschen entfernen
    pg.wait_for_selector("[data-fa-arbeitsplan]")
    pruefe("Arbeitsplan-Fenster mit 2 AG", pg.locator("[data-fa-arbeitsplan] [data-erp-zeile]").count() == 2)
    pg.click("[data-fa-arbeitsplan] [data-erp-zeile='1']")
    pg.click("[data-fa-arbeitsplan] .knopf--gefahr")
    pruefe("AG entfernt", pg.locator("[data-fa-arbeitsplan] [data-erp-zeile]").count() == 1)
    pg.click("[data-fa-ap-ok]"); pg.wait_for_timeout(1500)
    fa = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'fertigung' && b.id !== 'f0')")
    pruefe("ein FA angelegt", len(fa) == 1)
    if fa:
        f = fa[0]
        pruefe("Nummer aus Nummernkreis", f["nr"] == "2026008599")
        pruefe("Kunde des Artikels", f.get("partner_id") == "k1")
        pruefe("mit Auftrag verknüpft", f.get("bezug_id") == "au1" and f["daten"].get("kunde_auftrag", {}).get("nr") == "20260150")
        pruefe("Artikel unverändert (nur FA)", pg.evaluate("TEST.daten.erp_artikel[0].arbeitsplan.length") == 2)
        pruefe("angepasster Arbeitsplan", [x.get("bez") for x in f["daten"].get("ap", [])] == ["Drehen"] and f["daten"].get("ap_angepasst") is True)
        pruefe("WBG hochgeladen", any(x.get("art") == "upload" for x in pg.evaluate("TEST.protokoll")))
        pruefe("WBG abgelegt", any(d.get("art") == "wbg" and "2026008599" in (d.get("titel") or "") for d in pg.evaluate("TEST.daten.dokumente || []")))
        pruefe("aus Planwand vermerkt", f["daten"].get("aus_knopf") is True and f["daten"]["planwand"]["job_id"] == jid)
        pos = pg.evaluate(f"TEST.daten.erp_positionen.filter(p => p.beleg_id === {json.dumps(f['id'])})")
        pruefe("Position mit Menge 1000", len(pos) == 1 and pos[0]["menge"] == 1000 and pos[0]["artikel_id"] == "a1" and pos[0].get("bezug_id") == "ap1")
        pruefe("FA Nr. am Auftrag", pg.evaluate("TEST.daten.jobs[0].fa_nr") == "2026008599")
        pruefe("FA Nr. im Feld", pg.input_value("#pl-fa-nr") == "2026008599")
        pruefe("Knopf weg", pg.locator("#pl-fa-erstellen").count() == 0)
    pg.click("#pl-nein"); pg.wait_for_timeout(300)
    # Ohne Artikel im ERP: Hinweis, nichts angelegt
    kid = pg.evaluate("TEST.daten.jobs[1] && TEST.daten.jobs[1].id")
    if kid and pg.locator(f".pw-balken[data-auftrag='{kid}']").count():
        vorher = pg.evaluate("TEST.daten.erp_belege.length")
        pg.locator(f".pw-balken[data-auftrag='{kid}']").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
        pg.click("#pl-fa-erstellen"); pg.wait_for_timeout(800)
        pruefe("ohne Artikel nichts angelegt", pg.evaluate("TEST.daten.erp_belege.length") == vorher)
        pruefe("ohne Artikel Hinweis", "keinen Artikel" in pg.inner_text("body"))
    # Im eigenen Browserfenster (so geht das Auftragsfenster auf der Planwand auf): der Dialog zieht
    # mit dorthin, die Felder müssen dort gefunden werden (Meldung Patrick 15. Dezember 2026: Klick tat nichts)
    pg.evaluate("TEST.daten.jobs[0].fa_nr = null; TEST.daten.jobs[0].fa_erstellt = false; TEST.eigenesFenster = true")
    while pg.locator("#pl-nein").count(): pg.click("#pl-nein"); pg.wait_for_timeout(300)
    vorher = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'fertigung').length")
    with pg.context.expect_page() as neu: pg.locator(f".pw-balken[data-auftrag='{jid}']").first.dblclick()
    w = neu.value; w.wait_for_selector(".dialog--auftrag"); w.wait_for_timeout(400)
    w.click("#pl-fa-erstellen"); w.wait_for_selector(".dialog-huelle [data-ja]")
    w.locator(".dialog-huelle select").last.select_option("ap1")
    w.click(".dialog-huelle [data-ja]"); w.wait_for_selector("[data-fa-ap-ok]")
    # Seit 1.1250.1 Wahl „auch im Artikel“: Waschen entfernen und im Artikel speichern
    w.click("[data-fa-arbeitsplan] [data-erp-zeile='1']"); w.click("[data-fa-arbeitsplan] .knopf--gefahr")
    w.check("[data-fa-ap-artikel]")
    w.click("[data-fa-ap-ok]"); w.wait_for_timeout(1500)
    pruefe("auch im Artikel gespeichert", [x.get("bez") for x in pg.evaluate("TEST.daten.erp_artikel[0].arbeitsplan")] == ["Drehen"])
    f2 = pg.evaluate("TEST.daten.erp_belege.filter(b => b.nr === '2026008600')")
    pruefe("FA ohne eigenen Arbeitsplan-Vermerk", len(f2) == 1 and not f2[0]["daten"].get("ap_angepasst") and len(f2[0]["daten"]["ap"]) == 1)
    pruefe("eigenes Fenster: FA angelegt", pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'fertigung').length") == vorher + 1)
    pruefe("eigenes Fenster: FA Nr. im Feld", w.input_value("#pl-fa-nr") == "2026008600")
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
