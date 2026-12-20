# Stückliste unten im Lieferplan-Druck (1.1315.0, Patrick 20. Dezember 2026): nur Einzelteile mit HOCO Nr.
# Grundlage wie erp_lieferplan_drucken.py, der Artikel bekommt eine erfundene Stückliste.
# Lieferplan kompakt (1.1262.0, Patrick 16. Dezember 2026): jede Lieferung rechts auf der Höhe ihrer
# Fälligkeit, Darüberfahren hebt das Paar hervor. Erfundene Daten nach dem Muster von Patricks Bild:
# kleine Überlieferungen (5'010 auf 5'000), eine Restlieferung (651) und zwei Lieferungen auf einer Fälligkeit.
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
TEST.daten.erp_artikel.push(
  { id: 'e1', art: 'hofer', nr: '10099-0901', idx: 'B', bezeichnung: 'Stift Ø 6 x 40', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} },
  { id: 'e2', art: 'hofer', nr: '10099-0902', idx: 'A', bezeichnung: 'Hülse Ø 10 x 12', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} },
  { id: 'h1', art: 'handel', nr: 'DF-0815', bezeichnung: 'Druckfeder gekauft', einheit: 'Stk', aktiv: true, arbeitsplan: [], daten: {} });
{ const a = TEST.daten.erp_artikel.find(x => x.id === 'a2'); a.daten = Object.assign({}, a.daten, { stueckliste: [
  { pos: 1, nr: '10099-0901', artikel_id: 'e1', menge: 1, pro: 1 }, { pos: 2, nr: 'DF-0815', artikel_id: 'h1', menge: 1, pro: 1 },
  { pos: 3, nr: '10099-0902', menge: 2, pro: 1 }] }); }
TEST.daten.erp_lager = [{ id: 'L1', lagerart: 'FL', platz: 'A-12', aktiv: true }, { id: 'L2', lagerart: 'FL', platz: '', aktiv: true }];
TEST.daten.erp_bewegungen = (TEST.daten.erp_bewegungen || []).filter(b => b.artikel_id !== 'a2').concat([
  { id: 'bw1', artikel_id: 'a2', charge: '2026008597', lager_id: 'L1', menge: 4688, art: 'fertig', created_at: '2026-12-10T08:00:00Z' },
  { id: 'bw2', artikel_id: 'a2', charge: '2026008611', lager_id: 'L2', menge: 1200, art: 'fertig', created_at: '2026-12-11T08:00:00Z' },
  { id: 'bw3', artikel_id: 'a2', charge: '2026008500', lager_id: 'L1', menge: 300, art: 'fertig', created_at: '2026-12-01T08:00:00Z' },
  { id: 'bw4', artikel_id: 'a2', charge: '2026008500', lager_id: 'L1', menge: -300, art: 'lieferung', created_at: '2026-12-02T08:00:00Z' }]);
