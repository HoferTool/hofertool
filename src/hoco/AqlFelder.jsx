// AQL und Prüfniveau zum Eintippen (seit 1.981.0, Wunsch Patrick 30. November 2026:
// „man soll es eingeben können statt auswählen“), in den Stammdaten, in
// QS → Prüfmasse und im AQL-Protokoll gleich. Vorschläge kommen aus der Liste
// der Norm; ein Wert dazwischen zeigt, mit welcher Stufe gerechnet wird.
// Das Prüfniveau ist seit 1.1093.0 kein Feld mehr (Patrick 6. Dezember 2026:
// „Prüfniveau brauchts nicht“); gerechnet wird immer mit Niveau II.
import { AQL_WERTE, aqlZahl, aqlStufe } from "../daten/pruefbericht.js";

export default function AqlFelder({ aql, niveau, schreibt, setzen, vorgabe = false, onBlur }) {
  const a = aqlZahl(aql), st = aqlStufe(aql);
  return (
    <>
      <label>AQL
        <input className="aql-eingabe" data-aqleingabe inputMode="decimal" list="aql-werte" value={aql ?? ""} disabled={!schreibt}
          placeholder={vorgabe ? "0.65 (Vorgabe)" : "z. B. 0.65"} onBlur={onBlur}
          onChange={(e) => setzen("aql", e.target.value.replace(/[^0-9.,]/g, ""))} />
        <datalist id="aql-werte">{AQL_WERTE.map((x) => <option key={x} value={String(x)} />)}</datalist>
        {String(aql ?? "").trim() && a == null ? <small className="pb-rot">keine Zahl</small>
          : a != null && st !== a ? <small className="klein" data-aqlstufe>gerechnet mit {st}</small> : null}
      </label>
    </>
  );
}
