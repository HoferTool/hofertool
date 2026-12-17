// =================================================================
//  ABRUFE AUS PDF EINTRAGEN (seit 1.1301.0)
//  Wunsch Patrick 17. Dezember 2026: „für unseren hauptkunden (Faulhaber)
//  abrufbestellungen automatisch in den lieferplan eintragen … das pdf in
//  ein fenster ziehen … gleich einen index abgleich machen“; neue Abrufe
//  „nicht ersetzen nur zufügen“.
//  Ablauf: PDF hineinziehen → Bestellung lesen (abrufPdf.js) → Auftrag über
//  „Ihre Bestellung“ = Kontrakt-Nr. suchen, Position über Ident-Nr. bzw.
//  Zeichnung → Auftrag geht im Bearbeiten auf, Fälligkeit eingefügt und Menge
//  von „auf Abruf“ abgezogen, PDF als Bestellung angehängt, oben die Prüfung
//  (Index, Zeichnung, Preis, offene Menge). Gespeichert wird erst mit Speichern.
// =================================================================
import { useState } from "react";
import { alt } from "../../bruecke.jsx";
import { mengeText, kwText, posIdx, posPe, identNr, zahl, partnerText } from "../../daten/erp.js";
import { abrufLesen, abrufBemerkung, abrufSchonDa, abrufEinfuegen } from "../../daten/abrufPdf.js";
import { belegOeffnen } from "./Belege.jsx";


const nurZiffern = (s) => String(s || "").replace(/\D/g, "");
const gleich = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();

async function pdfZeilen(datei) {
  const { pdfjs } = await import("../../teile/PdfAnsicht.jsx");
  const { zeilenAusStuecken } = await import("../../daten/kreditoren.js");
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await datei.arrayBuffer()), isEvalSupported: false }).promise;
  const zeilen = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) zeilen.push(...zeilenAusStuecken((await (await doc.getPage(i)).getTextContent()).items));
  } finally { try { doc.destroy(); } catch (f) { /* egal */ } }
  return zeilen;
}

// Passt die Position zur Material-/Zeichnungsnummer des Kunden?
function posPasst(d, p, ap) {
  const a = d.artikelMap.get(p.artikel_id);
  if (!a) return false;
  const nrn = [identNr(a), a.zeichnung, (a.daten || {}).ident].filter(Boolean).map((x) => String(x).trim());
  return nrn.some((n) => gleich(n, ap.material) || (ap.zeichnung && gleich(n, ap.zeichnung)));
}

// Auftrag und Position zum Abruf suchen
function zuordnen(d, ap) {
  const auftraege = d.belege.filter((b) => b.typ === "auftrag" && b.status !== "storniert");
  const k = nurZiffern(ap.kontrakt);
  let kand = k ? auftraege.filter((b) => nurZiffern((b.daten || {}).ihre_nr) === k) : [];
  let ueberNr = true;
  // Ohne passenden Kontrakt: offene Rahmenaufträge eines Kunden „Faulhaber“ mit diesem Artikel
  // (bei 2026007070 steht „400021164“ statt „4600021164“)
  if (!kand.length) {
    ueberNr = false;
    kand = auftraege.filter((b) => b.status !== "abgeschlossen" && b.art === "rahmen"
      && /faulhaber/i.test(partnerText(d.partnerMap.get(b.partner_id)) || "")
      && (d.posJe.get(b.id) || []).some((p) => posPasst(d, p, ap)));
  }
  const treffer = [];
  for (const b of kand) {
    const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id || p.text);
    let p = pos.filter((x) => posPasst(d, x, ap));
    if (p.length > 1 && ap.kontraktPos) p = p.filter((x) => Number(x.pos) * 10 === ap.kontraktPos || Number(x.pos) === ap.kontraktPos).concat(p).slice(0, 1);
    if (!p.length && pos.length === 1) p = pos;
    if (!p.length && ap.kontraktPos) p = pos.filter((x) => Number(x.pos) * 10 === ap.kontraktPos);
    if (p.length) treffer.push({ b, p: p[0], ueberNr });
  }
  return treffer;
}

