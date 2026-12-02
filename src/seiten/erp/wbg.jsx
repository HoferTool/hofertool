// =================================================================
//  WBG (WARENBEGLEITSCHEIN) AUS DEM FA (seit 1.994.0)
//  Patrick 1. Dezember 2026: WBGs kommen nicht mehr aus dem WBG-Pool
//  (Gewatec), sondern aus dem FA im HOFER-ERP, „exakt gleich“ wie bisher.
//  Darum eine echte PDF mit Text im Format der Gewatec-WBG (148 × 105 mm
//  quer, Arial bzw. Helvetica, gleiche Lage der Felder): Waschprogramm
//  und Index lesen die Planwand und das Pad weiterhin aus dem Text
//  (src/daten/waschprog.js), und „Beim Auftrag ablegen“ legt sie wie
//  eine WBG aus dem Pool beim Auftrag ab (Dokumente, Art wbg).
//  Die Kunden-Auftrag Nr. steht seit 1.1000.0 unten, wenn der FA mit einem
//  Auftrag verknüpft ist, sonst „Lager-FA“ (Patrick 2. Dezember 2026).
// =================================================================
import { jsPDF } from "jspdf";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { Betrachter } from "../../teile/Betrachter.jsx";
import { faDaten } from "./faDaten.js";

const B = 419.52, H = 297.6; // Seitengrösse der Gewatec-WBG in pt
// Grundlinie aus der Oberkante wie in der Gewatec-PDF (Arial: Oberlänge 0.905)
const gl = (oben, gr) => oben + 0.905 * gr;

export function wbgPdf(f) {
  const doc = new jsPDF({ unit: "pt", format: [B, H], orientation: "landscape" });
  const t = (x, oben, gr, text, fett) => {
    if (!text) return;
    doc.setFont("helvetica", fett ? "bold" : "normal"); doc.setFontSize(gr);
    doc.text(String(text), x, gl(oben, gr));
  };
  // Kopf: WBG mit FA Nr., Ho+Co Nr.
  t(17.88, 15.3, 13, "WBG", true); t(79.08, 15.3, 13, f.nr, true);
  t(201.6, 15.3, 13, "Ho+Co Nr.", true); t(299.16, 15.3, 13, f.hoco, true);
  // Artikel Bezeichnung, daneben das Material (umbricht wie im Gewatec)
  t(19.44, 100.94, 10, "Artikel Bezeichnung");
  t(143.88, 99.74, 10, "Material :");
  if (f.material) {
    doc.setFont("helvetica", "bold"); doc.setFontSize(10);
    const zeilen = doc.splitTextToSize(f.material, B - 209.88 - 18).slice(0, 2);
    zeilen.forEach((z, i) => doc.text(z, 209.88, gl(100.1 + i * 14.16, 10)));
  }
  t(19.44, 118.1, 10, f.bezeichnung, true);
  // Zeichnung mit Index (Planwand und Pad lesen „Ind.“ von hier), Kunden-Artikel, Werkstoff-Nr.
  t(19.44, 141.74, 10, "Z-Nr.:");
  t(143.88, 141.74, 10, [f.zNr, f.idx ? "Ind. " + f.idx : ""].filter(Boolean).join(" "));
  t(19.44, 159.74, 10, "K-Art. -Nr.:"); t(143.88, 159.74, 10, f.kArt);
  t(281.16, 159.74, 10, "Material:"); t(326, 159.74, 10, f.wkstNr);
  t(19.44, 193.58, 10, "Waschprog-Nr.:"); t(143.88, 193.58, 10, f.waschprog);
  t(19.44, 218.3, 10, "Verpackungsart:"); t(143.88, 219.14, 10, f.verpackung);
  // Kundenauftrag, wenn der FA damit verknüpft ist, sonst „Lager-FA“ (seit 1.1000.0, Patrick 2. Dezember 2026)
  t(19.44, 240.3, 10, "Kd.-Auftrag:");
  t(143.88, 240.3, 10, f.kAuftrag ? f.kAuftrag + (f.ihreNr ? "  (Best. " + f.ihreNr + ")" : "") : "Lager-FA", !!f.kAuftrag);
  doc.setProperties({ title: "WBG " + f.nr + "_" + f.hoco, creator: "HOFER-ERP" });
  return doc.output("blob");
}

export const wbgDateiname = (f) => "WBG " + f.nr + "_" + f.hoco + ".pdf";

// Was auf der WBG fehlt, als kurzer Hinweis im Betrachter
function luecken(f) {
  return [!f.waschprog && "Waschprog-Nr.", !f.verpackung && "Verpackungsart", !f.zNr && "Z-Nr.", !f.kArt && "K-Art.-Nr."].filter(Boolean);
}

// WBG im Betrachter zeigen: drucken auf dem WBG-Drucker wie eine WBG aus dem Pool,
// „Beim Auftrag ablegen“ legt sie beim Auftrag der Planwand ab (ersetzt die alte)
export function wbgZeigen(d, b) {
  let f;
  try { f = faDaten(d, b); } catch (e) { alt.meldung("WBG ging nicht: " + ((e && e.message) || e), "fehler"); return; }
  if (!f.hoco) { alt.meldung("Der FA hat keinen Artikel.", "warn"); return; }
  const blob = wbgPdf(f);
  const url = URL.createObjectURL(blob);
  const fehlt = luecken(f);
  const ablegen = async (zu) => {
    try {
      const datei = new File([blob], wbgDateiname(f), { type: "application/pdf" });
      const z = alt.dokErkennen(datei.name, []);
      await alt.dokHochladen(datei, { ...z, art: "wbg", fa: f.nr, hoco: f.hoco }, "erp");
      alt.meldung("WBG beim Auftrag abgelegt.", "gut");
      zu();
    } catch (e) { alt.meldung("Ablegen ging nicht: " + ((e && e.message) || e), "fehler"); }
  };
  fensterOeffnen((zu) => <Betrachter adresse={url} titel={"WBG FA " + f.nr} art="pdf" wbg zu={() => { URL.revokeObjectURL(url); zu(); }}
    hinweis={fehlt.length ? "Fehlt im Artikel: " + fehlt.join(", ") : ""}
    knoepfe={alt.darfSchreiben && alt.darfSchreiben()
      ? <button type="button" className="knopf knopf--klein" data-erp-wbg-ablegen="" onClick={() => ablegen(zu)}>Beim Auftrag ablegen</button> : null} />,
  null, "betrachter-huelle");
}
