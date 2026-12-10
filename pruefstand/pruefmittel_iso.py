# Prüfmittel nach ISO 9001 7.1.5 (1.1178.0, Wunsch Patrick 10. Dezember 2026):
# Prüfung erfassen (i.O. / n.i.O., Messwerte, Prüfanweisung), n.i.O. sperrt und zeigt
# die betroffenen Aufträge mit Entscheid, Ausscheiden mit Grund und „ersetzt durch“,
# gesperrte (n.i.O.) lassen sich nicht an eine Maschine austragen.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
def pm(pg, i): return pg.evaluate("i => TEST.daten.pruefmittel.find(p => p.id === i)", i)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe, dunkel in ((1440, 900, False), (390, 844, True)):
        name = "pc" if breite > 1000 else "handy"
        ctx = br.new_context(viewport={"width": breite, "height": hoehe}, timezone_id="Europe/Zurich", color_scheme="dark" if dunkel else "light")
        pg = ctx.new_page(); pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        if dunkel: pg.evaluate("document.body.classList.add('dunkel')")
        pg.evaluate("""() => { const j = new Date().toISOString();
          TEST.daten.pruefmittel = [
            { id: 'pm-a', nr: '04.1000', bezeichnung: 'Grenzlehrdorn 4 H7', typ: 'Grenzlehrdorn', art: 'lehrdorn', status: 'aktiv', ort_art: 'schrank', intervall_monate: 12, letzte_pruefung: '2026-01-10', erstellt_am: j },
            { id: 'pm-b', nr: '04.1001', bezeichnung: 'Grenzlehrdorn 5 H7', typ: 'Grenzlehrdorn', status: 'aktiv', ort_art: 'schrank', erstellt_am: j }];
          TEST.daten.pruefmittel_pruefungen = [];
          TEST.daten.pruefmittel_nio_entscheide = [];
          TEST.daten.pruefmittel_anweisungen = [{ typ: 'Grenzlehrdorn', text: 'Mit Kontrollring messen, Gut- und Ausschussseite.' }];
          TEST.rpc.pruefmittel_betroffen = () => [
            { job_id: 'j1', job_number: '10007-0381', fa_nr: '2026008561', maschine: '121 Star', von: '2026-11-09T07:00:00Z', bis: null, direkt: true },
            { job_id: 'j2', job_number: '10841-0009', fa_nr: '2026008400', maschine: '121 Star', von: '2026-10-01T07:00:00Z', bis: '2026-10-20T07:00:00Z', direkt: false }]; }""")
        pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-tabelle"); pg.wait_for_timeout(600)
        # --- i.O. erfassen mit Messwerten
        pg.click('[data-pm="pm-a"]'); pg.wait_for_selector("#pm-fenster"); pg.wait_for_selector("#pm-prot-keine", timeout=5000)
        pruefe(True, name + ": Prüfprotokoll leer")
        pg.click("#pm-pruefung"); pg.wait_for_selector("#pm-pruef-fenster")
        pg.wait_for_selector("#pm-anweisung-anzeige", timeout=5000)
        pruefe("Kontrollring" in pg.inner_text("#pm-anweisung-anzeige"), name + ": Prüfanweisung des Typs angezeigt")
        pruefe(pg.input_value('[data-pmmw="0-merkmal"]') == "Gutseite" and pg.input_value('[data-pmmw="1-merkmal"]') == "Ausschussseite", name + ": Lehre mit Gut-/Ausschussseite")
        pg.fill('[data-pmmw="0-ist"]', "4.001"); pg.fill('[data-pmmw="1-ist"]', "4.013")
        pg.click("#pmp-speichern"); pg.wait_for_timeout(400)
        pruefe(pg.locator("#pm-pruef-fenster").count() == 1, name + ": ohne Ergebnis nicht gespeichert")
        pg.click("#pmp-io"); pg.click("#pmp-speichern"); pg.wait_for_timeout(900)
        pr = pg.evaluate("TEST.daten.pruefmittel_pruefungen")
        pruefe(len(pr) == 1 and pr[0]["ergebnis"] == "io" and len(pr[0]["messwerte"]) == 2 and pr[0]["messwerte"][0]["ist"] == "4.001", name + ": i.O. mit Messwerten gespeichert")
        heute = pg.evaluate("alt => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Zurich' })", None)
        pruefe(pm(pg, "pm-a")["letzte_pruefung"] == heute, name + ": Zuletzt geprüft = heute")
        # --- n.i.O.: sperrt und zeigt betroffene Aufträge
        pg.wait_for_timeout(400)
        pg.click('[data-pm="pm-a"]'); pg.wait_for_selector("#pm-prot li", timeout=5000)
        pruefe("i.O." in pg.inner_text("#pm-prot"), name + ": Protokoll zeigt i.O.")
        pg.click("#pm-pruefung"); pg.wait_for_selector("#pm-pruef-fenster")
        pg.click("#pmp-nio"); pruefe(pg.locator("#pmp-nio-hinweis").count() == 1, name + ": Hinweis Sperre")
        pg.click("#pmp-speichern"); pg.wait_for_selector("#pm-betroffen-liste", timeout=5000)
        a = pm(pg, "pm-a")
        pruefe(a["status"] == "gesperrt" and a.get("nio_seit") == heute, name + ": n.i.O. sperrt sofort %s %s" % (a["status"], a.get("nio_seit")))
        pruefe(pg.locator("[data-pmbetr]").count() == 2 and "10007-0381" in pg.inner_text("#pm-betroffen-liste"), name + ": betroffene Aufträge")
        pg.click('[data-pmbetr="j1"] [data-pmentscheid="nachpruefen"]')
        pg.click("#pm-betroffen-speichern"); pg.wait_for_timeout(400)
        pruefe(pg.locator("#pm-betroffen-fenster").count() == 1, name + ": ohne Begründung nicht gespeichert")
        pg.fill('[data-pmgrund="j1"]', "Bohrung am Grenzmass, Kunde informieren")
        pg.click('[data-pmbetr="j2"] [data-pmentscheid="unkritisch"]'); pg.fill('[data-pmgrund="j2"]', "Mass mit Messschieber auch geprüft")
        pruefe("2 von 2" in pg.inner_text("#pm-betroffen-zahl"), name + ": 2 von 2 entschieden")
        breit = pg.evaluate("() => { const f = document.querySelector('#pm-betroffen-fenster'); return f.scrollWidth <= f.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1; }")
        pruefe(breit, name + ": Auftragsliste ohne seitliches Rollen")
        pg.click("#pm-betroffen-speichern"); pg.wait_for_timeout(800)
        en = pg.evaluate("TEST.daten.pruefmittel_nio_entscheide")
        pruefe(len(en) == 2 and {e["entscheid"] for e in en} == {"unkritisch", "nachpruefen"}, name + ": Entscheide gespeichert")
        # --- gesperrt: nicht an Maschine austragen
        pg.wait_for_timeout(400)
        pg.click('[data-pm="pm-a"]'); pg.wait_for_selector("#pm-nio-banner", timeout=5000)
        pruefe(True, name + ": Fenster zeigt Sperre n.i.O.")
        pg.click("#pm-austragen"); pg.wait_for_selector("#pm-austragen-fenster")
        pg.click('[data-pmortwahl="person"]'); pg.fill("#pm-orttext", "Hans"); pg.click("#pm-austragen-ok"); pg.wait_for_timeout(500)
        pruefe(pm(pg, "pm-a")["ort_art"] == "schrank", name + ": gesperrt bleibt im Schrank")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        # --- ausscheiden mit Grund und ersetzt durch
        pg.click('[data-pm="pm-a"]'); pg.wait_for_selector("#pm-ausscheiden")
        pg.click("#pm-ausscheiden"); pg.wait_for_selector("#pm-ausscheiden-fenster")
        pg.click('[data-pmagrund="Verschlissen"]'); pg.fill("#pma-ersetzt", "04.1001"); pg.click("#pma-ok"); pg.wait_for_timeout(800)
        a = pm(pg, "pm-a")
        pruefe(a["status"] == "weg" and a["ausgeschieden_grund"] == "Verschlissen" and a["ersetzt_durch"] == "04.1001" and a["ausgeschieden_am"] == heute, name + ": ausgeschieden mit Grund")
        pruefe(pg.locator('[data-pm="pm-a"]').count() == 0, name + ": nicht mehr in der Liste")
        pg.select_option("#pm-f-status", "weg"); pg.wait_for_timeout(400)
        pruefe(pg.locator('[data-pm="pm-a"]').count() == 1, name + ": Filter Ausgeschieden zeigt es")
        pg.click('[data-pm="pm-a"]'); pg.wait_for_selector("#pm-weg-banner")
        pruefe("Verschlissen" in pg.inner_text("#pm-weg-banner"), name + ": Fenster zeigt Grund")
        pg.click("#pm-ersetzt-durch"); pg.wait_for_selector("#pm-ersetzt-banner", timeout=5000)
        pruefe("04.1000" in pg.inner_text("#pm-ersetzt-banner"), name + ": neues zeigt „ersetzt 04.1000“")
        breit = pg.evaluate("() => { const f = document.querySelector('#pm-fenster'); return f.scrollWidth <= f.clientWidth + 1; }")
        pruefe(breit, name + ": Fenster ohne seitliches Rollen")
        pruefe(not pf, name + ": keine Seitenfehler %s" % pf)
        ctx.close()
    br.close()
print("Fehler: " + ("keine" if not fehler else "; ".join(fehler)))
