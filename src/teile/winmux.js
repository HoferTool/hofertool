// =================================================================
//  Winmux in den Prüfberichten (seit 1.1096.0, Wunsch Patrick
//  6. Dezember 2026). Winmux schickt Messwerte wie Tastatureingaben ins
//  aktive Feld, z. B. „+00009.002000“. Im Feld soll „9.002“ stehen und
//  der Cursor gleich ins nächste Messfeld springen.
//
//  Reihenfolge (Patrick: „immer nach links springen und dann runter“):
//  in der Tabelle in Lese-Reihenfolge, also zuerst seitwärts zur nächsten
//  Spalte, am Zeilenende runter in die nächste Zeile. Dabei wird das
//  nächste LEERE Messfeld gesucht, so landet man bei LL und Zwischen-
//  kontrolle automatisch in der neuen (leeren) Messung und nie in einem
//  schon ausgefüllten Feld. Gibt es kein leeres mehr, geht es einfach ins
//  nächste Feld.
//
//  Wie Winmux abschliesst, ist je nach Einstellung verschieden (Enter,
//  Tab oder nichts). Darum: Enter und Tab räumen auf und springen; kommt
//  nach einem vollständigen Winmux-Wert nichts, springt es nach kurzer
//  Pause von selbst. Eingetippte Zahlen bleiben, wie sie sind.
// =================================================================

// Messfelder: Ist-Felder (Erstteil, Zwischen, End, AQL Tabelle 1, LL)
// und die Einzelmessungen der AQL Tabelle 2
const MESSFELD = "input[data-pbist], input[data-pbm]";

// Vollständiger Winmux-Wert: Vorzeichen, mehrere Stellen, Punkt, Nachkommastellen
const WINMUX_GANZ = /^[+-]\d{4,}[.,]\d{3,}$/;

// „+00009.002000“ → „9.002“, „-00000.004000“ → „0.004“, „+00010.000000“ → „10“.
// Nur Werte im Winmux-Muster (Vorzeichen + oder führende Nullen) werden
// angefasst, damit von Hand Getipptes nicht verändert wird.
export function winmuxWert(text) {
  const s = String(text ?? "").trim();
  const m = /^([+-]?)(\d+)(?:[.,](\d*))?$/.exec(s);
  if (!m) return s;
  const [, vz, ganz, nach = ""] = m;
  if (vz !== "+" && !/^0\d/.test(ganz) && !(vz === "-" && /^0\d/.test(ganz))) return s;
  const g = ganz.replace(/^0+(?=\d)/, "");
  const n = nach.replace(/0+$/, "");
  const zahl = g + (n ? "." + n : "");
  // Vorzeichen immer weg, auch Minus (Patrick 6. Dezember 2026: „mach minus raus,
  // man kann ja wenns nötig ist noch manuell machen“). Von Hand getipptes
  // „-0.004“ bleibt, weil es nicht im Winmux-Muster steht.
  // Null als „0.000“ (Patrick 6. Dezember 2026: „0 soll als 0.000 dort stehen“)
  return zahl === "0" ? "0.000" : zahl;
}

// Nur vollständige Winmux-Werte aufräumen (für Anzeige, PDF und schon
// gespeicherte Werte); alles andere bleibt genau so stehen
export function winmuxAnzeige(text) {
  return typeof text === "string" && WINMUX_GANZ.test(text.trim()) ? winmuxWert(text) : text;
}
export const istWinmuxRoh = (text) => typeof text === "string" && WINMUX_GANZ.test(text.trim());

