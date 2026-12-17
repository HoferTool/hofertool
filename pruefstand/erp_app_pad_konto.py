# Konto Pad Mode in der ERP-App: kein Pad, sondern der Hinweis mit Knopf
# „Abmelden“ (1.1297.1, Patrick 17. Dezember 2026: ERP-App startete im Pad
# Mode und man konnte sich nicht mehr abmelden)
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
zusatz = """
(() => {
  daten.profiles[0].email = 'pad.mode@hoferco.ch';
  daten.profiles[0].role = 'planwand';
  daten.profiles[0].andere_nutzer = true;
})();
"""
KOERPER = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
    zusatz + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width":1280,"height":820})
    pg = ctx.new_page()
    f=[]; pg.on("pageerror", lambda e: f.append(str(e)[:220]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=KOERPER))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**","**://esm.sh/**",
              "**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    # Zuerst im HoferTool: das Pad geht auf (Gerät gemerkt)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#pad [data-geraetwahl]", timeout=15000)
    pg.locator("#pad [data-geraetwahl]").nth(1).click()
    pg.wait_for_selector("#pad .pad__kopf--dash", timeout=15000); pg.wait_for_timeout(800)
    # Dann die ERP-App auf demselben Gerät
    pg.goto(f"http://127.0.0.1:{PORT}/erp/", wait_until="domcontentloaded")
    pg.wait_for_timeout(5000)
    pad = pg.locator("#pad").count()
    print("Pad in der ERP-App:", pad, "| Pad-Knopf:", pg.locator("#pad-knopf").count())
    if pad: f.append("Pad geht in der ERP-App auf")
    if pg.locator("#pad-knopf").count(): f.append("Knopf Pad Mode in der ERP-App")
    ab = pg.locator("[data-erp-abmelden]")
    print("Knopf Abmelden:", ab.count())
    if not ab.count(): f.append("Abmelden fehlt")
    else:
        ab.click(); pg.wait_for_timeout(600)
        pg.locator(".dialog button", has_text="Abmelden").last.click()
        pg.wait_for_timeout(2000)
        angemeldet = pg.evaluate("!!document.getElementById('inhalt')")
        print("Nach Abmelden noch Inhalt:", angemeldet)
        if angemeldet: f.append("Abmelden ging nicht")
    pg.screenshot(path="erp_app_pad_konto.png")
    br.close()
print("Fehler:", f if f else "keine")
