# Artikelliste ohne Suchbegriff zeigt nur Nummern bis 10900-9999, mit
# Suchbegriff alle (1.1068.0, Patrick 4. Dezember 2026).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

# 09999-9999, 10000-0000, 10000-0001, 10900-9999, 10901-0001, 10912-0005, Sonderform "RM-1"
SAAT = """
TEST.daten.erp_partner = []; TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = [];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
TEST.daten.kalkulationen = []; TEST.daten.kalk_maschinen = [];
TEST.daten.erp_artikel = ['09999-9999', '10000-0000', '10000-0001', '10900-9999', '10901-0001', '10912-0005', 'RM-1'].map((nr, i) => ({ id: 'a' + i, art: 'hofer', nr, idx: 'A', bezeichnung: 'Teil ' + i, einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }));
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
    z = sorted(nr())
    pruefe(z == ["10000-0001", "10900-9999"], "ohne Suche nur bis 10900-9999: %s" % z)
    pg.fill(".mat-kopf input", "10912"); pg.wait_for_timeout(400)
    pruefe(nr() == ["10912-0005"], "Suche findet höhere Nr.: %s" % nr())
    pg.fill(".mat-kopf input", "teil"); pg.wait_for_timeout(400)
    pruefe(len(nr()) == 7, "Suche zeigt alle: %d" % len(nr()))
    pg.fill(".mat-kopf input", ""); pg.wait_for_timeout(400)
    pruefe(len(nr()) == 2, "Suche leeren: wieder begrenzt: %d" % len(nr()))
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()

print("Fehler:", "keine" if not fehler else fehler)
