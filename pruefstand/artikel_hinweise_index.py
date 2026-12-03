# Hinweise aus dem Artikel im Auftragsfenster (1.1053.1, Patrick 3. Dezember 2026: „obwohl ich
# die reklamation gelöscht habe, steht das drinn ???? im artikel ist es weg“): gibt es eine
# HOCO Nr. mehrmals im ERP, gilt der aktuelle Eintrag (aktiv, höchster Index), nicht der erste.
import time
from pruefstand import server_starten, FAKE, PORT
from playwright.sync_api import sync_playwright
import os
server_starten(); time.sleep(0.4)
DAZU = """
(function(){
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
const nrs = [...new Set(TEST.daten.jobs.map(j => j.job_number))];
TEST.daten.erp_artikel = [];
nrs.forEach((nr, i) => {
  // alter Index zuerst in der Liste, mit einem Punkt einer Reklamation
  TEST.daten.erp_artikel.push({ id: 'alt' + i, art: 'hofer', nr, idx: 'A', aktiv: false, einheit: 'Stk', arbeitsplan: [],
    geaendert_am: '2026-01-01T00:00:00Z', daten: { vorschriften: { fertigung: 'Veralteter Punkt',
    punkte: { fertigung: [{ text: 'Veralteter Punkt', rk_id: 'rkX', rk_nr: 'RK26-001' }] } } } });
  TEST.daten.erp_artikel.push({ id: 'neu' + i, art: 'hofer', nr, idx: 'B', aktiv: true, einheit: 'Stk', arbeitsplan: [],
    geaendert_am: '2026-11-30T00:00:00Z', daten: { vorschriften: { verpackung: 'Vorsichtig als Schüttgut' } } });
});
TEST.daten.rk_massnahmen = [];
})();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=os.environ.get("CHROME_PFAD") or None)
    pg = br.new_context(viewport={"width": 1920, "height": 1080}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + DAZU))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1000)
    pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
    jid = pg.evaluate("""() => { const nrs = new Set(TEST.daten.erp_artikel.map(a => a.nr));
      const ids = new Map(TEST.daten.planwand.map(j => [j.id, j]));
      const b = [...document.querySelectorAll('.pw-balken[data-auftrag]')].find(b => ids.has(b.dataset.auftrag) && nrs.has(ids.get(b.dataset.auftrag).job_number)
        && b.getBoundingClientRect().width > 30 && b.getBoundingClientRect().left > 0 && b.getBoundingClientRect().right < innerWidth);
      return b ? b.dataset.auftrag : null; }""")
    pruefe("Balken gefunden", bool(jid))
    if jid:
        el = pg.locator(f".pw-balken[data-auftrag='{jid}']").first
        el.click(); pg.wait_for_timeout(80); el.click(); pg.wait_for_timeout(1500)
        a = pg.locator("[data-auf-rkm]")
        t = a.inner_text() if a.count() else ""
        pruefe("Hinweise vom aktuellen Index B", "Vorsichtig als Schüttgut" in t)
        pruefe("kein Punkt aus altem Index A", "Veralteter Punkt" not in t and "RK26-001" not in t)
    br.close()
print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
