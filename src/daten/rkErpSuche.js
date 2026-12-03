// =================================================================
//  Reklamation, Schritt „Teil und Mengen“: Felder suchen in den ERP-Daten
//  (seit 1.1040.0, Wunsch Patrick 3. Dezember 2026: „diese felder müssen in
//  stammdaten und bewegungsdaten suchen können“).
//  Wer in Artikelnummer, Bezeichnung, Zeichnung, Kunden-Art.-Nr., Lieferschein,
//  Auftrag oder Fabrikationsauftrag tippt, bekommt Vorschläge aus
//   - Stammdaten: Hofer-Artikel (erp_artikel) samt Kunde (erp_partner),
//   - Bewegungsdaten: Aufträge, Lieferscheine, Rechnungen, FAs (erp_belege mit
//     erp_positionen, auch die aus dem Gewatec-Abgleich übernommenen) und
//     dem Gewatec-Verlauf (erp_belege_gewatec).
//  Ein Vorschlag bringt alle Felder mit, die sich daraus ableiten lassen
//  (Rechnung → Lieferschein → Auftrag, Lieferschein-Charge → FA).
//  Nur Lesen, gezielte kleine Abfragen (je höchstens ein paar Dutzend Zeilen),
//  damit nichts Grosses geladen wird. Ohne ERP-Leserecht bleibt die Liste leer.
// =================================================================
import { alt } from "../bruecke.jsx";

// Welches Feld sucht wo
export const ERP_FELDER = {
  hoco_nr: "artikel", teil: "artikel", zeichnung: "artikel", kunden_art: "artikel",
  lieferschein: "lieferschein", auftrag: "auftrag", fa_nr: "fertigung",
};
const TYP_TEXT = { auftrag: "Auftrag", lieferschein: "Lieferschein", rechnung: "Rechnung", fertigung: "FA", gutschrift: "Gutschrift" };
const MAX = 12;

const s = (x) => (x == null ? "" : String(x).trim());
// Zeichen, die in PostgREST-Filtern stören, weglassen
const sauber = (t) => s(t).replace(/[,()*%\\]/g, " ").replace(/\s+/g, " ").trim();
const tag = (iso) => s(iso).slice(0, 10);
const zahl = (x) => (x == null || x === "" || isNaN(Number(x)) ? "" : String(Number(x)));

async function hol(q, name) {
  try {
    const r = await alt.zeitlimit(q, 8000, name);
    return (r && !r.error && r.data) || [];
  } catch (f) { return []; }
}
async function je(tabelle, spalten, feld, werte) {
  const w = [...new Set(werte.filter(Boolean).map(String))];
  if (!w.length) return [];
  return hol(alt.db.from(tabelle).select(spalten).in(feld, w.slice(0, 200)), tabelle);
}

// Felder aus einem Artikel (Stammdaten)
function artikelFelder(a, partner) {
  if (!a) return {};
  const d = a.daten || {};
  return {
    hoco_nr: s(a.nr), teil: s(a.bezeichnung || d.matchcode), zeichnung: s(a.zeichnung), index: s(a.idx),
    kunden_art: s(d.kunden_nr || d.ident), partner: partner ? s(partner.name) : "",
  };
}

// FA-Nr. aus einer Charge (Fertigmeldung bucht mit der FA-Nr. als Charge)
const faAusCharge = (c) => (/^\d{5,7}$/.test(s(c)) ? s(c) : "");

