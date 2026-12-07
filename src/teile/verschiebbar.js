// Frei verschiebbare Leisten (Messmittel-Leiste seit 1.1101.0, OK/n.i.O.-Pad seit
// 1.1114.0): am Titel ziehen, der Platz bleibt je Gerät (Browser) in localStorage,
// Doppelklick auf den Titel stellt zurück. Gemeinsam, damit sich beide gleich anfühlen.
import { useEffect, useRef, useState } from "react";

function platzLesen(schluessel) {
  try { const p = JSON.parse(localStorage.getItem(schluessel) || "null"); return p && isFinite(p.x) && isFinite(p.y) ? p : null; } catch { return null; }
}
// Nie ausserhalb des Bildschirms, auch wenn das Fenster später kleiner ist
export const imBild = (p, el, b0 = 190) => {
  const b = el ? el.offsetWidth : b0, h = el ? Math.min(el.offsetHeight, 120) : 120;
  return { x: Math.max(0, Math.min(window.innerWidth - b, p.x)), y: Math.max(0, Math.min(window.innerHeight - h, p.y)) };
};

export function useVerschiebbar(schluessel) {
  const [platz, setPlatz] = useState(() => platzLesen(schluessel));
  const ref = useRef(null);
  // Bei kleinerem Fenster wieder in den Bildschirm holen
  useEffect(() => {
    if (!platz) return undefined;
    const neu = () => setPlatz((p) => (p ? imBild(p, ref.current) : p));
    window.addEventListener("resize", neu);
    return () => window.removeEventListener("resize", neu);
  }, [!!platz]); // eslint-disable-line react-hooks/exhaustive-deps
  const ziehen = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const el = ref.current; if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    let p = { x: r.left, y: r.top };
    const zug = (x) => { p = imBild({ x: x.clientX - dx, y: x.clientY - dy }, el); setPlatz(p); };
    const los = () => {
      window.removeEventListener("pointermove", zug); window.removeEventListener("pointerup", los); window.removeEventListener("pointercancel", los);
      try { localStorage.setItem(schluessel, JSON.stringify(p)); } catch { /* egal */ }
    };
    window.addEventListener("pointermove", zug); window.addEventListener("pointerup", los); window.addEventListener("pointercancel", los);
  };
  const zurueck = () => { try { localStorage.removeItem(schluessel); } catch { /* egal */ } setPlatz(null); };
  return { platz, ref, ziehen, zurueck };
}
