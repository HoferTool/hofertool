// HOFER-ERP: „Letzte Aktualisierungen“ aus dem Gewatec-Abgleich (Wunsch Patrick
// 29. November 2026: „eine liste mit den letzten aktualisierungen, das passiert ja
// alle 15 minuten“). Liest gewatec_abgleich_log (sql/gewatec-abgleich.sql); dort
// stehen nur Läufe mit Änderungen und neue Fehler.
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster } from "./Stamm.jsx";

const NAMEN = {
  artikel_neu: "Neue Artikel", auftraege_neu: "Neue Aufträge", auftragspositionen_nachgefuehrt: "Auftragspositionen nachgeführt",
  auftraege_abgeschlossen: "Aufträge abgeschlossen", bestellungen_neu: "Neue Bestellungen", bestellungen_abgeschlossen: "Bestellungen abgeschlossen",
  lieferscheine_neu: "Neue Lieferscheine", rechnungen_neu: "Neue Rechnungen und Gutschriften", lieferscheine_verrechnet: "Lieferscheine verrechnet",
  lagerbuchungen: "Lagerbuchungen", kalkulationen_neu: "Neue Kalkulationen", verlauf_geaendert: "Lieferscheine, Rechnungen usw. im Verlauf",
};

export function gewatecLogOeffnen() {
  fensterOeffnen((zu) => <GewatecLog zu={zu} />);
}

function GewatecLog({ zu }) {
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const [offen, setOffen] = useState({});
  useEffect(() => {
    (async () => {
      try {
        const { data, error } = await alt.zeitlimit(alt.db.from("gewatec_abgleich_log").select("*").order("id", { ascending: false }).limit(200), 15000, "Gewatec-Liste");
        if (error) throw error;
        setListe(data || []);
      } catch (e) {
        setFehler(/gewatec_abgleich_log/.test(String(e.message || e)) ? "Die Liste gibt es erst nach dem nächsten Server-Update." : String(e.message || e));
        setListe([]);
      }
    })();
  }, []);
  const zeit = (t) => new Date(t).toLocaleString("de-CH", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <GFenster titel="Gewatec: letzte Aktualisierungen" zu={zu} attr={{ "data-gewatec-log": "" }}
      fuss={<><span className="gf-fuss__luecke" /><button className="knopf knopf--still" data-nein="" onClick={zu}>Schliessen</button></>}>
      <p className="gwlog-hinweis">Alle 15 Minuten wird das Gewatec abgeglichen. Hier stehen nur die Abgleiche, bei denen sich etwas geändert hat.</p>
      {fehler && <p className="gwlog-hinweis">{fehler}</p>}
      {liste === null && <p className="gwlog-hinweis">Lädt …</p>}
      {liste && !liste.length && !fehler && <p className="gwlog-hinweis">Noch keine Änderungen übernommen.</p>}
      <div className="gwlog">
        {(liste || []).map((l) => (
          <section key={l.id} className={"gwlog__lauf" + (l.ok ? "" : " gwlog__lauf--fehler")} data-gewatec-lauf={l.id}>
            <div className="gwlog__zeit">{zeit(l.am)}</div>
            {!l.ok && <div className="gwlog__fehler">Fehler: {l.fehler}</div>}
            {l.ok && Object.entries(NAMEN).map(([k, name]) => {
              const n = Number(l.zahlen?.[k] || 0);
              if (!n) return null;
              const det = l.details?.[k] || [];
              const schluessel = l.id + k;
              const viele = det.length > 12 && !offen[schluessel];
              return (
                <div key={k} className="gwlog__teil" data-gewatec-teil={k}>
                  <b>{name}: {n}</b>
                  {det.length > 0 && <span className="gwlog__liste"> {(viele ? det.slice(0, 12) : det).join(", ")}
                    {viele && <button type="button" className="knopf knopf--still gwlog__mehr" onClick={() => setOffen((o) => ({ ...o, [schluessel]: true }))}>
                      … alle {det.length}</button>}</span>}
                </div>
              );
            })}
            {l.ok && (l.hinweise || []).map((h, i) => <div key={i} className="gwlog__hinweis">{h}</div>)}
          </section>
        ))}
      </div>
    </GFenster>
  );
}
