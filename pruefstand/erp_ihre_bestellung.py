# Beleg-Kopf im Bearbeiten: „Ihre Bestellung“ steht direkt vor „Ihr Zeichen“
# (Patrick, 12. Dezember 2026). Nutzt die Musterdaten aus formulare_gewatec.
import time, re
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
quelle = open(__file__.replace("erp_ihre_bestellung", "formulare_gewatec"), encoding="utf-8").read()
SAAT = re.search(r'SAAT = """(.*?)"""', quelle, re.S).group(1)
server_starten(); time.sleep(0.4)
fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1880, "height": 900}).new_page()
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='ab1'], [data-erp-zeile^='ab1:']").first.click()
    b = pg.locator("[data-erp-beleg]").last; b.wait_for()
    b.locator("[data-erp-bearbeiten]").click(); pg.wait_for_timeout(500)
    labels = b.locator(".gf-l").all_inner_texts()
    labels = [l.strip() for l in labels if l.strip()]
    print("Reihenfolge:", labels)
    i, z = labels.index("Ihre Bestellung") if "Ihre Bestellung" in labels else -1, labels.index("Ihr Zeichen") if "Ihr Zeichen" in labels else -1
    if not (i >= 0 and z == i + 1): fehler.append("Ihre Bestellung steht nicht direkt vor Ihr Zeichen")
    # Seit 1.1197.1: Bestelldatum direkt nach Kunde, „Datum“ direkt vor „Ihre Bestellung“
    k = labels.index("Kunde") if "Kunde" in labels else -9
    if "Bestelldatum" not in labels or labels.index("Bestelldatum") != k + 1: fehler.append("Bestelldatum steht nicht direkt nach Kunde")
    if "Datum" not in labels or labels.index("Datum") != i - 1: fehler.append("Datum steht nicht direkt vor Ihre Bestellung")
    pg.screenshot(path="/tmp/ihre_bestellung.png", clip={"x": 0, "y": 0, "width": 1880, "height": 400})
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
