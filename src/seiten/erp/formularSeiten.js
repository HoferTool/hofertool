// =================================================================
//  FORMULAR ALS SEITENBILDER (seit 1.973.0)
//  Patrick 30. November 2026: Formulare ohne Druckfenster direkt auf
//  den eingestellten Drucker, mit Vorschau. Der Pool-Rechner druckt
//  Bilder (JPG je Seite, drucken.ps1); darum wird das Formular-HTML hier
//  in A4-Seiten zerlegt, so wie der Browser es beim Drucken täte:
//  Briefkopf oben auf jeder Seite, Spaltenköpfe auf Folgeseiten wieder,
//  Bankverbindung bzw. Fusszeile unten auf jeder Seite, „Seite x / y“
//  unten rechts, Positionen nicht mittendurch geschnitten.
//  Die Vorschau zeigt genau diese Bilder, also das, was gedruckt wird.
// =================================================================

const B = 794;            // A4-Breite in CSS-Pixeln (210 mm bei 96 dpi)
const H = 1123;           // A4-Höhe (297 mm)
const RAND_UNTEN = 34;    // @page margin unten 9 mm (dort steht „Seite x / y“)
const PT = 96 / 72;       // 1 pt in Pixeln
const MASS = 2.5;         // Auflösung: 2.5 × 96 = 240 dpi, scharf und nicht zu gross

// Bildschirm-Regeln der Formulare aufheben, damit das Blatt aussieht wie gedruckt
const DRUCKBILD = "<style id='druckbild'>html,body{background:#fff!important}table.seite{width:" + B + "px!important;margin:0!important;box-shadow:none!important}"
  + ".test{display:none!important}.bank,.unten{position:static!important}"
  // Seitenabstände wie bei position:fixed im Formular-CSS (.bank 24/20 pt, .unten 57 pt)
  + ".bank{margin:0 20pt 0 24pt!important}.unten{margin:0 57pt!important}</style>";

function rahmenLaden(html) {
  return new Promise((ok, nein) => {
    const f = document.createElement("iframe");
    f.setAttribute("aria-hidden", "true");
    f.style.cssText = "position:fixed;left:-20000px;top:0;width:" + B + "px;height:" + H + "px;border:0;visibility:hidden";
    // Druckbefehl des Formulars entfernen, sonst ginge das Druckfenster auf
    const sauber = String(html).replace(/<script>[\s\S]*?<\/script>/g, "").replace("</head>", DRUCKBILD + "</head>");
    let fertig = false;
    f.onload = () => { if (!fertig) { fertig = true; ok(f); } };
    setTimeout(() => { if (!fertig) { fertig = true; f.remove(); nein(new Error("Formular lädt nicht")); } }, 15000);
    // srcdoc vor dem Einhängen setzen: ein leerer Rahmen meldet sein
    // about:blank sofort als geladen, dann gäbe es noch kein Blatt
    f.srcdoc = sauber;
    document.body.appendChild(f);
  });
}

async function bilderBereit(doc) {
  const bilder = [...doc.images].filter((i) => !i.complete);
  await Promise.all(bilder.map((i) => new Promise((ok) => { i.onload = ok; i.onerror = ok; })));
  if (doc.fonts && doc.fonts.ready) { try { await doc.fonts.ready; } catch (e) { /* egal */ } }
}

// Stellen, an denen eine Seite enden darf: unter jeder Tabellenzeile, jedem
// Absatz und Block, aber nie mitten in einer Position (.pos), im Gruss oder
// in einer Tabellenzeile
function schnittstellen(innen, oben0) {
  const r = (el) => { const b = el.getBoundingClientRect(); return [b.top - oben0, b.bottom - oben0]; };
  // Zeilen, die ganze Tabellen umschliessen (die Zeile des Blatts, die Hülle
  // um alle Positionen), zählen nicht, sonst gäbe es gar keine Stelle
  const ganz = [...innen.querySelectorAll(".pos, .gruss, .nach, .rechts, tr")]
    .filter((el) => el.tagName !== "TR" || !el.querySelector("table")).map(r);
  const kandidaten = new Set();
  innen.querySelectorAll("tr, p, div, table, br").forEach((el) => kandidaten.add(Math.round(r(el)[1])));
  return [...kandidaten].filter((y) => !ganz.some(([a, z]) => y > a + 0.5 && y < z - 0.5)).sort((a, b) => a - b);
}

