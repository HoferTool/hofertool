# Vorschaufenster je Person merken (seit 1.1182.0, Wunsch Patrick
# 11. Dezember 2026: „das Fenster ist bei neuem Anmelden geschlossen und
# Position und Grösse nicht mehr wie eingestellt“): an/aus, Lage und
# Grösse stehen in den Einstellungen am Konto (`vorschaufenster`).
# Abmelden schliesst das Fenster, nach der Anmeldung geht es wieder auf;
# sperrt der Browser das Pop-up, beim ersten Klick auf die Planwand.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
K = """daten.login_kacheln = [
  { email: 'saheesan.hudson@hoferco.ch', full_name: 'Marco Steiner', role: 'langdreher', andere_nutzer: false }];
TEST.funktionen['pin-anmelden'] = (b) => ({ status: 'passwort' });
"""
F = FAKE.replace("if (typeof window !== \"undefined\") window.TEST = TEST;", K + "\nif (typeof window !== \"undefined\") window.TEST = TEST;")
fehler = []
def pruefe(name, ok):
    print(("ok   " if ok else "FEHLT"), name)
    if not ok: fehler.append(name)

def einst(pg):
    v = pg.evaluate("((TEST.daten.profiles||[]).find(p => p.id==='u1')||{}).einstellungen?.vorschaufenster || null")
    return json.loads(v) if v else None

def anmelden(pg):
    pg.locator(".login__kachel", has_text="Marco").click(); pg.wait_for_timeout(900)
    pg.fill("#lp", "geheim"); pg.locator("#lk").click(); pg.wait_for_timeout(2500)

def abmelden(pg):
    pg.evaluate("setTimeout(() => window.abmeldenFragen(), 0)"); pg.wait_for_timeout(400)
    pg.keyboard.press("Enter"); pg.wait_for_timeout(1500)

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    ctx = br.new_context(viewport={"width": 1600, "height": 950})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: fehler.append("SEITENFEHLER: " + str(e)[:160]))
    pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=F))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        pg.route(u, lambda r: r.abort())
    pg.add_init_script("window.OHNE_SITZUNG = false; window.SITZUNG_MAIL = 'saheesan.hudson@hoferco.ch';")
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
    pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)

    with ctx.expect_page() as neu: pg.click("#pw-vorschaufenster")
    w = neu.value; w.wait_for_selector(".vf-leer")
    w.set_viewport_size({"width": 410, "height": 610}); pg.wait_for_timeout(4800)
    z = einst(pg)
    print("am Konto:", z)
    pruefe("an und Grösse am Konto", bool(z) and z.get("an") is True and z.get("b") == 410 and z.get("h") == 610)

    abmelden(pg)
    pruefe("abgemeldet", pg.locator(".login").count() > 0)
    pruefe("Fenster beim Abmelden zu", w.is_closed())
    z = einst(pg)
    pruefe("bleibt am Konto „an“", bool(z) and z.get("an") is True and z.get("b") == 410)

    # Fremder Gerätewert darf nicht stören: nur das Konto zählt
    pg.evaluate("localStorage.removeItem('hofer.vorschauFenster.an')")
    with ctx.expect_page(timeout=8000) as neu2:
        anmelden(pg); pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken")
    w2 = neu2.value; w2.wait_for_selector(".vf-inhalt"); pg.wait_for_timeout(500)
    gr = w2.evaluate("[innerWidth, innerHeight]")
    print("nach Anmeldung offen, Grösse:", gr)
    pruefe("nach Anmeldung wieder offen", pg.get_attribute("#pw-vorschaufenster", "aria-pressed") == "true")
    pruefe("Grösse wie eingestellt", gr == [410, 610])

    # Von Hand schliessen schaltet aus, auch am Konto
    w2.close(); pg.wait_for_timeout(1500)
    pruefe("Knopf aus", pg.get_attribute("#pw-vorschaufenster", "aria-pressed") == "false")
    pruefe("am Konto aus", (einst(pg) or {}).get("an") is False)

    # Pop-up gesperrt: beim ersten Klick auf die Planwand
    pg.evaluate("""(() => { const z = JSON.parse(TEST.daten.profiles.find(p=>p.id==='u1').einstellungen.vorschaufenster);
      z.an = true; TEST.daten.profiles.find(p=>p.id==='u1').einstellungen.vorschaufenster = JSON.stringify(z); })()""")
    abmelden(pg)
    pg.evaluate("window.__open = window.open; window.open = (...a) => (window.__gesperrt === false ? window.__open(...a) : null)")
    anmelden(pg); pg.evaluate("location.hash='#planwand'"); pg.wait_for_selector(".pw-balken"); pg.wait_for_timeout(800)
    pruefe("gesperrt: noch zu", pg.get_attribute("#pw-vorschaufenster", "aria-pressed") == "false")
    pg.evaluate("window.__gesperrt = false")
    with ctx.expect_page(timeout=5000) as neu3: pg.mouse.click(800, 600)
    neu3.value.wait_for_selector(".vf-inhalt"); pg.wait_for_timeout(300)
    pruefe("beim ersten Klick offen", pg.get_attribute("#pw-vorschaufenster", "aria-pressed") == "true")
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
