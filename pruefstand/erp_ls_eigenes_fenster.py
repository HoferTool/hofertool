# Mehrere eigene Browserfenster (1.1148.1, Patrick 9. Dezember 2026: „wenn weitere positionen hinzugefügt werden,
# erscheint das auswahlfenster nicht im vordergrund“, „muss das lieferscheinfenster im vordergrund stehen“):
# Auftrag und Lieferschein laufen je im eigenen Fenster; „Positionen hinzufügen“ geht im Lieferscheinfenster auf,
# nicht im zuerst geöffneten Auftragsfenster.
# Erfundene Daten.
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
TEST.daten.erp_lager = [{ id: 'L1', name: 'Lager 1', aktiv: true }];
TEST.daten.erp_belege.push(
  { id: 'ab2', typ: 'auftrag', nr: '2026000700', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-28', daten: { anschrift: { name: 'Muster Antriebe AG' } } },
  { id: 'fa1', typ: 'fertigung', nr: '2026FA01', partner_id: 'k1', status: 'fertig', datum: '2026-11-20', daten: {} });
TEST.daten.erp_positionen.push(
  { id: 'ap9', beleg_id: 'ab2', pos: 10, artikel_id: 'a2', menge: 500, einheit: 'Stk', preis: 3.72, termin: '2026-12-01',
    daten: { abrufe: [{ termin: '2026-12-01', menge: 300, bemerkung: 'Abruf BE-4711' }, { termin: '2026-12-15', menge: 200 }] } });
TEST.daten.erp_bewegungen = [
  { id: 'bw1', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA01', menge: 150, art: 'fertig', datum: '2026-11-20' },
  { id: 'bw2', artikel_id: 'a2', idx: 'A', lager_id: 'L1', charge: '2026FA02', menge: 400, art: 'fertig', datum: '2026-11-21' }];
TEST.daten.erp_belege.push({ id: 'ab3', typ: 'auftrag', nr: '2026000701', partner_id: 'k1', art: 'einzel', status: 'offen', datum: '2026-11-29', daten: { ihre_nr: 'BEST-999' } });
TEST.daten.erp_positionen.push({ id: 'ap10', beleg_id: 'ab3', pos: 10, artikel_id: 'a1', menge: 80, einheit: 'Stk', preis: 1, termin: '2026-12-10', daten: {} });
TEST.daten.erp_bewegungen.push({ id: 'bw3', artikel_id: 'a1', idx: 'F', lager_id: 'L1', charge: '2026FA05', menge: 90, art: 'fertig', datum: '2026-11-22' });
TEST.daten.druckauftraege = [];
(TEST.daten.erp_artikel.find(x => x.id === 'a2') || {}).daten = { ...((TEST.daten.erp_artikel.find(x => x.id === 'a2') || {}).daten || {}), gewicht: 0.012 };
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
    while pg.locator(".gf [data-nein]").count(): pg.locator(".gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    _TOP = """() => { const hs=[...document.querySelectorAll('.dialog-huelle')].filter(h=>h.offsetParent!==null||getComputedStyle(h).position==='fixed'); hs.sort((a,b)=>(+getComputedStyle(b).zIndex)-(+getComputedStyle(a).zIndex)); return hs.map(h=>[getComputedStyle(h).zIndex,(h.querySelector('h2')||{textContent:'?'}).textContent.slice(0,40)]) }"""
    pg.evaluate("TEST.eigenesFenster = true")
    ctx = pg.context
    pg.click("[data-erp-reiter='auftrag']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026000700").first.click(); pg.wait_for_timeout(800)
    def wo(sel):
        for _ in range(40):
            for q in ctx.pages[::-1]:
                try:
                    if q.locator(sel).count(): return q
                except Exception: pass
            pg.wait_for_timeout(250)
        raise Exception("nicht da: "+sel)
    au = wo("[data-erp-typ='auftrag'] [data-erp-aktion='ls']")
    pruefe(au != pg, "Auftrag im eigenen Fenster")
    au.locator("[data-erp-typ='auftrag'] [data-erp-aktion='ls']").click()
    wo("[data-erp-lspos]").locator(".dialog:has([data-erp-lspos]) [data-erp-ja]").click(); pg.wait_for_timeout(2000)
    ls = wo("[data-erp-typ='lieferschein'] [data-erp-aktion='lspos']")
    pruefe(ls not in (pg, au), "Lieferschein im eigenen Fenster")
    ls.locator("[data-erp-typ='lieferschein'] [data-erp-aktion='lspos']").click(); pg.wait_for_timeout(1500)
    q = wo("h2:has-text('Positionen zu Lieferschein')")
    pruefe(q == ls, "Auswahl im Lieferscheinfenster, nicht im Auftragsfenster")
    oben = q.evaluate("() => { const h = [...document.querySelectorAll('.dialog-huelle')].pop(); return (h.querySelector('h2') || {}).textContent || '' }")
    pruefe(oben.startswith("Positionen zu Lieferschein"), "Auswahl zuoberst: " + oben[:40])
    dlg = q.locator(".dialog:has(h2:has-text('Positionen zu Lieferschein'))")
    dlg.locator("[data-erp-lspos] input[type=checkbox]").first.check()
    dlg.locator("[data-erp-ja]").click(); pg.wait_for_timeout(2500)
    pruefe(au.locator(".dialog-huelle").count() == 1, "im Auftragsfenster nichts dazugekommen")
    pruefe(ls.locator("[data-erp-typ='lieferschein']").count() == 1 and ls.locator("h2:has-text('Positionen zu Lieferschein')").count() == 0, "Lieferschein bleibt offen, Auswahl zu")
    pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL)
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
