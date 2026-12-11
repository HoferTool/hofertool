# Änderungsverlauf der Prüfprotokolle (1.1179.0, Patrick 10. Dezember 2026): abgeschlossene
# Protokolle zeigen, wer wann was geändert hat (alt → neu), auch Wieder-Öffnen; Löschen nur
# für Admins, Admins sehen die gelöschten. Geschrieben wird der Verlauf von der Datenbank,
# hier stehen die Einträge fest in den Testdaten. Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

SAAT = """
TEST.daten.pruefprotokolle = [{ id: 'pv1', hoco_nr: '99999-0007', fa_nr: null, job_id: null,
  kopf: { art: 'endkontrolle', ohne_fa: true, zeilen: [{ id: 'n1', nr: '1', soll: '5.0 ±0.1' }, { id: 'n2', nr: '2', soll: '8.0 ±0.1' }] },
  werte: { n1: ['5.0', '5.05'], n2: ['8.0'] }, entscheid: 'freigabe', visum: 'RJ', datum: '2026-12-10',
  erstellt_am: '2026-12-10T07:00:00Z', abgeschlossen_am: '2026-12-10T09:00:00Z' },
  { id: 'pv3', hoco_nr: '99999-0009', fa_nr: null, job_id: null, kopf: { art: 'erstteil', ohne_fa: true, zeilen: [] }, werte: {},
  entscheid: 'freigabe', visum: 'RJ', datum: '2026-12-09', erstellt_am: '2026-12-09T07:00:00Z', abgeschlossen_am: '2026-12-09T09:00:00Z' }];
TEST.daten.jobs.push({ id: 'jf1', job_number: '99999-0007', fa_nr: '2026000777', plan_status: 'fertig', planned_from: '2026-11-01', ended_at: '2026-12-01T10:00:00Z', target_quantity: 100 });
TEST.daten.pruefprotokoll_verlauf = [
  { id: 1, protokoll_id: 'pv1', was: 'abgeschlossen', am: '2026-12-10T08:00:00Z', von_name: 'Ramona Test', aenderungen: [] },
  { id: 2, protokoll_id: 'pv1', was: 'geoeffnet', am: '2026-12-10T08:30:00Z', von_name: 'Flavia Test', aenderungen: [] },
  { id: 5, protokoll_id: 'pv1', was: 'geoeffnet', am: '2026-12-10T08:31:00Z', von_name: 'Flavia Test', grund: 'Mass 1 falsch abgelesen', aenderungen: [] },
  { id: 3, protokoll_id: 'pv1', was: 'wieder_abgeschlossen', am: '2026-12-10T09:00:00Z', von_name: 'Flavia Test',
    aenderungen: [{ feld: 'werte.n1', alt: ['5.0', '5.2'], neu: ['5.0', '5.05'] }, { feld: 'entscheid', alt: 'nacharbeit', neu: 'freigabe' }] },
  { id: 4, protokoll_id: 'weg1', hoco_nr: '99999-0008', fa_nr: '2026000999', was: 'geloescht', am: '2026-12-10T10:00:00Z', von_name: 'Admin Test',
    aenderungen: [], stand: { id: 'weg1', hoco_nr: '99999-0008', fa_nr: '2026000999', kopf: { art: 'erstteil' }, werte: {}, abgeschlossen_am: null } }];
"""

