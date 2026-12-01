# FA-Übersicht: Filter „ZA extern vorhanden“ und „Mit Spez. Verpackung“ (1.988.0, Patrick 1. Dezember 2026).
# Gebinde HoCo und Stulpschachtel zählen nicht als spezielle Verpackung. Erfundene Daten.
import time, re, os, struct, zlib
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []; PFL = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
def png_bauen(b, h):
    def block(art, daten): return struct.pack(">I", len(daten)) + art + daten + struct.pack(">I", zlib.crc32(art + daten) & 0xffffffff)
    zeilen = b"".join(b"\x00" + b"\x30\x60\xa0" * b for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n" + block(b"IHDR", struct.pack(">IIBBBBB", b, h, 8, 2, 0, 0, 0)) + block(b"IDAT", zlib.compress(zeilen)) + block(b"IEND", b""))

SAAT = re.search(r'SAAT = """(.*?)"""', open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "formulare_gewatec.py")).read(), re.S).group(1)
SAAT += """
TEST.daten.erp_artikel.push({ id: 'a8', art: 'hofer', nr: '10099-0888', bezeichnung: 'Standard', aktiv: true, daten: { vorschriften: { verpackung: 'Einreihen in Geb.HoCo Typ1' } } },
  { id: 'a9', art: 'hofer', nr: '10099-0999', bezeichnung: 'Spezial', aktiv: true, daten: { vorschriften: { verpackung: 'RenferTA00872 /Geb.HoCo Typ2', liefer: 'Lieferung an Liechti' } } },
  { id: 'a7', art: 'hofer', nr: '10099-0777', bezeichnung: 'Stulp', aktiv: true, daten: { vorschriften: { verpackung: 'Stupl. Schachteln' } } },
  { id: 'a6', art: 'hofer', nr: '10099-0666', bezeichnung: 'Minigrip', aktiv: true, daten: { vorschriften: { verpackung: 'Minigripp Typ1 à 3500 Stk.' } } },
  { id: 'a5', art: 'hofer', nr: '10099-0555', bezeichnung: 'Schuett', aktiv: true, daten: { vorschriften: { verpackung: 'Vorsichtig als Schüttgut !' } } });
TEST.daten.erp_belege.push(
  { id: 'f1', typ: 'fertigung', nr: '2026FA71', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: { planwand: { job_id: 'j71', stand: 'laeuft' }, ap: [{ pos: 10, text: 'Drehen' }, { pos: 20, bez: 'ZA extern Härten', maschine: 'Härterei Muster', extern: true, erledigt_am: '2026-11-29' }, { pos: 30, bez: 'ZA extern Vernickeln', extern: true }, { pos: 40, bez: 'Endkontrolle' }] } },
  { id: 'f2', typ: 'fertigung', nr: '2026FA72', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: { ap: [{ pos: 10, text: 'Drehen' }] } },
  { id: 'f3', typ: 'fertigung', nr: '2026FA73', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: { ap: [{ pos: 10, text: 'Drehen' }] } },
  { id: 'f4', typ: 'fertigung', nr: '2026FA74', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: { ap: [] } },
  { id: 'f5', typ: 'fertigung', nr: '2026FA75', partner_id: 'k1', status: 'offen', datum: '2026-11-28', daten: { ap: [] } });
TEST.daten.erp_positionen.push(
  { id: 'fp1', beleg_id: 'f1', pos: 10, artikel_id: 'a8', menge: 100, daten: {} },
  { id: 'fp2', beleg_id: 'f2', pos: 10, artikel_id: 'a9', menge: 100, daten: {} },
  { id: 'fp3', beleg_id: 'f3', pos: 10, artikel_id: 'a7', menge: 100, daten: {} },
  { id: 'fp4', beleg_id: 'f4', pos: 10, artikel_id: 'a6', menge: 100, daten: {} },
  { id: 'fp5', beleg_id: 'f5', pos: 10, artikel_id: 'a5', menge: 100, daten: {} });
TEST.daten.production_records.push({ id: 'pr1', job_id: 'j71', machine_id: 'm1', record_date: '2026-11-29', quantity: 40 }, { id: 'pr2', job_id: 'j71', machine_id: 'm1', record_date: '2026-11-30', quantity: 73 });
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
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(400)
    # 1.989.1: Kachel-Reihenfolge bleibt nach Reiterwechsel (einstellungAblegen fehlte im Werkzeugkasten)
    reihe = lambda: pg.eval_on_selector_all("[data-logi-kachel]", "els => els.map(e => e.getAttribute('data-logi-kachel'))")
    vor = reihe()
    a = pg.locator("[data-logi-kachel='%s']" % vor[-1]).bounding_box(); b = pg.locator("[data-logi-kachel='%s']" % vor[0]).bounding_box()
    pg.mouse.move(a["x"] + 20, a["y"] + 20); pg.mouse.down()
    for k in range(1, 11): pg.mouse.move(a["x"] + 20 + (b["x"] - a["x"]) * k / 10, a["y"] + 20 + (b["y"] - a["y"]) * k / 10); pg.wait_for_timeout(30)
    pg.mouse.up(); pg.wait_for_timeout(300)
    nach = reihe()
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400); pg.click("[data-erp-reiter='logistik']"); pg.wait_for_timeout(500)
    pruefe(nach[0] == vor[-1] and reihe() == nach, "Kachel-Reihenfolge nach Reiterwechsel gemerkt: %s" % reihe()[:3])
    pruefe(pg.evaluate("localStorage.length > 0 && Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').startsWith('%s,'))" % vor[-1]), "Reihenfolge gespeichert")
    pg.click("[data-logi-kachel='fa']"); pg.wait_for_timeout(600)
    f = pg.locator("[data-logi-funktion='fa']")
    def nrn():
        t = f.inner_text()
        return sorted(n for n in ["2026FA71", "2026FA72", "2026FA73", "2026FA74", "2026FA75"] if n in t)
    z2 = f.locator("tr", has_text="2026FA72").first
    pruefe("RenferTA00872" in z2.inner_text() and "Lieferung an Liechti" in z2.inner_text(), "Zeile zeigt Verpackung und Lieferanweisung")
    # 1.993.0: Spalte ZA extern in Arbeitsplan-Reihenfolge, der nächste offene markiert
    z1 = f.locator("tr", has_text="2026FA71").first
    za = z1.locator("[data-erp-za-ag]").all_inner_texts()
    pruefe(len(za) == 2 and "Härten" in za[0] and "Vernickeln" in za[1], "ZA-Arbeitsgänge der Reihe nach: %s" % za)
    nx = z1.locator("[data-erp-za-naechst]")
    pruefe(nx.count() == 1 and "Vernickeln" in nx.inner_text(), "nächster ZA markiert (Härten erledigt)")
    # 1.995.3: aktuelle Stückzahl (letzter Zählerstand) direkt vor der FA-Menge
    kopf = f.locator("thead th").all_inner_texts()
    pruefe("Stückzahl" in kopf and kopf.index("Stückzahl") + 1 == kopf.index("Menge"), "Spalte Stückzahl vor Menge: %s" % kopf[:7])
    pruefe(z1.locator("[data-erp-fa-stk]").inner_text() == "73", "Stückzahl = letzter Zählerstand 73")
    pruefe(len(nrn()) == 5, "ohne Filter alle fünf: %s" % nrn())
    f.locator("[data-erp-fa-filter='za'] input").check(); pg.wait_for_timeout(300)
    pruefe(nrn() == ["2026FA71"], "ZA extern vorhanden: %s" % nrn())
    f.locator("[data-erp-fa-filter='za'] input").uncheck(); f.locator("[data-erp-fa-filter='verp'] input").check(); pg.wait_for_timeout(300)
    pruefe(nrn() == ["2026FA72"], "Spez. Verpackung ohne Geb.HoCo, Stulpschachtel, Minigrip, Schüttgut: %s" % nrn())
    f.locator("[data-erp-fa-filter='za'] input").check(); pg.wait_for_timeout(300)
    pruefe(nrn() == [], "beide Filter zusammen: %s" % nrn())
    # 1.999.2: Stückzahl auch im Reiter Fertigung
    pg.evaluate("document.querySelector(\"[data-erp-reiter='fertigung']\").click()"); pg.wait_for_timeout(1200)
    for k in ("za", "verp"): pg.locator("#inhalt [data-erp-fa-filter='%s'] input" % k).first.uncheck()
    pg.wait_for_timeout(500)
    zf = pg.locator("#inhalt .erp-tabelle tr", has_text="2026FA71").first
    pruefe(zf.locator("[data-erp-fa-stk]").count() == 1 and zf.locator("[data-erp-fa-stk]").inner_text() == "73", "Reiter Fertigung zeigt Stückzahl 73")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
