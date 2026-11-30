// AQL und Prüfniveau zum Eintippen (seit 1.981.0, Wunsch Patrick 30. November 2026:
// „man soll es eingeben können statt auswählen“), in den Stammdaten, in
// QS → Prüfmasse und im AQL-Protokoll gleich. Vorschläge kommen aus der Liste
// der Norm; ein Wert dazwischen zeigt, mit welcher Stufe gerechnet wird.
import { AQL_WERTE, aqlZahl, aqlStufe, niveauNorm } from "../daten/pruefbericht.js";

export default function AqlFelder({ aql, niveau, schreibt, setzen, vorgabe = false, onBlur }) {
  const a = aqlZahl(aql), st = aqlStufe(aql);
  const nvOk = !String(niveau ?? "").trim() || niveauNorm(niveau);
  return (
    <>
      <label>AQL
        <input className="aql-eingabe" data-aqleingabe inputMode="decimal" list="aql-werte" value={aql ?? ""} disabled={!schreibt}
          placeholder={vorgabe ? "1.0 (Vorgabe)" : "z. B. 1.0"} onBlur={onBlur}
          onChange={(e) => setzen("aql", e.target.value.replace(/[^0-9.,]/g, ""))} />
        <datalist id="aql-werte">{AQL_WERTE.map((x) => <option key={x} value={String(x)} />)}</datalist>
        {String(aql ?? "").trim() && a == null ? <small className="pb-rot">keine Zahl</small>
          : a != null && st !== a ? <small className="klein" data-aqlstufe>gerechnet mit {st}</small> : null}
      </label>
      <label>Prüfniveau
        <input className="aql-eingabe" data-niveaueingabe list="niveau-werte" value={niveau ?? ""} disabled={!schreibt}
          placeholder={vorgabe ? "II (Vorgabe)" : "I, II oder III"} onBlur={onBlur}
          onChange={(e) => setzen("niveau", e.target.value.toUpperCase().slice(0, 3))} />
        <datalist id="niveau-werte"><option value="I" /><option value="II" /><option value="III" /></datalist>
        {!nvOk ? <small className="pb-rot">nur I, II oder III</small> : null}
      </label>
    </>
  );
}
