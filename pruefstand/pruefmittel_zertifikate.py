# Zertifikate der Prüfmittel aus dem Gewatec (1.1176.0, Wunsch Patrick 10. Dezember 2026):
# im Fenster eines Prüfmittels stehen seine Zertifikate (über die Nr.), Tipp öffnet sie.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for dunkel in (False, True):
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich", color_scheme="dark" if dunkel else "light")
        pg = ctx.new_page(); pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        if dunkel: pg.evaluate("document.body.classList.add('dunkel')")
        pg.evaluate("""() => { const j = new Date().toISOString();
          TEST.daten.pruefmittel = [
            { id: 'pm-a', nr: '05.8609', bezeichnung: 'Gewinde-Grenzdorn', status: 'aktiv', ort_art: 'schrank', erstellt_am: j },
            { id: 'pm-b', nr: '04.8941', bezeichnung: 'Grenzlehrdorn', status: 'aktiv', ort_art: 'schrank', erstellt_am: j }];
          TEST.daten.pruefmittel_zertifikate = [
            { id: 'z1', pm_nr: '05.8609', name: 'Prüfdokumente.pdf', url: '/a.pdf', art: 'Prüfdokumente', datum: '2026-11-20T12:55:24' },
            { id: 'z2', pm_nr: '05.8609', name: 'Rapport 15.11.2023.pdf', url: '/b.pdf', art: 'Besuchsberichte', datum: '2023-11-15T13:30:57', gueltig_bis: '2024-11-15' },
            { id: 'z3', pm_nr: '99.0001', name: 'Fremd.pdf', url: '/c.pdf', datum: '2025-01-01T00:00:00' }]; }""")
        pg.evaluate("location.hash='#/pruefmittel'"); pg.wait_for_selector("#pm-tabelle"); pg.wait_for_timeout(600)
        pg.click('[data-pm="pm-a"]'); pg.wait_for_selector("#pm-fenster"); pg.wait_for_selector("#pm-zert li", timeout=5000)
        txt = pg.inner_text("#pm-zert")
        pruefe(pg.locator("#pm-zert li").count() == 2 and "Fremd" not in txt, "nur die zwei Zertifikate von 05.8609: %r" % txt)
        pruefe(txt.index("Prüfdokumente") < txt.index("Rapport") and "20.11.2026" in txt and "gültig bis 15.11.2024" in txt, "neuste zuoberst, Datum mit Jahr")
        pruefe("Zertifikate (2)" in pg.inner_text("#pm-fenster"), "Titel mit Anzahl")
        if dunkel:
            farbe = pg.eval_on_selector(".pm-zert__knopf", "e => getComputedStyle(e).color")
            pruefe(farbe != "rgb(26, 79, 156)", "dunkel: helle Schrift " + farbe)
        pg.click('[data-pmzert="z1"]'); pg.wait_for_timeout(800)
        pruefe(pg.locator(".betrachter, #betrachter, .bt-fenster, iframe, .pdf-ansicht").count() > 0, "Tipp öffnet den Betrachter")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        pg.click('[data-pm="pm-b"]'); pg.wait_for_selector("#pm-zert-keine", timeout=5000)
        pruefe(True, "ohne Zertifikate: Hinweis")
        breit = pg.evaluate("() => document.querySelector('#pm-fenster').scrollWidth <= document.querySelector('#pm-fenster').clientWidth + 1")
        pruefe(breit, "Fenster ohne seitliches Rollen")
        pruefe(not pf, "keine Seitenfehler: %s" % pf)
        ctx.close()
    br.close()
print("Fehler: " + ("keine" if not fehler else "; ".join(fehler)))
