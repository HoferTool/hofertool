// =================================================================
//  BESTELL-PDF VON GT JOYSTICKS (Genge & Thoma) LESEN (seit 1.1319.0)
//  Patrick 23. Dezember 2026: „mach mir das einlesen für pdfs auch für
//  genge und thoma. es gibt rahmen und einzelbestellungen.“
//  Vorbild: Bestellung BE2799562, ein Abruf „aus Rahmenauftrag ER2799904
//  vom 01.07.2026“.
//  GT-Nummern: BE… = Bestellung (Einzel oder Abruf), ER… = Rahmenauftrag.
//  Aufbau: Kopf „Bestellung BE…“, „Bestellung: 01.12.2026“, „Rückfragen an:
//  Vorname Name“; Tabelle „Pos Artikel Bezeichnung Menge ME Einzelpreis
//  Total“, je Position „1 999-001 Stange  2'000 Stk  1.50  3'000.00“, darunter
//  „Index: a“ und „Eintrefftermin: 15.03.2027“. Ein Abruf hat vor der Position
//  die Zeile „aus Rahmenauftrag ER… vom …:“.
//  Die Artikel-Nr. von GT ist bei uns die Zeichnung, oft mit dem Index dran
//  („999-001a“), darum suchen wir mit und ohne Index.
//  Ergebnis im selben Aufbau wie abrufLesen (Faulhaber). Nur Lesen, ohne
//  Datenbank (Prüfstand).
// =================================================================