// Vorschau einer Zeile: was eingetragen wird und was nicht passt
function pruefen(d, r, ap, datei) {
  const zeile = { datei, r, ap, rot: [], gelb: [] };
  if (!ap.kontrakt) zeile.gelb.push("Kein „Abruf zu Kontrakt“ im PDF");
  if (!(ap.menge > 0)) zeile.rot.push("Menge nicht gelesen");
  if (!ap.termin) zeile.rot.push("Liefertermin nicht gelesen");
  const t = zuordnen(d, ap);
  if (!t.length) { zeile.rot.push("Kein Auftrag mit „Ihre Bestellung“ " + (ap.kontrakt || "?") + " und Artikel " + ap.material); return zeile; }
  const { b, p, ueberNr } = t[0];
  if (t.length > 1) zeile.gelb.push("Mehrere Aufträge passen, genommen: " + b.nr);
  if (!ueberNr) zeile.gelb.push("Kontrakt " + ap.kontrakt + " steht in keinem Auftrag, gefunden über den Artikel (Ihre Bestellung: " + ((b.daten || {}).ihre_nr || "leer") + ")");
  zeile.b = b; zeile.p = p;
  const a = d.artikelMap.get(p.artikel_id);
  zeile.a = a;
  const abr = (p.daten || {}).abrufe || [];
  zeile.bemerkung = abrufBemerkung(r, ap);
  // Index-Abgleich: Index der Position, sonst des Artikels
  const idx = posIdx(d, p);
  zeile.idx = idx;
  if (ap.index && !gleich(ap.index, idx)) zeile.rot.push("Index: Faulhaber verlangt " + ap.index + ", Auftrag hat " + (idx || "keinen"));
  if (ap.index && a && a.idx && !gleich(a.idx, idx) && !gleich(ap.index, a.idx)) zeile.gelb.push("Artikel steht auf Index " + a.idx);
  if (ap.zeichnung && a && a.zeichnung && !gleich(ap.zeichnung, a.zeichnung)) zeile.gelb.push("Zeichnung: PDF " + ap.zeichnung + ", Artikel " + a.zeichnung);
  // Preis je Stück vergleichen
  const unser = zahl(p.preis) / (posPe(p) || 1), ihr = ap.preis / (ap.pe || 1);
  if (ap.preis && zahl(p.preis) && Math.abs(unser - ihr) > 0.00005) zeile.gelb.push("Preis: PDF " + ap.preis + " " + (ap.waehrung || "") + " / " + ap.pe + ", Auftrag " + p.preis + " / " + (posPe(p) || 1));
  if (abrufSchonDa(abr, r.bestellnr, ap.pos)) { zeile.rot.push("Schon eingetragen"); zeile.schonDa = true; return zeile; }
  const neu = abrufEinfuegen(abr, { termin: ap.termin, kw: kwText(ap.termin), menge: ap.menge, bemerkung: zeile.bemerkung });
  const vorher = abr.find((x) => x.abruf);
  zeile.abrufVorher = vorher ? zahl(vorher.menge) : null;
  zeile.abrufNachher = neu.restAbruf;
  if (vorher && zahl(vorher.menge) < ap.menge) zeile.rot.push("Nur noch " + mengeText(zahl(vorher.menge)) + " auf Abruf");
  if (!vorher) zeile.gelb.push("Keine Zeile „auf Abruf“: die Menge der Position wird grösser");
  if (ap.offen != null && neu.restAbruf != null && neu.restAbruf !== ap.offen) zeile.gelb.push("Faulhaber offen " + mengeText(ap.offen) + ", bei uns danach " + mengeText(neu.restAbruf) + " auf Abruf");
  return zeile;
}

// Knopf in der Liste der Aufträge: PDF hineinziehen oder wählen. Für jeden gefundenen Auftrag geht
// das Auftragsfenster im Bearbeiten auf, die neue Fälligkeit steht schon im Lieferplan (nicht gespeichert)
// und das PDF hängt als Bestellung an (Patrick: „ich will, dass der lieferplan mit der angefügten
// fälligkeit offen bleibt, damit ich noch überprüfen kann“; „die bestellung auch gleich anhängen“)
export function AbrufAblage({ d, aussen }) {
  const [ueber, setUeber] = useState(false);
  const [lesen, setLesen] = useState(false);
  const los = async (liste) => { setLesen(true); try { await abrufPdfLesen(d, aussen, liste); } finally { setLesen(false); } };
  return (
    <label className={"erp-abruf-pdf" + (ueber ? " erp-abruf-pdf--ueber" : "")} data-abruf-ablage="" data-ohne-korb=""
      title="Abruf-Bestellung von Faulhaber (PDF) hierher ziehen oder wählen: die Fälligkeit kommt in den Lieferplan des Rahmenauftrags"
      onDragOver={(e) => { e.preventDefault(); setUeber(true); }} onDragLeave={() => setUeber(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setUeber(false); los(e.dataTransfer && e.dataTransfer.files); }}>
      📄 {lesen ? "PDF wird gelesen …" : "Abruf-PDF hier hineinziehen"}
      <input type="file" accept=".pdf,application/pdf" multiple hidden data-abruf-datei=""
        onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ""; los(l); }} />
    </label>
  );
}

export async function abrufPdfLesen(d, aussen, liste) {
  const pdfs = [...(liste || [])].filter((f) => /\.pdf$/i.test(f.name || "") || f.type === "application/pdf");
  if (!pdfs.length) { alt.meldung("Bitte ein PDF nehmen.", "warn"); return; }
  for (const f of pdfs) {
    let zeilen;
    try {
      const r = abrufLesen(await pdfZeilen(f));
      if (!r.positionen.length) { alt.meldung(f.name + ": keine Bestellposition im PDF gefunden.", "fehler"); continue; }
      zeilen = r.positionen.map((ap) => pruefen(d, r, ap, f.name));
    } catch (e) { alt.meldung(f.name + ": PDF nicht lesbar: " + alt.fehlertext(e), "fehler"); continue; }
    const ohne = zeilen.filter((z) => !z.b || z.schonDa);
    ohne.forEach((z) => alt.meldung(f.name + (z.ap.pos ? " Pos. " + z.ap.pos : "") + ": " + z.rot.join(", "), z.schonDa ? "warn" : "fehler"));
    // Je Auftrag ein Fenster, mit allen Positionen dieses PDFs
    const je = new Map();
    zeilen.filter((z) => z.b && !z.schonDa).forEach((z) => { if (!je.has(z.b.id)) je.set(z.b.id, []); je.get(z.b.id).push(z); });
    for (const [, zz] of je) {
      belegOeffnen(d, aussen || (() => {}), zz[0].b, null, null, {
        datei: f,
        zeilen: zz.map((z) => ({ posId: z.p.id, pos: z.p.pos, neu: { termin: z.ap.termin, kw: kwText(z.ap.termin), menge: z.ap.menge, bemerkung: z.bemerkung },
          rot: z.rot, gelb: z.gelb, indexPdf: z.ap.index, indexWir: z.idx, abrufVorher: z.abrufVorher, abrufNachher: z.abrufNachher })),
      });
    }
  }
}
