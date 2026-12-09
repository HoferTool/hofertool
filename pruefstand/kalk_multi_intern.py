# Multimaschinell bei allen internen Arbeitsgängen ausser „Material bereitstellen“
# (1.1152.0, Wunsch Patrick 9. Dezember 2026): je Staffel nur die Felder der Maske.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
(TEST.daten.profiles.find(x => x.id === 'u1') || {}).einstellungen = { kalkulationSehen: true };
TEST.daten.kalk_maschinen = [
  { id: 'm2', name: 'Index', sort: 2, daten: { modus: 'hand', fix: '20', var: '5', ruest: '62' } },
  { id: 'm3', name: 'Kontrolle', sort: 3, daten: { modus: 'hand', fix: '0', var: '0', ruest: '64' } },
  { id: 'm6', name: 'Waschanlage', sort: 4, daten: { modus: 'hand', fix: '0', var: '0', ruest: '40' } }];
const ag = (o) => Object.assign({ art: 'intern', te: '0', erst: '0', folge: '0', fgk: '' }, o);
TEST.daten.kalkulationen = [
  { id: 'r1', nr: '20220001', kunde: 'A', artikel: '1', geaendert_am: '2026-01-01T00:00:00Z', daten: { kopf: { kunde: 'A' }, material: {}, preis: { pe: '100', rundung: '0.01', gewinn: '30' },
    staffeln: [{ menge: '500', lose: '1' }, { menge: '2000', lose: '2' }],
    ags: [ag({ key: 'w1', bez: 'Material bereitstellen', erst: '' }), ag({ key: 'w2', bez: 'Maschine einrichten', erst: '5' }),
      ag({ key: 'w3', bez: 'Endkontrolle', masch: 'm3', erst: '0.5' }), ag({ key: 'w4', bez: 'Waschen fettfrei', masch: 'm6', erst: '1' }),
      ag({ key: 'w5', bez: 'Drehen komplett', masch: 'm2', te: '50', erst: '5', fgk: '56' })] } }];
"""
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1400, "height": 1000})
    ctx.add_init_script("localStorage.setItem('ht_session', JSON.stringify({ user: { id: 'u1' } }))")
    pg = ctx.new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE + ";\n" + SAAT))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/kalkulation'"); pg.wait_for_selector("#kalk-suche"); pg.wait_for_timeout(500)
    pg.fill("#kalk-suche", "20220001"); pg.wait_for_selector("[data-kalk='r1']"); pg.click("[data-kalk='r1']"); pg.wait_for_selector("#kalk-band")
    pg.locator("[data-kalk-reiter='ags']").click(); pg.wait_for_selector("#kalk-ags"); pg.wait_for_timeout(300)
    idx = pg.evaluate("[...document.querySelectorAll('.kalk-ag')].map(e => [e.dataset.ag, e.querySelector('.kalk-ag__bez').value])")
    nr = {b: i for i, b in idx}
    for b in ["Material bereitstellen", "Maschine einrichten", "Endkontrolle", "Waschen fettfrei", "Drehen komplett"]:
        i = nr[b]
        if pg.locator("[data-ag-auf='%s'][aria-expanded='false']" % i).count(): pg.click("[data-ag-auf='%s']" % i)
        pg.wait_for_timeout(150)
        hat = pg.locator("#kalk-ag-multi-" + i).count() == 1
        pruefe(hat == (b != "Material bereitstellen"), "%s: Haken Multimaschinell %s" % (b, "da" if hat else "fehlt"))
    def zeilen(i):
        pg.check("#kalk-ag-multi-" + i); pg.wait_for_timeout(200)
        return pg.evaluate("[...document.querySelector('.kalk-ag[data-ag=\"%s\"] .kalk-jestaffel').querySelectorAll('tr td:first-child')].map(t => t.textContent)" % i)
    z = zeilen(nr["Endkontrolle"])
    pruefe(any("Aufwand pro Einheit" in t and "CHF/100" in t for t in z) and not any("Zeit je Stück" in t or "Auslastung" in t or "Satz fix" in t or "Werkzeugkosten" in t for t in z),
           "Endkontrolle je Staffel nur die Felder der Maske, Preiseinheit 100: %s" % z)
    z = zeilen(nr["Maschine einrichten"])
    pruefe(any("Erstrüsten" in t for t in z) and not any("Zeit je Stück" in t or "Satz fix" in t or "Satz var" in t or "Werkzeug" in t for t in z),
           "Einrichten je Staffel ohne Satz fix/var, Stückzeit, Werkzeug: %s" % z)
    z = zeilen(nr["Waschen fettfrei"])
    pruefe(any("Waschchargen" in t for t in z) and not any("FGK" in t for t in z), "Waschen nur Chargen: %s" % z)
    z = zeilen(nr["Drehen komplett"])
    # 1.1154.0: ohne Folgerüsten und feste Sätze; Erstrüsten hat hier einen Wert und bleibt
    pruefe(not any("Satz fix fest" in t or "Folgerüsten" in t or "Rüstsatz fest" in t for t in z)
           and any("Erstrüsten" in t for t in z) and any("Zeit je Stück" in t for t in z),
           "Drehen je Staffel ohne Folgerüsten und feste Sätze: %s" % z)
    # Wert je Staffel rechnet: Endkontrolle Staffel 2 mehr Erstrüsten -> Preis steigt
    i = nr["Endkontrolle"]
    vorher = pg.locator("#kalk-band .kalk-band__staffel b").all_inner_texts()
    pg.fill("#kalk-ag-s1-erst-" + i, "5"); pg.wait_for_timeout(400)
    nachher = pg.locator("#kalk-band .kalk-band__staffel b").all_inner_texts()
    pruefe(vorher[0] == nachher[0] and vorher[1] != nachher[1], "Wert je Staffel rechnet nur dort: %s -> %s" % (vorher, nachher))
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
