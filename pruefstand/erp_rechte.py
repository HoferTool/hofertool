# HOFER-ERP: Benutzergruppen mit Lesen und Schreiben (1.969.0, Wunsch Patrick
# 29. November 2026). Nur Patrick sieht die Einstellung; eine Person in einer
# Gruppe sieht nur deren Bereiche, „Lesen“ zeigt den Hinweis und kein „Neu“.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
PATRICK = "38ab42d6-da0b-48bc-a71a-8fe305843aa4"
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)
ERP = """
TEST.daten.erp_partner = []; TEST.daten.erp_bedingungen = []; TEST.daten.erp_lager = []; TEST.daten.erp_artikel = [];
TEST.daten.erp_belege = []; TEST.daten.erp_positionen = []; TEST.daten.erp_bewegungen = [];
TEST.daten.kalkulationen = []; TEST.daten.kalk_maschinen = [];
"""
def start(p, body, adresse="index.html#dashboard"):
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/{adresse}", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    return br, pg, f
def einstellungen(pg, reiter):
    pg.locator("#kopf-einstellungen").click(); pg.wait_for_timeout(600)
    pg.locator(f"[data-einst='{reiter}']").click(); pg.wait_for_timeout(400)

with sync_playwright() as p:
    # 1. Patrick legt eine Gruppe an und teilt Ramona zu
    body = FAKE.replace('"u1"', '"%s"' % PATRICK).replace("'u1'", "'%s'" % PATRICK) + ERP
    br, pg, f = start(p, body)
    einstellungen(pg, "erprechte")
    pg.click("[data-erp-gruppe-neu]"); pg.wait_for_selector(".dialog-huelle input")
    pg.locator(".dialog-huelle input").last.fill("Büro"); pg.locator(".dialog-huelle [data-ja]").last.click()
    pg.wait_for_selector("[data-erp-gruppe]")
    gid = pg.get_attribute("[data-erp-gruppe]", "data-erp-gruppe")
    pg.select_option(f"[data-erp-recht='{gid}:auftrag']", "lesen"); pg.wait_for_timeout(400)
    pg.select_option(f"[data-erp-recht='{gid}:rechnung']", "schreiben"); pg.wait_for_timeout(400)
    gr = pg.evaluate("JSON.parse((TEST.daten.app_config || []).find(z => z.schluessel === 'erp_gruppen').wert)")
    pruefe(gr[0]["name"] == "Büro" and gr[0]["rechte"] == {"auftrag": "lesen", "rechnung": "schreiben"}, "Gruppe gespeichert: %s" % gr)
    pruefe(pg.locator(f"[data-erp-recht='{gid}:gewatec'] option[value='schreiben']").count() == 0, "Gewatec nur lesen")
    einstellungen(pg, "nutzer") if pg.locator(".dialog--einstellungen").count() == 0 else pg.click("[data-einst='nutzer']")
    pg.wait_for_selector("[data-bearbeiten='u2']"); pg.click("[data-bearbeiten='u2']"); pg.wait_for_selector("[data-erp-rechte='u2']")
    pg.click("[data-erp-zugang='u2']"); pg.wait_for_selector("[data-erp-gruppe-wahl='u2']")
    pg.select_option("[data-erp-gruppe-wahl='u2']", gid); pg.wait_for_timeout(500)
    e = pg.evaluate("TEST.daten.profiles.find(u => u.id === 'u2').einstellungen")
    pruefe(e.get("erpSehen") is True and e.get("erpGruppe") == gid and e.get("kalkulationSehen") is False, "Ramona in Gruppe: %s" % e)
    pruefe("Aufträge: lesen" in pg.inner_text("[data-erp-gruppe-rechte]"), "Fenster zeigt Rechte der Gruppe")
    breite = pg.evaluate("() => document.querySelector('.nutzerfenster').getBoundingClientRect().width")
    pruefe(breite <= 1440, "Fenster nicht breiter als der Bildschirm")
    pruefe(not f, "keine Fehler: %s" % f)
    br.close()

    # 2. Ein anderer Admin sieht die Einstellung nicht
    br, pg, f = start(p, FAKE + ERP)
    einstellungen(pg, "nutzer")
    pruefe(pg.locator("[data-einst='erprechte']").count() == 0, "anderer Admin: kein Reiter ERP-Rechte")
    pg.click("[data-bearbeiten='u2']"); pg.wait_for_selector(".nutzerfenster")
    pruefe(pg.locator("[data-erp-rechte]").count() == 0, "anderer Admin: kein ERP-Feld im Nutzerfenster")
    br.close()

    # 3. Mitarbeiter in der Gruppe: nur Aufträge (lesen) und Rechnungen (schreiben)
    gruppe = json.dumps([{"id": "g1", "name": "Büro", "rechte": {"auftrag": "lesen", "rechnung": "schreiben"}}])
    body = FAKE + ERP + """
(function () { const u = TEST.daten.profiles.find(x => x.id === 'u1'); u.role = 'mitarbeiter'; u.einstellungen = { erpSehen: true, erpGruppe: 'g1' }; })();
TEST.daten.app_config = (TEST.daten.app_config || []).concat([{ schluessel: 'erp_gruppen', wert: %s }]);
""" % json.dumps(gruppe)
    br, pg, f = start(p, body, "index.html#/erp")
    pg.wait_for_selector("[data-erp-reiter]", timeout=8000); pg.wait_for_timeout(600)
    reiter = pg.eval_on_selector_all("[data-erp-reiter]", "l => l.map(x => x.dataset.erpReiter)")
    pruefe(reiter == ["auftrag", "rechnung"], "nur freie Reiter: %s" % reiter)
    pruefe(pg.locator("[data-erp-nurlesen]").count() == 1 and pg.locator("[data-erp-neu]").count() == 0, "Aufträge: Nur lesen, kein Neu")
    pruefe(pg.locator("[data-erp-gewatec]").count() == 0, "kein Gewatec ohne Bereich")
    pg.click("[data-erp-reiter='rechnung']"); pg.wait_for_timeout(400)
    pruefe(pg.locator("[data-erp-nurlesen]").count() == 0, "Rechnungen: schreiben ohne Hinweis")
    pruefe(not f, "keine Fehler: %s" % f)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
