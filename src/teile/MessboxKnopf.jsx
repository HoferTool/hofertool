// Messmittel-Leiste links neben dem Prüfprotokoll: Messbox (Metro Mux4)
// verbinden und das Messmittel wählen, ganz ohne Winmux (seit 1.1098.0).
// Seit 1.1099.0 (Patrick 6. Dezember 2026: „Alle Messmittel raus … die
// Funktion immer links neben Blatt einblenden, ohne Dropdown, sollen alle
// dort aufgelistet sein“) eine feste Liste statt Auswahlfeld.
// Nur in Chrome/Edge am PC, das iPad kann keine USB-Box lesen.
import { useEffect, useState } from "react";
import { useVerschiebbar } from "./verschiebbar.js";
import { createPortal } from "react-dom";
import { alt } from "../bruecke.jsx";
import { richtungVon, richtungSetzen, richtungAbo } from "./winmux.js";
import { hatSerial, messboxAbo, messboxZustand, messboxStill, messboxVerbinden, messboxTrennen,
  geraetWaehlen, jetztMessen, namenLesen, namenAblegen, kanalName, ohneFeldMelden } from "./messbox.js";

// Seit 1.1101.0 (Patrick 7. Dezember 2026: „soll überall hin geschoben werden und den
// Platz sich merken … Nummer drücken, egal ob Numpad oder normal, und es soll gleich
// wechseln, ohne dass man wieder aufs Feld klicken muss“): am Titel ziehen, der Platz
// bleibt je Gerät (Browser) gespeichert; Doppelklick auf den Titel stellt ihn zurück.
const PLATZ_SCHLUESSEL = "messbox_platz";
// Textfelder ausserhalb der Messfelder (FA Nr., Suche, Bemerkung) tippen Ziffern normal
function zifferFrei(el) {
  if (!el || !el.matches) return true;
  if (el.matches("input[data-pbist], input[data-pbm]")) return true;
  return !el.matches("input, textarea, select, [contenteditable=''], [contenteditable='true']");
}

export default function MessboxLeiste({ art }) {
  const [, setN] = useState(0);
  const { platz, ref: leiste, ziehen, zurueck } = useVerschiebbar(PLATZ_SCHLUESSEL);
  useEffect(() => {
    if (!hatSerial()) return undefined;
    const weg = messboxAbo(() => setN((n) => n + 1));
    const weg2 = richtungAbo(() => setN((n) => n + 1));
    ohneFeldMelden((r) => alt.meldung(kanalName(r.kanal) + ": " + r.wert + " – zuerst ein Messfeld antippen.", "warn"));
    messboxStill();
    return () => { weg(); weg2(); };
  }, []);
  // Zifferntasten 1–4 (oben und Ziffernblock) wechseln das Messmittel, solange die Box
  // verbunden ist. Der Cursor bleibt im Messfeld, die Werte kommen ja von der Box.
  useEffect(() => {
    if (!hatSerial()) return undefined;
    const taste = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
      const m = /^(?:Digit|Numpad)([1-4])$/.exec(e.code || "");
      if (!m || messboxZustand().zustand !== "an" || !zifferFrei(e.target)) return;
      e.preventDefault();
      geraetWaehlen(m[1]);
    };
    document.addEventListener("keydown", taste, true);
    return () => document.removeEventListener("keydown", taste, true);
  }, []);
  if (!hatSerial()) return null;
  const z = messboxZustand();

  // Knöpfe nehmen dem Messfeld den Cursor nicht weg
  const fokusBleibt = (e) => e.preventDefault();
  const an = z.zustand === "an";

  const benennen = async () => {
    const namen = namenLesen();
    const e = await alt.dialogFelder({
      titel: "Messmittel an der Messbox", bestaetigen: "Speichern",
      felder: [1, 2, 3, 4].map((k) => ({ name: "k" + k, label: "Anschluss " + k, wert: namen[k] || "" })),
    });
    if (!e) return;
    namenAblegen({ 1: e.k1 || "", 2: e.k2 || "", 3: e.k3 || "", 4: e.k4 || "" });
  };
  const letzter = z.letzter && Date.now() - z.letzter.zeit < 60000 ? z.letzter : null;

  const inhalt = (
<aside ref={leiste} className={"mbx-leiste" + (platz ? " mbx-leiste--frei" : "")} id="mbx-leiste"
      style={platz ? { left: platz.x + "px", top: platz.y + "px" } : undefined}>
      <div className="mbx-titel" onPointerDown={ziehen} onDoubleClick={zurueck} title="Zum Verschieben hier ziehen, Doppelklick = zurück an den Platz">{an ? <span className="mbx-punkt" title="Messbox verbunden" /> : null}Messmittel
        <button type="button" className="mbx-klein" title="Messmittel an den Anschlüssen benennen" onClick={benennen}>⚙</button></div>
      {[1, 2, 3, 4].map((k) => (
        <button key={k} type="button" data-mbx={k} disabled={!an}
          className={"mbx-geraet" + (an && z.wahl === String(k) ? " mbx-geraet--an" : "")}
          onMouseDown={fokusBleibt} onClick={() => geraetWaehlen(String(k))}>
          <b>{k}</b> {kanalName(k)}
        </button>
      ))}
      {an ? <>
        <button type="button" className="knopf knopf--klein" id="mbx-messen" onMouseDown={fokusBleibt} onClick={() => jetztMessen()}>Messen</button>
        {letzter ? <div className="klein" id="mbx-letzter">{kanalName(letzter.kanal)}: <b>{letzter.wert}</b></div> : null}
        <button type="button" className="mbx-klein mbx-trennen" title="Messbox trennen (z. B. um Winmux zu nutzen)" onClick={() => messboxTrennen()}>Trennen</button>
      </> : <button type="button" className="knopf knopf--klein" id="mbx-verbinden"
        title="Messbox (Metro Mux4) direkt verbinden, ohne Winmux" onClick={() => messboxVerbinden()}>📏 Verbinden</button>}
      {z.text ? <div className="klein mbx-fehler" id="mbx-text">{z.text}</div> : null}
      {/* Sprungrichtung nach Pedal/Enter (seit 1.1294.0): vorgewählt je Protokollart
          (AQL ↓, sonst →), die Wahl bleibt je Gerät und Art gemerkt */}
      <div className="mbx-sprung" id="mbx-sprung" title="Wohin der Cursor nach einem Messwert (Pedal, Messmittel-Taste, Enter) springt">
        <span className="klein">Sprung</span>
        {[["rechts", "→", "nach rechts (nächstes Mass)"], ["runter", "↓", "nach unten (nächstes Teil)"]].map(([r, z2, t]) => (
          <button key={r} type="button" data-mbxsprung={r} title={"Sprung " + t}
            className={"mbx-sprung__knopf" + (richtungVon(art) === r ? " mbx-sprung__knopf--an" : "")}
            onMouseDown={fokusBleibt} onClick={() => richtungSetzen(art, r)}>{z2}</button>
        ))}
      </div>
    </aside>
  );
  return (
    // Hülle hält den Platz im Raster; die Leiste selbst bleibt beim Rollen
    // stehen (fixed, waagrecht an der Stelle der Hülle), weil „sticky“ hier
    // wegen des rollenden body nicht greift.
    // Verschoben hängt die Leiste direkt am body: die Blattseite ist ein
    // Container und wäre sonst der Bezug für „fixed“ statt der Bildschirm.
    <div className="mbx-platz">{platz ? createPortal(inhalt, document.body) : inhalt}</div>
  );
}
