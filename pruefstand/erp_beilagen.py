# Beilagen zum Lieferschein (1.974.0, Wunsch Patrick 30. November 2026): nach
# „Lieferschein anlegen“ in der Logistik fragt das ERP, was mitgedruckt wird
# (Rohmaterialzertifikat, Prüfbericht, spezielle Prüfberichte). Der Weg: Charge
# der LS-Position = FA, FA → Bestellung (WE-Charge der Material-Entnahme),
# Bestellung → material_zertifikate; Prüfprotokolle mit fa_nr. Erfundene Daten.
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
  { id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 100, einheit: 'Stk', preis: 3.72, termin: '2026-12-01', daten: {} },
  { id: 'fp1', beleg_id: 'fa1', pos: 10, artikel_id: 'a2', menge: 600, einheit: 'Stk', daten: {} });
TEST.daten.erp_bewegungen = [
  { id: 'bw1', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA01', menge: 600, art: 'fertig', beleg_id: 'fa1', datum: '2026-11-20' },
  { id: 'bw3', artikel_id: 'r1', lager_id: 'L1', charge: 'WE-2026008791-2', menge: -5, art: 'entnahme', beleg_id: 'fa1', datum: '2026-11-11' },
  { id: 'bw2', artikel_id: 'r1', lager_id: 'L1', charge: 'WE-2026008792-1', menge: -10, art: 'entnahme', beleg_id: 'fa1', datum: '2026-11-10' }];
TEST.daten.material_zertifikate = [
  { id: 'z1', be_nr: '2026008792', pos: 10, name: 'Zeugnis 3.1.png', url: 'https://probe.invalid/zeugnis.png', charge: 'S123', erstellt_am: '2026-11-10T08:00:00Z' },
  { id: 'z5', be_nr: '2026008791', name: 'R1.png', url: 'https://probe.invalid/r1.png', pos: 10, charge: 'H1', erstellt_am: '2026-11-10T08:00:00Z' },
  { id: 'z6', be_nr: '2026008791', name: 'R2.png', url: 'https://probe.invalid/r2.png', pos: 20, charge: 'H2', erstellt_am: '2026-11-11T08:00:00Z' },
  { id: 'z3', be_nr: '2026008790', name: 'A.png', url: 'https://probe.invalid/a.png', charge: 'C1', erstellt_am: '2026-11-10T08:00:00Z' },
  { id: 'z4', be_nr: '2026008790', name: 'B.png', url: 'https://probe.invalid/b.png', charge: 'C2', erstellt_am: '2026-11-11T08:00:00Z' },
  { id: 'z2', be_nr: '2099999999', name: 'Fremd.png', url: 'https://probe.invalid/fremd.png', erstellt_am: '2026-11-10T08:00:00Z' }];
TEST.daten.pruefprotokolle = [
  { id: 'pp1', hoco_nr: '10099-0594', fa_nr: '2026FA01', kopf: { art: 'endkontrolle', zeilen: [] }, werte: {}, entscheid: 'i.O.', abgeschlossen_am: '2026-11-20T10:00:00Z', erstellt_am: '2026-11-20T09:00:00Z' },
  { id: 'pp2', hoco_nr: '10099-0594', fa_nr: '2026FA01', kopf: { art: 'erstteil', zeilen: [] }, werte: {}, erstellt_am: '2026-11-19T09:00:00Z' },
  { id: 'pp3', hoco_nr: '10099-0594', fa_nr: '2026FA99', kopf: { art: 'endkontrolle', zeilen: [] }, werte: {}, erstellt_am: '2026-11-19T09:00:00Z' }];
TEST.daten.druckauftraege = [];
"""
PNG = png_bauen(40, 60)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    pg.route("https://probe.invalid/**", lambda r: r.fulfill(status=200, content_type="image/png", body=PNG, headers={"Access-Control-Allow-Origin": "*"}))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(400)
    z = pg.locator("[data-logi-funktion='ls-neu'] .erp-tabelle tbody tr", has_text="2026000700")
    pruefe(z.count() == 1, "Auftrag mit Bestand in der Liste")
    z.first.click(); pg.wait_for_selector("[data-erp-lspos]")
    pg.locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click()
    # 1.991.0: der neue Lieferschein geht gleich auf, „Drucken“ fragt die Beilagen
    pg.wait_for_selector("[data-erp-typ='lieferschein'] [data-erp-drucken]", timeout=15000)
    pruefe(pg.locator("[data-erp-typ='lieferschein']").count() == 1, "Neuer Lieferschein geht gleich auf")
    pg.locator("[data-erp-typ='lieferschein'] [data-erp-drucken]").click()
    pg.wait_for_selector("[data-erp-beilagen]", timeout=15000)
    pg.wait_for_selector("[data-erp-beilage]", timeout=15000); pg.wait_for_timeout(500)
    f = pg.locator("[data-erp-beilagen]")
    ids = pg.evaluate("[...document.querySelectorAll('[data-erp-beilage]')].map(e => e.dataset.erpBeilage + ':' + e.querySelector('input').checked)")
    pruefe("zz1:true" in ids and not any(x.startswith("zz2") for x in ids), "Zertifikat der Bestellung des FA, angehakt: %s" % ids)
    pruefe("ppp1:true" in ids and "ppp2:true" in ids and not any(x.startswith("ppp3") for x in ids), "Prüfprotokolle des FA, auch offene angehakt (1.1168.0): %s" % ids)
    pruefe("Keine am FA oder Auftrag" in f.locator("[data-erp-beilagen-art='spezial']").inner_text(), "Spezielle Prüfberichte: Platz da, noch leer")
    pruefe("zz5:false" in ids and "zz6:false" in ids, "Rahmen mit zwei Zertifikaten: beide da, keines vorgewählt: %s" % ids)
    pruefe("3 Beilagen" in f.locator("[data-erp-beilagen-drucken]").inner_text(), "Knopf nennt die Anzahl")
    pruefe(f.locator("[data-erp-beilage-ansehen='ppp2']").count() == 1, "Offenes Protokoll: Knopf Ansehen")
    f.locator("[data-erp-beilage-ansehen='ppp2']").click(); pg.wait_for_timeout(2500)
    pruefe(pg.locator(".betrachter, [data-betrachter], .bt-fenster").count() > 0, "Ansehen öffnet das PDF im Betrachter")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-erp-beilagen]").count() == 1, "Beilagen-Fenster bleibt offen")
    pg.screenshot(path="/tmp/beilagen.png")
    f.locator("[data-erp-beilagen-drucken]").click()
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=40000)
    n = int(pg.locator("[data-erp-vorschau-seiten]").get_attribute("data-erp-vorschau-seiten"))
    pruefe(n >= 3, "Vorschau: Lieferschein + Zertifikat + Prüfbericht = %d Seiten" % n)
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    # Spalte „Zertifikat“ in der Liste der Bestellungen (1.975.0)
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(1200)
    pruefe("Zertifikat" in pg.locator(".erp-tabelle thead").first.inner_text(), "Bestellliste: Spalte Zertifikat")
    z = pg.locator("[data-erp-zeile='be1']")
    pruefe(z.locator("[data-erp-zert-link]").count() == 1, "Bestellung mit Zertifikat hat den Link")
    pruefe(pg.locator("[data-erp-zeile='be3'] [data-erp-zert-link]").count() == 0, "Bestellung ohne Zertifikat: leer")
    pruefe(pg.locator("[data-erp-zeile='be2'] [data-erp-zert-link]").all_inner_texts() == ["📄 C1", "📄 C2"], "zwei Chargen: zwei Links mit Charge: %s" % pg.locator("[data-erp-zeile='be2'] [data-erp-zert-link]").all_inner_texts())
    n0 = pg.locator("[data-erp-beleg]").count()
    z.locator("[data-erp-zert-link]").click(); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-erp-beleg]").count() == n0, "Link öffnet das Zertifikat, nicht die Bestellung")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
