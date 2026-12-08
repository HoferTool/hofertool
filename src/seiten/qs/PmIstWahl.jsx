// =================================================================
//  PRÜFBERICHT: WELCHES PRÜFMITTEL HAST DU WIRKLICH?
//  (seit 1.1125.0, Wunsch Patrick 8. Dezember 2026: „bei Berichten soll man
//  die Nr. auswählen können, welche man wirklich hat … von manchen Lehren
//  haben wir Mehrfachausführung, also z. B. M2-Gewindelehre mehr als ein
//  Stück … die Nr. ist nur Empfehlung, aber wenn die nicht verfügbar ist,
//  geht es ja nicht“)
//  Die Nr. aus der Prüfvorlage (z.pm_nr) bleibt die Empfehlung. Beim
//  Ausfüllen tippt man die Prüfmittel-Zelle an und wählt das Stück, das man
//  wirklich in der Hand hat; gemerkt nur in diesem Protokoll unter
//  kopf.pm_ist[zeilenId] = { pm_id, nr, text }, die Vorlage bleibt gleich.
//  Darum braucht es kein neues SQL.
// =================================================================
import { useEffect, useMemo, useState } from "react";
import { wertFenster } from "../../teile/Dialoge.jsx";
import { lehrenAus, pruefmittelAlleLaden, pruefmittelFuer, pmOrtText } from "../../daten/pruefbericht.js";
import { pmText } from "../../hoco/PmWahl.jsx";

let vorrat = null;
const laden = () => (vorrat = vorrat || pruefmittelAlleLaden().then((l) => { if (!l || !l.length) vorrat = null; return l || []; }, () => { vorrat = null; return []; }));

// Steht in der Zeile ein Prüfmittel (Lehre, GLD, Gewindelehre) und kein blosser Hinweis?
export function hatPruefmittel(z) {
  if (!z || "abschnitt" in z || !String(z.pm || "").trim()) return false;
  if (z.pm_art === "hinweis" || z.pm_art === "stift") return false;
  return !!z.pm_id || z.pm_art === "pruefmittel" || lehrenAus({ zeilen: [z] }).lehren.length > 0;
}

// Zeilen mit derselben Lehre (gleiches Mittel und Soll) bekommen dieselbe Wahl
export const pmSchluessel = (z) => (z.pm_id || "") + "|" + String(z.pm || "").trim().toLowerCase() + "|" + String(z.soll || "").trim();

// Die Lehre einer Zeile für die Suche nach gleichem Mass
export function lehreVon(z) {
  const l = lehrenAus({ zeilen: [z] }).lehren[0];
  return l || { name: z.pm || "Lehre", soll: z.soll, mass: z.soll || "", ...(z.pm_id ? { pmId: z.pm_id } : {}) };
}

// Alle Stücke mit gleichem Mass; das empfohlene zuerst. Gesperrte zählen für die
// Suche als aktiv, damit man sieht, dass es sie gibt.
export function gleicheMittel(z, liste, hoco) {
  const aktiv = (liste || []).filter((p) => p.status !== "weg").map((p) => ({ ...p, _status: p.status, status: "aktiv" }));
  let t = [];
  try { t = pruefmittelFuer(lehreVon(z), aktiv, hoco); } catch (_) { t = []; }
  return t.map((p) => ({ ...p, status: p._status }));
}

const passt = (p, s) => !s || s.toLowerCase().split(/\s+/).every((w) => ((p.nr || "") + " " + pmText(p) + " " + (p.typ || "")).toLowerCase().includes(w));
const zeileText = (p) => (p.nr ? p.nr + " · " : "") + pmText(p);

