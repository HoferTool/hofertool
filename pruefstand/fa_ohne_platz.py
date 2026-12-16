# Einlagern über einen FA ohne Lagerplatz (1.1265.0, Patrick 16. Dezember 2026): Lagerplatz leer
# lassen bucht trotzdem ein, auf den Eintrag der Lagerart mit leerem Platz; im Lagerbestand kein Platz.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
DAZU = """
(function(){
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
TEST.daten.erp_partner = [];
TEST.daten.erp_artikel = [{ id: 'a1', art: 'hofer', nr: '10007-0589', idx: 'B', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} }];
TEST.daten.erp_belege = [{ id: 'f1', typ: 'fertigung', nr: '2026008600', status: 'offen', datum: '2026-11-30', daten: { ap: [] } }];
TEST.daten.erp_positionen = [{ id: 'p1', beleg_id: 'f1', pos: 10, artikel_id: 'a1', menge: 1000, einheit: 'Stk', daten: { idx: 'B',
  fertig_gw: [{ gw: 1, am: '2026-11-20T08:00:00+00:00', menge: 300, lager: 'FL', idx: 'B', wer: 'jfe' },
              { gw: 2, am: '2026-11-27T08:00:00+00:00', menge: 250, lager: 'FL', idx: 'B', wer: 'jfe' }] } }];
TEST.daten.erp_lager = [{ id: 'l1', lagerart: 'FL', platz: 'Pal.31' }, { id: 'l2', lagerart: 'FL', platz: 'A-3' }, { id: 'l3', lagerart: 'FL', platz: 'Z-9' }];
TEST.daten.erp_bewegungen = [
  { id: 'b1', artikel_id: 'a1', idx: 'B', lager_id: 'l1', charge: '2026008600', menge: 550, art: 'korrektur', herkunft: 'Gewatec FA', am: '2026-11-28T08:00:00+00:00' },
  { id: 'b3', artikel_id: 'a1', idx: 'B', lager_id: 'l3', charge: '2026008111', menge: 50, art: 'korrektur', herkunft: 'Gewatec FA', am: '2026-11-28T08:00:00+00:00' },
  { id: 'b2', artikel_id: 'a1', idx: 'B', lager_id: 'l2', charge: '2026008600', menge: 100, art: 'fertig', beleg_id: 'f1', position_id: 'p1', am: '2026-12-01T08:00:00+00:00' }]; TEST.daten.erp_bedingungen = []; })();
TEST.erpImTool = true;
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1400, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='fertigung']")
    pg.click("[data-erp-reiter='fertigung']"); pg.wait_for_timeout(800)
    pg.locator("tr:has-text('2026008600')").first.click(); pg.wait_for_selector("[data-erp-aktion='fertig']")
    pg.locator("[data-erp-beleg]").last.locator("[data-erp-aktion='fertig']").click(); pg.wait_for_selector(".dialog[data-erp-fenster='fertig'] input")
    dlg = ".dialog[data-erp-fenster='fertig']"
    pg.fill(dlg + " [data-erp-feld='menge']", "40")
    pg.fill(dlg + " [data-erp-feld='lplatz']", "")
    pruefe("Hinweis: darf leer bleiben", "leer lassen" in (pg.get_attribute(dlg + " [data-erp-feld='lplatz']", "placeholder") or ""))
    pg.click(dlg + " [data-erp-fm='teil']"); pg.wait_for_timeout(600)
    # Rückfrage „Ohne Material?“ (kein Material entnommen) bestätigen
    pg.locator("button:has-text('Trotzdem')").last.click(); pg.wait_for_timeout(1500)
    neu = pg.evaluate("TEST.daten.erp_lager.filter(l => l.lagerart === 'FL' && l.platz === '')")
    pruefe("Lagerart ohne Platz angelegt", len(neu) == 1)
    bw = pg.evaluate("TEST.daten.erp_bewegungen.filter(b => b.art === 'fertig' && Number(b.menge) === 40)")
    pruefe("40 Stk eingebucht", len(bw) == 1 and len(neu) == 1 and bw[0]["lager_id"] == neu[0]["id"])
    pruefe("Fenster zu", pg.locator(dlg).count() == 0)
    pruefe("keine Fehlermeldung Lagerplatz", "Lagerplatz fehlt" not in pg.inner_text("body"))
    pg.context.close()
    br.close()
print("Fehler:", ", ".join(fehler) if fehler else "keine")
