# Druck „Offene Lieferungen“ (1.1194.0, Patrick 12. Dezember 2026): ohne Briefkopf, A4 quer, eingeteilt
# wie das Gewatec-Blatt, auf jeder Seite Titel, von/bis, „Seite x von y“, Druckzeit. Erfundene Daten.
import time, re, os, datetime
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
termin = (datetime.date.today() + datetime.timedelta(days=5)).isoformat()
SAAT += """
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
for (let k = 0; k < 14; k++) {
  TEST.daten.erp_partner.push({ id: 'dk' + k, art: 'kunde', nr: String(20000 + k), name: 'Testkunde ' + k + ' AG', aktiv: true });
  TEST.daten.erp_belege.push({ id: 'dab' + k, typ: 'auftrag', nr: '20260090' + String(k).padStart(2, '0'), partner_id: 'dk' + k, art: 'einzel', status: 'offen', datum: '2026-12-01' });
  for (let i = 0; i < (k %% 4) + 1; i++)
    TEST.daten.erp_positionen.push({ id: 'dp' + k + '_' + i, beleg_id: 'dab' + k, pos: i + 1, artikel_id: 'a2', menge: 1000 + i, einheit: 'Stk', termin: '%s' });
}
""" % termin

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    ctx.add_init_script("window.print = () => { window.__gedruckt = true; };")
    pg = ctx.new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    pg.click("[data-logi-kachel='lieferplan']"); pg.wait_for_timeout(600)
    with ctx.expect_page() as neu:
        pg.click("[data-logi-lp-drucken]")
    w = neu.value
    w.on("pageerror", lambda e: PFL.append("Druck: " + str(e)[:200]))
    w.wait_for_timeout(1000)
    seiten = w.locator(".seite")
    n = seiten.count()
    pruefe(n >= 2, "mehrere Seiten (%d)" % n)
    pruefe(w.locator(".brief, .briefkopf, img").count() == 0, "kein Briefkopf")
    pruefe(seiten.first.locator(".snr").inner_text() == "Seite 1 von %d" % n, "Seite 1 von %d: %s" % (n, seiten.first.locator(".snr").inner_text()))
    pruefe(seiten.nth(n - 1).locator("h1").inner_text() == "Offene Lieferungen", "Titel auf jeder Seite")
    ueber = w.evaluate("[...document.querySelectorAll('.seite')].filter(s => s.scrollHeight > s.clientHeight + 1).length")
    pruefe(ueber == 0, "keine Seite läuft über (%d)" % ueber)
    zeilen = w.locator("tr.z").count()
    pruefe(zeilen == sum((k % 4) + 1 for k in range(14)), "alle Zeilen gedruckt (%d)" % zeilen)
    pruefe(w.locator("tr.z").first.locator(".linie").count() == 2, "Linien für Rüstmenge und Verpackung")
    w.pdf(path="/tmp/lp-druck.pdf", prefer_css_page_size=True, print_background=True)
    w.set_viewport_size({"width": 1180, "height": 840}); w.screenshot(path="/tmp/lp-druck.png")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
