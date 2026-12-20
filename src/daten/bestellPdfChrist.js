// =================================================================
//  BESTELL-PDF LESEN (Christ & Heiri)
//  Wunsch Patrick 20. Dezember 2026: „und auch christ und heiri … hier gibt
//  es in der regel nur einzelbestellungen, aber auch evtl. mit mehreren
//  fälligkeiten“. Aufbau der Bestellung: Kopf mit „Bestell-Nr. : …“,
//  „Datum : …“, „Unser Zeichen : Name, Vorname“; je Position eine Nummer
//  allein auf der Zeile, dann „3’ 000 Stk Bezeichnung  24,80 1  74.400,00“,
//  „Zeichnung : 04-… / Index: C.1“, „Ident-Nr. : …“ und ein LIEFERPLAN mit
//  einer Zeile je Termin („18.11.2027  3’ 000 Stk Bemerkung“).
//  Vorbild: ein Auftrag von Patrick. Dort ist die Zeichnung zugleich die
//  „Ident-Nr. Kunde“, der Index steht wie im PDF („C.1“) und die
//  Ident-Nr. aus dem PDF ist oft unsere Artikelnummer.
//  Nur Lesen, ohne Datenbank, damit der Prüfstand es allein prüfen kann.
// =================================================================

const zahlAus = (s) => Number(String(s || "").replace(/['’\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;
const isoAus = (s) => {
  const m = String(s || "").match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : "";
};
// Menge mit Tausender-Apostroph, den der PDF-Text gern trennt: „3’ 000“, „14’000“, „500“
const MENGE = "(\\d+(?:\\s*['’]\\s*\\d{3})*(?:[.,]\\d+)?)";

export function istChristHeiri(zeilen) {
  return (zeilen || []).slice(0, 80).some((s) => /CHRIST\s*&\s*HEIRI|CHRISTUNDHEIRI/i.test(String(s || "")));
}

// „Muster, Erika“ → „E. Muster“ (so steht es im Vorbild unter „Ihr Zeichen“)
export function zeichenKurz(s) {
  const m = String(s || "").trim().match(/^([^,]+),\s*(\S)/);
  return m ? m[2].toUpperCase() + ". " + m[1].trim() : String(s || "").trim();
}

// Ergebnis wie abrufLesen (Faulhaber), dazu je Position termine: [{ termin, menge, bemerkung }]
export function christHeiriLesen(zeilen0) {
  const z = (zeilen0 || []).map((x) => String(x || "").replace(/\s+/g, " ").trim()).filter((x) => x && !x.startsWith("\f"));
  const r = { kunde: "christheiri", kundeSuche: "christ\\s*(&|und|\\+)\\s*heiri", bestellnr: "", datum: "", liefertermin: "", ansprech: "", positionen: [] };
  for (const s of z) {
    let m;
    if (!r.bestellnr && (m = s.match(/Bestell-?\s*Nr\.?\s*:?\s*(\d{6,})/i))) r.bestellnr = m[1];
    if (!r.datum && (m = s.match(/(?:^|\s)Datum\s*:\s*(\d{1,2}\.\d{1,2}\.\d{4})/))) r.datum = isoAus(m[1]);
    if (!r.ansprech && (m = s.match(/Unser Zeichen\s*:\s*(.+)$/i))) r.ansprech = m[1].trim();
  }
  r.zeichen = zeichenKurz(r.ansprech);
  let p = null, lieferplan = false, tabelle = false;
  const fertig = () => { if (p) r.positionen.push(p); p = null; lieferplan = false; };
  for (const s of z) {
    let m;
    // Tabellenkopf „Pos Menge Artikel / Benennung …“ steht auf jeder Seite; erst danach zählen Positionen
    if (/^Pos\b.*Menge/i.test(s)) { tabelle = true; continue; }
    if (!tabelle) continue;
    if (/^(Zwischensumme|Netto-Warenwert|Total)\b/i.test(s)) { fertig(); tabelle = false; continue; }
    if (/^-{10,}$/.test(s)) { fertig(); continue; }
    if (/^_{10,}$/.test(s)) continue;
    // Positionsnummer allein auf der Zeile
    if ((m = s.match(/^(\d{1,3})$/))) {
      fertig();
      p = { pos: Number(m[1]), material: "", hoferNr: "", ident: "", bezeichnung: "", menge: 0, einheit: "", preis: 0, pe: 1,
        waehrung: "CHF", zeichnung: "", index: "", kontrakt: "", kontraktPos: 0, offen: null, termin: "", termine: [] };
      continue;
    }
    if (!p) continue;
    if (/^LIEFERPLAN/i.test(s)) { lieferplan = true; continue; }
    if (lieferplan) {
      if (/^Termin/i.test(s)) continue;
      if ((m = s.match(new RegExp("^(\\d{1,2}\\.\\d{1,2}\\.\\d{4})\\s+" + MENGE + "\\s*([A-Za-z]{2,4})?\\.?\\s*(.*)$")))) {
        p.termine.push({ termin: isoAus(m[1]), menge: zahlAus(m[2]), bemerkung: (m[4] || "").trim() });
      }
      continue;
    }
    // Hauptzeile: „3’ 000 Stk Ring Ø 19.5 x 8.83 blank  24,80 1  74.400,00“
    if (!p.menge && (m = s.match(new RegExp("^" + MENGE + "\\s+([A-Za-z]{2,4})\\.?\\s+(.*?)\\s+([\\d.'’]+,\\d{2,4})\\s+(\\d+)\\s+([\\d.'’]+,\\d{2})$")))) {
      p.menge = zahlAus(m[1]); p.einheit = m[2]; p.bezeichnung = m[3].trim(); p.preis = zahlAus(m[4]); p.pe = Number(m[5]) || 1;
      continue;
    }
    // ohne Preis (selten): nur Menge, Einheit, Bezeichnung
    if (!p.menge && (m = s.match(new RegExp("^" + MENGE + "\\s+(Stk|ST|Stück|Stck|pce|kg|m)\\.?\\s+(.+)$", "i")))) {
      p.menge = zahlAus(m[1]); p.einheit = m[2]; p.bezeichnung = m[3].trim();
      continue;
    }
    if ((m = s.match(/^Zeichnung\s*:\s*(\S+)(?:\s*\/\s*Index\s*:?\s*(\S+))?/i))) { p.zeichnung = m[1]; if (m[2]) p.index = m[2]; continue; }
    if ((m = s.match(/^Ident-?\s*Nr\.?\s*:\s*(\S+)/i))) { p.ident = m[1]; continue; }
    if (/^(Artikel-Code|Ihr Angebot)\b/i.test(s)) continue;
    // Werkstoffzeile u. ä. unter der Bezeichnung
    if (p.menge && !p.zeichnung && !p.werkstoff) p.werkstoff = s;
  }
  fertig();
  r.positionen.forEach((x) => {
    // Die Zeichnung ist bei uns die „Ident-Nr. Kunde“; die Ident-Nr. aus dem PDF ist oft unsere Artikelnummer
    x.material = x.zeichnung || x.ident;
    if (/^\d{5}-\d{4}$/.test(x.ident)) x.hoferNr = x.ident;
    if (!x.termine.length && x.termin) x.termine = [{ termin: x.termin, menge: x.menge, bemerkung: "" }];
    x.termin = (x.termine[0] || {}).termin || "";
    x.indexBestellung = x.index; x.indexQuelle = x.index ? "Bestellung" : "";
  });
  r.liefertermin = (r.positionen[0] || {}).termin || "";
  r.zeichnungen = [];
  return r;
}
