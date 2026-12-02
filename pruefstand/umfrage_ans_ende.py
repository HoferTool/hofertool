# 1.1015.0: leere Umfrage-Karte rutscht auf der Startseite ans Ende, offene steht oben;
# beide Spalten enden gleich hoch
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
OFFEN = """TEST.daten.umfragen = [{ id: "u-1", titel: "Ausflug?", mehrfach: false, offen: true, erstellt_am: "2026-11-17T10:00:00Z",
  umfrage_vorschlaege: [{ id: "v-1", umfrage_id: "u-1", text: "A", sort: 0 },{ id: "v-2", umfrage_id: "u-1", text: "B", sort: 1 }], umfrage_stimmen: [] }];"""
ZU = """TEST.daten.umfragen = [];"""
fehler = []
def pruefe(n, ok):
    print(("ok   " if ok else "FALSCH ") + n)
    if not ok: fehler.append(n)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox"])
    for name, dazu in [("zu", ZU), ("offen", OFFEN)]:
        pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
        pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER " + str(e)[:150]))
        pg.route("**/cdn.jsdelivr.net/**", (lambda d: (lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + d)))(dazu))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(900)
        pg.evaluate("document.documentElement.classList.add('neues-menue'); location.hash = '#/material'")
        pg.wait_for_timeout(500); pg.evaluate("location.hash = '#/dashboard'"); pg.wait_for_timeout(1500)
        info = pg.evaluate("""[...document.querySelectorAll('.sn2-spalten > .sn2-zelle')].filter(z=>z.offsetHeight).map(z => { const b = z.getBoundingClientRect(); const h = z.querySelector('h2'); return [h ? h.textContent.trim().slice(0,20) : '?', z.style.gridColumn, Math.round(b.top), Math.round(b.bottom)]; })""")
        for i in info: print(name, i)
        umf = [i for i in info if i[0].startswith("Umfrage")]
        andere = [i for i in info if not i[0].startswith("Umfrage")]
        if name == "zu":
            sp = [i for i in info if i[1] == umf[0][1]]
            pruefe("leere Umfrage unten in ihrer Spalte", umf and max(i[3] for i in sp) == umf[0][3])
        else:
            pruefe("offene Umfrage oben", umf and umf[0][2] == min(i[2] for i in info))
        pg.screenshot(path=f"/tmp/start_{name}.png", full_page=True)
print("Fehler:", fehler or "keine")