// Wert in ein React-Feld schreiben, so dass React es als Eingabe merkt
export function wertSetzen(el, v) {
  if (el.value === v) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(el, v);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

// Sprungrichtung (seit 1.1294.0, Patrick 17. Dezember 2026: „AQL Kontrolle … mit Pedal
// nach unten gehen und nicht wie bei Erstteilprüfung nach rechts … richtig auswählen
// können, soll aber schon vorgewählt sein je nach Art von Protokoll“).
// „rechts“ = Lese-Reihenfolge (seitwärts, am Zeilenende runter), „runter“ = Spalte für
// Spalte (in AQL Tabelle 2: gleiches Mass am nächsten Teil, am Ende nächstes Mass).
// Vorgewählt: AQL runter, sonst rechts; die Wahl merkt sich jedes Gerät je Protokollart.
const RICHTUNG_SCHLUESSEL = "pb_sprung_";
export const richtungStandard = (art) => (art === "aql" ? "runter" : "rechts");
export function richtungVon(art) {
  try {
    const r = localStorage.getItem(RICHTUNG_SCHLUESSEL + (art || "erstteil"));
    if (r === "rechts" || r === "runter") return r;
  } catch { /* egal */ }
  return richtungStandard(art);
}
const richtungHoerer = new Set();
export function richtungSetzen(art, r) {
  try { localStorage.setItem(RICHTUNG_SCHLUESSEL + (art || "erstteil"), r); } catch { /* egal */ }
  richtungHoerer.forEach((f) => f());
}
export function richtungAbo(f) { richtungHoerer.add(f); return () => richtungHoerer.delete(f); }
// Protokollart des offenen Blatts (data-pbart an der Blattseite)
export const artVon = (el) => ((el && el.closest && el.closest("[data-pbart]")) || { dataset: {} }).dataset.pbart || "";

// Felder in Sprung-Reihenfolge ordnen; „runter“ nach Lage auf dem Bildschirm
// (Spalte = linke Kante der Zelle), so stimmt es auch mit zusammengefassten Zellen
export function sprungOrdnung(alle, el) {
  if (richtungVon(artVon(el)) !== "runter") return alle;
  const lage = new Map(alle.map((x) => {
    const r = (x.closest("td, th") || x).getBoundingClientRect();
    return [x, { x: Math.round(r.left), y: Math.round(r.top) }];
  }));
  return [...alle].sort((a, b) => lage.get(a).x - lage.get(b).x || lage.get(a).y - lage.get(b).y);
}

export function naechstesMessfeld(el) {
  const tab = el.closest("table") || el.ownerDocument;
  const alle = sprungOrdnung([...tab.querySelectorAll(MESSFELD)].filter((x) => !x.disabled && x.offsetParent !== null), el);
  const i = alle.indexOf(el);
  if (i < 0) return null;
  const danach = alle.slice(i + 1);
  return danach.find((x) => !String(x.value || "").trim()) || danach[0] || null;
}

export function springen(el) {
  const ziel = naechstesMessfeld(el);
  if (!ziel) return;
  ziel.focus();
  try { ziel.select(); } catch { /* egal */ }
  ziel.scrollIntoView({ block: "nearest", inline: "nearest" });
}

let wartet = null; // { el, timer } – vollständiger Wert ohne Abschluss
let geradeGesprungen = 0; // Zeit des Selbst-Sprungs, um ein spätes Enter nicht doppelt zu zählen

function aufraeumen(el) {
  const neu = winmuxWert(el.value);
  if (neu !== el.value) wertSetzen(el, neu);
}

export function istMessfeld(el) {
  return el && el.matches && el.matches(MESSFELD) && !el.disabled;
}

function beiTaste(e) {
  const el = e.target;
  if (!istMessfeld(el) || e.defaultPrevented) return;
  if ((e.key !== "Enter" && e.key !== "Tab") || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
  if (wartet) { clearTimeout(wartet.timer); wartet = null; }
  e.preventDefault();
  // Winmux hat selbst schon weitergesprungen und schickt jetzt noch Enter/Tab
  if (Date.now() - geradeGesprungen < 600 && !String(el.value || "").trim()) { geradeGesprungen = 0; return; }
  aufraeumen(el);
  springen(el);
}

function beiEingabe(e) {
  const el = e.target;
  if (!istMessfeld(el)) return;
  if (wartet) { clearTimeout(wartet.timer); wartet = null; }
  if (!WINMUX_GANZ.test(String(el.value || "").trim())) return;
  // Winmux tippt Zeichen für Zeichen: kurz warten, ob noch Stellen oder Enter/Tab kommen
  const timer = setTimeout(() => {
    wartet = null;
    if (el.ownerDocument.activeElement !== el || !WINMUX_GANZ.test(String(el.value || "").trim())) return;
    aufraeumen(el);
    geradeGesprungen = Date.now();
    springen(el);
  }, 350);
  wartet = { el, timer };
}

// Verlässt man das Feld anders (Maus), wird der Wert trotzdem aufgeräumt
function beimVerlassen(e) {
  const el = e.target;
  if (!istMessfeld(el)) return;
  if (wartet && wartet.el === el) { clearTimeout(wartet.timer); wartet = null; }
  aufraeumen(el);
}

if (typeof document !== "undefined" && !window.__winmux) {
  window.__winmux = true;
  document.addEventListener("keydown", beiTaste, true);
  document.addEventListener("input", beiEingabe, true);
  document.addEventListener("focusout", beimVerlassen, true);
}
