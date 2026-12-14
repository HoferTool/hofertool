# Plus einen Tag vor, Minus einen Tag zurück in jedem Datumsfeld, auch
# Ziffernblock; leeres Datumsfeld zählt ab heute (1.1234.0, Patrick 14. Dezember 2026).
import os, datetime; os.chdir(os.path.dirname(os.path.abspath(__file__)))
exec(open("erp_test.py").read().split("def oben(pg)")[0])
heute = datetime.date.today()
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("""() => { const d = document.createElement('div'); d.id = 'probe';
      d.innerHTML = '<input type=date id=d1 value=2026-12-31><input type=date id=d2><input type=date id=d3><input id=t1 value=17.11.26>';
      document.body.appendChild(d); }""")
    def wert(s): return pg.eval_on_selector(s, "e => e.value")
    pg.focus("#d1"); pg.keyboard.press("+")
    pruefe(wert("#d1") == "2027-01-01", "Plus: " + wert("#d1"))
    pg.keyboard.press("NumpadSubtract"); pg.keyboard.press("NumpadSubtract")
    pruefe(wert("#d1") == "2026-12-30", "Ziffernblock Minus: " + wert("#d1"))
    pg.keyboard.press("NumpadAdd")
    pruefe(wert("#d1") == "2026-12-31", "Ziffernblock Plus: " + wert("#d1"))
    pg.focus("#d2"); pg.keyboard.press("+")
    pruefe(wert("#d2") == (heute + datetime.timedelta(1)).isoformat(), "Leer + = morgen: " + wert("#d2"))
    pg.focus("#d3"); pg.keyboard.press("-")
    pruefe(wert("#d3") == (heute - datetime.timedelta(1)).isoformat(), "Leer - = gestern: " + wert("#d3"))
    pg.focus("#t1"); pg.keyboard.press("End"); pg.keyboard.press("+")
    pruefe(wert("#t1") == "18.11.26", "Textfeld Plus: " + wert("#t1"))
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
