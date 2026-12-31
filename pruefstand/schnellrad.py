# Planwand: Langes Drücken auf einen Auftrag öffnet das Schnellrad
# (Zeichnung, Einrichtblatt, WBG, Problem). Hinfahren und loslassen
# öffnet direkt, ohne Auftragsfenster; der Auftrag bleibt, wo er war,
# auch nach langem Warten. Maus am PC, Finger am Tablet (seit 1.1325.0).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    for breite, hoehe, tablet in ((1600, 950, False), (1180, 820, True)):
        ctx = br.new_context(viewport={"width": breite, "height": hoehe}, has_touch=tablet)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
        pg.on("console", lambda m: fehler.append(m.text[:160])
              if m.type == "error" and "Failed to load resource" not in m.text else None)
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**","**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
        pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
        cdp = ctx.new_cdp_session(pg) if tablet else None

        jid = pg.evaluate("() => { const ids = new Set(TEST.daten.planwand.filter(j => !!j.drawing_url && j.job_number).map(j => j.id));"
              " const b = [...document.querySelectorAll('.pw-balken[data-auftrag]')].find(b => ids.has(b.dataset.auftrag)"
              " && b.getBoundingClientRect().width > 60); return b && b.dataset.auftrag; }")
        if not jid: fehler.append(f"{breite}: kein Balken mit Zeichnung"); ctx.close(); continue
        sel = f".pw-balken[data-auftrag='{jid}']"
        lage = lambda: pg.evaluate("(id) => { const j = TEST.daten.planwand.find(x => x.id === id); return j.machine_id + '|' + j.planned_from; }", jid)
        vorher = lage()

        def zu():
            for _ in range(4):
                if not pg.locator(".dialog-huelle, .betrachter, .schnellrad").count(): break
                k = pg.locator(".betrachter [data-zu]")
                if k.count(): k.last.click()
                else: pg.keyboard.press("Escape")
                pg.wait_for_timeout(300)
            pg.wait_for_timeout(900)

        def geste(dx, dy, warte=700):
            el = pg.locator(sel).first
            el.scroll_into_view_if_needed()
            bb = el.bounding_box()
            x, y = bb["x"] + bb["width"] - 14, bb["y"] + bb["height"] / 2
            if tablet:
                t = lambda art, px, py: cdp.send("Input.dispatchTouchEvent", {"type": art,
                    "touchPoints": [] if art == "touchEnd" else [{"x": px, "y": py}]})
                t("touchStart", x, y); pg.wait_for_timeout(warte)
                offen = pg.locator(".schnellrad").count()
                for i in range(1, 9): t("touchMove", x + dx * i / 8, y + dy * i / 8); pg.wait_for_timeout(20)
                t("touchEnd", 0, 0)
            else:
                pg.mouse.move(x, y); pg.mouse.down(); pg.wait_for_timeout(warte)
                offen = pg.locator(".schnellrad").count()
                pg.mouse.move(x + dx, y + dy, steps=8); pg.mouse.up()
            pg.wait_for_timeout(900)
            return offen

        # Hoch = Zeichnung
        if not geste(0, -92): fehler.append(f"{breite}: Langdruck zeigt kein Rad")
        z = (pg.locator(".betrachter").count(), pg.locator(".dialog--auftrag").count())
        print(breite, "Zeichnung:", z)
        if not z[0]: fehler.append(f"{breite}: Zeichnung geht nicht auf")
        if z[1]: fehler.append(f"{breite}: Auftragsfenster geht mit auf")
        if lage() != vorher: fehler.append(f"{breite}: Auftrag wurde verschoben")
        zu()
        # Unten = WBG
        geste(0, 92)
        t = pg.evaluate("document.querySelector('.betrachter') ? document.querySelector('.betrachter').innerText.slice(0,80) : ''")
        print(breite, "WBG:", repr(t))
        if "WBG" not in t: fehler.append(f"{breite}: WBG geht nicht auf")
        zu()
        # Links = Problem
        geste(-92, 0)
        d = pg.evaluate("[...document.querySelectorAll('.dialog-huelle')].map(x => x.innerText.slice(0,60)).join('|')")
        print(breite, "Problem:", repr(d))
        if "fehlt" not in d: fehler.append(f"{breite}: Problem-Fenster geht nicht auf")
        if pg.locator(".dialog--auftrag").count(): fehler.append(f"{breite}: Auftragsfenster geht bei Problem auf")
        zu()
        # Rechts = Einrichtblatt (im Prüfstand meist „kein Einrichtblatt“): kein Auftragsfenster
        geste(92, 0)
        if pg.locator(".dialog--auftrag").count(): fehler.append(f"{breite}: Auftragsfenster geht bei EB auf")
        zu()
        # Lange halten und weit weg ziehen: nichts verschoben, nichts offen
        geste(300, 60, 1500)
        if lage() != vorher: fehler.append(f"{breite}: langes Halten verschiebt den Auftrag")
        if pg.locator(".schnellrad, .dialog--auftrag, .betrachter").count(): fehler.append(f"{breite}: nach Loslassen daneben bleibt etwas offen: " + pg.evaluate("[...document.querySelectorAll('.schnellrad, .dialog--auftrag, .betrachter')].map(x => x.className + ':' + x.innerText.slice(0,40)).join('|')"))
        zu()
        # In der Mitte loslassen: Rad bleibt, Feld antippen öffnet
        geste(0, 0)
        if not pg.locator(".schnellrad").count(): fehler.append(f"{breite}: Rad bleibt nach Loslassen in der Mitte nicht offen")
        else:
            pg.locator("[data-radfeld='zeichnung']").click() if not tablet else pg.locator("[data-radfeld='zeichnung']").tap()
            pg.wait_for_timeout(900)
            if not pg.locator(".betrachter").count(): fehler.append(f"{breite}: Antippen im offenen Rad öffnet nichts")
        zu()
        if not tablet:
            # Gleich losfahren verschiebt weiter wie bisher (nur der Zug, kein Rad)
            el = pg.locator(sel).first; bb = el.bounding_box()
            x, y = bb["x"] + bb["width"] - 14, bb["y"] + bb["height"] / 2
            pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 40, y, steps=4); pg.wait_for_timeout(700)
            if pg.locator(".schnellrad").count(): fehler.append(f"{breite}: Rad erscheint mitten im Verschieben")
            if not pg.locator(".pw-balken--zieht").count(): fehler.append(f"{breite}: Verschieben mit der Maus geht nicht mehr")
            pg.keyboard.press("Escape"); pg.mouse.move(x, y, steps=4); pg.mouse.up(); pg.wait_for_timeout(600)
        ctx.close()
    br.close()
print("Fehler:", "keine" if not fehler else fehler[:10])
