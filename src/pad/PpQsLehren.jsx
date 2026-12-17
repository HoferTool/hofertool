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
import { useEffect, useMemo, useRef, useState } from "react";
import { alt } from "../bruecke.jsx";
import { wertFenster } from "../teile/Dialoge.jsx";
import { pruefmittelAlleLaden } from "../daten/pruefbericht.js";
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
    else ziel.set(k, { pm, stift: z.pm_art === "stift" || /stift/i.test(pm), nr: z.pm_nr || "", pmIds: [z.pm_id, ...(z.pm_ids || [])].filter(Boolean), nrn: z.nr ? [z.nr] : [], soll: z.soll ? [z.soll] : [] });
  }
  return { wichtig: [...wichtig.values()], andere: [...andere.values()] };
}

const zeitKurz = (iso) => { const d = new Date(iso); return d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" }) + " " + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }); };

export const lehrenText = (l) => (l || []).map((x) => x.text + (x.nr && !String(x.text).includes(x.nr) ? " (" + x.nr + ")" : "")).join(" · ");

const passt = (p, s) => !s || s.toLowerCase().split(/\s+/).every((w) => ((p.nr || "") + " " + pmText(p) + " " + (p.typ || "")).toLowerCase().includes(w));

// Seit 1.1171.0 (Patrick 10. Dezember 2026: „es soll von selber vorschlagen welches
// Prüfmittel (ausser bei Prüfstifte, die sollen einfach stehen), wenn nicht passt drückt
// man drauf und es soll gleich alle mit gleicher Toleranz und Nennmass anzeigen und wenn
// dort auch nicht aufgelistet soll man Nr. eingeben können, beides gleich im selben Feld“,
// „mach das Feld breiter“): je Vorgabe steht schon ein Vorschlag; antippen klappt darunter
// eine Wahl auf: oben ein Feld für Nr. oder Suchtext, darunter alle Stücke mit gleichem
// Mass bzw. beim Tippen die Treffer aus der ganzen Prüfmittelverwaltung oder der getippte
// Text als freie Angabe. Prüfstifte stehen nur da.
const eintrag = (p, zu) => ({ text: pmText(p), pm_id: p.id, nr: p.nr || "", ...(zu ? { zu } : {}) });
const zeile = (p) => (p.nr ? p.nr + " · " : "") + pmText(p);

// Aufgeklappte Wahl: gleiche Masse, Nr. eintippen oder suchen, frei übernehmen
function Wahl({ gleich, liste, empfohlen, jetzt, nehmen, zu, weg }) {
  const [s, setS] = useState("");
  const t = s.trim();
  const treffer = useMemo(() => {
    if (!t || !liste) return [];
    const genau = liste.filter((p) => p.status !== "weg" && String(p.nr || "").toLowerCase() === t.toLowerCase());
    const rest = liste.filter((p) => p.status !== "weg" && !genau.includes(p) && passt(p, t));
    return [...genau, ...rest].slice(0, 80);
  }, [t, liste]);
  const zeigen = t ? treffer : gleich;
  return (
    <div className="ppl-wahl" data-pplwahl="">
      <input autoFocus className="pmw-suche ppl-wahl__feld" placeholder="Nr. eingeben oder suchen (z. B. 04.8892 oder GLD 6 H7)" value={s} data-pplwahlfeld=""
        onChange={(e) => setS(e.target.value)}
        onKeyDown={(e) => {
          // Escape: zuerst das Feld leeren, dann die Wahl zuklappen, erst danach schliesst das Fenster
          if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (s) setS(""); else weg(); }
          if (e.key === "Enter" && t) { e.preventDefault(); nehmen(treffer.length ? eintrag(treffer[0], zu) : { text: t, pm_id: null, nr: "", ...(zu ? { zu } : {}) }); }
        }} />
      <small className="klein ppl-wahl__was">{t ? "Treffer in der Prüfmittelverwaltung" : "Alle mit gleichem Nennmass und gleicher Toleranz"}</small>
      <div className="pmw-liste ppl-wahl__liste">
        {!liste ? <p className="klein">Prüfmittel werden gelesen …</p> : null}
        {liste && zeigen.map((p) => (
          <button key={p.id} type="button" className={"pmw-zeile ppl-wahl__zeile" + (jetzt && jetzt.pm_id === p.id ? " pmw-zeile--an" : "")}
            data-pplwahlid={p.nr || p.id} onClick={() => nehmen(eintrag(p, zu))}>
            <span>{jetzt && jetzt.pm_id === p.id ? "✓ " : ""}{zeile(p)}{p.status === "gesperrt" ? " (gesperrt)" : ""}</span>
            {empfohlen(p) ? <small className="pmw-vorschlag">empfohlen</small> : null}
          </button>))}
        {liste && !zeigen.length && !t ? <p className="klein">Keine mit gleichem Mass gefunden. Oben Nr. eingeben.</p> : null}
        {liste && t ? <button type="button" className="pmw-zeile ppl-wahl__frei" data-pplwahlfrei="" onClick={() => nehmen({ text: t, pm_id: null, nr: "", ...(zu ? { zu } : {}) })}>
          <span>„{t}“ so übernehmen</span><small className="klein">nicht in der Verwaltung</small></button> : null}
      </div>
    </div>
  );
}

