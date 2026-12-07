// =================================================================
//  WERKZEUGE ÜBERNEHMEN: Liste zum Ankreuzen
//  Beim Übernehmen von einem anderen Typ (z. B. SB-20 → SW-20) stehen
//  alle Werkzeuge des anderen Blatts in einer Liste mit Häkchen und dem
//  vorgeschlagenen Platz (Wunsch Patrick 7. Dezember 2026: „Wz blatt von
//  sb auf sw übernehmen mit liste und kreuzen“). Ohne passenden Platz ist
//  ein Werkzeug nicht angekreuzt. Zwei Werkzeuge auf denselben Platz geht
//  nicht, die Zeilen werden rot und „Übernehmen“ bleibt aus.
// =================================================================
import { useState } from "react";
import { wertFenster } from "../teile/Dialoge.jsx";
import { platzName } from "./vorlagen.js";
import { ART_TEXT, platzArt, zielPlaetze } from "./platzZuordnen.js";

const ohneHtml = (t) => String(t || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
const beschrieb = (p) => [p.taetigkeit, p.mass, p.bezeichnung || p.werkzeug, p.hersteller]
  .map(ohneHtml).filter(Boolean).join(" · ");

function Wahl({ quellName, zielName, quellVorlage, zielVorlage, liste, vorschlag, bisher, fertig }) {
  const ziele = zielPlaetze(zielVorlage);
  const [an, setAn] = useState(() => new Set(liste.filter(([k]) => vorschlag[k]).map(([k]) => k)));
  // Steht schon ein Blatt da, ersetzt das Übernehmen wie bisher alle
  // Werkzeuge (1.1006.0); abgewählt bleiben die übrigen stehen
  const hatBisher = Object.keys(bisher).length > 0;
  const [ersetzen, setErsetzen] = useState(true);
  const [ziel, setZiel] = useState(() => Object.assign({}, vorschlag));
  const umschalten = (k) => setAn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const alle = (ja) => setAn(ja ? new Set(liste.filter(([k]) => ziel[k]).map(([k]) => k)) : new Set());
  const gewaehlt = liste.filter(([k]) => an.has(k) && ziel[k]);
  const zaehl = {};
  gewaehlt.forEach(([k]) => { zaehl[ziel[k]] = (zaehl[ziel[k]] || 0) + 1; });
  const doppelt = (k) => an.has(k) && ziel[k] && zaehl[ziel[k]] > 1;
  const fehler = gewaehlt.some(([k]) => doppelt(k));
  const artText = (v, k) => { const a = platzArt(v, k); return a ? ART_TEXT[a] : ""; };
  const uebernehmen = () => {
    const aus = {};
    gewaehlt.forEach(([k]) => { aus[k] = ziel[k]; });
    fertig({ zuordnung: aus, ersetzen: hatBisher && ersetzen });
  };
  return (
    <div className="dialog eb-pw" role="dialog" aria-modal="true" data-eb-platzwahl="">
      <h2>Werkzeuge übernehmen</h2>
      <p className="dialog__text">Von {quellName} auf {zielName}: ankreuzen, was mitkommt, und den Platz prüfen.
        Die Plätze sind ein Vorschlag nach Art des Werkzeugs.</p>
      <div className="eb-pw-alle">
        <button type="button" className="knopf knopf--klein" data-eb-pw-alle="" onClick={() => alle(true)}>Alle ankreuzen</button>
        <button type="button" className="knopf knopf--klein" data-eb-pw-keine="" onClick={() => alle(false)}>Keine</button>
      </div>
      <div className="eb-pw-liste">
        {liste.map(([k, p]) => {
          const belegt = ziel[k] && bisher[ziel[k]] && !ersetzen;
          return (
            <div key={k} className={"eb-pw-zeile" + (an.has(k) ? " eb-pw-zeile--an" : "") + (doppelt(k) ? " eb-pw-zeile--doppelt" : "")} data-eb-pw={k}>
              <label className="eb-pw-links"><input type="checkbox" checked={an.has(k)} disabled={!ziel[k]} onChange={() => umschalten(k)} data-eb-pw-haken={k} />
              <span className="eb-pw-von"><b>{platzName(k) || "Feld"}</b><small>{artText(quellVorlage, k)}</small></span>
              <span className="eb-pw-was">{beschrieb(p) || "Werkzeug"}</span></label>
              <span className="eb-pw-pfeil">→</span>
              <span className="eb-pw-nach">
                <select value={ziel[k] || ""} data-eb-pw-ziel={k}
                  onChange={(e) => { const w = e.target.value; setZiel((z) => Object.assign({}, z, { [k]: w }));
                    setAn((s) => { const n = new Set(s); if (w) n.add(k); else n.delete(k); return n; }); }}>
                  <option value="">nicht übernehmen</option>
                  {ziele.map((z) => <option key={z} value={z}>{platzName(z)}{artText(zielVorlage, z) ? " · " + artText(zielVorlage, z) : ""}</option>)}
                </select>
                {doppelt(k) ? <small className="eb-pw-hinweis">Platz doppelt</small>
                  : belegt && an.has(k) ? <small className="eb-pw-hinweis eb-pw-hinweis--still">ersetzt Werkzeug</small> : null}
              </span>
            </div>
          );
        })}
      </div>
      {hatBisher ? <label className="eb-pw-ersetzen"><input type="checkbox" checked={ersetzen} data-eb-pw-ersetzen=""
        onChange={(e) => setErsetzen(e.target.checked)} /> Bisherige Werkzeuge dieses Blatts entfernen</label> : null}
      <p className="klein">{gewaehlt.length} von {liste.length} Werkzeugen angekreuzt</p>
      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        <button type="button" className="knopf knopf--haupt" data-eb-pw-ok="" disabled={fehler || !gewaehlt.length} onClick={uebernehmen}>Übernehmen</button>
      </div>
    </div>
  );
}

// → { zuordnung: {quellPlatz: zielPlatz} der angekreuzten Werkzeuge, ersetzen }
//   oder null bei Abbruch
export function platzWahl(o) {
  return wertFenster(null, (fertig) => <Wahl {...o} fertig={fertig} />);
}
