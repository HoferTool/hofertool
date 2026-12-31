# Schnellrad auf der Planwand auch für Externe (seit 1.1326.1, Patrick „Ja, alles“):
# Langdruck auf den eigenen Auftrag zeigt das Rad, hoch = Zeichnung, nichts verschoben.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
zusatz = """
(() => {
  daten.profiles[0].role = 'extern';
  daten.machine_parks.push({ id: 'pe', name: 'Extern', is_active: true });
  daten.machines.push({ id: 'm-ex', park_id: 'pe', name: 'BNJ-42SY Zurbrügg', machine_number: '303', is_active: true, sort_order: 1 });
  daten.jobs.push({ id: 'jx1', job_number: '10841-0013', machine_id: 'm-ex', planned_from: arbeitstagPlus(montag, 0),
    planned_days: 8, plan_status: 'laeuft', started_at: new Date().toISOString(), target_quantity: 2000, color: '#0000ff' });
})();
"""
f = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width":1500,"height":950}).new_page()
    pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
            zusatz + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html"); pg.wait_for_selector("#inhalt")
    pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken[data-auftrag='jx1']"); pg.wait_for_timeout(800)
    bb = pg.locator(".pw-balken[data-auftrag='jx1']").first.bounding_box()
    x, y = bb["x"] + 40, bb["y"] + bb["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); pg.wait_for_timeout(700)
    if not pg.locator(".schnellrad").count(): f.append("kein Rad für Externe")
    pg.mouse.move(x, y - 92, steps=8); pg.mouse.up(); pg.wait_for_timeout(900)
    if not pg.locator(".betrachter").count(): f.append("Zeichnung geht nicht auf")
    if pg.locator(".dialog--auftrag").count(): f.append("Auftragsfenster geht auf")
    br.close()
print("Fehler:", "keine" if not f else f)
