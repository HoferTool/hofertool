# Geburtstage nur einmal (1.1282.1): Gibt es eine Person zusätzlich als
# Person ohne Login (Tabelle people), mit gleichem Namen oder als längerer
# Doppelname mit gleichem Datum, steht sie auf der Startseite nur einmal.
# Eine andere Person ohne Login bleibt stehen.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
ZUSATZ = """
daten.profiles[1].full_name = 'Erika Probe';
daten.profiles[1].geburtstag = '1990-06-10';
daten.profiles[2].full_name = 'Anna Muster-Beispiel';
daten.profiles[2].geburtstag = '1970-02-11';
daten.people = [
  { id: 'p1', name: 'Erika Probe', geburtstag: '1990-06-10' },
  { id: 'p2', name: 'Anna Muster', geburtstag: '1970-02-11' },
  { id: 'p3', name: 'Max Probe', geburtstag: '1975-08-01' },
];
"""
f = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width":1600,"height":1000}).new_page()
    pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    body = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
                        ZUSATZ + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**","**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#db-geburtstage .karte", timeout=15000); pg.wait_for_timeout(1500)
    text = pg.inner_text("#db-geburtstage")
    print(text.replace("\n", " | ")[:400])
    if text.count("Erika") != 1: f.append("Erika nicht genau einmal")
    if text.count("Anna") != 1: f.append("Anna nicht genau einmal")
    if "Muster-Beispiel" not in text: f.append("Profilname fehlt")
    if text.count("Max Probe") != 1: f.append("Person ohne Login fehlt")
    print("Fehler:", f[:4] if f else "keine")
    br.close()
