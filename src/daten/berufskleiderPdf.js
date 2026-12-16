// =================================================================
//  ARBEITSKLEIDER · FORMULAR ZUM AUSFÜLLEN (seit 1.1253.0)
//  Wunsch Patrick 15. Dezember 2026: „mach mir einen export als pdf im
//  hoco layout. alle mitarbeiter sollen ausfüllen können was sie haben.
//  bei denen es noch nicht steht.“
//  A4 quer auf dem Hofer-Briefpapier, gleiche Spalten und Gruppen wie die
//  Übersicht. Was schon erfasst ist, steht grau hinterlegt da; jedes Feld,
//  das noch fehlt, ist leer zum Ausfüllen von Hand (Kästchen „hab ich“,
//  Linie für Grösse und Anzahl). Personen, bei denen schon alles steht,
//  kommen nicht aufs Blatt. Mit Vektoren gezeichnet, damit es scharf druckt.
//  Unter den Spaltenköpfen stehen die Musterbilder der Artikel, damit jeder
//  sieht, welches Stück gemeint ist.
//  Seit 1.1253.1 jede Abteilung auf einem eigenen Blatt (Patrick: „jedes
//  blatt eine abteilung“), damit man die Blätter verteilen kann; die
//  Zeilen werden dafür so niedrig wie nötig.
// =================================================================
import { jsPDF } from "jspdf";
import { alt } from "../bruecke.jsx";
import { BRIEF_HOEHE, briefkopfAufSeite } from "../teile/briefkopf.js";
import { STUECKE, KATEGORIEN, wert, traegt, nachKategorie, musterBild } from "./berufskleider.js";

const B = 297, H = 210, RAND = 12;
const NAME_B = 46, KOPF_H = 9, KAT_H = 6.5;
// Zeilenhöhe je Abteilung: so hoch wie möglich, damit eine Abteilung auf ein Blatt passt
const ZEILE_MAX = 16, ZEILE_MIN = 9.5;
const BLAU = [0, 56, 132];

// Ein Feld gilt als erfasst, wenn das Stück angekreuzt ist und eine Grösse hat
export const feldFertig = (p, s) => traegt(p, s) && !!wert(p, s.k, "g");

// Spalten wie in der Übersicht: nur Stücke, die jemand angekreuzt hat
export const formularSpalten = (liste) => {
  const sp = STUECKE.filter((s) => liste.some((p) => traegt(p, s)));
  return sp.length ? sp : STUECKE;
};

// Nur Personen, bei denen in einer Spalte noch etwas fehlt
export const formularPersonen = (liste, spalten = formularSpalten(liste)) =>
  nachKategorie(liste).filter((p) => spalten.some((s) => !feldFertig(p, s)));

