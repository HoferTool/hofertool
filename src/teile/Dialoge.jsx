// =================================================================
//  DIALOGE
//  Ersetzen die Browser-Abfragen durch eigene Fenster. Gleiche
//  Aufrufe wie bisher, jetzt in React:
//    nachfragen({ titel, text, bestaetigen, abbrechen, gefahr })
//      → true oder false
//    auswahlDialog(titel, [{ wert, text }], text?) → wert oder null
//    dialogFelder({ titel, text, felder, bestaetigen, abbrechen, gefahr })
//      felder: [{ name, label, typ, wert, platzhalter, pflicht,
//                 hinweis, auswahl: [[wert, text]], ziffern, dezimal, fett }]
//      dezimal: true zeigt die Zahlentastatur mit Komma, etwa für Millimeter
//      mehrfach: [[wert, text]] zeigt Häkchen, wert ist dann eine Liste
//      und das Ergebnis auch
//      fett: true gibt einem Textfeld die Knöpfe Fett, Kursiv, Unterstrichen,
//      durch: true dazu Durchgestrichen
//      → Objekt mit den Werten oder null bei Abbruch
// =================================================================
import { useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "./Fenster.jsx";
import { TextMitStil, stilWert } from "./FettText.jsx";

// Öffnet ein Fenster, das mit einem Wert endet. Schliessen über
// Escape, Zurück oder daneben klicken ergibt den Abbruchwert.
function fensterMitWert(abbruch, zeichne) {
  return new Promise((fertig) => {
    let erledigt = false;
    const ende = (wert) => { if (!erledigt) { erledigt = true; fertig(wert); } };
    let zu = null;
    zu = fensterOeffnen(() => zeichne((wert) => { ende(wert); zu(); }), () => ende(abbruch));
  });
}

const knopfArt = (gefahr) => "knopf " + (gefahr ? "knopf--gefahr" : "knopf--haupt");

export function nachfragen(o) {
  return fensterMitWert(false, (fertig) => (
    <div className="dialog" role="dialog" aria-modal="true">
      <h2>{o.titel}</h2><p>{o.text}</p>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={() => fertig(false)}>
          {o.abbrechen || "Abbrechen"}</button>
        <button className={knopfArt(o.gefahr)} data-ja="" data-fokus="" onClick={() => fertig(true)}>
          {o.bestaetigen || "Ja, ausführen"}</button>
      </div>
    </div>
  ));
}

// Ungespeicherte Änderungen: Speichern, Verwerfen oder Abbrechen.
// → "speichern", "verwerfen" oder null
export function speichernFragen(o = {}) {
  return fensterMitWert(null, (fertig) => (
    <div className="dialog" role="dialog" aria-modal="true">
      <h2>{o.titel || "Nicht gespeichert"}</h2><p>{o.text || "Änderungen speichern?"}</p>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        <button className="knopf knopf--gefahr" data-verwerfen="" onClick={() => fertig("verwerfen")}>Verwerfen</button>
        <button className="knopf knopf--haupt" data-ja="" data-fokus="" onClick={() => fertig("speichern")}>Speichern</button>
      </div>
    </div>
  ));
}

// Wareneingang kleiner als die Sollmenge (seit 1.1270.0, Patrick 16. Dezember 2026: „soll gefragt werden was mit
// dem rest ist … teillieferung … oder abschliessen“). → "teil" (Rest bleibt offen), "ab" (mit Unterlieferung
// abschliessen) oder null (Abbrechen, nichts buchen)
export function unterlieferungFragen(o) {
  return fensterMitWert(null, (fertig) => (
    <div className="dialog" role="dialog" aria-modal="true" data-unterlieferung="">
      <h2>{o.titel || "Weniger als bestellt"}</h2><p>{o.text}</p>
      <p className="klein">{o.hinweis || "Teillieferung: der Rest bleibt offen und kann später eingehen. Abschliessen: die Position ist mit Unterlieferung erledigt, nichts mehr offen."}</p>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        <button className="knopf" data-unter-ab="" onClick={() => fertig("ab")}>{o.ab || "Abschliessen"}</button>
        <button className="knopf knopf--haupt" data-unter-teil="" data-fokus="" onClick={() => fertig("teil")}>Teillieferung</button>
      </div>
    </div>
  ));
}

export function auswahlDialog(titel, optionen, text, untereinander) {
  return fensterMitWert(null, (fertig) => (
    <div className="dialog"><h2>{titel}</h2>
      {text && <p className="dialog__text">{text}</p>}
      <div className={"statuswahl" + (untereinander ? " statuswahl--liste" : "")}>
        {optionen.map((o) => (
          <button key={o.wert} className="knopf" data-w={o.wert} onClick={() => fertig(String(o.wert))}>
            {o.text}</button>
        ))}
      </div>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
      </div>
    </div>
  ));
}

// Eigene Nummer je Dialog, damit sich zwei offene Fenster niemals
// dieselben Kennungen teilen
let dialogZaehler = 0;

function Feld({ f, id, erstes }) {
  const leer = (x) => (x === null || x === undefined ? "" : x);
  const hinweis = f.hinweis && <span className="feldhinweis">{f.hinweis}</span>;
  if (f.mehrfach) {
    const an = (f.wert || []).map(String);
    return (
      <fieldset className="feld feld--mehrfach" id={id} data-mehrfach="">
        <legend>{f.label}</legend>
        {f.mehrfach.length
          ? f.mehrfach.map(([wert, text]) => (
              <label key={wert} className="feld-haken">
                <input type="checkbox" value={wert} defaultChecked={an.indexOf(String(wert)) !== -1} />
                <span>{text}</span></label>))
          : <span className="feldhinweis">Keine Auswahl vorhanden.</span>}
        {hinweis}</fieldset>
    );
  }
  // Schieber mit Text links (aus) und rechts (an), gibt true oder false
  // zurück (seit 1.521.0, zuerst für „Nur für mich / Alle Admins“ im Planer)
  if (f.typ === "haken" && f.schieber) {
    return (
      <label className="feld-schieber"><span className="feld-schieber__aus">{f.aus}</span>
        <input id={id} type="checkbox" role="switch" defaultChecked={!!f.wert} />
        <span className="feld-schieber__an">{f.label}</span>{hinweis}</label>
    );
  }
  // Einzelnes Häkchen, gibt true oder false zurück
  if (f.typ === "haken") {
    return (
      <label className="feld-haken"><input id={id} type="checkbox" defaultChecked={!!f.wert} />
        <span>{f.label}</span>{hinweis}</label>
    );
  }
  if (f.auswahl) {
    return (
      <label className="feld"><span>{f.label}</span>
        <select id={id} defaultValue={String(leer(f.wert))}>
          {f.auswahl.map(([wert, text]) => <option key={wert} value={wert}>{text}</option>)}
        </select>{hinweis}</label>
    );
  }
  if (f.typ === "textarea" && f.fett) return <FettFeld f={f} id={id} erstes={erstes} />;
  if (f.typ === "textarea") {
    return (
      <label className="feld"><span>{f.label}</span>
        <textarea id={id} rows={f.zeilen || 3} placeholder={f.platzhalter || ""} defaultValue={f.wert || ""}
          data-fokus={erstes ? "" : undefined} />{hinweis}</label>
    );
  }
  const zahl = f.typ === "number";
  return (
    <label className="feld"><span>{f.label}</span>
      <input id={id} type={f.typ || "text"} defaultValue={leer(f.wert)} placeholder={f.platzhalter || ""}
        inputMode={f.dezimal ? "decimal" : (zahl || f.ziffern ? "numeric" : undefined)}
        min={zahl ? 0 : undefined} step={zahl ? 1 : undefined}
        pattern={f.ziffern ? "[0-9]*" : undefined} autoComplete={f.ziffern || f.dezimal || f.gross ? "off" : undefined}
        maxLength={f.maxLaenge || undefined} autoCapitalize={f.gross ? "characters" : undefined}
        style={f.gross ? { textTransform: "uppercase" } : undefined}
        data-fokus={erstes ? "" : undefined} />{hinweis}</label>
  );
}

// Textfeld mit Knöpfen für Fett, Kursiv und Unterstrichen
function FettFeld({ f, id, erstes }) {
  return (
    <div className="feld feld--fett"><span>{f.label}</span>
      <TextMitStil id={id} wert={f.wert} platzhalter={f.platzhalter} erstes={erstes}
        durch={!!f.durch} />
      {f.hinweis && <span className="feldhinweis">{f.hinweis}</span>}
    </div>
  );
}

export function dialogFelder(o) {
  const nr = "d" + (++dialogZaehler) + "-";
  const felder = o.felder || [];
  // Das erste Eingabefeld bekommt den Fokus (keine Auswahlliste)
  const erstesFeld = felder.find((f) => !f.auswahl && !f.mehrfach);

  // Die Felder im Dokument des Dialogs suchen, nicht im Hauptfenster: steht der
  // Dialog in einem eigenen Browserfenster (Auftragsfenster der Planwand,
  // eigenesFenster.js), fand document.getElementById nichts, und „FA erstellen“
  // tat beim Klick gar nichts (Meldung Patrick 15. Dezember 2026).
  let dialogEl = null;
  const feldEl = (name) => {
    const d = (dialogEl && dialogEl.ownerDocument) || document;
    return d.getElementById(nr + name);
  };
  return fensterMitWert(null, (fertig) => {
    const absenden = (e) => {
      if (e) e.preventDefault();
      const ergebnis = {};
      for (const f of felder) {
        const el = feldEl(f.name);
        if (f.mehrfach) {
          ergebnis[f.name] = el ? [...el.querySelectorAll("input:checked")].map((h) => h.value) : [];
          continue;
        }
        if (f.typ === "haken") { ergebnis[f.name] = !!(el && el.checked); continue; }
        const wert = el && el.dataset.stilfeld !== undefined ? stilWert(el)
          : ((el && el.value) || "").trim();
        if (f.pflicht && !wert) {
          if (el) { el.focus(); el.classList.add("menge--fehler"); }
          alt.meldung(f.label + " wird benötigt.", "warn");
          return;
        }
        ergebnis[f.name] = f.typ === "number" ? (wert === "" ? 0 : Number(wert)) : wert;
      }
      fertig(ergebnis);
    };
    return (
      <div className="dialog" role="dialog" aria-modal="true" ref={(el) => { if (el) dialogEl = el; }}>
        <h2>{o.titel}</h2>
        {o.text && <p>{o.text}</p>}
        <form onSubmit={absenden}>
          {felder.map((f) => <Feld key={f.name} f={f} id={nr + f.name} erstes={f === erstesFeld} />)}
        </form>
        <div className="dialog__knoepfe">
          <button className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>{o.abbrechen || "Abbrechen"}</button>
          <button className={knopfArt(o.gefahr)} data-ja="" onClick={() => absenden()}>
            {o.bestaetigen || "Speichern"}</button>
        </div>
      </div>
    );
  });
}


// Eigenes Fenster, das mit einem Wert endet (z. B. Prüfmittel/Hinweis im Masse-Blatt).
// zeichne(fertig) gibt das Innere zurück; Escape oder daneben klicken ergibt abbruch.
export const wertFenster = fensterMitWert;
