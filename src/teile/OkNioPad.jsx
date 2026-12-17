// OK/n.i.O.-Pad im Prüfprotokoll (seit 1.1114.0, ersetzt die Knöpfe je Mass aus 1.1110.0).
// Patrick 7. Dezember 2026: „diese button sollen weg und nur einen roten und einen grünen
// links als pad zum klicken, und es springt automatisch zum nächsten, wie messmittel
// bewegbar machen“. Ein grosser grüner OK- und ein roter n.i.O.-Knopf füllen das aktuelle
// Messfeld und springen zum nächsten (gleiche Reihenfolge wie Enter/Winmux). Aktuell ist
// das zuletzt angetippte Feld, sonst das erste leere. Verschiebbar wie die
// Messmittel-Leiste (`useVerschiebbar`), Platz je Gerät in `oknio_platz`.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { alt } from "../bruecke.jsx";
import { useVerschiebbar } from "./verschiebbar.js";
import { sprungOrdnung } from "./winmux.js";

const FELD = "input[data-pbist], input[data-pbm], button[data-pbist], button[data-pbm]";
const ZIEL = "data-padziel";
const WAHL = "data-padwahl";
// Lage eines Feldes in seiner Tabelle (Zeile, Spalte) für das Rechteck beim Überziehen
function lage(el) {
  const td = el.closest("td"), tr = td && td.parentElement;
  return td && tr ? { t: el.closest("table"), r: tr.rowIndex, c: td.cellIndex } : null;
}
function rechteck(a, b) {
  const la = lage(a), lb = lage(b);
  if (!la || !lb || la.t !== lb.t) return [a];
  const r0 = Math.min(la.r, lb.r), r1 = Math.max(la.r, lb.r), c0 = Math.min(la.c, lb.c), c1 = Math.max(la.c, lb.c);
  return felderVon(a).filter((x) => { const l = lage(x); return l && l.r >= r0 && l.r <= r1 && l.c >= c0 && l.c <= c1; });
}
const istFeld = (el) => !!(el && el.matches && el.matches(FELD) && !el.disabled && el.closest("#pb-blatt"));
const leer = (el) => !String((el.tagName === "INPUT" ? el.value : el.dataset.wert) ?? "").trim();
// Alle Felder derselben Tabelle in der Reihenfolge im Blatt (wie Enter springt)
function felderVon(el) {
  const ort = (el && el.closest("table")) || document.getElementById("pb-blatt");
  return ort ? [...ort.querySelectorAll(FELD)].filter((x) => !x.disabled && x.offsetParent !== null) : [];
}

