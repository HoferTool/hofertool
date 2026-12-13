// =================================================================
//  RECHNUNG PER MAIL (seit 1.1212.0)
//  Patrick 13. Dezember 2026: „es müssen die rechnungen separat mit der
//  rechnungsnummer als dateinamen generiert werden. das mail muss wie im
//  bild aussehen“ (Bild: Outlook, An = Rechnungsmail des Kunden, Betreff
//  „Rechnung 2026009634“, Anhang „Rechnung2026009634.pdf“, kurzer Text
//  von der Buchhaltung). Eine Web-App kann Outlook nicht selbst öffnen;
//  darum je Rechnung eine .eml-Datei mit „X-Unsent: 1“: ein Doppelklick
//  öffnet sie in Outlook als fertige neue Nachricht zum Senden (wie die
//  Ferien-Termine, ferienTermin.js). Das PDF entsteht aus denselben
//  Seitenbildern wie der Druck über den Pool-Rechner (formularSeiten.js).
// =================================================================
import { jsPDF } from "jspdf";
import { alt } from "../../bruecke.jsx";
import { formularSeiten } from "./formularSeiten.js";
import { BELEGTYP, datumText } from "../../daten/erp.js";

const b64Text = (txt) => btoa(unescape(encodeURIComponent(txt)));
const zeilen76 = (s) => s.replace(/(.{76})/g, "$1\r\n");
async function b64Blob(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// Empfänger: Rechnungsmail des Kunden, sonst seine allgemeine Mail
export function rechnungEmpfaenger(d, b) {
  const pd = ((d.partnerMap.get(b.partner_id) || {}).daten) || {};
  return String(pd.rechnung_mail || pd.mail || "").split(/[;,\s]+/).filter((x) => x.includes("@"));
}

export function rechnungMailText(b) {
  const art = (BELEGTYP[b.typ] || BELEGTYP.rechnung).name;
  return "Sehr geehrte Damen und Herren,\n\n"
    + "anbei erhalten Sie unsere " + art + " " + b.nr + " vom " + datumText(b.datum) + ".\n\n"
    + "Mit freundlichen Grüssen\n"
    + "Hofer + Co Präzisionsdrehteile AG\n"
    + "Buchhaltung\n";
}

// PDF aus den A4-Seitenbildern des Formulars
export async function formularPdf(html) {
  const seiten = await formularSeiten(html);
  try {
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    for (let i = 0; i < seiten.length; i++) {
      if (i) doc.addPage("a4", "portrait");
      const daten = new Uint8Array(await seiten[i].blob.arrayBuffer());
      doc.addImage(daten, "JPEG", 0, 0, 210, 297, undefined, "FAST");
    }
    return doc.output("blob");
  } finally { seiten.forEach((s) => URL.revokeObjectURL(s.url)); }
}

export async function rechnungEml(d, b, blatt) {
  const art = (BELEGTYP[b.typ] || BELEGTYP.rechnung).name;
  const an = rechnungEmpfaenger(d, b);
  const pdf = await formularPdf(blatt.html);
  const anhang = art + b.nr + ".pdf";
  const g = "----=_Hofer_R" + Date.now() + Math.random().toString(36).slice(2, 8);
  const eml = [
    "To: " + an.join(", "),
    "Subject: =?UTF-8?B?" + b64Text(art + " " + b.nr) + "?=",
    "X-Unsent: 1",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="' + g + '"',
    "",
    "--" + g,
    'Content-Type: text/plain; charset="utf-8"',
    "Content-Transfer-Encoding: base64",
    "",
    zeilen76(b64Text(rechnungMailText(b).replace(/\r?\n/g, "\r\n"))),
    "",
    "--" + g,
    'Content-Type: application/pdf; name="' + anhang + '"',
    'Content-Disposition: attachment; filename="' + anhang + '"',
    "Content-Transfer-Encoding: base64",
    "",
    zeilen76(await b64Blob(pdf)),
    "",
    "--" + g + "--",
    "",
  ].join("\r\n");
  return { eml, an, name: art + " " + b.nr + ".eml", anhang };
}

function herunterladen(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}

// Je Rechnung eine .eml; gibt die Rechnungen ohne Mailadresse zurück
export async function rechnungenMailen(d, belege) {
  const { rechnungenHtml } = await import("./formulare.js");
  const blaetter = await rechnungenHtml(d, belege);
  const ohne = [];
  for (let i = 0; i < belege.length; i++) {
    const m = await rechnungEml(d, belege[i], blaetter[i]);
    if (!m.an.length) ohne.push(belege[i].nr);
    if (window.TEST) (window.TEST.rechnungMails = window.TEST.rechnungMails || []).push({ ...m, text: rechnungMailText(belege[i]) });
    herunterladen(new Blob([m.eml], { type: "message/rfc822" }), m.name);
    // Chrome lässt mehrere Downloads kurz hintereinander nur mit kleiner Pause zu
    if (i < belege.length - 1) await new Promise((w) => setTimeout(w, 500));
  }
  alt.meldung(belege.length === 1
    ? "Mail für " + belege[0].nr + " ist bereit: die heruntergeladene Datei öffnen, dann in Outlook auf Senden."
    : belege.length + " Mails sind bereit: jede heruntergeladene Datei öffnen, dann in Outlook auf Senden.", "gut");
  if (ohne.length) alt.meldung("Ohne Mailadresse beim Kunden (bitte in Outlook eintragen): " + ohne.join(", "), "warn");
  return ohne;
}
