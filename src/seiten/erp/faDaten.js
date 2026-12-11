// =================================================================
//  DATEN EINES FA FÜR WBG UND BEGLEITBLATT (seit 1.994.0)
//  Patrick 1. Dezember 2026: „Warenbegleitscheine werden wir nicht mehr
//  aus dem WBG-Pool haben, sondern aus dem FA im HOFER-ERP“ und „sobald
//  ZA extern Arbeiten im FA sind, brauchen wir einen Ausdruck mit den
//  Daten, die man nach dem Drehen für die Weiterbearbeitung braucht“.
//  Woher die Felder kommen (Patrick 1. Dezember 2026):
//   - Material oben: das Material des Artikels, wie es dort steht
//   - Material unten (neben K-Art.-Nr.): Werkstoff-Nr. = Ident-Nr. des Rohmaterials
//   - Waschprog-Nr.: Vorschriften des Artikels, sonst „CNC-Programm Nr.“ im Arbeitsgang Waschen (Gewatec)
//   - Verpackungsart: Verpackungsvorschrift des Artikels
//   - Kunden-Auftrag Nr.: seit 1.1000.0 aus der Verknüpfung beim „FA erstellen“, sonst „Lager-FA“
// =================================================================
import { zaZuordnung, zaGehoertZu } from "../../daten/za.js";
import { zahl, posIdx, gebucht } from "../../daten/erp.js";

const istWaschen = (ag) => /WASCH/i.test(String(ag.ag_code || ag.code || "") + " " + String(ag.bez || ""));
export const agPos = (ag, i) => ag.pos || (i + 1) * 10;

// Waschprogramm: zuerst im FA, sonst im Arbeitsplan des Artikels
// Vorschriften im Artikel sind seit 1.1041.0 einzelne Punkte (Patrick 3. Dezember 2026: „nicht reine
// textfelder sondern einzelne punkt“). Gespeichert bleibt ein Text mit einem Punkt je Zeile, damit alle
// bisherigen Leser und alte Einträge weiter passen; hier die Punkte als Liste bzw. in einer Zeile.
export const vsPunkte = (t) => (Array.isArray(t) ? t : String(t || "").split("\n")).map((x) => String(x || "").trim()).filter(Boolean);
export const vsZeile = (t, trenner) => vsPunkte(t).join(trenner || ", ");
// Punkte mit Herkunft (seit 1.1041.0): daten.vorschriften.punkte[bereich] = [{ text, rk_id, rk_nr }].
// rk_* gesetzt, wenn der Punkt aus einer Reklamation (D5 Abstellmassnahmen) stammt (Patrick 3. Dezember 2026:
// „es werden hier auch punkte aus dem reklamationsmanagement D5 Abstellmassnahmen einfliessen“).
// Ohne diese Liste (ältere Artikel) gelten die Zeilen des Textes.
export function vsPunkteMitHerkunft(vs, k) {
  const l = vs && vs.punkte && Array.isArray(vs.punkte[k]) ? vs.punkte[k] : null;
  if (l) return l.map((p) => (typeof p === "string" ? { text: p } : { ...p, text: String((p && p.text) || "") })).filter((p) => p.text.trim());
  return vsPunkte(vs && vs[k]).map((text) => ({ text }));
}

export function waschprogAus(ap, artikelAp) {
  for (const liste of [ap || [], artikelAp || []]) {
    const ag = liste.find((x) => istWaschen(x) && String(x.cnc || "").trim());
    if (ag) return String(ag.cnc).trim();
  }
  return "";
}

function kundenAuftrag(d, b) {
  const k = (b.daten || {}).kunde_auftrag;
  const au = (k && d.belegMap.get(k.id)) || (b.bezug_id && d.belegMap.get(b.bezug_id)) || null;
  if (!k && !(au && au.typ === "auftrag")) return { kAuftrag: "", ihreNr: "", lagerFa: !!(b.daten || {}).lager_fa };
  const nr = (au && au.nr) || k.nr;
  return { kAuftrag: nr + (k && k.pos ? " / Pos " + k.pos : ""), ihreNr: (au && (au.daten || {}).ihre_nr) || (k && k.ihre_nr) || "", lagerFa: false };
}

