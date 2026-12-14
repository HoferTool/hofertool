# Angebot per Mail (1.1226.0, Patrick 14. Dezember 2026): „PDF + Mail“ in der
# Kalkulation, Mail an „Ihr Zeichen“ bzw. die Kundenmail, ohne Ablage und ohne Rückfrage.
import time, base64, re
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
TEST.daten.erp_artikel = []; TEST.daten.erp_partner = [{ id: 'k1', art: 'kunde', nr: '10332', name: 'Gysin AG', aktiv: true,
  daten: { mail: 'info@gysin.invalid', kontakte: [{ name: 'H. Meier', mail: 'meier@gysin.invalid' }], adresse: { strasse: 'Stammweg 1', plz: '4500', ort: 'Solothurn', land: 'CH' } } }];
const kk = (id, nr, art, bez, sammel, preis, zeichen) => ({ id, nr, kunde: 'Gysin AG', artikel: art, geaendert_am: '2026-11-0' + nr.slice(-1) + 'T08:00:00Z',
  daten: { kopf: { kunde: 'Gysin AG', kundencode: '10332', artikel: art, bezeichnung: bez, sammel, anfrage_nr: 'AN-9', zeichen }, material: { bez: '1.4305' }, ags: [],
    preis: { pe: '1', waehrung: 'CHF', rundung: '0.01' }, staffeln: [{ menge: '1000', lose: '1', angebot: preis }] } });
TEST.daten.kalkulationen = [kk('kk1', '20260021', '10332-0706', 'Ring Gear', '', '3.65', 'H. Meier'), kk('kk2', '20260022', '10332-0707', 'Sun Gear', 'S1', '4.10', '')];
"""
def eml_lesen(dl):
    return open(dl.value.path(), "rb").read().decode("latin-1")
def text_aus(eml):
    teile = re.findall(r'charset="utf-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n(.*?)\r\n\r\n--', eml, re.S)
    return base64.b64decode(teile[0].replace("\r\n", "")).decode("utf-8") if teile else ""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1400, "height": 1000}, accept_downloads=True)
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche")
    pg.fill("#kalk-suche", "20260021"); pg.wait_for_selector("[data-kalk='kk1']"); pg.wait_for_timeout(500)
    pg.click("[data-kalk='kk1']"); pg.wait_for_selector("[data-kalk-reiter='angebot']"); pg.wait_for_timeout(1200)
    pg.locator("[data-kalk-reiter='angebot']").click(); pg.wait_for_selector("#kalk-mail")
    with pg.expect_download(timeout=30000) as dl: pg.click("#kalk-mail")
    eml = eml_lesen(dl)
    pruefe(dl.value.suggested_filename == "Angebot 20260021.eml", "Mail-Datei: %s" % dl.value.suggested_filename)
    pruefe("To: meier@gysin.invalid" in eml and "X-Unsent: 1" in eml, "an den Ansprechpartner aus „Ihr Zeichen“, als Entwurf")
    pruefe("application/pdf" in eml, "PDF angehängt")
    m = pg.evaluate("TEST.angebotMail")
    pruefe(m and m["anhang"] == "Angebot 20260021.pdf" and m["groesse"] > 5000, "Anhang Angebot 20260021.pdf (%s Byte)" % (m and m["groesse"]))
    pruefe(m and "Angebot 20260021" in m["betreff"] and "AN-9" in m["betreff"], "Betreff: %s" % (m and m["betreff"]))
    t = text_aus(eml)
    pruefe("Anbei erhalten Sie unser Angebot 20260021" in t, "Mailtext: %s" % t[:120].replace("\n", " | "))
    pruefe("ablegen?" not in pg.locator("body").inner_text(), "keine Rückfrage zur Ablage")
    # Knopf „Vorschau“ (seit 1.1227.0): Angebot in der Druckvorschau, ohne Druckfenster
    pg.click("#kalk-pdf-vorschau"); pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pruefe(not pg.evaluate("TEST.rahmenDruck || 0"), "Vorschau: Angebot am Bildschirm, nichts gedruckt")
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    # Zweite Kalkulation ohne Zeichen: allgemeine Kundenmail, Sammelangebot auch per Mail
    pg.locator("#kalk-zurueck").first.click(); pg.wait_for_timeout(500)
    pg.fill("#kalk-suche", "20260022"); pg.wait_for_selector("[data-kalk='kk2']"); pg.wait_for_timeout(500)
    pg.click("[data-kalk='kk2']"); pg.wait_for_selector("[data-kalk-reiter='angebot']"); pg.wait_for_timeout(1200)
    pg.locator("[data-kalk-reiter='angebot']").click(); pg.wait_for_selector("#kalk-sammel-mail")
    with pg.expect_download(timeout=30000) as dl2: pg.click("#kalk-sammel-mail")
    eml2 = eml_lesen(dl2)
    pruefe("To: info@gysin.invalid" in eml2, "ohne Zeichen: allgemeine Kundenmail")
    pruefe(dl2.value.suggested_filename == "Angebot 20260022.eml", "Sammelangebot als Mail: %s" % dl2.value.suggested_filename)
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
