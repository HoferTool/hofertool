# Prüfprotokoll über mehrere Seiten (Patrick 3. Dezember 2026, Vorschau
# 10007-0414: Zeile 34 halb abgeschnitten, Tabellenkopf auf Seite 2 halb unter
# dem Briefkopf). Prüft im Bild der PDF-Seiten: jede Seite endet mit einer
# ganzen Zeile, die Folgeseite beginnt mit dem Tabellenkopf direkt unter dem
# Briefkopf, nichts überlagert. Auf PC-, iPad- und Handy-Breite, weil die
# Seitenbreite die Darstellung im Bild beeinflussen kann. Nur erfundene Daten.
import time, os, base64, subprocess, tempfile, sys
from pruefstand import server_starten, FAKE, CH, PORT
from playwright.sync_api import sync_playwright
server_starten(); time.sleep(0.4)
fehler = []
def pruefe(ok, text):
    print(("ok   " if ok else "FEHLT") + " " + text)
    if not ok: fehler.append(text)

HOCO = "77777-0002"
def stamm(n):
    z = [{"id": "m0", "nr": "01", "soll": "CuNiZn39Pb3Mn2", "pm": "Material"}]
    for i in range(1, n + 1):
        z.append({"id": "n%d" % i, "nr": str(i), "soll": ("Ø %d.5 ±0.05" % i) if i % 3 else "Position 0.1 3 x", "pm": "Messschieber" if i % 2 else "Ø 1.5 zu A"})
    return {"hoco_nr": HOCO, "arten": ["erstteil", "endkontrolle"], "aql": None, "niveau": None,
            "kopf": {"bezeichnung": "Testhülse", "index": "C", "bestaetigt": {"visum": "SH", "index": "C", "am": "2026-12-01T08:00:00Z"}}, "zeilen": z}

def pdf_holen(breite, hoehe, n, rollen=0, dpr=1, anders=False):
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path=CH, args=["--no-sandbox", "--disable-dev-shm-usage"])
        ctx = br.new_context(viewport={"width": breite, "height": hoehe}, device_scale_factor=dpr, timezone_id="Europe/Zurich")
        pg = ctx.new_page()
        pf = []; pg.on("pageerror", lambda e: pf.append(str(e)[:200]))
        pg.route("**/cdn.jsdelivr.net/**", lambda r: r.fulfill(status=200, content_type="application/javascript", body=FAKE))
        for u in ["**://fonts.googleapis.com/**", "**://fonts.gstatic.com/**", "**://esm.sh/**", "**://*.supabase.co/**", "**://api.open-meteo.com/**"]:
            pg.route(u, lambda r: r.abort())
        pg.goto(f"http://127.0.0.1:{PORT}/index.html", wait_until="domcontentloaded")
        pg.wait_for_selector("#inhalt"); pg.wait_for_timeout(1200)
        pg.evaluate("""s => { const zeilen = s.zeilen; const werte = {}; zeilen.forEach((z, i) => { werte[z.id] = i % 4 ? ['', '', '', '', ''] : ['ok', 'ok', '', '', '']; });
          TEST.daten.pruef_stamm = [s];
          TEST.daten.pruefprotokolle = [{ id: 'etub', hoco_nr: s.hoco_nr, fa_nr: '2026000778', job_id: 'jub1', kopf: { art: 'erstteil', zeilen, vorlage: { bezeichnung: 'Testhülse', index: 'C' }, checkliste: { am: '2026-12-02T08:00:00Z' } },
            werte, entscheid: 'freigabe', datum: '2026-12-03', visum: 'Ramona', erstellt_am: new Date().toISOString() }];
          TEST.daten.pruefbericht_dateien = [];
          TEST.daten.jobs.push({ id: 'jub1', job_number: s.hoco_nr, fa_nr: '2026000778', plan_status: 'ruesten', planned_from: '2026-11-20', target_quantity: 300 });
          window.__blobs = []; const o = URL.createObjectURL; URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; }""", stamm(n))
        pg.evaluate("location.hash='#/qs'"); pg.wait_for_timeout(800)
        pg.evaluate("() => { const b = [...document.querySelectorAll('[data-qs=pruefberichte], .nav a, .nav button, .reiter button, .reiter a')].find(x => x.offsetParent && /Prüfberichte/.test(x.textContent)); b && b.click(); }")
        pg.wait_for_selector("#pb-todo"); pg.wait_for_timeout(500)
        pg.evaluate("() => { const b = document.querySelector('[data-pbtodoauftrag=jub1]'); b && b.click(); }"); pg.wait_for_timeout(1500)
        for _ in range(3):
            if pg.locator(".dialog-huelle").count(): pg.locator(".dialog-huelle .knopf--haupt").last.click(); pg.wait_for_timeout(600)
        pg.wait_for_selector("#pb-drucken", timeout=8000)
        if anders:  # Kopie zum Malen anders als das Dokument (wie auf Patricks Gerät): oben 12 px weniger
            pg.evaluate("() => { const st = document.createElement('style'); st.textContent = '@media (max-width: 900px) { .rkpdf .pbp-kf { margin-bottom: -4px !important; } }'; document.head.appendChild(st); }")
        if rollen:  # Seite nach unten gerollt, wie beim Ausfüllen
            pg.evaluate("y => { window.scrollTo(0, y); document.querySelectorAll('*').forEach(e => { if (e.scrollHeight > e.clientHeight + 50 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = y; }); }", rollen)
            pg.wait_for_timeout(300)
            print("gerollt:", pg.evaluate("() => window.scrollY"))
        pg.evaluate("() => document.querySelector('#pb-drucken').click()"); pg.wait_for_function("window.__blobs.length > 0", timeout=30000); pg.wait_for_timeout(500)
        b = pg.evaluate("""async () => { const a = new Uint8Array(await window.__blobs[window.__blobs.length-1].arrayBuffer()); let s = ''; for (const x of a) s += String.fromCharCode(x); return btoa(s); }""")
        br.close()
        return base64.b64decode(b), pf