// ---------- Stammdaten: Artikel ----------
async function artikelSuchen(feld, text) {
  const t = sauber(text);
  if (t.length < 2) return [];
  const spalte = { hoco_nr: "nr", teil: "bezeichnung", zeichnung: "zeichnung", kunden_art: "daten->>kunden_nr" }[feld] || "nr";
  const muster = feld === "hoco_nr" ? t + "%" : "%" + t + "%";
  const SP = "id, nr, idx, bezeichnung, zeichnung, kunde_id, daten";
  let z = await hol(alt.db.from("erp_artikel").select(SP).eq("art", "hofer").ilike(spalte, muster).order("nr").limit(MAX), "Artikel suchen");
  if (feld === "hoco_nr" && z.length < MAX && t.length >= 3) {
    // auch mitten in der Nummer (z. B. „-0009“)
    const mehr = await hol(alt.db.from("erp_artikel").select(SP).eq("art", "hofer").ilike("nr", "%" + t + "%").order("nr").limit(MAX), "Artikel suchen");
    const da = new Set(z.map((a) => a.id));
    z = z.concat(mehr.filter((a) => !da.has(a.id))).slice(0, MAX);
  }
  if (feld === "kunden_art") {
    const mehr = await hol(alt.db.from("erp_artikel").select(SP).eq("art", "hofer").ilike("daten->>ident", "%" + t + "%").limit(MAX), "Artikel suchen");
    const da = new Set(z.map((a) => a.id));
    z = z.concat(mehr.filter((a) => !da.has(a.id))).slice(0, MAX);
  }
  const partner = new Map((await je("erp_partner", "id, nr, name", "id", z.map((a) => a.kunde_id))).map((p) => [p.id, p]));
  return z.map((a) => {
    const p = partner.get(a.kunde_id);
    const f = artikelFelder(a, p);
    return {
      k: "a:" + a.id, quelle: "Artikel",
      titel: f.hoco_nr + (f.index ? " / " + f.index : "") + "  " + f.teil,
      unter: [f.zeichnung && "Zeichnung " + f.zeichnung, f.kunden_art && "Kunden-Art. " + f.kunden_art, p && p.name].filter(Boolean).join(" · "),
      felder: f,
    };
  });
}

