// =================================================================
//  QUALITÄTSSICHERUNG (seit 1.607.0, Wunsch Patrick 17. November 2026:
//  „soll wieder als Reiter kommen, Qualitätssicherung und darunter
//  Unterreiter Ausschussmeldungen und dann Prüfmittel, wie damals“).
//  Ausschussmeldungen ist die frühere Seite QS (1.77.0 bis 1.316.x),
//  Prüfmittel (1.558.0 bis 1.701.x) ist seit 1.702.0 entfernt. Nicht für
//  Externe und Dienst (seiteSichtbar „qs“). Seit 1.744.0 Reiter
//  Reklamationsmanagement (qs/Reklamationen.jsx), seit 1.755.0 wieder
//  Prüfmittelverwaltung (Pruefmittel.jsx, nur Admins).
// =================================================================
import { teilMerken } from "../teile/wiederherstellen.js";
import { useReducer } from "react";
import { alt } from "../bruecke.jsx";
import { Reiter, Uebergang } from "../teile/Reiter.jsx";
import Ausschuss from "./qs/Ausschuss.jsx";
import { erpAdresse } from "./erp/erpFenster.js";
import Pruefmittel from "./Pruefmittel.jsx";
import Pruefberichte, { ArtOhneBericht } from "./qs/Pruefberichte.jsx";
import { QS_NEU } from "../daten/pruefbericht.js";
import { qsSprung } from "./qs/qsSprung.js";
import { KeyenceBerichte } from "../teile/Messberichte.jsx";

// Gewählter Reiter; bleibt beim Seitenwechsel
export const qsZustand = { ansicht: "ausschuss" };
// Nach dem Neuladen wieder im selben Reiter und Unterreiter (Wunsch Patrick 25. November 2026)
teilMerken("qs", () => ({ ...qsZustand }), (z) => { Object.assign(qsZustand, z); });

export function qsReiter() {
  const r = [["ausschuss", "Ausschussmeldungen"]];
  // Keyence Berichte seit 1.977.0 hier statt in der Produktion (Wunsch Patrick
  // 30. November 2026: „unterreiter zu QS schieben“); sehen alle, die QS sehen
  // (wie vorher nicht Externe und Dienst), unabhängig von QS_NEU
  const keyence = ["keyence", "Keyence Berichte"];
  // Neue QS seit 1.860.0 aus (QS_NEU in pruefbericht.js), nur Ausschussmeldungen
  if (!QS_NEU) return [...r, keyence];
  // Prüfberichte seit 1.771.0 für alle, die QS sehen (Wunsch Patrick 24. November 2026)
  r.push(["pruefberichte", "Prüfberichte"]);
  // Reklamationsmanagement nur für Admins (seit 1.748.0, Wunsch Patrick 23. November 2026)
  if (alt.istAdmin()) r.push(["reklamationen", "Reklamationsmanagement"]);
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
  if (!reiter.some(([w]) => w === qsZustand.ansicht)) qsZustand.ansicht = "ausschuss";
  const waehlen = (w) => { qsZustand.ansicht = w; zeichnen(); };
  return (
    <>
      {/* Knopf „Art. ohne Bericht“ neben dem Titel (seit 1.983.0), nur bei den Prüfberichten */}
      <div className="qs-titelzeile">
        <h1 className="seitentitel">Qualitätssicherung</h1>
        {qsZustand.ansicht === "pruefberichte" && !alt.istExtern() && alt.meineRolle() !== "dienst"
          ? <ArtOhneBericht oeffnen={(hoco) => { qsSprung.masse = hoco; zeichnen(); }} /> : null}
      </div>
      <Reiter reiter={reiter} aktiv={qsZustand.ansicht} waehlen={waehlen} merkmal="qs" seite="qs" />
      <Uebergang key={qsZustand.ansicht}>
        <div id="qs-inhalt">
          {qsZustand.ansicht === "reklamationen" ? <ReklamationenUmgezogen />
            : qsZustand.ansicht === "pruefberichte" ? <Pruefberichte />
            : qsZustand.ansicht === "keyence" ? <KeyenceBerichte />
            : qsZustand.ansicht === "pruefmittel" ? <Pruefmittel auffrischen={auffrischen} behaelter={behaelter} eingebettet />
            : <Ausschuss auffrischen={auffrischen} behaelter={behaelter} />}
        </div>
      </Uebergang>
    </>
  );
}

// Hinweis am alten Ort: das Reklamationsmanagement ist seit 1.1004.0 im
// HOFER-ERP im Reiter Reklamationen (Wunsch Patrick 2. Dezember 2026: „nimm
// das reklamationsmanagement ins erp“), wie vorher die Kreditorenrechnungen.
// Daten, Rechte (nur Admins) und Massnahmen in der Fertigung bleiben gleich.
function ReklamationenUmgezogen() {
  return (
    <div className="karte" id="rk-umgezogen">
      <h2>Reklamationsmanagement</h2>
      <p>Das Reklamationsmanagement ist jetzt im HOFER-ERP im Reiter Reklamationen.</p>
      <p><a className="knopf knopf--haupt" data-rk-zum-erp="" href={erpAdresse("reklamation")} target="hofer-erp">Im HOFER-ERP öffnen</a></p>
    </div>
  );
}
