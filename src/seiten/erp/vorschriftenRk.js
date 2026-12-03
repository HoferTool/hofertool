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
import { massnahmenAbgleichen, tabelleFehlt, aktuellerArtikel } from "../../daten/rkMassnahmen.js";
import { massnahmeVeroeffentlichen } from "../../planwand/QsMassnahmen.jsx";

// material = Material Infos (1.1057.0, Patrick 3. Dezember 2026: Gruppe „Material“ in D5 → Material Infos)
const BEREICHE = ["verpackung", "liefer", "pruef", "fertigung", "material"];
// Punkte, die nie in den Artikel kommen (Patrick 3. Dezember 2026: „vergiss mitarbeiter informieren“)
const NIE_IN_ARTIKEL = /mitarbeiter\s+informier/i;

// Gruppe aus D5 (Name frei bearbeitbar in „Liste bearbeiten“) → Bereich der Vorschriften
export function d5Bereich(gruppe) {
  const g = String(gruppe || "");
  if (/material/i.test(g)) return "material";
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
      if (!an.includes(p) || NIE_IN_ARTIKEL.test(p)) continue;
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
  const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id, nr, idx, aktiv, geaendert_am, daten").eq("art", "hofer").eq("nr", nr), 8000, "Artikel");
  if (r.error) throw r.error;
  // gleicher Eintrag wie im Auftragsfenster und Pad (aktueller Index)
  const a = aktuellerArtikel(r.data);
  if (!a) return null;
  const neu = d5Punkte(rk.achtd, gruppen);
  // Massnahmen für die Verfolgung in der Produktion (seit 1.1045.0): neue offen anlegen, bestehende behalten ihren Stand
  // Material Infos nur als Hinweis im Auftragsfenster, ohne Verfolgung in Pad und QS
  await massnahmenAbgleichen(a.nr, rk, BEREICHE.filter((k) => k !== "material").flatMap((k) => neu[k].map((text) => ({ bereich: k, text }))));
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
  // Mit .select(): eine Datenbank-Regel, die das Ändern verbietet, meldet keinen Fehler, sondern
  // ändert still keine Zeile (1.1051.0, Patrick 3. Dezember 2026: „im artikel in den vorschriften
  // auch keine punkte übernommen“). Darum prüfen, ob wirklich gespeichert wurde.
  const u = await alt.zeitlimit(alt.db.from("erp_artikel").update({ daten }).eq("id", a.id).select("id"), 15000, "Artikel");
  if (u.error) throw u.error;
  if (Array.isArray(u.data) && !u.data.length) throw new Error("Keine Berechtigung, den Artikel " + a.nr + " zu ändern (ERP-Recht Stammdaten).");
  alt.merkeSchritt("Vorschriften aus Reklamation " + (rk.nr || "") + " in " + a.nr, alt.rueckRein("erp_artikel", rueck));
  return { artikel: a.nr, anzahl };
}

// Reklamation gelöscht (1.1051.0, Patrick 3. Dezember 2026: „testreklamation erfasst und wieder
// gelöscht. im qms unter KVP massnahmen ist es aber nicht gelöscht“): alles, was die Reklamation
// angelegt hat, kommt mit weg: Punkte in den Artikel-Vorschriften, Massnahmen (rk_massnahmen,
// QMS → KVP) und der Hinweis für die Fertigung (app_config.qs_massnahmen).
// hocos: HOCO Nr., in deren Artikel Punkte dieser Reklamation stehen können.
export async function rkAufraeumen(rkId, hocos) {
  const id = String(rkId || "");
  if (!id) return;
  // Auch HOCO Nr. aus den Massnahmen, falls die Nummer in der Reklamation später geändert wurde
  let ausTabelle = [];
  try {
    const m = await alt.zeitlimit(alt.db.from("rk_massnahmen").select("hoco_nr").eq("rk_id", id), 8000, "Massnahmen");
    if (!m.error) ausTabelle = (m.data || []).map((z) => z.hoco_nr);
  } catch (f) { /* ohne Tabelle */ }
  const nrn = [...new Set((hocos || []).concat(ausTabelle).map((x) => String(x || "").trim()).filter(Boolean))];
  for (const nr of nrn) {
    try {
      // alle Einträge der HOCO Nr. (jeder Index), nicht nur den ersten
      const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id, nr, daten").eq("art", "hofer").eq("nr", nr), 8000, "Artikel");
      for (const a of (!r.error && r.data) || []) {
        const daten = { ...(a.daten || {}) };
        const vs = { ...(daten.vorschriften || {}) };
        const punkte = {};
        let weg = 0;
        for (const k of BEREICHE) {
          const alt0 = vsPunkteMitHerkunft(vs, k);
          punkte[k] = alt0.filter((p) => String(p.rk_id || "") !== id);
          weg += alt0.length - punkte[k].length;
          vs[k] = punkte[k].map((p) => p.text).join("\n");
        }
        if (!weg) continue;
        vs.punkte = { ...(vs.punkte || {}), ...punkte };
        daten.vorschriften = vs;
        // mit .select(): eine Regel, die das Ändern verbietet, meldet sonst keinen Fehler
        const u = await alt.zeitlimit(alt.db.from("erp_artikel").update({ daten }).eq("id", a.id).select("id"), 15000, "Artikel");
        if (u.error) throw u.error;
        if (Array.isArray(u.data) && !u.data.length) throw new Error("Artikel " + a.nr + " nicht geändert (keine Berechtigung)");
      }
    } catch (f) {
      alt.fehlerMerken && alt.fehlerMerken("Reklamation aufräumen (Artikel)", String((f && f.message) || f));
      alt.meldung("Punkte der Reklamation im Artikel " + nr + " nicht entfernt: " + ((f && f.message) || f), "warn");
    }
  }
  try {
    const r = await alt.zeitlimit(alt.db.from("rk_massnahmen").delete().eq("rk_id", id), 8000, "Massnahmen");
    if (r.error && !tabelleFehlt(r.error)) throw r.error;
  } catch (f) { alt.fehlerMerken && alt.fehlerMerken("Reklamation aufräumen (Massnahmen)", String((f && f.message) || f)); }
  try { await massnahmeVeroeffentlichen({ id: rkId }); }
  catch (f) { alt.fehlerMerken && alt.fehlerMerken("Reklamation aufräumen (Fertigung)", String((f && f.message) || f)); }
}
