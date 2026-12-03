# Von Hand ergänzte Vorgaben (1.1058.0, Patrick 3. Dezember 2026: Punkte, die direkt im Artikel
# dazukommen, sollen wie Reklamations-Massnahmen „erst zu behandeln“ sein). Ein im ERP-Artikel neu
# eingetragener Punkt bekommt die Herkunft „hand:…“ und eine Massnahme (offen); bestehende Punkte und
# Material Infos nicht. Im Pad bzw. KVP erscheint er mit „im Artikel ergänzt“. Löschen nimmt die
# Massnahme wieder weg. Erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """;
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, qmSehen: true };
TEST.daten.erp_artikel = (TEST.daten.erp_artikel || []).concat([{ id: 'aH', art: 'hofer', nr: '10099-0777', idx: 'A', bezeichnung: 'Handtest', einheit: 'Stk', aktiv: true, arbeitsplan: [],
  daten: { vorschriften: { fertigung: 'Alt aus Gewatec', punkte: { fertigung: [{ text: 'Alt aus Gewatec' }] } } } }]);
TEST.daten.rk_massnahmen = []; TEST.daten.reklamationen = [];
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/erp/#/erp", wait_until="domcontentloaded")
    pg.wait_for_selector("[data-erp-reiter='kalk']", timeout=20000); pg.wait_for_timeout(500)
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(500)
    pg.locator("input[type=search]").first.fill("10099-0777"); pg.wait_for_timeout(400)
    def artikel():
        pg.locator("[data-erp-zeile='aH']").click(); pg.wait_for_selector("[data-erp-artfenster]")
        g = pg.locator("[data-erp-artfenster]")
        g.locator("[data-gf-reiter='vorschriften']").click(); pg.wait_for_selector("[data-erp-art-vorschriften]")
        return g
    g = artikel()
    fe = g.locator("[data-erp-vs-punkte='fertigung']")
    fe.locator("[data-erp-vs-neu]").click(); pg.wait_for_timeout(100)
    fe.locator("[data-erp-vs-punkt='1']").fill("Neu von Hand")
    g.locator("[data-erp-vs-punkte='material'] [data-erp-vs-punkt='0']").fill("Material neu")
    g.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(1200)
    vs = pg.evaluate("TEST.daten.erp_artikel.find(x => x.id === 'aH').daten.vorschriften")
    f = vs["punkte"]["fertigung"]
    pruefe("bestehender Punkt ohne Herkunft", not f[0].get("rk_id"))
    pruefe("neuer Punkt mit Herkunft von Hand", str(f[1].get("rk_id", "")).startswith("hand:") and f[1].get("hand_am"))
    pruefe("Material Infos ohne Verfolgung", not vs["punkte"]["material"][0].get("rk_id"))
    m = pg.evaluate("TEST.daten.rk_massnahmen")
    pruefe("Massnahme offen angelegt: %s" % m, len(m) == 1 and m[0]["status"] == "offen" and m[0]["rk_nr"] == "von Hand" and m[0]["text"] == "Neu von Hand")
    pruefe("Schild „neu“ im Artikel", g.locator("[data-erp-vs-hand]").count() == 1)
    # zweimal speichern legt nichts doppelt an
    g.locator("[data-erp-vs-punkte='pruef'] [data-erp-vs-punkt='0']").fill("AQL 0.65")
    g.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(1200)
    m = pg.evaluate("TEST.daten.rk_massnahmen")
    pruefe("zweites Speichern: Prüfpunkt dazu, nichts doppelt", len(m) == 2 and len({x["rk_id"] for x in m}) == 2)
    g.locator("[data-nein]").last.click(); pg.wait_for_timeout(300)
    # Punkt löschen nimmt die Massnahme weg
    g = artikel()
    g.locator("[data-erp-vs-punkte='fertigung'] [data-erp-vs-weg='1']").click(); pg.click(".dialog [data-ja]"); pg.wait_for_timeout(200)
    g.locator("[data-erp-speichern]").click(); pg.wait_for_timeout(1200)
    m = pg.evaluate("TEST.daten.rk_massnahmen")
    pruefe("gelöschter Punkt: Massnahme weg, andere bleibt", len(m) == 1 and m[0]["text"] == "AQL 0.65")
    # KVP zeigt sie und räumt sie nicht als „gelöschte Reklamation“ weg
    # neue Seite mit den gespeicherten Daten (der Prüfstand vergisst sie beim Neuladen)
    stand = pg.evaluate("JSON.stringify({ a: TEST.daten.erp_artikel.find(x => x.id === 'aH'), m: TEST.daten.rk_massnahmen })")
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    nachher = DAZU + ";(function(){ const s = " + stand + "; TEST.daten.erp_artikel = TEST.daten.erp_artikel.filter(x => x.id !== 'aH').concat([s.a]); TEST.daten.rk_massnahmen = s.m; })();"
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + nachher))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    pg.evaluate("location.hash='#/qmalt'"); pg.wait_for_timeout(1500)
    if pg.locator("[data-qmareiter='kvp']").count():
        pg.click("[data-qmareiter='kvp']"); pg.wait_for_selector("[data-qma-kvp]"); pg.wait_for_timeout(800)
        pruefe("KVP zeigt sie", pg.locator("[data-kvp-zeile]").count() == 1)
        pruefe("KVP Herkunft „im Artikel ergänzt“", pg.locator("[data-kvp-zeile]:has-text('im Artikel ergänzt')").count() == 1)
        pruefe("KVP löscht sie nicht", len(pg.evaluate("TEST.daten.rk_massnahmen")) == 1)
    else:
        pruefe("KVP-Reiter vorhanden", False)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
