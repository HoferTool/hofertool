// =================================================================
//  QMS: Lieferantenbewertung (seit 1.483.0, Wunsch Patrick 11. November
//  2026: „ich schicke jährlich nur Seite 1 mit der Lieferantenliste,
//  welche bewertet werden, und wir machen die Bewertung hier“).
//
//  Liest Seite 1 aus dem Gewatec „Auswahl Lieferanten zur periodischen
//  Bewertung nach Anzahl Bestellungen“ (eingescannt mit Texterkennung,
//  darum mit I statt 1, „'/o“ statt %, Strichen als „mmm“ dazwischen) und
//  rechnet die Bewertung wie auf dem Gewatec-Blatt: fünf Kriterien mit
//  je fünf Smileys, Punktzahl 20–100, 20–60 sperren, 60–80 Massnahme,
//  80–100 keine Massnahme. Ohne Abhängigkeiten, damit der Prüfstand es
//  in Node prüfen kann.
// =================================================================

export const LB_KRITERIEN = [
  ["t", "Termintreue"], ["p", "Preis"], ["b", "Beratungskompetenz"], ["q", "Qualität"], ["r", "Reklamationsmanagement"],
];
// Smileys von links (rot) nach rechts (dunkelgrün) wie auf dem Blatt
export const LB_STUFEN = [[1, "😠", "sehr schlecht"], [2, "🙁", "schlecht"], [3, "😐", "genügend"], [4, "🙂", "gut"], [5, "😄", "sehr gut"]];

// Ampel wie auf dem Gewatec-Blatt
export function lbAmpel(p) {
  const n = Number(p);
  if (!(n > 0)) return null;
  if (n < 60) return ["rot", "Lieferant sperren"];
  if (n < 80) return ["gelb", "Massnahme erforderlich"];
  return ["gruen", "keine Massnahme erforderlich"];
}

// Vorschlag aus den Smileys: jedes Kriterium 1–5, alle fünf auf 5 = 100
export function lbVorschlag(k) {
  const w = LB_KRITERIEN.map(([x]) => Number((k || {})[x])).filter((x) => x > 0);
  if (!w.length) return null;
  return Math.round((w.reduce((a, b) => a + b, 0) / w.length) * 20);
}
export const lbPunkte = (v) => (Number(v && v.punkte) > 0 ? Number(v.punkte) : lbVorschlag(v && v.k));

