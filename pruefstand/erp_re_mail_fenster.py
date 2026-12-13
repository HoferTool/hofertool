# „PDF + Mail“ im eigenen Browserfenster des Test ERP: Ordnerwahl und Downloads müssen im Fenster
# laufen, in dem geklickt wurde (1.1214.1, Patrick 13. Dezember 2026: „ich kann den speicherordner
# nicht wählen“). Erfundene Daten.
import time, re, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_belege_gewatec = [
 { gw_key:'LS1', typ:'lieferschein', nr:'2026015420', datum:'2026-11-28', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:200, einheit:'Stk', preis:3.72, preis_pro:1, betrag:744, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'4600000999', daten:{ pos:1 } },
 { gw_key:'LS2', typ:'lieferschein', nr:'2026015421', datum:'2026-11-29', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:50, einheit:'Stk', preis:3.72, preis_pro:1, betrag:186, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'LS3', typ:'lieferschein', nr:'2026015300', datum:'2026-11-20', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:10, einheit:'Stk', preis:3.72, preis_pro:1, betrag:37.2, erledigt:true, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } }];
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten = { ...((TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten || {}), sammel: false, rechnung_mail: 'rechnungen@muster.invalid' };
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
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.evaluate("document.querySelector(\"[data-erp-reiter='rechnung']\").click()"); pg.wait_for_timeout(400)
    pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-gwlswahl]", timeout=10000)
    for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
    for c in pg.locator("[data-erp-gwlswahl] input").all(): c.check()
    pg.evaluate("TEST.eigenesFenster = true")
    with pg.context.expect_page() as neu:
        pg.locator(".dialog:has([data-erp-gwlswahl]) [data-erp-ja]").click()
    w = neu.value
    w.wait_for_selector("[data-erp-neue-re]", timeout=15000)
    pruefe(True, "Erstellte Rechnungen im eigenen Fenster")
    # Ordnerwahl nur im eigenen Fenster erlaubt (im Hauptfenster wirft sie wie Chrome ohne Klick)
    pg.evaluate("() => { window.showDirectoryPicker = async () => { throw new DOMException('Must be handling a user gesture', 'SecurityError'); }; }")
    w.evaluate("""() => { window.__abgelegt = []; window.showDirectoryPicker = async () => ({ name: 'Rechnungen', queryPermission: async () => 'granted', requestPermission: async () => 'granted',
      getFileHandle: async (n) => ({ createWritable: async () => ({ write: async (b) => window.__abgelegt.push([n, b.size]), close: async () => {} }) }) }); }""")
    dl = []
    w.on("download", lambda x: dl.append(x.suggested_filename))
    w.locator("[data-erp-neue-re-mail]").click()
    pg.wait_for_function("(TEST.rechnungMails || []).length >= 2", timeout=20000)
    w.wait_for_timeout(1500)
    ab = w.evaluate("window.__abgelegt")
    pruefe(len(ab) == 2 and all(x[0].startswith("Rechnung") and x[0].endswith(".pdf") for x in ab), "PDFs über die Ordnerwahl im eigenen Fenster abgelegt: %s" % ab)
    pruefe(len(dl) == 2 and all(x.endswith(".eml") for x in dl), "Mails im eigenen Fenster heruntergeladen: %s" % dl)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
