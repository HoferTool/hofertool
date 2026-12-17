# Lieferschein 1.1264.0 (Patrick 16. Dezember 2026): Felder der Maske im Lieferschein sichtbar und änderbar,
# ✕ nach Tipp auf eine Position geht nur zurück zur Ansicht, interne Verpackungsvorschrift nie gedruckt,
# ohne Endverpackung steht die Verpackungsinfo bei „Verpackung :“, Mengenvorschlag = Menge der
# Lieferplanposition. Erfundene Daten.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10099', name: 'Muster Antriebe AG', aktiv: true,
  daten: { adresse: { strasse: 'Weg 1', plz: '9999', ort: 'Musterhausen' }, telefon: '0041 99 111 22 33', notiz: 'Fax: 0041 99 111 22 34',
    zahlung: 'z1', versand: 'via Spedition Muster', sammel: false } }];
TEST.daten.erp_bedingungen = [{ id: 'z1', art: 'zahlung', text: '14 Tage 2.00% Skonto, 30 Tage netto' }, { id: 'b1', art: 'liefer', text: 'ab Werk' }];
TEST.daten.erp_lager = [{ id: 'lg1', lagerart: 'FL', platz: 'A-7', bezeichnung: 'Regal' }];
TEST.daten.erp_artikel = [
  { id: 'r1', art: 'rohmaterial', nr: 'CuNi7Zn39Pb3Mn2 rd 017 mm h9', bezeichnung: 'CuNi7Zn39Pb3Mn2 rd 017 mm h9', einheit: 'kg', aktiv: true, arbeitsplan: [],
    daten: { werkstoff: 'CW400J', gewatec: { IdentNr: 'CW400J' } } },
  { id: 'a1', art: 'hofer', nr: '10099-0381', idx: 'F', bezeichnung: 'Getriebedeckel Ø 16 x 7 blank', zeichnung: '416.0000.02', einheit: 'Stk', aktiv: true, arbeitsplan: [],
    daten: { rohmaterial_id: 'r1', ident: '416.0000.02', gewicht: 0.006615, gewatec: { IdentNr: '416.0000.05', Zolltarifnummer: '7415.3910' } } },
  { id: 'a2', art: 'hofer', nr: '10099-0594', idx: 'A', bezeichnung: 'Gehäuse Ø 32 x 24.85 blank', zeichnung: '420.0000.00', einheit: 'Stk', aktiv: true, arbeitsplan: [],
    daten: { material: 'X14CrMoS17 rd 033 mm h9 1.4104', ident: '420.0000.00', gewatec: { IdentNr: '420.0000.02', Zolltarifnummer: '7318.1910' } } } ];
TEST.daten.erp_belege = [
  { id: 'au1', typ: 'auftrag', nr: '2026000640', partner_id: 'k1', datum: '2026-01-28', status: 'offen',
    daten: { ihre_nr: '4600000425', ihre_datum: '2026-01-26', zeichen: 'Muster', liefer: 'b1', zahlung: 'z1', versand: 'via Spedition Muster', gewatec: { Auftrag: '1' } } },
  { id: 'au2', typ: 'auftrag', nr: '2026000730', partner_id: 'k1', datum: '2026-03-29', status: 'offen',
    daten: { ihre_nr: '4600000576', zeichen: 'Muster', liefer: 'b1', zahlung: 'z1', gewatec: { Auftrag: '2' } } } ];
TEST.daten.erp_positionen = [
  { id: 'ap1', beleg_id: 'au1', pos: 1, artikel_id: 'a1', text: 'Getriebedeckel Ø 16 x 7 blank', menge: 100000, einheit: 'Stk', preis: 110,
    daten: { pe: 100, idx: 'F',
      abrufe: [{ kw: '10/26', menge: 5000, termin: '2026-03-06', erledigt: true, bemerkung: '4500000351 Pos.10 v. 27.01.26', geliefert: 5010 },
               { kw: '47/26', menge: 5000, termin: '2026-11-20', bemerkung: '4500000383 Pos.10 v. 28.07.26' },
               { kw: '02/27', menge: 5000, termin: '2027-01-14', bemerkung: '4500000788 v. 02.11.26' }],
      lieferungen_gw: [{ nr: '2026015001', pos: 1, datum: '2026-03-05', menge: 5010 }] } },
  { id: 'ap2', beleg_id: 'au2', pos: 1, artikel_id: 'a2', text: 'Gehäuse Ø 32 x 24.85 blank', menge: 528, einheit: 'Stk', preis: 3.72,
    daten: { pe: 1, idx: 'A', gewatec: { BestellDatum: '2026-03-24 00:00:00' } } } ];
