# Kreditorenrechnungen (1.268.0): Ordner wählen, ein gescannter Stapel mit
# drei Rechnungen wird getrennt und je Lieferant abgelegt, eine unbekannte
# kommt nach „_Zuordnen“, wird dort von Hand abgelegt und danach erkannt.
# Erfundene Lieferanten, keine echten Rechnungen im Repository.
import time, base64
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)

# Kleine PDF mit Text je Seite, ohne Bibliothek
def pdf(seiten):
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", None, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    kids = []
    for zeilen in seiten:
        inhalt = "BT /F1 11 Tf 50 800 Td 14 TL " + " ".join("(" + z.replace("(", "").replace(")", "") + ") '" for z in zeilen) + " ET"
        objs.append("<< /Length %d >>\nstream\n%s\nendstream" % (len(inhalt.encode("latin-1")), inhalt))
        objs.append("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>" % len(objs))
        kids.append(len(objs))
    objs[1] = "<< /Type /Pages /Kids [%s] /Count %d >>" % (" ".join("%d 0 R" % k for k in kids), len(kids))
    aus = b"%PDF-1.4\n"; pos = []
    for i, o in enumerate(objs):
        pos.append(len(aus)); aus += ("%d 0 obj\n%s\nendobj\n" % (i + 1, o)).encode("latin-1")
    xref = len(aus)
    aus += ("xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1)).encode() + b"".join(b"%010d 00000 n \n" % p for p in pos)
    aus += ("trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, xref)).encode()
    return aus

HOFER = ["Hofer + Co. Praezisionsdrehteile", "Alte Bernstrasse 24", "4573 Lohn-Ammannsegg"]
STAPEL = pdf([
    ["Muster Werkzeug AG, Feldweg 3, 8000 Zuerich, CHE-111.222.333 MWST"] + HOFER + ["Rechnung RE-4711", "Rechnungsdatum 27.10.2026", "Bestelldatum 20.10.2026", "Seite 1 von 2"],
    [],  # leere Rückseite (beidseitig gescannt) trennt nicht
    ["Muster Werkzeug AG", "Rechnung RE-4711", "Total CHF 120.00", "Seite 2 von 2"],
    [],
    ["Empfangsschein   Zahlteil", "Konto / Zahlbar an", "CH44 3199 9123 0008 8901 2", "Beispiel Stahl GmbH", "Industriestrasse 1", "Referenz"]
        + ["Rechnungsnummer 55001", "Datum 28.10.2026"],
    # Fusszeile nur „1/2“ ohne „Seite“, Nummer auf Seite 2 falsch gelesen,
    # „Konto-/ Zahlbar an“ mit Bindestrich (wie bei Notz Metall)
    ["Rechnung 3301 - 20.10.2026"] + HOFER + ["Total CHF 50.00", "1/2"],
    ["Rechnung 330 1 - 20.10.2026", "2/2"],
    ["Empfangsschein  Zahlteil  Konto-/ Zahlbar an", "CH12 3456 7890 1234 5678 9", "Muster Metall AG", "Bernstrasse 1", "Rechnung 3301 - 20.10.2026"],
    ["Kleiner Verein"] + HOFER + ["Rechnungs-Nr 0099", "Rechnungsdatum 26.10.2026", "IBAN CH56 0483 5012 3456 7800 9"],
    ["Turnverein Muster"] + HOFER + ["Rechnung 0777", "Rechnungsdatum 25.10.2026", "Bankverbindung:", "Turnverein Muster", "IBAN CH93 0076 2011 6238 5295 7", "Raiffeisenbank"],
    # Ohne QR und ohne gelernte Liste: Briefkopf und Fusszeile (1.346.0)
    ["Praezi Werkzeuge GmbH", "Seeweg 9, 6300 Zug"] + HOFER + ["Rechnung Nr. 88-120", "Datum 24.10.2026", "Pos 1 Bohrer von Sandvik Coromant AG",
     "Total CHF 80.00", "Zahlbar an UBS Switzerland AG", "Praezi Werkzeuge GmbH  www.praezi.ch  info@praezi.ch"],
    # OCR liest den Namen leicht anders: kommt trotzdem zum selben Lieferanten
    ["Praezi Werkzeuqe GmbH"] + HOFER + ["Rechnung Nr. 88-121", "Datum 25.10.2026", "www.praezi.ch"],
    # Mehrere Rechnungen desselben Lieferanten hintereinander (Brack)
    ["Muster Werkzeug AG, CHE-111.222.333 MWST"] + HOFER + ["Rechnung RE-5001", "Rechnungsdatum 21.10.2026"],
    ["Muster Werkzeug AG, CHE-111.222.333 MWST"] + HOFER + ["Rechnung RE-5002", "Rechnungsdatum 22.10.2026"],
    # Andere Firma ohne erkannte Nummer gleich danach: eigene Rechnung, nicht angehängt
    ["Elektro Beispiel AG", "Dorfstrasse 5, 4500 Solothurn"] + HOFER + ["RECHNUNG", "Datum 26.10.2026", "Total CHF 300.00", "www.elektro-beispiel.ch"],
])

ORDNER = """
(async () => {
  const root = await navigator.storage.getDirectory();
  for await (const [n] of root.entries()) await root.removeEntry(n, { recursive: true });
  const h = await root.getDirectoryHandle('Rechnungen Kreditoren', { create: true });
  window.KRED = h;
  window.showDirectoryPicker = async () => h;
})();
"""
BAUM = """async () => { const baum = async (d, pre) => { let a = []; for await (const [n, e] of d.entries()) {
  a.push(pre + n); if (e.kind === 'directory') a = a.concat(await baum(e, pre + n + '/')); } return a; };
  return (await baum(window.KRED, '')).sort(); }"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.add_init_script(ORDNER)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n"))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(800)
    pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(500)
    pg.locator("[data-einst='dokumente']").click(); pg.wait_for_selector("[data-kred-zum-erp]"); pg.wait_for_timeout(300)
    # Seit 1.999.0 im HOFER-ERP unter Rechnungen → Fibu; in den Einstellungen nur noch ein Verweis
    pruefe("Einstellungen: Verweis statt Ablage", pg.locator("#kred-ordner").count() == 0
           and "kreditoren" in pg.get_attribute("[data-kred-zum-erp]", "href"))
    pg.evaluate("location.hash='#/erp/kreditoren'"); pg.wait_for_selector("#kred-ordner", timeout=15000); pg.wait_for_timeout(300)
    pruefe("ERP: Rechnungen → Fibu → Kreditoren gewählt", pg.locator("[data-erp-reiter='rechnung'].aktiv").count() == 1
           and pg.locator("[data-erp-reart='fibu'].knopf--haupt").count() == 1 and pg.locator("[data-erp-fibu='kreditoren'].knopf--haupt").count() == 1)
    pruefe("Noch kein Ordner", "Noch kein Ordner gewählt" in pg.inner_text("#kred"))
    pg.click("#kred-ordner"); pg.wait_for_timeout(600)
    pruefe("Ordner gewählt", "Rechnungen Kreditoren" in pg.inner_text("#kred"))

    pg.evaluate("""async (b64) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const w = await (await window.KRED.getFileHandle('Scan 001.pdf', { create: true })).createWritable();
      await w.write(bytes); await w.close(); }""", base64.b64encode(STAPEL).decode())
    pg.click("#kred-jetzt")
    pg.wait_for_selector("#kred-auftrag.si-auftrag--gut, #kred-auftrag.si-auftrag--fehler", timeout=60000)
    print("Ergebnis:", pg.inner_text("#kred-auftrag"))
    namen = pg.evaluate(BAUM); print("Ordner:", namen)
    pruefe("Zwei Seiten Muster Werkzeug als eine Rechnung", "Muster Werkzeug AG/2026-10-27 RE-4711.pdf" in namen)
    seiten = pg.evaluate("""async () => { const f = await (await (await window.KRED.getDirectoryHandle('Muster Werkzeug AG')).getFileHandle('2026-10-27 RE-4711.pdf')).getFile();
      const t = await f.text(); return (t.match(/\\/Type \\/Page[^s]/g) || []).length; }""")
    pruefe("Leere Rückseiten weg, zwei Seiten: " + str(seiten), seiten == 2)
    pruefe("QR-Zahlteil erkennt Beispiel Stahl", "Beispiel Stahl GmbH/2026-10-28 55001.pdf" in namen)
    pruefe("Fusszeile 1/2 und Konto-/ Zahlbar an", "Muster Metall AG/2026-10-20 3301.pdf" in namen and not any(n.startswith("_Zuordnen/2026-10-20") for n in namen))
    pruefe("Stapel nach _Originale", "_Originale/Scan 001.pdf" in namen and "Scan 001.pdf" not in namen)
    pruefe("Name über der IBAN erkannt", "Turnverein Muster/2026-10-25 0777.pdf" in namen)
    pruefe("Briefkopf ohne QR erkannt", "Praezi Werkzeuge GmbH/2026-10-24 88-120.pdf" in namen)
    pruefe("OCR-Fehler im Namen gleicher Lieferant", "Praezi Werkzeuge GmbH/2026-10-25 88-121.pdf" in namen)
    pruefe("Gleicher Lieferant, andere Nummer getrennt", "Muster Werkzeug AG/2026-10-21 RE-5001.pdf" in namen and "Muster Werkzeug AG/2026-10-22 RE-5002.pdf" in namen)
    pruefe("Andere Firma ohne Nummer nicht angehängt", any(n.startswith("Elektro Beispiel AG/2026-10-26") for n in namen))
    pruefe("Bank und Hersteller nicht als Lieferant", not any(n.startswith(("UBS", "Sandvik")) for n in namen))
    pruefe("Unbekannter nach _Zuordnen", "_Zuordnen/2026-10-26 0099.pdf" in namen)
    pruefe("Zeile zum Zuordnen", pg.locator("#kred-zuordnen .kred-zeile").count() == 1)

    pg.fill("#kred-zuordnen .kred-name", "Kleiner Verein")
    pg.click("#kred-zuordnen .knopf--haupt"); pg.wait_for_timeout(1000)
    namen = pg.evaluate(BAUM)
    pruefe("Von Hand abgelegt", "Kleiner Verein/2026-10-26 0099.pdf" in namen and "_Zuordnen/2026-10-26 0099.pdf" not in namen)
    pruefe("Keine Zeile mehr", pg.locator("#kred-zuordnen").count() == 0)

    # Zweiter Stapel: jetzt kennt die App alle drei
    pg.evaluate("""async (b64) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const w = await (await window.KRED.getFileHandle('Scan 002.pdf', { create: true })).createWritable();
      await w.write(bytes); await w.close(); }""", base64.b64encode(STAPEL).decode())
    pg.click("#kred-jetzt"); pg.wait_for_timeout(300)
    pg.wait_for_selector("#kred-auftrag.si-auftrag--gut, #kred-auftrag.si-auftrag--fehler", timeout=60000)
    print("Ergebnis 2:", pg.inner_text("#kred-auftrag"))
    namen = pg.evaluate(BAUM)
    pruefe("Gelernt: Verein von selbst", "_Zuordnen/2026-10-26 0099.pdf" not in namen and "Kleiner Verein/2026-10-26 0099 (2).pdf" not in namen)
    pruefe("Gleiche Rechnung nicht doppelt", "Muster Werkzeug AG/2026-10-27 RE-4711 (2).pdf" not in namen and "schon abgelegt" in pg.inner_text("#kred-auftrag"))
    liste = pg.evaluate("async () => JSON.parse(await (await (await window.KRED.getFileHandle('_Lieferanten.json')).getFile()).text())")
    pruefe("UID gelernt", any(l["name"] == "Muster Werkzeug AG" and "111222333" in l["uid"] for l in liste))
    # Falsch zugeordnet: in „Zuletzt abgelegt“ korrigieren
    pruefe("Zuletzt abgelegt mit vermutet", pg.locator("#kred-zuletzt .kred-zeile:has-text('88-120') .kred-vermutet").count() == 1)
    for nr in ["88-120", "88-121"]:
        z = pg.locator("#kred-zuletzt .kred-zeile", has_text=nr).first
        z.locator(".kred-name").fill("Richtig AG"); z.locator(".kred-korr").click(); pg.wait_for_timeout(1000)
        namen = pg.evaluate(BAUM)
        if nr == "88-120":
            pruefe("Korrigiert verschoben", "Richtig AG/2026-10-24 88-120.pdf" in namen and "Praezi Werkzeuge GmbH/2026-10-24 88-120.pdf" not in namen)
    pruefe("Falscher Ordner weg", not any(n.startswith("Praezi") for n in namen) and "Richtig AG/2026-10-25 88-121.pdf" in namen)
    liste = pg.evaluate("async () => JSON.parse(await (await (await window.KRED.getFileHandle('_Lieferanten.json')).getFile()).text())")
    pruefe("Falscher Lieferant vergessen", not any(l["name"].startswith("Praezi") for l in liste) and any(l["name"] == "Richtig AG" for l in liste))
    z = pg.locator("#kred-zuletzt .kred-zeile", has_text="55001"); z.locator(".kred-stimmt").click(); pg.wait_for_timeout(800)
    pruefe("Stimmt nimmt aus der Liste", pg.locator("#kred-zuletzt .kred-zeile", has_text="55001").count() == 0)
    # Lieferant durchsehen: ältere Rechnung ohne Eintrag in der Liste korrigieren
    pg.evaluate("async () => { const h = await window.KRED.getFileHandle('.hofer-abgelegt.json'); const w = await h.createWritable(); await w.write('[]'); await w.close(); }")
    pg.click("#kred-durchsehen summary"); pg.fill("#kred-durch-name", "Muster Metall AG"); pg.click("#kred-durch-zeigen"); pg.wait_for_timeout(600)
    z = pg.locator("#kred-durchsehen .kred-zeile", has_text="3301")
    pruefe("Durchsehen zeigt Rechnung", z.count() == 1)
    z.locator(".kred-name").fill("Metall Neu AG"); z.locator(".kred-korr").click(); pg.wait_for_timeout(1500)
    namen = pg.evaluate(BAUM)
    pruefe("Durchsehen korrigiert", "Metall Neu AG/2026-10-20 3301.pdf" in namen and not any(n.startswith("Muster Metall") for n in namen))
    liste = pg.evaluate("async () => JSON.parse(await (await (await window.KRED.getFileHandle('_Lieferanten.json')).getFile()).text())")
    pruefe("IBAN aus PDF neu gelernt", any(l["name"] == "Metall Neu AG" and any("CH12" in i for i in l["iban"]) for l in liste))
    # Zweimal unbekannt in _Zuordnen, dann „Alle löschen“
    pg.evaluate("""async (b64) => { const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const w = await (await window.KRED.getFileHandle('Scan 003.pdf', { create: true })).createWritable();
      await w.write(bytes); await w.close(); }""", base64.b64encode(pdf([["Niemand Bekannt"] + HOFER + ["Rechnung 1234", "Datum 01.10.2026"]])).decode())
    pg.click("#kred-jetzt"); pg.wait_for_timeout(300)
    pg.wait_for_selector("#kred-zuordnen", timeout=60000)
    pg.click("#kred-alle-weg"); pg.wait_for_timeout(300)
    pg.locator(".dialog-huelle .knopf--gefahr, .dialog-huelle button:has-text('Löschen')").last.click(); pg.wait_for_timeout(800)
    namen = pg.evaluate(BAUM)
    pruefe("Alle zum Zuordnen gelöscht", not any(n.startswith("_Zuordnen/") and n.endswith(".pdf") for n in namen) and pg.locator("#kred-zuordnen").count() == 0)
    pruefe("Keine Fehler auf der Seite", not f)
    if f: print(f)
    br.close()
print("Fehler:", fehler or "keine")