// GT schreibt Zahlen mit Apostroph und Punkt: „2'000“, „1.50“, „3'000.00“
const zahlAus = (s) => Number(String(s || "").replace(/['’\s]/g, "").replace(",", ".")) || 0;
const isoAus = (s) => {
  const m = String(s || "").match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : "";
};
const DATUM = "(\\d{1,2}\\.\\d{1,2}\\.\\d{4})";

export function istGt(zeilen) {
  const t = (zeilen || []).map((x) => String(x || "")).join("\n");
  return /GT\s*Joysticks|gtjoysticks\.ch|Genge\s*(&|und|\+)\s*Thoma/i.test(t) && /\b(BE|ER)\d{6,}\b/.test(t);
}

export function gtLesen(zeilen0) {
  const z = (zeilen0 || []).map((x) => String(x || "").replace(/\u00a0/g, " ").trim()).filter((x) => x && x[0] !== "\f");
  const r = { kunde: "GT Joysticks", kundeSuche: "GT\\s*Joysticks|Genge", bestellnr: "", datum: "", liefertermin: "", ansprech: "", positionen: [], zeichnungen: [] };
  for (const s of z) {
    let m;
    // Titel „Bestellung BE2799562“ bzw. „Rahmenauftrag ER2799010“
    if (!r.bestellnr && (m = s.match(/^(Rahmen\w*|Bestellung|Auftrag)\s+((?:BE|ER)\d{6,})\b/i))) {
      r.bestellnr = m[2];
      if (/^Rahmen/i.test(m[1])) r.kontrakt = true;
    }
    // Datum hinter der Belegart: „Bestellung: 01.12.2026“ (Rahmen: „Rahmenauftrag: …“)
    if (!r.datum && (m = s.match(new RegExp("^(?:Rahmen\\w*|Bestellung|Auftrag|Datum)\\s*:\\s*" + DATUM, "i")))) r.datum = isoAus(m[1]);
    // „Rückfragen an: Vorname Name“: im Auftrag steht als Ihr Zeichen nur der Vorname
    if (!r.ansprech && (m = s.match(/Rückfragen an\s*:\s*(.+)$/i))) r.ansprech = m[1].split(/\s{2,}/)[0].trim();
    // Rahmen: Gültigkeit, z. B. „Gültig bis: 31.12.2027“ oder „Laufzeit: 01.01.2027 - 31.12.2027“ (noch kein Vorbild)
    if (!r.laufzeitEnde && (m = s.match(new RegExp("(?:Gültig\\w*|Laufzeit\\w*|Vertragsende|Rahmenende|befristet)[^\\d]{0,20}(?:" + DATUM + "\\s*(?:bis|-|–)\\s*)?(?:bis:?\\s*)?" + DATUM, "i")))) {
      r.laufzeitEnde = isoAus(m[2]); if (m[1]) r.laufzeitAb = isoAus(m[1]);
    }
  }
  if (/^ER\d+$/i.test(r.bestellnr)) r.kontrakt = true;
  r.zeichen = (r.ansprech.split(/\s+/)[0] || "").trim();
  if (r.kontrakt) r.rahmenName = "Rahmenauftrag ";

  let p = null, tabelle = false, rahmenNr = "", rahmenDatum = "";
  const fertig = () => { if (p) r.positionen.push(p); p = null; };
  for (const s of z) {
    let m;
    if (/^Pos\b.*Artikel.*Menge/i.test(s)) { tabelle = true; continue; }
    if (!tabelle) continue;
    if (/^(Zwischensumme|Endsumme|Total|zzgl\.)/i.test(s)) { fertig(); tabelle = false; continue; }
    if (/^Seite\s+\d+\s+von\s+\d+/i.test(s)) continue;
    // Abruf: „aus Rahmenauftrag ER2799904 vom 01.07.2026:“ gilt für die folgenden Positionen
    if ((m = s.match(new RegExp("aus\\s+Rahmen\\w*\\s+(ER\\d{6,})(?:\\s+vom\\s+" + DATUM + ")?", "i")))) {
      fertig(); rahmenNr = m[1]; rahmenDatum = isoAus(m[2]); continue;
    }
    // „1 999-001 Stange  2'000 Stk  1.50  3'000.00“ (Bezeichnung kann mehrere Wörter haben)
    if ((m = s.match(/^(\d{1,3})\s+(\S+)\s+(.*?)\s+([\d'’]+(?:\.\d+)?)\s+([A-Za-z]{2,4})\.?(?:\s+([\d'’]+\.\d{2,4})(?:\s+([\d'’]+\.\d{2}))?)?$/))) {
      fertig();
      p = { pos: Number(m[1]), material: m[2], hoferNr: "", bezeichnung: m[3].trim(), menge: zahlAus(m[4]), einheit: m[5],
        preis: zahlAus(m[6]), pe: 1, waehrung: "CHF", zeichnung: "", index: "", kontrakt: rahmenNr, kontraktPos: 0,
        kontraktDatum: rahmenDatum, offen: null, termin: "", termine: [], kunde: "GT Joysticks" };
      continue;
    }
    if (!p) continue;
    if ((m = s.match(/^Index\s*:\s*(\S+)/i))) { p.index = m[1]; continue; }
    // „Eintrefftermin: 15.03.2027“, ein Rahmen könnte mehrere haben (mit Menge dahinter)
    if ((m = s.match(new RegExp("^(?:Eintreff|Liefer|Anliefer)\\w*\\s*:?\\s*" + DATUM + "(?:\\s+([\\d'’]+)\\s*[A-Za-z]{0,4})?", "i")))) {
      p.termine.push({ termin: isoAus(m[1]), menge: m[2] ? zahlAus(m[2]) : 0, bemerkung: "" });
      continue;
    }
    if (/^Betreff\s*:/i.test(s)) continue;
    // weitere Textzeile unter der Position gehört zur Bezeichnung
    if (!p.termine.length && !p.index && s.length < 60 && !/:/.test(s)) p.bezeichnung = (p.bezeichnung + " " + s).trim();
  }
  fertig();
  r.positionen.forEach((x) => {
    // Bei uns steht die Zeichnung oft mit dem Index dran („999-001a“)
    x.zeichnung = x.index ? x.material + x.index : "";
    x.mitIndexBuchstabe = true;
    if (x.termine.length === 1 && !x.termine[0].menge) x.termine[0].menge = x.menge;
    if (x.termine.some((t) => !t.menge)) x.termine = x.termine.slice(0, 1).map((t) => ({ ...t, menge: x.menge }));
    x.termin = (x.termine[0] || {}).termin || "";
    x.indexBestellung = x.index; x.indexQuelle = x.index ? "Bestellung" : "";
  });
  r.liefertermin = (r.positionen[0] || {}).termin || "";
  return r;
}
