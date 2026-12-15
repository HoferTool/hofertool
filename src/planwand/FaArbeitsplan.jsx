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
import { aendern } from "../daten/erp.js";
import { alt } from "../bruecke.jsx";

let zaehler = 0;
const schluessel = () => "fa-ag" + Date.now().toString(36) + "-" + (++zaehler);

function FaArbeitsplan({ titel, text, ap, bestaetigen, fertig }) {
  const [w, setW] = useState({ arbeitsplan: ap.map((x) => ({ ...x, _k: schluessel() })) });
  const set = (name) => (wert) => setW((v) => ({ ...v, [name]: wert }));
  // Wahl (Patrick 15. Dezember 2026: „ich will wählen können, ob der arbeitsplan abgeändert werden
  // soll, oder nur für diesen fa“); Vorgabe nur dieser FA, damit der Artikel nie aus Versehen ändert
  const [imArtikel, setImArtikel] = useState(false);
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog" aria-modal="true" data-fa-arbeitsplan="">
      <h2>{titel}</h2>
      {text && <p className="klein">{text}</p>}
      <ArbeitsplanReiter w={w} setW={setW} set={set} nurAp
        hinweis="Am Griff ziehen ändert die Reihenfolge, Doppelklick bearbeitet." />
      <div className="gf-zeile fa-ap-wahl" data-fa-ap-wahl="">
        <label><input type="radio" name="fa-ap-wahl" checked={!imArtikel} onChange={() => setImArtikel(false)} data-fa-ap-nur-fa="" /> Änderungen nur für diesen FA</label>
        <label><input type="radio" name="fa-ap-wahl" checked={imArtikel} onChange={() => setImArtikel(true)} data-fa-ap-artikel="" /> Auch im Arbeitsplan des Artikels speichern</label>
      </div>
      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        <button type="button" className="knopf knopf--haupt" data-ja="" data-fa-ap-ok=""
          onClick={() => fertig({ ap: w.arbeitsplan.map(({ _k, ...x }, i) => ({ ...x, pos: (i + 1) * 10 })), imArtikel })}>{bestaetigen || "FA erstellen"}</button>
      </div>
    </div>
  );
}

// Gibt { ap, imArtikel } zurück (ap mit Positionen neu der Reihe nach) oder null bei Abbruch
export function arbeitsplanAnpassen({ titel, text, ap, bestaetigen }) {
  return wertFenster(null, (fertig) => <FaArbeitsplan titel={titel} text={text} ap={ap || []} bestaetigen={bestaetigen} fertig={fertig} />);
}

// Hat sich etwas geändert? Dann gilt im FA nur noch sein eigener Arbeitsplan (daten.ap_angepasst),
// sonst würde „FA drucken“ die Reihenfolge und gelöschte Arbeitsgänge aus dem Artikel zurückholen.
export function apGeaendert(alt, neu) {
  const glatt = (l) => JSON.stringify((l || []).map(({ pos, ...x }) => x));
  return glatt(alt) !== glatt(neu);
}

// Gewählt „auch im Artikel“: den Arbeitsplan des Artikels ersetzen (mit Rückgängig über aendern).
// Gibt true zurück, wenn es geklappt hat; sonst bleibt die Änderung nur im FA.
export async function apInsArtikel(artikel, ap) {
  try {
    await aendern("erp_artikel", artikel.id, { arbeitsplan: ap, geaendert_am: new Date().toISOString() });
    artikel.arbeitsplan = ap;
    return true;
  } catch (e) {
    alt.meldung("Arbeitsplan im Artikel nicht gespeichert (gilt nur für diesen FA): " + ((e && e.message) || e), "warn");
    return false;
  }
}
