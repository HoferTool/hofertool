# QMS auch im HOFER-ERP (1.1049.0, Wunsch Patrick 3. Dezember 2026: „nimm qms
# auch ins erp“): Reiter „QMS“ zeigt dieselbe Seite wie der Menüpunkt, ohne
# zweiten Seitentitel; Reiter des QMS wechseln dort auch.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
BILDER = os.environ.get("QMS_BILDER", "")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-reiter='kalk']", timeout=20000); pg.wait_for_timeout(500)
    reiter = pg.eval_on_selector_all("[data-erp-reiter]", "l => l.map(b => b.dataset.erpReiter)")
    if "qms" not in reiter: fehler.append("ERP: Reiter QMS fehlt: " + ",".join(reiter))
    elif reiter.index("qms") != reiter.index("reklamation") + 1: fehler.append("ERP: QMS nicht nach Reklamationen")
    pg.click("[data-erp-reiter='qms']"); pg.wait_for_selector("#qma-inhalt", timeout=15000); pg.wait_for_timeout(500)
    if pg.locator("h1.seitentitel:has-text('QMS')").count(): fehler.append("Zweiter Titel QMS im ERP")
    if pg.locator(".erp-nurlesen").count(): fehler.append("Hinweis Nur lesen beim QMS")
    pg.click("[data-qmareiter='kvp']"); pg.wait_for_timeout(600)
    if pg.get_attribute("#qma-inhalt", "data-qma") != "kvp": fehler.append("QMS-Reiter KVP im ERP geht nicht")
    if BILDER: pg.screenshot(path=BILDER + "/erp-qms.png")
    # Neuladen: wieder im Reiter QMS
    pg.reload(wait_until="domcontentloaded"); pg.wait_for_timeout(2500)
    if not pg.locator("[data-erp-reiter='qms'].aktiv").count(): fehler.append("Nach Neuladen nicht mehr im Reiter QMS")
    # Direkt über die Adresse
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp/qms", wait_until="domcontentloaded")
    pg.wait_for_selector("#qma-inhalt", timeout=20000)
    # Im Menüpunkt QMS bleibt der Titel
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/qmalt", wait_until="domcontentloaded")
    pg.wait_for_selector("#qma-inhalt", timeout=20000)
    if not pg.locator("h1.seitentitel:has-text('QMS')").count(): fehler.append("Menüpunkt QMS ohne Titel")
    br.close()

print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
