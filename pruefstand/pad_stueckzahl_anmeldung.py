# Stückzahl nach Neuanmeldung (1.975.2, Patrick 30. November 2026: „ich
# gebe ein, und wenn ich mich auf Pad neu anmelde, ist es wieder rot“).
# Gleich nach der Anmeldung kam die Abfrage der Stände nicht durch und
# galt als „keine Stände“: Die Kachel mahnte trotz Eintrag. Jetzt fasst
# das Pad nach und mahnt nicht, solange die Stände unbekannt sind.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
K = """(() => {
  const gestern = new Date(Date.now() - 86400000).toISOString();
  daten.jobs.forEach((j) => { if (j.plan_status === "laeuft" || j.plan_status === "ruesten") j.plan_status = "geplant"; });
  const a = daten.jobs.filter((j) => j.machine_id === "m-k1")[0];
  a.plan_status = "laeuft"; a.started_at = gestern;
  daten.machines.forEach((m) => { if (m.id === "m-k1") m.type_id = "t1"; });
  daten.production_records = daten.production_records.filter((r) => r.machine_id !== "m-k1");
  window.A = a.job_number; window.AID = a.id;
})();
"""
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
fehler = []
def pruefe(was, ok):
    print(("ok   " if ok else "FALSCH ") + was)
    if not ok: fehler.append(was)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1440, "height": 900}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script("window.OHNE_SITZUNG = false;")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(2500)
    werktag = pg.evaluate("[1,2,3,4,5].includes(new Date().getDay())")
    stk = lambda: pg.locator("#pad .pad-karte2--nervt .pad-stk-zahl, #pad .pad-karte2--nervt [class*=stk]").count()
    nervt = lambda: pg.locator("#pad .pad-karte2--nervt").count()
    def oeffnen():
        pg.evaluate("location.hash = '#/'"); pg.wait_for_timeout(800)
        pg.click("[data-heuteoffen][data-maschine=m-k1]"); pg.wait_for_selector("#pad .pad-stk-zahl"); pg.wait_for_timeout(1200)
    def neu():
        pg.click("#pad [data-padzurueck]"); pg.wait_for_timeout(600)
        pg.locator("#pad .pad-kachel--maschine").filter(has_text=pg.evaluate("window.A")).first.click()
        pg.wait_for_selector("#pad .pad-stk-zahl")
    # Stückzeit da, damit nur die Stückzahl mahnen kann
    pg.evaluate("TEST.daten.hoco_type_data = (TEST.daten.hoco_type_data || []); TEST.daten.hoco_type_data.push({ hoco_nr: window.A, type_id: 't1', stueckzeit_s: 30 })")
    oeffnen()
    vorher = nervt(); print("werktag", werktag, "nervt vorher", vorher)
    if werktag: pruefe("ohne Eintrag heute: Stückzahl mahnt", vorher >= 1)
    # Eintrag von heute, dann wie nach der Anmeldung: Abfrage scheitert zweimal
    pg.evaluate("""TEST.daten.production_records.push({ id: 'pr-heute', machine_id: 'm-k1', job_id: window.AID,
      record_date: (d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))(new Date()),
      quantity: 500, created_at: new Date().toISOString(), updated_at: new Date().toISOString() })""")
    pg.evaluate("TEST.lesenStoerung = { production_records: 2 }")
    neu(); pg.wait_for_timeout(7000)
    pruefe("Abfrage zweimal gestört: nachgefasst, keine Mahnung", nervt() == vorher - 1 if werktag else nervt() == 0)
    # Ganz gestört: keine Mahnung, solange unbekannt
    pg.evaluate("TEST.lesenStoerung = { production_records: 3 }")
    neu(); pg.wait_for_timeout(7000)
    pruefe("Stände unbekannt: keine Mahnung", nervt() == vorher - 1 if werktag else nervt() == 0)
    fehler += f
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
