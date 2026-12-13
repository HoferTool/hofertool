// =================================================================
//  AUFTRAGSBESTÄTIGUNG MIT BESTELLUNG DRUCKEN UND MAILEN (seit 1.1217.0)
//  Patrick 13. Dezember 2026: „können wir die ab auch gleich machen wie die
//  rechnung mit dem druckvorgang? ich müsste einfach bei der ab vor dem druck
//  noch per drag and drop die bestellung reinziehen können. diese müsste dann
//  beim druck, bevor das mail erzeugt wird an die ab angehängt (ins selbe
//  dokument darunter) werden. und auch so abgespeichert nach G Auftrag“.
//  Wie bei der Rechnung (rechnungMail.js): „PDF + Mail“ legt das PDF im
//  gewählten Ordner ab (eigener Ordner, einmal je Gerät, z.B. G:\Auftrag)
//  und lädt eine .eml-Datei, die Outlook als fertige Nachricht öffnet.
//  „Drucken“ geht weiter über den Drucker „AB“ (gotomaxx) bzw. die
//  Druckeinstellungen, die Bestellung dann im selben Druckauftrag.
// =================================================================
import { jsPDF } from "jspdf";
import { alt } from "../../bruecke.jsx";
import { formularSeiten } from "./formularSeiten.js";
import { datumText } from "../../daten/erp.js";
import { ordnerBereit, kannOrdnerIn, inOrdner, b64Text, zeilen76, b64Blob, herunterladen } from "./rechnungMail.js";

export const AB_ORDNER = { schluessel: "ab-ordner", id: "hofer-auftrag" };

// Empfänger: Ansprechpartner aus „Ihr Zeichen“ (mit Mail), sonst die allgemeine Mail des Kunden
export function abEmpfaenger(d, b) {
  const pd = ((d.partnerMap.get(b.partner_id) || {}).daten) || {};
  const zeichen = String((b.daten || {}).zeichen || "").trim().toLowerCase();
  const k = zeichen && (pd.kontakte || []).find((x) => x && x.mail && String(x.name || "").trim().toLowerCase() === zeichen);
  const roh = (k && k.mail) || pd.mail || pd.rechnung_mail || "";
  return String(roh).split(/[;,\s]+/).filter((x) => x.includes("@"));
}

export const abName = (b) => "Auftragsbestätigung " + b.nr;

export function abMailText(b) {
  const bd = b.daten || {};
  const name = (alt.meinName && alt.meinName()) || "";
  return "Sehr geehrte Damen und Herren,\n\n"
    + "besten Dank für Ihre Bestellung" + (bd.ihre_nr ? " " + bd.ihre_nr : "") + ". "
    + "Anbei erhalten Sie unsere Auftragsbestätigung " + b.nr + " vom " + datumText(b.datum) + ".\n\n"
    + "Mit freundlichen Grüssen\n"
    + (name ? name + "\n" : "")
    + "Hofer + Co Präzisionsdrehteile AG\n";
}

// Bestell-PDFs als A4-Seitenbilder (für Druck und Vorschau, gleiche Form wie formularSeiten)
async function bestellSeiten(dateien) {
  if (!dateien || !dateien.length) return [];
  const { pdfjs } = await import("../../teile/PdfAnsicht.jsx");
  const lib = await pdfjs();
  const B = 1240, H = 1754; // A4 mit 150 Punkten je Zoll
  const seiten = [];
  for (const f of dateien) {
    const aufgabe = lib.getDocument({ data: hier(await f.arrayBuffer()), isEvalSupported: false });
    const doc = await aufgabe.promise;
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        const seite = await doc.getPage(i);
        const v0 = seite.getViewport({ scale: 1 });
        // Querformat drehen, damit es das A4-Blatt füllt
        const quer = v0.width > v0.height;
        const v = seite.getViewport({ scale: Math.min(B / (quer ? v0.height : v0.width), H / (quer ? v0.width : v0.height)), rotation: quer ? 90 : 0 });
        const c = document.createElement("canvas"); c.width = Math.floor(v.width); c.height = Math.floor(v.height);
        await seite.render({ canvasContext: c.getContext("2d"), viewport: v, canvas: c, intent: "print" }).promise;
        const a4 = document.createElement("canvas"); a4.width = B; a4.height = H;
        const g = a4.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, B, H);
        g.drawImage(c, Math.round((B - c.width) / 2), Math.round((H - c.height) / 2));
        seiten.push({ blob: await new Promise((ok) => a4.toBlob(ok, "image/jpeg", 0.9)) });
      }
    } finally { aufgabe.destroy(); }
  }
  return seiten;
}

