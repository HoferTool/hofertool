// OK/n.i.O.-Pad im Prüfprotokoll (seit 1.1113.0, ersetzt die Knöpfe je Mass aus 1.1110.0).
// Patrick 7. Dezember 2026: „diese button sollen weg und nur einen roten und einen grünen
// links als pad zum klicken, und es springt automatisch zum nächsten, wie messmittel
// bewegbar machen“. Ein grosser grüner OK- und ein roter n.i.O.-Knopf füllen das aktuelle
// Messfeld und springen zum nächsten (gleiche Reihenfolge wie Enter/Winmux). Aktuell ist
// das zuletzt angetippte Feld, sonst das erste leere. Verschiebbar wie die
// Messmittel-Leiste (`useVerschiebbar`), Platz je Gerät in `oknio_platz`.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { alt } from "../bruecke.jsx";
import { useVerschiebbar } from "./verschiebbar.js";

const FELD = "input[data-pbist], input[data-pbm], button[data-pbist], button[data-pbm]";
const ZIEL = "data-padziel";
const istFeld = (el) => !!(el && el.matches && el.matches(FELD) && !el.disabled && el.closest("#pb-blatt"));
const leer = (el) => !String((el.tagName === "INPUT" ? el.value : el.dataset.wert) ?? "").trim();
// Alle Felder derselben Tabelle in der Reihenfolge im Blatt (wie Enter springt)
function felderVon(el) {
  const ort = (el && el.closest("table")) || document.getElementById("pb-blatt");
  return ort ? [...ort.querySelectorAll(FELD)].filter((x) => !x.disabled && x.offsetParent !== null) : [];
}

// Felder melden ihren Setzer an: das Pad schickt den Wert als Ereignis, so geht es für
// Zahlenfelder und Abhak-Knöpfe gleich, ohne Umweg über Tastatur-Ereignisse.
export function usePadSetzen(ref, setzen) {
  const s = useRef(setzen); s.current = setzen;
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const h = (e) => s.current(e.detail);
    el.addEventListener("pbpad", h);
    return () => el.removeEventListener("pbpad", h);
  }, [ref]);
}

export default function OkNioPad() {
  const { platz, ref, ziehen, zurueck } = useVerschiebbar("oknio_platz");
  const ziel = useRef(null);
  const [, setN] = useState(0);
  const [stand, setStand] = useState(null);
  const markieren = (el) => {
    if (ziel.current && ziel.current !== el) ziel.current.removeAttribute(ZIEL);
    ziel.current = el;
    if (el) el.setAttribute(ZIEL, "");
  };
  // Das zuletzt angetippte Messfeld ist das aktuelle
  useEffect(() => {
    const rein = (e) => { if (istFeld(e.target)) markieren(e.target); };
    document.addEventListener("focusin", rein, true);
    document.addEventListener("pointerdown", rein, true);
    return () => {
      document.removeEventListener("focusin", rein, true);
      document.removeEventListener("pointerdown", rein, true);
      if (ziel.current) ziel.current.removeAttribute(ZIEL);
    };
  }, []);
  // Unverschoben: links neben dem Blatt unter der Messmittel-Leiste; ist links kein
  // Platz (Tablet, Handy), unten rechts in der Ecke
  useLayoutEffect(() => {
    if (platz) return undefined;
    const rechnen = () => {
      const blatt = document.getElementById("pb-blatt"), pad = ref.current;
      if (!blatt || !pad) return;
      // Platz links zählt ab dem Seitenrand, nicht ab dem Bildschirm (Navigation links)
      const reihe = blatt.closest(".pb-blatt-reihe") || blatt.parentElement;
      const b = blatt.getBoundingClientRect(), r0 = reihe.getBoundingClientRect().left, pw = pad.offsetWidth, ph = pad.offsetHeight;
      const mbx = document.getElementById("mbx-leiste");
      const mr = mbx && getComputedStyle(mbx).position === "fixed" ? mbx.getBoundingClientRect() : null;
      if (b.left - 14 - r0 >= pw) {
        const y = mr && mr.width ? mr.bottom + 10 : 70;
        setStand({ x: Math.max(r0, b.left - 14 - pw), y: Math.min(y, window.innerHeight - ph - 6) });
      } else setStand({ x: window.innerWidth - pw - 12, y: window.innerHeight - ph - 12 });
    };
    rechnen();
    const t = setInterval(rechnen, 1500); // Messmittel-Leiste wird beim Verbinden höher
    window.addEventListener("resize", rechnen);
    return () => { clearInterval(t); window.removeEventListener("resize", rechnen); };
  }, [!!platz]); // eslint-disable-line react-hooks/exhaustive-deps

  const tipp = (v) => {
    let el = ziel.current;
    if (!el || !el.isConnected || el.disabled) {
      const alle = felderVon(null);
      el = alle.find(leer) || null;
    }
    if (!el) { alt.meldung("Kein leeres Feld mehr. Zuerst ins Feld tippen, das geändert werden soll.", "warn"); return; }
    const hatteCursor = document.activeElement === el;
    el.dispatchEvent(new CustomEvent("pbpad", { detail: v }));
    // Weiter zum nächsten Feld: zuerst das nächste leere, sonst das nächste
    const alle = felderVon(el), i = alle.indexOf(el), danach = alle.slice(i + 1);
    const neu = danach.find(leer) || danach[0] || null;
    markieren(neu);
    setN((n) => n + 1);
    if (!neu) return;
    // Am PC (Cursor war im Feld) wandert der Cursor mit; auf dem iPad nur die Markierung,
    // damit nicht bei jedem Tipp die Tastatur aufgeht
    if (hatteCursor && neu.tagName === "INPUT") { neu.focus(); try { neu.select(); } catch { /* egal */ } } else if (hatteCursor) el.blur();
    neu.scrollIntoView({ block: "nearest", inline: "nearest" });
  };
  const fokusBleibt = (e) => e.preventDefault();
  const p = platz || stand;
  return createPortal(
    <aside ref={ref} className="okp" id="okp-pad" style={p ? { left: p.x + "px", top: p.y + "px" } : { visibility: "hidden" }}>
      <div className="okp-titel" onPointerDown={ziehen} onDoubleClick={zurueck} title="Zum Verschieben hier ziehen, Doppelklick = zurück an den Platz">⠿ Pad</div>
      <button type="button" className="okp-ok" id="okp-ok" title="Aktuelles Feld mit OK ausfüllen, weiter zum nächsten" onMouseDown={fokusBleibt} onClick={() => tipp("OK")}>OK</button>
      <button type="button" className="okp-nio" id="okp-nio" title="Aktuelles Feld mit n.i.O. ausfüllen, weiter zum nächsten" onMouseDown={fokusBleibt} onClick={() => tipp("n.i.O.")}>n.i.O.</button>
    </aside>, document.body);
}
