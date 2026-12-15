// =================================================================
//  ARBEITSPLAN VOR DEM „FA ERSTELLEN“ ANPASSEN (seit 1.1250.0)
//  Patrick 15. Dezember 2026: „wenn man auf fa erstellen drückt, egal wo,
//  soll noch ein fenster mit dem arbeitsplan aufgehen, damit man noch
//  anpassen kann“. Zeigt den Arbeitsplan des Artikels wie im Artikel
//  (Reiter Arbeitsplan, gleiche Tabelle und gleiches Bearbeiten); was man
//  hier ändert, gilt nur für diesen FA, der Artikel bleibt, wie er ist.
//  Wird nur mit import() geladen (das ERP-Artikelfenster ist gross).
// =================================================================
import { useState } from "react";
import { wertFenster } from "../teile/Dialoge.jsx";
import { ArbeitsplanReiter } from "../seiten/erp/ArtikelFenster.jsx";

let zaehler = 0;
const schluessel = () => "fa-ag" + Date.now().toString(36) + "-" + (++zaehler);

function FaArbeitsplan({ titel, text, ap, bestaetigen, fertig }) {
  const [w, setW] = useState({ arbeitsplan: ap.map((x) => ({ ...x, _k: schluessel() })) });
  const set = (name) => (wert) => setW((v) => ({ ...v, [name]: wert }));
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog" aria-modal="true" data-fa-arbeitsplan="">
      <h2>{titel}</h2>
      {text && <p className="klein">{text}</p>}
      <ArbeitsplanReiter w={w} setW={setW} set={set} nurAp
        hinweis="Änderungen hier gelten nur für diesen FA, der Arbeitsplan im Artikel bleibt. Am Griff ziehen ändert die Reihenfolge, Doppelklick bearbeitet." />
      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        <button type="button" className="knopf knopf--haupt" data-ja="" data-fa-ap-ok=""
          onClick={() => fertig(w.arbeitsplan.map(({ _k, ...x }, i) => ({ ...x, pos: (i + 1) * 10 })))}>{bestaetigen || "FA erstellen"}</button>
      </div>
    </div>
  );
}

// Gibt den angepassten Arbeitsplan zurück (Positionen neu der Reihe nach) oder null bei Abbruch
export function arbeitsplanAnpassen({ titel, text, ap, bestaetigen }) {
  return wertFenster(null, (fertig) => <FaArbeitsplan titel={titel} text={text} ap={ap || []} bestaetigen={bestaetigen} fertig={fertig} />);
}

// Hat sich etwas geändert? Dann gilt im FA nur noch sein eigener Arbeitsplan (daten.ap_angepasst),
// sonst würde „FA drucken“ die Reihenfolge und gelöschte Arbeitsgänge aus dem Artikel zurückholen.
export function apGeaendert(alt, neu) {
  const glatt = (l) => JSON.stringify((l || []).map(({ pos, ...x }) => x));
  return glatt(alt) !== glatt(neu);
}
