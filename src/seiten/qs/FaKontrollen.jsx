// =================================================================
//  QS → PRÜFBERICHTE → FA-KONTROLLEN (seit 1.987.0, Patrick 30. November
//  2026: „Zwischen- und Endkontrolle sollen in der QS über einen Button
//  gestartet werden, wenn es in einer Liste ansteht“, „Quittierung … mit
//  Visum über den Benutzer als Auswahl, da in der QS ja als QS angemeldet
//  ist“). Zeigt die offenen Fertigungsaufträge des HOFER-ERP, deren
//  aktueller Arbeitsgang eine Zwischen- oder Endkontrolle ist (Stand aus
//  src/daten/faStand.js). „Starten“ merkt begonnen_am am Arbeitsgang,
//  „Quittieren“ erledigt_am und das gewählte Visum; danach rückt der FA in
//  den nächsten Arbeitsgang (ZA extern oder Versand/Einlagern).
// =================================================================
import { zaZuordnung, zaGehoertZu } from "../../daten/za.js";
import { massnahmenFragen } from "../../teile/RkMassnahmen.jsx";
import { teilegewichtFuerHoco } from "../../daten/teilegewicht.js";
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { aendern } from "../../daten/erp.js";
import { faStandRechnen, faPlanwandLaden, istKontrolle, agArt } from "../../daten/faStand.js";

const datumText = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join(".") : "");

// Kürzel aller aktiven Personen für die Visum-Auswahl
let visaCache = null;
export async function visaLaden() {
  if (visaCache) return visaCache;
  try {
    const r = await alt.zeitlimit(alt.db.from("profiles").select("id, full_name, initialen").eq("is_active", true).order("full_name"), 10000, "Personen");
    visaCache = (r.data || []).filter((u) => String(u.initialen || "").trim())
      .map((u) => ({ k: String(u.initialen).trim().toUpperCase(), name: u.full_name || "" }));
  } catch (_) { visaCache = []; }
  return visaCache;
}

// Alles, was es für den Stand braucht, gezielt laden (nicht das ganze ERP)
async function laden() {
  const r = await alt.zeitlimit(alt.db.from("erp_belege").select("id, nr, status, daten").eq("typ", "fertigung").eq("status", "offen"), 15000, "Fertigungsaufträge");
  if (r.error) throw r.error;
  const fas = (r.data || []).filter((b) => ((b.daten || {}).ap || []).some((x) => istKontrolle(agArt(x))));
  if (!fas.length) return [];
  const { jobJeFa } = await faPlanwandLaden(alt.db, fas.map((b) => b.nr));
  // Nur, was an der Maschine fertig ist, kann eine Kontrolle nach dem Waschen haben
  const kandidaten = fas.filter((b) => { const j = jobJeFa.get(String(b.nr)); return j && j.plan_status === "fertig"; });
  if (!kandidaten.length) return [];
  const ids = kandidaten.map((b) => b.id);
  const [posR, bewR, zaR] = await Promise.all([
    alt.db.from("erp_positionen").select("id, beleg_id, menge, artikel_id").in("beleg_id", ids),
    alt.db.from("erp_bewegungen").select("beleg_id, position_id, menge, art").in("beleg_id", ids).eq("art", "fertig"),
    alt.db.from("erp_belege").select("id, nr, status, daten").eq("typ", "bestellung").neq("status", "storniert"),
  ]);
  // Seit 1.1184.0 kann FA und Arbeitsgang auch an der Position stehen: alle Bestellungen ZA extern holen
  const za = (zaR.data || []).filter((b) => (b.daten || {}).fremdleistung);
  const zaPos = za.length ? ((await alt.db.from("erp_positionen").select("id, beleg_id, menge, daten").in("beleg_id", za.map((b) => b.id))).data || []) : [];
  const zaEin = zaPos.length ? ((await alt.db.from("erp_bewegungen").select("position_id, menge").in("position_id", zaPos.map((p) => p.id)).eq("art", "eingang")).data || []) : [];
  const aus = [];
  for (const fa of kandidaten) {
    const pos = (posR.data || []).filter((p) => p.beleg_id === fa.id);
    const menge = pos.reduce((s, p) => s + (Number(p.menge) || 0), 0);
    const eingelagert = (bewR.data || []).filter((x) => x.beleg_id === fa.id).reduce((s, x) => s + (Number(x.menge) || 0), 0);
    const zaListe = [];
    za.forEach((b) => {
      zaPos.filter((p) => p.beleg_id === b.id && zaGehoertZu(b, p, fa)).forEach((p) => zaListe.push({ ag_pos: zaZuordnung(b, p).ag_pos,
        vorab: !!b.daten.vorab, ls: !!b.daten.lieferschein_am, menge: Number(p.menge) || 0,
        eingang: zaEin.filter((x) => x.position_id === p.id).reduce((s, x) => s + (Number(x.menge) || 0), 0) }));
    });
    const job = jobJeFa.get(String(fa.nr));
    const st = faStandRechnen(fa, { job, erstteil: { freigabe: true }, za: zaListe, eingelagert, menge });
    if (st.i < 0) continue;
    // Waschen läuft, bis die Kontrolle danach gestartet wird: sie steht also schon an
    let i = st.i;
    if (st.ap[i].art === "waschen" && st.ap[i + 1] && istKontrolle(st.ap[i + 1].art)) i += 1;
    // Langläufer mit Teileinlagerung: bleibt in Drehen komplett, die Endkontrolle steht an, sobald
    // der Auftrag an der Maschine fertig ist
    if (st.ap[i].art === "drehen" && st.teil) { const e = st.ap.findIndex((x) => x.art === "end"); if (e > i) i = e; }
    if (!istKontrolle(st.ap[i].art)) continue;
    aus.push({ fa, job, i, ag: st.ap[i], menge });
  }
  return aus.sort((a, b) => String(a.fa.nr).localeCompare(String(b.fa.nr)));
}

