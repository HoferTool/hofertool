// =================================================================
//  QMS → MASSNAHMEN (KVP) (seit 1.1045.0)
//  Patrick 3. Dezember 2026: „das ganze soll auch in den qm bereich
//  fliessen, da es ja massnahmen sind und dem ständigen
//  verbesserungsprozess unterliegen“. Alle Massnahmen aus den D5-Punkten
//  der Reklamationen mit ihrem Stand in der Produktion (rk_massnahmen,
//  src/daten/rkMassnahmen.js): offen, zur Kenntnis, behoben, wirksam.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { alleMassnahmen, tabelleFehlt, BEREICH_NAME, STATUS, istHand } from "../../daten/rkMassnahmen.js";
import { RkStatus } from "../../teile/RkMassnahmen.jsx";

const SCHRITT = { reaktiviert: "Wieder aktiviert", kenntnis: "Einrichten: zur Kenntnis", drehen: "Drehen komplett: beachtet", erstteil: "Erstteil", end: "Endkontrolle" };
const FILTER = [["laufend", "Nicht abgeschlossen"], ["wirksam", "Wirksam"], ["alle", "Alle"]];

function letzter(z) {
  const v = (z.verlauf || [])[(z.verlauf || []).length - 1];
  if (!v) return "–";
  const antw = v.schritt === "kenntnis" || v.schritt === "reaktiviert" ? "" : v.ja ? " Ja" : " Nein";
  return (SCHRITT[v.schritt] || v.schritt) + antw + (v.fa_nr ? " · FA " + v.fa_nr : "") + (v.wer ? " · " + v.wer : "")
    + (v.am ? " · " + new Date(v.am).toLocaleDateString("de-CH") : "");
}

// Massnahmen, deren Reklamation gelöscht ist, fallen weg (1.1051.0, Patrick 3. Dezember 2026:
// „testreklamation erfasst und wieder gelöscht. im qms unter KVP massnahmen ist es aber nicht
// gelöscht“). Wer schreiben darf, räumt die Reste gleich ganz weg (auch aus den Artikel-Vorschriften).
async function ohneGeloeschte(l) {
  // von Hand im Artikel ergänzte (1.1058.0) haben keine Reklamation
  const ids = [...new Set(l.map((z) => z.rk_id).filter((x) => x && !istHand({ rk_id: x })))];
  if (!ids.length) return l;
  const r = await alt.zeitlimit(alt.db.from("reklamationen").select("id").in("id", ids), 8000, "Reklamationen");
  if (r.error) return l;
  const da = new Set((r.data || []).map((x) => String(x.id)));
  const weg = ids.filter((id) => !da.has(String(id)));
  if (weg.length && alt.darfSchreiben() && !alt.istExtern()) {
    const { rkAufraeumen } = await import("../erp/vorschriftenRk.js");
    for (const id of weg) await rkAufraeumen(id, l.filter((z) => z.rk_id === id).map((z) => z.hoco_nr));
  }
  return l.filter((z) => !z.rk_id || istHand(z) || da.has(String(z.rk_id)));
}

