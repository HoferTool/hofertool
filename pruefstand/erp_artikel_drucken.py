# Artikelliste filtern und drucken (1.1281.0, Wunsch Patrick 17. Dezember 2026:
# Filter Kunde / Artikel / Artikeltyp / Nr. von – bis, Knopf Drucken mit Wahl der
# Spalten, je Person gemerkt, z. B. als Lagerbestandesliste).
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
SAAT += """
TEST.daten.erp_partner.push({ id:'k2', art:'kunde', nr:'10002', name:'Zeta GmbH', aktiv:true, daten:{} });
TEST.daten.erp_artikel.push(
  { id:'b1', art:'hofer', nr:'10010-0100', idx:'A', bezeichnung:'Welle', kunde_id:'k1', einheit:'Stk', aktiv:true, arbeitsplan:[], daten:{} },
  { id:'b2', art:'hofer', nr:'10100-0001', idx:'', bezeichnung:'Hülse lang', kunde_id:'k2', einheit:'Stk', aktiv:true, arbeitsplan:[], daten:{} },
  { id:'b3', art:'hofer', nr:'10210-0050', idx:'C', bezeichnung:'Hülse kurz', kunde_id:'k1', einheit:'Stk', aktiv:true, arbeitsplan:[], daten:{} },
  { id:'b4', art:'hofer', nr:'10300-0001', idx:'', bezeichnung:'Stift', kunde_id:'k1', einheit:'Stk', aktiv:true, arbeitsplan:[], daten:{} });
TEST.daten.erp_lager.push({ id:'lg2', lagerart:'FL', platz:'F7', bezeichnung:'' });
TEST.daten.erp_bewegungen.push({ id:'bw1', artikel_id:'b1', lager_id:'lg2', menge:1200, art:'korrektur', am:'2026-12-01T08:00:00Z' },
  { id:'bw2', artikel_id:'b3', lager_id:'lg2', menge:30, art:'korrektur', am:'2026-12-01T08:00:00Z' },
  { id:'bw3', artikel_id:'b3', lager_id:'lg1', menge:20, art:'korrektur', am:'2026-12-01T08:00:00Z' });
"""
def zeilen(pg):
    return pg.evaluate("[...document.querySelectorAll('.erp-tabelle tbody tr')].map(t => t.getAttribute('data-erp-zeile'))")
