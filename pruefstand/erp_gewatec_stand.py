# HOFER-ERP Kopf zeigt den letzten Gewatec-Abgleich (1.965.0, Wunsch Patrick
# 29. November 2026: Abgleich alle 15 Minuten bis zum Echtstart).
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
GRUND = SAAT
def lauf(p, wert):
    global SAAT
    SAAT = GRUND + "\nTEST.daten.app_config = (TEST.daten.app_config || []).concat([{ schluessel:'gewatec_abgleich', wert: JSON.stringify(%s) }]);\n" % wert
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_selector("[data-erp-held]")
    pg.wait_for_selector("[data-erp-gewatec]", timeout=8000)
    el = pg.locator("[data-erp-gewatec]")
    erg = (el.inner_text(), el.get_attribute("class"), el.get_attribute("title"))
    br.close()
    return erg
with sync_playwright() as p:
    t, k, ti = lauf(p, "{ am: new Date().toISOString(), ok: true, zahlen: { auftraege_neu: 2, lagerbuchungen: 0 } }")
    pruefe("abgeglichen" in t.lower() and "warn" not in k, "frischer Abgleich grün: %s %s" % (t, k))
    pruefe("auftraege neu 2" in ti and "lagerbuchungen" not in ti, "Zahlen im Hinweis: " + ti)
    t, k, ti = lauf(p, "{ am: new Date().toISOString(), ok: false, fehler: 'Verbindung weg' }")
    pruefe("fehler" in t.lower() and "warn" in k and "Verbindung weg" in ti, "Fehler orange: %s %s" % (t, ti))
    t, k, ti = lauf(p, "{ am: new Date(Date.now() - 2*3600000).toISOString(), ok: true, zahlen: {} }")
    pruefe("warn" in k, "über eine Stunde alt orange")
print("Fehler:", "keine" if not fehler else fehler)