export default function KvpMassnahmen() {
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const [filter, setFilter] = useState("laufend");
  const [n, setN] = useState(0);
  // Wieder aktivieren (Patrick 3. Dezember 2026: „kann ich einen fertigungshinweis, welcher auf
  // dem pad mode abgehakt wurde, wieder reaktivieren, damit er wieder kommt?“): Stand wieder offen,
  // dann blinkt er beim nächsten Einrichten (bzw. sofort, solange der Auftrag läuft) wieder
  const aktivieren = async (z) => {
    const ok = await alt.nachfragen({ titel: "Massnahme wieder aktivieren", text: "„" + z.text + "“ für " + z.hoco_nr
      + " wieder auf offen setzen? Sie kommt dann im Pad wieder als neue Massnahme und wird bei Erstteil und Endkontrolle erneut abgefragt.",
      bestaetigen: "Wieder aktivieren" });
    if (!ok) return;
    const verlauf = [...(z.verlauf || []), { schritt: "reaktiviert", ja: true, wer: (alt.meinName && alt.meinName()) || "", am: new Date().toISOString() }];
    const r = await alt.db.from("rk_massnahmen").update({ status: "offen", verlauf }).eq("id", z.id);
    if (r.error) { alt.meldung("Nicht gespeichert: " + r.error.message, "fehler"); return; }
    alt.meldung("Massnahme wieder aktiviert.", "gut");
    setN((x) => x + 1);
  };
  // Zeile antippen öffnet die Reklamation (1.1051.0, Patrick 3. Dezember 2026: „ich kann die
  // massnahmen aus reklamation im qms nicht öffnen“)
  const oeffnen = async (z) => {
    if (istHand(z)) { alt.meldung("Diese Vorgabe wurde im Artikel " + z.hoco_nr + " von Hand ergänzt (ERP → Artikel → Vorschriften).", "warn"); return; }
    try {
      const r = await alt.zeitlimit(alt.db.from("reklamationen").select("*").eq("id", z.rk_id).limit(1), 8000, "Reklamation");
      if (r.error) throw r.error;
      const rk = (r.data || [])[0];
      if (!rk) { alt.meldung("Die Reklamation " + (z.rk_nr || "") + " gibt es nicht mehr.", "warn"); return; }
      const m = await import("../qs/Reklamationen.jsx");
      m.reklamationOeffnen(rk, () => setN((x) => x + 1), {}, [rk]);
    } catch (f) { alt.meldung("Reklamation nicht geöffnet: " + String((f && f.message) || f), "fehler"); }
  };
  useEffect(() => {
    let weg = false;
    alleMassnahmen().then(ohneGeloeschte).then((l) => { if (!weg) setListe(l); }, (e) => { if (!weg) { setListe([]); setFehler(tabelleFehlt(e)
      ? "Es fehlt noch die Tabelle aus sql/rk-massnahmen.sql in der Datenbank." : String((e && e.message) || e)); } });
    return () => { weg = true; };
  }, [n]);
  if (liste === null) return <div className="laedt">Wird geladen …</div>;
  const zahl = (s) => liste.filter((z) => z.status === s).length;
  const zeigen = liste.filter((z) => filter === "alle" || (filter === "wirksam" ? z.status === "wirksam" : z.status !== "wirksam"));
  return (
    <div className="karte qma-kvp" data-qma-kvp="">
      <h2>Massnahmen aus Reklamationen und neue Vorgaben</h2>
      <p className="klein">D5-Abstellmassnahmen fliessen in die Vorschriften des Artikels. Beim nächsten FA: Einrichten zur Kenntnis,
        Erstteilprüfung „Fehler behoben?“, Endkontrolle „über die gesamte Menge wirksam?“. Erst dann ist die Massnahme abgeschlossen.
        Gleich laufen Punkte, die im Artikel unter Vorschriften von Hand neu ergänzt werden.</p>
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
          <thead><tr><th>HOCO Nr.</th><th>Reklamation</th><th>Bereich</th><th>Massnahme</th><th>Stand</th><th>Zuletzt</th><th></th></tr></thead>
          <tbody>{zeigen.map((z) => (
            <tr key={z.id} data-kvp-zeile={z.status} className="qma-kvp__zeile" title={istHand(z) ? "Im Artikel ergänzt" : "Reklamation öffnen"}
              onClick={(e) => { if (!e.target.closest("button")) oeffnen(z); }}>
              <td>{z.hoco_nr}</td><td><button type="button" className="linkknopf" data-kvp-rk={z.rk_id} onClick={() => oeffnen(z)}>{istHand(z) ? "im Artikel ergänzt" : z.rk_nr || "öffnen"}</button></td><td>{BEREICH_NAME[z.bereich] || z.bereich}</td>
              <td>{z.text}</td><td><RkStatus p={{ rk_id: z.rk_id, status: z.status }} /></td><td className="klein">{letzter(z)}</td>
              <td>{z.status !== "offen" && alt.darfSchreiben() && !alt.istExtern()
                ? <button type="button" className="knopf knopf--klein" data-kvp-aktivieren={z.id} onClick={() => aktivieren(z)}>Wieder aktivieren</button> : null}</td>
            </tr>))}</tbody>
        </table></div>)}
    </div>
  );
}
