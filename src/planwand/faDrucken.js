// =================================================================
//  FA DRUCKEN AUS DER PLANWAND (seit 1.1046.0)
//  Patrick 3. Dezember 2026: „ich will den fa auch als pdf drucken können.
//  einmal in der planwand im auftrag. wenn der knopf fa erstellen nicht
//  vorhanden ist, da schon einer besteht, soll an der stelle fa drucken
//  stehen. struktur gleich wie beim begleitblatt in der logistik, nur mit
//  allen arbeitsgängen“.
//  Das ganze ERP zu laden (allesLaden) wäre für ein Blatt zu viel: hier
//  nur der FA, seine Positionen, Artikel, Rohmaterial, Kunde, verknüpfter
//  Kundenauftrag, ZA-Bestellungen und Buchungen, in der Form, die
//  faDaten() erwartet.
// =================================================================
import { alt } from "../bruecke.jsx";

const lesen = async (q, name) => {
  const r = await alt.zeitlimit(q, 15000, name);
  if (r.error) throw r.error;
  return r.data || [];
};

async function faLaden(faNr) {
  const db = alt.db;
  const belege = await lesen(db.from("erp_belege").select("*").eq("typ", "fertigung").eq("nr", faNr).limit(1), "FA lesen");
  const b = belege[0];
  if (!b) return null;
  const pos = await lesen(db.from("erp_positionen").select("*").eq("beleg_id", b.id), "FA-Positionen lesen");
  const artIds = [...new Set(pos.map((p) => p.artikel_id).filter(Boolean))];
  const artikel = artIds.length ? await lesen(db.from("erp_artikel").select("*").in("id", artIds), "Artikel lesen") : [];
  const rohIds = [...new Set(artikel.map((a) => (a.daten || {}).rohmaterial_id).filter(Boolean))];
  if (rohIds.length) artikel.push(...await lesen(db.from("erp_artikel").select("*").in("id", rohIds), "Rohmaterial lesen"));
  const partnerIds = [...new Set([b.partner_id, ...artikel.map((a) => a.kunde_id)].filter(Boolean))];
  const partner = partnerIds.length ? await lesen(db.from("erp_partner").select("*").in("id", partnerIds), "Kunde lesen") : [];
  const ka = (b.daten || {}).kunde_auftrag;
  const auIds = [...new Set([ka && ka.id, b.bezug_id].filter(Boolean))];
  const weitere = auIds.length ? await lesen(db.from("erp_belege").select("*").in("id", auIds), "Kundenauftrag lesen") : [];
  // Bestellungen ZA extern zu diesem FA; ohne Treffer bleibt das Feld leer
  let zaBest = [];
  try {
    zaBest = (await lesen(db.from("erp_belege").select("*").eq("typ", "bestellung").eq("daten->>fa_id", b.id), "Bestellungen lesen"))
      .filter((x) => (x.daten || {}).fa_id === b.id);
  } catch (e) { /* ohne Bestellnummern drucken */ }
  const posIds = pos.map((p) => p.id);
  let bewegungen = [];
  try { bewegungen = posIds.length ? await lesen(db.from("erp_bewegungen").select("*").in("position_id", posIds), "Buchungen lesen") : []; }
  catch (e) { /* ohne gemeldete Menge drucken */ }
  const alleBelege = [b, ...weitere, ...zaBest];
  pos.sort((x, y) => x.pos - y.pos);
  const d = {
    belege: alleBelege, positionen: pos, bewegungen, artikel, partner,
    belegMap: new Map(alleBelege.map((x) => [x.id, x])),
    artikelMap: new Map(artikel.map((a) => [a.id, a])),
    partnerMap: new Map(partner.map((p) => [p.id, p])),
    posJe: new Map([[b.id, pos]]),
    posMap: new Map(pos.map((p) => [p.id, p])),
  };
  return { d, b };
}

export async function faDruckenAusPlanwand(faNr) {
  const nr = String(faNr || "").trim();
  if (!nr) return;
  let geladen;
  try { geladen = await faLaden(nr); }
  catch (e) { alt.meldung("FA nicht lesbar: " + ((e && e.message) || e), "fehler"); return; }
  if (!geladen) { alt.meldung("Den FA " + nr + " gibt es im HOFER-ERP nicht (vielleicht ein FA aus dem Gewatec).", "warn"); return; }
  const [{ faBlattDrucken }, { faDaten }] = await Promise.all([import("../seiten/erp/formulare.js"), import("../seiten/erp/faDaten.js")]);
  let f;
  try { f = faDaten(geladen.d, geladen.b); }
  catch (e) { alt.meldung("FA drucken ging nicht: " + ((e && e.message) || e), "fehler"); return; }
  await faBlattDrucken(geladen.d, geladen.b, f);
}
