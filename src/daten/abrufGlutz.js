// =================================================================
//  BESTELL-PDF VON GLUTZ LESEN (seit 1.1312.0)
//  Patrick 20. Dezember 2026: „das selbe für Glutz, dort gibt es
//  einzelbestellungen und rahmenbestellungen.“ Vorbild: Patricks Beispiel-PDF,
//  ein Abruf zum Rahmen von Auftrag 2026006880.
//  Glutz-Nummern: 812… = Bestellung (Einzel oder Abruf), 815… = Rahmen.
//  Ein Abruf hat unter der Position den Block „Abruf Rahmen | vom | Offen / Stk“.
//  Ergebnis im selben Aufbau wie abrufLesen (Faulhaber), damit AbrufPdf.jsx
//  beides gleich eintragen kann. Nur Lesen, ohne Datenbank (Prüfstand).
// =================================================================

const zahlAus = (s) => Number(String(s || "").replace(/['’\s]/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".")) || 0;
const isoAus = (s) => {
  const m = String(s || "").match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : "";
};
// Preis pro: E = Einheit, H = Hundert, T = Tausend
const PRO = { E: 1, H: 100, T: 1000 };
// Linke Spalte einer Zeile (rechts davon steht nach zwei Leerzeichen die Mengen-Spalte)
const links = (s) => String(s || "").split(/\s{2,}/)[0].trim();

// Ist das eine Glutz-Bestellung? Kopf „BESTELLUNG: 812…“ (bzw. „RAHMENBESTELLUNG …“) und Glutz als Absender
export function istGlutz(zeilen) {
  const t = zeilen.join("\n");
  return /Glutz AG/i.test(t) && /^\s*(?:RAHMEN\s*)?(?:BESTELLUNG|AUFTRAG|VERTRAG)\b[^\n]*?\d{6,}/im.test(t);
}

export function glutzLesen(zeilen0) {
  const z = zeilen0.map((x) => String(x || "").replace(/\u00a0/g, " ").trim()).filter((x) => x && x[0] !== "\f");
  const r = { kunde: "Glutz", bestellnr: "", datum: "", liefertermin: "", positionen: [], zeichnungen: [] };
  for (const s of z) {
    let m;
    if (!r.bestellnr && (m = s.match(/^((?:RAHMEN)?\s*(?:BESTELLUNG|AUFTRAG|VERTRAG)\w*)[:\s]+(\d{6,})/i))) {
      r.bestellnr = m[2];
      if (/RAHMEN/i.test(m[1])) r.kontrakt = true;
    }
    if (!r.datum && (m = s.match(/(?:^|\s)Datum:?\s+(\d{1,2}\.\d{1,2}\.\d{4})/))) r.datum = isoAus(m[1]);
    // „Ansprechperson Muster Fritz  Ihr Kontakt“: Ansprechperson = „Ihr Zeichen“ im Auftrag
    if (!r.ansprech && (m = s.match(/^Ansprechperson\s+(.+)$/i))) r.ansprech = links(m[1]).replace(/\s*Ihr Kontakt.*$/i, "").trim();
    // Rahmen: „Gültig 01.10.2026 bis 30.09.2027“ (Rahmenbestellung 815…, Patrick 20. Dezember 2026)
    if (!r.laufzeitEnde && (m = s.match(/(?:Gültig|Laufzeit|Vertragsende|befristet)\S*:?\s+(?:ab\s+|von\s+)?(?:(\d{1,2}\.\d{1,2}\.\d{4})\s*(?:bis|-|–)\s*)?(?:bis:?\s+)?(\d{1,2}\.\d{1,2}\.\d{4})/i))) {
      r.laufzeitEnde = isoAus(m[2]); if (m[1]) r.laufzeitAb = isoAus(m[1]);
    }
    // „Nr. / Datum 20269999 vom 03.06.2026“: Patrick trägt das Vertragsdatum als Bestelldatum ein (Auftrag 2026006880)
    if (!r.vertragDatum && (m = s.match(/Nr\.?\s*\/\s*Datum\s+(\d+)\s+vom\s+(\d{1,2}\.\d{1,2}\.\d{4})/i))) { r.vertragNr = m[1]; r.vertragDatum = isoAus(m[2]); }
    if (/^\s*RAHMEN/i.test(s) && /\d{6,}/.test(s)) r.kontrakt = true;
  }
  // 815… ist bei Glutz immer ein Rahmen (Aufträge 2026006880, 2026007081)
  if (/^815\d{5}$/.test(r.bestellnr)) r.kontrakt = true;
  r.zeichen = r.ansprech || "";
  if (r.kontrakt && r.vertragDatum) { r.bestellDatum = r.datum; r.datum = r.vertragDatum; }

  let p = null, tabelle = false, warte = "", spalten = [];
  const fertig = () => { if (p) r.positionen.push(p); p = null; };
  for (const s of z) {
    let m;
    if (/^Pos\.?\s.*Artikelbezeichnung/i.test(s)) { tabelle = true; continue; }
    if (!tabelle) continue;
    if (/^(Gesamtwert|Die Bestellung ist|Rahmenvertrag\/)/i.test(s)) { fertig(); tabelle = false; continue; }
    // „1,0 299901 > Ihre Ref. 10000-0001  2.000 Stk @ CHF 100,00 H  2.000,00“
    // nur mit Menge „@ CHF“ oder „Ihre Ref.“, sonst wäre „1,5 mm …“ in der Bezeichnung eine neue Position
    // Rahmen (Scan): „1,0 299902 10000-0002 10.000 St @ CHF 100,00 H 10.000,00“ ohne „Ihre Ref.“
    if ((m = s.match(/^(\d{1,3})[,.](\d)\s+(\S+)(.*)$/)) && /[@©]\s*[A-Z]{3}|Ihre\s+Ref/i.test(m[4])) {
      fertig();
      const rest = m[4];
      p = { pos: Number(m[1]), material: m[3], hoferNr: (rest.match(/Ihre\s+Ref\.?\s*:?\s*([\w-]+)/i) || rest.match(/^\s*(\d{5}-\d{4})\b/) || [])[1] || "",
        bezeichnung: "", menge: 0, einheit: "", preis: 0, pe: 1, waehrung: "", zeichnung: "", index: "", zeichnungPos: "", ausfuehrung: "",
        kontrakt: "", kontraktPos: 0, kontraktDatum: "", offen: null, termin: "", kunde: "Glutz", peBehalten: true };
      const mm = rest.match(/([\d.']+(?:,\d+)?)\s+([A-Za-z]{2,4})\.?\s*[@©]\s*([A-Z]{3})\s+([\d.']+,\d{2,4})\s*([EHT])?/)
        || rest.replace(/^\s*\d{5}-\d{4}\b/, "").match(/([\d.']+(?:,\d+)?)\s+([A-Za-z]{2,4})\b/);
      if (mm) { p.menge = zahlAus(mm[1]); p.einheit = mm[2]; if (mm[4]) { p.waehrung = mm[3]; p.preis = zahlAus(mm[4]); p.pe = PRO[mm[5] || "E"] || 1; } }
      warte = "";
      continue;
    }
    if (!p) continue;
    // Spalten nach dem Kopf: Abruf „Glutz Zeichnung Index Pos. Ausf.“, Rahmen nur „Glutz Zeichnung Ausf.“
    if (/^Glutz\s+Zeichnung\b/i.test(s)) { warte = "zeichnung"; spalten = s.replace(/^Glutz\s+/i, "").split(/\s+/).map((x) => x.replace(/\W/g, "").toLowerCase()); continue; }
    if (/^Abruf\s+Rahmen\b/i.test(s)) { warte = "abruf"; continue; }
    if (warte === "zeichnung") {
      // „M99901 001 0 2“: Zeichnung, Index, Pos., Ausführung
      const t = s.split(/\s+/), wert = (n) => (spalten.indexOf(n) >= 0 ? t[spalten.indexOf(n)] || "" : "");
      p.zeichnung = wert("zeichnung") || t[0] || ""; p.index = wert("index"); p.zeichnungPos = wert("pos"); p.ausfuehrung = wert("ausf");
      warte = ""; continue;
    }
    if (warte === "abruf" && (m = s.match(/^(\d{6,})\s+(\d{1,2}\.\d{1,2}\.\d{4})?\s*([\d.']+)?/))) {
      p.kontrakt = m[1]; p.kontraktDatum = isoAus(m[2]); if (m[3] != null) p.offen = zahlAus(m[3]);
      warte = ""; continue;
    }
    if ((m = s.match(/Mindestmenge:?\s+([\d.']+)/i))) p.mindestmenge = zahlAus(m[1]);
    if (!p.termin && (m = s.match(/(?:Anliefer|Liefer)(?:termin|datum):?\s+(\d{1,2}\.\d{1,2}\.\d{4})/i))) p.termin = isoAus(m[1]);
    // Bezeichnung: erste Textzeile der linken Spalte (ohne Strichcode „*299901*“)
    // Texterkennung kennt keine Spalten: rechts angehängtes „Anliefertermin …“/„Mindestmenge …“ abschneiden
    const l = links(s).replace(/\s+(?:Anliefer\w*|Liefertermin|Mindestmenge)\b.*$/i, "").trim();
    if (!p.bezeichnung && l && !/^\*.*\*$/.test(l) && !/termin|Anlieferort/i.test(l)) p.bezeichnung = l;
  }
  fertig();
  r.positionen.forEach((x) => { if (!x.termin) x.termin = r.liefertermin; x.indexBestellung = x.index; x.indexQuelle = x.index ? "Bestellung" : ""; });
  return r;
}
