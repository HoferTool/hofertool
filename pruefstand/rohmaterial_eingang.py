# Rohmaterial-Eingang ohne Lagerbuchung (1.1221.0, Patrick 13. Dezember 2026: „button um rohmaterial
# eingänge zu machen … in der planwand im auftrag, bei den rohmaterial daten … datum menge und ls nummer“,
# „auch im erp in der bestellung“). Planwand: Knopf beim Material, Bestell-Nr. aus „Menge vorhanden oder
# bestellt“, Eingang landet an der Bestellposition (daten.eingaenge_rm). ERP: Knopf in der Bestellung,
# Eingang steht im Lieferplan unter Lieferungen und zählt bei Offen. Erfundene Daten.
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
TEST.daten.erp_artikel.push({ id: 'rma', art: 'rohmaterial', nr: 'RM-1', bezeichnung: 'X14CrMoS17 rd 033 mm h9', einheit: 'kg', aktiv: true, daten: {} });
TEST.daten.erp_belege.push({ id: 'rmb', typ: 'bestellung', nr: '2026009999', partner_id: 'l1', status: 'offen', datum: '2026-12-01', daten: {} });
TEST.daten.erp_positionen.push({ id: 'rmp', beleg_id: 'rmb', pos: 10, artikel_id: 'rma', text: 'X14CrMoS17 rd 033 mm h9', menge: 900, einheit: 'kg', preis: 3,
  daten: { pe: 1, lieferungen_gw: [{ nr: '77', datum: '2026-12-02', menge: 100, gw: 1 }] } });
// Server-Funktionen aus sql/rohmaterial-eingang.sql nachgebildet
TEST.rpc.rm_bestellung = ({ p_nr }) => { const b = TEST.daten.erp_belege.find(x => x.typ === 'bestellung' && x.nr === p_nr);
  if (!b) return [];
  return TEST.daten.erp_positionen.filter(p => p.beleg_id === b.id).map(p => ({ beleg_id: b.id, nr: b.nr, lieferant: 'Notz Metall', id: p.id, pos: p.pos,
    text: p.text || '', menge: p.menge, einheit: p.einheit, eingaenge: (p.daten || {}).eingaenge_rm || [], gewatec: (p.daten || {}).lieferungen_gw || [], erledigt: !!(p.daten || {}).erledigt_unter, unter: !!(p.daten || {}).erledigt_unter })); };
TEST.rpc.rm_eingang_buchen = ({ p_pos, p_datum, p_menge, p_ls }) => { const p = TEST.daten.erp_positionen.find(x => x.id === p_pos);
  const e = { k: 'k' + Math.random(), datum: p_datum, menge: p_menge, ls: p_ls, von: 'Test', am: new Date().toISOString() };
  p.daten = { ...(p.daten || {}), eingaenge_rm: [...((p.daten || {}).eingaenge_rm || []), e] }; return e; };
TEST.rpc.rm_pos_abschliessen = ({ p_pos }) => { const p = TEST.daten.erp_positionen.find(x => x.id === p_pos);
  p.daten = { ...(p.daten || {}), erledigt_unter: { am: new Date().toISOString(), von: 'Test' } };
  const b = TEST.daten.erp_belege.find(x => x.id === p.beleg_id); b.status = 'abgeschlossen'; return true; };
TEST.rpc.rm_eingang_loeschen = ({ p_pos, p_k }) => { const p = TEST.daten.erp_positionen.find(x => x.id === p_pos);
  p.daten.eingaenge_rm = p.daten.eingaenge_rm.filter(e => e.k !== p_k); return true; };
