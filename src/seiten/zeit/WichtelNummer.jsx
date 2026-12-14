// =================================================================
//  WICHTELN: die eigene geheime Geschenknummer in HOFERTIME
//  (seit 1.1235.0, Wunsch Patrick 14. Dezember 2026: „im HOFERTIME soll
//  jeder eine Zahl zwischen 1 und 22 zugeteilt bekommen, die er auf sein
//  Geschenk klebt, keinem was sagen; auf den Wichtel-Knopf drücken, dann
//  kommt Info und Zahl“)
//
//  Die Nummer verteilt die Datenbank (sql/wichteln-nummern.sql); man sieht
//  nur die eigene. Das Drehrad im Pausenraum gibt niemandem sein eigenes
//  Geschenk.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";

export function WichtelNummer({ zu }) {
  const [nr, setNr] = useState(undefined);
  const [fehler, setFehler] = useState("");
  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await alt.zeitlimit(Promise.resolve(alt.db.rpc("wichtel_meine_nummer")), 15000, "Wichtel-Nummer");
        if (error) throw error;
        setNr(typeof data === "number" ? data : data == null ? null : Number(Object.values(data)[0] ?? data));
      } catch (e) {
        setFehler(/wichtel_meine_nummer|PGRST|404/i.test(String(e && (e.message || e.code)))
          ? "Die Wichtel-Nummern fehlen noch in der Datenbank." : "Nummer konnte nicht geladen werden: " + alt.fehlertext(e));
      }
    })();
  }, []);
  // Escape schliesst nur dieses Fenster
  useEffect(() => {
    const taste = (e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); zu(); } };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, [zu]);
  return (
    <div className="wn-huelle" id="ze-wichtel" onClick={zu}>
      <div className="wn-karte" onClick={(e) => e.stopPropagation()}>
        <div className="wn-titel">🎁 Hofer-Wichteln</div>
        {fehler ? <p>{fehler}</p>
          : nr === undefined ? <p>Deine Nummer wird geholt …</p>
          : nr === null ? <p>Für dein Konto gibt es keine Wichtel-Nummer (nur Personen mit HOFERTIME-Zeiterfassung).</p>
          : <>
            <div className="wn-klein">Deine geheime Geschenknummer</div>
            <div className="wn-nr" id="ze-wichtel-nr">{nr}</div>
            <ol className="wn-liste">
              <li>Schreib die Nummer <b>{nr}</b> auf einen <b>gelben Post-it-Zettel</b> und kleb ihn auf dein Geschenk.</li>
              <li>Stell das Geschenk <b>bis Freitagmittag</b> auf den Tisch vor dem Eingang zum Wintergarten, sobald der Tisch dort steht. Am besten so, dass dich nicht viele dabei sehen.</li>
              <li><b>Psst!</b> Verrat deine Nummer niemandem.</li>
              <li>Im Pausenraum dreht das Wichtel-Rad: wer gezogen wird, holt das Geschenk mit der Nummer, die das Rad sagt. Dein eigenes bekommst du nie.</li>
            </ol>
          </>}
        <button type="button" className="knopf knopf--haupt" id="ze-wichtel-zu" onClick={zu}>Alles klar</button>
      </div>
    </div>
  );
}
