// =================================================================
//  SUCHE AUF DER PLANWAND
//  Das Fenster „Auf der Planwand suchen“ und die Leiste unten mit
//  Weiter, Zurück und „Suche beenden“, solange eine Suche läuft.
//  Welche Aufträge passen und wohin gesprungen wird, rechnet weiter
//  das alte Programm (sucheStarten, sucheZumTreffer).
// =================================================================
import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { erpSucheMoeglich, erpSucheAn, erpSucheSetzen, erpTrefferOeffnen, useErpSuche } from "../daten/erpSuche.js";

const ZEITRAUM = [["alle", "Ganze Planung"], ["abheute", "Ab heute"],
                  ["vorher", "Vor heute"], ["datum", "Ab Datum"]];
const REIHE = [["neu", "Neuester Auftrag zuerst"], ["alt", "Ältester Auftrag zuerst"]];

export function sucheDialog(b) {
  fensterOeffnen((zu) => <SucheFenster b={b} zu={zu} />);
}

function SucheFenster({ b, zu }) {
  const plan = alt.plan;
  const [text, setText] = useState(plan.letzteSuche || "");
  const [zeit, setZeit] = useState("alle");
  const [datum, setDatum] = useState("");
  const [reihe, setReihe] = useState(plan.sucheReihe || "neu");
  // Auch im HOFER-ERP suchen (seit 1.1082.0): die Treffer stehen gleich unter dem Feld,
  // ein Klick öffnet sie in der ERP-App; „Suchen“ sucht wie bisher auf der Planwand
  const [erpMoeglich] = useState(erpSucheMoeglich);
  const [mitErp, setMitErp] = useState(erpSucheAn);
  const erp = useErpSuche(text, erpMoeglich && mitErp);
  const erpSucht = mitErp && text.trim().length >= 2 && (erp.laedt || erp.text !== text.trim());

  const zeitWaehlen = (w) => {
    setZeit(w);
    if (w === "datum" && !datum) setDatum(alt.isoDatum(new Date()));
  };
  const suchen = async () => {
    const t = text.trim();
    if (!t) { alt.meldung("Bitte einen Suchbegriff eingeben.", "warn"); return; }
    zu();
    plan.sucheZeit = { art: zeit, datum: datum || null };
    plan.sucheReihe = reihe;
    plan.trefferNr = 0;
    await alt.sucheStarten(t, b);
  };

  return (
    <div className="dialog">
      <h2>Auf der Planwand suchen</h2>
      <p className="klein">Gesucht wird in jedem Feld der Aufträge: HOCO Nr., FA Nr.,
        Maschine, Abrufinformation, Notiz, Material und Werkstoffnummer, Materialplatz,
        Menge, Zustand, Problem, Siegel, Zeichnungsnummer, Waschprog-Nr. und mehr.</p>
      <label className="feld"><span>Suchbegriff</span>
        <input type="text" id="su-text" data-fokus="" value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); suchen(); } }} /></label>

      {erpMoeglich && <div className="feld su-erp">
        <label className="su-erp__haken" id="su-erp">
          <input type="checkbox" checked={mitErp} onChange={(e) => { setMitErp(e.target.checked); erpSucheSetzen(e.target.checked); }} />
          <span>Auch im HOFER-ERP suchen</span>
        </label>
        {mitErp && text.trim().length >= 2 && <div className="su-erp__liste" id="su-erp-liste">
          {erpSucht ? <div className="klein">Sucht im HOFER-ERP …</div>
            : erp.fehler ? <div className="klein">{erp.fehler}</div>
            : !erp.treffer.length ? <div className="klein">Im HOFER-ERP nichts gefunden.</div>
            : erp.treffer.map((x, i) => (
              <button key={i} type="button" className="su-erp__treffer" data-erp-treffer={i}
                onClick={() => { zu(); erpTrefferOeffnen(x); }}>
                <span>{x.zeichen}</span><span><b>{x.titel}</b>{x.zeile && <small>{x.zeile}</small>}</span>
              </button>))}
        </div>}
      </div>}

      <div className="feld"><span className="feldlabel">Zeitraum</span>
        <div className="su-zeitgitter" id="su-zeitwahl">
          {ZEITRAUM.map(([w, t]) => (
            <button key={w} type="button" className={"wahlknopf" + (zeit === w ? " aktiv" : "")}
              data-suzeit={w} onClick={() => zeitWaehlen(w)}>{t}</button>
          ))}
        </div>
        {/* Nur bei „Ab Datum“. Mit hidden ging es nicht: display: flex
            aus dem Stil hat das Feld trotzdem gezeigt. */}
        {zeit === "datum" && <div className="su-datumsteil" id="su-datumsteil">
          <input type="date" id="su-datum" value={datum} onChange={(e) => setDatum(e.target.value)} />
        </div>}
      </div>

      {/* In welcher Reihenfolge die Treffer kommen — weiter und zurück
          geht es danach in der Leiste unten */}
      <div className="feld"><span className="feldlabel">Reihenfolge</span>
        <div className="moduswahl" id="su-reihe">
          {REIHE.map(([w, t]) => (
            <button key={w} type="button" className={"moduswahl__knopf" + (reihe === w ? " aktiv" : "")}
              data-sureihe={w} onClick={() => setReihe(w)}>{t}</button>
          ))}
        </div>
      </div>

      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" id="su-nein" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" id="su-ja" onClick={suchen}>Suchen</button>
      </div>
    </div>
  );
}