def drucken(pg):
    pg.evaluate("document.querySelectorAll('[data-erp-druckrahmen]').forEach(r => r.remove())")
    pg.click("[data-artikel-druck-los]"); pg.wait_for_timeout(500)
    return pg.evaluate("(document.querySelector('[data-erp-druckrahmen]') || {}).srcdoc || ''")
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.add_init_script("window.print = () => {}")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='artikel']")
    pg.click("[data-erp-reiter='artikel']"); pg.wait_for_timeout(600)
    pg.evaluate("TEST.erpAlle = false"); pg.click("[data-erp-artart='rohmaterial']"); pg.click("[data-erp-artart='hofer']"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-erp-art-drucken]").is_disabled(), "ohne Suche/Filter: Drucken aus")
    # Nummer von – bis zeigt die Liste auch ohne Suchbegriff
    pg.fill("[data-erp-art-filter='von']", "10010-0100"); pg.fill("[data-erp-art-filter='bis']", "10210-0050"); pg.wait_for_timeout(300)
    z = zeilen(pg)
    pruefe(set(z) == {"b1", "b2", "b3"}, "von – bis: %s" % z)
    pg.fill("[data-erp-art-filter='von']", "10100"); pg.fill("[data-erp-art-filter='bis']", "10300"); pg.wait_for_timeout(300)
    z = zeilen(pg)
    pruefe(set(z) == {"b2", "b3", "b4"}, "von – bis nur 5 Stellen: %s" % z)
    # Kunde zum Tippen (1.1282.0): Teil des Namens, dann ganzer Vorschlag
    pg.fill("[data-erp-art-filter='kunde']", "must"); pg.wait_for_timeout(300)
    z = zeilen(pg)
    pruefe(set(z) == {"b3", "b4"}, "Kunde getippt: %s" % z)
    opt = pg.evaluate("[...document.querySelectorAll('#artikel-filter-kunden option')].map(o => o.value)")
    pruefe("Muster AG (10001)" in opt, "Vorschläge: %s" % opt)
    pg.fill("[data-erp-art-filter='kunde']", "Muster AG (10001)"); pg.wait_for_timeout(300)
    z = zeilen(pg)
    pruefe(set(z) == {"b3", "b4"}, "Kunde gewählt: %s" % z)
    pg.fill("[data-erp-art-filter='bez']", "hülse"); pg.wait_for_timeout(300)
    z = zeilen(pg)
    pruefe(z == ["b3"], "Artikel (Bezeichnung): %s" % z)
    pg.click("[data-erp-art-filter-weg]"); pg.wait_for_timeout(300)
    pruefe(pg.locator("[data-erp-art-drucken]").is_disabled(), "Filter weg: Liste wieder leer")
    pg.select_option("[data-erp-art-filter='typ']", "rohmaterial"); pg.wait_for_timeout(300)
    pruefe("knopf--haupt" in pg.get_attribute("[data-erp-artart='rohmaterial']", "class"), "Artikeltyp wählt Rohmaterial")
    pg.select_option("[data-erp-art-filter='typ']", "hofer"); pg.wait_for_timeout(300)
    # Drucken: Spaltenwahl, Lagerbestand
    pg.fill("[data-erp-art-filter='von']", "10010"); pg.fill("[data-erp-art-filter='bis']", "10300"); pg.wait_for_timeout(300)
    # Lagerart als Spalte in der Liste (1.1282.0): grösste Menge zuerst
    la = pg.evaluate("Object.fromEntries([...document.querySelectorAll('.erp-tabelle tbody tr')].map(t => [t.getAttribute('data-erp-zeile'), (t.querySelector('[data-erp-lagerart]') || {}).textContent]))")
    pruefe(la.get("b1") == "FL" and la.get("b3") == "FL, RM" and la.get("b4") == "", "Spalte Lagerart: %s" % la)
    pruefe("Lagerart" in pg.evaluate("[...document.querySelectorAll('.erp-tabelle thead th')].map(t => t.textContent).join('|')"), "Kopf Lagerart")
    pg.click("[data-erp-art-drucken]"); pg.wait_for_selector("[data-artikel-druck]")
    an = pg.evaluate("[...document.querySelectorAll('[data-druck-spalte] input')].filter(i => i.checked).map(i => i.closest('[data-druck-spalte]').dataset.druckSpalte)")
    pruefe(an == ["nr", "idx", "bez", "kunde", "bestand", "platz", "lagerart"], "Standardspalten: %s" % an)
    pg.click("[data-druck-spalte='idx'] input"); pg.click("[data-druck-spalte='kunde'] input"); pg.click("[data-druck-spalte='gezaehlt'] input")
    pg.click("[data-druck-nurbestand] input")
    if os.environ.get("BILD"): pg.screenshot(path="/tmp/ad-dialog.png")
    h = drucken(pg)
    if os.environ.get("BILD"):
        open("/tmp/ad-blatt.html", "w").write(h)
        pg.set_viewport_size({"width": 390, "height": 800}); pg.wait_for_timeout(300); pg.screenshot(path="/tmp/ad-handy.png")
        pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(300); pg.screenshot(path="/tmp/ad-liste.png")
    pruefe("Lagerbestandesliste" in h and "10010-0100" in h and "10210-0050" in h and "10100-0001" not in h, "Blatt nur mit Bestand")
    pruefe("Gezählt (leer)" in h and "<th>Kunde</th>" not in h and "<th>Index</th>" not in h, "gewählte Spalten auf dem Blatt")
    pruefe("1'200" in h and "F7: 30\nA1: 20" in h and "1'250" in h, "Bestand, Plätze und Total")
    pruefe("<th>Lagerart</th>" in h and "FL\nRM" in h, "Lagerart je Platz auf eigener Zeile")
    pruefe("hbrief" not in h and "@page{size:A4 portrait" in h, "ohne Briefkopf, A4 hoch")
    # Wahl gemerkt
    pg.click("[data-erp-art-drucken]"); pg.wait_for_selector("[data-artikel-druck]")
    an = pg.evaluate("[...document.querySelectorAll('[data-druck-spalte] input')].filter(i => i.checked).map(i => i.closest('[data-druck-spalte]').dataset.druckSpalte)")
    pruefe(an == ["nr", "bez", "bestand", "platz", "lagerart", "gezaehlt"], "Spaltenwahl gemerkt: %s" % an)
    pruefe(pg.is_checked("[data-druck-nurbestand] input"), "Nur mit Bestand gemerkt")
    gesp = pg.evaluate("JSON.stringify(TEST.daten.profiles || '')")
    pruefe("artikelDruck.hofer" in gesp, "in den Einstellungen der Person gespeichert")
    pg.click("[data-artikel-druck] [data-nein]")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
