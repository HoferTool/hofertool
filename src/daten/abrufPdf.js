// =================================================================
//  ABRUF-PDF LESEN (Faulhaber)
//  Faulhaber schickt Abrufe zu Rahmenaufträgen als SAP-Bestellung im PDF
//  (Wunsch Patrick 17. Dezember 2026: „das pdf in ein fenster ziehen und du
//  liest es und trägst es ein … gleich einen index abgleich machen“).
//  Hier nur das Lesen aus den Textzeilen (zeilenAusStuecken), ohne Datenbank,
//  damit es der Prüfstand allein prüfen kann. Eintragen: AbrufPdf.jsx.
// =================================================================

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
  // Seiten trennen (pdfZeilen setzt SEITE dazwischen): Zeichnungsseiten lesen wir für sich,
  // die Bestellung nur aus den übrigen Seiten
  const seiten = [[]];
  for (const x of zeilen0) { if (x === SEITE) seiten.push([]); else seiten[seiten.length - 1].push(x === OCR ? x : String(x || "").replace(/\s+/g, " ").trim()); }
  const zeichnungen = [];
  const zeilen = [];
  for (const sz of seiten) { const zg = zeichnungLesen(sz); if (zg) zeichnungen.push(zg); else zeilen.push(...sz); }
  const z = zeilen.filter(Boolean);
  const r = { bestellnr: "", datum: "", liefertermin: "", positionen: [] };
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
export function abrufBemerkung(r, p) {
  const d = r.datum ? r.datum.slice(8, 10) + "." + r.datum.slice(5, 7) + "." + r.datum.slice(2, 4) : "";
  return r.bestellnr + " Pos. " + p.pos + (d ? " v. " + d : "");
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