// Arbeitsgang i frisch lesen und ändern, damit nichts Gleichzeitiges verloren geht
async function agSetzen(fa, i, werte, meldungText) {
  const r = await alt.db.from("erp_belege").select("daten").eq("id", fa.id).maybeSingle();
  if (r.error) throw r.error;
  const daten = (r.data && r.data.daten) || fa.daten || {};
  const ap = (daten.ap || []).map((x, j) => (j === i ? { ...x, ...werte } : x));
  await aendern("erp_belege", fa.id, { daten: { ...daten, ap } });
  alt.meldung(meldungText, "gut");
}

// Seit 1.1171.0 (Patrick 10. Dezember 2026: „diese sollten doch bei End- und
// Zwischenkontrolle aufgelistet werden“) keine eigene Box mehr: die FA-Kontrollen
// stehen in der Spalte End- / Zwischenkontrolle von QS → Prüfberichte. Der Hook
// liefert die Liste und die Handlungen, FaKnopf den Knopf Starten/Quittieren.
export function useFaKontrollen() {
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let weg = false;
    laden().then((l) => { if (!weg) { setListe(l); setFehler(""); } })
      .catch((e) => { if (!weg) { setListe([]); setFehler(String((e && e.message) || e)); } });
    return () => { weg = true; };
  }, [n]);
  const neu = () => setN((x) => x + 1);
  const darf = !alt.istExtern() && alt.meineRolle() !== "dienst";

  const starten = async (t) => {
    // Teilegewicht fehlt im Artikel: zuerst nachfragen (seit 1.1065.0)
    if (t.job && t.job.job_number) await teilegewichtFuerHoco(t.job.job_number, t.ag.art === "end" ? "die Endkontrolle" : "die Zwischenkontrolle");
    try {
      await agSetzen(t.fa, t.i, { begonnen_am: new Date().toISOString(), begonnen_von: alt.meineProfilId ? alt.meineProfilId() : null },
        (t.ag.bez || "Kontrolle") + " für FA " + t.fa.nr + " gestartet.");
      neu();
    } catch (e) { alt.meldung("Nicht gestartet: " + ((e && e.message) || e), "fehler"); }
  };
  const quittieren = async (t) => {
    const visa = await visaLaden();
    const ich = String((alt.meineInitialen && alt.meineInitialen()) || "").trim().toUpperCase();
    const w = await alt.dialogFelder({
      titel: (t.ag.bez || "Kontrolle") + " abschliessen · FA " + t.fa.nr, bestaetigen: "Erledigt",
      felder: [{ name: "visum", label: "Visum", pflicht: true, wert: visa.some((v) => v.k === ich) ? ich : "",
        auswahl: [["", "– wählen –"], ...visa.map((v) => [v.k, v.k + (v.name ? " · " + v.name : "")])] },
        // Freiwillige Beschreibung (seit 1.1175.0, Patrick 10. Dezember 2026: „man soll, wenn
        // man will, eine Beschreibung reinschreiben können, muss man aber nicht“); steht danach
        // am Arbeitsgang des FA (daten.ap[i].bemerkung)
        { name: "bemerkung", label: "Beschreibung / Bemerkung (freiwillig)", typ: "textarea", zeilen: 3,
          platzhalter: "z. B. was geprüft wurde, Auffälligkeiten …" }],
    });
    if (!w || !w.visum) return;
    const bemerkung = String(w.bemerkung || "").trim();
    try {
      await agSetzen(t.fa, t.i, { erledigt_am: new Date().toISOString(), erledigt_von: alt.meineProfilId ? alt.meineProfilId() : null, visum: w.visum,
        bemerkung: bemerkung || null,
        begonnen_am: t.ag.begonnen_am || new Date().toISOString() }, (t.ag.bez || "Kontrolle") + " für FA " + t.fa.nr + " erledigt.");
      neu();
      // Endkontrolle: Massnahmen aus Reklamationen „über die gesamte Menge wirksam?“ (seit 1.1045.0)
      if (t.ag.art === "end" && t.job && t.job.job_number) {
        try { await massnahmenFragen(t.job.job_number, "end", { fa_nr: String(t.fa.nr || ""), job_id: t.job.id || null }); } catch (_) { /* Beiwerk */ }
      }
    } catch (e) { alt.meldung("Nicht quittiert: " + ((e && e.message) || e), "fehler"); }
  };
  return { liste: liste || [], fehler, starten, quittieren, darf, neu };
}

// Starten oder Quittieren je nach Stand des Arbeitsgangs
export function FaKnopf({ t, fk }) {
  if (!fk.darf) return null;
  return t.ag.begonnen_am
    ? <button type="button" className="knopf knopf--klein knopf--haupt" data-pbfa-quittieren={t.fa.nr} onClick={() => fk.quittieren(t)}>Quittieren</button>
    : <button type="button" className="knopf knopf--klein" data-pbfa-starten={t.fa.nr} onClick={() => fk.starten(t)}>Starten</button>;
}

// Kurzer Text eines FA-Eintrags für die Spalte
export const faText = (t) => (t.ag.bez || "Kontrolle") + (t.menge ? " · " + alt.zahlText(t.menge) + " Stk" : "")
  + (t.ag.begonnen_am ? " · gestartet " + datumText(t.ag.begonnen_am) : " · steht an");
