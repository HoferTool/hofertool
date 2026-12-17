# AB druckt im Lieferplan keine Zeilen mit 0 Stk (1.1284.1).
# AB druckt im Lieferplan nur offene Abrufe (1.1208.2, Patrick 13. Dezember 2026: „erledigte positionen
# in den lieferplänen, sollen auf der ab nicht gedruckt werden“). Erfundene Daten aus erp_lieferplan_gewatec.
import time, re, os
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'gwa', typ: 'auftrag', nr: '2026009819', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-05-13', daten: {} },
  { id: 'ls9', typ: 'lieferschein', nr: '2026019999', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-09', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'gp1', beleg_id: 'gwa', pos: 1, artikel_id: 'a2', menge: 1300, einheit: 'Stk', preis: 52, termin: '2027-02-26',
    daten: { pe: 100, abrufe: [
      { kw: '-99122/', termin: '0027-04-15', menge: 0, bemerkung: 'Abruf KAPUTT' },
      { kw: '47/26', termin: '2026-11-19', menge: 250, bemerkung: 'Abruf X1', erledigt: true, geliefert: 250 },
      { kw: '50/26', termin: '2026-12-10', menge: 300, bemerkung: 'Abruf X2' },
      { kw: '08/27', termin: '2027-02-26', menge: 500, bemerkung: 'Abruf X3' },
      { kw: '12/27', termin: '2027-03-26', menge: 250, bemerkung: 'Abruf X4' }] } },
  // Lieferschein 650: 250 auf das erledigte X1 (wie im Gewatec), 300 deckt X2 ganz, 100 an X3
  { id: 'l91', beleg_id: 'ls9', pos: 1, artikel_id: 'a2', menge: 650, einheit: 'Stk', bezug_id: 'gp1', daten: {} },
  { id: 'gp2', beleg_id: 'gwa', pos: 2, artikel_id: 'a2', menge: 100, einheit: 'Stk', preis: 52, termin: '2026-10-01',
    daten: { pe: 100, abrufe: [{ kw: '40/26', termin: '2026-10-01', menge: 100, bemerkung: 'Abruf Y1', erledigt: true, geliefert: 100 }] } });
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    # Druck-HTML abfangen: die Vorschau setzt es als srcdoc eines iframes
    pg.add_init_script("""(() => { const d = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc');
      Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', { configurable: true, get() { return d.get.call(this); },
        set(v) { (window.__druck = window.__druck || []).push(String(v)); d.set.call(this, v); } }); })();""")
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(300)
    pg.locator("[data-erp-zeile='gwa:gp1']").click(); pg.locator("[data-erp-beleg]").last.wait_for()
    pg.locator("[data-erp-beleg]").last.locator("[data-erp-drucken]").click()
    for _ in range(40):
        if pg.evaluate("(window.__druck || []).some(h => h.includes('LIEFERPLAN'))"): break
        pg.wait_for_timeout(300)
    html = next((h for h in pg.evaluate("window.__druck || []") if "LIEFERPLAN" in h), "")
    pruefe(bool(html), "AB-Druck erzeugt")
    pruefe("Abruf X1" not in html, "im Gewatec erledigter Abruf fehlt")
    pruefe("Abruf X2" not in html, "ganz gelieferter Abruf fehlt")
    pruefe("Abruf X3" in html and "Abruf X4" in html, "offene und angelieferte Abrufe bleiben")
    pruefe(html.count("LIEFERPLAN") == 1, "Position mit lauter erledigten Abrufen ohne Lieferplan (%d)" % html.count("LIEFERPLAN"))
    pruefe("Abruf Y1" not in html, "Y1 fehlt")
    # 1.1284.1: halb getippte Zeile (Jahr 0027, 0 Stk) kam als „KW -99122/ 0 Stk“ aufs Papier
    pruefe("99122" not in html and "Abruf KAPUTT" not in html, "Zeile mit 0 Stk und kaputter KW fehlt")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