// ---------- Leiste unten, solange eine Suche läuft ----------

let leiste = null;   // { el, wurzel }

// Enter springt zum nächsten Treffer, Umschalt + Enter zurück, Escape
// beendet die Suche (Wunsch Patrick 12. Oktober 2026). Gilt, solange
// die Suche läuft und kein Fenster offen ist.
let tasteDa = false;
function tasteAnmelden() {
  if (tasteDa) return;
  tasteDa = true;
  document.addEventListener("keydown", (e) => {
    const plan = alt.plan;
    // Das Enter im Suchfeld selbst startet die Suche und zählt nicht
    // gleich als „Weiter“ (sonst begann sie bei Treffer 2)
    if (e.key !== "Enter" || !plan.sucheAktiv || e.defaultPrevented) return;
    if (document.querySelector(".dialog-huelle")) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    e.preventDefault();
    alt.sucheZumTreffer(plan.trefferNr + (e.shiftKey ? -1 : 1), plan.behaelter);
  });
  // Escape vor allen anderen (capture): Läuft gerade auch das Einfügen,
  // beendet es zuerst nur das, sonst schlösse ein Druck beides
  document.addEventListener("keydown", (e) => {
    const plan = alt.plan;
    if (e.key !== "Escape" || !plan.sucheAktiv || plan.zwischenablage) return;
    // Escape hat schon ein Fenster geschlossen: die Suche bleibt
    if (e.defaultPrevented || document.querySelector(".dialog-huelle")) return;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    // Verbraucht: Escape fragt dann nicht noch nach dem Abmelden
    e.preventDefault();
    alt.sucheBeenden();
  }, true);
}

export function sucheLeisteZeigen(b, ziel) {
  tasteAnmelden();
  if (!leiste || !leiste.el.isConnected) {
    const el = document.createElement("div");
    el.id = "su-leiste";
    el.className = "su-leiste";
    document.body.appendChild(el);
    leiste = { el, wurzel: createRoot(el) };
  }
  flushSync(() => leiste.wurzel.render(<SuchLeiste b={b} ziel={ziel} />));
}

export function sucheLeisteWeg() {
  if (!leiste) return;
  const { el, wurzel } = leiste;
  leiste = null;
  el.remove();
  queueMicrotask(() => wurzel.unmount());
}

function SuchLeiste({ b, ziel }) {
  const plan = alt.plan;
  const anzahl = (plan.trefferListe || []).length;
  const reihe = (plan.sucheReihe || "neu") === "neu" ? "neuester zuerst" : "ältester zuerst";
  return (
    <>
      <span className="su-leiste__text">
        {plan.letzteSuche + " · " + reihe + " · Treffer " + (plan.trefferNr + 1) + " von " + anzahl
          + " · " + ziel.job_number}
      </span>
      {anzahl > 1 && <>
        <button type="button" className="knopf knopf--klein" id="su-zurueck" title="Umschalt + Enter"
          onClick={() => alt.sucheZumTreffer(plan.trefferNr - 1, b)}>‹ Zurück</button>
        <button type="button" className="knopf knopf--klein" id="su-weiter" title="Enter"
          onClick={() => alt.sucheZumTreffer(plan.trefferNr + 1, b)}>Weiter ›</button>
      </>}
      <button type="button" className="knopf knopf--klein" id="su-ende" title="Escape"
        onClick={() => alt.sucheBeenden()}>Suche beenden</button>
    </>
  );
}
