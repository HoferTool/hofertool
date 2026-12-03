# Reklamation, Schritt „Teil und Mengen“ (1.1040.0, Wunsch Patrick 3. Dezember 2026):
# Felder suchen in den ERP-Stammdaten (Artikel) und Bewegungsdaten (Aufträge,
# Lieferscheine, Rechnungen, FA, Gewatec-Verlauf); ein Vorschlag füllt die Felder.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
BILDER = os.environ.get("RK_BILDER", "")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-reiter='kalk']", timeout=20000); pg.wait_for_timeout(500)
    pg.evaluate("""() => {
      TEST.daten.reklamationen = [];
      TEST.daten.erp_partner = [{ id: 'p1', art: 'kunde', nr: '10841', name: 'Muster AG', aktiv: true,
        daten: { adresse: { strasse: 'Weg 1', plz: '3000', ort: 'Bern', land: 'CH' } } }];
      TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10841-0009', idx: 'D', bezeichnung: 'Achse 12', zeichnung: 'Z-4711',
        kunde_id: 'p1', aktiv: true, daten: { kunden_nr: 'KA-55' } }];
      TEST.daten.erp_belege = [
        { id: 'au1', typ: 'auftrag', nr: '2026007016', partner_id: 'p1', datum: '2026-10-01', status: 'offen', daten: { ihre_nr: 'PO-9' } },
        { id: 'ls1', typ: 'lieferschein', nr: '2026000555', partner_id: 'p1', datum: '2026-11-20', status: 'abgeschlossen', daten: {} },
        { id: 're1', typ: 'rechnung', nr: '2026000777', partner_id: 'p1', datum: '2026-11-21', status: 'abgeschlossen', daten: {} },
        { id: 'fa1', typ: 'fertigung', nr: '123456', partner_id: null, datum: '2026-10-05', status: 'offen', daten: { kunde_auftrag: { nr: '2026007016', pos: 1 } } }];
      TEST.daten.erp_positionen = [
        { id: 'ap1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', menge: 1000, bezug_id: null, daten: {} },
        { id: 'lp1', beleg_id: 'ls1', pos: 1, artikel_id: 'a1', menge: 400, bezug_id: 'ap1', daten: { charge: '123456', idx: 'D' } },
        { id: 'rp1', beleg_id: 're1', pos: 1, artikel_id: 'a1', menge: 400, bezug_id: 'lp1', daten: {} },
        { id: 'fp1', beleg_id: 'fa1', pos: 1, artikel_id: 'a1', menge: 1000, bezug_id: null, daten: {} }];
      TEST.daten.erp_belege_gewatec = [
        { gw_key: 'LS1', typ: 'lieferschein', nr: '2025000333', datum: '2025-05-02', partner: 'Muster AG', artikel_id: 'a1',
          artikelcode: '10841-0009', text: 'Achse 12', menge: 250, charge: '111222', bezug: '2025001111' },
        { gw_key: 'AU1', typ: 'auftrag', nr: '2025001111', datum: '2025-04-01', partner: 'Muster AG', artikel_id: 'a1',
          artikelcode: '10841-0009', text: 'Achse 12', menge: 500 }];
    }""")
    pg.click("[data-erp-reiter='reklamation']"); pg.wait_for_selector("#rk", timeout=15000)
    pg.click("#rk-neu"); pg.wait_for_selector("#rk-fenster")
    pg.click("[data-rkschritt='artikel']"); pg.wait_for_selector("#rk-f-hoco_nr")

    # 1. Lieferschein-Nr. eintippen: Vorschlag aus dem HOFER-ERP, füllt Artikel, Mengen, Auftrag, FA
    pg.fill("#rk-k-lieferschein", "2026000"); pg.wait_for_timeout(1500)
    t = pg.locator("#rk-erp-liste [data-erp-treffer]")
    if not t.count(): fehler.append("Lieferschein: keine Vorschläge")
    else:
        texte = t.all_inner_texts()
        if not any("Lieferschein 2026000555" in x for x in texte): fehler.append("LS fehlt in Vorschlägen: " + str(texte)[:200])
        if not any("Rechnung 2026000777" in x for x in texte): fehler.append("Rechnung fehlt in Vorschlägen")
        if BILDER: pg.screenshot(path=BILDER + "/rk-erp-ls.png")
        pg.locator("#rk-erp-liste [data-erp-treffer='b:lp1']").click(); pg.wait_for_timeout(300)
        soll = {"#rk-f-hoco_nr": "10841-0009", "#rk-f-teil": "Achse 12", "#rk-k-zeichnung": "Z-4711", "#rk-k-index": "D",
                "#rk-k-kunden_art": "KA-55", "#rk-k-bestellt": "1000", "#rk-f-menge_geliefert": "400",
                "#rk-k-lieferschein": "2026000555", "#rk-k-lieferdatum": "2026-11-20", "#rk-k-auftrag": "2026007016 / 1",
                "#rk-f-fa_nr": "123456"}
        for sel, w in soll.items():
            if pg.input_value(sel) != w: fehler.append(f"LS-Vorschlag: {sel} = {pg.input_value(sel)!r}, erwartet {w!r}")
        if pg.locator("#rk-erp-liste").count(): fehler.append("Liste nach der Wahl noch offen")
        if "Aus dem ERP" not in pg.inner_text("#rk-fenster"): fehler.append("Hinweis „Aus dem ERP“ fehlt")

    # 2. Rechnung wählen: Lieferschein und Auftrag über die Kette
    for f in ["#rk-k-lieferschein", "#rk-k-auftrag", "#rk-k-bestellt", "#rk-f-fa_nr", "#rk-k-lieferdatum"]: pg.fill(f, "")
    pg.fill("#rk-k-lieferschein", "2026000777"); pg.wait_for_timeout(900)
    if pg.locator("#rk-erp-liste [data-erp-treffer='b:rp1']").count():
        pg.keyboard.press("ArrowDown"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
        if pg.input_value("#rk-k-lieferschein") != "2026000555": fehler.append("Rechnung: LS nicht übernommen: " + pg.input_value("#rk-k-lieferschein"))
        if pg.input_value("#rk-k-auftrag") != "2026007016 / 1": fehler.append("Rechnung: Auftrag nicht übernommen")
    else: fehler.append("Rechnung nicht vorgeschlagen: " + str(pg.locator("#rk-erp-liste").all_inner_texts())[:300] + " wert=" + pg.input_value("#rk-k-lieferschein"))

    # 3. Gewatec-Verlauf: alter Lieferschein, Auftrag und bestellte Menge aus dem Verlauf, FA aus der Charge
    pg.fill("#rk-k-lieferschein", "2025000"); pg.wait_for_timeout(900)
    g = pg.locator("#rk-erp-liste [data-erp-treffer='g:LS1']")
    if not g.count(): fehler.append("Gewatec-Lieferschein nicht vorgeschlagen")
    else:
        if "Gewatec" not in g.inner_text(): fehler.append("Gewatec-Vorschlag ohne Hinweis Gewatec")
        g.click(); pg.wait_for_timeout(300)
        for sel, w in {"#rk-k-lieferschein": "2025000333", "#rk-k-auftrag": "2025001111", "#rk-k-bestellt": "500",
                       "#rk-f-menge_geliefert": "250", "#rk-f-fa_nr": "111222", "#rk-k-lieferdatum": "2025-05-02"}.items():
            if pg.input_value(sel) != w: fehler.append(f"Gewatec: {sel} = {pg.input_value(sel)!r}, erwartet {w!r}")

    # 4. Stammdaten: Artikel nach Zeichnung suchen
    for f in ["#rk-f-hoco_nr", "#rk-f-teil", "#rk-k-index", "#rk-k-kunden_art"]: pg.fill(f, "")
    pg.fill("#rk-k-zeichnung", "4711"); pg.wait_for_timeout(900)
    if pg.locator("#rk-erp-liste [data-erp-treffer='a:a1']").count():
        pg.click("#rk-erp-liste [data-erp-treffer='a:a1']"); pg.wait_for_timeout(300)
        if pg.input_value("#rk-f-hoco_nr") != "10841-0009" or pg.input_value("#rk-k-kunden_art") != "KA-55":
            fehler.append("Artikel aus Zeichnung nicht übernommen")
    else: fehler.append("Artikel nach Zeichnung nicht gefunden")

    # 5. FA-Feld leer, Artikel bekannt: jüngste FAs dieses Artikels; Escape schliesst nur die Liste
    pg.fill("#rk-f-fa_nr", ""); pg.locator("#rk-f-fa_nr").focus(); pg.fill("#rk-f-fa_nr", "12"); pg.wait_for_timeout(900)
    if not pg.locator("#rk-erp-liste [data-erp-treffer='b:fp1']").count(): fehler.append("FA nicht vorgeschlagen")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    if pg.locator("#rk-erp-liste").count(): fehler.append("Escape schliesst Liste nicht")
    if not pg.locator("#rk-fenster").count(): fehler.append("Escape hat das ganze Fenster geschlossen")

    # 6. (1.1048.0) FA-Auswahl: verknüpfter Auftrag und Bestellnummer des Kunden sichtbar; steht
    # schon eine FA Nr. im Feld, trotzdem alle FAs des Artikels (auch zweiter Artikel-Eintrag
    # derselben HOCO Nr., Gewatec-Charge und Planwand)
    pg.evaluate("""() => {
      TEST.daten.erp_artikel.push({ id: 'a2', art: 'hofer', nr: '10841-0009', idx: 'E', bezeichnung: 'Achse 12', kunde_id: 'p1', aktiv: true, daten: {} });
      TEST.daten.erp_belege.push({ id: 'fa2', typ: 'fertigung', nr: '2026008100', partner_id: 'p1', datum: '2026-11-25', status: 'offen', bezug_id: 'au1',
        daten: { kunde_auftrag: { id: 'au1', nr: '2026007016', pos: 1 } } });
      TEST.daten.erp_positionen.push({ id: 'fp2', beleg_id: 'fa2', pos: 10, artikel_id: 'a2', menge: 600, bezug_id: 'ap1', daten: {} });
      TEST.daten.jobs = (TEST.daten.jobs || []).concat([{ id: 'jfa', job_number: '10841-0009', fa_nr: '2026009999', planned_from: '2026-12-10', target_quantity: 300 }]);
    }""")
    pg.fill("#rk-f-fa_nr", "2026008100"); pg.wait_for_timeout(1200)
    l = pg.locator("#rk-erp-liste [data-erp-treffer]")
    keys = [l.nth(i).get_attribute("data-erp-treffer") for i in range(l.count())]
    for k in ["b:fp2", "b:fp1", "g:LS1", "j:jfa"]:
        if k not in keys: fehler.append(f"FA-Auswahl: {k} fehlt, da sind {keys}")
    if keys and keys[0] != "b:fp2": fehler.append("FA im Feld nicht zuoberst: " + str(keys))
    if pg.locator("[data-erp-treffer='b:fp2']").count():
        tx = pg.inner_text("[data-erp-treffer='b:fp2']")
        if "Auftrag 2026007016 / 1" not in tx or "Best. PO-9" not in tx: fehler.append("FA ohne Auftrag/Bestellnummer: " + tx)
    if pg.locator("[data-erp-treffer='b:fp1']").count() and "Auftrag 2026007016" not in pg.inner_text("[data-erp-treffer='b:fp1']"):
        fehler.append("FA 123456 ohne Auftrag")
    if BILDER: pg.screenshot(path=BILDER + "/rk-erp-fa.png")
    pg.keyboard.press("Escape")
    if BILDER: pg.screenshot(path=BILDER + "/rk-erp-fertig.png")
    br.close()

print("Fehler: " + ("keine" if not fehler else "\n  " + "\n  ".join(fehler[:30])))
