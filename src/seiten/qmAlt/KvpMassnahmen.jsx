// =================================================================
//  QMS → MASSNAHMEN (KVP) (seit 1.1043.0)
//  Patrick 3. Dezember 2026: „das ganze soll auch in den qm bereich
//  fliessen, da es ja massnahmen sind und dem ständigen
//  verbesserungsprozess unterliegen“. Alle Massnahmen aus den D5-Punkten
//  der Reklamationen mit ihrem Stand in der Produktion (rk_massnahmen,
//  src/daten/rkMassnahmen.js): offen, zur Kenntnis, behoben, wirksam.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { alleMassnahmen, tabelleFehlt, BEREICH_NAME, STATUS } from "../../daten/rkMassnahmen.js";
import { RkStatus } from "../../teile/RkMassnahmen.jsx";

const SCHRITT = { kenntnis: "Einrichten: zur Kenntnis", drehen: "Drehen komplett: beachtet", erstteil: "Erstteil", end: "Endkontrolle" };
const FILTER = [["laufend", "Nicht abgeschlossen"], ["wirksam", "Wirksam"], ["alle", "Alle"]];

function letzter(z) {
  const v = (z.verlauf || [])[(z.verlauf || []).length - 1];
  if (!v) return "–";
  const antw = v.schritt === "kenntnis" ? "" : v.ja ? " Ja" : " Nein";
  return (SCHRITT[v.schritt] || v.schritt) + antw + (v.fa_nr ? " · FA " + v.fa_nr : "") + (v.wer ? " · " + v.wer : "")
    + (v.am ? " · " + new Date(v.am).toLocaleDateString("de-CH") : "");
}

export default function KvpMassnahmen() {
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const [filter, setFilter] = useState("laufend");
  useEffect(() => {
    let weg = false;
    alleMassnahmen().then((l) => { if (!weg) setListe(l); }, (e) => { if (!weg) { setListe([]); setFehler(tabelleFehlt(e)
      ? "Es fehlt noch die Tabelle aus sql/rk-massnahmen.sql in der Datenbank." : String((e && e.message) || e)); } });
    return () => { weg = true; };
  }, []);
  if (liste === null) return <div className="laedt">Wird geladen …</div>;
  const zahl = (s) => liste.filter((z) => z.status === s).length;
  const zeigen = liste.filter((z) => filter === "alle" || (filter === "wirksam" ? z.status === "wirksam" : z.status !== "wirksam"));
  return (
    <div className="karte qma-kvp" data-qma-kvp="">
      <h2>Massnahmen aus Reklamationen</h2>
      <p className="klein">D5-Abstellmassnahmen fliessen in die Vorschriften des Artikels. Beim nächsten FA: Einrichten zur Kenntnis,
        Erstteilprüfung „Fehler behoben?“, Endkontrolle „über die gesamte Menge wirksam?“. Erst dann ist die Massnahme abgeschlossen.</p>
      {fehler ? <p className="karte--fehler">{fehler}</p> : null}
      <div className="qma-kvp__zahlen">
        {Object.keys(STATUS).map((s) => <span key={s} className={"rkm-st " + STATUS[s].klasse}>{STATUS[s].text}: {zahl(s)}</span>)}
      </div>
      <div className="qma-kvp__filter">
        {FILTER.map(([id, n]) => <button key={id} type="button" className={"knopf knopf--klein" + (filter === id ? " knopf--haupt" : "")}
          data-kvp-filter={id} onClick={() => setFilter(id)}>{n}</button>)}
      </div>
      {!zeigen.length ? <p className="klein">Keine Massnahmen.</p> : (
        <div className="tabelle-rahmen"><table className="tabelle qma-kvp__tabelle">
          <thead><tr><th>HOCO Nr.</th><th>Reklamation</th><th>Bereich</th><th>Massnahme</th><th>Stand</th><th>Zuletzt</th></tr></thead>
          <tbody>{zeigen.map((z) => (
            <tr key={z.id} data-kvp-zeile={z.status}>
              <td>{z.hoco_nr}</td><td>{z.rk_nr || "–"}</td><td>{BEREICH_NAME[z.bereich] || z.bereich}</td>
              <td>{z.text}</td><td><RkStatus p={{ rk_id: z.rk_id, status: z.status }} /></td><td className="klein">{letzter(z)}</td>
            </tr>))}</tbody>
        </table></div>)}
    </div>
  );
}
