// =================================================================
//  DRUCKEINSTELLUNGEN DER ERP-FORMULARE (seit 1.973.0)
//  Patrick 30. November 2026: „ist es möglich pro Formular die
//  Druckeinstellungen festzulegen?“, „Vorschau“, „ein Einstellungsfenster
//  im ERP, wo wir selber einstellen können“, „geht das auch pro Benutzer
//  oder Benutzergruppe?“
//
//  app_config „erp_druck“:
//    { standard: { re: {…}, ls: {…}, … },
//      gruppen:  { <Gruppen-ID der ERP-Rechte>: { re: {…} } },
//      personen: { <Profil-ID>: { re: {…} } } }
//  je Formular { drucker, fach, kopien, vorschau, briefkopf }; leer = wie die Stufe
//  darüber. Es gilt zuerst die Person, dann ihre Gruppe, dann der Standard.
//  drucker „geraet“ (oder nirgends einer) = Druckfenster auf diesem Gerät wie vor 1.973.0.
// =================================================================
import { alt } from "../../bruecke.jsx";

export const DRUCK_KONFIG = "erp_druck";
export const DRUCK_FELDER = ["drucker", "fach", "kopien", "vorschau", "briefkopf"];
export const GERAET = "geraet";
let stand = null, standZeit = 0;

export async function druckEinstLaden(neu) {
  if (!neu && stand && Date.now() - standZeit < 60000) return stand;
  try {
    const r = await alt.zeitlimit(alt.db.from("app_config").select("wert").eq("schluessel", DRUCK_KONFIG).maybeSingle(), 6000, "Druckeinstellungen");
    const w = r && r.data && r.data.wert;
    stand = w ? (typeof w === "string" ? JSON.parse(w) : w) : {};
  } catch (e) { stand = stand || {}; }
  standZeit = Date.now();
  return stand;
}

export async function druckEinstSpeichern(neu) {
  const vorher = await alt.rueckSichern("app_config", { schluessel: DRUCK_KONFIG });
  const r = await alt.db.from("app_config").upsert([{ schluessel: DRUCK_KONFIG, wert: JSON.stringify(neu) }], { onConflict: "schluessel" });
  if (r.error) throw r.error;
  alt.merkeSchritt("Druckeinstellungen ändern", vorher.length ? alt.rueckRein("app_config", vorher, "schluessel")
    : alt.rueckWeg("app_config", { schluessel: DRUCK_KONFIG }));
  stand = neu; standZeit = Date.now();
}

const leer = (v) => v === undefined || v === null || v === "";

// Was für diese Person beim Formular gilt (Person vor Gruppe vor Standard)
export function druckFuer(e, form, profil) {
  e = e || {};
  const p = profil || alt.profil || {};
  const gruppe = (p.einstellungen || {}).erpGruppe;
  const stufen = [
    ((e.personen || {})[p.id] || {})[form],
    gruppe ? ((e.gruppen || {})[gruppe] || {})[form] : null,
    (e.standard || {})[form],
  ];
  const z = {};
  for (const k of ["kopien", "vorschau", "briefkopf"]) {
    for (const s of stufen) { if (s && !leer(s[k])) { z[k] = s[k]; break; } }
  }
  // Drucker und Fach gehören zusammen: beide von der ersten Stufe, die einen Drucker nennt
  const mitDrucker = stufen.find((s) => s && !leer(s.drucker));
  return {
    // „geraet“ = ausdrücklich Druckfenster auf diesem Gerät (übersteuert Gruppe und Standard)
    drucker: (mitDrucker && mitDrucker.drucker !== GERAET && mitDrucker.drucker) || "",
    fach: (mitDrucker && mitDrucker.fach) || "",
    kopien: Math.max(1, Math.min(20, Number(z.kopien) || 1)),
    vorschau: z.vorschau === undefined ? true : !!z.vorschau,
    // Briefkopf drucken (seit 1.1225.0, Patrick 14. Dezember 2026: „bei allen drucken in den
    // druckeinstellungen wählen können, ob der briefkopf gedruckt wird“), nein = vorgedrucktes Papier
    briefkopf: z.briefkopf === undefined ? true : !!z.briefkopf,
  };
}
