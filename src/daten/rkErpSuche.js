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
async function belegeZuTreffern(belege, nurArtikelIds) {
  if (!belege.length) return [];
  const pos = await je("erp_positionen", "id, beleg_id, pos, artikel_id, text, menge, bezug_id, daten", "beleg_id", belege.map((b) => b.id));
  // Bezüge eine und zwei Stufen weit (Rechnung → LS-Position → Auftrags-Position)
  const bez1 = await je("erp_positionen", "id, beleg_id, pos, artikel_id, menge, bezug_id, daten", "id", pos.map((p) => p.bezug_id));
  const bez2 = await je("erp_positionen", "id, beleg_id, pos, artikel_id, menge, bezug_id, daten", "id", bez1.map((p) => p.bezug_id));
  const posMap = new Map(bez1.concat(bez2).map((p) => [p.id, p]));
  // Beim FA auch den verknüpften Kundenauftrag (daten.kunde_auftrag), für dessen Bestellnummer
  const fremdBelege = await je("erp_belege", "id, typ, nr, datum, partner_id, daten", "id",
    bez1.concat(bez2).map((p) => p.beleg_id).concat(belege.map((b) => ((b.daten || {}).kunde_auftrag || {}).id || b.bezug_id))
      .filter((id) => !belege.some((b) => b.id === id)));
  const belegMap = new Map(belege.concat(fremdBelege).map((b) => [b.id, b]));
  const artikel = new Map((await je("erp_artikel", "id, nr, idx, bezeichnung, zeichnung, kunde_id, daten", "id", pos.map((p) => p.artikel_id))).map((a) => [a.id, a]));
  const partner = new Map((await je("erp_partner", "id, nr, name", "id",
    [...belegMap.values()].map((b) => b.partner_id).concat([...artikel.values()].map((a) => a.kunde_id)))).map((p) => [p.id, p]));
  const aus = [];
  for (const b of belege) {
    const ps = pos.filter((p) => p.beleg_id === b.id && (p.artikel_id || s(p.text)))
      .filter((p) => !nurArtikelIds || nurArtikelIds.includes(p.artikel_id))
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
        // Verknüpfter Kundenauftrag (seit 1.1048.0 auch in der Auswahl sichtbar, Wunsch
        // Patrick 3. Dezember 2026: „verlinkte auftragsnummer und bestellnummer des kunden“)
        const ka = (b.daten || {}).kunde_auftrag;
        const q = posMap.get(p.bezug_id);
        const kb = (q && belegMap.get(q.beleg_id)) || (ka && belegMap.get(ka.id)) || (b.bezug_id && belegMap.get(b.bezug_id)) || null;
        const auB = kb && kb.typ === "auftrag" ? kb : null;
        f.fa_nr = s(b.nr);
        const auNr = s((auB && auB.nr) || (ka && ka.nr));
        const auPosNr = (q && auB && q.beleg_id === auB.id && q.pos) || (ka && ka.pos);
        if (auNr) f.auftrag = auNr + (auPosNr ? " / " + auPosNr : "");
        const ihre = s((auB && (auB.daten || {}).ihre_nr) || (ka && ka.ihre_nr));
        if (ihre) f.ihre_nr = ihre;
        f.bestellt = zahl(p.menge);
      } else {
        const fa = faAusCharge((lsPos && (lsPos.daten || {}).charge) || pd.charge);
        if (fa) f.fa_nr = fa;
      }
      if (ls) { f.lieferschein = s(ls.nr); f.lieferdatum = tag((ls.daten || {}).lieferdatum || ls.datum); f.menge_geliefert = zahl(lsPos.menge); }
      if (au) {
        f.auftrag = s(au.nr) + (auPos && auPos.pos ? " / " + auPos.pos : "");
        if (auPos) f.bestellt = zahl(auPos.menge);
        if (s((au.daten || {}).ihre_nr)) f.ihre_nr = s(au.daten.ihre_nr);
      }
      aus.push({
        k: "b:" + p.id, quelle: TYP_TEXT[b.typ] || b.typ, datum: tag(b.datum),
        titel: (TYP_TEXT[b.typ] || b.typ) + " " + b.nr + (ps.length > 1 ? " / " + p.pos : "") + "  " + (f.hoco_nr || f.teil),
        unter: [kurz(b.datum), b.typ !== "fertigung" && p.menge != null && zahl(p.menge) + " Stk", f.partner,
          b.typ === "rechnung" && ls && "LS " + ls.nr, b.typ !== "auftrag" && au && "Auftrag " + au.nr, b.typ === "fertigung" && f.auftrag && "Auftrag " + f.auftrag,
          f.ihre_nr && "Best. " + f.ihre_nr, f.fa_nr && b.typ !== "fertigung" && "FA " + f.fa_nr]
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

async function belegeSuchen(typen, text, artikelIds, nurArtikel) {
  const t = sauber(text);
  const SP = "id, typ, nr, datum, partner_id, status, daten";
  if (t.length >= 2 && !nurArtikel) {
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
  // Leeres Feld, Artikel bekannt: die jüngsten Belege dieses Artikels (alle
  // Artikel-Einträge mit dieser HOCO Nr., z. B. je Index einer)
  if (!artikelIds || !artikelIds.length) return [];
  const pos = await hol(alt.db.from("erp_positionen").select("beleg_id").in("artikel_id", artikelIds).limit(400), "Belege zum Artikel");
  const b = await hol(alt.db.from("erp_belege").select(SP).in("typ", typen).in("id", [...new Set(pos.map((p) => p.beleg_id))].slice(0, 200))
    .order("datum", { ascending: false }).limit(MAX), "Belege zum Artikel");
  return belegeZuTreffern(b, artikelIds);
}

// ---------- Bewegungsdaten: Gewatec-Verlauf ----------
async function gewatecSuchen(typen, text, artikelIds, nachCharge) {
  const t = sauber(text);
  const SP = "gw_key, typ, nr, datum, partner, partner_id, artikel_id, artikelcode, text, menge, charge, bezug, ihre_nr";
  let z;
  if (nachCharge) {
    // FA-Nr. steht im Gewatec als Charge der Lieferschein-Position
    if (t.length >= 2) {
      z = await hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "lieferschein").ilike("charge", t + "%")
        .order("datum", { ascending: false, nullsFirst: false }).limit(10), "Gewatec suchen");
    } else {
      // Leeres Feld, Artikel bekannt: die Lieferscheine dieses Artikels mit Charge (= FA Nr.)
      if (!artikelIds || !artikelIds.length) return [];
      z = (await hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "lieferschein").in("artikel_id", artikelIds)
        .order("datum", { ascending: false, nullsFirst: false }).limit(30), "Gewatec zum Artikel")).filter((r) => faAusCharge(r.charge));
    }
  } else if (t.length >= 2) {
    z = await hol(alt.db.from("erp_belege_gewatec").select(SP).in("typ", typen).ilike("nr", t + "%")
      .order("datum", { ascending: false, nullsFirst: false }).limit(20), "Gewatec suchen");
    if (typen.includes("auftrag") && z.length < 20) {
      z = z.concat(await hol(alt.db.from("erp_belege_gewatec").select(SP).eq("typ", "auftrag").ilike("ihre_nr", "%" + t + "%")
        .order("datum", { ascending: false, nullsFirst: false }).limit(8), "Gewatec suchen"));
    }
  } else if (artikelIds && artikelIds.length) {
    z = await hol(alt.db.from("erp_belege_gewatec").select(SP).in("typ", typen).in("artikel_id", artikelIds)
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
        f.ihre_nr && "Best. " + f.ihre_nr, f.fa_nr && "FA " + f.fa_nr, "Gewatec"].filter(Boolean).join(" · "),
      felder: f, echt: r.typ + ":" + r.nr,
    };
  });
}

