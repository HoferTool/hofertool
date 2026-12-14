# Bestellung per Mail (1.1226.0, Patrick 14. Dezember 2026: „bei bestellung brauche ich auch den knopf
# per mail, ohne speichern“): PDF + .eml an den Lieferanten, keine Ablage, keine Rückfrage. Erfundene Daten.
import time, re, os, base64
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
{ const l = TEST.daten.erp_partner.find(x => x.id === 'l1') || {};
  l.daten = { ...(l.daten || {}), mail: 'verkauf@beispiel.invalid' }; }
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    oben = lambda: pg.locator("[data-erp-beleg]").last
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='be1'], [data-erp-zeile^='be1:']").first.click(); oben().wait_for()
    pruefe(oben().locator("[data-erp-be-mail]").count() == 1, "Knopf „PDF + Mail“ in der Bestellung")
    with pg.expect_download(timeout=30000) as dl: oben().locator("[data-erp-be-mail]").click()
    eml = open(dl.value.path(), "rb").read().decode("latin-1")
    pruefe(dl.value.suggested_filename == "Bestellung 2026008792.eml", "Mail-Datei: %s" % dl.value.suggested_filename)
    pruefe("To: verkauf@beispiel.invalid" in eml and "X-Unsent: 1" in eml, "an den Lieferanten, als Entwurf")
    m = pg.evaluate("TEST.bestellMail")
    pruefe(m and m["anhang"] == "Bestellung 2026008792.pdf" and m["groesse"] > 5000, "PDF angehängt (%s Byte)" % (m and m["groesse"]))
    pruefe("unsere Bestellung 2026008792" in m["text"], "Mailtext")
    pruefe("ablegen?" not in pg.locator("body").inner_text(), "keine Rückfrage zur Ablage")
    pruefe(not PFL, "keine Seitenfehler: %s" % PFL)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
