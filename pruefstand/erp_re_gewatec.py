# Rechnung anlegen bietet auch Gewatec-Lieferscheine an, die dort noch nicht verrechnet sind
# (1.998.0, Wunsch Patrick 1. Dezember 2026). Erfundene Daten.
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
TEST.daten.erp_belege_gewatec = [
 { gw_key:'LS1', typ:'lieferschein', nr:'2026015420', datum:'2026-11-28', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:200, einheit:'Stk', preis:3.72, preis_pro:1, betrag:744, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'4600000999', daten:{ pos:1 } },
 { gw_key:'LS2', typ:'lieferschein', nr:'2026015421', datum:'2026-11-29', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:50, einheit:'Stk', preis:3.72, preis_pro:1, betrag:186, erledigt:false, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } },
 { gw_key:'LS3', typ:'lieferschein', nr:'2026015300', datum:'2026-11-20', partner_id:'k1', partner:'Muster Antriebe AG', artikel_id:'a2', artikelcode:'X',
   text:'Teil', menge:10, einheit:'Stk', preis:3.72, preis_pro:1, betrag:37.2, erledigt:true, charge:'C9', bezug:'2026000640', ihre_nr:'', daten:{ pos:1 } }];
(TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten = { ...((TEST.daten.erp_partner.find(x => x.id === 'k1') || {}).daten || {}), sammel: false };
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
    def oeffnen():
        pg.evaluate("document.querySelector(\"[data-erp-reiter='rechnung']\").click()"); pg.wait_for_timeout(400)
        pg.click("[data-erp-aktion='re-ls']"); pg.wait_for_selector("[data-erp-gwlswahl]", timeout=10000)
    oeffnen()
    w = pg.locator("[data-erp-gwlswahl]")
    nrn = w.evaluate_all("l => l.map(e => e.dataset.erpGwlswahl)")
    pruefe(nrn == ["2026015420", "2026015421"], "offene Gewatec-LS angeboten, verrechnete nicht: %s" % nrn)
    pruefe(not w.first.locator("input").is_checked(), "Gewatec-LS nicht vorgewählt")
    n0 = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').length")
    # Hofer-LS abwählen, nur den ersten Gewatec-LS verrechnen
    for c in pg.locator("[data-erp-lswahl] input").all(): c.uncheck()
    w.first.locator("input").check()
    pg.locator(".dialog:has([data-erp-gwlswahl]) [data-erp-ja]").click(); pg.wait_for_timeout(1200)
    re_ = pg.evaluate("TEST.daten.erp_belege.filter(b => b.typ === 'rechnung').slice(%d)" % n0)
    pruefe(len(re_) == 1 and re_[0]["daten"].get("gw_ls") == ["2026015420"] and len(re_[0]["nr"]) == 10, "eine Rechnung mit Gewatec-LS-Nr.: %s" % [(r["nr"], r["daten"].get("gw_ls")) for r in re_])
    rp = pg.evaluate("TEST.daten.erp_positionen.filter(p => p.beleg_id === '%s').map(p => [p.menge, p.preis, p.artikel_id, p.daten.ls])" % (re_[0]["id"] if re_ else ""))
    pruefe(rp == [[200, 3.72, "a2", "2026015420"]], "Position mit Menge und Preis aus dem Gewatec: %s" % rp)
    pruefe("4600000999" in (re_[0]["daten"].get("ihre_nr") or "") if re_ else False, "Bestellnummer des Kunden übernommen")
    while pg.locator(".dialog [data-nein], .gf [data-nein]").count(): pg.locator(".dialog [data-nein], .gf [data-nein]").last.click(); pg.wait_for_timeout(200)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    oeffnen()
    nrn = pg.locator("[data-erp-gwlswahl]").evaluate_all("l => l.map(e => e.dataset.erpGwlswahl)")
    pruefe(nrn == ["2026015421"], "danach nur noch der andere: %s" % nrn)
    br.close()

pruefe(not PFL, "keine Fehler in der Konsole: %s" % PFL[:3])
print("Fehler:", ", ".join(fehler) if fehler else "keine")