// Artikel-IDs zur eingetragenen HOCO Nr. (für Vorschläge bei leerem Feld). Alle,
// nicht nur eine: gibt es die HOCO Nr. mehrfach (je Index), hängen die FAs an
// verschiedenen Einträgen (vor 1.1048.0 kam darum oft nur ein FA).
const idCache = new Map();
export async function artikelIdsZu(hocoNr) {
  const nr = s(hocoNr);
  if (!nr) return [];
  if (idCache.has(nr)) return idCache.get(nr);
  const z = await hol(alt.db.from("erp_artikel").select("id").eq("art", "hofer").eq("nr", nr).limit(20), "Artikel");
  const ids = z.map((a) => a.id).filter(Boolean);
  if (ids.length) idCache.set(nr, ids);
  return ids;
}

// FAs der Planwand zur HOCO Nr., die (noch) keinen FA im ERP haben
async function planwandFas(hocoNr) {
  const nr = s(hocoNr);
  if (!nr) return [];
  const z = await hol(alt.db.from("jobs").select("id, fa_nr, job_number, planned_from, target_quantity, customer_number")
    .eq("job_number", nr).order("planned_from", { ascending: false, nullsFirst: false }).limit(40), "Planwand FAs");
  return z.filter((j) => /^20\d{8}$/.test(s(j.fa_nr))).map((j) => ({
    k: "j:" + j.id, quelle: "Planwand", datum: tag(j.planned_from),
    titel: "FA " + s(j.fa_nr) + "  " + nr,
    unter: [kurz(j.planned_from), j.target_quantity != null && zahl(j.target_quantity) + " Stk", "Planwand"].filter(Boolean).join(" · "),
    felder: { hoco_nr: nr, fa_nr: s(j.fa_nr) }, echt: "fertigung:" + s(j.fa_nr),
  }));
}

