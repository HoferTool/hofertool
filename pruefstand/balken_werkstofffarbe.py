# Balkenfarbe = Werkstofffarbe, auch wenn noch die alte Farbe gespeichert ist
# (1.978.1, Patrick 30. November 2026): Messing ist seit 1.885.0 braun, ältere
# Messing-Aufträge hatten noch „orange“ gespeichert und zeigten auf der
# Planwand Orange, das Auftragsfenster aber Braun.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1500, "height": 950}, timezone_id="Europe/Zurich")
    pg = ctx.new_page()
    pg.clock.set_fixed_time("2026-10-13T14:00:00+02:00")
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**",
              "**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    pg.evaluate("""() => TEST.daten.jobs.forEach(j => {
      j.material_bez = 'CuZn39Pb3 rd 016 mm h9'; j.color = 'orange'; })""")
    pg.evaluate("location.hash='#/planwand'")
    pg.wait_for_selector(".pw-balken:not(.pw-balken--fertig)"); pg.wait_for_timeout(800)
    rgb = pg.evaluate("""() => { const e = [...document.querySelectorAll('.pw-balken')]
      .filter(e => !/fertig/.test(e.className))[0]; return getComputedStyle(e).backgroundColor }""")
    print("Balken:", rgb)
    r, g, b = [int(x) for x in rgb[rgb.index("(")+1:rgb.index(")")].split(",")[:3]]
    # Orange leuchtend ist hell (r über 200), Braun leuchtend dunkel
    if r > 180: fehler.append(f"Balken noch orange: {rgb}")
    br.close()

print("Fehler:", "keine" if not fehler else "\n" + "\n".join(fehler))