export function faDaten(d, b) {
  const pos = (d.posJe.get(b.id) || []).find((x) => x.artikel_id) || (d.posJe.get(b.id) || [])[0] || {};
  const a = d.artikelMap.get(pos.artikel_id) || null;
  const ad = (a && a.daten) || {};
  const idx = posIdx(d, pos);
  const roh = ad.rohmaterial_id ? d.artikelMap.get(ad.rohmaterial_id) : null;
  const pw = (b.daten && b.daten.planwand) || {};
  const ap = ((b.daten && b.daten.ap) || []).length ? b.daten.ap : (a && a.arbeitsplan) || [];
  const vs = ad.vorschriften || {};
  const kunde = d.partnerMap.get(b.partner_id) || (a && d.partnerMap.get(a.kunde_id)) || null;
  // Bestellungen ZA extern dieses FA (daten.fa_id, daten.ag_pos wie in der Logistik)
  // Seit 1.1184.0 auch Bestellungen, bei denen FA und Arbeitsgang an einer Position stehen
  const zaPosVon = (x) => ((d.posJe && d.posJe.get(x.id)) || []).filter((p) => zaGehoertZu(x, p, b));
  const zaBest = d.belege.filter((x) => x.typ === "bestellung" && x.status !== "storniert" && ((x.daten || {}).fa_id === b.id || zaPosVon(x).length));
  // Nur die externen Arbeitsgänge, in der Reihenfolge des Arbeitsplans
  // (Patrick 1. Dezember 2026: „nimm ins Begleitblatt nur die externen Arbeitsgänge der Reihenfolge nach“)
  const nachher = ap.map((x, i) => ({ ...x, pos: agPos(x, i), _i: i })).filter((x) => x.extern);
  return {
    nr: b.nr, a, ad, idx, pos,
    hoco: a ? a.nr : "",
    bezeichnung: (a && a.bezeichnung) || pos.text || "",
    material: (roh && (roh.bezeichnung || roh.nr)) || ad.material || pw.material || "",
    // Werkstoff-Nr.: von Hand im Artikel, sonst die Ident-Nr. des Rohmaterials aus dem Gewatec
    // (Patrick 1. Dezember 2026: „liegt in den Artikeltabellen vom Rohmaterial bei Ident-Nr.“)
    wkstNr: ad.wkst_nr || (roh && roh.daten && (roh.daten.werkstoff || (roh.daten.gewatec || {}).IdentNr)) || "",
    zNr: (a && a.zeichnung) || "",
    kArt: ad.kunden_nr || ad.zeichnung_nr || "",
    // Waschprogramm: zuerst bei den Vorschriften des Artikels (seit 1.996.0), sonst im Arbeitsgang Waschen
    waschprog: String(vs.waschprog || "").trim() || waschprogAus(b.daten && b.daten.ap, a && a.arbeitsplan),
    // WBG hat für die Verpackungsart nur eine Zeile: Punkte mit Komma
    verpackung: vsZeile(vs.verpackung),
    vs,
    kunde: kunde ? kunde.name : "",
    maschine: [pw.maschine_nr, pw.maschine].filter(Boolean).join(" "),
    menge: zahl(pos.menge), einheit: pos.einheit || "Stk",
    fertig: pos.id ? gebucht(d, pos.id, "fertig") : 0,
    termin: pos.termin || "",
    nachher,
    // Alle Arbeitsgänge für das ganze FA-Blatt (seit 1.1046.0, Patrick 3. Dezember 2026:
    // „struktur gleich wie beim begleitblatt …, nur mit allen arbeitsgängen“)
    alleAg: ap.map((x, i) => ({ ...x, pos: agPos(x, i), _i: i })),
    zaBest: (agPosNr) => zaBest.find((x) => zaPosVon(x).some((p) => String(zaZuordnung(x, p).ag_pos) === String(agPosNr))
      || ((x.daten || {}).fa_id === b.id && String(x.daten.ag_pos) === String(agPosNr))) || null,
    hatExtern: ap.some((x) => x.extern),
    // Kundenauftrag (seit 1.1000.0): verknüpft beim „FA erstellen“, sonst Lager-FA
    ...kundenAuftrag(d, b),
  };
}
