# AQL-Vorlagen (seit 1.1089.0, Wunsch Patrick 6. Dezember 2026: „bei Vorlagen sollen
# auch die AQL-Vorlagen stehen, welche sicher existieren müssen, kannst ja im ERP
# nachschauen“). In QS → Prüfberichte, Karte Vorlagen: Wahl „AQL-Vorlagen“ zeigt je
# HOCO Nr. mit AQL in den ERP-Vorschriften (oder Stammdaten) eine Zeile; Einrichten
# speichert AQL, Niveau, Prüfart und Masse; das AQL-Protokoll nimmt diese Werte.
# Nur erfundene Daten.
import time
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

STAMM = [
  {"hoco_nr": "99999-0001", "arten": ["erstteil", "endkontrolle"], "aql": None, "niveau": None,
   "kopf": {"bezeichnung": "Testwelle", "index": "B", "bestaetigt": {"am": "2026-12-01T10:00:00Z", "visum": "RJ", "name": "Ramona", "index": "B"}},
   "zeilen": [{"id": "n1", "nr": "1", "soll": "Ø5.5 ±0.05", "pm": "Grenzlehrdorn Ø5.5"},
              {"id": "n2", "nr": "2", "soll": "12.0 +0.1/-0", "pm": "Messschieber"},
              {"id": "n3", "nr": "3", "soll": "M6", "pm": "Gewindelehrdorn M6 6H"}]},
  {"hoco_nr": "99999-0003", "arten": ["erstteil", "endkontrolle", "aql"], "aql": 1.0, "niveau": "II", "kopf": {},
   "zeilen": [{"id": "m1", "nr": "1", "soll": "Ø4 ±0.1", "pm": "Messschieber", "aql": True}]},
]
ERP = [{"id": "ea1", "art": "hofer", "nr": "99999-0001", "daten": {"vorschriften": {"pruef": "Materialattest\nAQL 0.65 Red."}}},
       {"id": "ea2", "art": "hofer", "nr": "99999-0002", "daten": {"vorschriften": {"verpackung": "Beutel", "pruef": "Prüfung nach AQL 1,0 Niveau II"}}},
       {"id": "ea3", "art": "hofer", "nr": "99999-0009", "daten": {"vorschriften": {"pruef": "Messbericht ohne Stichprobe"}}},
       {"id": "ea4", "art": "kunde", "nr": "K-1", "daten": {"vorschriften": {"pruef": "AQL 1.0"}}}]

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
    for breite, hoehe in ((1440, 900), (390, 844)):
        ctx = br.new_context(viewport={"width": breite, "height": hoehe}, timezone_id="Europe/Zurich")
        pg = ctx.new_page()
        pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("""([s, e]) => { TEST.daten.pruef_stamm = s; TEST.daten.pruefbericht_dateien = []; TEST.daten.pruefprotokolle = [];
            TEST.daten.erp_artikel = e;
            const m = (TEST.daten.machines || [])[0];
            TEST.daten.jobs.push({ id: 'jav1', job_number: '99999-0001', fa_nr: '2026000222', plan_status: 'laeuft', planned_from: '2026-11-20', target_quantity: 1000, machine_id: m && m.id }); }""", [STAMM, ERP])
        pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
        pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
        pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(800)
        pruefe(pg.locator("#pb-vart [data-pbvart=aql]").count() == 1, f"{breite}: Wahl AQL-Vorlagen da")
        # Ohne Excel-Vorlagen gleich die AQL-Liste, sonst nach Tipp
        if pg.locator("[data-pbvart=aql]").count(): pg.click("[data-pbvart=aql]"); pg.wait_for_timeout(300)
        zeilen = pg.locator("#pb-aql-liste [data-pbaql]")
        hocos = [zeilen.nth(i).get_attribute("data-pbaql") for i in range(zeilen.count())]
        # Seit 1.1091.0 nur nach dem ERP: das Häkchen AQL in den Stammdaten (99999-0003) zählt nicht mehr
        pruefe(sorted(hocos) == ["99999-0001", "99999-0002"], f"{breite}: AQL nur aus dem ERP, nicht ohne AQL / Kunde: {hocos}")
        pruefe(pg.get_attribute("[data-pbaql='99999-0002']", "data-pbaqlstand") == "ohne", f"{breite}: ohne Prüfmasse rot")
        pruefe(pg.get_attribute("[data-pbaql='99999-0001']", "data-pbaqlstand") == "offen", f"{breite}: 0001 einrichten")
        pruefe("AQL 0.65 Red." in pg.inner_text("[data-pbaql='99999-0001']"), f"{breite}: Vorschrift steht in der Zeile")
        sw = pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
        pruefe(sw, f"{breite}: kein seitliches Rollen")
        if breite == 390:
            pruefe(not pf, "keine Seitenfehler: " + "; ".join(pf)); ctx.close(); continue
        pg.click("[data-pbaqlknopf='99999-0001']"); pg.wait_for_selector("#pb-aqlv-liste"); pg.wait_for_timeout(400)
        pruefe("AQL 0.65 Red." in pg.inner_text("#pb-aqlv-erp"), "Vorschrift im ERP angezeigt")
        pruefe(pg.input_value("[data-pbaqlvorlage] [data-aqleingabe]") == "0.65", "Vorschlag AQL 0.65")
        pruefe(pg.input_value("[data-pbaqlvorlage] [data-pbpruefart]") == "reduziert", "Vorschlag reduziert")
        pg.click("#pb-aqlv-speichern"); pg.wait_for_timeout(400)
        st = pg.evaluate("() => TEST.daten.pruef_stamm.find(x => x.hoco_nr === '99999-0001')")
        pruefe(not (st.get("kopf") or {}).get("aqlVorlage"), "ohne gewählte Masse nicht gespeichert")
        pg.locator("[data-pbaqlvmass=n2]").check(); pg.locator("[data-pbaqlvmass=n3]").check()
        pruefe(pg.locator("[data-niveaueingabe]").count() == 0, "kein Feld Prüfniveau")
        pg.select_option("[data-pbaqlvorlage] [data-pbpruefart]", "normal")
        pg.click("#pb-aqlv-speichern"); pg.wait_for_timeout(800)
        st = pg.evaluate("() => TEST.daten.pruef_stamm.find(x => x.hoco_nr === '99999-0001')")
        av = (st.get("kopf") or {}).get("aqlVorlage") or {}
        pruefe(av.get("aql") == 0.65 and av.get("niveau") == "II" and av.get("pruefart") == "normal", f"AQL-Vorlage gespeichert: {av}")
        pruefe([z["id"] for z in st["zeilen"] if z.get("aql")] == ["n2", "n3"], "Häkchen AQL bei n2, n3")
        pruefe("aql" in st["arten"], "Art AQL in den Stammdaten")
        pruefe(((st.get("kopf") or {}).get("bestaetigt") or {}).get("visum") == "RJ", "Visum Prüfmasse bleibt")
        pruefe("Eingerichtet" in pg.inner_text("#pb-aqlv-stand"), "Stand eingerichtet")
        pg.click("[data-pbaqlvorlage] [data-esc-zurueck]"); pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(800)
        if pg.locator("[data-pbvart=aql]").count(): pg.click("[data-pbvart=aql]"); pg.wait_for_timeout(300)
        pruefe(pg.get_attribute("[data-pbaql='99999-0001']", "data-pbaqlstand") == "ok", "0001 jetzt ok")
        # AQL-Protokoll nimmt die Vorlage statt der ERP-Vorschrift
        pg.fill("[data-pbtodosuche=aqlll]", "99999-0001"); pg.wait_for_timeout(300)
        pg.click("[data-pbtodo=aqlll] [data-pbtodoart=aql][data-pbtodoauftrag=jav1]"); pg.wait_for_timeout(1200)
        if pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").count(): pg.locator(".dialog-huelle button:has-text('Geprüft, ausfüllen')").click(); pg.wait_for_timeout(300)
        pg.wait_for_selector("#pb-aql-start")
        pruefe(pg.locator("#pb-aql-start [data-niveaueingabe]").count() == 0 and pg.input_value("#pb-aql-start [data-pbpruefart]") == "normal", "Protokoll: ohne Niveau, normal aus der Vorlage")
        pruefe(pg.locator("[data-pbwahl] input:checked").count() == 2, "Protokoll: 2 Masse vorgewählt")
        # Dunkelmodus (1.1094.1): die Karte auf dem weissen Blatt bleibt hell, Hauptknopf weiss beschriftet
        pg.evaluate("document.body.classList.add('dunkel')"); pg.wait_for_timeout(200)
        hg = pg.evaluate("getComputedStyle(document.querySelector('#pb-aql-start').closest('.pb-karte')).backgroundColor")
        pruefe(hg in ("rgb(247, 249, 252)",), f"Dunkel: AQL-Karte hell ({hg})")
        # sichtbar ist die Füllfarbe (-webkit-text-fill-color), sie gewinnt gegen color
        kf = pg.evaluate("getComputedStyle(document.querySelector('#pb-aql-fertig')).webkitTextFillColor")
        pruefe(kf == "rgb(255, 255, 255)", f"Dunkel: Hauptknopf weisse Schrift ({kf})")
        pruefe(not pf, "keine Seitenfehler: " + "; ".join(pf))
        ctx.close()
    br.close()
print("Fehler:", "; ".join(fehler) if fehler else "keine")
