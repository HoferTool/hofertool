// =================================================================
//  ABRUF-PDF LESEN (Faulhaber)
//  Faulhaber schickt Abrufe zu Rahmenaufträgen als SAP-Bestellung im PDF
//  (Wunsch Patrick 17. Dezember 2026: „das pdf in ein fenster ziehen und du
//  liest es und trägst es ein … gleich einen index abgleich machen“).
//  Hier nur das Lesen aus den Textzeilen (zeilenAusStuecken), ohne Datenbank,
//  damit es der Prüfstand allein prüfen kann. Eintragen: AbrufPdf.jsx.
// =================================================================

import { istGlutz, glutzLesen } from "./abrufGlutz.js";
import { istChristHeiri, christHeiriLesen } from "./bestellPdfChrist.js";
import { istGt, gtLesen } from "./abrufGt.js";

const zahlAus = (s) => Number(String(s || "").replace(/['’\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;
// 15.12.2026 → 2026-12-15
export const isoAus = (s) => {
  const m = String(s || "").match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : "";
};

// zeilen: Textzeilen aller Seiten (Seiten hintereinander)
// Ergebnis: { bestellnr, datum, liefertermin, zeichen, ansprech, kontrakt (Mengenkontrakt = Rahmen), laufzeitEnde, positionen: [{ pos, material, bezeichnung, menge, einheit,
//   preis, pe, zeichnung, index, kontrakt, kontraktPos, offen, termin }] }
export function abrufLesen(zeilen0) {
  // Glutz hat ein eigenes Bestellformular (seit 1.1312.0, abrufGlutz.js)
  if (istGlutz(zeilen0.filter((x) => typeof x === "string" && x[0] !== "\f"))) return glutzLesen(zeilen0);
  // Seiten trennen (pdfZeilen setzt SEITE dazwischen): Zeichnungsseiten lesen wir für sich,
  // die Bestellung nur aus den übrigen Seiten
  const seiten = [[]];
  for (const x of zeilen0) { if (x === SEITE) seiten.push([]); else seiten[seiten.length - 1].push(x === OCR ? x : String(x || "").replace(/\s+/g, " ").trim()); }
  const zeichnungen = [];
  const zeilen = [];
  for (const sz of seiten) { const zg = zeichnungLesen(sz); if (zg) zeichnungen.push(zg); else zeilen.push(...sz); }
  const z = zeilen.filter(Boolean);
  // Gysin AG hat einen ganz anderen Aufbau (seit 1.1311.0)
  if (istGysin(z)) { const g = gysinLesen(z); g.zeichnungen = zeichnungen; return g; }
  // Christ & Heiri: Einzelbestellungen mit Lieferplan je Position (seit 1.1313.0, eigene Datei)
  if (istChristHeiri(z)) return christHeiriLesen(z);
  // GT Joysticks (Genge & Thoma): BE… Bestellung oder Abruf, ER… Rahmen (seit 1.1319.0, abrufGt.js)
  if (istGt(z)) return gtLesen(z);
  const r = { bestellnr: "", datum: "", liefertermin: "", kunde: "faulhaber", positionen: [] };
  for (let i = 0; i < z.length; i++) {
    const s = z[i];
    let m;
    if (!r.bestellnr && (m = s.match(/Bestellnummer\s+(\d{6,})/))) r.bestellnr = m[1];
    // Seite 2 hat „Bestellnummer Datum Seite“ als Kopf und die Werte darunter
    if (!r.bestellnr && /Bestellnummer\s+Datum/.test(s) && (m = (z[i + 1] || "").match(/(\d{6,})\s+(\d{1,2}\.\d{1,2}\.\d{4})/))) { r.bestellnr = m[1]; r.datum = r.datum || isoAus(m[2]); }
    if (!r.datum && (m = s.match(/(?:^|\s)Datum\s+(\d{1,2}\.\d{1,2}\.\d{4})/))) r.datum = isoAus(m[1]);
    if (!r.liefertermin && (m = s.match(/Liefertermin:?\s+(\d{1,2}\.\d{1,2}\.\d{4})/))) r.liefertermin = isoAus(m[1]);
    // „Ihr Zeichen“ ist immer die Ansprechpartner/in (Patrick 18. Dezember 2026), z. B. „Planning 1“ oder „Mr. Bevilacqua“
    if (!r.ansprech && (m = s.match(/Ansprechpartner(?:\/in)?:?\s+(.+)$/i))) r.ansprech = m[1].trim();
    // Rahmen von Faulhaber: „Mengenkontrakt“ mit Laufzeit (Einkaufskontrakt 4600021270, Patrick 18. Dezember 2026)
    if (/^Mengenkontrakt\b|\bMengenkontrakt$/.test(s)) r.kontrakt = true;
    if (!r.laufzeitEnde && (m = s.match(/Laufzeitende:?\s+(\d{1,2}\.\d{1,2}\.\d{4})/))) r.laufzeitEnde = isoAus(m[1]);
  }
  // Faulhaber-Nummern: 46… = Mengenkontrakt (Rahmen), 45… = Bestellung (Abruf oder Einzelbestellung)
  if (/^46\d{8}$/.test(r.bestellnr)) r.kontrakt = true;
  r.zeichen = r.ansprech || "";
  // Positionen: eine Zeile beginnt mit der 5-stelligen Pos. (00010) und der Materialnummer
  let p = null;
  const fertig = () => { if (p) r.positionen.push(p); p = null; };
  // erst nach dem Tabellenkopf „Pos. … Material“, sonst könnte eine Postleitzahl-Zeile passen
  let tabelle = false;
  for (const s of z) {
    let m;
    if (/^Pos\.?\b.*Material/.test(s) || /^Pos\.?\s+_+/.test(s)) { tabelle = true; continue; }
    if (tabelle && (m = s.match(/^(\d{5})\s+(\S+)\s*(.*)$/))) {
      fertig();
      p = { pos: Number(m[1]), material: m[2], bezeichnung: m[3].trim(), menge: 0, einheit: "", preis: 0, pe: 1,
        zeichnung: "", index: "", kontrakt: "", kontraktPos: 0, offen: null, termin: "" };
      continue;
    }
    if (!p) continue;
    if (/^(Gesamtnettowert|Bitte achten)/i.test(s)) { fertig(); continue; }
    // „1.000 ST 54,00 CHF 100 ST 540,00“; bei Preis pro 1 Stück fehlt „100 ST“: „800 ST 1,65 CHF 1.320,00“
    // (PO 4501080821, Patrick 17. Dezember 2026: „du hast die menge nicht gelesen“)
    if (!p.menge && (m = s.match(/^([\d.']+(?:,\d+)?)\s+([A-Z]{2,3})\b(?:\s+([\d.']+,\d{2,4})\s+([A-Z]{3})(?:\s+([\d.']+)\s+[A-Z]{2,3}\b)?)?/))) {
      p.menge = zahlAus(m[1]); p.einheit = m[2];
      if (m[3]) { p.preis = zahlAus(m[3]); p.waehrung = m[4]; p.pe = zahlAus(m[5]) || 1; }
      continue;
    }
    if ((m = s.match(/Zeichnungsnummer\s+(\S+)(?:\s+Index\s+(\S+))?/i))) { p.zeichnung = m[1]; if (m[2]) p.index = m[2]; }
    else if (!p.index && (m = s.match(/\bIndex[:\s]+([A-Z0-9]{1,3})\b/i))) p.index = m[1];
    if ((m = s.match(/Kontrakt\s+(\d+)(?:\s+Position\s+(\d+))?/i))) { p.kontrakt = m[1]; p.kontraktPos = Number(m[2] || 0); }
    if ((m = s.match(/offene Menge:?\s+([\d.']+(?:,\d+)?)/i))) p.offen = zahlAus(m[1]);
    if (!p.termin && (m = s.match(/Liefer(?:termin|datum):?\s+(\d{1,2}\.\d{1,2}\.\d{4})/i))) p.termin = isoAus(m[1]);
  }
  fertig();
  r.positionen.forEach((x) => { if (!x.termin) x.termin = r.liefertermin; });
  // Index zuerst aus der beigelegten Zeichnung, sonst aus der Bestellung (Patrick 18. Dezember 2026: „im pdf
  // schau zuerst in der zeichnung falls dabei, danach in der bestellung nach dem index“)
  r.zeichnungen = zeichnungen;
  const stamm = (n) => String(n || "").match(/\d{3}\.\d{4}/)?.[0] || "";
  r.positionen.forEach((x) => {
    x.indexBestellung = x.index; x.indexQuelle = x.index ? "Bestellung" : "";
    const mitIdx = zeichnungen.filter((zg) => zg.index);
    const zg = mitIdx.find((y) => y.nr && (stamm(y.nr) === stamm(x.material) || stamm(y.nr) === stamm(x.zeichnung)))
      || (mitIdx.length === 1 && r.positionen.length === 1 ? mitIdx[0] : null);
    if (zg) { x.index = zg.index; x.indexQuelle = "Zeichnung"; }
  });
  return r;
}

// =================================================================
//  GYSIN AG (seit 1.1311.0)
//  Patrick 20. Dezember 2026: „ich brauche das ganze auch für Gysin Bestellungen.
//  Dort gibt es nie Rahmenaufträge. Nur Einzelbestellungen oder Bestellungen mit
//  mehreren Fälligkeiten, welche schon terminiert sind. Bei Gysin kommen die
//  Zeichnungen nie mit der Bestellung. dort musst du den Index mit der Bestellung
//  lesen … nicht explizit mit Titel angegeben.“
//  Aufbau (Beispiel mit erfundenen Nummern): „Bestellung Nr. 65999007“, Datum hinter dem Ort
//  („CH - 4452 Itingen, 16.11.2026“), „Unsere Referenz <Name>/<Kürzel>“, Positionen
//  „10 Ritzelwelle … Stk 450 7.90 7.90 3'555.00“, darunter „ID-Gysin: 5009999“,
//  „Zeichnung Nr.: 50999999/01“ (der Index ist die Zahl hinter dem Schrägstrich)
//  und je Fälligkeit eine Zeile „Termin : 29.01.2027 450 Stk -0 / +10“.
// =================================================================
export function istGysin(z) {
  return z.some((s) => /@@IDGysin:|\bID-Gysin\b|\bGYSIN AG\b/.test(s));
}

// „50999999/01“ → Zeichnung 50999999, Index 01; „… Index C“ bzw. „… Ind. C“ wie bei anderen Kunden
export function gysinZeichnung(roh) {
  const t = String(roh || "").trim();
  let m = t.match(/^(.+?)\s*(?:,\s*)?(?:Index|Ind\.?|Rev\.?)\s*:?\s*([A-Z0-9]{1,3})$/i);
  if (m) return { zeichnung: m[1].trim(), index: m[2] };
  m = t.match(/^(.+?)\s*\/\s*([A-Z0-9]{1,3})$/i);
  if (m) return { zeichnung: m[1].trim(), index: m[2] };
  return { zeichnung: t, index: "" };
}

function gysinLesen(z) {
  const r = { bestellnr: "", datum: "", liefertermin: "", kunde: "gysin", positionen: [] };
  let tabelle = false, p = null;
  const fertig = () => { if (p) r.positionen.push(p); p = null; };
  for (const s of z) {
    let m;
    if (!r.bestellnr && (m = s.match(/Bestellung\s+Nr\.?\s*(\d{5,})/i))) r.bestellnr = m[1];
    if (!r.bestellnr && (m = s.match(/@@DokumentenID:(\d{5,})/))) r.bestellnr = m[1];
    if (!r.datum && (m = s.match(/Itingen,?\s+(\d{1,2}\.\d{1,2}\.\d{4})/))) r.datum = isoAus(m[1]);
    if (!r.zeichen && (m = s.match(/Unsere Referenz\s+(.+?)(?:\s{2,}|$)/i))) r.zeichen = m[1].trim();
    if (/^Pos\b.*Artikelbezeichnung/i.test(s)) { tabelle = true; continue; }
    if (!tabelle) continue;
    if (/^(\*\*\*|Total\b|Wir erwarten)/i.test(s)) { fertig(); if (!/^\*\*\*/.test(s)) tabelle = false; continue; }
    // Positionszeile: Pos., Bezeichnung, Einheit, dann Menge, EP Brutto, (Rabatt), EP Netto, Betrag
    if ((m = s.match(/^(\d{1,4})\s+(.+?)\s+(Stk|St|Stück|Pce|kg|m|Set)\s+([\d'’]+(?:\.\d+)?)((?:\s+-?[\d'’]+\.\d+%?)+)\s*$/i))) {
      fertig();
      const zahlen = m[5].trim().split(/\s+/).filter((x) => !/%$/.test(x)).map(zahlAus);
      const menge = zahlAus(m[4]);
      const betrag = zahlen[zahlen.length - 1], netto = zahlen.length >= 2 ? zahlen[zahlen.length - 2] : zahlen[0];
      // Preis pro 100 o. ä.: Betrag / Menge passt nicht zum Einzelpreis
      let pe = 1;
      if (menge && betrag && netto && Math.abs(netto * menge - betrag) > 0.02) { const q = Math.round(netto * menge / betrag); if ([10, 100, 1000].includes(q)) pe = q; }
      p = { pos: Number(m[1]), material: "", bezeichnung: m[2].trim(), menge, einheit: m[3], preis: netto, waehrung: "CHF", pe,
        zeichnung: "", zeichnungRoh: "", index: "", kontrakt: "", kontraktPos: 0, offen: null, termin: "", termine: [] };
      continue;
    }
    if (!p) continue;
    if ((m = s.match(/ID-Gysin:?\s*(\S+)/i))) p.material = m[1];
    else if ((m = s.match(/Zeichnung(?:s)?\s*-?\s*Nr\.?\s*:?\s*(.+)$/i))) {
      p.zeichnungRoh = m[1].trim();
      const g = gysinZeichnung(p.zeichnungRoh);
      p.zeichnung = g.zeichnung; p.index = g.index;
    } else if ((m = s.match(/^Termin\s*:?\s*(\d{1,2}\.\d{1,2}\.\d{4})(?:\s+([\d'’]+(?:\.\d+)?)\s*(?:Stk|St|Stück|Pce|kg|m|Set)?)?/i))) {
      p.termine.push({ termin: isoAus(m[1]), menge: m[2] ? zahlAus(m[2]) : 0 });
    } else if (!p.bezeichnung2 && /^Modul\b/i.test(s)) p.bezeichnung2 = s;
  }
  fertig();
  r.positionen.forEach((x) => {
    // Eine Terminzeile ohne Menge: die ganze Menge
    if (x.termine.length === 1 && !x.termine[0].menge) x.termine[0].menge = x.menge;
    x.termin = (x.termine[0] || {}).termin || "";
    if (!x.material) x.material = x.zeichnung;
    x.indexBestellung = x.index; x.indexQuelle = x.index ? "Bestellung" : "";
  });
  r.liefertermin = (r.positionen[0] || {}).termin || "";
  return r;
}

// Nummern vergleichen ohne „ID “, Leerzeichen, Punkte und Gross/klein („ID 5009999“ = „5009999“)
export const nrNorm = (s) => String(s || "").toUpperCase().replace(/^ID[\s-]*/, "").replace(/[^A-Z0-9]/g, "");
// Index vergleichen: „01“ = „1“ (Gysin schreibt den Index zweistellig)
export function indexGleich(a, b) {
  const n = (x) => { const t = String(x || "").trim().toUpperCase(); return /^\d+$/.test(t) ? String(Number(t)) : t; };
  return n(a) === n(b);
}

export const SEITE = "\fSEITE";
// Am Anfang einer Seite: der Rest ist Texterkennung aus dem Schriftfeld einer Zeichnung
export const OCR = "\fOCR";
// Ist die Seite eine Zeichnung? Dann Zeichnungsnummer und Index aus dem Schriftfeld. Eine Bestellseite
// (Bestellnummer) oder die Einkaufsbedingungen (Lieferant …) zählen nicht.
export function zeichnungLesen(zeilen0) {
  const ocr = zeilen0[0] === OCR;
  const zeilen = ocr ? zeilen0.slice(1) : zeilen0;
  const t = zeilen.join("\n");
  if (ocr) return zeichnungOcr(zeilen, t);
  if (/Bestellnummer|Lieferant|Mengenkontrakt|Einkaufsbedingungen/i.test(t)) return null;
  if (!/Drawing\s*n(?:o\b|umber)|Zeichnungs-?\s*(?:nr|nummer)|General\s*tol|All dimensions|Allgemeintol|Massstab|Ma[sß]stab|Scale/i.test(t)) return null;
  const nr = (t.match(/(?:Drawing\s*n(?:o\.?|umber)|Zeichnungs-?\s*(?:nr\.?|nummer))[^\n\d]{0,40}(\d{3}\.\d{4}\.\d{2})/i) || t.match(/\b(\d{3}\.\d{4}\.\d{2})\b/) || [])[1] || "";
  let index = "", m2;
  for (let i = 0; i < zeilen.length && !index; i++) {
    const s = zeilen[i];
    const m = s.match(/\b(?:Änderungs-?index|Revision\s*index|Rev\.?\s*index|Index|Ind\.)\s*[:.]?\s+([A-Z])(?![A-Za-z])/);
    if (m) { index = m[1]; break; }
    // Kopf „Index“ als letzte Spalte im Schriftfeld, der Buchstabe steht darunter in derselben Spalte
    const weiter = String(zeilen[i + 1] || "").trim();
    if (/(^|\s)(Index|Ind\.)$/.test(s) && (m2 = weiter.match(/(?:^|\s)([A-Z])$/))) index = m2[1];
  }
  return { nr, index };
}

// Schriftfeld aus der Texterkennung (Faulhaber: „Revison | Date | Name“, darunter „C 02.12.2026 sali“).
// Der Index ist der einzelne Grossbuchstabe vor einem Datum; „Rev.“ und „Appr.“ haben ein Wort davor.
function zeichnungOcr(zeilen, t) {
  let nr = (t.match(/\b(\d{3}[.,]\d{4}[.,]\d{2})\b/) || [])[1] || "";
  // Texterkennung setzt gern einen Punkt zu viel („420.4.580.00“)
  if (!nr) { const m = t.match(/\b(\d{3})[.,]((?:\d[.,]?){4})[.,](\d{2})\b/); if (m) nr = m[1] + "." + m[2].replace(/\D/g, "") + "." + m[3]; }
  let index = "";
  for (let i = 0; i < zeilen.length && !index; i++) {
    const m = zeilen[i].match(/(?:^|[\s|\[(])([A-Z])[\s|\])]+\d{1,2}[.,]\d{1,2}[.,]\d{2,4}/);
    if (m && (/Revis/i.test(zeilen.slice(Math.max(0, i - 3), i + 1).join(" ")) || !index)) index = m[1];
  }
  return { nr: nr.replace(/,/g, "."), index, ocr: true };
}

// Bemerkung im Lieferplan wie Patrick sie von Hand schreibt: „4501080293 Pos. 10 v. 15.12.26“
// Glutz ohne Pos.: „81299901 v. 27.08.26“ wie im Rahmen 2026006880
export function abrufBemerkung(r, p) {
  const d = r.datum ? r.datum.slice(8, 10) + "." + r.datum.slice(5, 7) + "." + r.datum.slice(2, 4) : "";
  // Glutz und GT ohne Pos. (so stehen ihre Abrufe im Lieferplan, z. B. „BE2799001 v. 24.07.26“)
  return r.bestellnr + (r.kunde === "Glutz" || r.kunde === "GT Joysticks" ? "" : " Pos. " + p.pos) + (d ? " v. " + d : "");
}

// Steht diese Bestellung (samt Pos.) schon im Lieferplan? Auch „Pos.10“ ohne Leerzeichen
export function abrufSchonDa(abrufe, bestellnr, pos) {
  const mitPos = new RegExp("Pos\\.?\\s*0*" + Number(pos) + "\\b", "i");
  return (abrufe || []).some((x) => {
    const t = String(x.bemerkung || "");
    return !x.abruf && t.includes(bestellnr) && (!/Pos/i.test(t) || mitPos.test(t));
  });
}

// Neue Fälligkeiten: hinten anfügen, nie ersetzen (Patrick: „nicht ersetzen nur zufügen“); die Menge
// kommt von der Zeile „auf Abruf“ weg, so bleibt die Rahmenmenge gleich (wie in Patricks Beispiel)
export function abrufEinfuegen(abrufe, neu) {
  const l = (abrufe || []).map((x) => ({ ...x }));
  const abruf = l.find((x) => x.abruf);
  l.push({ termin: neu.termin || "", kw: neu.kw || "", menge: neu.menge, bemerkung: neu.bemerkung || "" });
  if (abruf) abruf.menge = Math.max(0, (Number(abruf.menge) || 0) - (Number(neu.menge) || 0));
  return { abrufe: l, restAbruf: abruf ? abruf.menge : null };
}
