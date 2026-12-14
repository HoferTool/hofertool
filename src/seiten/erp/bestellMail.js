// =================================================================
//  BESTELLUNG PER MAIL (seit 1.1226.0)
//  Patrick 14. Dezember 2026: „bei bestellung brauche ich auch den knopf per
//  mail, ohne speichern“. Wie beim Angebot (angebotMail.js): PDF aus dem
//  Formular und eine .eml-Datei für Outlook, keine Ablage, keine Rückfrage.
//  Empfänger wie bei der AB: Ansprechpartner aus „Ihr Zeichen“, sonst die
//  allgemeine Mail des Lieferanten.
// =================================================================
import { alt } from "../../bruecke.jsx";
import { datumText } from "../../daten/erp.js";
import { formularPdf, herunterladen } from "./rechnungMail.js";
import { abEmpfaenger } from "./abMail.js";
import { emlBauen } from "./angebotMail.js";

export function bestellMailText(b) {
  const name = (alt.meinName && alt.meinName()) || "";
  return "Sehr geehrte Damen und Herren,\n\n"
    + "anbei erhalten Sie unsere Bestellung " + b.nr + " vom " + datumText(b.datum) + ".\n\n"
    + "Mit freundlichen Grüssen\n"
    + (name ? name + "\n" : "")
    + "Hofer + Co Präzisionsdrehteile AG\n";
}

export async function bestellungMailen(d, b, win) {
  alt.meldung("Bestellung wird vorbereitet …");
  const { beHtml } = await import("./formulare.js");
  const blatt = await beHtml(d, b);
  const pdf = await formularPdf(blatt.html);
  const an = abEmpfaenger(d, b);
  const name = "Bestellung " + b.nr;
  const anhang = name + ".pdf";
  const text = bestellMailText(b);
  const eml = await emlBauen({ an, betreff: name, text, anhang, pdf });
  const m = { eml, an, name: name + ".eml", anhang, betreff: name, text, groesse: pdf.size };
  if (window.TEST) window.TEST.bestellMail = m;
  herunterladen(new Blob([eml], { type: "message/rfc822" }), m.name, win);
  alt.meldung("Die Mail geht in Outlook auf.", "gut");
  if (!an.length) alt.meldung("Beim Lieferanten ist keine Mailadresse hinterlegt: bitte in Outlook eintragen.", "warn");
  return m;
}
