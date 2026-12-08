# Temp-Ordner (1.35.0): seit 1.310.0 Reiter der Einstellungen, nicht mehr im Menü; nur der eigene Ordner,
# hochladen, herunterladen, löschen; am Handy Foto und Video.
import time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
BILD = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "icon-192.png")

def seite(p, breite, hoehe, mobil):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": breite, "height": hoehe}, is_mobile=mobil, has_touch=mobil).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.on("console", lambda m: fehler.append(m.type + ": " + m.text[:160])
          if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200,
        content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**",
              "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    pg.evaluate("""() => { TEST.ordner = { temp: [
      { pfad: 'u1/1791800000000-Messprotokoll.pdf', size: 250000, mimetype: 'application/pdf', created_at: new Date(Date.now() - 2*3600000).toISOString() },
      { pfad: 'u1/1791700000000-Alt.jpg', size: 900, mimetype: 'image/jpeg', created_at: new Date(Date.now() - 30*3600000).toISOString() },
      { pfad: 'u2/1791800000000-Fremd_Geheim.jpg', size: 1000, mimetype: 'image/jpeg', created_at: new Date().toISOString() } ] }; }""")
    # Alter Verweis #temp öffnet die Einstellungen im Reiter Temp
    pg.evaluate("location.hash='#temp'")
    pg.wait_for_selector(".dialog--einstellungen #temp-seite"); pg.wait_for_timeout(500)
    if "aktiv" not in (pg.get_attribute("[data-einst='temp']", "class") or ""):
        fehler.append("Reiter Temp nicht angewählt")
    return br, pg

with sync_playwright() as p:
    br, pg = seite(p, 1300, 900, False)
    # Temp steht seit 1.310.0 nicht mehr im Menü
    namen = pg.eval_on_selector_all(".nav .nav__punkt .nav__text", "e => e.map(x => x.textContent)")
    if "Temp" in namen or "Kalender" in namen or "NC-PRO" not in namen:  # Kalender seit 1.311.0 auf Start
        fehler.append("Reihenfolge im Menü: %s" % namen)
    text = pg.inner_text("#temp-seite")
    if "Messprotokoll.pdf" not in text: fehler.append("eigene Datei fehlt")
    if "Fremd" in text: fehler.append("fremde Datei sichtbar")
    # Seit 1.814.0 löscht nichts mehr von selbst (Wunsch Patrick 25. November 2026)
    if "bis du sie löschst" not in text: fehler.append("Hinweis „bleiben“ fehlt: " + text[:300])
    if "Nach 24 Stunden" in text or "noch 22 Std." in text: fehler.append("noch Hinweis auf Löschen nach 24 Stunden")
    if "Alt.jpg" not in text: fehler.append("ältere Datei nicht mehr sichtbar")
    if pg.evaluate("TEST.protokoll.filter(x => x.art === 'remove').length"):
        fehler.append("hat von selbst gelöscht")
    if pg.locator("#temp-foto").count(): fehler.append("Foto-Knopf am Computer")
    lst = pg.evaluate("TEST.protokoll.filter(x => x.art === 'list').map(x => x.ordner)")
    if not lst or any(o != "u1" for o in lst): fehler.append("liest fremden Ordner: %s" % lst)

    # Hochladen
    pg.set_input_files("#temp-datei", [BILD]); pg.wait_for_timeout(800)
    up = pg.evaluate("TEST.protokoll.filter(x => x.art === 'upload' && x.ablage === 'temp').map(x => x.pfad)")
    if len(up) != 1 or not up[0].startswith("u1/") or not up[0].endswith("-icon-192.png"):
        fehler.append("Hochladen: %s" % up)
    if pg.locator("[data-temp='icon-192.png']").count() != 1: fehler.append("hochgeladene Datei nicht in der Liste")
    if pg.locator("[data-temp='icon-192.png'] img").count() != 1: fehler.append("keine Vorschau beim Bild")
    # Seit 1.1128.0 bis 50 GB: grosse Dateien gehen in Stücken (TUS) hoch,
    # Server hier nachgebildet; Stücke genau 6 MB, Pfad im eigenen Ordner
    tus = {"post": [], "patch": [], "fehlschlag": 1}
    def tus_route(r):
        q = r.request
        if q.method == "POST":
            tus["post"].append(dict(q.headers))
            return r.fulfill(status=201, headers={"Location": "http://kong:8000/storage/v1/upload/resumable/abc123",
                "Access-Control-Expose-Headers": "*", "Tus-Resumable": "1.0.0"}, body="")
        if q.method == "PATCH":
            if not q.url.startswith("http://127.0.0.1") and "api.hofertool.ch/storage/v1/upload/resumable/abc123" not in q.url:
                fehler.append("PATCH an falsche Adresse: " + q.url)
            # ein Stück scheitert einmal: muss neu geschickt werden
            if len(tus["patch"]) == 2 and tus["fehlschlag"]:
                tus["fehlschlag"] = 0
                return r.fulfill(status=502, body="Bad Gateway")
            n = len(q.post_data_buffer or b"")
            off = int(q.headers.get("upload-offset", "-1"))
            tus["patch"].append((off, n))
            return r.fulfill(status=204, headers={"Upload-Offset": str(off + n), "Access-Control-Expose-Headers": "*"})
        if q.method == "HEAD":
            da = sum(n for _, n in tus["patch"])
            return r.fulfill(status=200, headers={"Upload-Offset": str(da), "Access-Control-Expose-Headers": "*"})
        return r.fulfill(status=204, headers={"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Methods": "*", "Access-Control-Expose-Headers": "*"})
    pg.route("**/storage/v1/upload/resumable**", tus_route)
    gross = "/tmp/video-gross.mov"
    with open(gross, "wb") as f: f.write(os.urandom(1024) * (25 * 1024 + 300))
    groesse = os.path.getsize(gross)
    pg.set_input_files("#temp-datei", [gross])
    for _ in range(100):
        if sum(n for _, n in tus["patch"]) >= groesse: break
        pg.wait_for_timeout(200)
    if len(tus["post"]) != 1: fehler.append("Grosse Datei: Anmeldung %d mal" % len(tus["post"]))
    else:
        h = tus["post"][0]
        import base64
        meta = dict((x.split(" ")[0], base64.b64decode(x.split(" ")[1]).decode()) for x in h.get("upload-metadata", "").split(","))
        if meta.get("bucketName") != "temp" or not meta.get("objectName", "").startswith("u1/") \
           or not meta.get("objectName", "").endswith("-video-gross.mov"):
            fehler.append("Grosse Datei: falsche Angaben %s" % meta)
        if h.get("upload-length") != str(groesse): fehler.append("Grosse Datei: Länge %s" % h.get("upload-length"))
        if not h.get("authorization", "").startswith("Bearer "): fehler.append("Grosse Datei: ohne Anmeldung")
    stuecke = tus["patch"]
    if sum(n for _, n in stuecke) != groesse or any(n != 6 * 1024 * 1024 for _, n in stuecke[:-1]):
        fehler.append("Grosse Datei: Stücke %s" % stuecke)
    if [o for o, _ in stuecke] != sorted(set(o for o, _ in stuecke)): fehler.append("Stück doppelt oder durcheinander: %s" % stuecke)
    pg.wait_for_timeout(600)
    if "Hochgeladen" not in pg.inner_text("body"): fehler.append("Grosse Datei: keine Meldung „Hochgeladen“")
    if pg.evaluate("TEST.protokoll.filter(x => x.art === 'upload' && x.ablage === 'temp').length") != 1:
        fehler.append("grosse Datei zusätzlich in einem Stück hochgeladen")
    if "Höchstens 50 GB je Datei" not in pg.inner_text("#temp-seite"): fehler.append("Hinweis 50 GB fehlt")
    pg.screenshot(path="/tmp/temp-pc.png")

    # Herunterladen
    pg.click("[data-temprunter='Messprotokoll.pdf']"); pg.wait_for_timeout(400)
    sig = pg.evaluate("TEST.protokoll.filter(x => x.art === 'signiert').map(x => x.download)")
    if "Messprotokoll.pdf" not in sig: fehler.append("Herunterladen ohne Dateiname: %s" % sig)

    # Löschen: abbrechen, dann bestätigen
    pg.click("[data-tempweg='Messprotokoll.pdf']"); pg.wait_for_selector(".dialog-huelle [data-nein]")
    pg.click(".dialog-huelle [data-nein]"); pg.wait_for_timeout(300)
    if pg.locator("[data-temp='Messprotokoll.pdf']").count() != 1: fehler.append("Abbrechen hat gelöscht")
    pg.click("[data-tempweg='Messprotokoll.pdf']"); pg.click(".dialog-huelle [data-ja]"); pg.wait_for_timeout(600)
    if pg.locator("[data-temp='Messprotokoll.pdf']").count(): fehler.append("Löschen wirkt nicht")
    weg = pg.evaluate("TEST.protokoll.filter(x => x.art === 'remove').map(x => x.pfade)")
    if weg[-1:] != [["u1/1791800000000-Messprotokoll.pdf"]]: fehler.append("falsch gelöscht: %s" % weg)
    br.close()

    # Handy: Foto und Video aufnehmen
    br, pg = seite(p, 390, 844, True)
    if pg.locator("#temp-foto").count() != 1 or pg.locator("#temp-video").count() != 1:
        fehler.append("Handy: Foto oder Video fehlt")
    if pg.get_attribute("#temp-foto-datei", "capture") != "environment" or "image" not in pg.get_attribute("#temp-foto-datei", "accept"):
        fehler.append("Foto-Feld nimmt nicht auf")
    if "video" not in pg.get_attribute("#temp-video-datei", "accept"): fehler.append("Video-Feld falsch")
    pg.set_input_files("#temp-video-datei", files=[{"name": "clip.mp4", "mimeType": "video/mp4", "buffer": b"0" * 4000}])
    pg.wait_for_timeout(700)
    if pg.locator("[data-temp='clip.mp4']").count() != 1: fehler.append("Video nicht in der Liste")
    breit = pg.evaluate("document.documentElement.scrollWidth")
    if breit > 391: fehler.append("Handy rollt seitlich: %d" % breit)
    pg.screenshot(path="/tmp/temp-handy.png")
    br.close()

    # Tablet quer
    br, pg = seite(p, 1180, 820, True)
    pg.screenshot(path="/tmp/temp-tablet.png")
    br.close()

    # Über das Zahnrad: Reiter Temp gleich nach Allgemein
    br, pg = seite(p, 1300, 900, False)
    reiter = pg.eval_on_selector_all("[data-einst]", "e => e.map(x => x.dataset.einst)")
    if reiter[:2] != ["allgemein", "temp"]: fehler.append("Reiter: %s" % reiter)
    pg.click("[data-einst='allgemein']"); pg.wait_for_timeout(200)
    if pg.locator("#temp-seite").count(): fehler.append("Temp bleibt im Reiter Allgemein")
    pg.click("[data-einst='temp']"); pg.wait_for_selector("#temp-seite")
    br.close()

print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
