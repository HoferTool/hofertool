# Lieferschein anlegen (1.976.0, Wunsch Patrick 30. November 2026): Fälligkeit wählen,
# die beliefert wird, und die Menge vom Lager auf mehrere Chargen verteilen. Die gewählte
# Fälligkeit wird zuerst gedeckt (abrufVerteilung). Erfundene Daten.
import time, re, os, struct, zlib
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
def png_bauen(b, h):
    def block(art, daten): return struct.pack(">I", len(daten)) + art + daten + struct.pack(">I", zlib.crc32(art + daten) & 0xffffffff)
    zeilen = b"".join(b"\x00" + b"\x30\x60\xa0" * b for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + block(b"IHDR", struct.pack(">IIBBBBB", b, h, 8, 2, 0, 0, 0)) + block(b"IDAT", zlib.compress(zeilen)) + block(b"IEND", b""))

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'ab2', typ: 'auftrag', nr: '2026000700', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-28', daten: { anschrift: { name: 'Muster Antriebe AG' } } },
  { id: 'fa1', typ: 'fertigung', nr: '2026FA01', partner_id: 'k1', status: 'fertig', datum: '2026-11-20', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 500, einheit: 'Stk', preis: 3.72, termin: '2026-12-01',
    daten: { abrufe: [{ termin: '2026-12-01', menge: 300, bemerkung: 'Abruf BE-4711' }, { termin: '2026-12-15', menge: 200 }] } });
