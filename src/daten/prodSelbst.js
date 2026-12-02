// =================================================================
//  PROD-SELBSTPRÜFUNG „PP QS“ (seit 1.1022.0, Wunsch Patrick
//  2. Dezember 2026: „bevor Leute von Prod Erstteilprüfungsteile zur QS
//  bringen, messen sie ein ganzes Teil … per Pad ausfüllen finde ich
//  kacke, tolerieren würde ich Checkboxen durcharbeiten statt aufschreiben“)
//  Statt des Papierprotokolls hakt die Produktion im Pad jedes Mass der
//  Prüfmasse ab; nur bei einer Abweichung tippt sie den gemessenen Wert
//  ein. Am Schluss Kürzel als Visum. Die QS sieht beim Prüfbericht, dass
//  und von wem gemessen wurde, und die Abweichungen.
//  Tabelle prod_selbstpruefung aus sql/prod-selbstpruefung.sql, eine Zeile
//  je Auftrag. Ohne Tabelle läuft alles weiter, nur PP QS sagt, dass sie fehlt.
// =================================================================
import { alt } from "../bruecke.jsx";
import { stammMitMassen, tolVon, istPruefen } from "./pruefbericht.js";

const TABELLE = "prod_selbstpruefung";

export const tabelleFehlt = (e) =>
  /prod_selbstpruefung|does not exist|schema cache|PGRST205/i.test(String((e && (e.message || e.code)) || e || ""));

// Was die Produktion misst: alle Masse der Prüfmasse mit ihren Abschnitten,
// aber ohne das, was erst nach der Produktion kommt (ZA extern, Härten,
// Masse nach dem Trovalisieren …): solche Abschnitte haben „nach“, alles
// darunter füllt erst die QS bei der End- oder Zwischenkontrolle.
export function prodMasse(zeilen) {
  const raus = [];
  let nach = false;
  for (const z of zeilen || []) {
    if (!z) continue;
    if (z.abschnitt !== undefined) {
      nach = !!z.nach;
      if (!nach) raus.push(z);
      continue;
    }
    if (nach || !String(z.soll || "").trim()) continue;
    raus.push(z);
  }
  // Abschnitte ohne Masse darunter fallen weg
  return raus.filter((z, i) => z.abschnitt === undefined || (raus[i + 1] && raus[i + 1].abschnitt === undefined));
}

export async function masseLaden(hoco) {
  const st = await stammMitMassen(hoco);
  return prodMasse((st && st.zeilen) || []);
}

// Stand einer Prüfung über die Masse: { gesamt, ok, abw, offen, abweichungen: [{ z, ist, schlecht }] }
export function prodStand(werte, masse) {
  const w = werte || {};
  const r = { gesamt: 0, ok: 0, abw: 0, offen: 0, abweichungen: [] };
  for (const z of masse || []) {
    if (z.abschnitt !== undefined) continue;
    r.gesamt++;
    const v = w[z.id] || {};
    if (v.ok) r.ok++;
    else if (String(v.ist || "").trim()) {
      r.abw++;
      r.abweichungen.push({ z, ist: String(v.ist).trim(), schlecht: istPruefen(v.ist, tolVon(z)) === "schlecht" });
    } else r.offen++;
  }
  return r;
}

export async function prodLaden(jobId) {
  if (!jobId) return null;
  const { data, error } = await alt.zeitlimit(alt.db.from(TABELLE).select("*").eq("job_id", jobId).limit(1), 10000, "PP QS");
  if (error) throw error;
  return (data || [])[0] || null;
}

// Für mehrere Aufträge auf einmal (QS-Übersicht); ohne Tabelle eine leere Karte
export async function prodFuerAuftraege(jobIds) {
  const karte = new Map();
  const ids = [...new Set((jobIds || []).filter(Boolean))];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await alt.db.from(TABELLE).select("job_id, visum, erledigt_am, werte, hoco_nr").in("job_id", ids.slice(i, i + 100));
    if (error) return karte;
    for (const d of data || []) karte.set(d.job_id, d);
  }
  return karte;
}

export async function prodSpeichern(j, felder) {
  const zeile = { job_id: j.id, hoco_nr: j.job_number || null, fa_nr: j.fa_nr || null, machine_id: j.machine_id || null, ...felder };
  const { data, error } = await alt.db.from(TABELLE).upsert(zeile, { onConflict: "job_id" }).select("*");
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) || zeile;
}

// ---------- Freigabe-Meldung im Pad ----------
// Das Pad merkt sich je Gerät, welcher Auftrag hier auf Rüsten stand. Steht
// er beim nächsten Zeichnen auf „läuft“, ohne dass man ihn an diesem Pad
// selbst umgestellt hat, hat die QS freigegeben: dann kommt die Meldung.
// Je Auftrag ein Eintrag, damit ein PC, der mehrere Maschinen anschaut, nichts verwechselt.
const MERKER = "hofer-ppqs-warte:";
export function freigabeWarten(jobId, an = true) {
  if (!jobId) return;
  try { if (an) localStorage.setItem(MERKER + jobId, "1"); else localStorage.removeItem(MERKER + jobId); } catch (_) { /* egal */ }
}
export function freigabeWartet(jobId) {
  try { return !!jobId && localStorage.getItem(MERKER + jobId) === "1"; } catch (_) { return false; }
}
