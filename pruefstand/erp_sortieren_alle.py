# Spaltenkopf sortiert die GANZE Artikelliste, nicht nur die ersten 200
# gezeigten Zeilen (1.1060.1, Patrick 4. Dezember 2026: absteigend zeigte
# 10007-0006 als höchste Nr., obwohl es viel höhere gibt).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

# 450 Artikel: 10007-0001 … 10007-0300 und 10912-0001 … 10912-0150
SAAT = """
TEST.daten.erp_partner = []; TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = [];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
TEST.daten.kalkulationen = []; TEST.daten.kalk_maschinen = [];
TEST.daten.erp_artikel = [];
for (let i = 1; i <= 300; i++) TEST.daten.erp_artikel.push({ id: 'a' + i, art: 'hofer', nr: '10007-' + String(i).padStart(4, '0'), idx: 'A', bezeichnung: 'Teil ' + i, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} });
for (let i = 1; i <= 150; i++) TEST.daten.erp_artikel.push({ id: 'b' + i, art: 'hofer', nr: '10912-' + String(i).padStart(4, '0'), idx: 'A', bezeichnung: 'Teil ' + i, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} });
TEST.erpAlle = true;
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pf = []
    pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='stamm']")
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(500)
    nr = lambda: pg.evaluate("() => [...document.querySelectorAll('.erp-tabelle tbody tr')].map(t => t.cells[0].innerText.trim())")
    z = nr()
    pruefe(len(z) == 200 and z[0] == "10007-0001", "zuerst 200 Zeilen ab 10007-0001: %d %s" % (len(z), z[:1]))
    kopf = pg.locator(".erp-tabelle th[data-erp-sort='0']").first
    kopf.click(); pg.wait_for_timeout(200); kopf.click(); pg.wait_for_timeout(300)
    z = nr()
    pruefe(len(z) == 200 and z[0] == "10912-0150" and z[1] == "10912-0149", "absteigend: höchste Nr. zuoberst: %s" % z[:3])
    pruefe(z == sorted(z, reverse=True), "absteigend durchgehend sortiert")
    pg.get_by_text("Mehr zeigen").click(); pg.wait_for_timeout(300)
    z = nr()
    pruefe(len(z) == 400 and z[0] == "10912-0150" and z[-1] == "10007-0051", "Mehr zeigen setzt die Sortierung fort: %d … %s" % (len(z), z[-1:]))
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()

print("Fehler:", "keine" if not fehler else fehler)
