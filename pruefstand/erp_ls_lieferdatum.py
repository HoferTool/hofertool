# Lieferdatum beim Lieferschein (1.1260.0, Patrick 16. Dezember 2026): Vorschlag heute, überschreibbar,
# gespeichert in daten.lieferdatum, gedruckt als Datum; in „Rechnungen aus Lieferscheinen“ sichtbar,
# noch nicht gelieferte nicht vorgewählt. Erfundene Daten.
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

    import datetime
    heute = datetime.date.today().isoformat()
    spaeter = (datetime.date.today() + datetime.timedelta(days=3)).isoformat()
    sp_txt = datetime.date.fromisoformat(spaeter).strftime("%d.%m.%Y")
    # LS 1: Lieferdatum in 3 Tagen
    f = oeffnen(pg, "auftrag", "2026000730", "au2")
    f.locator("[data-erp-aktion='ls']").click(); pg.wait_for_selector("[data-erp-lspos]"); pg.wait_for_timeout(300)
    dlg = pg.locator(".dialog:has([data-erp-lspos])")
    feld = dlg.locator("input[data-erp-feld='lieferdatum']")
    pruefe(feld.input_value() == heute, "Vorschlag Lieferdatum = heute: %s" % feld.input_value())
    dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").fill("200")
    feld.fill(spaeter); pg.wait_for_timeout(200)
    pruefe(dlg.locator("[data-erp-ls-lieferdatum-hinweis]").count() == 1, "Hinweis geliefert am")
    vor = {b["id"] for b in tab(pg, "erp_belege")}
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1200)
    ls1 = [b for b in tab(pg, "erp_belege") if b["id"] not in vor and b["typ"] == "lieferschein"][0]
    pruefe(ls1["daten"].get("lieferdatum") == spaeter and ls1["datum"] == heute, "gespeichert: datum %s, lieferdatum %s" % (ls1["datum"], ls1["daten"].get("lieferdatum")))
    lf = pg.locator("[data-erp-typ='lieferschein']").last
    pg.wait_for_timeout(500)
    tx = lf.inner_text()
    pruefe("Lieferdatum" in tx and "Erstellt am" in tx, "Belegfenster zeigt Erstellt am und Lieferdatum: %s" % tx[:300].replace("\n", " | "))
    t = druck(pg, lf, beilagen=True)
    pruefe(sp_txt in t, "Druck: Datum = Lieferdatum %s" % sp_txt)
    zu_alle(pg)
    # LS 2: Vorschlag heute
    f = oeffnen(pg, "auftrag", "2026000730", "au2")
    f.locator("[data-erp-aktion='ls']").click(); pg.wait_for_selector("[data-erp-lspos]"); pg.wait_for_timeout(300)
    dlg = pg.locator(".dialog:has([data-erp-lspos])")
    dlg.locator("[data-erp-lsteil='0'] input[data-erp-feld='menge']").fill("100")
    vor = {b["id"] for b in tab(pg, "erp_belege")}
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1200)
    ls2 = [b for b in tab(pg, "erp_belege") if b["id"] not in vor and b["typ"] == "lieferschein"][0]
    pruefe(ls2["daten"].get("lieferdatum") == heute, "LS 2 Lieferdatum heute")
    zu_alle(pg)
    pg.click("[data-erp-reiter='rechnung']"); pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-lswahl]")
    z1 = pg.locator("[data-erp-lswahl='%s']" % ls1["nr"]); z2 = pg.locator("[data-erp-lswahl='%s']" % ls2["nr"])
    pruefe(sp_txt in z1.inner_text() and z1.locator("[data-erp-ls-zukunft]").count() == 1, "Liste: Lieferdatum und noch nicht geliefert: %s" % z1.inner_text()[:120])
    pruefe(not z1.locator("input").is_checked() and z2.locator("input").is_checked(), "künftiger LS nicht vorgewählt, heutiger schon")
    zu_alle(pg)
    pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
    br.close()

print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
