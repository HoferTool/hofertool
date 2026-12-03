// ═══════════════════════════════════════════════════════════════════
//  REKLAMATION D5 → ARTIKEL-VORSCHRIFTEN  (seit 1.1042.0)
//  Patrick 3. Dezember 2026: „es werden hier auch punkte aus dem
//  reklamationsmanagement D5 Abstellmassnahmen einfliessen“ und „sobald ich
//  hier ein kästchen aktiviere, soll ein zusatztext dazu eingegeben werden
//  können“. Beim Speichern einer Reklamation mit HOCO Nr. kommen die
//  angekreuzten D5-Punkte (mit Zusatztext) in die Vorschriften des Artikels,
//  je nach Gruppe in Prüfvorgaben, Fertigungshinweise, Verpackung oder
//  Liefervorschriften. Jeder Punkt trägt die Reklamation (rk_id, rk_nr), damit
//  ein erneutes Speichern die Punkte dieser Reklamation ersetzt statt doppelt.
//  Gruppe „Dokumente“ passt in keinen Bereich und bleibt in der Reklamation.
// ═══════════════════════════════════════════════════════════════════
import { alt } from "../../bruecke.jsx";
import { vsPunkteMitHerkunft } from "./faDaten.js";
import { massnahmenAbgleichen } from "../../daten/rkMassnahmen.js";

const BEREICHE = ["verpackung", "liefer", "pruef", "fertigung"];

// Gruppe aus D5 (Name frei bearbeitbar in „Liste bearbeiten“) → Bereich der Vorschriften
export function d5Bereich(gruppe) {
  const g = String(gruppe || "");
  if (/verpack/i.test(g)) return "verpackung";
  if (/liefer/i.test(g)) return "liefer";
  if (/pr[uü]e?f|kontroll|[uü]berwach/i.test(g)) return "pruef";
  if (/fertig|vorgab|korrektur|prozess|maschine/i.test(g)) return "fertigung";
  return null;
}

export const d5Zusatz = (achtd) => ((achtd && achtd.zusatz && achtd.zusatz.d5) || {});

// Punkte je Bereich aus den angekreuzten D5-Punkten; gruppen = ACHT_D d5 .gruppen
export function d5Punkte(achtd, gruppen) {
  const an = achtd && Array.isArray(achtd.d5) ? achtd.d5 : [];
  const z = d5Zusatz(achtd);
  const raus = Object.fromEntries(BEREICHE.map((k) => [k, []]));
  for (const [g, punkte] of gruppen || []) {
    const k = d5Bereich(g);
    if (!k) continue;
    for (const p of punkte) {
      if (!an.includes(p)) continue;
      const zt = String(z[p] || "").replace(/\s*\n\s*/g, " ").trim();
      raus[k].push(zt ? p + ": " + zt : p);
    }
  }
  return raus;
}

// Ob sich D5 (Häkchen oder Zusatz) gegenüber dem gespeicherten Stand geändert hat
export const d5Stand = (achtd) => JSON.stringify([(achtd && achtd.d5) || [], d5Zusatz(achtd)]);

// Schreibt die Punkte in den Artikel; gibt { artikel, anzahl } zurück oder null ohne passenden Artikel
export async function rkInVorschriften(rk, gruppen) {
  const nr = String(rk.hoco_nr || "").trim();
  if (!nr || !rk.id) return null;
  const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id, nr, daten").eq("art", "hofer").eq("nr", nr), 8000, "Artikel");
  if (r.error) throw r.error;
  const a = (r.data || [])[0];
  if (!a) return null;
  const neu = d5Punkte(rk.achtd, gruppen);
  // Massnahmen für die Verfolgung in der Produktion (seit 1.1045.0): neue offen anlegen, bestehende behalten ihren Stand
  await massnahmenAbgleichen(a.nr, rk, BEREICHE.flatMap((k) => neu[k].map((text) => ({ bereich: k, text }))));
  const daten = { ...(a.daten || {}) };
  const vs = { ...(daten.vorschriften || {}) };
  const punkte = {};
  let anzahl = 0, vorher = 0;
  for (const k of BEREICHE) {
    const alt0 = vsPunkteMitHerkunft(vs, k);
    const ohne = alt0.filter((p) => p.rk_id !== rk.id);
    vorher += alt0.length - ohne.length;
    const dazu = neu[k].map((text) => ({ text, rk_id: rk.id, rk_nr: rk.nr || "" }));
    anzahl += dazu.length;
    punkte[k] = ohne.concat(dazu);
    vs[k] = punkte[k].map((p) => p.text).join("\n");
  }
  if (!anzahl && !vorher) return { artikel: a.nr, anzahl: 0, unveraendert: true };
  vs.punkte = { ...(vs.punkte || {}), ...punkte };
  daten.vorschriften = vs;
  const rueck = await alt.rueckSichern("erp_artikel", { id: a.id });
  const u = await alt.zeitlimit(alt.db.from("erp_artikel").update({ daten }).eq("id", a.id), 15000, "Artikel");
  if (u.error) throw u.error;
  alt.merkeSchritt("Vorschriften aus Reklamation " + (rk.nr || "") + " in " + a.nr, alt.rueckRein("erp_artikel", rueck));
  return { artikel: a.nr, anzahl };
}
