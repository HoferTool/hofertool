# Testdurchlauf „ohne Gewatec“ (1.1211.0, Patrick 13. Dezember 2026: „ist sichergestellt, dass … alles
# durchgängig funktioniert und gleich kommt“): Lieferscheine zu einem aus dem Gewatec übernommenen
# Rahmenauftrag neu im HOFER-ERP, dann eine Sammelrechnung, Druck wie die Gewatec-Belege:
# Abruf aus der Fälligkeit, AB-Nr. mit Position („-1“), Ident-Nr., Werkst.-Nr. und Zolltarif aus dem
# Gewatec-Stamm, gelieferte Menge mit den Gewatec-Lieferungen, AB nur mit offenen Abrufen, Fax aus der Notiz.
# Erfundene Daten, keine echten Kunden.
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

    # AB: nur offene Abrufe, Ident/Werkst./Zoll aus dem Gewatec-Stamm, Fax aus der Notiz
    t = druck(pg, oeffnen(pg, "auftrag", "2026000640", "au1"))
    pruefe("4500000383" in t and "4500000351" not in t, "AB zeigt nur offene Abrufe")
    pruefe("416.0000.05" in t and "CW400J" in t and "7415.3910" in t, "AB: Ident-Nr., Werkst. ID und Zolltarif aus dem Gewatec-Stamm")
    pruefe("0041 99 111 22 34" in t, "AB: Telefax des Kunden aus der Notiz")
    pruefe("Bemerkung\t:\tGetriebedeckel" not in t and "Bemerkung :" not in t, "AB: keine Bemerkung, die nur die Bezeichnung wiederholt")
    zu_alle(pg)

    ls1 = ls_aus(pg, "2026000640", 5096, faellig=1, verp="42")
    t = druck(pg, pg.locator("[data-erp-typ='lieferschein']").last, beilagen=True)
    pruefe("Auftragsbestätigung: 2026000640-1 vom 28.01.2026" in t, "LS: AB-Nr. mit Position wie im Gewatec")
    pruefe("Abruf: 4500000383 Pos.10 v. 28.07.26" in t and "Abruf: Getriebedeckel" not in t, "LS: Abruf aus der gewählten Fälligkeit")
    pruefe("10'106" in t, "LS: gelieferte Menge mit der Gewatec-Lieferung (5'010 + 5'096)")
    pruefe("CW400J" in t and "416.0000.05" in t and "7415.3910" in t, "LS: Werkst. ID, Ident-Nr., Zolltarif")
    zu_alle(pg)
    ls2 = ls_aus(pg, "2026000730", 528)
    t = druck(pg, pg.locator("[data-erp-typ='lieferschein']").last, beilagen=True)
    pruefe("1.4104" in t and "vom 24.03.2026" in t, "LS: Werkst.-Nr. aus dem Materialtext, Bestelldatum aus der Gewatec-Position")
    zu_alle(pg)

    # Sammelrechnung für diesen Lauf, obwohl der Kunde im Stamm Einzelrechnung hat
    pg.click("[data-erp-reiter='rechnung']"); pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-lswahl]")
    dlg = pg.locator(".dialog:has([data-erp-lswahl])")
    dlg.locator("[data-erp-sammel-lauf] input").check()
    vor = {b["id"] for b in tab(pg, "erp_belege")}
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(1500)
    re = [b for b in tab(pg, "erp_belege") if b["id"] not in vor and b["typ"] == "rechnung"]
    pruefe(len(re) == 1, "eine Sammelrechnung für zwei Lieferscheine: %s" % [b["nr"] for b in re])
    rp = sorted([x for x in tab(pg, "erp_positionen") if re and x["beleg_id"] == re[0]["id"]], key=lambda x: x["pos"])
    pruefe([x["menge"] for x in rp] == [5096, 528], "Positionen in Lieferschein-Reihenfolge: %s" % [x["menge"] for x in rp])
    pruefe(re and not (re[0]["daten"] or {}).get("text") and "Lieferschein" in (re[0]["daten"] or {}).get("ls_liste", ""), "kein Nachtext mit Lieferschein-Liste")
    # seit 1.1212.0 geht eine einzelne neue Rechnung gleich auf
    pg.wait_for_timeout(800)
    fr = pg.locator("[data-erp-beleg='%s']" % re[0]["nr"])
    t = druck(pg, fr.last if fr.count() else oeffnen(pg, "rechnung", re[0]["nr"], re[0]["id"]))
    pruefe("Unsere AB 2026000640-1 / Lieferschein %s-1" % ls1["nr"] in t, "RE: AB- und LS-Nr. mit Position")
    pruefe("Bemerkung:" in t and "4500000383 Pos.10 v. 28.07.26" in t and "Bemerkung:Getriebedeckel" not in t.replace("\t", "").replace(" ", ""), "RE: Bemerkung = Abruf")
    pruefe("Werkst. Nr." in t and "CW400J" in t and "Zolltarif-Nr." in t and "420.0000.02" in t, "RE: Werkst.-Nr., Zolltarif, Ident-Nr.")
    pruefe("7'611.76" in t and "42.00" in t, "RE: Summe wie Gewatec (5'605.60 + 1'964.16 + 42.00)")
    pruefe("Charge" not in t, "RE: ohne Charge wie im Gewatec")
    pruefe(t.count("Lieferschein %s" % ls1["nr"]) == 1, "RE: Lieferschein nicht nochmals als Nachtext")
    zu_alle(pg)
    pruefe(not PFL, "keine Seitenfehler: %s" % PFL[:3])
    br.close()

print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