// ---------- Bewegungsdaten: Belege des HOFER-ERP ----------
// Belege (nach Nummer oder zum Artikel) mit allen Positionen zu Vorschlägen machen
async function belegeZuTreffern(belege, nurArtikelId) {
  if (!belege.length) return [];
  const pos = await je("erp_positionen", "id, beleg_id, pos, artikel_id, text, menge, bezug_id, daten", "beleg_id", belege.map((b) => b.id));
  // Bezüge eine und zwei Stufen weit (Rechnung → LS-Position → Auftrags-Position)
  const bez1 = await je("erp_positionen", "id, beleg_id, pos, artikel_id, menge, bezug_id, daten", "id", pos.map((p) => p.bezug_id));
  const bez2 = await je("erp_positionen", "id, beleg_id, pos, artikel_id, menge, bezug_id, daten", "id", bez1.map((p) => p.bezug_id));
  const posMap = new Map(bez1.concat(bez2).map((p) => [p.id, p]));
  const fremdBelege = await je("erp_belege", "id, typ, nr, datum, partner_id, daten", "id",
    bez1.concat(bez2).map((p) => p.beleg_id).filter((id) => !belege.some((b) => b.id === id)));
  const belegMap = new Map(belege.concat(fremdBelege).map((b) => [b.id, b]));
  const artikel = new Map((await je("erp_artikel", "id, nr, idx, bezeichnung, zeichnung, kunde_id, daten", "id", pos.map((p) => p.artikel_id))).map((a) => [a.id, a]));
  const partner = new Map((await je("erp_partner", "id, nr, name", "id",
    [...belegMap.values()].map((b) => b.partner_id).concat([...artikel.values()].map((a) => a.kunde_id)))).map((p) => [p.id, p]));
  const aus = [];
  for (const b of belege) {
    const ps = pos.filter((p) => p.beleg_id === b.id && (p.artikel_id || s(p.text)))
      .filter((p) => !nurArtikelId || p.artikel_id === nurArtikelId)
      .sort((x, y) => x.pos - y.pos);
    for (const p of ps) {
      const a = artikel.get(p.artikel_id);
      const pd = p.daten || {};
      const f = artikelFelder(a, partner.get(b.partner_id) || (a && partner.get(a.kunde_id)));
      if (pd.idx) f.index = s(pd.idx);
      if (!f.teil) f.teil = s(p.text);
      // Kette nach oben: bei der Rechnung der Lieferschein, beim Lieferschein der Auftrag
      let ls = null, lsPos = null, au = null, auPos = null;
      if (b.typ === "lieferschein") { ls = b; lsPos = p; }
      if (b.typ === "auftrag") { au = b; auPos = p; }
      if (b.typ === "rechnung" || b.typ === "gutschrift") {
        const q = posMap.get(p.bezug_id); const qb = q && belegMap.get(q.beleg_id);
        if (qb && qb.typ === "lieferschein") { ls = qb; lsPos = q; } else if (qb && qb.typ === "auftrag") { au = qb; auPos = q; }
      }
      if (lsPos && !au) {
        const q = posMap.get(lsPos.bezug_id); const qb = q && belegMap.get(q.beleg_id);
        if (qb && qb.typ === "auftrag") { au = qb; auPos = q; }
      }
      if (b.typ === "fertigung") {
        const ka = (b.daten || {}).kunde_auftrag;
        f.fa_nr = s(b.nr);
        if (ka && ka.nr) f.auftrag = s(ka.nr) + (ka.pos ? " / " + ka.pos : "");
        f.bestellt = zahl(p.menge);
      } else {
        const fa = faAusCharge((lsPos && (lsPos.daten || {}).charge) || pd.charge);
        if (fa) f.fa_nr = fa;
      }
      if (ls) { f.lieferschein = s(ls.nr); f.lieferdatum = tag(ls.datum); f.menge_geliefert = zahl(lsPos.menge); }
      if (au) {
        f.auftrag = s(au.nr) + (auPos && auPos.pos ? " / " + auPos.pos : "");
        if (auPos) f.bestellt = zahl(auPos.menge);
        if (s((au.daten || {}).ihre_nr)) f.ihre_nr = s(au.daten.ihre_nr);
      }
      aus.push({
        k: "b:" + p.id, quelle: TYP_TEXT[b.typ] || b.typ, datum: tag(b.datum),
        titel: (TYP_TEXT[b.typ] || b.typ) + " " + b.nr + (ps.length > 1 ? " / " + p.pos : "") + "  " + (f.hoco_nr || f.teil),
        unter: [kurz(b.datum), b.typ !== "fertigung" && p.menge != null && zahl(p.menge) + " Stk", f.partner,
          b.typ === "rechnung" && ls && "LS " + ls.nr, b.typ !== "auftrag" && au && "Auftrag " + au.nr, f.fa_nr && b.typ !== "fertigung" && "FA " + f.fa_nr]
          .filter(Boolean).join(" · "),
        felder: f, echt: b.typ + ":" + b.nr,
      });
    }
  }
  return aus;
}

function kurz(iso) {
  const t = tag(iso);
  return t ? t.slice(8, 10) + "." + t.slice(5, 7) + "." + t.slice(0, 4) : "";
}

async function belegeSuchen(typen, text, artikelId) {
  const t = sauber(text);
  const SP = "id, typ, nr, datum, partner_id, status, daten";
  if (t.length >= 2) {
    let b = await hol(alt.db.from("erp_belege").select(SP).in("typ", typen).ilike("nr", t + "%")
      .order("datum", { ascending: false }).limit(8), "Belege suchen");
    if (b.length < 8 && t.length >= 3) {
      const mehr = await hol(alt.db.from("erp_belege").select(SP).in("typ", typen).ilike("nr", "%" + t + "%")
        .order("datum", { ascending: false }).limit(8), "Belege suchen");
      const da = new Set(b.map((x) => x.id));
      b = b.concat(mehr.filter((x) => !da.has(x.id))).slice(0, 8);
    }
    // Beim Auftrag auch die Bestellnummer des Kunden („Ihre Bestellung“)
    if (typen.includes("auftrag") && b.length < 8) {
      const ihre = await hol(alt.db.from("erp_belege").select(SP).eq("typ", "auftrag").ilike("daten->>ihre_nr", "%" + t + "%")
        .order("datum", { ascending: false }).limit(5), "Belege suchen");
      const da = new Set(b.map((x) => x.id));
      b = b.concat(ihre.filter((x) => !da.has(x.id)));
    }
    return belegeZuTreffern(b, null);
  }
  // Leeres Feld, Artikel bekannt: die jüngsten Belege dieses Artikels
  if (!artikelId) return [];
  const pos = await hol(alt.db.from("erp_positionen").select("beleg_id").eq("artikel_id", artikelId).limit(400), "Belege zum Artikel");
  const b = await hol(alt.db.from("erp_belege").select(SP).in("typ", typen).in("id", [...new Set(pos.map((p) => p.beleg_id))].slice(0, 200))
    .order("datum", { ascending: false }).limit(8), "Belege zum Artikel");
  return belegeZuTreffern(b, artikelId);
}

