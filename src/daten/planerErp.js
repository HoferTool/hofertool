// =================================================================
//  PLANER-DASHBOARD MIT DATEN AUS DEM HOFER-ERP (Vorschau seit 1.1321.0)
//  Wunsch Patrick 23. Dezember 2026: „mach mal alles, aber vorschau-
//  mässig, um anzupassen was nicht passt“. Vier Dinge:
//   1. Stand des Materials aus der ERP-Bestellung statt nur aus dem Text
//      „300 kg · Schmobi 2026008672“: Lieferant, bestellte Menge, nächster
//      Termin, schon eingegangen (Gewatec-Lieferungen + Rohmaterial-Eingänge).
//      Ganz eingegangen = da.
//   2. Für Fehlendes je Lieferant eine Bestellung im ERP vorbereiten
//      (Fenster der ERP-Bestellung, noch nicht gespeichert).
//   3. Termin der Bestellung nach dem Start des Auftrags = „Liefertermin
//      nach Start“, auch wenn im Auftrag kein Liefertermin steht.
//   4. Kundentermine: nächste offene Fälligkeit der ERP-Aufträge zum
//      Artikel (HOCO Nr.) neben dem Ende auf der Planwand.
//  Ein Schalter „ERP“ im Planer schaltet alles ab (Pad-Zustand pad.planer.erp).
//  Das ERP lädt hier nur Bestellungen und offene Aufträge, nicht alles.
//  Fehlt das ERP-Recht oder antwortet es nicht, bleibt der Planer wie bisher.
// =================================================================
import { alt } from "../bruecke.jsx";
import { lieferantIn } from "./planer.js";

const BE_ALLE = /(^|[^0-9])(20[0-9]{8})(?![0-9])/g;
export const bestellNummern = (text) => [...new Set([...String(text || "").matchAll(BE_ALLE)].map((m) => m[2]))];
const zahl = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
export const normBez = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

// In Stücken, damit die Adresse nicht zu lang wird
async function inStuecken(tabelle, spalten, feld, werte, mehr) {
  const raus = [];
  const liste = [...new Set(werte.filter(Boolean))];
  for (let i = 0; i < liste.length; i += 80) {
    let q = alt.db.from(tabelle).select(spalten).in(feld, liste.slice(i, i + 80));
    if (mehr) q = mehr(q);
    const r = await q;
    if (r.error) throw r.error;
    raus.push(...(r.data || []));
  }
  return raus;
}

// Was von einer Bestellposition schon da ist: Gewatec-Lieferungen und
// von Hand erfasste Rohmaterial-Eingänge (wie eingegangen() im ERP)
export function posEingang(p) {
  const d = p.daten || {};
  const summe = (l) => (Array.isArray(l) ? l : []).reduce((s, e) => s + zahl(e && e.menge), 0);
  return summe(d.lieferungen_gw) + summe(d.eingaenge_rm);
}
// Nächster offener Termin: offene Fälligkeit mit Datum (ohne „auf Abruf“),
// sonst der Termin der Position
export function posTermin(p) {
  const ab = ((p.daten || {}).abrufe || []).filter((a) => a && !a.erledigt && !a.abruf && a.termin);
  if (ab.length) return ab.map((a) => String(a.termin).slice(0, 10)).sort()[0];
  return p.termin ? String(p.termin).slice(0, 10) : null;
}
const posErledigt = (p) => !!((p.daten || {}).erledigt_gewatec || (p.daten || {}).erledigt_unter);