function Fenster({ hoco, vorgaben, alt0, mitProtokoll, prodVisum, qs, fertig, speichern }) {
  const [liste, setListe] = useState(null);
  useEffect(() => { let weg = false; laden().then((l) => { if (!weg) setListe(l); }); return () => { weg = true; }; }, []);
  const lehren = vorgaben.wichtig.filter((v) => !v.stift);
  const stifte = vorgaben.wichtig.filter((v) => v.stift);
  // Alle Stücke mit gleichem Nennmass und gleicher Toleranz je Vorgabe
  const stuecke = useMemo(() => !liste ? [] : lehren.map((v) =>
    gleicheMittel({ pm: v.pm, soll: v.soll[0] || "", pm_id: v.pmIds[0] || null, pm_nr: v.nr }, liste, hoco)), [liste, vorgaben]);
  // Empfohlen: die Nr. oder das Mittel aus dem Bericht
  // (auch wenn die Nr. nur im Hinweistext steht: „nur GLD Nr. 4711 verwenden“)
  const istEmpf = (v) => (p) => v.pmIds.includes(p.id) || (!!p.nr && (String(v.nr || "").split(/\s*,\s*/).includes(String(p.nr))
    || (String(p.nr).length >= 3 && new RegExp("(^|[^\\w.])" + String(p.nr).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])").test(v.pm))));
  // Gemerkte Wahl je Vorgabe (vom letzten Speichern), sonst später der Vorschlag
  const [wahl, setWahl] = useState(() => lehren.map((v) => (alt0 || []).find((x) => x.zu === v.pm) || null));
  const [extra, setExtra] = useState(() => (alt0 || []).filter((x) => !x.zu || !lehren.some((v) => v.pm === x.zu)).filter((x) => !stifte.some((v) => v.pm === x.text)));
  const [offen, setOffen] = useState(-1);
  // Alte Angaben ohne Zuordnung (vor 1.1171.0) über die Stücke zuordnen
  useEffect(() => {
    if (!liste) return;
    setWahl((w) => w.map((x, i) => {
      if (x) return x;
      const ids = new Set((stuecke[i] || []).map((p) => p.id));
      const alt1 = extra.find((e) => e.pm_id && ids.has(e.pm_id));
      if (alt1) return { ...alt1, zu: lehren[i].pm };
      // Vorschlag: empfohlenes Stück, sonst das erste nicht gesperrte mit gleichem Mass
      const st = stuecke[i] || [];
      const p = st.find((q) => istEmpf(lehren[i])(q) && q.status !== "gesperrt") || st.find((q) => q.status !== "gesperrt");
      return p ? { ...eintrag(p, lehren[i].pm), vorschlag: true } : null;
    }));
    setExtra((e) => e.filter((x) => !x.pm_id || !stuecke.some((st) => st.some((p) => p.id === x.pm_id))));
  }, [liste]);
  const nehmen = (i) => (x) => { setWahl((w) => w.map((y, k) => (k === i ? x : y))); setOffen(-1); };
  const jetzt = () => [
    ...wahl.filter(Boolean).map(({ vorschlag, ...x }) => x),
    ...stifte.map((v) => ({ text: v.pm + (v.soll.length ? " " + v.soll.join(" / ") : ""), pm_id: null, nr: v.nr || "", zu: v.pm })),
    ...extra];
  const ergebnis = (was) => fertig({ was, liste: jetzt() });
  // Speichern von selbst (seit 1.1300.0, Patrick 17. Dezember 2026: „Speichern
  // automatisch“, statt Knopf Speichern): jede Änderung kurz nach dem Tippen,
  // spätestens beim Schliessen (✕, Escape oder ein Knopf). Erst wenn die
  // Prüfmittel gelesen sind, damit die Vorschläge schon drin stehen.
  const stand = useRef(null);
  stand.current = liste ? jetzt() : null;
  useEffect(() => {
    if (!liste || !speichern) return undefined;
    const t = setTimeout(() => speichern(stand.current), 700);
    return () => clearTimeout(t);
  }, [liste, wahl, extra]);
  useEffect(() => () => { if (stand.current && speichern) speichern(stand.current); }, []);
  return (
    <div className="dialog pmw ppl" data-pplehren="">
      {/* ✕ oben links statt Knopf Abbrechen (seit 1.1300.0, Patrick 17. Dezember 2026) */}
      <div className="ppl-kopf">
        <button type="button" className="dialog__schliessen-inline" title="Schliessen" data-nein="" data-zu="" onClick={() => fertig(null)}>✕</button>
        <h2>PP QS · Prüfmittel {hoco}</h2>
      </div>
      <div className={"ppl-vorgabe" + (vorgaben.wichtig.length ? " ppl-vorgabe--an" : "")} data-pplvorgabe="">
        <b>{vorgaben.wichtig.length ? "⚠ Vorgabe aus dem Prüfbericht" : "Hinweis aus dem Prüfbericht"}</b>
        {lehren.length ? <p className="klein">Vorschlag passt nicht? Antippen: alle mit gleichem Mass, oder Nr. eingeben.</p> : null}
        {!vorgaben.wichtig.length ? <p className="klein">Im Prüfbericht ist keine bestimmte Lehre vorgeschrieben.</p> : null}
        <ul className="ppl-reihen">
          {lehren.map((v, i) => (
            <li key={"l" + i} className="ppl-reihe" data-pplreihe={i}>
              <div className="ppl-reihe__vorgabe">
                <span className="ppl-pm">{v.pm}</span>{v.nr ? <span className="ppl-nr"> · Nr. {v.nr}</span> : null}
                {v.nrn.length || v.soll.length ? <small> · {v.nrn.length ? "Mass " + v.nrn.join(", ") : ""}{v.nrn.length && v.soll.length ? ": " : ""}{v.soll.join(" / ")}</small> : null}
              </div>
              <button type="button" className={"ppl-reihe__wahl" + (wahl[i] ? "" : " ppl-reihe__wahl--leer") + (offen === i ? " ppl-reihe__wahl--offen" : "")}
                data-pplreihewahl={i} onClick={() => setOffen(offen === i ? -1 : i)}>
                <span>{wahl[i] ? (wahl[i].nr && !wahl[i].text.includes(wahl[i].nr) ? wahl[i].nr + " · " : "") + wahl[i].text : !liste ? "Prüfmittel werden gelesen …" : "– wählen –"}</span>
                <small>{wahl[i] && wahl[i].vorschlag ? "Vorschlag" : wahl[i] && !wahl[i].pm_id ? "frei" : ""} {offen === i ? "▴" : "▾"}</small>
              </button>
              {offen === i ? <Wahl gleich={stuecke[i] || []} liste={liste} empfohlen={istEmpf(v)} jetzt={wahl[i]} nehmen={nehmen(i)} zu={v.pm} weg={() => setOffen(-1)} /> : null}
            </li>))}
          {stifte.map((v, i) => (
            <li key={"s" + i} className="ppl-reihe ppl-reihe--stift" data-pplstift={i}>
              <div className="ppl-reihe__vorgabe"><span className="ppl-pm">{v.pm}</span>{v.nr ? <span className="ppl-nr"> · Nr. {v.nr}</span> : null}
                {v.nrn.length || v.soll.length ? <small> · {v.nrn.length ? "Mass " + v.nrn.join(", ") : ""}{v.nrn.length && v.soll.length ? ": " : ""}{v.soll.join(" / ")}</small> : null}</div>
            </li>))}
        </ul>
        {vorgaben.andere.length ? <p className="klein">Weitere Hinweise: {vorgaben.andere.map((v) => v.pm).join(" · ")}</p> : null}
      </div>

      {extra.length ? <ul className="ppl-gewaehlt" data-pplgewaehlt="">{extra.map((x, i) => (
        <li key={i}><span>{x.text}{x.nr && !x.text.includes(x.nr) ? " · Nr. " + x.nr : ""}{x.pm_id ? "" : <small> (frei)</small>}</span>
          <button type="button" className="knopf knopf--klein knopf--still" title="Entfernen" data-pplweg={i}
            onClick={() => setExtra((g) => g.filter((_, k) => k !== i))}>✕</button></li>))}</ul> : null}
      <button type="button" className={"knopf knopf--klein ppl-weiteres" + (offen === -2 ? " ppl-reihe__wahl--offen" : "")} data-pplweiteres=""
        onClick={() => setOffen(offen === -2 ? -1 : -2)}>+ Weiteres Prüfmittel</button>
      {offen === -2 ? <Wahl gleich={[]} liste={liste} empfohlen={() => false} jetzt={null}
        nehmen={(x) => { setExtra((g) => [...g, x]); setOffen(-1); }} weg={() => setOffen(-1)} /> : null}

      {/* Stand der Bestätigungen (seit 1.1237.0): Produktion „✓ Ausgefüllt“, danach die QS */}
      {prodVisum || qs ? <p className="ppl-stand klein" data-pplstand="">
        {prodVisum ? <>Ausgefüllt: <b>{prodVisum}</b></> : "Noch nicht ausgefüllt"}
        {qs ? <> · QS geprüft: <b>{qs.visum}</b>{qs.am ? " am " + zeitKurz(qs.am) : ""}</> : null}</p> : null}

      <div className="dialog__knoepfe">
        {mitProtokoll ? <button type="button" className="knopf" data-ppldruck="" onClick={() => ergebnis("drucken")}>🖨 Protokoll</button> : null}
        <button type="button" className="knopf knopf--haupt" data-pplfertig="" title="Das von Hand ausgefüllte Protokoll mit Visum bestätigen" onClick={() => ergebnis("fertig")}>✓ Ausgefüllt</button>
        {/* „✓ QS geprüft“ (1.1237.0) ist seit 1.1300.0 wieder weg (Patrick 17. Dezember 2026: „Qs geprüft weg“);
            ein früheres QS-Visum steht weiter oben im Stand und auf der Kachel */}
      </div>
    </div>
  );
}

// Öffnet das Fenster; gibt { was: "drucken" | "fertig", liste } oder null zurück.
// speichern(liste) ruft das Fenster selbst bei jeder Änderung und beim Schliessen.
export function lehrenWaehlen({ hoco, zeilen, alt0, mitProtokoll, prodVisum, qs, speichern }) {
  const vorgaben = lehrenVorgaben(zeilen);
  return wertFenster(null, (fertig) => <Fenster hoco={hoco} vorgaben={vorgaben} alt0={alt0} mitProtokoll={mitProtokoll} prodVisum={prodVisum} qs={qs} fertig={fertig} speichern={speichern} />);
}

// Merkt die Liste beim Auftrag, ohne die übrigen Werte der PP QS anzutasten
export async function lehrenSpeichern(j, liste, vorher) {
  const { prodSpeichern } = await import("../daten/prodSelbst.js");
  const p = alt.profil || {};
  const werte = { ...((vorher && vorher.werte) || {}), _lehren: { liste, am: new Date().toISOString(), von: p.full_name || p.initialen || "" } };
  return prodSpeichern(j, { werte });
}
