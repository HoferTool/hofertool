// =================================================================
//  8D-Report als PDF (seit 1.748.0). Das Blatt selbst steht in
//  achtdBlatt.js (auch für die Vorschau); hier nur das Zerlegen in
//  A4-Seiten. Lädt erst beim Erstellen.
// =================================================================
import html2canvas from "html2canvas-pro";
import { jsPDF } from "jspdf";
import { STIL, achtdHtml, unterschriftSchrift } from "./achtdBlatt.js";
import { BRIEF_HOEHE, briefkopfAufSeite } from "../../teile/briefkopf.js";

export { achtdHtml };
const MM = 96 / 25.4;
const BREITE = 210, HOEHE = 297, UNTEN = 14;
// Seit 1.781.0 auch auf den Folgeseiten das Briefpapier oben, der Inhalt darunter
const OBEN = BRIEF_HOEHE + 8;

// Seit 1.786.0: Stellen unter Tabellenzeilen merken sich, damit die
// nächste Seite die Linie über der Zeile nochmals zeigt (sonst begann
// Seite 2 mit offenen Zellen ohne obere Linie).
// Seit 1.1027.0: Tabellenköpfe (thead) mit Lage, damit eine Tabelle, die
// über eine Seite hinausgeht, auf der nächsten Seite ihren Kopf nochmals
// zeigt; direkt unter einem Kopf wird nie getrennt (sonst stünde er allein
// unten auf der Seite).
// Seit 1.1031.1 wird alles in der Kopie gemessen, die html2canvas zum Malen
// baut (onclone), nicht mehr im eigenen Dokument: auf manchen Geräten lag
// die Kopie ein paar Pixel anders (Patrick 3. Dezember 2026, Prüfprotokoll
// 10007-0414: Zeile 34 halb abgeschnitten, Tabellenkopf auf Seite 2 halb
// weg und Zeile 35 überdeckt). Gemessen wird dort, wo auch gemalt wird.
function vermessen(blatt) {
  const oben = blatt.getBoundingClientRect().top;
  const s = new Set();
  const zeilen = new Set();
  const koepfe = [];
  const kopfEnden = new Set();
  blatt.querySelectorAll("table").forEach((t) => {
    const k = t.tHead;
    if (!k) return;
    const a = k.getBoundingClientRect(), b = t.getBoundingClientRect();
    if (!a.height) return;
    koepfe.push({ von: Math.floor(a.top - oben) - 1, bis: Math.ceil(a.bottom - oben) + 1, ende: Math.ceil(b.bottom - oben) });
    kopfEnden.add(Math.ceil(a.bottom - oben) + 1);
  });
  blatt.querySelectorAll("tr").forEach((x) => {
    const q = x.getBoundingClientRect();
    if (q.height) zeilen.add(Math.ceil(q.bottom - oben) + 1);
  });
  blatt.querySelectorAll("p, li, ul, tr, .pbp-kf, .pbp-fuss, .pbp-abschluss, .zwei, .kacheln, .ablauf, .titel, .fakten > div, .karte, .wirk, .dbilder figure, .unterschrift").forEach((x) => {
    const q = x.getBoundingClientRect();
    if (q.height) s.add(Math.ceil(q.bottom - oben) + 1);
  });
  blatt.querySelectorAll(".sk").forEach((x) => s.add(Math.floor(x.getBoundingClientRect().top - oben) - 2));
  // Erzwungene neue Seite (.pdf-neue-seite, seit 1.978.0 vor jedem
  // angefügten Keyence-Bericht im Prüfprotokoll)
  const zwang = [...blatt.querySelectorAll(".pdf-neue-seite")].map((x) => Math.floor(x.getBoundingClientRect().top - oben)).filter((x) => x > 0);
  return {
    stellen: [...s].filter((x) => x > 0 && !kopfEnden.has(x)).sort((a, b) => a - b),
    zeilen, koepfe, zwang,
    gesamt: Math.max(1, Math.ceil(blatt.getBoundingClientRect().height)),
  };
}

export async function achtdPdf(w, fuss) {
  await unterschriftSchrift();
  return blattPdf("<style>" + STIL + "</style>" + achtdHtml(w), fuss);
}

