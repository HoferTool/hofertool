# Roter Balken „… Stückzahlen zu melden“ links oben unter Pad Mode
# (1.1028.0, vorher Karte „Heute noch offen“ auf der Startseite seit
# 1.186.0): Maschinen, deren laufender Auftrag heute noch keine Stückzahl
# hat. Stückzeit mahnt er nicht mehr, die Karte ist weg.
import time
from pruefstand import server_starten, FAKE, CH, PORT, tagsueber
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
# Zwei Aufträge laufen fest: m-k1 ohne Zählerstand heute, m-l1 mit
# Stand von heute. Stückzeit nur für den Auftrag auf m-l1.
K = """(() => {
  const heute = new Date(); const iso = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  daten.jobs.forEach((j) => { if (j.plan_status === "laeuft") j.plan_status = "geplant"; });
  const a = daten.jobs.find((j) => j.machine_id === "m-k1");
  const b = daten.jobs.find((j) => j.machine_id === "m-l1");
  daten.production_records = daten.production_records.filter((r) => r.machine_id !== "m-k1");
  a.plan_status = "laeuft"; b.plan_status = "laeuft";
  daten.machines.forEach((m) => { if (m.id === "m-k1" || m.id === "m-l1") m.type_id = "t1"; });
  daten.production_records.push({ id: "prh", machine_id: "m-l1", job_id: b.id, record_date: iso(heute), quantity: 5, updated_at: new Date().toISOString() });
  daten.hoco_type_data.push({ hoco_nr: b.job_number, type_id: "t1", stueckzeit_s: 42 });
  const bild = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="40" fill="#4a7"/></svg>');
  daten.app_config.push({ schluessel: "pad_mahnbilder", wert: JSON.stringify({ stueckzahl: { bild }, stueckzeit: { bild } }) });
  // m-k2 steht in einem externen Park und läuft ohne Stand und Stückzeit:
  // die Karte nennt sie trotzdem nicht (1.192.0)
  daten.machine_parks.push({ id: "p-ext", name: "Extern", is_active: true });
  const x = daten.jobs.find((j) => j.machine_id === "m-k2");
  daten.machines.forEach((m) => { if (m.id === "m-k2") { m.park_id = "p-ext"; m.type_id = "t1"; } });
  x.plan_status = "laeuft";
  daten.production_records = daten.production_records.filter((r) => r.machine_id !== "m-k2");
  // Wird an der Maschine gerüstet, mahnt nichts (1.265.0): Rüsten weg
  daten.jobs.forEach((j) => { if (j.plan_status === "ruesten") j.plan_status = "geplant"; });
  window.A = a.job_number; window.B = b.job_number;
})();
"""
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")

fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script("window.OHNE_SITZUNG = false;")
    tagsueber(pg)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(4000)
    werktag = pg.evaluate("[1,2,3,4,5].includes(new Date().getDay())")
    if pg.evaluate("!!document.querySelector('#db-heuteoffen')"): fehler.append("rote Karte steht noch auf der Startseite")
    balken = pg.locator("#stk-mahnung")
    if not werktag:
        if balken.count(): fehler.append("Balken am Wochenende")
    elif not balken.count() or not balken.is_visible():
        fehler.append("roter Balken fehlt")
    else:
        text = balken.inner_text(); print("Balken:", text)
        if text.strip() != "1 Stückzahl zu melden": fehler.append(f"Text: {text}")
        box = balken.bounding_box(); pad = pg.locator("#pad-knopf").bounding_box()
        print("Balken", box, "Pad Mode", pad)
        if not (box["x"] + box["width"] <= pad["x"] and abs(box["y"] - pad["y"]) < 4): fehler.append("Balken nicht links neben Pad Mode")
        pg.screenshot(path="/tmp/stk-mahnung.png", clip={"x": 0, "y": 0, "width": 1000, "height": 120})
        balken.click(); pg.wait_for_timeout(300)
        stk = pg.evaluate("[...document.querySelectorAll('[data-heuteoffen=stk]')].map(b => b.dataset.maschine)")
        print("Stückzahl fehlt:", stk)
        if stk != ["m-k1"]: fehler.append(f"Liste {stk}")
        pg.screenshot(path="/tmp/stk-mahnung-liste.png")
        pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(200)
        pg.screenshot(path="/tmp/stk-dunkel.png", clip={"x": 400, "y": 0, "width": 450, "height": 140})
        pg.evaluate("document.body.classList.remove('dunkel')")
        # Antippen öffnet das Pad dieser Maschine
        pg.click("[data-heuteoffen=stk][data-maschine=m-k1]"); pg.wait_for_timeout(1500)
        if not pg.evaluate("!!document.querySelector('[data-padfeld]')"): fehler.append("Pad geht nicht auf")
    fehler += f; pg.close()
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