TEST.daten.erp_bewegungen = [
  { id: 'bw1', artikel_id: 'a1', idx: 'F', charge: 'FA-1', lager_id: 'lg1', menge: 9000, art: 'korrektur', am: '2026-11-01T08:00:00Z' },
  { id: 'bw2', artikel_id: 'a2', idx: 'A', charge: 'FA-2', lager_id: 'lg1', menge: 900, art: 'korrektur', am: '2026-11-01T08:00:00Z' } ];
TEST.erpAlle = true;
"""

def tab(pg, t): return pg.evaluate("() => TEST.daten.%s" % t)
def zu_alle(pg):
    for _ in range(10):
        if not pg.locator("[data-erp-beleg] [data-nein]").count(): break
        pg.locator("[data-erp-beleg] [data-nein]").last.click(); pg.wait_for_timeout(200)
def oeffnen(pg, typ, nr, bid):
    pg.click("[data-erp-reiter='%s']" % typ); pg.wait_for_timeout(300)
    pg.locator("input.erp-suche").first.fill(nr); pg.wait_for_timeout(400)
    pg.locator("[data-erp-zeile^='%s']" % bid).first.click(); pg.locator("[data-erp-beleg='%s']" % nr).last.wait_for()
    return pg.locator("[data-erp-beleg='%s']" % nr).last
def druck(pg, f, beilagen=False):
    f.locator("[data-erp-drucken]").last.click(timeout=5000)
    if beilagen: pg.locator("[data-erp-beilagen-drucken]").click(timeout=15000)
    with pg.expect_popup() as pop: pg.locator("[data-erp-vorschau-geraet]").last.click(timeout=15000)
    w = pop.value; w.wait_for_load_state(); pg.wait_for_timeout(300)
    t = w.inner_text("body"); w.close(); return t
def ls_aus(pg, au, menge, faellig=None, verp=None):
    f = oeffnen(pg, "auftrag", au, {"2026000640": "au1", "2026000730": "au2"}[au])
    f.locator("[data-erp-aktion='ls']").click(); pg.wait_for_selector("[data-erp-lspos]"); pg.wait_for_timeout(300)
    dlg = pg.locator(".dialog:has([data-erp-lspos])")
    if faellig is not None: dlg.locator("[data-erp-lsfaellig] select").select_option(str(faellig))
    dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").fill(str(menge))
    if verp: dlg.locator("input[data-erp-feld='verp_kosten']").fill(verp)
    vor = {b["id"] for b in tab(pg, "erp_belege")}
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1200)
    if pg.locator("[data-unter-teil]").count(): pg.locator("[data-unter-teil]").click(); pg.wait_for_timeout(1200)  # 1.1285.0: Teillieferung
    return [b for b in tab(pg, "erp_belege") if b["id"] not in vor and b["typ"] == "lieferschein"][0]

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300]))
    pg.on("pageerror", lambda e: PFL.append(str(e)[:300]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-reiter='auftrag']", timeout=30000); pg.wait_for_timeout(800)

    # 1) Mengenvorschlag: Fälligkeit 1 im Gewatec mit 5010 statt 5000 erledigt; die 10 Stk Überlieferung
    #    decken rechnerisch einen Teil der nächsten, vorgeschlagen werden trotzdem die 5000 des Lieferplans
    f = oeffnen(pg, "auftrag", "2026000640", "au1")
    f.locator("[data-erp-aktion='ls']").click(); pg.wait_for_selector("[data-erp-lspos]"); pg.wait_for_timeout(300)
    dlg = pg.locator(".dialog:has([data-erp-lspos])")
    m0 = dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").input_value()
    pruefe(m0 == "5000", "Vorschlag = Menge Lieferplan 5000 (nicht 4990): %s" % m0)
    opt = dlg.locator("[data-erp-lsteil='0'] select[data-erp-feld='charge'] option").first.inner_text()
    pruefe(opt.startswith("9'000") and "A-7" in opt and opt.endswith("FA-1") and "Charge" not in opt, "Lagerbestand: Bestand, Lagerplatz, FA: %s" % opt)
    dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").fill("4000")
    dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='verpackungsinfo']").fill("Karton zu 500 Stk")
    pruefe(dlg.locator("[data-erp-feld='verpackung']").count() == 0, "kein Feld Verpackungsvorschrift in der Maske")
    dlg.locator("input[data-erp-feld='endverpackung']").fill("")
    dlg.locator("input[data-erp-feld='verp_kosten']").fill("12.50")
    dlg.locator("input[data-erp-feld='porto']").fill("8.00")
    dlg.locator("input[data-erp-feld='gewicht_brutto']").fill("40")
    vor = {b["id"] for b in tab(pg, "erp_belege")}
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1500)
    if pg.locator("[data-unter-teil]").count(): pg.locator("[data-unter-teil]").click(); pg.wait_for_timeout(1200)  # 1.1285.0: Teillieferung
    ls = [b for b in tab(pg, "erp_belege") if b["id"] not in vor and b["typ"] == "lieferschein"][0]
    lf = pg.locator("[data-erp-beleg='%s']" % ls["nr"]).last
    lf.wait_for()
    # 2) Felder der Maske im Lieferschein sichtbar
    v = lf.locator("[data-erp-ls-versand-beleg='ansicht']")
    pruefe(v.count() == 1, "Versand und Verpackung im Reiter Positionen")
    tx = v.inner_text() if v.count() else ""
    pruefe(not ls["daten"].get("verpackung"), "keine Vorschrift gespeichert")
    for w in ["12.50", "8.00", "40 kg", "Nettogewicht"]:
        pruefe(w in tx, "Ansicht zeigt %s" % w)
    pruefe("Karton zu 500 Stk" in lf.inner_text(), "Position zeigt Verpackungsinfo")
    # 3) Druck: Vorschrift nie, Verpackungsinfo bei „Verpackung :“ statt in der Position
    t = druck(pg, lf, beilagen=True)
    pruefe("INTERN" not in t, "interne Verpackungsvorschrift nicht gedruckt")
    pruefe("Karton zu 500 Stk" in t and "Verpackungsinfo" not in t, "ohne Endverpackung: Info bei Verpackung, nicht in der Position")
    # 4) Tipp auf Position → Bearbeiten; ✕ geht nur zurück zur Ansicht
    lf.locator(".erp-posreihe").first.click(); pg.wait_for_timeout(500)
    pruefe(lf.locator("[data-erp-ls-posdaten] input[data-erp-feld='verpackungsinfo']").count() == 1, "Verpackungsinfo in der Position änderbar")
    lf.locator(".gf-zu").first.click(); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-erp-beleg='%s']" % ls["nr"]).count() == 1 and lf.locator("[data-erp-bearbeiten]").count() == 1, "✕ schliesst nur die Position, Lieferschein bleibt offen")
    # 5) Ändern über Versand und Verpackung und Position, speichern
    lf.locator("[data-erp-ls-versand-beleg='ansicht']").click(); pg.wait_for_timeout(400)
    e = lf.locator("[data-erp-ls-versand-beleg='bearbeiten']")
    e.locator("input[data-erp-feld='endverpackung']").fill("1 EW Palette")
    e.locator("input[data-erp-feld='porto']").fill("9.00")
    lf.locator("[data-erp-ls-posdaten] input[data-erp-feld='verpackungsinfo']").fill("Karton zu 400 Stk")
    lf.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(1200)
    lsn = [b for b in tab(pg, "erp_belege") if b["id"] == ls["id"]][0]
    lp = [x for x in tab(pg, "erp_positionen") if x["beleg_id"] == ls["id"]][0]
    pruefe(lsn["daten"].get("endverpackung") == "1 EW Palette" and lsn["daten"].get("porto") == "9.00", "gespeichert: %s" % {k: lsn["daten"].get(k) for k in ["endverpackung", "porto"]})
    pruefe(lp["daten"].get("verpackungsinfo") == "Karton zu 400 Stk", "Verpackungsinfo der Position gespeichert")
    t = druck(pg, lf, beilagen=True)
    pruefe("1 EW Palette" in t and "Verpackungsinfo" in t and "Karton zu 400 Stk" in t and "INTERN" not in t, "mit Endverpackung: Info wieder in der Position")
    zu_alle(pg)
    # 6) Unterliefert (4000 von 5000): nächste Maske schlägt die nächste Fälligkeit mit 5000 vor
    f = oeffnen(pg, "auftrag", "2026000640", "au1")
    f.locator("[data-erp-aktion='ls']").click(); pg.wait_for_selector("[data-erp-lspos]"); pg.wait_for_timeout(300)
    dlg = pg.locator(".dialog:has([data-erp-lspos])")
    sel = dlg.locator("[data-erp-lsfaellig] select").input_value()
    m1 = dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").input_value()
    pruefe(sel == "2" and m1 == "5000", "nach Unterlieferung: nächste Fälligkeit (2) mit 5000: %s / %s" % (sel, m1))
    dlg.locator("[data-erp-lsfaellig] select").select_option("1"); pg.wait_for_timeout(200)
    m2 = dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").input_value()
    pruefe(m2 == "1000", "teilweise belieferte Fälligkeit gewählt: Rest 1000: %s" % m2)
    pg.locator(".dialog:has([data-erp-lspos]) .knopf--still").first.click()
    zu_alle(pg)
    pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
    br.close()

print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
