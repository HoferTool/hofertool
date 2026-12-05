# Stand des Keyence-Programms oben im Reiter Keyence Berichte (1.1088.0,
# Patrick 5. Dezember 2026: „wann kam der letzte Keyence-Bericht rein“)
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    st = {"zeit": "2026-12-04T09:44:00Z", "rechner": "POOL01", "fehler": "Ordner nicht erreichbar: W:\\KONTROLLE\\Keyence",
          "alle": ["10007-0489 SMO\\20261204Hofer.csv | 04.12. 10:11 | Name"]}
    pg.evaluate("""w => { TEST.daten.messberichte = [];
      TEST.daten.app_config = (TEST.daten.app_config || []).filter(r => r.schluessel !== 'keyence_status');
      TEST.daten.app_config.push({ schluessel: 'keyence_status', wert: w }); }""", json.dumps(st))
    pg.evaluate("location.hash='#qs'"); pg.wait_for_selector("[data-unter='qs/keyence']")
    pg.click("[data-unter='qs/keyence']"); pg.wait_for_selector("#keyence-stand", timeout=8000)
    t = pg.inner_text("#keyence-stand")
    print("  " + t)
    pruefe("POOL01" in t and "läuft nicht mehr" in t, "Stand mit Rechner und Hinweis läuft nicht")
    pruefe("nicht erreichbar" in t, "Fehler sichtbar")
    pruefe("20261204Hofer.csv" in t, "Neuste Datei sichtbar")
    pruefe("keyence__stand--rot" in pg.get_attribute("#keyence-stand", "class"), "Rot markiert")
    pruefe(not pf, "Keine Seitenfehler: " + str(pf))
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