// zumAusfuellen = false (seit 1.1271.0, Patrick: „der pdf export soll auch normal möglich
// sein ohne ausfüllen“): die Übersicht als PDF, alle Personen nach Namen in einer Liste,
// nur was erfasst ist, ohne Kästchen und Schreiblinien
export async function formularPdf(liste, artikel = [], zumAusfuellen = true) {
  const spalten = formularSpalten(liste);
  const leute = zumAusfuellen ? formularPersonen(liste, spalten)
    : [...liste].sort((a, b) => (a.name || "").localeCompare(b.name || "", "de", { numeric: true }));
  if (!leute.length && !zumAusfuellen) { alt.meldung("Noch keine Personen erfasst.", "warn"); return null; }
  if (!leute.length) { alt.meldung("Bei allen ist schon alles erfasst, es gibt nichts auszufüllen.", "gut"); return null; }
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const spB = (B - 2 * RAND - NAME_B) / spalten.length;
  const heute = alt.isoDatum(new Date());
  const heuteCh = heute.slice(8, 10) + "." + heute.slice(5, 7) + "." + heute.slice(0, 4);
  // Musterbilder je Spalte mit Seitenverhältnis; ein kaputtes Bild fällt weg
  const muster = spalten.map((s) => {
    const m = musterBild(artikel, s.k);
    if (!m) return null;
    try { const e = pdf.getImageProperties(m.bild); return { bild: m.bild, v: e.width / e.height, art: e.fileType || "JPEG" }; } catch (f) { return null; }
  });
  const BILD_H = muster.some(Boolean) ? 18 : 0;
  const katName = (k) => (KATEGORIEN.find(([x]) => x === k) || [, k || "Ohne Kategorie"])[1];

  // Kopf einer Seite: Briefkopf, Titel, Spaltenköpfe; gibt die erste freie Höhe zurück
  const seitenKopf = async (erste, abteilung) => {
    await briefkopfAufSeite(pdf, B);
    let y = BRIEF_HOEHE + 8;
    pdf.setTextColor(0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(15);
    pdf.text(zumAusfuellen ? "Arbeitskleider " + abteilung + ": bitte ergänzen" : "Arbeitskleider Übersicht", RAND, y);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(70);
    pdf.text("Stand " + heuteCh, B - RAND, y, { align: "right" });
    if (erste && zumAusfuellen) {
      y += 5;
      pdf.text("Grau hinterlegt steht, was schon erfasst ist. In den leeren Feldern ankreuzen, was du hast, und Grösse und Anzahl eintragen. "
        + "Hast du ein Stück nicht, Feld leer lassen.", RAND, y);
    }
    y += 4;
    pdf.setFillColor(...BLAU);
    pdf.rect(RAND, y, B - 2 * RAND, KOPF_H, "F");
    pdf.setTextColor(255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5);
    pdf.text("NAME", RAND + 2, y + KOPF_H / 2 + 1.2);
    spalten.forEach((s, i) => {
      const t = pdf.splitTextToSize(s.t.toUpperCase(), spB - 3);
      const x = RAND + NAME_B + i * spB + spB / 2;
      pdf.text(t, x, y + KOPF_H / 2 + 1.2 - (t.length - 1) * 1.6, { align: "center" });
    });
    y += KOPF_H;
    if (BILD_H) {
      pdf.setDrawColor(170); pdf.setLineWidth(0.2);
      pdf.rect(RAND, y, B - 2 * RAND, BILD_H);
      pdf.setTextColor(90); pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5);
      pdf.text("Muster", RAND + 2, y + BILD_H / 2 + 1);
      muster.forEach((m, i) => {
        const x0 = RAND + NAME_B + i * spB;
        pdf.line(x0, y, x0, y + BILD_H);
        if (!m) return;
        let h = BILD_H - 2, b = h * m.v;
        if (b > spB - 2) { b = spB - 2; h = b / m.v; }
        pdf.addImage(m.bild, m.art, x0 + (spB - b) / 2, y + (BILD_H - h) / 2, b, h, "bkm" + spalten[i].k, "FAST");
      });
      y += BILD_H;
    }
    return y;
  };

  const kaestchen = (x, y, an) => {
    pdf.setDrawColor(60); pdf.setLineWidth(0.3);
    pdf.rect(x, y, 3.4, 3.4);
    if (an) { pdf.setLineWidth(0.5); pdf.line(x + 0.6, y + 1.8, x + 1.4, y + 2.8); pdf.line(x + 1.4, y + 2.8, x + 2.9, y + 0.6); }
  };
  const linie = (x, y, b) => { pdf.setDrawColor(150); pdf.setLineWidth(0.2); pdf.line(x, y, x + b, y); };

  // Zelle: oben „hab ich“, unten eine Schreiblinie für Grösse und Anzahl
  const zelle = (p, s, x, y, zh) => {
    const g = wert(p, s.k, "g"), n = wert(p, s.k, "n");
    if (feldFertig(p, s)) {
      pdf.setFillColor(236, 239, 244);
      pdf.rect(x, y, spB, zh, "F");
      pdf.setTextColor(0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
      pdf.text(g, x + spB / 2, y + zh / 2 + (n ? 0 : 1.3), { align: "center" });
      if (n) {
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(90);
        pdf.text(n + " Stück", x + spB / 2, y + zh - 1.6, { align: "center" });
      }
      return;
    }
    if (!zumAusfuellen) {
      // Angekreuzt ohne Grösse: Fragezeichen wie in der Übersicht, sonst leer
      if (traegt(p, s)) {
        pdf.setTextColor(150); pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
        pdf.text("?", x + spB / 2, y + zh / 2 + (n ? 0 : 1.3), { align: "center" });
        if (n) { pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(90); pdf.text(n + " Stück", x + spB / 2, y + zh - 1.6, { align: "center" }); }
      }
      return;
    }
    // Leer zum Ausfüllen; ist das Stück schon angekreuzt, steht der Haken schon da
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(40);
    kaestchen(x + 2, y + 1.2, traegt(p, s));
    pdf.text("hab ich", x + 6.6, y + 3.9);
    const lx = x + 2, by = y + zh - 1.6;
    const anzX = x + spB - 15;
    pdf.text("Grösse", lx, by);
    linie(lx + 9.5, by + 0.3, anzX - lx - 11);
    pdf.text("Anz.", anzX, by);
    linie(anzX + 6, by + 0.3, x + spB - 2 - anzX - 6);
    if (n) { pdf.setTextColor(0); pdf.text(n, anzX + 7, by - 0.3); }
  };

  // Je Abteilung ein eigenes Blatt
  const unten = H - 12;
  const gruppen = [];
  leute.forEach((p) => { const k = zumAusfuellen ? p.kategorie || "" : "alle"; const g = gruppen[gruppen.length - 1];
    if (g && g.k === k) g.leute.push(p); else gruppen.push({ k, leute: [p] }); });
  for (let gi = 0; gi < gruppen.length; gi++) {
    const { k, leute: wer } = gruppen[gi];
    if (gi) pdf.addPage();
    let y = await seitenKopf(true, katName(k));
    // Übersicht: feste, niedrige Zeilen über mehrere Blätter; Formular: eine Abteilung je Blatt
    const zh = zumAusfuellen ? Math.max(ZEILE_MIN, Math.min(ZEILE_MAX, (unten - y - KAT_H) / wer.length)) : 10;
    let fortsetzung = false;
    for (let i = 0; i < wer.length; i++) {
      // Passt sie trotz niedriger Zeilen nicht, geht es auf einem Folgeblatt weiter
      if (i && y + zh > unten) { pdf.addPage(); y = await seitenKopf(false, katName(k)); fortsetzung = true; }
      if (!i || fortsetzung) {
        pdf.setFillColor(214, 222, 236);
        pdf.rect(RAND, y, B - 2 * RAND, KAT_H, "F");
        pdf.setTextColor(...BLAU); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5);
        pdf.text((zumAusfuellen ? katName(k).toUpperCase() : "ALLE PERSONEN") + (fortsetzung ? " (Fortsetzung)" : "") + "  ·  " + wer.length + " Personen", RAND + 2, y + KAT_H / 2 + 1.2);
        y += KAT_H; fortsetzung = false;
      }
      const p = wer[i];
      pdf.setTextColor(0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(9.5);
      const nz = pdf.splitTextToSize(p.name || "(ohne Name)", NAME_B - 4).slice(0, 2);
      pdf.text(nz, RAND + 2, y + zh / 2 + 1.2 - (nz.length - 1) * 1.8);
      spalten.forEach((s, j) => zelle(p, s, RAND + NAME_B + j * spB, y, zh));
      // Gitter
      pdf.setDrawColor(170); pdf.setLineWidth(0.2);
      pdf.line(RAND, y + zh, B - RAND, y + zh);
      for (let j = 0; j <= spalten.length; j++) pdf.line(RAND + NAME_B + j * spB, y, RAND + NAME_B + j * spB, y + zh);
      pdf.line(RAND, y, RAND, y + zh); pdf.line(B - RAND, y, B - RAND, y + zh);
      y += zh;
    }
  }
  // Fusszeile mit Seitenzahl
  const seiten = pdf.getNumberOfPages();
  for (let i = 1; i <= seiten; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(110);
    pdf.text("Hofer + Co. · Arbeitskleider" + (zumAusfuellen ? " · ausgefüllt zurück ins Büro" : ""), RAND, H - 6);
    pdf.text("Seite " + i + " von " + seiten, B - RAND, H - 6, { align: "right" });
  }
  pdf.save((zumAusfuellen ? "Arbeitskleider zum Ausfüllen " : "Arbeitskleider Übersicht ") + heute + ".pdf");
  return pdf;
}
