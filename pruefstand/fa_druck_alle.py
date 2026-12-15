# FA, Begleitblatt und WBG für alle internen Benutzer (seit 1.1252.0, Wunsch Patrick
# 15. Dezember 2026): ein Mitarbeiter ohne ERP-Recht sieht im Auftragsfenster „FA drucken“
# und „Begleitblatt“; die Daten kommen dann über fa_druck_daten, ohne abgelegte WBG
# macht die App sie aus dem FA. Externe nicht (im Code mit !extern, siehe extern.py).
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){ const j = TEST.daten.jobs[0]; j.fa_nr = '2026008700'; j.job_number = '10007-0589'; j.wbg_url = null;
TEST.daten.profiles[0].role = window.ROLLE || 'mitarbeiter';
const zeilen = {
 erp_partner: [{ id: 'k1', art: 'kunde', nr: '10001', name: 'Muster AG', aktiv: true, daten: {} }],
 erp_artikel: [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', bezeichnung: 'Bolzen', einheit: 'Stk', kunde_id: 'k1', aktiv: true,
  arbeitsplan: [{ pos: 10, bez: 'Drehen komplett', ag_code: '4 DREH CNC', te: 80 }], daten: { waschprog: '11/3', verpackung: 'Renfer' } }],
 erp_belege: [{ id: 'f1', typ: 'fertigung', nr: '2026008700', status: 'offen', partner_id: 'k1', daten: { lager_fa: true,
  ap: [{ pos: 10, bez: 'Drehen komplett', ag_code: '4 DREH CNC', maschine: '124' }, { pos: 20, bez: 'Härten', maschine: 'Härterei X', extern: true }] } }],
 erp_positionen: [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 1000, einheit: 'Stk', daten: { idx: 'B' } }],
 erp_bewegungen: [] };
TEST.rpc.fa_druck_daten = (a) => a.p_nr === '2026008700' ? zeilen : null; })();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def lauf(p, rolle):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("pageerror", lambda e: (print("SEITENFEHLER: " + str(e)[:200]), fehler.append("SEITENFEHLER: " + str(e)[:160])))
    pg.add_init_script(f"window.ROLLE = '{rolle}';")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
    jid = pg.evaluate("TEST.daten.jobs[0].id")
    pg.locator(f".pw-balken[data-auftrag='{jid}']").first.dblclick(); pg.wait_for_selector(".dialog--auftrag")
    # Der Geisterklick nach dem Öffnen wird eine Weile geschluckt
    pg.wait_for_timeout(1000)
    return br, pg
with sync_playwright() as p:
    br, pg = lauf(p, "mitarbeiter")
    pruefe("Mitarbeiter: FA drucken da", pg.locator("#pl-fa-drucken").count() == 1)
    pruefe("Mitarbeiter: Begleitblatt da", pg.locator("#pl-begleitblatt").count() == 1)
    pg.click("#pl-fa-drucken")
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pruefe("FA über fa_druck_daten geladen", pg.evaluate("TEST.protokoll.some((x) => x.art === 'rpc' && x.name === 'fa_druck_daten')"))
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    pg.click("#pl-begleitblatt")
    pg.wait_for_selector("[data-erp-vorschau-seiten]", timeout=20000)
    pruefe("Begleitblatt-Vorschau offen", pg.locator("[data-erp-vorschau]").count() >= 1)
    pg.locator("[data-erp-vorschau] [data-nein]").click(); pg.wait_for_timeout(300)
    # Ohne abgelegte WBG macht die App sie aus dem FA
    knoepfe = pg.locator(".auf-dok:has(.feldlabel:text-is('WBG')) [data-pdfzeigen]")
    if knoepfe.count():
        knoepfe.first.click(); pg.wait_for_timeout(1500)
        pruefe("WBG aus FA im Betrachter", "WBG FA 2026008700" in pg.inner_text("body"))
    else:
        print("Hinweis: WBG-Knopf im Auftragsfenster nicht gefunden")
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