// ---------- Bewegungsdaten: Gewatec-Verlauf ----------
async function gewatecSuchen(typen, text, artikelId, nachCharge) {
  const t = sauber(text);
  const SP = "gw_key, typ, nr, datum, partner, partner_id, artikel_id, artikelcode, text, menge, charge, bezug, ihre_nr";
  let z;
  if (nachCharge) {
    // FA-Nr. steht im Gewatec als Charge der Lieferschein-Position
    if (t.length < 2) return [];
    z = await hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "lieferschein").ilike("charge", t + "%")
      .order("datum", { ascending: false, nullsFirst: false }).limit(10), "Gewatec suchen");
  } else if (t.length >= 2) {
    z = await hol(alt.db.from("erp_belege_gewatec").select(SP).in("typ", typen).ilike("nr", t + "%")
      .order("datum", { ascending: false, nullsFirst: false }).limit(20), "Gewatec suchen");
    if (typen.includes("auftrag") && z.length < 20) {
      z = z.concat(await hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "auftrag").ilike("ihre_nr", "%" + t + "%")
        .order("datum", { ascending: false, nullsFirst: false }).limit(8), "Gewatec suchen"));
    }
  } else if (artikelId) {
    z = await hol(alt.db.from("erp_belege_gewatec").select(SP).in("typ", typen).eq("artikel_id", artikelId)
      .order("datum", { ascending: false, nullsFirst: false }).limit(10), "Gewatec zum Artikel");
  } else return [];
  const gesehen = new Set();
  z = z.filter((r) => (gesehen.has(r.gw_key) ? false : gesehen.add(r.gw_key)) && (r.artikel_id || s(r.artikelcode) || s(r.text)));
  // Rechnung → Lieferschein (bezug), Lieferschein → Auftrag (bezug)
  const lsNr = z.filter((r) => r.typ === "rechnung" || r.typ === "gutschrift").map((r) => r.bezug);
  const lsZeilen = await (lsNr.filter(Boolean).length ? hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "lieferschein")
    .in("nr", [...new Set(lsNr.filter(Boolean).map(String))]), "Gewatec Lieferscheine") : []);
  const auNr = z.filter((r) => r.typ === "lieferschein").map((r) => r.bezug).concat(lsZeilen.map((r) => r.bezug));
  const auZeilen = await (auNr.filter(Boolean).length ? hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "auftrag")
    .in("nr", [...new Set(auNr.filter(Boolean).map(String))]), "Gewatec Aufträge") : []);
  const artikel = new Map((await je("erp_artikel", "id, nr, idx, bezeichnung, zeichnung, kunde_id, daten", "id",
    z.concat(lsZeilen).map((r) => r.artikel_id))).map((a) => [a.id, a]));
  const gleich = (r, q) => (r.artikel_id && r.artikel_id === q.artikel_id) || (s(r.artikelcode) && s(r.artikelcode) === s(q.artikelcode));
  return z.slice(0, 20).map((r) => {
    const a = artikel.get(r.artikel_id);
    const f = artikelFelder(a, null);
    if (!f.hoco_nr) f.hoco_nr = s(r.artikelcode);
    if (!f.teil) f.teil = s(r.text);
    if (s(r.partner)) f.partner = s(r.partner);
    let ls = null, au = null;
    if (r.typ === "lieferschein") ls = r;
    if (r.typ === "auftrag") au = r;
    if (r.typ === "rechnung" || r.typ === "gutschrift") ls = lsZeilen.find((q) => s(q.nr) === s(r.bezug) && gleich(r, q)) || null;
    if (ls && !au) au = auZeilen.find((q) => s(q.nr) === s(ls.bezug) && gleich(ls, q)) || null;
    if (ls) {
      f.lieferschein = s(ls.nr); f.lieferdatum = tag(ls.datum); f.menge_geliefert = zahl(ls.menge);
      const fa = faAusCharge(ls.charge); if (fa) f.fa_nr = fa;
    } else if (r.typ === "rechnung" || r.typ === "gutschrift") {
      if (s(r.bezug)) f.lieferschein = s(r.bezug);
    }
    if (au) { f.auftrag = s(au.nr); f.bestellt = zahl(au.menge); if (s(au.ihre_nr)) f.ihre_nr = s(au.ihre_nr); }
    else if (ls && s(ls.bezug)) f.auftrag = s(ls.bezug);
    const typ = TYP_TEXT[r.typ] || r.typ;
    return {
      k: "g:" + r.gw_key, quelle: typ + " (Gewatec)", datum: tag(r.datum),
      titel: typ + " " + r.nr + "  " + (f.hoco_nr || f.teil),
      unter: [kurz(r.datum), r.menge != null && zahl(r.menge) + " Stk", f.partner,
        r.typ === "rechnung" && f.lieferschein && "LS " + f.lieferschein, r.typ !== "auftrag" && f.auftrag && "Auftrag " + f.auftrag,
        f.fa_nr && "FA " + f.fa_nr, "Gewatec"].filter(Boolean).join(" · "),
      felder: f, echt: r.typ + ":" + r.nr,
    };
  });
}