"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1600, "height": 950}).new_page()
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and PFL.append(m.text[:300])); pg.on("pageerror", lambda e: PFL.append(str(e)[:200]))
    body = FAKE + ";\n(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { erpSehen: true, kalkulationSehen: true };\n" + SAAT
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**", "https://probe.invalid/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    # --- Planwand ---
    pg.evaluate("""() => TEST.daten.planwand.forEach(j => { if (!j.abruf_info) j.abruf_info = 'je 100'; })""")
    pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(900)
    jid = pg.evaluate("""() => { const ids = new Map(TEST.daten.planwand.map(j => [j.id, j]));
      const b = [...document.querySelectorAll('.pw-balken[data-auftrag]')].find(b => { const j = ids.get(b.dataset.auftrag);
        const r = b.getBoundingClientRect(); return j && j.plan_status === 'geplant' && r.width > 30 && r.left > 0 && r.right < innerWidth; });
      if (!b) return null; const j = ids.get(b.dataset.auftrag); j.material_menge = '900 kg · Notz 2026009999'; j.material_bez = 'X14CrMoS17 rd 033 mm h9';
      return b.dataset.auftrag; }""")
    pruefe(bool(jid), "geplanter Auftrag gefunden")
    el = pg.locator(f".pw-balken[data-auftrag='{jid}']").first
    el.click(); pg.wait_for_timeout(80); el.click(); pg.wait_for_timeout(1000)
    pruefe(pg.locator("#pl-rm-eingang").count() == 1, "Knopf Rohmaterial-Eingang im Auftrag")
    pg.click("#pl-rm-eingang"); pg.wait_for_selector("#rm-eingang"); pg.wait_for_timeout(500)
    pruefe(pg.input_value("#rm-nr") == "2026009999", "Bestell-Nr. aus dem Material übernommen")
    pruefe("Notz Metall" in pg.inner_text("#rm-lieferant"), "Lieferant angezeigt")
    pruefe(pg.inner_text("#rm-bisher").strip() == "100", "bisher eingegangen 100 (Gewatec): " + pg.inner_text("#rm-bisher"))
    pg.fill("#rm-datum", "2026-12-12"); pg.fill("#rm-menge", "300"); pg.fill("#rm-ls", "LS-4711")
    pg.click("#rm-buchen"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-unterlieferung]").count() == 1, "fragt bei Unterlieferung nach dem Rest")
    pg.click("[data-unter-teil]"); pg.wait_for_timeout(700)
    e = pg.evaluate("TEST.daten.erp_positionen.find(x => x.id === 'rmp').daten.eingaenge_rm")
    pruefe(e and len(e) == 1 and e[0]["menge"] == 300 and e[0]["ls"] == "LS-4711" and e[0]["datum"] == "2026-12-12", "Eingang an der Bestellposition: %s" % e)
    pruefe(pg.inner_text("#rm-bisher").strip() == "400", "danach eingegangen 400")
    pruefe(pg.locator("#rm-liste tr").count() == 2, "Liste mit zwei Eingängen")
    pruefe(pg.evaluate("TEST.protokoll.filter(x => x.tabelle === 'erp_bewegungen' || (x.art !== 'rpc' && /erp_bewegungen/.test(JSON.stringify(x)))).length") == 0, "keine Lagerbuchung")
    pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(300)
    sw = pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('#rm-eingang').getBoundingClientRect().right <= innerWidth + 1")
    pruefe(sw, "Fenster passt aufs Handy")
    pg.screenshot(path="/tmp/rm-handy.png")
    pg.set_viewport_size({"width": 1440, "height": 900})
    pg.click("#rm-eingang button:has-text('Schliessen')"); pg.wait_for_timeout(200)
    # --- ERP: Bestellung ---
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026009999"); pg.wait_for_timeout(500)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026009999").first.click(); pg.wait_for_timeout(800)
    k = pg.locator("[data-erp-aktion='rm-eingang']")
    pruefe(k.count() >= 1, "Knopf Rohmaterial-Eingang in der Bestellung")
    pruefe(pg.locator("[data-erp-aktion='we']").count() == 0, "kein Knopf Wareneingang (Lager) bei Rohmaterial")
    k.first.click(); pg.wait_for_selector("#rm-eingang"); pg.wait_for_timeout(500)
    pruefe(pg.input_value("#rm-nr") == "2026009999", "Bestell-Nr. vorgegeben")
    # Die Seite ist neu geladen, die Testdaten wieder wie am Anfang
    pg.fill("#rm-datum", "2026-12-12"); pg.fill("#rm-menge", "300"); pg.fill("#rm-ls", "LS-4711"); pg.click("#rm-buchen"); pg.wait_for_timeout(400)
    pg.click("[data-unter-teil]"); pg.wait_for_timeout(700)
    pg.fill("#rm-menge", "50"); pg.fill("#rm-ls", "LS-4712"); pg.press("#rm-ls", "Enter"); pg.wait_for_timeout(400)
    pg.click("[data-unter-teil]"); pg.wait_for_timeout(700)
    pruefe(pg.inner_text("#rm-bisher").strip() == "450", "danach eingegangen 450")
    # löschen fragt einmal
    pg.locator("#rm-liste tr[data-rm-eingang]:not([data-rm-eingang='']) button").last.click(); pg.wait_for_timeout(300)
    pg.locator(".dialog button:has-text('Löschen')").last.click(); pg.wait_for_timeout(700)
    pruefe(pg.inner_text("#rm-bisher").strip() == "400", "gelöscht, wieder 400")
    pg.click("#rm-eingang button:has-text('Schliessen')"); pg.wait_for_timeout(1500)
    pg.locator("[data-erp-typ='bestellung'] [data-erp-zeile]").first.click(); pg.wait_for_timeout(800)
    pg.wait_for_selector("[data-erp-lp]", timeout=8000)
    lp = pg.locator("[data-erp-lp]").first
    pruefe(lp.locator("[data-erp-lp-lief='rohmaterial']").count() == 1, "Eingang im Lieferplan unter Lieferungen")
    pruefe(lp.locator("[data-erp-lp-ls='LS-4711']").count() == 1, "LS-Nr. bei der Lieferung")
    pruefe(lp.locator("[data-erp-lp-lieferungen]").inner_text().strip() == "400", "Lieferungen 400: " + lp.locator("[data-erp-lp-lieferungen]").inner_text())
    pruefe(lp.locator("[data-erp-lp-offen]").inner_text().strip() == "500", "Offen 500: " + lp.locator("[data-erp-lp-offen]").inner_text())
    pg.screenshot(path="/tmp/rm-erp.png")
    # Abschliessen mit Unterlieferung (1.1270.0): 100 von 500, Rest erledigt
    pg.goto(f"http://127.0.0.1:{PORT}/erp/index.html#/erp", wait_until="domcontentloaded"); pg.wait_for_timeout(1500)
    for _ in range(4):
        if pg.locator(".dialog-huelle").count() == 0: break
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(400)
    pg.locator("#inhalt input[type=search]").first.fill("2026009999"); pg.wait_for_timeout(500)
    pg.locator("#inhalt .erp-tabelle tbody tr", has_text="2026009999").first.click(); pg.wait_for_timeout(800)
    pg.locator("[data-erp-aktion='rm-eingang']").first.click()
    pg.fill("#rm-datum", "2026-12-12"); pg.fill("#rm-menge", "100"); pg.fill("#rm-ls", "LS-4713"); pg.click("#rm-buchen"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-unterlieferung]").count() == 1, "fragt bei 100 von 500")
    pg.click("[data-unter-ab]"); pg.wait_for_timeout(900)
    pd = pg.evaluate("TEST.daten.erp_positionen.find(x => x.id === 'rmp').daten")
    pruefe(bool(pd.get("erledigt_unter")) and any(e["ls"] == "LS-4713" for e in pd.get("eingaenge_rm") or []), "gebucht und mit Unterlieferung abgeschlossen")
    pruefe("Unterlieferung" in pg.inner_text("#rm-pos-info"), "Fenster zeigt: abgeschlossen mit Unterlieferung")
    # Voll eingegangen: keine Frage mehr
    pg.fill("#rm-menge", "10"); pg.fill("#rm-ls", "LS-4714"); pg.click("#rm-buchen"); pg.wait_for_timeout(600)
    pruefe(pg.locator("[data-unterlieferung]").count() == 0, "erledigte Position fragt nicht mehr")
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