// Lädt, was der Planer aus dem ERP braucht. nummern = BE-Nr. aus den
// Aufträgen. Gibt null zurück, wenn das ERP nicht lesbar ist.
export async function erpLaden(nummern, artikelNrn) {
  const kopfSpalten = "id, typ, nr, art, status, partner_id, datum";
  const [offenR, genannt] = await Promise.all([
    alt.db.from("erp_belege").select(kopfSpalten).in("typ", ["bestellung", "auftrag"]).eq("status", "offen").limit(5000),
    inStuecken("erp_belege", kopfSpalten, "nr", nummern, (q) => q.eq("typ", "bestellung")),
  ]);
  if (offenR.error) throw offenR.error;
  const belege = new Map();
  for (const b of [...(offenR.data || []), ...genannt]) if (b.status !== "storniert") belege.set(b.id, b);
  const pos = await inStuecken("erp_positionen", "id, beleg_id, pos, artikel_id, text, menge, einheit, termin, daten", "beleg_id", [...belege.keys()]);
  const [artikel, partner] = await Promise.all([
    inStuecken("erp_artikel", "id, nr, bezeichnung, art", "id", pos.map((p) => p.artikel_id)),
    inStuecken("erp_partner", "id, nr, name", "id", [...belege.values()].map((b) => b.partner_id)),
  ]);
  // Rohmaterial-Artikel für neue Bestellungen (Bezeichnung = Material der Planwand)
  const rohR = await alt.db.from("erp_artikel").select("id, nr, bezeichnung, art, einheit").eq("art", "rohmaterial").limit(10000);
  const lieferantenR = await alt.db.from("erp_partner").select("id, nr, name").eq("art", "lieferant").limit(2000);
  const artMap = new Map(artikel.map((a) => [a.id, a]));
  const partMap = new Map(partner.map((p) => [p.id, p]));
  const zeilen = pos.map((p) => {
    const b = belege.get(p.beleg_id) || {};
    const a = artMap.get(p.artikel_id) || null;
    return { p, b, a, typ: b.typ, nr: b.nr, rahmen: b.art === "rahmen", lieferant: (partMap.get(b.partner_id) || {}).name || "",
      partner_id: b.partner_id || null,
      bez: a ? a.bezeichnung || a.nr : p.text || "", artNr: a ? a.nr : "",
      menge: zahl(p.menge), einheit: p.einheit || "", eingang: posEingang(p), termin: posTermin(p),
      erledigt: posErledigt(p) || b.status === "abgeschlossen" };
  });
  const jeNr = new Map();
  const offenJeMaterial = new Map();
  const kundeJeArtikel = new Map();
  const wanted = new Set((artikelNrn || []).map(String));
  for (const z of zeilen) {
    if (z.typ === "bestellung") {
      if (!jeNr.has(z.nr)) jeNr.set(z.nr, []);
      jeNr.get(z.nr).push(z);
      if (!z.erledigt && z.b.status === "offen" && /kg/i.test(z.einheit) && (z.rahmen || z.eingang < z.menge * 0.98)) {
        const k = normBez(z.bez);
        if (!offenJeMaterial.has(k)) offenJeMaterial.set(k, []);
        offenJeMaterial.get(k).push(z);
      }
    } else if (z.typ === "auftrag" && z.b.status === "offen" && !z.erledigt && z.artNr && wanted.has(z.artNr)) {
      // Offene Fälligkeiten mit Datum, je eine Zeile
      const ab = ((z.p.daten || {}).abrufe || []).filter((a) => a && !a.erledigt && !a.abruf && a.termin);
      const liste = ab.length ? ab.map((a) => ({ termin: String(a.termin).slice(0, 10), menge: zahl(a.menge) - zahl(a.geliefert), kw: a.kw || "" }))
        : z.p.termin ? [{ termin: String(z.p.termin).slice(0, 10), menge: z.menge, kw: z.p.termin_kw || "" }] : [];
      for (const f of liste) {
        if (f.menge <= 0) continue;
        if (!kundeJeArtikel.has(z.artNr)) kundeJeArtikel.set(z.artNr, []);
        kundeJeArtikel.get(z.artNr).push({ ...f, kunde: z.lieferant, nr: z.nr, rahmen: z.rahmen });
      }
    }
  }
  for (const l of kundeJeArtikel.values()) l.sort((a, b) => a.termin.localeCompare(b.termin));
  const roh = new Map();
  for (const a of rohR.error ? [] : rohR.data || []) {
    const k = normBez(a.bezeichnung || a.nr);
    if (!roh.has(k)) roh.set(k, a);
    const k2 = normBez(a.nr);
    if (!roh.has(k2)) roh.set(k2, a);
  }
  return { jeNr, offenJeMaterial, kundeJeArtikel, roh, lieferanten: lieferantenR.error ? [] : lieferantenR.data || [] };
}

// Planer-Lieferant (Name mit Aliasen) → ERP-Lieferant. Zuerst gelernt aus
// den Bestellungen, deren Nummer neben dem Namen im Auftrag steht, sonst
// über den Namen.
export function partnerFuer(name, erp, gelernt) {
  if (!name || !erp) return null;
  if (gelernt[name]) return gelernt[name];
  const w = String(name).toLowerCase();
  return erp.lieferanten.find((p) => String(p.name || "").toLowerCase().split(/[^a-zäöü0-9]+/).includes(w))
    || erp.lieferanten.find((p) => String(p.name || "").toLowerCase().includes(w)) || null;
}

