# Zertifikat in eine Bestellung hineinziehen, wenn das Belegfenster am Computer
# als eigenes Browserfenster aufgeht (1.1259.1, Patrick 16. Dezember 2026:
# „in den rohmaterialbestellungen funktioniert hineinziehen einer datei nicht“).
# Vorher verhinderte das eigene Fenster nur, dass der Browser die Datei öffnet.
import os; os.chdir(os.path.dirname(os.path.abspath(__file__)))
src = open("erp_zertifikate.py").read().split("with sync_playwright() as p:")[0]
exec(src.replace("os.chdir(os.path.dirname(os.path.abspath(__file__)))", ""))
SAAT += "\nTEST.eigenesFenster = true;\n"
ZIEH = """([sel, name, art]) => { const el = document.querySelector(sel); const dt = new DataTransfer();
  dt.items.add(new File(['%PDF-1.4'], name, { type: art }));
  const r = el.getBoundingClientRect(); const o = { bubbles:true, cancelable:true, dataTransfer:dt, clientX:r.x+5, clientY:r.y+5 };
  const u = new DragEvent('dragover', o); el.dispatchEvent(u); const m = !!document.querySelector('.datei-ablegen-ziel');
  const d = new DragEvent('drop', o); el.dispatchEvent(d);
  return [u.defaultPrevented, m, d.defaultPrevented]; }"""
with sync_playwright() as p:
    br, pg, pf = start(p, True)
    pg.goto(f"http://127.0.0.1:{PORT}/index.html#/erp"); pg.wait_for_timeout(1500)
    pg.evaluate("location.hash='#/erp'"); pg.wait_for_selector("[data-erp-reiter='bestellung']")
    pg.click("[data-erp-reiter='bestellung']"); pg.wait_for_timeout(800)
    with pg.context.expect_page() as neu:
        pg.locator("[data-erp-zeile='be1']").first.click()
    pop = neu.value; pop.wait_for_selector("[data-zert-bestellung='2026008771']")
    pruefe(pop.locator("[data-zert-bestellung]").count() == 1, "Belegfenster im eigenen Browserfenster")
    r = pop.evaluate(ZIEH, ["[data-zert-bestellung]", "drop.pdf", "application/pdf"]); pg.wait_for_timeout(1500)
    pruefe(r[0] and r[1], "beim Ziehen erlaubt und hervorgehoben: %s" % r)
    pruefe(pg.evaluate("TEST.daten.material_zertifikate.map(z => z.name)") == ["drop.pdf"], "hineingezogenes PDF angefügt")
    pop.evaluate(ZIEH, ["[data-zert-bestellung]", "x.docx", "application/msword"]); pg.wait_for_timeout(800)
    pruefe(pg.evaluate("TEST.daten.material_zertifikate.length") == 1 and "passt hier nicht" in pop.inner_text("body"), "Word-Datei abgewiesen")
    pruefe(not pf, "keine Seitenfehler: %s" % pf)
    br.close()
print("Fehler: " + ("; ".join(fehler) if fehler else "keine"))
