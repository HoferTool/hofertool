# Material Infos (1.1056.0, Patrick 3. Dezember 2026: „mach einen bereich im artikel Material Infos
# bei vorschriften … anzeigen nur im planwand auftrag“): eigener Bereich im Artikel, im
# Auftragsfenster unter den Hinweisen aus dem Artikel, nicht bei Fertigung.
import time
from pruefstand import server_starten, FAKE, PORT
from playwright.sync_api import sync_playwright
import os
server_starten(); time.sleep(0.4)
DAZU = """
(function(){
if (window.__EXTERN) TEST.daten.profiles.forEach(x => { x.role = 'extern'; x.parks = TEST.daten.machine_parks.map(p => p.id); }); if (window.__EXTERN) TEST.daten.machine_parks.forEach(p => { p.name = 'Extern ' + p.name; });
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true };
const nrs = [...new Set(TEST.daten.jobs.map(j => j.job_number))];
TEST.daten.erp_artikel = [];
nrs.forEach((nr, i) => {
  TEST.daten.erp_artikel.push({ id: 'a' + i, art: 'hofer', nr, idx: '', aktiv: true, einheit: 'Stk', arbeitsplan: [],
    geaendert_am: '2026-11-30T00:00:00Z', daten: { vorschriften: { fertigung: 'Gratfrei', material: 'Materialattest bestellen!',
    punkte: { fertigung: [{ text: 'Gratfrei' }], material: [{ text: 'Materialattest bestellen!' }] } } } });
});
TEST.daten.rk_massnahmen = [];
})();
"""
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FALSCH ") + name)
    if not ok: fehler.append(name)
def lauf(p, extern):
    wer = "Extern: " if extern else ""
    br = p.chromium.launch(executable_path=os.environ.get("CHROME_PFAD") or None)
    ctx = br.new_context(viewport={"width": 1920, "height": 1080})
    if extern: ctx.add_init_script("window.__EXTERN = true")
    pg = ctx.new_page()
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
    pruefe(wer + "Balken gefunden", bool(jid))
    if jid:
        el = pg.locator(f".pw-balken[data-auftrag='{jid}']").first
        el.click(); pg.wait_for_timeout(80); el.click(); pg.wait_for_timeout(1500)
        a = pg.locator("[data-auf-rkm]")
        t = a.inner_text() if a.count() else ""
        m = pg.locator("[data-auf-rkm-material]")
        mt = m.inner_text() if m.count() else ""
        pruefe(wer + "Fertigungshinweis da", "Gratfrei" in t)
        pruefe(wer + "Material Infos mit Text", "Material Infos" in mt and "Materialattest bestellen!" in mt)
        pruefe(wer + "Material-Text nicht bei Fertigung", t.count("Materialattest bestellen!") == 1)
        pass
    br.close()

with sync_playwright() as p:
    lauf(p, False)
    lauf(p, True)
print("Fehler:", "keine" if not fehler else "\n  " + "\n  ".join(fehler))
