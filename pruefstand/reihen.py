# 1×1 Rider (1.546.0, Wunsch Patrick 14. November 2026): Reihen lernen auf
# Tempo, nur mit dem Vermerk reihenSehen. Prüft Menü, Runde mit richtig,
# falsch und Zeit um, Ende mit Punkten und Level, Stand am Konto.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
BILD = os.environ.get("RR_BILDER", "/tmp")
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

def oeffnen(br, vp, mit=True, hash="", js="", **kw):
    ctx = br.new_context(viewport=vp, **kw)
    pg = ctx.new_page(); pf = []
    pg.on("pageerror", lambda e: pf.append(str(e)[:300]))
    body = FAKE + (";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { reihenSehen: true };\n" if mit else "") + js
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html{hash}", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    return ctx, pg, pf

def klick(pg, sel):
    # Auf GitHub (WebGL über swiftshader, viele Tests gleichzeitig) wartete
    # pg.click ab 9. Dezember 2026 jede Nacht 60 s vergeblich darauf, dass ein
    # Knopf "ruhig" steht (Puls-Animationen, 3D im Hintergrund). Erst normal
    # klicken, sonst den Klick direkt auslösen und sagen, welcher Knopf es war.
    try: pg.click(sel, timeout=15000); return
    except Exception as e: print("Hinweis: Klick auf %s erzwungen (%s)" % (sel, str(e).splitlines()[0][:80]))
    pg.wait_for_selector(sel, state="attached", timeout=20000)
    pg.locator(sel).first.dispatch_event("click")

def frisch(pg, ms=8000):
    # Wartet, bis eine neue Aufgabe ohne Rückmeldung dasteht. Auf langsamen
    # Rechnern kommt die nächste Aufgabe später als die festen Pausen, sonst
    # wurde die alte Aufgabe nochmals beantwortet (6/10 statt 8/10).
    pg.wait_for_function("() => document.querySelector('[data-rr-ende]') || (document.querySelector('[data-rr-frage]') && !document.querySelector('.rr-frage--gut, .rr-frage--schlecht'))", timeout=ms)

