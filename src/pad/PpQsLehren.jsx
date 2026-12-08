// =================================================================
//  PAD MODE: PP QS · WELCHE LEHRE WURDE BENUTZT?
//  (seit 1.1105.0, Wunsch Patrick 7. Dezember 2026: „bei diesem Button soll
//  man angeben können, welchen GLD man genommen hat oder welche Lehre (also
//  Prüfstifte sind ja nicht in der Verwaltung, aber werden auch aufgelistet),
//  aber man soll nicht gebunden sein an Prüfmittel; man soll den Hinweis auch
//  lesen können, der im Bericht steht, weil dort manchmal steht, dass man
//  genau den spezifischen GLD oder die Lehre brauchen muss“)
//  Der Tipp auf die Kachel PP QS öffnet dieses Fenster: oben gut sichtbar,
//  was der Prüfbericht (Stammdaten, Spalte Prüfmittel/Hinweis) vorschreibt,
//  darunter die benutzten Lehren: aus der Prüfmittelverwaltung wählen oder
//  frei eintippen. Gespeichert in prod_selbstpruefung.werte._lehren
//  ({ liste: [{ text, pm_id, nr }], am, von }), darum braucht es kein neues
//  SQL; die QS sieht es beim Erstteil-Protokoll (ProdSelbstHinweis.jsx).
// =================================================================
import { useEffect, useMemo, useState } from "react";
import { alt } from "../bruecke.jsx";
import { wertFenster } from "../teile/Dialoge.jsx";
import { pruefmittelAlleLaden, pruefmittelFuer, tolVon } from "../daten/pruefbericht.js";
import { pmText } from "../hoco/PmWahl.jsx";
import { gleicheMittel } from "../seiten/qs/PmIstWahl.jsx";

// Lehren, Grenzlehrdorne (GLD), Prüfstifte, Gewinde- und Rachenlehren
const LEHRE = /lehr|dorn|ring|rachen|kaliber|gld|stift|gewinde/i;

let vorrat = null;
const laden = () => (vorrat = vorrat || pruefmittelAlleLaden().then((l) => { if (!l || !l.length) vorrat = null; return l || []; }, () => { vorrat = null; return []; }));

// Was der Prüfbericht zu Lehren sagt: je Text einmal, mit den Mass-Nummern.
// Masse nach der Produktion (Abschnitt mit „nach“) zählen nicht, Zeilen ohne
// Soll aber schon, weil dort oft nur ein Hinweis steht.
export function lehrenVorgaben(zeilen) {
  const wichtig = new Map(), andere = new Map();
  let nach = false;
  for (const z of zeilen || []) {
    if (!z) continue;
    if (z.abschnitt !== undefined) { nach = !!z.nach; continue; }
    if (nach) continue;
    const pm = String(z.pm || "").trim();
    if (!pm) continue;
    const lehre = z.pm_art === "stift" || LEHRE.test(pm);
    const ziel = lehre ? wichtig : andere;
    const k = pm.toLowerCase() + "|" + (z.pm_nr || "");
    const da = ziel.get(k);
    if (da) { if (z.nr) da.nrn.push(z.nr); if (z.soll && !da.soll.includes(z.soll)) da.soll.push(z.soll); }
    else ziel.set(k, { pm, nr: z.pm_nr || "", pmIds: [z.pm_id, ...(z.pm_ids || [])].filter(Boolean), nrn: z.nr ? [z.nr] : [], soll: z.soll ? [z.soll] : [] });
  }
  return { wichtig: [...wichtig.values()], andere: [...andere.values()] };
}

export const lehrenText = (l) => (l || []).map((x) => x.text + (x.nr && !String(x.text).includes(x.nr) ? " (" + x.nr + ")" : "")).join(" · ");

const passt = (p, s) => !s || s.toLowerCase().split(/\s+/).every((w) => ((p.nr || "") + " " + pmText(p) + " " + (p.typ || "")).toLowerCase().includes(w));

