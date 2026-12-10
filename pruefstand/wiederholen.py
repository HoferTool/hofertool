# Rückgängig ↶ und Wiederholen ↷ oben in der Leiste (seit 1.1173.0):
# Löschen, Zurücknehmen, Wiederholen, per Knopf und mit Strg + Y /
# Strg + Umschalt + Z; eine neue Änderung leert Wiederholen.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width":1400,"height":900}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**",
              "**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#bestellungen'")
    pg.wait_for_selector("#best-inhalt .bs-pos"); pg.wait_for_timeout(300)

    da = lambda: pg.locator("[data-bweg='o1']").count() > 0
    zu = lambda sel: pg.eval_on_selector(sel, "k => k.disabled")
    if not pg.locator("#vor-knopf").count(): fehler.append("Knopf Wiederholen fehlt")
    if not zu("#vor-knopf"): fehler.append("Wiederholen am Anfang nicht gesperrt")
    if pg.inner_text("#rueck-knopf").strip(): fehler.append("Rückgängig zeigt noch Text")

    def loeschen():
        pg.click("[data-bweg='o1']")
        pg.wait_for_selector(".dialog-huelle [data-ja]"); pg.locator(".dialog-huelle [data-ja]").last.click()
        pg.wait_for_timeout(900)
    loeschen()
    if da(): fehler.append("Löschen wirkt nicht")
    pg.click("#rueck-knopf"); pg.wait_for_timeout(900)
    if not da(): fehler.append("Knopf Rückgängig wirkt nicht")
    if zu("#vor-knopf"): fehler.append("Wiederholen nach Rückgängig gesperrt")
    pg.click("#vor-knopf"); pg.wait_for_timeout(900)
    if da(): fehler.append("Knopf Wiederholen wirkt nicht")
    if not zu("#vor-knopf"): fehler.append("Wiederholen danach nicht gesperrt")

    pg.locator("h1").first.click()
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(900)
    if not da(): fehler.append("Strg + Z wirkt nicht")
    pg.keyboard.press("Control+y"); pg.wait_for_timeout(900)
    if da(): fehler.append("Strg + Y wirkt nicht")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(900)
    pg.keyboard.press("Control+Shift+z"); pg.wait_for_timeout(900)
    if da(): fehler.append("Strg + Umschalt + Z wirkt nicht")
    pg.keyboard.press("Control+z"); pg.wait_for_timeout(900)
    if not da(): fehler.append("zweites Zurück wirkt nicht")

    # Neue Änderung leert Wiederholen
    if zu("#vor-knopf"): fehler.append("Wiederholen vor neuer Änderung gesperrt")
    loeschen()
    if not zu("#vor-knopf"): fehler.append("Neue Änderung leert Wiederholen nicht")
    pg.screenshot(path="wiederholen.png", clip={"x":0,"y":0,"width":1400,"height":120})
    br.close()
print("Wiederholen | Fehler: " + ("keine" if not fehler else " | ".join(fehler)))