// Ergänzt die Zeilen des Planers. Ändert den Stand nur, wo das ERP es
// sicher weiss: eine genannte Bestellung ist ganz eingegangen = da.
export function zeilenErgaenzen(zeilen, offen, erp, lieferanten) {
  const gelernt = {};
  for (const z of zeilen) {
    const nrn = bestellNummern(z.j.material_menge);
    const bez = normBez(z.j.material_bez);
    let treffer = [];
    for (const nr of nrn) {
      const l = (erp.jeNr.get(nr) || []);
      // Gleiche Nummer kann zwei Bestellungen haben (Rohmaterial und
      // Fremdarbeit): die Position mit dem Material des Auftrags gewinnt
      const passend = l.filter((x) => normBez(x.bez) === bez);
      const kg = l.filter((x) => /kg/i.test(x.einheit));
      treffer.push(...(passend.length ? passend : kg.length ? kg : l));
    }
    if (nrn.length) {
      if (!treffer.length) { z.erp = { fehlt: nrn }; continue; }
      const t = treffer[0];
      const menge = treffer.reduce((s, x) => s + x.menge, 0);
      const eingang = treffer.reduce((s, x) => s + x.eingang, 0);
      const ganz = treffer.every((x) => x.erledigt || (!x.rahmen && x.eingang >= x.menge * 0.98));
      const termin = treffer.map((x) => (x.erledigt ? null : x.termin)).filter(Boolean).sort()[0] || null;
      z.erp = { nr: t.nr, lieferant: t.lieferant, menge, eingang, einheit: t.einheit, termin, rahmen: t.rahmen, ganz };
      const planerName = lieferantIn(t.lieferant, lieferanten) || lieferantIn(z.j.material_menge, lieferanten);
      if (planerName && t.partner_id && !gelernt[planerName]) gelernt[planerName] = { id: t.partner_id, name: t.lieferant };
      z.erp.planerName = planerName;
      if (z.stand === "bestellt" && ganz) { z.stand = "da"; z.erp.wurdeDa = true; }
      if ((z.stand === "bestellt" || z.stand === "teil") && termin && termin > z.start && !z.anMaschine) z.liefertSpaet = true;
    } else if (z.stand === "fehlt" || z.stand === "offen") {
      // Steht im ERP schon eine offene Bestellung für dieses Material?
      const o = (erp.offenJeMaterial.get(bez) || []).filter((x) => !x.erledigt);
      if (o.length) z.erp = { vorschlag: o.slice(0, 3).map((x) => ({ nr: x.nr, lieferant: x.lieferant, offen: Math.max(0, x.menge - x.eingang), einheit: x.einheit, termin: x.termin, rahmen: x.rahmen })) };
    }
    const a = erp.roh.get(bez);
    if (a) z.erpArtikel = a;
  }
  return gelernt;
}

// Kundentermine: je offenem Planwand-Auftrag mit Datum die nächste offene
// Fälligkeit der ERP-Aufträge zum selben Artikel. Gemeldet wird, wenn das
// Ende auf der Planwand nach dem Kundentermin liegt.
// Mehrere Lose desselben Artikels: der Reihe nach je eine Fälligkeit
// (frühestes Los zur frühesten Fälligkeit), Lose ohne Fälligkeit bleiben weg.
// Nur Fälligkeiten im gewählten Zeitraum (bis), seit 1.1324.0: vorher zählte jede
// offene Fälligkeit, die Kachel stand bei über hundert
export function kundentermine(offen, erp, heute, bis) {
  const raus = [];
  const jeArtikel = new Map();
  for (const j of offen) {
    if (!j.planned_from || !erp.kundeJeArtikel.has(String(j.job_number || ""))) continue;
    const k = String(j.job_number);
    if (!jeArtikel.has(k)) jeArtikel.set(k, []);
    jeArtikel.get(k).push(j);
  }
  for (const [k, jobs] of jeArtikel) {
    const l = erp.kundeJeArtikel.get(k);
    jobs.sort((a, b) => String(a.planned_from).localeCompare(String(b.planned_from)));
    jobs.forEach((j, i) => {
      const f = l[i];
      if (!f) return;
      const von = String(j.planned_from).slice(0, 10);
      const ende = j.planned_to ? String(j.planned_to).slice(0, 10)
        : alt.arbeitstagePlus ? alt.arbeitstagePlus(von, Math.max(0, Math.ceil(Number(j.planned_days) || 1) - 1)) : von;
      if (bis && f.termin > bis) return;
      raus.push({ j, ende, ...f, spaet: ende > f.termin, vorbei: f.termin < heute });
    });
  }
  return raus.sort((a, b) => a.termin.localeCompare(b.termin));
}

// Alles zusammen für planerLaden, vor lieferantenVerteilen (der Stand
// und „Liefertermin nach Start“ fliessen in „zu spät“ ein)
export async function planerErpErgaenzen(r) {
  const nummern = r.zeilen.flatMap((z) => bestellNummern(z.j.material_menge));
  const artikelNrn = r.offen.map((j) => j.job_number).filter(Boolean);
  const erp = await alt.zeitlimit(erpLaden(nummern, artikelNrn), 15000, "ERP für den Planer");
  const gelernt = zeilenErgaenzen(r.zeilen, r.offen, erp, r.lieferanten);
  return { kunde: kundentermine(r.offen, erp, r.heute, r.bis), gelernt, erp };
}
// Nach lieferantenVerteilen: kennt das ERP den Lieferanten, der Text nicht,
// gilt der Name aus dem ERP
export function lieferantAusErp(zeilen) {
  for (const z of zeilen) {
    if (z.erp && z.erp.lieferant && z.stand === "bestellt" && !z.lieferant) { z.lieferant = z.erp.planerName || z.erp.lieferant; z.quelle = "bestellt"; }
  }
}