const hier = (buf) => { const a = new Uint8Array(buf.byteLength); a.set(new Uint8Array(buf)); return a; };

// Ein PDF: AB oben, die Bestellung(en) darunter mit ihren Originalseiten (pdf-lib, bleibt scharf)
export async function abGesamtPdf(html, dateien) {
  const seiten = await formularSeiten(html);
  let abBlob;
  try {
    const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    for (let i = 0; i < seiten.length; i++) {
      if (i) doc.addPage("a4", "portrait");
      doc.addImage(new Uint8Array(await seiten[i].blob.arrayBuffer()), "JPEG", 0, 0, 210, 297, undefined, "FAST");
    }
    abBlob = doc.output("blob");
  } finally { seiten.forEach((s) => URL.revokeObjectURL(s.url)); }
  if (!dateien || !dateien.length) return abBlob;
  const { PDFDocument } = await import("pdf-lib");
  const ziel = await PDFDocument.load(await abBlob.arrayBuffer());
  for (const f of dateien) {
    // Kopie in diesem Fenster: die Datei kommt oft aus dem eigenen Browserfenster des Auftrags, ihr
    // ArrayBuffer gehört dorthin und pdf-lib erkennt ihn nicht (Patrick 13. Dezember 2026:
    // „`pdf` must be of type … but was actually of type NaN“)
    const quelle = await PDFDocument.load(hier(await f.arrayBuffer()), { ignoreEncryption: true });
    (await ziel.copyPages(quelle, quelle.getPageIndices())).forEach((p) => ziel.addPage(p));
  }
  if (window.TEST) window.TEST.abSeiten = { ab: seiten.length, gesamt: ziel.getPageCount() };
  return new Blob([await ziel.save()], { type: "application/pdf" });
}

// Verlauf in G:\Auftrag (seit 1.1218.0, Patrick 13. Dezember 2026: „am besten wäre, wenn die datei
// um das was dazu kommt erweitert wird. dann sieht man immer den vollen verlauf in der abgespeicherten
// datei“): Liegt die AB schon im Ordner (Rahmenbestellung, dann Abrufe), kommt die neue AB mit ihrer
// Bestellung hinten an die bestehende Datei. Die Mail bekommt nur die neue AB mit ihrer Bestellung.
async function mitVerlauf(ordner, name, neu) {
  let alt0 = null;
  try { alt0 = await (await ordner.getFileHandle(name)).getFile(); } catch (f) { return neu; }
  if (!alt0 || !alt0.size) return neu;
  try {
    const { PDFDocument } = await import("pdf-lib");
    const ziel = await PDFDocument.load(hier(await alt0.arrayBuffer()), { ignoreEncryption: true });
    const dazu = await PDFDocument.load(hier(await neu.arrayBuffer()));
    (await ziel.copyPages(dazu, dazu.getPageIndices())).forEach((p) => ziel.addPage(p));
    if (window.TEST) window.TEST.abVerlauf = { vorher: ziel.getPageCount() - dazu.getPageCount(), gesamt: ziel.getPageCount() };
    return new Blob([await ziel.save()], { type: "application/pdf" });
  } catch (f) {
    // Alte Datei unlesbar: nicht überschreiben, die neue daneben ablegen
    alt.meldung("Die bestehende Datei „" + name + "“ liess sich nicht erweitern; die neue AB liegt daneben.", "warn");
    throw Object.assign(new Error("daneben"), { daneben: true });
  }
}

// Dateiname mit Umlaut im Mail-Kopf als UTF-8-Wort (Outlook zeigt ihn so richtig an)
const kopfWort = (t) => "=?UTF-8?B?" + b64Text(t) + "?=";

