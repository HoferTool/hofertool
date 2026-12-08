// =================================================================
//  LEERES PRÜFPROTOKOLL ZUM AUSFÜLLEN VON HAND (seit 1.1036.0)
//  Wunsch Patrick 3. Dezember 2026: „ohne Toleranz oder sonst was“, „nur für
//  ein Teil und noch ein längeres Feld für eventuelle Notizen“. Gebraucht in
//  QS → Prüfberichte → Vorlage → Drucken und im Pad bei PP QS (Rüsten).
//  Nur Nr., Soll, eine breite Spalte Ist, Prüfmittel/Hinweis, darunter
//  Notizen und Datum/Visum. Die schweren Teile (Briefkopf, PDF) kommen erst
//  beim Drucken, damit das Pad schnell bleibt.
// =================================================================
import { alt } from "../../bruecke.jsx";
import { pmAnzeige, bildVon, materialZeileHtml, ohneWerkstoff, materialZeileText } from "../../daten/pruefbericht.js";
import { gdtHtml } from "../../teile/zeichenListe.js";

const h = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const sollHtml = (z) => (bildVon(z) ? '<img class="pb-massbild" style="max-height:12mm;max-width:45mm;display:block" src="' + h(bildVon(z)) + '" alt="">' : "") + gdtHtml(h(z.soll));

// felder: [[Name, Wert], …] für den Kopf; zeilen wie im Prüfbericht (mit Abschnitten)
export async function leerProtokollDrucken({ titel, felder, zeilen, datei, material }) {
  const [{ STIL, briefkopf }, { blattPdf }] = await Promise.all([import("./achtdBlatt.js"), import("./achtdPdf.js")]);
  const kf = (felder || []).filter(([, x]) => x).map(([n, x]) => "<div><small>" + h(n) + "</small><b>" + h(x) + "</b></div>").join("");
  // Werkstoff-Zeile der Vorlage oben in die Material-Zeile statt als Mass (seit 1.1113.0)
  const reihen = ohneWerkstoff(zeilen).map((z) => ("abschnitt" in z)
    ? "<tr class='ab'><td colspan='4'>" + h(z.abschnitt) + "</td></tr>"
    : "<tr><td>" + h(z.nr) + "</td><td>" + sollHtml(z) + "</td><td>" + (z.art === "io" ? "<span style='font-size:13pt'>☐ i.O. &nbsp; ☐ n.i.O.</span>" : "") + "</td><td>" + h(pmAnzeige(z)) + "</td></tr>").join("");
  const html = "<style>" + STIL + "</style><style>.pbp{font-family:Arial,sans-serif;color:#111;font-size:10pt}.pbp h1{font-size:15pt;margin:0 0 6px;color:#003884}.pbp .pbp-kf{display:grid;grid-template-columns:repeat(4,1fr);gap:3px 12px;margin-bottom:8px}.pbp .pbp-kf small{color:#666;display:block;font-size:8pt}.pbp table{width:100%;border-collapse:collapse}.pbp th,.pbp td{border:1px solid #999;padding:2px 4px;text-align:left;font-size:9pt;height:7mm}.pbp th{background:#e8eef6}.pbp tr.ab td{background:#f3f3f3;font-weight:700}.pbp .pbp-ist{width:28%}.pbp .pbp-notiz{margin-top:10px;border:1px solid #999;min-height:45mm;padding:3px 5px;break-inside:avoid}.pbp .pbp-notiz small{color:#666;font-size:8pt}.pbp .pbp-fuss{display:flex;gap:24px;margin-top:10px}.pbp .pbp-fuss div{flex:1;border-bottom:1px solid #999;padding-top:8mm;font-size:8pt;color:#666}</style>"
    + briefkopf() + "<div class='inhalt pbp'><h1>" + h(titel) + "</h1><div class='pbp-kf'>" + kf + "</div>" + materialZeileHtml({}, materialZeileText(zeilen, material)) + "<table><thead><tr><th>Nr.</th><th>Soll</th>"
    + "<th class='pbp-ist'>Ist</th><th>Prüfmittel/Hinweis</th></tr></thead><tbody>" + reihen + "</tbody></table>"
    + "<div class='pbp-notiz'><small>Notizen</small></div>"
    + "<div class='pbp-fuss'><div>Datum</div><div>Visum</div></div></div>";
  const blob = await blattPdf(html, titel);
  alt.betrachter(URL.createObjectURL(blob), datei || titel + ".pdf", true);
}