function Fenster({ hoco, vorgaben, alt0, mitProtokoll, fertig }) {
  const [liste, setListe] = useState(null);
  const [gewaehlt, setGewaehlt] = useState(() => (alt0 || []).map((x) => ({ ...x })));
  const [suche, setSuche] = useState("");
  const [frei, setFrei] = useState("");
  useEffect(() => { let weg = false; laden().then((l) => { if (!weg) setListe(l); }); return () => { weg = true; }; }, []);
  // Vom Bericht vorgeschriebene Mittel stehen zuoberst, danach Lehren und Stifte, dann der Rest
  const vorIds = useMemo(() => new Set(vorgaben.wichtig.flatMap((v) => v.pmIds)), [vorgaben]);
  const vorNr = useMemo(() => new Set(vorgaben.wichtig.flatMap((v) => String(v.nr || "").split(/\s*,\s*/)).filter(Boolean)), [vorgaben]);
  // auch wenn die Nr. nur im Hinweistext steht („nur GLD Nr. 4711 verwenden“)
  const vorText = useMemo(() => vorgaben.wichtig.map((v) => v.pm).join(" "), [vorgaben]);
  const istVor = (p) => vorIds.has(p.id) || (p.nr && (vorNr.has(String(p.nr))
    || (String(p.nr).length >= 3 && new RegExp("(^|[^\\w.])" + String(p.nr).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])").test(vorText))));
  // Seit 1.1119.0 (Patrick 7. Dezember 2026): bei GLD und Lehren entscheidet das Mass.
  // Eine Nr. im Bericht ist nur eine Empfehlung; jedes Mittel mit gleichem Mass passt.
  const massIds = useMemo(() => {
    const ids = new Set();
    if (!liste) return ids;
    const aktiv = liste.filter((p) => p.status !== "weg").map((p) => ({ ...p, status: "aktiv" }));
    for (const v of vorgaben.wichtig) for (const soll of v.soll) {
      const t = tolVon({ soll });
      const mass = t && t.min !== null && t.max !== Infinity ? t.min + " / " + t.max : "";
      try { pruefmittelFuer({ name: v.pm, soll, mass }, aktiv).forEach((p) => ids.add(p.id)); } catch (_) { /* keins */ }
    }
    return ids;
  }, [liste, vorgaben]);
  const mittel = useMemo(() => {
    if (!liste) return [];
    const wert = (p) => (istVor(p) ? 100 : 0) + (massIds.has(p.id) ? 60 : 0) + (LEHRE.test((p.typ || "") + " " + (p.bezeichnung || "") + " " + (p.art || "")) ? 10 : 0) - (p.status === "weg" ? 200 : 0);
    return liste.filter((p) => p.status !== "weg" && passt(p, suche))
      .sort((a, b) => wert(b) - wert(a) || String(a.nr || "").localeCompare(String(b.nr || ""), "de", { numeric: true }))
      .slice(0, suche ? 300 : 150);
  }, [liste, suche, massIds]);
  // Je Vorgabe alle Stücke mit gleichem Mass zum Antippen (seit 1.1125.0, Patrick
  // 8. Dezember 2026: „M2-Gewindelehre haben wir mehr als ein Stück … soll man anpassen
  // können, welchen man wirklich hat“). Ein Tipp nimmt dieses Stück statt eines anderen derselben Vorgabe.
  const stuecke = useMemo(() => !liste ? [] : vorgaben.wichtig.map((v) =>
    gleicheMittel({ pm: v.pm, soll: v.soll[0] || "", pm_id: v.pmIds[0] || null, pm_nr: v.nr }, liste, hoco).slice(0, 12)), [liste, vorgaben]);
  const stueckNehmen = (i, p) => setGewaehlt((g) => {
    const andere = new Set(stuecke[i].map((x) => x.id));
    if (g.some((x) => x.pm_id === p.id)) return g.filter((x) => x.pm_id !== p.id);
    return [...g.filter((x) => !andere.has(x.pm_id)), { text: pmText(p), pm_id: p.id, nr: p.nr || "" }];
  });
  const hat = (p) => gewaehlt.some((x) => x.pm_id === p.id);
  const umschalten = (p) => setGewaehlt((g) => hat(p) ? g.filter((x) => x.pm_id !== p.id) : [...g, { text: pmText(p), pm_id: p.id, nr: p.nr || "" }]);
  const freiDazu = () => {
    const t = frei.trim();
    if (!t) return;
    setGewaehlt((g) => [...g, { text: t, pm_id: null, nr: "" }]);
    setFrei("");
  };
  const ergebnis = (was) => fertig({ was, liste: gewaehlt });
  return (
    <div className="dialog pmw ppl" data-pplehren="">
      <h2>PP QS · Lehren {hoco}</h2>
      <div className={"ppl-vorgabe" + (vorgaben.wichtig.length ? " ppl-vorgabe--an" : "")} data-pplvorgabe="">
        <b>{vorgaben.wichtig.length ? "⚠ Vorgabe aus dem Prüfbericht" : "Hinweis aus dem Prüfbericht"}</b>
        {vorgaben.wichtig.some((v) => v.nr) ? <p className="klein" data-pplempfehlung="">Das Mass entscheidet: Eine angegebene Nr. ist eine Empfehlung. Ist sie nicht da, passt jede Lehre mit gleichem Mass.</p> : null}
        {vorgaben.wichtig.length
          ? <ul>{vorgaben.wichtig.map((v, i) => (
              <li key={i}><span className="ppl-pm">{v.pm}</span>{v.nr ? <span className="ppl-nr"> · Nr. {v.nr}</span> : null}
                {v.nrn.length || v.soll.length ? <small> · {v.nrn.length ? "Mass " + v.nrn.join(", ") : ""}{v.nrn.length && v.soll.length ? ": " : ""}{v.soll.join(" / ")}</small> : null}
                {(stuecke[i] || []).length ? <div className="ppl-stuecke" data-pplstuecke={i}><small>Welche hast du?</small>
                  {stuecke[i].map((p) => (
                    <button key={p.id} type="button" className={"knopf knopf--klein ppl-stueck" + (hat(p) ? " ppl-stueck--an" : "")} data-pplstueck={p.nr || p.id}
                      title={pmText(p)} onClick={() => stueckNehmen(i, p)}>{hat(p) ? "✓ " : ""}Nr. {p.nr || "?"}{p.status === "gesperrt" ? " (gesperrt)" : ""}</button>))}
                </div> : null}</li>))}</ul>
          : <p className="klein">Im Prüfbericht ist keine bestimmte Lehre vorgeschrieben.</p>}
        {vorgaben.andere.length ? <p className="klein">Weitere Hinweise: {vorgaben.andere.map((v) => v.pm).join(" · ")}</p> : null}
      </div>

      <h3 className="ppl-titel">Benutzte Lehren / GLD / Prüfstifte</h3>
      {gewaehlt.length
        ? <ul className="ppl-gewaehlt" data-pplgewaehlt="">{gewaehlt.map((x, i) => (
            <li key={i}><span>{x.text}{x.nr && !x.text.includes(x.nr) ? " · Nr. " + x.nr : ""}{x.pm_id ? "" : <small> (frei)</small>}</span>
              <button type="button" className="knopf knopf--klein knopf--still" title="Entfernen" data-pplweg={i}
                onClick={() => setGewaehlt((g) => g.filter((_, k) => k !== i))}>✕</button></li>))}</ul>
        : <p className="klein">Noch nichts angegeben.</p>}

      <div className="ppl-frei">
        <input placeholder="Frei eintippen, z. B. Prüfstift 2.95 oder GLD 6 H7" value={frei} data-pplfrei=""
          onChange={(e) => setFrei(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); freiDazu(); } }} />
        <button type="button" className="knopf" disabled={!frei.trim()} onClick={freiDazu} data-pplfreidazu="">+ Dazu</button>
      </div>

      <input className="pmw-suche" placeholder="Aus der Prüfmittelverwaltung suchen: Nr., Bezeichnung, Mass" value={suche}
        onChange={(e) => setSuche(e.target.value)} data-pplsuche="" />
      <div className="pmw-liste ppl-liste">
        {!liste ? <p className="klein">Prüfmittel werden gelesen …</p>
          : mittel.length ? mittel.map((p) => (
            <label key={p.id} className={"pmw-zeile" + (hat(p) ? " pmw-zeile--an" : "")}>
              <input type="checkbox" checked={hat(p)} onChange={() => umschalten(p)} data-pplid={p.nr || p.id} />
              <span>{(p.nr ? p.nr + " · " : "") + pmText(p)}{p.status === "gesperrt" ? " (gesperrt)" : ""}</span>
              {istVor(p) ? <small className="pmw-vorschlag">empfohlen</small> : massIds.has(p.id) ? <small className="pmw-vorschlag">Mass passt</small> : null}</label>))
          : <p className="klein">Nichts gefunden. Oben frei eintippen.</p>}
      </div>

      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        {mitProtokoll ? <button type="button" className="knopf" data-ppldruck="" onClick={() => ergebnis("drucken")}>🖨 Protokoll</button> : null}
        <button type="button" className="knopf knopf--haupt" data-pplok="" onClick={() => ergebnis("speichern")}>Speichern</button>
      </div>
    </div>
  );
}

// Öffnet das Fenster; gibt { was: "speichern" | "drucken", liste } oder null zurück
export function lehrenWaehlen({ hoco, zeilen, alt0, mitProtokoll }) {
  const vorgaben = lehrenVorgaben(zeilen);
  return wertFenster(null, (fertig) => <Fenster hoco={hoco} vorgaben={vorgaben} alt0={alt0} mitProtokoll={mitProtokoll} fertig={fertig} />);
}

// Merkt die Liste beim Auftrag, ohne die übrigen Werte der PP QS anzutasten
export async function lehrenSpeichern(j, liste, vorher) {
  const { prodSpeichern } = await import("../daten/prodSelbst.js");
  const p = alt.profil || {};
  const werte = { ...((vorher && vorher.werte) || {}), _lehren: { liste, am: new Date().toISOString(), von: p.full_name || p.initialen || "" } };
  return prodSpeichern(j, { werte });
}
