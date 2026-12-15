# Andere Nutzer (111.85.0): Gerätekonten stehen bei der Anmeldung unten
# unter „Andere Nutzer“, der Admin setzt das Häkchen in Einstellungen →
# Nutzer, und Passwort und PIN ändert nur noch ein Admin.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
K = """daten.login_kacheln = window.OHNE_SPALTE ? [
  { email: 'andrea@hoferco.ch', full_name: 'Andrea Meier', role: 'kurzdreher' },
  { email: 'planwand@hoferco.ch', full_name: 'Planwand', role: 'planwand', ohne_passwort: true },
  { email: 'marco@hoferco.ch', full_name: 'Marco Steiner', role: 'langdreher' }] : [
  { email: 'andrea@hoferco.ch', full_name: 'Andrea Meier', role: 'kurzdreher', andere_nutzer: false },
  { email: 'planwand@hoferco.ch', full_name: 'Planwand', role: 'planwand', andere_nutzer: true },
  { email: 'paeckli@hoferco.ch', full_name: 'Päckli Pad', role: 'mitarbeiter', andere_nutzer: true },
  { email: 'chef@hoferco.ch', full_name: 'Chef Planwand', role: 'planwand', andere_nutzer: false },
  { email: 'marco@hoferco.ch', full_name: 'Marco Steiner', role: 'langdreher', andere_nutzer: false }];
if (window.NICHT_ADMIN) daten.profiles[0].role = 'langdreher';
if (window.PLANWAND) daten.profiles[0].role = 'planwand';
daten.profiles[1].andere_nutzer = false;
daten.profiles[2].geburtstag = '1990-05-17';
TEST.rpc.nutzer_status = () => [
  { user_id: 'u1', zuletzt_online: new Date().toISOString(), letzte_anmeldung: new Date(Date.now() - 3 * 3600000).toISOString() },
  { user_id: 'u2', zuletzt_online: new Date(Date.now() - 26 * 3600000).toISOString(), letzte_anmeldung: null },
  { user_id: 'u3', zuletzt_online: null, letzte_anmeldung: '2026-09-01T08:00:00Z' }];
TEST.rpc.ich_bin_da = () => null;
"""
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")

def seite(br, sitzung, vorher="", breite=1440, hoehe=900):
    pg = br.new_context(viewport={"width": breite, "height": hoehe}).new_page()
    f = []; pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script("window.OHNE_SITZUNG = " + ("false" if sitzung else "true") + ";" + vorher)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded"); pg.wait_for_timeout(2300)
    return pg, f