// Artikel-ID zur eingetragenen HOCO Nr. (für Vorschläge bei leerem Feld)
const idCache = new Map();
export async function artikelIdZu(hocoNr) {
  const nr = s(hocoNr);
  if (!nr) return null;
  if (idCache.has(nr)) return idCache.get(nr);
  const z = await hol(alt.db.from("erp_artikel").select("id").eq("art", "hofer").eq("nr", nr).limit(1), "Artikel");
  const id = (z[0] && z[0].id) || null;
  idCache.set(nr, id);
  return id;
}

// Hauptfunktion: Vorschläge für ein Feld
export async function erpSuchen(feld, text, { hocoNr } = {}) {
  const wo = ERP_FELDER[feld];
  if (!wo || !alt.db) return [];
  if (wo === "artikel") return artikelSuchen(feld, text);
  const artikelId = sauber(text).length < 2 ? await artikelIdZu(hocoNr) : null;
  const typen = wo === "lieferschein" ? ["lieferschein", "rechnung"] : wo === "auftrag" ? ["auftrag"] : ["fertigung"];
  const [echt, gw] = await Promise.all([
    belegeSuchen(typen, text, artikelId),
    wo === "fertigung" ? gewatecSuchen(["lieferschein"], text, null, true) : gewatecSuchen(typen, text, artikelId),
  ]);
  // Was schon als echter Beleg übernommen ist, nicht doppelt aus dem Verlauf
  const da = new Set(echt.map((x) => x.echt));
  const alle = echt.concat(gw.filter((x) => !da.has(x.echt)));
  alle.sort((a, b) => s(b.datum).localeCompare(s(a.datum)));
  return alle.slice(0, MAX);
}

// Welche Felder der Reklamation ein Vorschlag setzt: [Feld, Beschriftung, im Kopf?]
export const RK_ZIEL = [
  ["hoco_nr", "Artikelnummer", false], ["teil", "Bezeichnung", false], ["zeichnung", "Zeichnungs-Nr.", true],
  ["index", "Index", true], ["kunden_art", "Kunden Art. Nr.", true], ["bestellt", "Bestellte Menge", true],
  ["menge_geliefert", "Gelieferte Menge", false], ["lieferschein", "Lieferschein", true], ["lieferdatum", "Lieferdatum", true],
  ["auftrag", "Auftrags Nr.", true], ["fa_nr", "Fabrikationsauftrag", false],
];