export async function abEml(d, b, html, dateien, ordner) {
  const an = abEmpfaenger(d, b);
  const pdf = await abGesamtPdf(html, dateien);
  const anhang = abName(b) + ".pdf";
  if (ordner) {
    try { await inOrdner(ordner, anhang, await mitVerlauf(ordner, anhang, pdf)); }
    catch (f) {
      if (!(f && f.daneben)) throw f;
      await inOrdner(ordner, abName(b) + " " + new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-") + ".pdf", pdf);
    }
  }
  const bd = b.daten || {};
  const betreff = abName(b) + (bd.ihre_nr ? " zu Ihrer Bestellung " + bd.ihre_nr : "");
  const g = "----=_Hofer_AB" + Date.now() + Math.random().toString(36).slice(2, 8);
  const eml = [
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
    zeilen76(b64Text(abMailText(b).replace(/\r?\n/g, "\r\n"))),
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
  return { eml, an, name: abName(b) + ".eml", anhang, groesse: pdf.size };
}

// Ablegen fragen (seit 1.1224.0, Patrick 13. Dezember 2026: „beim pdf und mail druck im auftrag soll
// noch gefragt werden, ob das dokument nach G Auftrag gespeichert werden soll. manchmal will ich nur
// drucken um zu überprüfen“). „Nein“ bereitet nur die Mail vor und lässt den Ordner unberührt, so
// kommt eine Kontroll-AB nicht in den Verlauf der Datei. Escape oder daneben klicken bricht ganz ab.
export function abAblegenFragen() {
  return alt.auswahlDialog("Auftragsbestätigung ablegen?", [
    { wert: "ja", text: "Ja, in G:\\Auftrag ablegen" },
    { wert: "nein", text: "Nein, nur Mail (zur Kontrolle)" },
  ], "Soll das PDF auch im Auftragsordner (G:\\Auftrag) gespeichert werden?");
}

export async function abMailen(d, b, dateien, win) {
  const testOrdner = window.TEST && window.TEST.abOrdner !== undefined;
  let ablegen = true;
  if (testOrdner ? window.TEST.abOrdner : kannOrdnerIn(win)) {
    const w = await abAblegenFragen();
    if (!w) return null;
    ablegen = w === "ja";
  }
  const ordner = !ablegen ? null : testOrdner ? window.TEST.abOrdner : await ordnerBereit(win, AB_ORDNER);
  if (ablegen && !ordner && kannOrdnerIn(win) && !window.TEST) alt.meldung("Ohne Ordner: das PDF wird nicht abgelegt, nur die Mail vorbereitet.", "warn");
  alt.meldung("Auftragsbestätigung wird vorbereitet …");
  const { abHtml } = await import("./formulare.js");
  const blatt = await abHtml(d, b);
  const m = await abEml(d, b, blatt.html, dateien, ordner);
  if (window.TEST) window.TEST.abMail = { ...m, text: abMailText(b), dateien: (dateien || []).length };
  herunterladen(new Blob([m.eml], { type: "message/rfc822" }), m.name, win);
  alt.meldung((ordner ? "PDF im Ordner „" + ordner.name + "“ abgelegt. " : !ablegen ? "PDF nicht abgelegt. " : "") + "Die Mail geht in Outlook auf.", "gut");
  if (!m.an.length) alt.meldung("Beim Kunden ist keine Mailadresse hinterlegt: bitte in Outlook eintragen.", "warn");
  return m;
}

// Drucken wie bisher (Druckeinstellungen „ab“), die Bestellung kommt im selben Druckauftrag dazu
export async function abMitBestellungDrucken(d, b, dateien) {
  const [{ abHtml }, { formularDrucken }, { druckEinstLaden, druckFuer }] = await Promise.all([
    import("./formulare.js"), import("./DruckVorschau.jsx"), import("./druckEinst.js")]);
  const blatt = await abHtml(d, b);
  let druck = druckFuer(await druckEinstLaden(), blatt.form);
  if (alt.istExtern && alt.istExtern()) druck = { ...druck, drucker: "" };
  const extra = dateien && dateien.length ? () => bestellSeiten(dateien) : undefined;
  await formularDrucken({ html: blatt.html, titel: blatt.titel, druck, extra, extraDirekt: true });
}