// Hauptfunktion: Vorschläge für ein Feld
export async function erpSuchen(feld, text, { hocoNr } = {}) {
  const wo = ERP_FELDER[feld];
  if (!wo || !alt.db) return [];
  if (wo === "artikel") return artikelSuchen(feld, text);
  const t = sauber(text);
  const typen = wo === "lieferschein" ? ["lieferschein", "rechnung"] : wo === "auftrag" ? ["auftrag"] : ["fertigung"];
  if (wo === "fertigung") return faSuchen(t, hocoNr);
  const artikelIds = t.length < 2 ? await artikelIdsZu(hocoNr) : null;
  const [echt, gw] = await Promise.all([
    belegeSuchen(typen, text, artikelIds),
    gewatecSuchen(typen, text, artikelIds),
  ]);
  return zusammen([echt, gw]).slice(0, MAX);
}

// Spätere Listen bringen nur, was nicht schon als echter Beleg drin ist; neuste zuerst
function zusammen(listen) {
  const da = new Set(), keys = new Set(), alle = [];
  for (const l of listen) {
    const neu = l.filter((x) => (keys.has(x.k) ? false : keys.add(x.k)) && !da.has(x.echt)
      // Gewatec-Lieferschein mit Charge = FA, den es schon als FA gibt: nicht doppelt
      && !(x.k.startsWith("g:") && x.felder.fa_nr && da.has("fertigung:" + x.felder.fa_nr)));
    alle.push(...neu);
    neu.forEach((x) => { da.add(x.echt); if (x.felder.fa_nr && !x.k.startsWith("b:")) da.add("fertigung:" + x.felder.fa_nr); });
  }
  alle.sort((a, b) => s(b.datum).localeCompare(s(a.datum)));
  return alle;
}

// Fabrikationsauftrag: bei bekannter HOCO Nr. immer alle FAs dieses Artikels
// (ERP, Gewatec-Lieferscheine, Planwand), nicht nur die zur eingetippten Nummer.
// Sonst steht nach dem Ausfüllen der HOCO Nr. die FA Nr. schon im Feld und die
// Liste zeigt nur genau diesen einen FA (Frage Patrick 3. Dezember 2026).
async function faSuchen(t, hocoNr) {
  const artikelIds = await artikelIdsZu(hocoNr);
  const [echt, gw, zumArtikel, gwArtikel, pw] = await Promise.all([
    t.length >= 2 ? belegeSuchen(["fertigung"], t, null) : [],
    t.length >= 2 ? gewatecSuchen(["lieferschein"], t, null, true) : [],
    belegeSuchen(["fertigung"], "", artikelIds, true),
    gewatecSuchen(["lieferschein"], "", artikelIds, true),
    planwandFas(hocoNr),
  ]);
  // Halb getippte Nummer: vom Artikel nur, was dazu passt; ganze FA Nr.: alle
  const passt = (x) => t.length < 2 || /^20\d{8}$/.test(t) || s(x.felder.fa_nr).includes(t);
  const alle = zusammen([echt.concat(zumArtikel.filter(passt)), gw.concat(gwArtikel.filter(passt)), pw.filter(passt)]);
  // Der FA, der schon im Feld steht, zuoberst
  const i = alle.findIndex((x) => s(x.felder.fa_nr) === t);
  if (i > 0) alle.unshift(alle.splice(i, 1)[0]);
  return alle.slice(0, 20);
}

// Welche Felder der Reklamation ein Vorschlag setzt: [Feld, Beschriftung, im Kopf?]
export const RK_ZIEL = [
  ["hoco_nr", "Artikelnummer", false], ["teil", "Bezeichnung", false], ["zeichnung", "Zeichnungs-Nr.", true],
  ["index", "Index", true], ["kunden_art", "Kunden Art. Nr.", true], ["bestellt", "Bestellte Menge", true],
  ["menge_geliefert", "Gelieferte Menge", false], ["lieferschein", "Lieferschein", true], ["lieferdatum", "Lieferdatum", true],
  ["auftrag", "Auftrags Nr.", true], ["fa_nr", "Fabrikationsauftrag", false],
];
