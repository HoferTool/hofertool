# Planwand: Beim Ziehen am Zeitregler gleiten die Balken nicht mit und
# werden nicht einzeln vermessen (seit 1.971.1, Patrick 30. November 2026:
# „Zeitbereich verschieben extrem träge“). Vorher nahm planBalkenMerken die
# Lage mit dem schon neuen Beginn; kurz nach einem Aufräumen oder Verschieben
# glitt darum bei jedem Schritt jeder Balken, und jedes Messen dazwischen
# liess alle Stile neu rechnen.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
zusatz = """
(() => {
  for (let k = 0; k < 2300; k++) {
    const m = daten.machines[k % daten.machines.length];
    const d = new Date(Date.now() - (700 - Math.floor(k / daten.machines.length) * 4) * 86400000);
    daten.jobs.push({ id: 'alt' + k, job_number: '10500-' + String(k).padStart(4, '0'), machine_id: m.id,
      planned_from: iso(d), planned_days: 3, plan_status: k % 9 ? 'fertig' : 'geplant', ended_at: k % 9 ? d.toISOString() : null,
      target_quantity: 100, color: 'blau', material_bez: 'X10CrNiS18-9 rd 011 mm h8' });
  }
  for (let k = 0; k < 600; k++) daten.vacations.push({ id: 'v' + k, person: 'P' + (k % 40), zeile: 1,
    von: iso(new Date(Date.now() - (600 - k) * 86400000)), tage: 5, genehmigt: true });
})();
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox","--disable-dev-shm-usage"])
    pg = br.new_context(viewport={"width":1600,"height":1000}).new_page()
    f=[]; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript",
        body=FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", zusatz + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")))
    for u in ["**://fonts.googleapis.com/**","**://fonts.gstatic.com/**","**://esm.sh/**","**://*.supabase.co/**","**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.evaluate("location.hash='#planwand'")
    pg.wait_for_selector(".pw-tafel"); pg.wait_for_timeout(2500)
    # das Aufräumen (planNormalisieren) meldet das Gleiten an; hier gleich frisch
    pg.wait_for_timeout(300)
    erg = pg.evaluate(r"""async () => { const z = {}; const merk = (n) => { const st = new Error().stack.split("\n").slice(2, 4).map(l => l.trim().split(" ")[1]).join("<"); z[n + " " + st] = (z[n + " " + st] || 0) + 1; };
  const gb = Element.prototype.getBoundingClientRect; Element.prototype.getBoundingClientRect = function () { merk("gbcr"); return gb.call(this); };
  const gcs = window.getComputedStyle; window.getComputedStyle = function (...a) { merk("gcs"); return gcs.apply(this, a); };
  for (const [k, proto] of [["offsetWidth", HTMLElement.prototype], ["offsetHeight", HTMLElement.prototype], ["offsetLeft", HTMLElement.prototype], ["offsetTop", HTMLElement.prototype], ["clientWidth", Element.prototype], ["clientHeight", Element.prototype], ["scrollLeft", Element.prototype], ["scrollTop", Element.prototype], ["scrollWidth", Element.prototype]]) {
    const d = Object.getOwnPropertyDescriptor(proto, k); Object.defineProperty(proto, k, { configurable: true, get() { merk(k); return d.get.call(this); }, set: d.set ? function (v) { merk(k + "="); d.set.call(this, v); } : undefined }); }
  const an = Element.prototype.animate; Element.prototype.animate = function (...a) { merk("animate"); return an.apply(this, a); };
  const e = document.getElementById('pw-zeit'); const v0 = Number(e.value);
  for (let i = 1; i <= 10; i++) { e.value = v0 - i * 3; e.dispatchEvent(new Event('input', {bubbles:true})); await new Promise(r => requestAnimationFrame(() => r())); }
  let gb2 = 0, an2 = 0; for (const [k, v] of Object.entries(z)) { if (k.startsWith('gbcr')) gb2 += v; if (k.startsWith('animate')) an2 += v; } return { gbcr: gb2, animate: an2 }; }
""")
    print("10 Schritte:", erg)
    if erg["animate"] > 0: f.append("Balken gleiten beim Blättern: %d" % erg["animate"])
    if erg["gbcr"] > 40: f.append("zu viel gemessen: %d" % erg["gbcr"])
    print("Fehler:", f[:3] if f else "keine")
    br.close()