// Ein Blatt mit dem Briefkopf über die ganze Breite (Hofer-Briefpapier),
// in A4-Seiten zerlegt. Auch für die Prüfprotokolle.
// quer: A4 im Querformat (AQL-Protokoll seit 1.1109.0, mehr Platz für Spalten)
// ohneNummer: keine „Seite x von y“ (wer mehrere Teile zusammenfügt, nummeriert selbst)
export async function blattPdf(html, fuss, { quer = false, ohneNummer = false } = {}) {
  const BREITE = quer ? 297 : 210, HOEHE = quer ? 210 : 297, LAGE = quer ? "landscape" : "portrait";
  const breite = BREITE * MM;
  const huelle = document.createElement("div");
  huelle.setAttribute("aria-hidden", "true");
  huelle.className = "hell-bleibt";
  huelle.style.cssText = "position:fixed;left:-30000px;top:0;pointer-events:none;background:#fff;overflow:hidden;width:" + breite + "px";
  const blatt = document.createElement("div");
  blatt.className = "rkpdf";
  // flow-root, damit der obere Rand des Briefkopfs (5 mm seit 1.997.0) nicht
  // mit dem negativen Rand beim Zerlegen zusammenfällt: sonst rutschte ab
  // Seite 2 alles 5 mm nach unten und die letzte Zeile wurde abgeschnitten
  // (Patrick 2. Dezember 2026, Keyence-Bericht, Zeile 10 halb).
  blatt.style.cssText = "display:flow-root;width:" + breite + "px";
  blatt.innerHTML = html;
  huelle.appendChild(blatt);
  document.body.appendChild(huelle);
  try {
    try { await document.fonts.ready; } catch (f) { /* dann so */ }
    await Promise.all([...blatt.querySelectorAll("img")].map((b) => b.complete ? null
      : new Promise((ok) => { b.onload = ok; b.onerror = ok; setTimeout(ok, 5000); })));
    const aufnahme = async (von, h, onclone) => {
      huelle.style.height = h + "px";
      blatt.style.marginTop = -von + "px";
      return html2canvas(huelle, { scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false,
        width: breite, height: h, windowWidth: Math.ceil(breite) + 40, onclone });
    };
    // Vermessen in der Kopie (ein Bild von 1 Pixel Höhe, kostet kaum Zeit);
    // klappt das nicht, im eigenen Dokument
    let m = null;
    try {
      await aufnahme(0, 1, (doc, el) => {
        const b = (el && el.querySelector(".rkpdf")) || doc.querySelector(".rkpdf");
        if (b) m = vermessen(b);
      });
    } catch (f) { m = null; }
    if (!m || m.gesamt < 2) m = vermessen(blatt);
    const { stellen, zeilen: zeilenStellen, koepfe: tabellenKoepfe, zwang, gesamt } = m;
    // Seite 1 beginnt ganz oben mit dem Balken, die weiteren mit Rand oben
    const enden = [];
    let ab = 0;
    let kopf = null; // Tabellenkopf, der oben auf der Seite wiederholt wird
    while (ab < gesamt - 1) {
      const seite = (HOEHE - UNTEN - (enden.length ? OBEN : 0)) * MM - (kopf ? kopf.bis - kopf.von : 0);
      const grenze = ab + seite;
      const z = zwang.find((x) => x > ab + 5 && x <= Math.min(grenze, gesamt));
      if (z) { enden.push([ab, z, kopf]); ab = z; kopf = null; continue; }
      if (grenze >= gesamt) { enden.push([ab, gesamt, kopf]); break; }
      // Nur an Zeilen- und Absatzgrenzen trennen; reicht die Seite nicht bis
      // 40 %, dann an der letzten Grenze überhaupt, erst ganz zuletzt mitten durch
      let passend = stellen.filter((s) => s > ab + seite * 0.4 && s <= grenze);
      if (!passend.length) passend = stellen.filter((s) => s > ab + 20 && s <= grenze);
      const ende = passend.length ? passend[passend.length - 1] : Math.floor(grenze);
      enden.push([ab, ende, kopf]);
      // Geht es mitten in einer Tabelle weiter, kommt ihr Kopf nochmals
      kopf = tabellenKoepfe.find((k) => ende >= k.bis && ende < k.ende - 2) || null;
      ab = !kopf && zeilenStellen.has(ende) ? ende - 3 : ende;
    }
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: LAGE, compress: true });
    const kopfBilder = new Map();
    for (let n = 0; n < enden.length; n++) {
      const [von, bis, kopf] = enden[n];
      const h = Math.max(1, bis - von);
      let y = n ? OBEN : 0;
      if (n) { pdf.addPage("a4", LAGE); await briefkopfAufSeite(pdf, BREITE); }
      if (kopf) {
        if (!kopfBilder.has(kopf)) kopfBilder.set(kopf, (await aufnahme(kopf.von, kopf.bis - kopf.von)).toDataURL("image/jpeg", 0.9));
        pdf.addImage(kopfBilder.get(kopf), "JPEG", 0, y, BREITE, (kopf.bis - kopf.von) / MM);
        y += (kopf.bis - kopf.von) / MM;
      }
      const bild = await aufnahme(von, h);
      pdf.addImage(bild.toDataURL("image/jpeg", 0.9), "JPEG", 0, y, BREITE, h / MM);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(130);
      pdf.text(fuss, 14, HOEHE - 7);
      if (!ohneNummer) pdf.text("Seite " + (n + 1) + " von " + enden.length, BREITE - 14, HOEHE - 7, { align: "right" });
    }
    pdf.setProperties({ title: fuss, creator: "HoferTool" });
    return pdf.output("blob");
  } finally {
    huelle.remove();
  }
}

// Mehrere PDF-Teile (z. B. Hochformat und Querformat) zu einem PDF, dann
// „Seite x von y“ über alles (seit 1.1122.0, AQL-Messdaten quer)
export async function pdfTeileZusammen(blobs, fuss) {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const ziel = await PDFDocument.create();
  for (const b of blobs) {
    if (!b) continue;
    const q = await PDFDocument.load(await b.arrayBuffer());
    (await ziel.copyPages(q, q.getPageIndices())).forEach((s) => ziel.addPage(s));
  }
  const schrift = await ziel.embedFont(StandardFonts.Helvetica);
  const seiten = ziel.getPages(), pt = 72 / 25.4;
  seiten.forEach((s, i) => {
    const t = "Seite " + (i + 1) + " von " + seiten.length;
    s.drawText(t, { x: s.getWidth() - 14 * pt - schrift.widthOfTextAtSize(t, 8), y: 7 * pt - 2, size: 8, font: schrift, color: rgb(130 / 255, 130 / 255, 130 / 255) });
  });
  ziel.setTitle(fuss); ziel.setCreator("HoferTool");
  return new Blob([await ziel.save({ useObjectStreams: false })], { type: "application/pdf" });
}
