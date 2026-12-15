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
// =================================================================
import { jsPDF } from "jspdf";
import { alt } from "../bruecke.jsx";
import { BRIEF_HOEHE, briefkopfAufSeite } from "../teile/briefkopf.js";
import { STUECKE, KATEGORIEN, wert, traegt, nachKategorie, musterBild } from "./berufskleider.js";

const B = 297, H = 210, RAND = 12;
const NAME_B = 46, KOPF_H = 9, ZEILE_H = 14, KAT_H = 6.5;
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

export async function formularPdf(liste, artikel = []) {
  const spalten = formularSpalten(liste);
  const leute = formularPersonen(liste, spalten);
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
  const BILD_H = muster.some(Boolean) ? 20 : 0;
  const katName = (k) => (KATEGORIEN.find(([x]) => x === k) || [, k || "Ohne Kategorie"])[1];

  // Kopf einer Seite: Briefkopf, Titel, Spaltenköpfe; gibt die erste freie Höhe zurück
  const seitenKopf = async (erste) => {
    await briefkopfAufSeite(pdf, B);
    let y = BRIEF_HOEHE + 8;
    pdf.setTextColor(0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(15);
    pdf.text("Arbeitskleider: bitte ergänzen", RAND, y);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(8.5); pdf.setTextColor(70);
    pdf.text("Stand " + heuteCh, B - RAND, y, { align: "right" });
    if (erste) {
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

  const zelle = (p, s, x, y) => {
    const g = wert(p, s.k, "g"), n = wert(p, s.k, "n");
    if (feldFertig(p, s)) {
      pdf.setFillColor(236, 239, 244);
      pdf.rect(x, y, spB, ZEILE_H, "F");
      pdf.setTextColor(0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(11);
      pdf.text(g, x + spB / 2, y + 6.3, { align: "center" });
      if (n) {
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(90);
        pdf.text(n + " Stück", x + spB / 2, y + 10.8, { align: "center" });
      }
      return;
    }
    // Leer zum Ausfüllen; ist das Stück schon angekreuzt, steht der Haken schon da
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(40);
    kaestchen(x + 2, y + 1.6, traegt(p, s));
    pdf.text("hab ich", x + 6.6, y + 4.3);
    const lx = x + 2, lb = spB - 4;
    pdf.text("Grösse", lx, y + 8.6);
    linie(lx + 9.5, y + 8.9, lb - 9.5);
    pdf.text("Anzahl", lx, y + 12.6);
    linie(lx + 9.5, y + 12.9, lb - 9.5);
    if (n) { pdf.setTextColor(0); pdf.text(n, lx + 11, y + 12.3); }
  };

  let y = await seitenKopf(true);
  const unten = H - 12;
  let kat = null;
  for (const p of leute) {
    const k = p.kategorie || "";
    const neueKat = k !== kat;
    // Person nie von ihrer Gruppenüberschrift trennen
    if (y + ZEILE_H + (neueKat ? KAT_H : 0) > unten) { pdf.addPage(); y = await seitenKopf(false); kat = null; }
    if (k !== kat) {
      pdf.setFillColor(214, 222, 236);
      pdf.rect(RAND, y, B - 2 * RAND, KAT_H, "F");
      pdf.setTextColor(...BLAU); pdf.setFont("helvetica", "bold"); pdf.setFontSize(8.5);
      pdf.text(katName(k).toUpperCase() + (neueKat ? "" : " (Fortsetzung)"), RAND + 2, y + KAT_H / 2 + 1.2);
      y += KAT_H; kat = k;
    }
    pdf.setTextColor(0); pdf.setFont("helvetica", "bold"); pdf.setFontSize(9.5);
    pdf.text(pdf.splitTextToSize(p.name || "(ohne Name)", NAME_B - 4).slice(0, 2), RAND + 2, y + 6);
    spalten.forEach((s, i) => zelle(p, s, RAND + NAME_B + i * spB, y));
    // Gitter
    pdf.setDrawColor(170); pdf.setLineWidth(0.2);
    pdf.line(RAND, y + ZEILE_H, B - RAND, y + ZEILE_H);
    for (let i = 0; i <= spalten.length; i++) pdf.line(RAND + NAME_B + i * spB, y, RAND + NAME_B + i * spB, y + ZEILE_H);
    pdf.line(RAND, y, RAND, y + ZEILE_H); pdf.line(B - RAND, y, B - RAND, y + ZEILE_H);
    y += ZEILE_H;
  }

  // Fusszeile mit Seitenzahl
  const seiten = pdf.getNumberOfPages();
  for (let i = 1; i <= seiten; i++) {
    pdf.setPage(i);
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(7.5); pdf.setTextColor(110);
    pdf.text("Hofer + Co. · Arbeitskleider · ausgefüllt zurück ins Büro", RAND, H - 6);
    pdf.text("Seite " + i + " von " + seiten, B - RAND, H - 6, { align: "right" });
  }
  pdf.save("Arbeitskleider zum Ausfüllen " + heute + ".pdf");
  return pdf;
}