TEST.daten.erp_belege.push({ id: 'gwa', typ: 'auftrag', nr: '2026009819', partner_id: 'k1', art: 'rahmen', status: 'offen', datum: '2026-02-13', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'gp1', beleg_id: 'gwa', pos: 1, artikel_id: 'a2', menge: 33651, einheit: 'Stk', preis: 52, termin: '2027-01-14',
    daten: { pe: 100, abrufe: [{ termin: '2026-03-06', menge: 5000, bemerkung: 'B1' },
               { termin: '2026-04-10', menge: 5000, bemerkung: 'B2' },
               { termin: '2026-06-12', menge: 5000, bemerkung: 'B3' },
               { termin: '2026-07-01', menge: 5651, bemerkung: 'B4' },
               { termin: '2026-10-16', menge: 3000, bemerkung: 'B5' },
               { termin: '2026-11-13', menge: 5000, bemerkung: 'B6' },
               { termin: '2027-01-14', menge: 5000, bemerkung: 'B7' }],
      lieferungen_gw: [{ nr: '2026014400', pos: 1, datum: '2026-03-03', menge: 5010 }, { nr: '2026014401', pos: 1, datum: '2026-04-08', menge: 2000 }, { nr: '2026014402', pos: 1, datum: '2026-04-20', menge: 3000 }, { nr: '2026014403', pos: 1, datum: '2026-06-24', menge: 5010 }, { nr: '2026014404', pos: 1, datum: '2026-07-02', menge: 5000 }, { nr: '2026014405', pos: 1, datum: '2026-08-26', menge: 651 }, { nr: '2026014406', pos: 1, datum: '2026-10-07', menge: 2995 }] } });
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026009819"); pg.wait_for_timeout(500)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026009819").first.click(); pg.wait_for_timeout(800)
    pg.locator("[data-erp-typ='auftrag'] [data-erp-zeile]").first.click(); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-erp-lp]", timeout=8000)
    k = pg.locator("[data-erp-lp] [data-erp-lp-drucken]")
    pruefe(k.count() >= 1, "Knopf Lieferplan drucken bei den Fälligkeiten")
    # Seit 1.1305.2: steht direkt nach «+ Fälligkeit» und ist gleich gross
    lage = pg.evaluate("""() => { const n = document.querySelector('[data-erp-lp] [data-erp-lp-neu]'), d = document.querySelector('[data-erp-lp] [data-erp-lp-drucken]');
      const a = n.getBoundingClientRect(), b = d.getBoundingClientRect();
      return { nach: n.nextElementSibling === d, h: [a.height, b.height], fs: [getComputedStyle(n).fontSize, getComputedStyle(d).fontSize] }; }""")
    print("     Grösse:", lage)
    pruefe(lage["nach"], "Lieferplan drucken steht nach + Fälligkeit")
    pruefe(abs(lage["h"][0] - lage["h"][1]) < 1 and lage["fs"][0] == lage["fs"][1], "gleich gross wie + Fälligkeit")
    k.first.click(); pg.wait_for_timeout(2500)
    html = pg.evaluate("window.TEST.letztesFormular || ''")
    t = re.sub(r"<[^>]+>", " ", html).replace("\u2019", "'")
    t = re.sub(r"\s+", " ", t)
    pruefe("Lieferplan zu Auftrag 2026009819-1" in t, "Titel Lieferplan zu Auftrag Nr-Pos")
    pruefe("Druck:" in t, "Druckdatum")
    for w in ["eingeteilte Fälligkeiten:", "erfolgte Lieferungen:", "PFZ", "LFZ", "rückständig", "bestellt", "Unter-/Überlieferung", "Lagerbestand", "Kunde", "Auftrag", "Artikel"]:
        pruefe(w in t, "steht: " + w)
    pruefe("33'651" in t, "PFZ bis 33'651")
    pruefe("23'666" in t, "LFZ = alle Lieferungen 23'666")
    pruefe("5'888" in t, "Lagerbestand 5'888")
    pruefe("B7" in t and "B1" in t, "Bemerkungen als Band")
    pruefe(t.count("class='haken'") == 0 and html.count("class='haken'") >= 5, "Haken bei erledigten Fälligkeiten (%d)" % html.count("class='haken'"))
    pruefe("Stückliste (Einzelteile mit HOCO Nr.)" in t, "Stückliste steht unten")
    pruefe("10099-0901" in t and "Stift Ø 6 x 40" in t, "Einzelteil 1 mit HOCO Nr.")
    pruefe("10099-0902" in t and "Hülse Ø 10 x 12" in t, "Einzelteil 2 (nur über die Nr.)")
    pruefe("DF-0815" not in t and "Druckfeder" not in t, "Handelsware fehlt")
    pruefe(t.index("Lagerbestand") < t.index("Stückliste ("), "Stückliste nach den Summen")
    pruefe(pg.locator(".fenster, [role=dialog]").count() >= 1, "Vorschau geht auf")
    v = br.new_page(viewport={"width": 800, "height": 1130})
    v.set_content(html.replace("setTimeout(()=>print(),400)", "")); v.wait_for_timeout(300)
    v.screenshot(path="/tmp/lp-stueckliste.png", full_page=True)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