function Wahl({ z, hoco, ist, fertig }) {
  const [liste, setListe] = useState(null);
  const [suche, setSuche] = useState("");
  useEffect(() => { let weg = false; laden().then((l) => { if (!weg) setListe(l); }); return () => { weg = true; }; }, []);
  const gleich = useMemo(() => (liste ? gleicheMittel(z, liste, hoco) : []), [liste]);
  const andere = useMemo(() => {
    if (!liste || !suche.trim()) return [];
    const ids = new Set(gleich.map((p) => p.id));
    return liste.filter((p) => p.status !== "weg" && !ids.has(p.id) && passt(p, suche)).slice(0, 150);
  }, [liste, suche, gleich]);
  // Die Nr. der Vorlage, auch wenn in der Zeile schon ein anderes Stück gewählt ist
  const empfNr = z._pmIst ? z._pmEmpf : z.pm_nr;
  const empfohlen = (p) => (z.pm_id && p.id === z.pm_id) || (!z.pm_id && empfNr && String(p.nr || "") === String(empfNr));
  const gewaehlt = (p) => ist && ist.pm_id === p.id;
  const nehmen = (p) => fertig({ pm_id: p.id, nr: p.nr || "", text: pmText(p) });
  const knopf = (p) => (
    <button key={p.id} type="button" className={"pmw-zeile pbi-zeile" + (gewaehlt(p) ? " pmw-zeile--an" : "")} data-pbiwahl={p.nr || p.id} onClick={() => nehmen(p)}>
      <span>{gewaehlt(p) ? "✓ " : ""}{zeileText(p)}{p.status === "gesperrt" ? " (gesperrt)" : ""}</span>
      <small className="pbi-ort">{pmOrtText(p)}</small>
      {empfohlen(p) ? <small className="pmw-vorschlag">empfohlen</small> : null}
    </button>);
  return (
    <div className="dialog pmw pbi" data-pbiwahl-fenster="">
      <h2>Welches Prüfmittel hast du?</h2>
      <p className="dialog__text klein">{z.nr ? "Mass " + z.nr + " · " : ""}{z.soll || ""}{z.pm ? " · " + z.pm : ""}</p>
      {empfNr ? <p className="klein pbi-tipp">Empfohlen ist Nr. <b>{empfNr}</b>. Ist sie nicht da, nimm eine andere mit gleichem Mass.</p> : null}
      <h3 className="ppl-titel">Gleiches Mass</h3>
      <div className="pmw-liste pbi-liste">
        {!liste ? <p className="klein">Prüfmittel werden gelesen …</p>
          : gleich.length ? gleich.map(knopf) : <p className="klein">Keine mit gleichem Mass gefunden. Unten suchen.</p>}
      </div>
      <input className="pmw-suche" placeholder="Andere suchen: Nr., Bezeichnung, Mass" value={suche}
        onChange={(e) => setSuche(e.target.value)} data-pbisuche="" />
      {andere.length ? <div className="pmw-liste pbi-liste">{andere.map(knopf)}</div> : suche.trim() && liste ? <p className="klein">Nichts gefunden.</p> : null}
      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        {ist ? <button type="button" className="knopf" data-pbileer="" onClick={() => fertig({ leer: true })}>Zurück zur Empfehlung</button> : null}
      </div>
    </div>
  );
}

// Gibt { pm_id, nr, text }, { leer: true } (zurück zur Empfehlung) oder null zurück
export function pmIstWaehlen(z, hoco, ist) {
  return wertFenster(null, (fertig) => <Wahl z={z} hoco={hoco} ist={ist} fertig={fertig} />);
}

// Die Wahl aus dem Pad Mode (PP QS, benutzte Lehren) als Vorschlag fürs Protokoll:
// je Zeile mit Prüfmittel das erste im Pad gewählte Stück mit gleichem Mass.
export async function pmIstAusPad(zeilen, padListe, hoco) {
  const ids = new Set((padListe || []).map((x) => x && x.pm_id).filter(Boolean));
  if (!ids.size) return {};
  const liste = await laden();
  const aus = {};
  for (const z of zeilen || []) {
    if (!hatPruefmittel(z)) continue;
    const p = gleicheMittel(z, liste, hoco).find((x) => ids.has(x.id));
    if (p) aus[z.id] = { pm_id: p.id, nr: p.nr || "", text: pmText(p), pad: true };
  }
  return aus;
}
