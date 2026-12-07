// Messmittel-Leiste links neben dem Prüfprotokoll: Messbox (Metro Mux4)
// verbinden und das Messmittel wählen, ganz ohne Winmux (seit 1.1098.0).
// Seit 1.1099.0 (Patrick 6. Dezember 2026: „Alle Messmittel raus … die
// Funktion immer links neben Blatt einblenden, ohne Dropdown, sollen alle
// dort aufgelistet sein“) eine feste Liste statt Auswahlfeld.
// Nur in Chrome/Edge am PC, das iPad kann keine USB-Box lesen.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { alt } from "../bruecke.jsx";
import { hatSerial, messboxAbo, messboxZustand, messboxStill, messboxVerbinden, messboxTrennen,
  geraetWaehlen, jetztMessen, namenLesen, namenAblegen, kanalName, ohneFeldMelden } from "./messbox.js";

// Seit 1.1101.0 (Patrick 7. Dezember 2026: „soll überall hin geschoben werden und den
// Platz sich merken … Nummer drücken, egal ob Numpad oder normal, und es soll gleich
// wechseln, ohne dass man wieder aufs Feld klicken muss“): am Titel ziehen, der Platz
// bleibt je Gerät (Browser) gespeichert; Doppelklick auf den Titel stellt ihn zurück.
const PLATZ_SCHLUESSEL = "messbox_platz";
function platzLesen() {
  try { const p = JSON.parse(localStorage.getItem(PLATZ_SCHLUESSEL) || "null"); return p && isFinite(p.x) && isFinite(p.y) ? p : null; } catch { return null; }
}
// Nie ausserhalb des Bildschirms, auch wenn das Fenster später kleiner ist
const imBild = (p, el) => {
  const b = el ? el.offsetWidth : 190, h = el ? Math.min(el.offsetHeight, 120) : 120;
  return { x: Math.max(0, Math.min(window.innerWidth - b, p.x)), y: Math.max(0, Math.min(window.innerHeight - h, p.y)) };
};
// Textfelder ausserhalb der Messfelder (FA Nr., Suche, Bemerkung) tippen Ziffern normal
function zifferFrei(el) {
  if (!el || !el.matches) return true;
  if (el.matches("input[data-pbist], input[data-pbm]")) return true;
  return !el.matches("input, textarea, select, [contenteditable=''], [contenteditable='true']");
}

export default function MessboxLeiste() {
  const [, setN] = useState(0);
  const [platz, setPlatz] = useState(platzLesen);
  const leiste = useRef(null);
  useEffect(() => {
    if (!hatSerial()) return undefined;
    const weg = messboxAbo(() => setN((n) => n + 1));
    ohneFeldMelden((r) => alt.meldung(kanalName(r.kanal) + ": " + r.wert + " – zuerst ein Messfeld antippen.", "warn"));
    messboxStill();
    return () => { weg(); };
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
  // Bei kleinerem Fenster wieder in den Bildschirm holen
  useEffect(() => {
    if (!platz) return undefined;
    const neu = () => setPlatz((p) => (p ? imBild(p, leiste.current) : p));
    window.addEventListener("resize", neu);
    return () => window.removeEventListener("resize", neu);
  }, [!!platz]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hatSerial()) return null;
  const z = messboxZustand();

  const ziehen = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const el = leiste.current; if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    let p = { x: r.left, y: r.top };
    const zug = (x) => { p = imBild({ x: x.clientX - dx, y: x.clientY - dy }, el); setPlatz(p); };
    const los = () => {
      window.removeEventListener("pointermove", zug); window.removeEventListener("pointerup", los);
      try { localStorage.setItem(PLATZ_SCHLUESSEL, JSON.stringify(p)); } catch { /* egal */ }
    };
    window.addEventListener("pointermove", zug); window.addEventListener("pointerup", los);
  };
  const zurueck = () => { try { localStorage.removeItem(PLATZ_SCHLUESSEL); } catch { /* egal */ } setPlatz(null); };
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
