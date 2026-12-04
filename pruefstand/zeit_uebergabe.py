# HOFERTIME aus dem HoferTool gleich angemeldet (1.1085.0, Wunsch Patrick 4. Dezember 2026:
# „wenn man per hofertool auf time geht soll man gleich auch angemeldet sein wie bei erp“,
# Entscheid: überall ausser am Stempel-Terminal).
# - TIME holt einen einmaligen Schlüssel (rpc zeit_uebergabe), HOFERTIME tauscht ihn mit
#   verifyOtp ein und ist ohne Anmeldeseite drin; der Schlüssel ist danach weg.
# - Ohne das SQL (rpc gibt nichts): HOFERTIME zeigt die Anmeldung wie bisher.
# - Am Stempel-Terminal nimmt HOFERTIME keinen Schlüssel an.
# - Ein offenes HOFERTIME auf der Anmeldung nimmt einen neuen Schlüssel gleich an.
import time, json
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
f = []
def pruef(ok, text):
    print("ok   " if ok else "FEHLT", text)
    if not ok: f.append(text)

# In HOFERTIME startet die Seite ohne Sitzung (eigene Anmeldung)
INIT = "if (location.pathname.indexOf('/hofertime/') >= 0) window.OHNE_SITZUNG = true;"

def kontext(br, schluessel=True):
    # Im Fake selbst, weil Startskripte im von window.open geöffneten Tab nicht sicher laufen
    body = INIT + "\n" + FAKE
    if schluessel:
        body = body.replace("if (typeof window !== \"undefined\") window.TEST = TEST;",
            "TEST.rpc.zeit_uebergabe = () => 'abc123';\nif (typeof window !== \"undefined\") window.TEST = TEST;")
    k = br.new_context(viewport={"width": 1440, "height": 900})
    k.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=body))
    for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
        k.route(u, lambda r: r.abort())
    return k

def hofertool(k):
    pg = k.new_page()
    pg.on("pageerror", lambda e: f.append(str(e)[:200]))
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#planwand", wait_until="domcontentloaded")
    pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1500)
    return pg

def zustand(t):
    t.wait_for_timeout(2500)
    return t.evaluate("""() => ({ login: !!document.querySelector('.login'), inhalt: !!document.querySelector('#inhalt'),
      otp: (TEST.protokoll || []).filter((x) => x.art === 'verifyOtp').map((x) => x.a && x.a.token_hash),
      rest: localStorage.getItem('hofer.zeit.uebergabe') })""")

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])

    # 1. Mit SQL: TIME öffnet HOFERTIME gleich angemeldet
    k = kontext(br)
    pg = hofertool(k)
    with k.expect_page() as neu:
        pg.click("#kopf-time")
    t = neu.value; t.on("pageerror", lambda e: f.append(str(e)[:200]))
    t.wait_for_load_state("domcontentloaded")
    z = zustand(t)
    pruef("/hofertime/" in t.url, "TIME öffnet HOFERTIME: " + t.url)
    pruef(z["otp"] == ["abc123"] and not z["login"] and z["inhalt"], "HOFERTIME gleich angemeldet mit dem Schlüssel " + json.dumps(z))
    pruef(z["rest"] is None, "Schlüssel nach dem Eintauschen weg")
    k.close()

    # 2. Ohne SQL: Anmeldung wie bisher
    k = kontext(br, schluessel=False)
    pg = hofertool(k)
    with k.expect_page() as neu:
        pg.click("#kopf-time")
    t = neu.value; t.wait_for_load_state("domcontentloaded")
    z = zustand(t)
    pruef(z["otp"] == [] and z["login"] and z["rest"] is None, "Ohne SQL: HOFERTIME zeigt die Anmeldung " + json.dumps(z))
    k.close()

    # 3. Stempel-Terminal: nie
    k = kontext(br)
    t = k.new_page()
    t.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    t.evaluate("""() => { localStorage.setItem('hofer.hofertime.terminal', '1');
      localStorage.setItem('hofer.zeit.uebergabe', JSON.stringify({ zeit: Date.now(), schluessel: 'abc123', email: 'x' })); }""")
    t.goto(f"http://127.0.0.1:{PORT}/hofertime/#/zeit", wait_until="domcontentloaded")
    z = zustand(t)
    pruef(z["otp"] == [] and z["login"] and z["rest"] is None, "Stempel-Terminal: kein Eintauschen, Anmeldung " + json.dumps(z))
    k.close()

    # 4. Abgelaufener Schlüssel (älter als 60 s) gilt nicht
    k = kontext(br)
    t = k.new_page()
    t.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    t.evaluate("localStorage.setItem('hofer.zeit.uebergabe', JSON.stringify({ zeit: Date.now() - 120000, schluessel: 'alt', email: 'x' }))")
    t.goto(f"http://127.0.0.1:{PORT}/hofertime/#/zeit", wait_until="domcontentloaded")
    z = zustand(t)
    pruef(z["otp"] == [] and z["login"], "Alter Schlüssel: keine Übergabe " + json.dumps(z))

    # 5. Offenes HOFERTIME auf der Anmeldung nimmt einen neuen Schlüssel gleich an (wie wenn
    #    TIME die schon offene installierte App nach vorne holt) und lädt neu
    pg = k.new_page()
    pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
    with t.expect_navigation(timeout=8000):
        pg.evaluate("localStorage.setItem('hofer.zeit.uebergabe', JSON.stringify({ zeit: Date.now(), schluessel: 'neu1', email: 'x' }))")
    t.wait_for_timeout(1500)
    pruef(t.evaluate("sessionStorage.getItem('test.otp')") == "neu1" and t.evaluate("localStorage.getItem('hofer.zeit.uebergabe')") is None,
          "Offenes HOFERTIME tauscht den neuen Schlüssel ein und lädt neu")
    k.close()
    br.close()

print("Fehler:", "keine" if not f else f)