NAMEN = "[...document.querySelectorAll('#lg-auswahl .login__kachel-name')].map(e => e.textContent)"
fehler = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])

    # 1. Kachelwand: Leute zuerst, Gerätekonten hinter „Andere Nutzer“
    pg, f = seite(br, False)
    leute = pg.evaluate(NAMEN); print("Personen:", leute)
    if leute != ["Andrea Meier", "Chef Planwand", "Marco Steiner"]: fehler.append("falsche Personen-Kacheln")
    knopf = pg.locator("#lg-andere")
    print("Knopf:", knopf.text_content() if knopf.count() else None)
    if not knopf.count() or knopf.text_content() != "Andere Nutzer": fehler.append("Knopf Andere Nutzer fehlt")
    pg.screenshot(path="/tmp/an-personen.png")
    knopf.click(); pg.wait_for_timeout(500)
    andere = pg.evaluate(NAMEN); print("Andere:", andere)
    if andere != ["Päckli Pad", "Planwand"]: fehler.append("falsche andere Kacheln")
    if pg.locator("#lg-andere").text_content() != "Personen": fehler.append("Knopf zurück heisst falsch")
    pg.screenshot(path="/tmp/an-andere.png")
    # Gerätekonto mit Passwort wählen und mit „anderes Konto“ zurück: wieder die anderen
    pg.locator(".login__kachel", has_text="Päckli Pad").click(); pg.wait_for_timeout(1300)
    print("Anmeldefeld:", pg.evaluate("document.querySelector('.login__name') && document.querySelector('.login__name').textContent"))
    pg.locator("#lg-anderes").click(); pg.wait_for_timeout(1000)
    zurueck = pg.evaluate(NAMEN); print("nach anderes Konto:", zurueck)
    if zurueck != andere: fehler.append("nach anderes Konto falsche Gruppe")
    pg.locator("#lg-andere").click(); pg.wait_for_timeout(500)
    if pg.evaluate(NAMEN) != leute: fehler.append("zurück zu den Personen klappt nicht")
    fehler += f; pg.close()

    # 2. Ohne SQL (Kacheln ohne Spalte): Planwand-Konten gelten als andere
    pg, f = seite(br, False, "window.OHNE_SPALTE = true;")
    print("ohne SQL Personen:", pg.evaluate(NAMEN))
    if pg.evaluate(NAMEN) != ["Andrea Meier", "Marco Steiner"]: fehler.append("Rückfall ohne SQL falsch")
    pg.locator("#lg-andere").click(); pg.wait_for_timeout(500)
    if pg.evaluate(NAMEN) != ["Planwand"]: fehler.append("Rückfall: Planwand fehlt bei andere")
    fehler += f; pg.close()

    # 3. Admin: Häkchen in Einstellungen → Nutzer
    pg, f = seite(br, True)
    pg.evaluate("document.getElementById('kopf-einstellungen').click()"); pg.wait_for_timeout(1200)
    pg.locator("[data-einst='nutzer']").click(); pg.wait_for_timeout(1200)
    zeilen = pg.evaluate("Object.fromEntries([...document.querySelectorAll('[data-nutzer]')].map(z => [z.dataset.nutzer, z.querySelector('.nutzerzeile__infos').innerText.replace(/\\n/g, ' | ')]))")
    for k, v in zeilen.items(): print("Mitte", k, ":", v)
    if "jetzt online" not in zeilen["u1"] or "17. Mai" not in zeilen["u3"] or "noch nie" not in zeilen["u3"]: fehler.append("Mitte der Zeile falsch")
    da = pg.evaluate("TEST.protokoll.filter(x => x.art === 'rpc' && x.name === 'ich_bin_da').length")
    print("Lebenszeichen gesendet:", da)
    if da < 1: fehler.append("kein Lebenszeichen")
    pg.click("[data-bearbeiten='u2']"); pg.wait_for_selector(".nutzerfenster")
    print("Häkchen:", pg.evaluate("[...document.querySelectorAll('[data-andere]')].map(k => k.dataset.andere + ':' + k.checked)"))
    pg.locator("[data-andere='u2']").click(); pg.wait_for_timeout(800)
    upd = pg.evaluate("[TEST.daten.profiles.find(u => u.id === 'u2').andere_nutzer, document.querySelector(\"[data-andere='u2']\").checked]")
    print("gespeichert, angezeigt:", upd)
    if upd != [True, True]: fehler.append("Häkchen speichert nicht")
    # Häkchen „Materialplatz bearbeiten“ (1.5.0)
    pg.locator("[data-matplatz='u2']").click(); pg.wait_for_timeout(800)
    mp = pg.evaluate("[TEST.daten.profiles.find(u => u.id === 'u2').darf_materialplatz, document.querySelector(\"[data-matplatz='u2']\").checked]")
    print("Materialplatz gespeichert, angezeigt:", mp)
    if mp != [True, True]: fehler.append("Häkchen Materialplatz speichert nicht")
    pg.locator(".nutzerfenster").screenshot(path="/tmp/an-fenster.png")
    pg.locator(".nutzerfenster [data-zu]").click(); pg.wait_for_timeout(800)
    print("Liste u2:", pg.inner_text("[data-nutzer='u2']").replace("\n", " / "))
    if "Andere Nutzer" not in pg.inner_text("[data-nutzer='u2']"): fehler.append("Liste zeigt Andere Nutzer nicht")
    pg.locator("#benutzerliste").screenshot(path="/tmp/an-einstellungen.png")
    pg.locator("[data-einst='allgemein']").click(); pg.wait_for_timeout(800)
    print("Admin sieht Passwort/PIN:", pg.locator("#np").count(), pg.locator("#mk-pin").count())
    if not pg.locator("#np").count(): fehler.append("Admin sieht eigenes Passwort nicht")
    fehler += f; pg.close()

    # Handy: Karte mit Zeile „Andere Nutzer“
    pg, f = seite(br, True, "", 390, 844)
    pg.evaluate("document.getElementById('kopf-einstellungen').click()"); pg.wait_for_timeout(1200)
    pg.locator("[data-einst='nutzer']").click(); pg.wait_for_timeout(1200)
    breit = pg.evaluate("document.documentElement.scrollWidth")
    print("Handy Breite:", breit)
    if breit > 391: fehler.append("Handy rollt seitlich")
    pg.locator("#benutzerliste").screenshot(path="/tmp/an-handy.png")
    pg.click("[data-bearbeiten='u2']"); pg.wait_for_selector(".nutzerfenster"); pg.wait_for_timeout(300)
    pg.screenshot(path="/tmp/an-handy-fenster.png")
    if pg.evaluate("document.querySelector('.nutzerfenster').scrollWidth > document.querySelector('.nutzerfenster').clientWidth + 1"): fehler.append("Fenster am Handy zu breit")
    fehler += f; pg.close()

    # 4. Kein Admin: seit 1.2.0 eigenes Passwort und eigene PIN, „merken“ bleibt
    pg, f = seite(br, True, "window.NICHT_ADMIN = true;")
    pg.evaluate("document.getElementById('kopf-einstellungen').click()"); pg.wait_for_timeout(1200)
    da = pg.evaluate("[!!document.getElementById('np'), !!document.getElementById('mk-pin'), !!document.getElementById('mk-merken')]")
    text = pg.evaluate("[...document.querySelectorAll('.es-gruppe')].map(g => g.textContent).find(t => t.includes('Administrator')) || ''")
    print("Passwort, PIN, merken:", da, "|", text[:120])
    if da != [True, True, True]: fehler.append("Nicht-Admin sieht eigenes Passwort oder PIN nicht")
    if "ändert ein Administrator" in text: fehler.append("alter Hinweis noch da")
    reiter = pg.evaluate("[...document.querySelectorAll('[data-einst]')].map(k => k.dataset.einst)")
    print("Reiter ohne Admin:", reiter)
    # Seit 1.310.0 Temp, seit 1.337.0 Wartung (mit Schreibrecht) dazu
    # Seit 1.1238.0 Arbeitskleider für alle (Wunsch Patrick 14. Dezember 2026)
    if reiter != ["allgemein", "temp", "wartung", "arbeitskleider"]: fehler.append("Nicht-Admin sieht mehr als Allgemein, Temp, Wartung, Arbeitskleider")
    fehler += f; pg.close()

    # 5. Planwand (111.123.0): dazu Dokumente und Backup, mit allen Knöpfen,
    # aber kein Nutzer, keine Farben, kein Passwort
    pg, f = seite(br, True, "window.PLANWAND = true;")
    pg.evaluate("document.getElementById('kopf-einstellungen').click()"); pg.wait_for_timeout(1200)
    reiter = pg.evaluate("[...document.querySelectorAll('[data-einst]')].map(k => k.dataset.einst)")
    print("Reiter Planwand:", reiter)
    # Seit 1.12.3 nur noch Allgemein, Dokumente und Backup (Wunsch Patrick, 9. Oktober 2026)
    # Seit 1.310.0 dazu Temp (alle ausser Externen und Dienst), Wartung nicht für Gerätekonten
    # Seit 1.505.1 auch Wartung (Vorlagen sehen alle ausser Externen und Dienst)
    if sorted(reiter) != sorted(["allgemein", "temp", "dokumente", "backup", "wartung", "arbeitskleider"]): fehler.append("Planwand sieht andere Reiter als Allgemein, Temp, Dokumente, Backup, Wartung, Arbeitskleider")
    if pg.locator("#np").count(): fehler.append("Planwand sieht Passwortfeld")
    da = pg.evaluate("[!!document.getElementById('bestellmail-oeffnen'), !!document.getElementById('pin-feld')]")
    print("Bestellmail, Planwand-PIN:", da)
    if da != [True, False]: fehler.append("Planwand: Bestellmail fehlt oder PIN sichtbar")
    pg.locator("[data-einst='backup']").click(); pg.wait_for_timeout(1500)
    knoepfe = pg.evaluate("[!!document.getElementById('si-speichern'), !!document.getElementById('si-jetzt'), !!document.getElementById('si-ordner'), !!document.getElementById('si-datei'), !document.getElementById('si-stunde').disabled]")
    print("Backup-Knöpfe Planwand:", knoepfe)
    if knoepfe != [True, True, True, True, True]: fehler.append("Planwand fehlen Knöpfe im Backup")
    pg.screenshot(path="/tmp/an-planwand-backup.png")
    pg.locator("[data-einst='dokumente']").click(); pg.wait_for_timeout(1500)
    dok = pg.evaluate("[!!document.getElementById('dokpool-speichern'), !!document.getElementById('eb-speichern'), !!document.getElementById('zng-speichern'), !!document.getElementById('nb-verwalten')]")
    print("Dokumente-Knöpfe Planwand (Pool, EB, Zeichnungen, Notizbücher):", dok)
    if dok != [True, True, True, False]: fehler.append("Planwand: Ordner speichern fehlt oder Notizbücher sichtbar")
    pg.screenshot(path="/tmp/an-planwand-dokumente.png")
    fehler += f; pg.close()
    br.close()
print("Fehler:", fehler[:3] if fehler else "keine")
