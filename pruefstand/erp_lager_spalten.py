# Lagerbestand und Lagerplatz in allen ERP-Listen (1.1146.0, Patrick 9. Dezember 2026:
# „ich will auch in allen suchreitern, den lagerbestand und den lagerplatz sehen“). Erfundene Daten.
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
TEST.daten.erp_artikel.push({ id: 'ka1', art: 'hofer', nr: '10099-0411', idx: 'A', bezeichnung: 'Lagerbolzen Probe', einheit: 'Stk', aktiv: true, daten: {} },
  { id: 'ka2', art: 'hofer', nr: '10099-0412', idx: '', bezeichnung: 'Hülse Probe', einheit: 'Stk', aktiv: true, daten: {} });
TEST.daten.erp_lager = (TEST.daten.erp_lager || []).concat([{ id: 'lp1', lagerart: 'Fertigteile', platz: 'R-07' }, { id: 'lp2', lagerart: 'Fertigteile', platz: 'R-12' }]);
TEST.daten.erp_bewegungen = (TEST.daten.erp_bewegungen || []).concat([
  { id: 'bw1', artikel_id: 'ka1', menge: 300, lager_id: 'lp1', charge: 'C1', art: 'eingang' },
  { id: 'bw2', artikel_id: 'ka1', menge: 120, lager_id: 'lp2', charge: 'C2', art: 'eingang' },
  { id: 'bw3', artikel_id: 'ka1', menge: -20, lager_id: 'lp1', charge: 'C1', art: 'lieferung' }]);
TEST.daten.erp_belege.push({ id: 'au1', typ: 'auftrag', nr: '2026AU901', partner_id: 'k1', status: 'offen', datum: '2026-12-01', daten: {} },
  { id: 'be1', typ: 'bestellung', nr: '2026BE901', partner_id: 'k1', status: 'offen', datum: '2026-12-01', daten: {} });
TEST.daten.erp_positionen.push({ id: 'aup1', beleg_id: 'au1', pos: 10, artikel_id: 'ka1', menge: 100, daten: {} },
  { id: 'aup2', beleg_id: 'au1', pos: 20, artikel_id: 'ka2', menge: 50, daten: {} },
  { id: 'bep1', beleg_id: 'be1', pos: 10, artikel_id: 'ka1', menge: 10, daten: {} });
TEST.daten.kalkulationen.push({ id: 'kk9', nr: 'K-9', kunde: 'Probe AG', artikel: '10099-0411', kopf: {}, vorschau: {} });
"""

def zellen(pg):
    return pg.evaluate("""() => { const t = document.querySelector('table'); if (!t) return [];
      const k = [...t.querySelectorAll('thead th')].map(x => x.innerText.replace(/[▲▼]/g, '').trim());
      return [...t.querySelectorAll('tbody tr')].map(r => { const o = {}; [...r.cells].forEach((c, i) => o[k[i]] = c.innerText.trim()); return o; }); }""")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)

    # Aufträge (eine Zeile je Position)
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(500)
    pg.locator(".mat-kopf input").first.fill("2026AU901"); pg.wait_for_timeout(500)
    z = zellen(pg)
    r1 = [x for x in z if x.get("Pos.") == "10"]; r2 = [x for x in z if x.get("Pos.") == "20"]
    pruefe(r1 and r1[0].get("Lagerbestand") == "400", "Aufträge: Bestand 400 bei Pos. 10: %s" % (r1[:1],))
    pruefe(r1 and r1[0].get("Lagerplatz") == "R-07, R-12", "Aufträge: Plätze grösster zuerst: %s" % (r1[0].get("Lagerplatz") if r1 else None))
    pruefe(r2 and r2[0].get("Lagerbestand") == "0" and r2[0].get("Lagerplatz") == "", "Aufträge: ohne Bestand 0 und leer")
    t = pg.get_attribute("[data-erp-lagerplatz]", "title") or ""
    pruefe("R-07: 280" in t and "R-12: 120" in t, "Hinweis mit Mengen je Platz: %r" % t)

    # Bestellungen (eine Zeile je Beleg)
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(500)
    pg.locator(".mat-kopf input").first.fill("2026BE901"); pg.wait_for_timeout(500)
    z = zellen(pg)
    pruefe(z and z[0].get("Lagerbestand") == "10099-0411: 400", "Bestellungen: Bestand: %s" % (z[:1],))

    # Lieferschein anlegen: eigene Spalte „Am Lager“ (je Index), darum nur der Platz dazu (1.1167.1)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    pg.click("[data-logi-kachel='ls-neu']"); pg.wait_for_timeout(500)
    k = pg.evaluate("() => [...document.querySelectorAll(\"[data-logi-funktion='ls-neu'] thead th\")].map(x => x.innerText.replace(/[▲▼]/g, '').trim())")
    pruefe("Am Lager" in k and "Lagerplatz" in k and "Lagerbestand" not in k, "Lieferschein anlegen: nur eine Bestandsspalte: %s" % k)

    # Artikel-Stamm: Bestand an alter Stelle, Platz daneben
    pg.click("[data-erp-reiter='stamm']"); pg.wait_for_timeout(300)
    pg.click("[data-erp-stamm='artikel']"); pg.wait_for_timeout(400)
    pg.locator(".mat-kopf input").first.fill("10099-041"); pg.wait_for_timeout(500)
    z = zellen(pg)
    a = [x for x in z if x.get("Artikel-Nr.") == "10099-0411"]
    pruefe(a and a[0].get("Lagerbestand") == "400" and a[0].get("Lagerplatz") == "R-07, R-12", "Artikel: %s" % (a[:1],))
    pg.click("[data-erp-sort]:has-text('Lagerbestand')"); pg.wait_for_timeout(200)
    pg.click("[data-erp-sort]:has-text('Lagerbestand')"); pg.wait_for_timeout(200)
    z = zellen(pg)
    pruefe(z and z[0].get("Artikel-Nr.") == "10099-0411", "Sortieren nach Lagerbestand absteigend")

    # Kalkulation: Bestand schlank nachgeladen
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/kalkulation", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    if pg.locator("#kalk-suche").count() == 0:
        pg.click("[data-erp-reiter='kalk']") if pg.locator("[data-erp-reiter='kalk']").count() else None
        pg.wait_for_timeout(800)
    pg.fill("#kalk-suche", "K-9"); pg.wait_for_timeout(1200)
    zt = pg.inner_text(".kalk-liste") if pg.locator(".kalk-liste").count() else ""
    pruefe("Lagerbestand" in zt and "400" in zt and "R-07" in zt, "Kalkulation zeigt Bestand und Platz")
    pg.screenshot(path="/tmp/lager-kalk.png")

    pruefe(not PFL, "Keine Seitenfehler: %s" % PFL[:2])
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
