# Aufzählung • und 1. 2. 3. in der Farbpalette (1.1241.0, Wunsch Patrick
# 14. Dezember 2026: „bei wartungen eine auflistung machen können, mit dem
# zeichen“): Knopf an der Zeile, Enter macht die nächste Zeile mit Zeichen,
# Enter auf leerer Zeile beendet, nochmals Knopf nimmt die Zeichen weg,
# markierte Zeilen werden nummeriert. Dazu dieselben Knöpfe in der
# Schreibleiste (Felder mit Format, z. B. Notizbuch).
import sys, time, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
K = """(() => { daten.machines.forEach((m) => { if (/^m-l/.test(m.id)) m.type_id = "t1"; }); })();"""
FAKE = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
AB = os.environ.get("BILDER_ORDNER", "/tmp")
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                    "1f15c4890000000d49444154789c63f8cf80000000030001a5f2bd6f0000000049454e44ae426082")
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def warten(pg, ms):
    pg.clock.fast_forward(ms); pg.wait_for_timeout(1300)
SCHONER = "[data-wartung-schoner]"

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1180, "height": 820}, has_touch=True)
    pg = ctx.new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**",
              "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.clock.install()
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
    pg.locator("button:has-text('Pad Mode'):visible").first.click(); pg.wait_for_selector("#pad [data-padwo='parks']")
    pg.click("#pad [data-padwo='parks']"); pg.wait_for_selector("#pad [data-park]")
    pg.locator("#pad [data-park]").filter(has_text="Lang").first.click(); pg.wait_for_timeout(800)
    if pg.locator("#pad [data-padtyp]").count(): pg.locator("#pad [data-padtyp]").first.click(); pg.wait_for_timeout(800)
    pg.locator("#pad .pad-kachel--maschine").filter(has_not_text="kein Auftrag").first.click()
    pg.wait_for_selector("#pad .pad-stk-zahl"); pg.wait_for_timeout(800)

    pg.locator(".pad-karte2--wartung").click(); pg.wait_for_selector("#wartung")
    pg.click("#wartung-text-neu"); pg.wait_for_timeout(1500)
    pg.wait_for_selector("#wartung-schreiben")
    pruefe("Knöpfe Aufzählung da", pg.locator("#wartung-schreiben [data-pf-liste-knopf]").count() == 2)
    pruefe("Leiste mit Farben da", pg.locator("#wartung-schreiben [data-markierleiste] [data-pf-geofarbe]").count() == 5)
    pruefe("Weiter gesperrt ohne Text", pg.locator("#wartung-schreiben-ok").is_disabled())
    pg.fill("#wartung-schreiben-titel", "Liste")
    T = "#wartung-schreiben-text"
    txt = lambda: pg.evaluate("() => document.querySelector('%s').innerText" % T)
    pg.click(T); pg.keyboard.type("Ablauf:"); pg.keyboard.press("Enter")
    pg.click("#wartung-schreiben [data-pf-liste-knopf='punkt']")
    pg.keyboard.type("Öl prüfen"); pg.keyboard.press("Enter"); pg.keyboard.type("Filter wechseln")
    pg.keyboard.press("Enter"); pg.keyboard.press("Enter"); pg.keyboard.type("Ende")
    print(repr(txt()))
    pruefe("Punkte mit Enter weiter, leere Zeile beendet", txt().replace("\u00a0", " ").strip() == "Ablauf:\n• Öl prüfen\n• Filter wechseln\nEnde")
    # Zeilen 2 und 3 markieren und nummerieren
    pg.keyboard.press("Control+Home"); pg.keyboard.press("ArrowDown")
    for _ in range(3): pg.keyboard.press("ArrowRight")
    pg.keyboard.press("Shift+ArrowDown")
    pg.wait_for_timeout(100)
    pg.click("#wartung-schreiben [data-pf-liste-knopf='nummer']")
    print(repr(txt()))
    pruefe("Markierte Zeilen nummeriert", txt().replace("\u00a0", " ").strip() == "Ablauf:\n1. Öl prüfen\n2. Filter wechseln\nEnde")
    pg.screenshot(path=AB + "/aufzaehlung-editor.png")
    pg.keyboard.press("Enter"); pg.keyboard.type("Fertig")
    pruefe("Nummer zählt mit Enter weiter", "3. Fertig" in txt())
    # nochmals: Zeichen weg in der Zeile mit der Schreibmarke
    pg.click("#wartung-schreiben [data-pf-liste-knopf='nummer']")
    pruefe("Knopf nochmals nimmt Zeichen weg", "\nFertig" in txt() and "3." not in txt())
    pg.click("#wartung-schreiben-ok"); pg.wait_for_timeout(400)
    pg.click(".dialog-huelle:nth-last-child(1 of .dialog-huelle) [data-ja]"); pg.wait_for_timeout(800)
    z = pg.evaluate("TEST.daten.wartung_plan || []")
    pruefe("Aufzählung gespeichert", len(z) == 1 and "1. Öl prüfen\n2. Filter wechseln" in (z[0].get("inhalt") or ""))
    pg.wait_for_timeout(300)
    pg.screenshot(path=AB + "/aufzaehlung-wartung.png")
    pruefe("keine Fehler auf der Seite", not f)
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