from PIL import Image
for (bn, bb, bh, n, *rest) in [("PC", 1440, 900, 40), ("iPad", 820, 1180, 40), ("Handy", 390, 844, 40), ("PC lang", 1440, 900, 75), ("PC gerollt", 1440, 900, 40, 700), ("iPad gerollt", 820, 1180, 40, 900, 2), ("PC 125 %", 1536, 864, 40, 0, 1.25), ("PC 150 %", 1280, 720, 40, 400, 1.5), ("Kopie anders", 1440, 900, 40, 0, 1, True)]:
    daten, pf = pdf_holen(bb, bh, n, *rest)
    ordner = tempfile.mkdtemp()
    open(os.path.join(ordner, "b.pdf"), "wb").write(daten)
    subprocess.run(["pdftoppm", "-r", "96", "-gray", os.path.join(ordner, "b.pdf"), os.path.join(ordner, "s")], check=True)
    seiten = sorted(f for f in os.listdir(ordner) if f.startswith("s-"))
    if os.environ.get("BILDER"): subprocess.run("cp %s/s-*.pgm /tmp/t/ 2>/dev/null; for f in %s/s-*; do cp $f /tmp/t/%s-$(basename $f); done" % (ordner, ordner, bn.replace(' ', '_')), shell=True)
    pruefe(len(seiten) >= 2, "%s: mehrere Seiten (%d)" % (bn, len(seiten)))
    for f in seiten:
        im = Image.open(os.path.join(ordner, f)).convert("L"); w, h = im.size; px = im.load()
        linien = [y for y in range(150, h - 48) if sum(1 for x in range(60, w - 60, 3) if px[x, y] < 215) > (w - 120) / 3 * 0.6]
        unten = linien[-1] if linien else 0
        rest = sum(1 for y in range(unten + 3, h - 40) for x in range(60, w - 60, 3) if px[x, y] < 150)
        pruefe(rest == 0, "%s %s: nach der letzten Linie nichts Angeschnittenes (%d)" % (bn, f, rest))
        if f != seiten[0]:
            # Direkt unter dem Briefkopf (35 mm + 8 mm Rand = ab ~162 px) zuerst eine Linie, dann der graue Kopf
            erste = [y for y in linien if y >= 150][:1]
            pruefe(erste and 158 <= erste[0] <= 172, "%s %s: Tabelle beginnt mit Linie unter dem Briefkopf (%s)" % (bn, f, erste))
            kopf = [y for y in range(erste[0] + 2, erste[0] + 22) if 225 < px[w // 2, y] < 245] if erste else []
            pruefe(len(kopf) > 8, "%s %s: ganzer Tabellenkopf oben (%d)" % (bn, f, len(kopf)))
    pruefe(not pf, "%s: keine Seitenfehler %s" % (bn, pf))
print("Fehler: " + (", ".join(fehler) if fehler else "keine"))
