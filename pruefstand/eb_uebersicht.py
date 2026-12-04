# Produktion → EB bearbeiten (seit 1.1087.0): Zahlen oben, Läuft jetzt,
# Kommt bald, je Zeile Bezeichnung, wer bearbeitet hat, Zeichnungsbild,
# Filter „Nur nicht bestätigt“, Typname gleich Park nur einmal.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(was, ok):
    print(("ok   " if ok else "FEHLER ") + was)
    if not ok: fehler.append(was)
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width": 1500, "height": 950}).new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt")
    pg.evaluate("""() => {
      const D = TEST.daten;
      const m = D.machines.find(x => x.id === 'm-k1'); m.type_id = 't1';
      D.jobs = D.jobs.filter(j => j.machine_id !== 'm-k1');
      D.jobs.forEach(j => { if (j.plan_status === 'geplant') j.planned_from = '2027-06-01'; });
      const heute = new Date().toISOString().slice(0, 10);
      const bald = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
      D.jobs.push({ id: 'rH', job_number: '10000-0301', machine_id: 'm-k1', plan_status: 'laeuft', ended_at: null,
        planned_days: 3, target_quantity: 1000, planned_from: heute });
      D.jobs.push({ id: 'rB', job_number: '10000-0999', machine_id: 'm-k1', plan_status: 'geplant', ended_at: null,
        planned_days: 2, target_quantity: 500, planned_from: bald });
      D.planwand = D.jobs;
      D.hoco_type_data.push({ hoco_nr: '10000-0301', type_id: 't1', blatt_url: 'x.xlsx', stueckzeit_s: null });
      const p1 = (D.profiles || [])[0];
      D.einrichtblatt_app = [
        { id: 'eo', hoco_nr: '10000-0999', type_id: 't1', programme: {}, plaetze: {}, kopf: {}, seiten: [], gut_am: null,
          erstellt_am: '2026-01-01T00:00:00Z', geaendert_am: new Date().toISOString(), geaendert_von: p1 && p1.id },
        { id: 'eg', hoco_nr: '10000-0888', type_id: 't1', programme: {}, plaetze: {}, kopf: {}, seiten: [], gut_am: new Date().toISOString(),
          erstellt_am: '2026-01-01T00:00:00Z', geaendert_am: new Date(Date.now() - 3600e3).toISOString() }];
      D.hoco_parts = D.hoco_parts || [];
      D.hoco_parts.push({ hoco_nr: '10000-0999', bezeichnung: 'Achse lang' });
      window.__person = p1 ? (p1.full_name || '') : '';
    }""")
    pg.evaluate("location.hash='#produktion'"); pg.wait_for_timeout(1200)
    pg.click("[data-unter='produktion/richten']"); pg.wait_for_selector("[data-richten]"); pg.wait_for_timeout(1500)
    pruefe("Vier Zahlen oben", pg.locator("[data-richten-zahl]").count() == 4)
    z = lambda n: pg.inner_text(f"[data-richten-zahl='{n}'] b")
    pruefe("Nicht bestätigt = 1 (" + z("offen") + ")", z("offen") == "1")
    pruefe("Läuft ohne bestätigtes gezählt (" + z("laeuft") + ")", int(z("laeuft")) >= 1)
    pruefe("Bald ohne bestätigtes = 1 (" + z("bald") + ")", z("bald") == "1")
    pruefe("Läuft jetzt höchstens 8 mit Alle zeigen", pg.locator("[data-richten-laeuft] [data-richten-lage]").count() <= 8
           and (int(z("laeuft")) <= 8 or pg.locator("[data-richten-alle='laeuft']").count() == 1))
    l = pg.locator("[data-richten-laeuft] [data-richten-lage='10000-0301']")
    pruefe("Läuft jetzt zeigt 10000-0301 mit Nur Excel", l.count() == 1 and "Nur Excel" in l.inner_text())
    b = pg.locator("[data-richten-bald] [data-richten-lage='10000-0999']")
    pruefe("Kommt bald zeigt 10000-0999 mit Datum", b.count() == 1 and "ab " in b.inner_text() and "noch nicht bestätigt" in b.inner_text())
    pruefe("Bezeichnung in der Zeile", "Achse lang" in pg.inner_text("[data-richten-letzt='10000-0999']"))
    person = pg.evaluate("window.__person")
    pruefe("Wer bearbeitet hat: " + str(person), not person or pg.locator("[data-richten-wer='10000-0999']").count() >= 1)
    pruefe("Bild-Platz je Zeile", pg.locator("[data-richten-letzt] [data-richten-vorschau]").count() >= 2)
    pruefe("Bestätigtes Blatt in der Liste", pg.locator("[data-richten-letzt='10000-0888']").count() >= 1)
    pg.screenshot(path="/tmp/eb_uebersicht_pc.png")
    pg.click("[data-richten-nuroffen]"); pg.wait_for_timeout(500)
    pruefe("Nur nicht bestätigt blendet Bestätigtes aus", pg.locator("[data-richten-letzt='10000-0888']").count() == 0
           and pg.locator("[data-richten-letzt='10000-0999']").count() >= 1)
    pg.click("[data-richten-nuroffen]"); pg.wait_for_timeout(300)
    # Typname gleich Parkname: nur einmal
    doppelt = pg.evaluate("""() => [...document.querySelectorAll('[data-richten-park]')].filter(p => {
      const a = p.querySelector('.ri-park__name'), t = p.querySelectorAll('.ri-typ__name');
      return t.length === 1 && a && t[0].textContent.trim().toLowerCase() === a.textContent.trim().toLowerCase(); }).length""")
    pruefe("Kein doppelter Name", doppelt == 0)
    # Kein seitliches Rollen
    for w, h, n in [(390, 844, "handy"), (820, 1180, "ipad")]:
        pg.set_viewport_size({"width": w, "height": h}); pg.wait_for_timeout(500)
        breit = pg.evaluate("document.documentElement.scrollWidth")
        pruefe(f"{n}: kein seitliches Rollen ({breit})", breit <= w + 1)
        pg.screenshot(path=f"/tmp/eb_uebersicht_{n}.png", full_page=False)
    pg.set_viewport_size({"width": 1500, "height": 950})
    pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(300)
    pg.screenshot(path="/tmp/eb_uebersicht_dunkel.png")
    br.close()
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