TEST.daten.erp_bewegungen = [
  { id: 'bw1', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA01', menge: 150, art: 'fertig', datum: '2026-11-20' },
  { id: 'bw2', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA02', menge: 400, art: 'fertig', datum: '2026-11-21' }];
TEST.daten.druckauftraege = [];
TEST.daten.erp_bedingungen = (TEST.daten.erp_bedingungen || []).concat([
  { id: 'vs1', art: 'versand', code: '30', text: 'per DHL' }, { id: 'vs2', art: 'versand', code: '29', text: 'abgeholt' }]);
(TEST.daten.erp_artikel.find(x => x.id === 'a2') || {}).daten = { ...((TEST.daten.erp_artikel.find(x => x.id === 'a2') || {}).daten || {}), gewicht: 0.012 };
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    # 1.985.0: Auftragssuche findet auch Bemerkungen im Lieferplan (Bestellnummern der Abrufe)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("BE-4711"); pg.wait_for_timeout(500)
    zt = pg.locator("#inhalt .erp-tabelle tbody").first.inner_text() if pg.locator("#inhalt .erp-tabelle tbody").count() else ""
    pruefe("2026000700" in zt, "Suche nach Lieferplan-Bemerkung findet den Auftrag: %s" % zt[:120])
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000700").first.click(); pg.wait_for_timeout(800)
    bem = pg.locator("[data-erp-abruf-bem]")
    pruefe(bem.count() >= 1 and "BE-4711" in bem.first.inner_text(), "Auftrag zeigt Bemerkung im Lieferplan (%d)" % bem.count())
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    def oeffnen():
        pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
        pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
        pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700").first.click()
        pg.wait_for_selector("[data-erp-lspos]")
    oeffnen()
    sel = pg.locator("[data-erp-lsfaellig] select")
    pruefe(sel.count() == 1, "Auswahl Fälligkeit da")
    pruefe(sel.locator("option").count() == 2, "zwei offene Fälligkeiten")
    menge = lambda k: pg.locator(f"[data-erp-lsteil='{k}'] input").first.input_value()
    pruefe(menge(0) == "150", "Vorschlag erste Fälligkeit: ganze erste Charge (%s)" % menge(0))
    pruefe(pg.locator("[data-erp-lsteil]").count() == 2, "300 auf zwei Chargen verteilt")
    sel.select_option("1"); pg.wait_for_timeout(200)
    pruefe(menge(0) == "150" and menge(1) == "50", "zweite Fälligkeit: 150 + 50 (%s, %s)" % (menge(0), menge(1)))
    # 1.989.3: Versanddaten gleich beim Erstellen
    vsf = lambda n: pg.locator("[data-erp-ls-versand] [data-erp-feld='%s'], [data-erp-ls-versand] [name='%s']" % (n, n)).first
    pruefe(pg.locator("[data-erp-ls-versand]").count() == 1, "Versanddaten im Lieferschein-Fenster")
    nt = pg.locator("[data-erp-ls-netto]").inner_text()
    pruefe("2.4 kg" in nt, "Nettogewicht aus Teilegewicht × Menge (200 × 12 g): %s" % nt)
    # 1.993.0: Schmelze-Nr. je Charge, nur gedruckt wenn ausgefüllt
    pg.locator("[data-erp-lsteil='0'] [name='schmelze'], [data-erp-lsteil='0'] [data-erp-feld='schmelze']").first.fill("S-98765")
    # 1.1149.0: Verpackungsinfo je Charge neben der Schmelze
    pg.locator("[data-erp-lsteil='0'] [name='verpackungsinfo'], [data-erp-lsteil='0'] [data-erp-feld='verpackungsinfo']").first.fill("Kiste 3, je 50 Stk.")
    vsf("verp_kosten").fill("12.50"); vsf("porto").fill("8.00"); vsf("gewicht_brutto").fill("14.2")
    # 1.1151.0: Endverpackung und Versandbedingung (Auswahl) beim Erstellen
    vsf("endverpackung").fill("2 Kartons")
    vo = pg.locator("[data-erp-ls-versand] select[data-erp-feld='versand'] option").all_inner_texts()
    pruefe("per DHL" in vo and "abgeholt" in vo, "Versandbedingung als Auswahl: %s" % vo)
    vsf("versand").select_option("per DHL")
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click(); pg.wait_for_timeout(1500)
    lsd = pg.evaluate("(TEST.daten.erp_belege.find(b => b.typ === 'lieferschein' && b.bezug_id === 'ab2') || {}).daten || {}")
    pruefe(not lsd.get("verpackung") and lsd.get("verp_kosten") == "12.50" and lsd.get("porto") == "8.00" and str(lsd.get("gewicht_brutto")) in ("14.2", "14.20"), "Versanddaten gespeichert: %s" % {k: lsd.get(k) for k in ("verpackung", "verp_kosten", "porto", "gewicht_brutto")})
    pruefe(lsd.get("endverpackung") == "2 Kartons" and lsd.get("versand") == "per DHL", "Endverpackung und Versand gespeichert: %s, %s" % (lsd.get("endverpackung"), lsd.get("versand")))
    ls = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.bezug_id === 'ap9').map(p => [p.menge, p.daten.charge, (p.daten.faelligkeit || {}).i])")
    pruefe(sorted(ls) == [[50, "2026FA02", 1], [150, "2026FA01", 1]], "zwei LS-Positionen mit Fälligkeit 2: %s" % ls)
    sm = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.bezug_id === 'ap9').map(p => [p.daten.charge, p.daten.schmelze || ''])")
    pruefe(sorted(sm) == [["2026FA01", "S-98765"], ["2026FA02", ""]], "Schmelze-Nr. nur bei der ersten Charge: %s" % sm)
    vi = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.bezug_id === 'ap9').map(p => [p.daten.charge, p.daten.verpackungsinfo || ''])")
    pruefe(sorted(vi) == [["2026FA01", "Kiste 3, je 50 Stk."], ["2026FA02", ""]], "Verpackungsinfo nur bei der ersten Charge: %s" % vi)
    bw = pg.evaluate("TEST.daten.erp_bewegungen.filter(b => b.art === 'lieferung').map(b => b.menge).sort((a, b) => a - b)")
    pruefe(bw == [-150, -50], "Lager je Charge abgebucht: %s" % bw)
    # 1.991.0: neuer LS geht gleich auf; dort weitere Positionen hinzufügen
    lsw = pg.locator("[data-erp-typ='lieferschein']")
    pruefe(lsw.count() == 1, "Neuer Lieferschein geht gleich auf")
    pruefe(lsw.locator("[data-erp-ansicht-neupos]").count() == 0, "kein „+ Position“ im Lieferschein (1.1148.0)")
    lsw.locator("[data-erp-drucken]").first.click(); pg.wait_for_timeout(1500)
    if pg.locator("[data-erp-beilagen-drucken]").count(): pg.locator("[data-erp-beilagen-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pruefe(pg.locator(".erp-vorschau__seite").count() >= 1, "Lieferschein-Druck mit Verpackungsinfo: Vorschau da")
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    lsw.locator("[data-erp-aktion='lspos']").click(); pg.wait_for_selector("h2:has-text('Positionen zu Lieferschein')", timeout=8000)
    dlg = pg.locator(".dialog:has(h2:has-text('Positionen zu Lieferschein'))")
    zl = dlg.locator("[data-erp-lspos]", has_text="2026000700")
    pruefe(zl.count() == 1 and not zl.locator("input[type=checkbox]").first.is_checked(), "offene Position des Kunden zur Auswahl, nicht vorgewählt")
    zl.locator("input[type=checkbox]").first.check()
    zl.locator("[data-erp-lsteil='0'] input").first.fill("100")
    # 1.1142.0: Bruttogewicht auch beim Hinzufügen, Netto über alle Positionen zusammengezählt
    nt2 = dlg.locator("[data-erp-ls-netto]").inner_text()
    pruefe("gesamt" in nt2 and "2.4 kg" not in nt2 and "–" not in nt2.split(":")[-1][:3], "Netto gesamt mit bisherigen Positionen: %s" % nt2)
    bf = dlg.locator("[data-erp-ls-versand] [name='gewicht_brutto'], [data-erp-ls-versand] [data-erp-feld='gewicht_brutto']").first
    pruefe(bf.input_value() in ("14.2", "14.20"), "Brutto aus dem Kopf vorbelegt: %s" % bf.input_value())
    pg.screenshot(path="/tmp/ls_brutto_hinzu.png")
    bf.fill("21.7")
    # 1.1151.0: beim Hinzufügen wieder Verpackungskosten und Porto (addiert), Endverpackung, Versand
    dv = lambda n: dlg.locator("[data-erp-ls-versand] [data-erp-feld='%s']" % n).first
    pruefe(dv("endverpackung").input_value() == "2 Kartons" and dv("versand").input_value() == "per DHL", "Endverpackung und Versand vorbelegt")
    pruefe(dv("verp_kosten").input_value() == "" and dv("porto").input_value() == "", "Kosten und Porto leer (werden dazugezählt)")
    dv("verp_kosten").fill("7.50"); dv("porto").fill("2"); dv("endverpackung").fill("1 EW Palette 80x60x50cm"); dv("versand").select_option("abgeholt")
    pg.screenshot(path="/tmp/ls_hinzu_versand.png")
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(500)
    # 1.1285.0: 100 auf die Fälligkeit mit 300 ist weniger als fällig, Frage → Teillieferung
    pruefe(pg.locator("[data-unterlieferung]").count() == 1, "Frage bei Unterlieferung der Fälligkeit")
    if pg.locator("[data-unter-teil]").count(): pg.locator("[data-unter-teil]").click()
    pg.wait_for_timeout(1500)
    lsd2 = pg.evaluate("(TEST.daten.erp_belege.find(b => b.typ === 'lieferschein' && b.bezug_id === 'ab2') || {}).daten || {}")
    pruefe(str(lsd2.get("gewicht_brutto")) == "21.7" and lsd2.get("endverpackung") == "1 EW Palette 80x60x50cm", "Brutto im Kopf nachgeführt, Rest bleibt: %s" % lsd2.get("gewicht_brutto"))
    pruefe(lsd2.get("verp_kosten") == "20.00" and lsd2.get("porto") == "10.00", "Kosten und Porto summiert: %s / %s" % (lsd2.get("verp_kosten"), lsd2.get("porto")))
    pruefe(lsd2.get("endverpackung") == "1 EW Palette 80x60x50cm" and lsd2.get("versand") == "abgeholt", "Endverpackung und Versand nachgeführt")
    lsw.locator("[data-erp-drucken]").first.click(); pg.wait_for_timeout(1500)
    if pg.locator("[data-erp-beilagen-drucken]").count(): pg.locator("[data-erp-beilagen-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000); pg.wait_for_timeout(800)
    # Die Vorschau besteht aus Bildern; Inhalt (Verpackung = Endverpackung, CHF 20.00, CHF 10.00, abgeholt) im Bild geprüft
    pruefe(pg.locator(".erp-vorschau__seite").count() >= 1, "Druck nach dem Hinzufügen: Vorschau da (/tmp/ls_druck_versand.png)")
    pg.locator(".erp-vorschau__seite").last.screenshot(path="/tmp/ls_druck_versand.png")
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    lsid = pg.evaluate("(TEST.daten.erp_belege.find(b => b.typ === 'lieferschein' && b.bezug_id === 'ab2') || {}).id")
    lp = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.beleg_id === '%s').map(p => [p.pos, p.menge]).sort((a, b) => a[0] - b[0])" % lsid)
    pruefe(len(lp) == 3 and lp[2] == [3, 100], "Position 3 mit 100 Stk. angehängt (Gewatec-Zählweise 1, 2, 3): %s" % lp)
    nbl = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'lieferschein' && b.bezug_id === 'ab2').length")
    pruefe(nbl == 1, "kein zweiter Lieferschein")
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    oeffnen()
    opt = pg.locator("[data-erp-lsfaellig] select option").all_inner_texts()
    pruefe(len(opt) == 1 and "200" in opt[0], "danach nur noch erste Fälligkeit offen, 100 davon nachgeliefert: %s" % opt)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
