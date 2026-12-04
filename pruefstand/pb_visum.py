# Prüfmasse-Vorlagen mit Visum bestätigen (seit 1.1026.0, wie „EB OK“; Wunsch
# Patrick 2. Dezember 2026): HOCO Nr. rot = noch nicht geprüft, schwarz mit
# Visum (Initialen) = bestätigt; ändert danach jemand die Masse, braucht es
# ein neues Visum. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = {"hoco_nr": "88888-0001", "arten": ["erstteil", "endkontrolle"], "aql": None, "niveau": None,
         "kopf": {"bezeichnung": "Testbolzen", "index": "A"},
         "zeilen": [{"id": "n1", "nr": "1", "soll": "5.5 ±0.05", "pm": "Messschieber"},
                    {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"}]}

def bestaetigt(pg):
    return pg.evaluate("() => { const s = (TEST.daten.pruef_stamm || []).find(x => x.hoco_nr === '88888-0001'); return s && s.kopf && s.kopf.bestaetigt; }")

def liste_oeffnen(pg):
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-letzte-liste"); pg.wait_for_timeout(600)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich")
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "**/x.xlsx"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("""s => { TEST.daten.pruef_stamm = [s]; TEST.daten.pruefprotokolle = [];
      TEST.daten.pruefbericht_dateien = [{id:'d1',hoco_nr:'88888-0001',index_nr:'A',name:'88888-0001 Pruefbericht.xlsx',url:'http://127.0.0.1/x.xlsx',quelle:'ordner',geaendert:'2026-10-01T08:00:00Z'}]; }""", STAMM)
    liste_oeffnen(pg)
    h = pg.locator("[data-pbletzte='88888-0001'] [data-pbok]")
    pruefe(h.get_attribute("data-pbok") == "0", "noch nicht geprüft: HOCO Nr. offen")
    farbe = h.evaluate("e => getComputedStyle(e).color")
    pruefe(farbe == "rgb(198, 40, 40)", "rot, aber lesbar (%s)" % farbe)
    pruefe(pg.inner_text("[data-pbletzte='88888-0001'] [data-pbletztevisum]").strip() == "", "noch kein Visum")

    # Vorlage öffnen: gespeicherte Masse auch ohne lesbares Excel, Knopf Prüfmasse OK
    pg.click("[data-pbletzteansehen]"); pg.wait_for_timeout(1200)
    pruefe(pg.locator("#pb-vorlage-fehler").count() == 0, "Masse aus den Stammdaten, ohne Excel-Fehler")
    pruefe(pg.locator("#pb-vorlage-ok").count() == 1, "Knopf Prüfmasse OK da")
    pruefe("noch nicht bestätigt" in pg.inner_text("#pb-vorlage-visum"), "Blatt zeigt: noch nicht bestätigt")
    pg.click("#pb-vorlage-ok"); pg.wait_for_selector(".dialog-huelle select"); pg.wait_for_timeout(200)
    pruefe("Prüfmasse OK" in pg.inner_text(".dialog-huelle"), "Rückfrage mit Visum")
    pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(1200)
    b = bestaetigt(pg) or {}
    pruefe(b.get("visum") == "SH", "Visum der angemeldeten Person ohne Punkt gespeichert (%s)" % b.get("visum"))
    pruefe(b.get("index") == "A" and b.get("am"), "mit Index und Zeit")
    pruefe(pg.locator("#pb-vorlage-ok").count() == 0, "Knopf weg nach OK")
    pruefe("SH" in pg.inner_text("#pb-vorlage-visum"), "Blatt zeigt Visum SH")

    # Neu geladen: Liste zeigt schwarze Nummer mit Visum
    pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(400)
    pg.evaluate("location.hash='#/'"); pg.wait_for_timeout(500)
    liste_oeffnen(pg)
    h = pg.locator("[data-pbletzte='88888-0001'] [data-pbok]")
    pruefe(h.get_attribute("data-pbok") == "1", "bestätigt: HOCO Nr. ok")
    pruefe(h.evaluate("e => getComputedStyle(e).color") == "rgb(17, 17, 17)", "schwarz")
    pruefe(pg.inner_text("[data-pbletzte='88888-0001'] [data-pbletztevisum]").strip() == "SH", "Visum SH in der Liste")
    pg.fill("#pb-letzte-suche", "SH"); pg.wait_for_timeout(200)
    pruefe(pg.locator("[data-pbletzte='88888-0001']").count() == 1, "Suche findet Visum")
    pg.fill("#pb-letzte-suche", "")

    # Gleich speichern ohne Änderung behält, Änderung an den Massen nimmt das Visum weg
    pg.click("[data-pbletzteansehen]"); pg.wait_for_timeout(1200)
    # Seit 1.1079.0 gesperrt: erst „Bearbeiten“ → „Trotzdem anpassen“
    if pg.locator("#pb-vorlage-bearbeiten").count():
        pg.click("#pb-vorlage-bearbeiten"); pg.wait_for_timeout(400); pg.click(".dialog [data-ja]"); pg.wait_for_timeout(400)
    feld = pg.locator(".pb-blatt input[value='5.5 ±0.05'], .pst-blatt input[value='5.5 ±0.05'], input[value='5.5 ±0.05']").first
    if feld.count():
        feld.fill("5.6 ±0.05"); pg.wait_for_timeout(200)
        pg.click("#pst-blatt-zu"); pg.wait_for_timeout(1200)  # Schliessen speichert (seit 1.1029.0)
        if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(1000)
        pruefe(not bestaetigt(pg), "nach Ändern kein Visum mehr")
        pruefe(pg.locator("[data-pstblatt]").count() == 0, "Blatt nach Speichern zu")
        pg.click("[data-pbletzteansehen]"); pg.wait_for_timeout(1200)
        pruefe(pg.locator("#pb-vorlage-ok").count() == 1, "Knopf Prüfmasse OK wieder da")
    else:
        pruefe(False, "Mass-Feld im Blatt gefunden")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
