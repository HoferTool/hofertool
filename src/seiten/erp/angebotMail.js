// =================================================================
//  ANGEBOT PER MAIL (seit 1.1226.0)
//  Patrick 14. Dezember 2026: „für das angebot brauche ich auch den knopf
//  per mail....speichern müssen wir hier nicht“. Wie bei AB und Rechnung:
//  PDF aus dem Formular, dazu eine .eml-Datei, die Outlook als fertige
//  Nachricht öffnet. Anders als bei der AB wird nichts in einem Ordner
//  abgelegt und darum auch nicht nachgefragt.
// =================================================================
import { alt } from "../../bruecke.jsx";
import { formularPdf, b64Text, zeilen76, b64Blob, herunterladen } from "./rechnungMail.js";

// Empfänger: Ansprechpartner aus „Ihr Zeichen“ (mit Mail), sonst die allgemeine Mail des Kunden
export function angebotEmpfaenger(partner, kopf) {
  const pd = (partner && partner.daten) || {};
  const zeichen = String((kopf || {}).zeichen || "").trim().toLowerCase();
  const k = zeichen && (pd.kontakte || []).find((x) => x && x.mail && String(x.name || "").trim().toLowerCase() === zeichen);
  const roh = (k && k.mail) || pd.mail || "";
  return String(roh).split(/[;,\s]+/).filter((x) => x.includes("@"));
}

export function angebotMailText(kopf, nr, datum) {
  const q = kopf || {};
  const name = (alt.meinName && alt.meinName()) || "";
  return "Sehr geehrte Damen und Herren,\n\n"
    + "besten Dank für Ihre Anfrage" + (q.anfrage_nr ? " " + q.anfrage_nr : "") + ". "
    + "Anbei erhalten Sie unser Angebot " + (nr || "") + " vom " + datum + ".\n\n"
    + "Für Fragen stehen wir Ihnen gerne zur Verfügung.\n\n"
    + "Mit freundlichen Grüssen\n"
    + (name ? name + "\n" : "")
    + "Hofer + Co Präzisionsdrehteile AG\n";
}

const kopfWort = (t) => "=?UTF-8?B?" + b64Text(t) + "?=";

// Mail-Entwurf (.eml) mit einem PDF; Outlook öffnet ihn dank „X-Unsent“ als neue Nachricht.
// Gemeinsam für Angebot und Bestellung (bestellMail.js).
export async function emlBauen({ an, betreff, text, anhang, pdf }) {
  const g = "----=_Hofer_M" + Date.now() + Math.random().toString(36).slice(2, 8);
  return [
    "To: " + an.join(", "),
    "Subject: " + kopfWort(betreff),
    "X-Unsent: 1",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + g + '"',
    "",
    "--" + g,
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    zeilen76(b64Text(text.replace(/\r?\n/g, "\r\n"))),
    "",
    "--" + g,
    'Content-Type: application/pdf; name="' + kopfWort(anhang) + '"',
    'Content-Disposition: attachment; filename="' + kopfWort(anhang) + '"',
    "Content-Transfer-Encoding: base64",
    "",
    zeilen76(await b64Blob(pdf)),
    "",
    "--" + g + "--",
    "",
  ].join("\r\n");
}

// args wie bei angebotDrucken; partner = Kunde aus dem Kundenstamm (oder null)
export async function angebotMailen(args, partner, win) {
  alt.meldung("Angebot wird vorbereitet …");
  const { angebotHtml } = await import("./formulare.js");
  const blatt = await angebotHtml(args);
  const pdf = await formularPdf(blatt.html);
  const kopf = (args.k && args.k.kopf) || {};
  const nr = String(args.nr || "").trim();
  const an = angebotEmpfaenger(partner, kopf);
  const name = "Angebot" + (nr ? " " + nr : "");
  const anhang = name + ".pdf";
  const betreff = name + (kopf.anfrage_nr ? " zu Ihrer Anfrage " + kopf.anfrage_nr : "");
  const text = angebotMailText(kopf, nr, args.datumText(new Date().toISOString().slice(0, 10)));
  const eml = await emlBauen({ an, betreff, text, anhang, pdf });
  const m = { eml, an, name: name + ".eml", anhang, betreff, text, groesse: pdf.size };
  if (window.TEST) window.TEST.angebotMail = m;
  herunterladen(new Blob([eml], { type: "message/rfc822" }), m.name, win);
  alt.meldung("Die Mail geht in Outlook auf.", "gut");
  if (!an.length) alt.meldung("Beim Kunden ist keine Mailadresse hinterlegt: bitte in Outlook eintragen.", "warn");
  return m;
}