def frage(pg):
    t = pg.locator("[data-rr-frage]").inner_text().replace("×", "x")
    a, b = [int(x) for x in t.split("x")]
    return a * b

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"])
    ctx, pg, pf = oeffnen(br, {"width": 1400, "height": 900}, mit=False)
    pruefe(pg.locator("[data-nav='reihen']").count() == 0, "ohne Vermerk kein Reihen-Spiel, auch für Admins")
    ctx.close()

    # Zeitlupe nur für diese Runde: Auf GitHub (WebGL über swiftshader, viele
    # Tests gleichzeitig) waren die 3 Sekunden je Aufgabe oft schon um, bevor
    # Playwright tippen konnte (ab 10. Dezember 2026 fast jeder Lauf rot).
    # Die Spieluhr läuft über performance.now(); viermal langsamer heisst
    # 3 Spiel-Sekunden = 12 echte. Die App selbst bleibt unverändert.
    ctx, pg, pf = oeffnen(br, {"width": 1400, "height": 900}, js="\n;{ const pn = performance.now.bind(performance); performance.now = () => pn() / 4; }\n")
    pruefe(pg.locator("[data-nav='reihen']").count() > 0, "Zahlensprint im Menü mit Vermerk")
    pg.evaluate("location.hash='#/reihen'"); pg.wait_for_selector("[data-rr-los]", timeout=15000); pg.wait_for_timeout(1500)
    pg.screenshot(path=BILD + "/rr-menue-pc.png")
    # Nur die 7er, 10 Aufgaben, 3 Sekunden
    for n in range(1, 10):
        if pg.locator(f"[data-rr-reihe='{n}']").get_attribute("class").find(" an") >= 0: pg.click(f"[data-rr-reihe='{n}']")
    pg.click("[data-rr-reihe='7']"); pg.click("[data-rr-zeit='3']"); pg.click("[data-rr-anzahl='10']")
    pg.click("[data-rr-los]", force=True)
    pg.wait_for_selector("[data-rr-frage]", timeout=20000)
    # Keine Bildschirmfotos während die Zeit läuft: mit WebGL im Prüfstand
    # dauert eines oft mehrere Sekunden, dann war die Zeit schon um.
    frisch(pg)
    # 1: richtig mit dem Zifferblock
    l = frage(pg)
    pruefe(l % 7 == 0, "nur 7er Reihe: %s" % l)
    # Ob es grün wurde, merkt ein Beobachter im Browser: auf langsamen
    # Rechnern ist die grüne Rückmeldung (700 ms) schon weg, bis Playwright nachsieht.
    pg.evaluate("""() => { window.__rrGut = false; const o = new MutationObserver(() => { if (document.querySelector('.rr-frage--gut')) { window.__rrGut = true; o.disconnect(); } }); o.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); }""")
    for d in str(l): pg.locator(f"[data-rr-ziffer='{d}']").dispatch_event("pointerdown")
    try: pg.wait_for_function("() => window.__rrGut", timeout=3000)
    except Exception: pass
    pruefe(pg.evaluate("window.__rrGut"), "richtige Antwort grün")
    frisch(pg)
    # 2: falsch mit der Tastatur
    l = frage(pg)
    falsch = "1" if l > 9 else str((l + 1) % 10)
    falsch = (falsch + "1") if l > 9 else falsch
    # Rot und Lösung merkt ein Beobachter im Browser: auf GitHub war die rote
    # Rückmeldung (1.9 s) manchmal schon weg, bis Playwright nachsah (Dezember 2026).
    pg.evaluate("""() => { window.__rrRot = false; window.__rrLoesung = ''; const o = new MutationObserver(() => { if (document.querySelector('.rr-frage--schlecht')) { window.__rrRot = true; const a = document.querySelector('[data-rr-antwort]'); if (a && a.innerText.length > window.__rrLoesung.length) window.__rrLoesung = a.innerText; } }); o.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true }); window.__rrRotBeob = o; }""")
    for d in falsch: pg.keyboard.press(d)
    try: pg.wait_for_function("() => window.__rrRot && window.__rrLoesung", timeout=4000)
    except Exception: pass
    pg.evaluate("window.__rrRotBeob && window.__rrRotBeob.disconnect()")
    pruefe(pg.evaluate("window.__rrRot"), "falsche Antwort rot")
    pruefe(str(l) in pg.evaluate("window.__rrLoesung"), "Lösung steht da")
    # 3: Zeit um (nichts tippen)
    frisch(pg)
    try: pg.wait_for_function("() => (document.querySelector('.rr') || {}).innerText.includes('ZEIT UM')", timeout=25000)
    except Exception: pass
    pruefe("ZEIT UM" in pg.inner_text(".rr"), "nach 3 s Zeit um")
    frisch(pg)
    # Pause mit Escape
    pg.keyboard.press("Escape")
    try: pg.wait_for_selector(".rr-pause", timeout=3000)
    except Exception: pass
    pruefe(pg.locator(".rr-pause").count() == 1, "Escape pausiert")
    pg.screenshot(path=BILD + "/rr-fahrt-pc.png")
    klick(pg, "text=▶ Weiter")
    # Rest richtig. Auf sehr langsamen Prüfrechnern (nächtlicher Lauf mit
    # vielen Tests gleichzeitig) läuft ab und zu eine der 3-Sekunden-Aufgaben
    # ab, bevor Playwright tippen kann (dann 7/10 statt 8/10). Darum zählt ein
    # Beobachter im Browser, wie viele Antworten wirklich grün wurden, und die
    # Endkarte muss genau diese Zahl zeigen; höchstens eine darf so verloren gehen.
    pg.evaluate("""() => { window.__rrGutZahl = 0; let war = false; const o = new MutationObserver(() => { const ist = !!document.querySelector('.rr-frage--gut'); if (ist && !war) window.__rrGutZahl++; war = ist; }); o.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] }); }""")
    for i in range(10):
        if pg.locator("[data-rr-ende]").count(): break
        frisch(pg)
        if pg.locator("[data-rr-ende]").count(): break
        l = frage(pg)
        for d in str(l): pg.keyboard.press(d)
        try: pg.wait_for_selector(".rr-frage--gut, .rr-frage--schlecht, [data-rr-ende]", timeout=2000)
        except Exception: pass
    pg.wait_for_selector("[data-rr-ende]", timeout=20000); pg.wait_for_timeout(1500)
    pg.screenshot(path=BILD + "/rr-ende-pc.png")
    t = pg.inner_text(".rr-karte--ende")
    gut_rest = pg.evaluate("window.__rrGutZahl")
    pruefe(gut_rest >= 6, "Rest fast alles richtig: %s von 7" % gut_rest)
    pruefe("%d/10" % (1 + gut_rest) in t, "%d von 10 richtig: %s" % (1 + gut_rest, t[:120].replace("\n", " ")))
    pruefe("XP" in t and "LEVEL UP" in t, "XP und Level up")
    stand = pg.evaluate("(TEST.daten.profiles.find(x => x.id === 'u1').einstellungen || {}).reihen_stand || ''")
    pruefe('"xp"' in stand and '"7x' in stand or 'x7"' in stand, "Stand am Konto gespeichert")
    klick(pg, ".rr-ende__knoepfe >> text=Menü"); pg.wait_for_selector("[data-rr-los]", timeout=20000)
    pruefe(pg.locator("[data-rr-fehler]").is_enabled(), "Fehler-Training mit Fehlern frei")
    klick(pg, "[data-rr-garage]"); pg.wait_for_timeout(300)
    pruefe(not pg.locator("[data-rr-skin='gelbschwarz']").is_disabled(), "Gelb-Schwarz ab Level 2 frei")
    klick(pg, "[data-rr-skin='gelbschwarz']"); pg.wait_for_timeout(600)
    pg.screenshot(path=BILD + "/rr-garage.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    klick(pg, "text=📊 Meine Reihen"); pg.wait_for_timeout(300); pg.screenshot(path=BILD + "/rr-reihen.png")
    pg.keyboard.press("Escape"); pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    pruefe(pg.locator(".rr").count() == 0 and "dashboard" in pg.evaluate("location.hash"), "Escape schliesst zur Startseite")
    pruefe(not pf, "keine Fehler auf der Seite: %s" % pf)
    ctx.close()

    for name, kw in [("ipad", dict(viewport={"width": 1180, "height": 820}, has_touch=True)),
                     ("handy", dict(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, device_scale_factor=2))]:
        ctx, pg, pf = oeffnen(br, kw.pop("viewport"), **kw)
        pg.evaluate("location.hash='#/reihen'"); pg.wait_for_selector("[data-rr-los]", timeout=15000); pg.wait_for_timeout(1200)
        pg.screenshot(path=BILD + f"/rr-menue-{name}.png")
        # Das Menü baut sich mit Einblendungen auf; erst messen, wenn es ruhig steht
        try: pg.wait_for_function("() => { const m = document.querySelector('.rr-menue'); return m && m.scrollHeight <= innerHeight + 2 }", timeout=8000)
        except Exception: pass
        pruefe(pg.evaluate("document.querySelector('.rr-menue').scrollHeight <= innerHeight + 2"), f"{name}: Menü ohne Rollen")
        pg.tap("[data-rr-zeit='0']")  # ohne Zeit, sonst läuft sie beim Bildschirmfoto ab
        pg.tap("[data-rr-los]", force=True); pg.wait_for_selector("[data-rr-frage]", timeout=20000); pg.wait_for_timeout(1500)
        pg.screenshot(path=BILD + f"/rr-fahrt-{name}.png")
        box = pg.locator("[data-rr-ziffern]").bounding_box(); fr = pg.locator(".rr-frage").bounding_box()
        pruefe(box["y"] + box["height"] <= kw.get("h", 2000) and fr["y"] + fr["height"] < box["y"] or box["x"] > fr["x"] + fr["width"], f"{name}: Frage und Zifferblock überlappen nicht")
        l = frage(pg)
        for d in str(l): pg.tap(f"[data-rr-ziffer='{d}']")
        pg.wait_for_timeout(150)
        pruefe(pg.locator(".rr-frage--gut").count() == 1, f"{name}: Tippen geht")
        pruefe(not pf, f"{name}: keine Fehler: {pf}")
        ctx.close()
    # Direktlink #/reihen: nur das Spiel, kein Weg zurück ins HoferTool (1.550.0)
    ctx, pg, pf = oeffnen(br, {"width": 1400, "height": 900}, hash="#/reihen")
    pg.wait_for_selector("[data-rr-los]", timeout=15000)
    pruefe(pg.locator("[data-rr-zu]").count() == 0, "Direktlink: kein Schliessen-Knopf")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    pruefe(pg.locator("[data-rr-los]").count() == 1 and "reihen" in pg.evaluate("location.hash"), "Direktlink: Escape bleibt im Spiel")
    pg.evaluate("location.hash='#/planwand'"); pg.wait_for_timeout(800)
    pruefe("reihen" in pg.evaluate("location.hash") and pg.locator("[data-rr-los]").count() == 1, "Direktlink: andere Seite führt zurück ins Spiel")
    pg.reload(); pg.wait_for_selector("[data-rr-los]", timeout=15000); pg.evaluate("location.hash='#/dashboard'"); pg.wait_for_timeout(800)
    pruefe("reihen" in pg.evaluate("location.hash"), "Direktlink: auch nach Neuladen nur das Spiel")
    pruefe(not pf, "Direktlink: keine Fehler: %s" % pf)
    ctx.close()
    # Profile (1.551.0): alter Stand wird „Spieler 1“, zweites Profil getrennt, Wechsel auch im Direktlink
    alt_stand = '{"v":1,"geaendert":5,"xp":250,"runden":4,"punkteRekord":4321,"serieRekord":9,"zeitRekord":0,"richtigTotal":40,"tage":{"letzter":"","serie":0},"a":{},"skin":"gletscher","einst":{"reihen":[7],"zeit":3,"anzahl":10,"ton":false}}'
    js = ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen.reihen_stand = %r;\n" % alt_stand
    ctx, pg, pf = oeffnen(br, {"width": 1180, "height": 820}, hash="#/reihen", js=js, has_touch=True)
    pg.wait_for_selector("[data-rr-los]", timeout=15000); pg.wait_for_timeout(800)
    pruefe(pg.locator("[data-rr-profile]").count() == 0, "ein Profil: keine Frage beim Start")
    pruefe("Spieler 1" in pg.get_attribute("[data-rr-profil]", "title") and "4'321" in pg.inner_text(".rr-rekorde"), "alter Stand ist Profil Spieler 1")
    pg.tap("[data-rr-profil]"); pg.wait_for_timeout(300)
    pg.tap("[data-rr-profilneu]"); pg.wait_for_selector("[data-rr-namefeld]")
    pg.fill("[data-rr-namefeld]", "Luca"); pg.tap("[data-rr-nameok]"); pg.wait_for_timeout(300)
    pg.screenshot(path=BILD + "/rr-profile.png")
    pruefe(pg.locator("[data-rr-profilwahl]").count() == 2 and "Luca" in pg.inner_text("[data-rr-profile]"), "neues Profil Luca angelegt")
    lid = pg.locator("[data-rr-profilwahl]").nth(1).get_attribute("data-rr-profilwahl")
    pg.tap(f"[data-rr-profilwahl='{lid}']"); pg.wait_for_timeout(400)
    pruefe("Luca" in pg.get_attribute("[data-rr-profil]", "title") and "🏆 0" in pg.inner_text(".rr-rekorde"), "Luca hat eigenen leeren Stand")
    pg.tap("[data-rr-profil]"); pg.wait_for_timeout(300)
    pid1 = pg.locator("[data-rr-profilwahl]").nth(0).get_attribute("data-rr-profilwahl")
    pg.tap(f"[data-rr-umbenennen='{pid1}']"); pg.fill("[data-rr-namefeld]", "Noah"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
    pruefe("Noah" in pg.inner_text("[data-rr-profile]"), "Spieler 1 umbenannt in Noah")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    konto = pg.evaluate("TEST.daten.profiles.find(x => x.id === 'u1').einstellungen.reihen_stand")
    pruefe('"Noah"' in konto and '"Luca"' in konto and "4321" in konto, "beide Profile am Konto")
    pg.reload(); pg.wait_for_selector("[data-rr-profile='wer']", timeout=15000); pg.wait_for_timeout(600)
    pg.screenshot(path=BILD + "/rr-wer.png")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-rr-profile='wer']").count() == 1, "Wer spielt? bleibt bis zur Wahl")
    pg.tap(f"[data-rr-profilwahl='{pid1}']"); pg.wait_for_timeout(400)
    pruefe("Noah" in pg.get_attribute("[data-rr-profil]", "title") and "4'321" in pg.inner_text(".rr-rekorde"), "Noah wieder mit seinem Stand")
    pruefe("reihen" in pg.evaluate("location.hash") and pg.locator("[data-rr-zu]").count() == 0, "Profile im Direktlink ohne Weg zurück")
    pruefe(not pf, "Profile: keine Fehler: %s" % pf)
    ctx.close()
    # ---------- Demo nach einer Minute ohne Spielen (seit 1.554.0) ----------
    for vp, name, touch in (({"width": 1440, "height": 900}, "pc", False), ({"width": 390, "height": 844}, "handy", True)):
        ctx, pg, pf = oeffnen(br, vp, hash="#/reihen", js=";\nTEST.reihenDemoMs = 4000;\n", has_touch=touch)
        pg.wait_for_selector("[data-rr-los]", timeout=15000)
        pg.wait_for_timeout(1500)
        pruefe(pg.locator("[data-rr-demo]").count() == 0, f"{name}: vor der Zeit keine Demo")
        pg.wait_for_selector("[data-rr-demo]", timeout=9000); pg.wait_for_timeout(2600)
        pg.screenshot(path=BILD + f"/rr-demo-{name}.png")
        pruefe(pg.locator("[data-rr-demo] .rr-frage__text").count() == 1, f"{name}: Demo zeigt Aufgabe")
        stand_vor = pg.evaluate("localStorage.getItem('hofer.reihen.stand')")
        # Berührung genau auf „LOS GEHT'S!“: zurück ins Menü, ohne zu starten
        if touch: pg.touchscreen.tap(195, 500)
        else: pg.mouse.click(720, 450)
        pg.wait_for_timeout(600)
        pruefe(pg.locator("[data-rr-demo]").count() == 0 and pg.locator("[data-rr-los]").count() == 1, f"{name}: Berührung zurück ins Menü")
        pruefe(pg.get_attribute(".rr", "data-rr") == "menu", f"{name}: keine Runde gestartet")
        pruefe(pg.evaluate("localStorage.getItem('hofer.reihen.stand')") == stand_vor, f"{name}: Demo ändert den Stand nicht")
        pg.wait_for_selector("[data-rr-demo]", timeout=9000)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        pruefe(pg.locator("[data-rr-demo]").count() == 0 and "reihen" in pg.evaluate("location.hash"), f"{name}: Taste beendet Demo, bleibt im Spiel")
        pruefe(not pf, f"Demo {name}: keine Fehler: %s" % pf)
        ctx.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
