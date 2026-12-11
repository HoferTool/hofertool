// Zugriffsrechte im HOFER-ERP (seit 1.969.0, Wunsch Patrick 29. November
// 2026: „eine Benutzereinstellung, wo ich festlegen kann, welcher Benutzer
// im ERP auf was Zugriff hat“, „es soll auch zwischen Schreiben und Lesen
// unterschieden werden, ich will Benutzergruppen erstellen können“,
// „die Benutzereinstellungen sehe nur ich“).
//
// Benutzergruppen stehen in app_config unter „erp_gruppen“:
//   [{ id, name, rechte: { kalk: "schreiben", artikel: "lesen", … } }]
//   fehlt ein Bereich, sieht die Gruppe ihn nicht.
// Je Person in profiles.einstellungen:
//   erpSehen         sieht das HOFER-ERP überhaupt (Datenbank: erp_darf())
//   erpGruppe        Kennung der Gruppe. Ohne Gruppe darf sie alles, so
//                    wie vor 1.969.0
//   kalkulationSehen wird mit der Gruppe nachgeführt (Bereich Kalkulation
//                    gelesen oder geschrieben), weil die Datenbank für die
//                    Kalkulation genau diesen Vermerk prüft
// Admins dürfen weiterhin alles (Wunsch Patrick 24. November 2026),
// Externe und Dienstkonten nie.
import { alt } from "../bruecke.jsx";

export const ERP_BEREICHE = [
  ["kalk", "Kalkulation"], ["artikel", "Artikel"],
  ["auftrag", "Aufträge"], ["fertigung", "Fertigung"], ["bestellung", "Bestellungen"], ["logistik", "Logistik"],
  ["lieferschein", "Lieferscheine"], ["rechnung", "Rechnungen"], ["stamm", "Stammdaten"], ["statistik", "Statistik"],
  ["gewatec", "Gewatec-Abgleich"],
];
// Gewatec-Abgleich kann man nur ansehen
export const NUR_LESEN = new Set(["gewatec"]);
export const GRUPPEN_KONFIG = "erp_gruppen";

// Die Einstellung sieht und ändert nur Patrick. Seine Kennung steht schon in
// sql/erp-test.sql; die Datenbank prüft dasselbe (sql/erp-rechte.sql).
export const ERP_RECHTE_KONTO = "38ab42d6-da0b-48bc-a71a-8fe305843aa4";
export const darfErpRechteSetzen = () => !!(alt.profil && alt.profil.id === ERP_RECHTE_KONTO);

// ---------- Gruppen ----------
let gruppen = null;
export const gruppenJetzt = () => gruppen || [];

export async function gruppenLaden() {
  try {
    const r = await alt.zeitlimit(alt.db.from("app_config").select("wert").eq("schluessel", GRUPPEN_KONFIG).maybeSingle(), 8000, "ERP-Gruppen");
    gruppen = r.data && r.data.wert ? JSON.parse(r.data.wert) : [];
  } catch { gruppen = gruppen || []; }
  return gruppen;
}

export async function gruppenSpeichern(neu) {
  const r = await alt.db.from("app_config").upsert([{ schluessel: GRUPPEN_KONFIG, wert: JSON.stringify(neu) }], { onConflict: "schluessel" });
  if (r.error) throw r.error;
  gruppen = neu;
}

// ---------- Rechte ----------
const e = (u) => (u && u.einstellungen) || {};

export function erpZugang(u) {
  if (!u || u.role === "extern" || u.role === "dienst") return false;
  return u.role === "admin" || !!e(u).erpSehen;
}

// "schreiben", "lesen" oder null. Ohne Person gilt die angemeldete.
export function erpRecht(bereich, u = alt.profil, liste = gruppen) {
  if (!erpZugang(u)) return null;
  if (u.role === "admin") return "schreiben";
  const gid = e(u).erpGruppe;
  let r;
  if (!gid) r = "schreiben";
  else {
    const g = (liste || []).find((x) => x.id === gid);
    r = g ? (g.rechte || {})[bereich] || null : null;
  }
  // Die Kalkulation lässt die Datenbank nur mit dem Vermerk lesen
  if (bereich === "kalk" && r && !e(u).kalkulationSehen) return null;
  if (r && NUR_LESEN.has(bereich)) return "lesen";
  return r;
}
export const erpBereichDarf = (bereich, u) => !!erpRecht(bereich, u);
export const erpDarfSchreiben = (bereich, u) => erpRecht(bereich, u) === "schreiben";

// Welche Bereiche eine Tabelle ändern dürfen: einer mit „Schreiben“ genügt
const BELEG_BEREICH = { auftrag: "auftrag", proforma: "auftrag", fertigung: "fertigung", bestellung: "bestellung",
  lieferschein: "lieferschein", rechnung: "rechnung", gutschrift: "rechnung" };
const TABELLE_BEREICHE = {
  erp_partner: ["stamm"], erp_bedingungen: ["stamm"],
  erp_lager: ["stamm", "logistik", "bestellung", "lieferschein", "fertigung"],
  erp_artikel: ["artikel", "stamm", "kalk"],
  erp_bewegungen: ["logistik", "bestellung", "lieferschein", "fertigung", "auftrag"],
  // Materialzertifikate fügt man an der Bestellung an (seit 1.970.0)
  material_zertifikate: ["bestellung"],
  // Lieferantenprotokolle ZA extern ordnet man in der Logistik zu (seit 1.1186.0)
  za_protokolle: ["logistik", "bestellung"],
};
// Belegart je Beleg, damit Ändern und Löschen den Bereich kennen
const belegTyp = new Map();
export function belegeMerken(belege) { (belege || []).forEach((b) => belegTyp.set(b.id, b.typ)); }

export function bereicheFuer(tabelle, zeile) {
  if (tabelle === "erp_belege") return [BELEG_BEREICH[zeile && zeile.typ] || "auftrag"];
  if (tabelle === "erp_positionen") return [BELEG_BEREICH[belegTyp.get(zeile && zeile.beleg_id)] || "auftrag"];
  return TABELLE_BEREICHE[tabelle] || [];
}

export class NurLesen extends Error {}
const name = (b) => (ERP_BEREICHE.find(([w]) => w === b) || [b, b])[1];

// Wirft, wenn die angemeldete Person keinen der Bereiche schreiben darf.
// Die Meldung kommt über den üblichen Fehlerweg der Aufrufer.
export async function schreibenPruefen(bereiche) {
  if (!alt.profil || alt.profil.role === "admin") return;
  if (e(alt.profil).erpGruppe && !gruppen) await gruppenLaden();
  const liste = [].concat(bereiche);
  if (!liste.length || liste.some((b) => erpDarfSchreiben(b))) return;
  throw new NurLesen("Nur lesen: Im Bereich " + liste.map(name).join(" / ") + " darfst du nichts ändern.");
}

// Für Patricks Einstellung: neue einstellungen aus den frischen der Datenbank
export function erpEinstellungenNeu(frisch, { zugang, gruppe }, liste = gruppen) {
  const n = { ...(frisch || {}) };
  delete n.erpBereiche; // Zwischenstand vor den Gruppen
  if (zugang !== undefined) n.erpSehen = !!zugang;
  if (gruppe !== undefined) {
    if (gruppe) n.erpGruppe = gruppe; else delete n.erpGruppe;
    const g = (liste || []).find((x) => x.id === gruppe);
    // ohne Gruppe darf die Person alles, also auch die Kalkulation
    n.kalkulationSehen = g ? !!(g.rechte || {}).kalk : true;
  }
  return n;
}