// Pfeiltasten: nächstes Feld in der Richtung nach Lage auf dem Bildschirm, so geht es
// auch über Tabellen mit zusammengefassten Zellen (AQL, Teile in Spalten)
const PFEILE = { ArrowUp: "o", ArrowDown: "u", ArrowLeft: "l", ArrowRight: "r" };
function nachbar(el, r) {
  const a = el.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best = null, bestWert = Infinity;
  for (const x of felderVon(el)) {
    if (x === el) continue;
    const b = x.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const dx = bx - ax, dy = by - ay;
    const gleicheZeile = Math.abs(dy) < Math.max(a.height, b.height) / 2;
    let haupt, neben;
    if (r === "u" || r === "o") {
      if (gleicheZeile || (r === "u" ? dy <= 0 : dy >= 0)) continue;
      haupt = Math.abs(dy); neben = Math.abs(dx);
    } else {
      // links/rechts nur in derselben Zeile, wie Excel am Rand stehen bleibt
      if (!gleicheZeile || (r === "r" ? dx <= 0 : dx >= 0)) continue;
      haupt = Math.abs(dx); neben = Math.abs(dy);
    }
    // Hoch/runter: zuerst die nächste Zeile, darin die Spalte am nächsten zur alten Lage
    const wert = r === "u" || r === "o" ? Math.round(haupt / 8) * 100000 + neben : haupt;
    if (wert < bestWert) { bestWert = wert; best = x; }
  }
  return best;
}
// Textcursor am Rand (oder ganzer Wert markiert): dann springt ← → ins Nachbarfeld
function randErreicht(el, r) {
  const v = el.value || "";
  let a, b;
  try { a = el.selectionStart; b = el.selectionEnd; } catch { return true; }
  if (a == null) return true;
  if (!v || (a === 0 && b === v.length)) return true;
  if (a !== b) return false;
  return r === "l" ? a === 0 : a === v.length;
}
// Entf leert das ganze Feld, ausser der Cursor steht mitten im Wert (dann Zeichen löschen)
function ganzOderEnde(el) {
  const v = el.value || "";
  let a, b;
  try { a = el.selectionStart; b = el.selectionEnd; } catch { return true; }
  if (a == null || !v) return true;
  return (a === 0 && b === v.length) || (a === b && a === v.length);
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
  // Mehrere Felder markieren (seit 1.1115.0, Patrick: „man sol auch so felder markieren
  // können und dan button drück das man nicht alle einzl machen muss“): mit der Maus oder
  // dem Finger über die Felder ziehen (Rechteck), Strg/⌘-Klick nimmt einzelne dazu,
  // Shift-Klick ein Rechteck ab dem letzten Feld. Ein Tipp aufs Pad füllt dann alle.
  const wahl = useRef([]);
  const wahlSetzen = (liste) => {
    wahl.current.forEach((x) => x.removeAttribute(WAHL));
    wahl.current = liste;
    wahl.current.forEach((x) => x.setAttribute(WAHL, ""));
    setN((n) => n + 1);
  };
  useEffect(() => {
    let start = null, gezogen = false, klickWeg = false;
    const rein = (e) => { if (istFeld(e.target)) markieren(e.target); };
    const runter = (e) => {
      const el = e.target.closest ? e.target.closest(FELD) : null;
      if (!istFeld(el)) {
        // Klick ausserhalb (nicht aufs Pad) hebt die Markierung auf
        if (wahl.current.length && !(e.target.closest && e.target.closest("#okp-pad"))) wahlSetzen([]);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        e.preventDefault(); klickWeg = true;
        // Shift nimmt das zuletzt angetippte Feld als Anfang, Strg nur die Markierung
        const basis = wahl.current.length ? wahl.current : (e.shiftKey && ziel.current && ziel.current.isConnected ? [ziel.current] : []);
        let neu;
        if (e.shiftKey && basis.length) neu = [...new Set([...basis, ...rechteck(basis[basis.length - 1], el)])];
        else neu = basis.includes(el) ? basis.filter((x) => x !== el) : [...basis, el];
        wahlSetzen(neu); markieren(el);
        return;
      }
      if (wahl.current.length) wahlSetzen([]);
      markieren(el);
      start = el; gezogen = false;
    };
    const bewegt = (x, y, ev) => {
      if (!start) return;
      const hier = document.elementFromPoint(x, y);
      const el = hier && hier.closest ? hier.closest(FELD) : null;
      if (!istFeld(el)) return;
      if (el !== start || gezogen) {
        if (ev && ev.cancelable) ev.preventDefault();
        if (!gezogen && document.activeElement && document.activeElement.blur) document.activeElement.blur();
        gezogen = true;
        wahlSetzen(rechteck(start, el));
      }
    };
    const zug = (e) => { if (e.pointerType === "mouse") bewegt(e.clientX, e.clientY, e); };
    // Finger: ab einem Feld gezogen markiert statt die Seite zu rollen
    const fingerStart = (e) => { const el = e.target.closest ? e.target.closest(FELD) : null; if (!istFeld(el)) start = null; };
    const fingerZug = (e) => {
      if (!start || e.touches.length !== 1) return;
      e.preventDefault();
      bewegt(e.touches[0].clientX, e.touches[0].clientY, null);
    };
    const hoch = () => { if (gezogen) klickWeg = true; start = null; gezogen = false; setTimeout(() => { klickWeg = false; }, 0); };
    // Nach dem Ziehen oder Strg-Klick schaltet ein Abhak-Knopf nicht noch um
    const klick = (e) => { if (klickWeg) { e.stopPropagation(); e.preventDefault(); klickWeg = false; } };
    // Pfeiltasten und Entf wie in Excel (seit 1.1120.0, Patrick: „man soll sich per
    // pfeiltasten herumbewegen können im bericht und mit delete taste soll das feld
    // geleert werden“). Shift + Pfeil zieht die Markierung auf, Entf leert das Feld bzw.
    // alle markierten. Steht der Textcursor mitten im Wert, bewegen ← → den Cursor im Text
    // (wie Excel beim Bearbeiten); am Rand oder bei ganz markiertem Wert springen sie.
    let anker = null, ende = null;
    const taste = (e) => {
      if (e.defaultPrevented) return;
      if (e.key === "Escape") { if (wahl.current.length) { e.preventDefault(); wahlSetzen([]); } return; }
      const pfeil = PFEILE[e.key];
      const entf = e.key === "Delete" || e.key === "Backspace";
      if ((!pfeil && !entf) || e.ctrlKey || e.altKey || e.metaKey) return;
      // Ausgangsfeld: das Feld mit dem Cursor, sonst (iPad mit Tastatur, nach dem Ziehen)
      // das markierte Feld, solange kein anderes Eingabefeld den Cursor hat
      const t = e.target;
      let el = istFeld(t) ? t : null;
      if (!el && (t === document.body || t === document.documentElement) && ziel.current && ziel.current.isConnected && istFeld(ziel.current)) el = ziel.current;
      if (!el) return;
      const text = el.tagName === "INPUT";
      if (entf) {
        if (wahl.current.length) {
          e.preventDefault();
          wahl.current.filter((x) => x.isConnected && !x.disabled).forEach((x) => x.dispatchEvent(new CustomEvent("pbpad", { detail: "" })));
          return;
        }
        // Rücktaste im Zahlenfeld bleibt die gewohnte Rücktaste
        if (text && e.key === "Backspace") return;
        if (text && !ganzOderEnde(el)) return;
        e.preventDefault();
        el.dispatchEvent(new CustomEvent("pbpad", { detail: "" }));
        return;
      }
      if (text && !e.shiftKey && (pfeil === "l" || pfeil === "r") && !randErreicht(el, pfeil)) return;
      const von = e.shiftKey ? (ende && ende.isConnected ? ende : el) : el;
      const neu = nachbar(von, pfeil);
      e.preventDefault();
      if (e.shiftKey) {
        if (!wahl.current.length || !anker || !anker.isConnected) anker = el;
        if (!neu) return;
        ende = neu;
        wahlSetzen(rechteck(anker, neu));
        return;
      }
      anker = null; ende = null;
      if (wahl.current.length) wahlSetzen([]);
      if (!neu) return;
      markieren(neu);
      if (neu.tagName === "INPUT") { neu.focus(); try { neu.select(); } catch { /* egal */ } } else neu.focus();
      neu.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    document.addEventListener("focusin", rein, true);
    document.addEventListener("pointerdown", runter, true);
    document.addEventListener("pointermove", zug, true);
    const mausHoch = (e) => { if (e.pointerType === "mouse") hoch(); };
    document.addEventListener("pointerup", mausHoch, true);
    document.addEventListener("pointercancel", mausHoch, true);
    document.addEventListener("touchstart", fingerStart, { capture: true, passive: true });
    document.addEventListener("touchmove", fingerZug, { capture: true, passive: false });
    document.addEventListener("touchend", hoch, true);
    document.addEventListener("click", klick, true);
    document.addEventListener("keydown", taste, true);
    return () => {
      document.removeEventListener("focusin", rein, true);
      document.removeEventListener("pointerdown", runter, true);
      document.removeEventListener("pointermove", zug, true);
      document.removeEventListener("pointerup", mausHoch, true);
      document.removeEventListener("pointercancel", mausHoch, true);
      document.removeEventListener("touchstart", fingerStart, { capture: true });
      document.removeEventListener("touchmove", fingerZug, { capture: true });
      document.removeEventListener("touchend", hoch, true);
      document.removeEventListener("click", klick, true);
      document.removeEventListener("keydown", taste, true);
      if (ziel.current) ziel.current.removeAttribute(ZIEL);
      wahl.current.forEach((x) => x.removeAttribute(WAHL));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
    const liste = wahl.current.filter((x) => x.isConnected && !x.disabled);
    if (liste.length) {
      liste.forEach((x) => x.dispatchEvent(new CustomEvent("pbpad", { detail: v })));
      const letztes = liste.reduce((a, x) => (a.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING ? x : a));
      wahlSetzen([]);
      const alle = felderVon(letztes), danach = alle.slice(alle.indexOf(letztes) + 1);
      markieren(danach.find(leer) || danach[0] || null);
      return;
    }
    let el = ziel.current;
    if (!el || !el.isConnected || el.disabled) {
      const alle = felderVon(null);
      el = alle.find(leer) || null;
    }
    if (!el) { alt.meldung("Kein leeres Feld mehr. Zuerst ins Feld tippen, das geändert werden soll.", "warn"); return; }
    const hatteCursor = document.activeElement === el;
    // flushSync: füllt der Wert gleich die ganze Spalte (AQL Lehren-Mass), sieht der
    // Sprung unten schon die gefüllten Felder und geht ins nächste leere
    flushSync(() => { el.dispatchEvent(new CustomEvent("pbpad", { detail: v })); });
    // Weiter zum nächsten Feld: zuerst das nächste leere, sonst das nächste
    // Reihenfolge wie Enter/Winmux, auch die Sprungrichtung (seit 1.1294.0)
    const alle = sprungOrdnung(felderVon(el), el), i = alle.indexOf(el), danach = alle.slice(i + 1);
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
      {wahl.current.length ? <div className="okp-wahl" id="okp-wahl">{wahl.current.length} Felder</div> : null}
      <button type="button" className="okp-ok" id="okp-ok" title="Aktuelles Feld mit OK ausfüllen, weiter zum nächsten" onMouseDown={fokusBleibt} onClick={() => tipp("OK")}>OK</button>
      <button type="button" className="okp-nio" id="okp-nio" title="Aktuelles Feld mit n.i.O. ausfüllen, weiter zum nächsten" onMouseDown={fokusBleibt} onClick={() => tipp("n.i.O.")}>n.i.O.</button>
    </aside>, document.body);
}