// Texterkennung: I, l, O, t, ' in Zahlen
function zahl(s) {
  const t = String(s || "").replace(/'\/o/g, "%").replace(/[Il|]/g, "1").replace(/[Oo]/g, "0").replace(/^t/, "1")
    .replace(/(\d)\s+\./g, "$1.").replace(/\.\s+(\d)/g, ".$1").replace(/['’`"]/g, "").replace(",", ".");
  const n = parseFloat(t.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : null;
}
const DAT = /([\dOoIlt]{1,2})\.\s?([\dOoIlt]{1,2})[.,]?\s?(\d{4})/;
const ziffern = (x) => x.replace(/[Oo]/g, "0").replace(/[Ilt]/g, "1");
const iso = (s) => {
  const m = DAT.exec(s || "");
  if (!m) return null;
  const t = ziffern(m[1]), mo = ziffern(m[2]);
  if (!/^\d+$/.test(t + mo) || +mo < 1 || +mo > 12 || +t < 1 || +t > 31) return null;
  return m[3] + "-" + mo.padStart(2, "0") + "-" + t.padStart(2, "0");
};
const PROZ = /([\dIlOt'’. ]{1,7}(?:%|['!]?\/[o0]))(.*)$/;

// Zeilen von Seite 1 → { von, bis, jahr, druck, total, liste: [{nr, name, anteil, best}] }
export function lbListeLesen(zeilen) {
  const aus = { von: null, bis: null, jahr: null, druck: null, total: null, liste: [] };
  // Der Prozentwert steht beim Scan manchmal eine Zeile über dem Namen
  let offen = null;
  for (const z0 of zeilen) {
    const z = String(z0 || "").replace(/\s+/g, " ").trim();
    if (!aus.von && /zeitraum/i.test(z)) {
      const d = z.split(/\bbis\b/i);
      aus.von = iso(d[0]); aus.bis = iso(d[1]);
    }
    if (!aus.druck && /druck/i.test(z)) aus.druck = iso(z.split(/druck/i)[1]);
    const t = /^total\b\D*([\d'’.,Il ]+)$/i.exec(z);
    if (t) { aus.total = zahl(t[1].replace(/\s/g, "")); continue; }
    // „20384 Steeltec  I2.79%  93“, Nummer manchmal mit Leerzeichen „201 06“
    const allein = new RegExp("^" + PROZ.source).exec(z);
    if (allein && !allein[2].trim()) { offen = zahl(allein[1].replace(/\s/g, "")); continue; }
    const m = /^([\dIil]{5}|\d{2,3}\s?['’]?\s?\d{1,3})\s+(.+?)\s*$/.exec(z);
    if (!m) continue;
    const nr = ziffern(m[1].replace(/[i]/g, "1")).replace(/\D/g, "");
    if (nr.length !== 5) continue;
    let rest = m[2];
    const pz = PROZ.exec(rest);
    let anteil = null, best = null;
    if (pz) {
      anteil = zahl(pz[1].replace(/\s/g, ""));
      const b = /(\d[\dIl]*)\s*$/.exec(pz[2].trim());
      if (b) best = zahl(b[1]);
      rest = rest.slice(0, pz.index);
    }
    if (anteil == null && offen != null) anteil = offen;
    offen = null;
    // Striche des Balkens kommen als „mmm“, „aamam“, „W“ dazwischen
    const name = rest.split(/\s{2,}/)[0].split(" ").filter((w, i, a) => !(i === a.length - 1 && i > 0 && (/^(?=[maiwtg«ö]*m)[maiwtg«ö]{2,}$/i.test(w) || w === "W"))).join(" ").replace(/\s+[a-zäöü«]$/, "").replace(/[\s"'’*]+$/, "").trim();
    if (!name || /^seite/i.test(name)) continue;
    if (aus.liste.some((x) => x.nr === nr)) continue;
    aus.liste.push({ nr, name, anteil: anteil != null && anteil < 100 ? anteil : null, best });
  }
  if (aus.bis) aus.jahr = Number(aus.bis.slice(0, 4));
  else if (aus.von) aus.jahr = Number(aus.von.slice(0, 4));
  return aus;
}

// Vorschlag, wer bewertet wird: die grössten bis zusammen knapp 80 % der
// Bestellungen (so hat Hofer + Co bisher ausgewählt), höchstens 12
export function lbAuswahlVorschlag(liste) {
  const aus = [];
  let summe = 0;
  for (const x of liste) {
    if (aus.length >= 12 || summe >= 78) break;
    aus.push(x.nr);
    summe += Number(x.anteil) || 0;
  }
  return aus;
}

// =================================================================
//  Kategorie im HOFER-ERP (seit 1.1044.0, Patrick 3. Dezember 2026:
//  „die lieferantenbewertung kommt dann jetzt nicht mehr aus dem gewatec.
//  somit muss die kategorisierung der zu bewertenden lieferanten im hofer
//  erp gemacht werden“). Je Lieferant in erp_partner.daten.lb =
//  { kat: "A" | "B" | "C", aus, am }. Die Zahl der Bestellungen je Jahr
//  kommt aus den Bestellungen im ERP (eigene und aus dem Gewatec
//  übernommene), nicht mehr aus der Gewatec-Liste.
// =================================================================
export const LB_KATEGORIEN = [
  ["A", "A · jedes Jahr bewerten"],
  ["B", "B · bewerten, wenn im Jahr bestellt"],
  ["C", "C · nicht bewerten"],
];
export const lbKatText = (k) => (LB_KATEGORIEN.find((x) => x[0] === k) || [null, "nicht festgelegt"])[1];

// Gesetzte Kategorie am ERP-Lieferanten, sonst leer
export const lbKat = (p) => String((((p || {}).daten || {}).lb || {}).kat || "");

// Einmalige Übernahme der bisherigen Einteilung: im Gewatec „Bewertung“
// angehakt = A, in der letzten Auswahl der Lieferantenbewertung = B, sonst C.
export function lbKatUebernahme(p, letzteAuswahl) {
  const gw = ((p.daten || {}).gewatec || {});
  if (String(gw.Bewertung || "") === "1") return { kat: "A", aus: "Gewatec: Bewertung angehakt" };
  if ((letzteAuswahl || []).includes(String(p.nr))) return { kat: "B", aus: "Lieferantenbewertung bisher" };
  return { kat: "C", aus: "bisher nicht bewertet" };
}

// Bestellungen zählen: zeilen = [{typ?, nr, partner_id}] (Positionen, darum je
// Beleg-Nr. nur einmal). Gibt Map partner_id → Anzahl Bestellungen.
export function lbBestellungenZaehlen(zeilen) {
  const je = new Map();
  for (const z of zeilen || []) {
    if (!z || !z.partner_id || !z.nr) continue;
    if (!je.has(z.partner_id)) je.set(z.partner_id, new Set());
    je.get(z.partner_id).add(String(z.nr));
  }
  return new Map([...je].map(([k, s]) => [k, s.size]));
}

// Liste wie bisher aus dem Gewatec, aber aus dem ERP:
// alle Lieferanten mit Bestellungen im Jahr plus alle A, nach Bestellungen
// sortiert; Auswahl = A immer, B mit Bestellungen, ohne Kategorie nie.
export function lbErpListe(partner, anzahl, jahr) {
  const lief = (partner || []).filter((p) => p.art === "lieferant");
  const total = lief.reduce((s, p) => s + (anzahl.get(p.id) || 0), 0);
  const liste = lief.filter((p) => (anzahl.get(p.id) || 0) > 0 || lbKat(p) === "A")
    .map((p) => {
      const best = anzahl.get(p.id) || 0;
      return { nr: String(p.nr), name: p.name, best, anteil: total ? Math.round((best / total) * 10000) / 100 : 0, kat: lbKat(p) };
    })
    .sort((a, b) => b.best - a.best || a.name.localeCompare(b.name));
  const auswahl = liste.filter((x) => x.kat === "A" || (x.kat === "B" && x.best > 0)).map((x) => x.nr);
  return { jahr, von: jahr + "-01-01", bis: jahr + "-12-31", total, liste, auswahl, quelle: "erp" };
}