// Liefert [{ blob, url, quer:false }] je Seite
export async function formularSeiten(html) {
  const { default: html2canvas } = await import("html2canvas-pro");
  const f = await rahmenLaden(html);
  try {
    const doc = f.contentDocument;
    await bilderBereit(doc);
    const seite = doc.querySelector("table.seite");
    if (!seite) throw new Error("Formular hat kein Blatt");
    const kopf = seite.querySelector(":scope > thead");
    const rumpf = seite.querySelector(":scope > tbody");
    const fussPlatz = seite.querySelector(":scope > tfoot");
    const kopfH = kopf ? kopf.getBoundingClientRect().height : 0;
    // Auf Folgeseiten nur der Briefkopf, darunter der leere Abstand bis zur Höhe der
    // Anschrift (.folgeabstand); auf Seite 1 ragt dort der Formularkopf hinein
    const brief = kopf && kopf.querySelector(".hbrief");
    const briefH = brief ? brief.getBoundingClientRect().bottom - kopf.getBoundingClientRect().top : kopfH;
    const fussPlatzH = fussPlatz ? fussPlatz.getBoundingClientRect().height : 0;
    const oben0 = rumpf.getBoundingClientRect().top;
    const rumpfH = rumpf.getBoundingClientRect().height;
    // Spaltenköpfe (innere Tabelle mit eigenem Kopf) wiederholt der Browser auf Folgeseiten
    const spalten = rumpf.querySelector("table > thead");
    // Ohne den Abstand oben (padding-top 8pt bei margin-top −8pt), der über
    // den Formularkopf ragt, sonst erschiene dessen letzte Zeile mit
    let spaltenR = null;
    if (spalten) {
      const b = spalten.getBoundingClientRect(), td = spalten.querySelector("td");
      const pad = td ? parseFloat(getComputedStyle(td).paddingTop) || 0 : 0;
      spaltenR = { top: b.top + pad, height: b.height - pad };
    }
    // Fusszeilen, die beim Drucken auf jeder Seite unten stehen (position:fixed)
    const fuesse = [...doc.querySelectorAll(".bank, .unten")].filter((el) => !seite.contains(el)).map((el) => {
      const b = el.getBoundingClientRect();
      // Abstand zum unteren Seitenrand wie im Formular-CSS (.bank bottom 6pt, .unten 4pt)
      const unten = (el.classList.contains("bank") ? 6 : 4) * PT;
      return { y: b.top, h: b.height, unten, letzte: el.classList.contains("letzte") };
    });
    // Ganzes Formular einmal als Bild, dann in Seiten schneiden
    const ganzH = Math.ceil(doc.documentElement.scrollHeight);
    f.style.height = ganzH + "px";
    const bild = await html2canvas(doc.documentElement, {
      scale: MASS, backgroundColor: "#ffffff", logging: false, useCORS: true,
      width: B, height: ganzH, windowWidth: B, windowHeight: ganzH, scrollX: 0, scrollY: 0,
    });
    // Seitenumbrüche
    const stellen = schnittstellen(rumpf, oben0);
    const platz1 = H - RAND_UNTEN - kopfH - fussPlatzH;
    const platzN = platz1 - (spaltenR ? spaltenR.height : 0);
    const brueche = [0];
    let ab = 0, erste = true;
    while (rumpfH - ab > (erste ? platz1 : platzN) + 0.5) {
      const grenze = ab + (erste ? platz1 : platzN);
      const passend = stellen.filter((y) => y > ab + 20 && y <= grenze);
      const y = passend.length ? passend[passend.length - 1] : Math.floor(grenze);
      brueche.push(y); ab = y; erste = false;
      if (brueche.length > 60) break; // Schutz gegen Endlosschleife
    }
    brueche.push(rumpfH);
    const anzahl = brueche.length - 1;
    const seiten = [];
    for (let i = 0; i < anzahl; i++) {
      const c = document.createElement("canvas");
      c.width = Math.round(B * MASS); c.height = Math.round(H * MASS);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      const teil = (sy, sh, dy) => { if (sh > 0) g.drawImage(bild, 0, sy * MASS, bild.width, sh * MASS, 0, dy * MASS, c.width, sh * MASS); };
      let y = 0;
      if (kopfH) { teil(kopf.getBoundingClientRect().top, i > 0 ? briefH : kopfH, 0); y = kopfH; }
      if (i > 0 && spaltenR) { teil(spaltenR.top, spaltenR.height, y); y += spaltenR.height; }
      teil(oben0 + brueche[i], brueche[i + 1] - brueche[i], y);
      // Quittung („letzte“) nur auf der letzten Seite
      for (const fu of fuesse) if (!fu.letzte || i === anzahl - 1) teil(fu.y, fu.h, H - RAND_UNTEN - fu.unten - fu.h);
      // „Seite x / y“ wie @bottom-right im Formular (8 pt, 57 pt vom rechten Rand)
      g.fillStyle = "#000";
      g.font = Math.round(8 * PT * MASS) + "px Arial, Helvetica, sans-serif";
      g.textAlign = "right"; g.textBaseline = "top";
      g.fillText("Seite " + (i + 1) + " / " + anzahl, (B - 57 * PT) * MASS, (H - RAND_UNTEN + 2) * MASS);
      const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9));
      seiten.push({ blob, url: URL.createObjectURL(blob), quer: false });
      c.width = c.height = 0;
    }
    bild.width = bild.height = 0;
    return seiten;
  } finally { f.remove(); }
}