def laden(pg, rolle):
    body = FAKE + ";\n" + SAAT + ("(TEST.daten.profiles.find(x => x.id === 'u1') || {}).role = '%s';\n" % rolle)
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
    pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
    pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
    pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(800)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    # --- Admin ---
    pg = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich").new_page()
    pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
    laden(pg, "admin")
    pruefe(pg.locator("#pb-geloeschte").count() == 0, "Admin: kein Knopf „Gelöschte Protokolle“ mehr (1.1188.0)")
    pg.click("[data-pbohnefa='pv1']"); pg.wait_for_selector("#pb-blatt"); 
    pg.wait_for_selector("#pb-verlauf", timeout=8000)
    t = pg.inner_text("#pb-verlauf")
    pruefe("Wieder geöffnet" in t and "Flavia Test" in t and "Ramona Test" in t, "Verlauf mit Wer und Was")
    pruefe("Mass 1 (5.0 ±0.1), Teil 2: 5.2 → 5.05" in t, "Messwert alt → neu je Teil")
    pruefe("Prüf-Entscheid: Nacharbeit / Sortieren → Freigabe" in t, "Entscheid alt → neu lesbar")
    pruefe(pg.locator("#pb-loeschen").count() == 1, "Admin sieht Löschen")
    pruefe("Mass 1 falsch abgelesen" in t, "Grund steht im Verlauf")
    # 1.1180.0: FA ändern am abgeschlossenen Bericht nur mit Grund; danach Produktion durch = endgültig
    pg.click("#pb-fa-zuweisen"); pg.wait_for_selector(".dialog-huelle input"); pg.wait_for_timeout(200)
    pruefe("nur mit Grund" in pg.inner_text(".dialog-huelle"), "FA ändern fragt nach dem Grund")
    pg.locator(".dialog-huelle input").first.fill("Falscher FA erfasst")
    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(600)
    pg.locator(".dialog-huelle select").first.select_option("jf1")
    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(1200)
    d = pg.evaluate("() => TEST.daten.pruefprotokolle.find(x => x.id === 'pv1')")
    pruefe(d["job_id"] == "jf1" and (d["kopf"].get("aenderung_grund") or {}).get("text") == "Falscher FA erfasst", "Grund mit der Änderung gespeichert")
    pg.wait_for_selector("#pb-endgueltig", timeout=5000)
    pruefe(pg.locator("#pb-wieder").count() == 0 and pg.locator("#pb-fa-zuweisen").count() == 0, "Produktion durch: kein Wieder bearbeiten, kein FA ändern")
    # 1.1188.0: Admin löscht auch ein endgültiges; Rückfrage sagt „endgültig“
    pg.click("#pb-loeschen"); pg.wait_for_selector(".dialog-huelle"); pg.wait_for_timeout(200)
    pruefe("endgültig" in pg.inner_text(".dialog-huelle"), "Rückfrage sagt endgültig")
    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(1000)
    pruefe(not pg.evaluate("() => TEST.daten.pruefprotokolle.some(x => x.id === 'pv1')"), "Protokoll ist weg")
    pg.wait_for_timeout(300)  # Löschen ging schon zurück zur Liste
    # Wieder bearbeiten mit Grund
    pg.click("[data-pbohnefa='pv3']"); pg.wait_for_selector("#pb-wieder", timeout=8000)
    pg.click("#pb-wieder"); pg.wait_for_selector(".dialog-huelle input"); pg.wait_for_timeout(200)
    pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(400)
    pruefe(pg.evaluate("() => !!TEST.daten.pruefprotokolle.find(x => x.id === 'pv3').abgeschlossen_am"), "ohne Grund bleibt es abgeschlossen")
    if pg.locator(".dialog-huelle input").count():
        pg.locator(".dialog-huelle input").first.fill("Visum fehlte")
        pg.locator(".dialog-huelle .knopf--haupt, .dialog-huelle [data-ja]").last.click(); pg.wait_for_timeout(800)
    d = pg.evaluate("() => TEST.daten.pruefprotokolle.find(x => x.id === 'pv3')")
    pruefe(not d["abgeschlossen_am"] and (d["kopf"].get("aenderung_grund") or {}).get("text") == "Visum fehlte", "Wieder bearbeiten mit Grund öffnet")
    pg.click("[data-esc-zurueck]"); pg.wait_for_timeout(600)
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    # --- Mitarbeiter mit Schreibrecht (QS) ---
    pg2 = br.new_context(viewport={"width": 1440, "height": 900}, timezone_id="Europe/Zurich").new_page()
    pf2 = []; pg2.on("pageerror", lambda e: pf2.append(str(e)[:200]))
    laden(pg2, "mechaniker")
    pruefe(pg2.locator("#pb-geloeschte").count() == 0, "Nicht-Admin: keine gelöschten")
    pg2.click("[data-pbohnefa='pv1']"); pg2.wait_for_selector("#pb-verlauf", timeout=8000)
    pruefe(pg2.locator("#pb-loeschen").count() == 0, "Nicht-Admin: kein Löschen")
    pruefe("Teil 2: 5.2 → 5.05" in pg2.inner_text("#pb-verlauf"), "Nicht-Admin sieht den Verlauf")
    pruefe(not pf2, "keine Seitenfehler: %s" % pf2)
    br.close()
print("Fehler:", "keine" if not fehler else fehler)
