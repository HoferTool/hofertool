# Mehrere Rechnungen aus Lieferscheinen: danach Liste mit Öffnen und Sammeldruck im
# Druckfenster des Browsers (1.1203.0, Wunsch Patrick 12. Dezember 2026). Erfundene Daten.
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
    pg.locator(".dialog:has([data-erp-gwlswahl]) [data-erp-ja]").click()
    pg.wait_for_selector("[data-erp-neue-re]", timeout=10000)
    zeilen = pg.locator("[data-erp-neue-re-zeile]").evaluate_all("l => l.map(e => e.dataset.erpNeueReZeile)")
    pruefe(len(zeilen) == 2, "Liste mit 2 erstellten Rechnungen: %s" % zeilen)
    pruefe(pg.locator("[data-erp-neue-re-drucken]").inner_text().strip() == "Drucken (2)", "alle vorgewählt")
    # Öffnen und wieder schliessen: zurück in der Liste
    pg.locator("[data-erp-neue-re-oeffnen]").first.click(); pg.wait_for_timeout(600)
    pruefe(pg.locator(".gf").count() >= 2, "Rechnung geht über der Liste auf")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-erp-neue-re]").count() == 1, "nach dem Schliessen wieder in der Liste")
    # Nur eine wählen und drucken
    pg.locator("[data-erp-neue-re-zeile] input").nth(1).uncheck()
    pruefe(pg.locator("[data-erp-neue-re-drucken]").inner_text().strip() == "Drucken (1)", "einzeln abwählbar")
    pg.locator("[data-erp-neue-re-zeile] input").nth(1).check()
    # Je Rechnung ein eigener Druckauftrag mit „Rechnung <Nr.>“ als Name (1.1212.0)
    pg.evaluate("TEST.rahmenTitel = []; TEST.rahmenDruck = 0")
    pg.locator("[data-erp-neue-re-drucken]").click()
    pg.wait_for_function("(TEST.rahmenTitel || []).length >= 2", timeout=30000)
    pg.wait_for_timeout(600)
    titel = pg.evaluate("TEST.rahmenTitel")
    pruefe(sorted(titel) == sorted(["Rechnung " + z for z in zeilen]), "zwei Druckaufträge, je mit der Nummer: %s" % titel)
    pruefe(pg.evaluate("!TEST.sammelDruck"), "kein Sammeldokument mehr")
    # Per Mail: je Rechnung eine .eml mit Empfänger, Betreff, Text und PDF
    dl = []
    pg.on("download", lambda d: dl.append(d))
    pg.evaluate("""TEST.abgelegt = []; TEST.rechnungOrdner = { name: 'Rechnungen', getFileHandle: async (n) => ({ createWritable: async () => ({ write: async (b) => TEST.abgelegt.push([n, b.size]), close: async () => {} }) }) }""")
    pg.locator("[data-erp-neue-re-mail]").click()
    pg.wait_for_function("(TEST.rechnungMails || []).length >= 2", timeout=60000)
    pg.wait_for_timeout(1500)
    m = pg.evaluate("TEST.rechnungMails.map(x => ({ an: x.an, name: x.name, anhang: x.anhang, text: x.text, eml: x.eml.slice(0, 2000), len: x.eml.length }))")
    pruefe(sorted(x.suggested_filename for x in dl) == sorted("Rechnung %s.eml" % z for z in zeilen), "zwei Mail-Dateien heruntergeladen: %s" % [x.suggested_filename for x in dl])
    e0 = m[0]
    pruefe(e0["an"] == ["rechnungen@muster.invalid"] and "To: rechnungen@muster.invalid" in e0["eml"], "An = Rechnungsmail des Kunden")
    pruefe("X-Unsent: 1" in e0["eml"], "geht in Outlook als neue Nachricht auf")
    nr = e0["anhang"][len("Rechnung"):-4]
    pruefe(e0["anhang"] == "Rechnung" + nr + ".pdf" and nr in zeilen, "Anhang Rechnung<Nr>.pdf: %s" % e0["anhang"])
    import base64
    subj = re.search(r"Subject: =\?UTF-8\?B\?([^?]+)\?=", e0["eml"]).group(1)
    pruefe(base64.b64decode(subj).decode() == "Rechnung " + nr, "Betreff Rechnung <Nr>")
    pruefe(e0["text"].startswith("Sehr geehrte Damen und Herren,\n\nanbei erhalten Sie unsere Rechnung " + nr + " vom ")
           and "Mit freundlichen Grüssen\nHofer + Co Präzisionsdrehteile AG\nBuchhaltung" in e0["text"], "Text wie im Gewatec-Mail")
    pruefe(e0["len"] > 20000 and "application/pdf" in pg.evaluate("TEST.rechnungMails[0].eml"), "PDF hängt an (%d Zeichen)" % e0["len"])
    pdfb64 = pg.evaluate("(() => { const e = TEST.rechnungMails[0].eml; const i = e.indexOf('application/pdf'); return e.slice(i).split('\\r\\n\\r\\n')[1].slice(0, 200).replace(/\\r\\n/g, ''); })()")
    pruefe(base64.b64decode(pdfb64[:100])[:5] == b"%PDF-", "Anhang ist ein PDF")
    ab = pg.evaluate("TEST.abgelegt")
    pruefe(sorted(x[0] for x in ab) == sorted("Rechnung%s.pdf" % z for z in zeilen) and all(x[1] > 10000 for x in ab), "PDFs im Rechnungsordner abgelegt: %s" % ab)
    # Beleg: Knopf „Per Mail“
    pg.locator("[data-erp-neue-re-oeffnen]").first.click(); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-erp-re-mail]").count() == 1, "Rechnung hat Knopf Per Mail")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pg.screenshot(path="/tmp/neue-re.png")
    # Nur eine Rechnung erstellen: sie geht gleich auf (1.1212.0)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.reload(); pg.wait_for_timeout(2500)
    pg.evaluate("document.querySelector(\"[data-erp-reiter='rechnung']\").click()"); pg.wait_for_timeout(400)
    pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-gwlswahl]", timeout=10000)
    for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
    for c in pg.locator("[data-erp-gwlswahl] input").all(): c.uncheck()
    pg.locator("[data-erp-gwlswahl] input").first.check()
    pg.locator(".dialog:has([data-erp-gwlswahl]) [data-erp-ja]").click()
    pg.wait_for_selector("[data-erp-re-mail]", timeout=10000)
    pruefe(pg.locator("[data-erp-neue-re]").count() == 0 and pg.locator("[data-erp-drucken]").count() == 1, "eine Rechnung: Beleg geht direkt auf")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
