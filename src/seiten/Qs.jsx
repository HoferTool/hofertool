// =================================================================
//  QUALITÄTSSICHERUNG (seit 1.607.0, Wunsch Patrick 17. November 2026:
//  „soll wieder als Reiter kommen, Qualitätssicherung und darunter
//  Unterreiter Ausschussmeldungen und dann Prüfmittel, wie damals“).
//  Ausschussmeldungen ist die frühere Seite QS (1.77.0 bis 1.316.x),
//  Prüfmittel (1.558.0 bis 1.701.x) ist seit 1.702.0 entfernt. Nicht für
//  Externe und Dienst (seiteSichtbar „qs“). Reklamationsmanagement
//  (qs/Reklamationen.jsx) ist seit 1.1004.0 im HOFER-ERP; seit 1.755.0 wieder
//  Prüfmittelverwaltung (Pruefmittel.jsx, nur Admins).
//  Ausschussmeldungen ist seit 1.1086.0 weg (Wunsch Patrick 4. Dezember
//  2026: „aussschussmeldungen kann aus QS raus, reicht wenn es über
//  padmode geht“). Melden und Quittieren nur noch im Pad Mode
//  (pad/QsCheck.jsx, pad/QsMeldung.jsx); Daten bleiben (qs_meldungen,
//  qs_ausschuss für die Statistik).
// =================================================================
import { teilMerken } from "../teile/wiederherstellen.js";
import { useReducer } from "react";
import { alt } from "../bruecke.jsx";
import { Reiter, Uebergang } from "../teile/Reiter.jsx";
import Pruefmittel from "./Pruefmittel.jsx";
import Pruefberichte from "./qs/Pruefberichte.jsx";
import { QS_NEU } from "../daten/pruefbericht.js";
import { qsSprung } from "./qs/qsSprung.js";
import { KeyenceBerichte } from "../teile/Messberichte.jsx";

// Gewählter Reiter; bleibt beim Seitenwechsel
export const qsZustand = { ansicht: "" };
// Nach dem Neuladen wieder im selben Reiter und Unterreiter (Wunsch Patrick 25. November 2026)
teilMerken("qs", () => ({ ...qsZustand }), (z) => { Object.assign(qsZustand, z); });

export function qsReiter() {
  const r = [];
  // Keyence Berichte seit 1.977.0 hier statt in der Produktion (Wunsch Patrick
  // 30. November 2026: „unterreiter zu QS schieben“); sehen alle, die QS sehen
  // (wie vorher nicht Externe und Dienst), unabhängig von QS_NEU
  const keyence = ["keyence", "Keyence Berichte"];
  // Ohne neue QS (QS_NEU in pruefbericht.js) bleiben nur die Keyence Berichte
  if (!QS_NEU) return [keyence];
  // Prüfberichte seit 1.771.0 für alle, die QS sehen (Wunsch Patrick 24. November 2026)
  r.push(["pruefberichte", "Prüfberichte"]);
  // Reklamationsmanagement (1.748.0 bis 1.1011.x) ist im HOFER-ERP, Reiter
  // Reklamationen; der Unterreiter hier ist seit 1.1016.0 weg (Wunsch Patrick
  // 2. Dezember 2026). Ein gemerkter Reiter „reklamationen“ oder
  // „ausschuss“ fällt unten auf den ersten Reiter zurück.
  // Prüfmittelverwaltung wieder da seit 1.755.0, nur Admins (Wunsch Patrick 24. November 2026:
  // „Bei QS soll noch als Unterreiter Prüfmittelverwaltung hinein“; 1.702.0 bis 1.754.x entfernt)
  if (alt.seiteSichtbar("pruefmittel")) r.push(["pruefmittel", "Prüfmittelverwaltung"]);
  r.push(keyence);
  return r;
}

export default function Qs({ auffrischen, behaelter }) {
  const [, zeichnen] = useReducer((x) => x + 1, 0);
  // Sprung aus den Stammdaten (Prüfmasse bearbeiten, seit 1.837.0)
  if (qsSprung.ansicht) { qsZustand.ansicht = qsSprung.ansicht; qsSprung.ansicht = null; }
  const reiter = qsReiter();
  if (!reiter.some(([w]) => w === qsZustand.ansicht)) qsZustand.ansicht = reiter[0][0];
  const waehlen = (w) => { qsZustand.ansicht = w; zeichnen(); };
  return (
    <>
      {/* Der Knopf „Art. ohne Bericht“ ist seit 1.1012.0 eine Liste in den Prüfberichten */}
      <div className="qs-titelzeile">
        <h1 className="seitentitel">Qualitätssicherung</h1>
        {/* Platz für „Bericht ausfüllen“ der Prüfberichte (seit 1.1089.0) */}
        {qsZustand.ansicht === "pruefberichte" ? <div id="qs-titel-rechts" className="qs-titel-rechts" /> : null}
      </div>
      <Reiter reiter={reiter} aktiv={qsZustand.ansicht} waehlen={waehlen} merkmal="qs" seite="qs" />
      <Uebergang key={qsZustand.ansicht}>
        <div id="qs-inhalt">
          {qsZustand.ansicht === "pruefberichte" ? <Pruefberichte />
            : qsZustand.ansicht === "keyence" ? <KeyenceBerichte />
            : <Pruefmittel auffrischen={auffrischen} behaelter={behaelter} eingebettet />}
        </div>
      </Uebergang>
    </>
  );
}
