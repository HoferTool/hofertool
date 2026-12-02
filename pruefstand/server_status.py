# Server-Status in Einstellungen → Fehlerprotokoll (seit 1.1019.0):
# Ampel je Teil, Störung kommt einmal ins Protokoll, Erholung wird grün,
# kein seitliches Rollen am Handy
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
lage = {"ablage": 502}
def api(r):
    u = r.request.url
    if "/storage/v1/status" in u: r.fulfill(status=lage["ablage"], body="")
    elif "/auth/v1/health" in u: r.fulfill(status=200, content_type="application/json", body='{"name":"GoTrue"}')
    # Wie PostgREST: unbekannte Spalte oder Zusatz in der Adresse = 400
    elif "/rest/v1/" in u: r.fulfill(status=200 if ("select=schluessel" in u and "stand=" not in u) else 400, content_type="application/json", body="[]")
    else: r.abort()
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe in [(1440, 900), (390, 800)]:
        ctx = br.new_context(viewport={"width": breite, "height": hoehe})
        pg = ctx.new_page()
        f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.route("**://api.hofertool.ch/**", api)
        lage["ablage"] = 502
        pg.goto(f"http://127.0.0.1:{PORT}/index.html#dashboard", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("localStorage.removeItem('hofer.fehlerprotokoll')")
        pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
        pg.locator("[data-einst='fehler']").click(); pg.wait_for_timeout(1500)
        t = f"[{breite}] "
        pruefe(t + "Server-Status da", pg.locator("#server-status").count() == 1)
        stufe = lambda teil: pg.get_attribute(f".ss-zeile[data-teil='{teil}']", "data-stufe")
        pruefe(t + "Datenbank grün", stufe("Datenbank") == "gruen")
        pruefe(t + "Anmeldung grün", stufe("Anmeldung") == "gruen")
        pruefe(t + "App-Seite grün", stufe("App-Seite") == "gruen")
        pruefe(t + "Dateiablage rot (502)", stufe("Dateiablage") == "rot" and "502" in pg.inner_text(".ss-zeile[data-teil='Dateiablage']"))
        pruefe(t + "gesamt Störung", pg.get_attribute(".ss-gesamt", "data-stufe") == "rot")
        pg.locator("#ss-pruefen").click(); pg.wait_for_timeout(1200)
        # Protokoll neu zeichnen: Reiter wechseln und zurück
        pg.locator("[data-einst='allgemein']").click(); pg.wait_for_timeout(300)
        pg.locator("[data-einst='fehler']").click(); pg.wait_for_timeout(1200)
        n = pg.evaluate("JSON.parse(localStorage.getItem('hofer.fehlerprotokoll')||'[]').filter(e => e.art === 'Server' && e.text.includes('Dateiablage')).length")
        pruefe(t + f"Störung im Protokoll (einmal je Öffnen, {n})", 1 <= n <= 2)
        pruefe(t + "Marke Server in der Tabelle", pg.locator(".fp-tabelle .marke--server").count() >= 1)
        lage["ablage"] = 200
        pg.locator("#ss-pruefen").click(); pg.wait_for_timeout(1200)
        pruefe(t + "nach Erholung Dateiablage grün", stufe("Dateiablage") == "gruen")
        pruefe(t + "gesamt nicht mehr rot", pg.get_attribute(".ss-gesamt", "data-stufe") in ("gruen", "gelb"))
        breit = pg.evaluate("document.querySelector('.dialog--einstellungen').scrollWidth <= document.querySelector('.dialog--einstellungen').clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1")
        pruefe(t + "kein seitliches Rollen", breit)
        if os.environ.get("BILD"): pg.screenshot(path=f"/tmp/server-status-{breite}.png")
        pruefe(t + "keine Programmfehler", not f or print(f))
        ctx.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
