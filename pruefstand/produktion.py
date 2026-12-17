# Produktion in React: Tag und Woche, Datum blättern, Zählerstand
# speichern und zurücknehmen, Zustand ändern, und die noch
# alten Reiter (Fortschritt, Maschinen und Typen) laufen darin.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width":1500,"height":950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**",
              "**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#produktion'")
    pg.wait_for_selector("#raster .menge, #raster .kein-feld"); pg.wait_for_timeout(500)

    # Woche: Tabelle mit Feldern; Tag: Karten
    pg.click("[data-modus='woche']"); pg.wait_for_selector(".raster--woche")
    woche = pg.inner_text("#zeitraum")
    pg.click("#vor"); pg.wait_for_timeout(300)
    if pg.inner_text("#zeitraum") == woche: fehler.append("Vor blättert nicht")
    pg.click("#heute"); pg.wait_for_timeout(300)
    if pg.inner_text("#zeitraum") != woche: fehler.append("Heute springt nicht zurück")
    pg.click("[data-modus='tag']"); pg.wait_for_selector(".mkarten")

    # Zählerstand eintragen, gespeichert, zurücknehmen
    feld = pg.locator(".mkarten .menge:not([disabled])").first
    mid = feld.get_attribute("data-maschine")
    # Erste Zahl heute: Frage „Wurde heute schon produziert?“ → Ja
    feld.fill("777"); feld.press("Enter"); pg.wait_for_timeout(600); pg.locator(".dialog-huelle [data-w='ja']").click() if pg.locator(".dialog-huelle [data-w='ja']").count() else None; pg.wait_for_timeout(800)
    gespeichert = pg.evaluate(f"TEST.daten.production_records.filter(z => z.machine_id === '{mid}' && z.quantity === 777).length")
    if not gespeichert: fehler.append("Zählerstand nicht gespeichert")
    if pg.locator(f".menge[data-maschine='{mid}']").input_value() != "777": fehler.append("Feld zeigt den Wert nicht")
    pg.click("#rueck-knopf"); pg.wait_for_timeout(800)
    if pg.evaluate(f"TEST.daten.production_records.filter(z => z.machine_id === '{mid}' && z.quantity === 777).length"):
        fehler.append("Rückgängig wirkt nicht")
    if pg.locator(f".menge[data-maschine='{mid}']").input_value() == "777": fehler.append("Feld nach Rückgängig alt")

    # Keine Suche mehr (ersetzt durch Typknöpfe, Test typfilter.py);
    # mit nur einem Typ im Park gibt es auch keine Knöpfe
    if pg.locator("#p-suche").count(): fehler.append("Suchfeld noch da")
    if pg.locator("#typwahl").count(): fehler.append("Typknöpfe bei nur einem Typ")

    # Zustand ändern
    knopf = pg.locator("[data-auftrag-status]").first
    jid = knopf.get_attribute("data-auftrag-status")
    knopf.click(); pg.wait_for_selector(".dialog-huelle [data-w='geplant']")
    if pg.locator(".dialog-huelle [data-w='qs']").count(): fehler.append("QS Check noch wählbar")
    pg.click(".dialog-huelle [data-w='geplant']")
    pg.wait_for_timeout(900)
    zustand = pg.evaluate(f"TEST.daten.jobs.find(j => j.id === '{jid}').plan_status")
    if zustand != "geplant": fehler.append("Zustand nicht gesetzt: " + str(zustand))
    pg.screenshot(path="produktion.png")

    # Alte Reiter
    # Die Beispieldaten beginnen am Montag dieser Woche — an einem Montag
    # ist darum noch nichts im Verzug. Ein laufender Auftrag bekommt
    # einen Beginn vor zwei Wochen ohne Stückzahl, dann ist er sicher
    # im Verzug, egal an welchem Wochentag der Test läuft.
    pg.evaluate("""(() => {
      const j = TEST.daten.jobs.find(x => x.plan_status === 'laeuft' && x.target_quantity);
      const d = new Date(); d.setDate(d.getDate() - 14);
      j.planned_from = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
      j.planned_days = 30; j.stand = 0;
    })()""")
    # Fortschritt ist seit 1.319.0 ein Reiter der Statistik in der Produktion
    pg.click("[data-unter='produktion/statistik']"); pg.wait_for_selector("[data-streiter='fortschritt']")
    if pg.locator("[data-unter='produktion/fortschritt']").count(): fehler.append("Fortschritt noch als Reiter der Produktion")
    pg.click("[data-streiter='fortschritt']"); pg.wait_for_selector(".fo-zeile")
    if pg.locator("#st-zeit").count(): fehler.append("Zeitraum der Statistik beim Fortschritt")
    alle = pg.locator(".fo-zeile").count()
    # Seit 1.1287.0 eine Zeile je Maschine: jede Maschine genau einmal,
    # auch ohne laufenden Auftrag (Patrick 17. Dezember 2026)
    fo = pg.evaluate("""() => ({ zeilen: [...document.querySelectorAll('.fo-zeile')].map(z => z.dataset.fomaschine),
      maschinen: (TEST.daten.machines || []).filter(m => m.is_active !== false).length })""")
    if len(set(fo["zeilen"])) != len(fo["zeilen"]): fehler.append(f"Maschine doppelt im Fortschritt: {fo['zeilen']}")
    if len(fo["zeilen"]) < fo["maschinen"]: fehler.append(f"Fortschritt zeigt nur {len(fo['zeilen'])} von {fo['maschinen']} Maschinen")
    pg.select_option("#fo-nur", "verzug"); pg.wait_for_timeout(200)
    verzug = pg.locator(".fo-zeile").count()
    if not (0 < verzug < alle): fehler.append(f"Filter Verzug wirkt nicht ({verzug} von {alle})")
    pg.select_option("#fo-nur", "alle")
    # Auftragsfenster aus dem Fortschritt: Speichern frischt den
    # Fortschritt auf und zeichnet nicht die Planwand hinein
    pg.locator(".fo-zeile[data-fojob]").first.click(); pg.wait_for_selector("#pl-ja")
    pg.click("#pl-ja"); pg.wait_for_timeout(1200)
    if pg.locator("#prod-inhalt .pw-rolle, #prod-inhalt .pw-balken").count(): fehler.append("Planwand im Fortschritt gezeichnet")
    if pg.locator(".fo-zeile").count() != alle: fehler.append("Fortschritt nach Speichern falsch")
    if pg.locator(".dialog-huelle").count(): fehler.append("Auftragsfenster bleibt offen")
    pg.evaluate("location.hash='#maschinen'"); pg.wait_for_timeout(1000)
    # Seit 1.161.0 Parks und Maschinen in einem: Park wählen, dann Ordner je Typ
    if pg.locator("[data-mpark]").count(): pg.locator("[data-mpark]").first.click()
    pg.wait_for_selector("[data-masch-um]"); pg.wait_for_timeout(500)
    # Maschine bearbeiten: neuer Name kommt an und steht in der Liste
    knopf = pg.locator("[data-masch-um]").first
    mid = knopf.get_attribute("data-masch-um")
    knopf.click(); pg.wait_for_selector(".dialog-huelle input[name='name'], .dialog-huelle input")
    feld = pg.locator(".dialog-huelle input").first
    feld.fill("Prüfmaschine 99"); pg.click(".dialog-huelle [data-ja]"); pg.wait_for_timeout(1200)
    if pg.evaluate(f"TEST.daten.machines.find(m => m.id === '{mid}').name") != "Prüfmaschine 99":
        fehler.append("Maschine nicht umbenannt")
    if "Prüfmaschine 99" not in pg.inner_text("#mseite"): fehler.append("Neuer Maschinenname nicht sichtbar")
    # Ausschalten fragt nach und blendet die Zeile aus
    pg.locator(f"[data-masch-aktiv='{mid}']").click(); pg.wait_for_selector(".dialog-huelle [data-ja]")
    pg.click(".dialog-huelle [data-ja]"); pg.wait_for_timeout(1200)
    if pg.evaluate(f"TEST.daten.machines.find(m => m.id === '{mid}').is_active") is not False:
        fehler.append("Maschine nicht ausgeschaltet")
    if pg.locator(f"[data-masch-aktiv='{mid}']").inner_text() != "Ein": fehler.append("Knopf zeigt nicht Ein")
    pg.locator(f"[data-masch-aktiv='{mid}']").click(); pg.wait_for_timeout(1200)
    if pg.locator("[data-unter='maschinen/verwalten']").count(): fehler.append("Reiter Parks noch da")
    if pg.locator("[data-unter='maschinen/typen']").count(): fehler.append("Reiter Typen noch da")
    if pg.locator("#mseite").count() != 1: fehler.append("mseite nicht genau einmal")
    br.close()
print("Produktion | Fehler: " + ("keine" if not fehler else " | ".join(fehler)))
