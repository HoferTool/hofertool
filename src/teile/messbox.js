// =================================================================
//  Messbox direkt im Browser, ohne Winmux (seit 1.1098.0, Wunsch Patrick
//  6. Dezember 2026: „würde es per Tool gehen zu switchen, also ganz ohne
//  Winmux am besten“).
//
//  Am QS-Platz hängt eine Metro Mux4 (vier Mitutoyo-Digimatic-Kabel) per
//  USB. Sie meldet sich in Windows als serieller Anschluss (COM-Port,
//  9600 Baud, 8N1). Chrome und Edge können diesen mit Web Serial direkt
//  lesen; Winmux tippte die Werte bisher nur als Tastatur ins Feld.
//
//  Protokoll laut Anleitung der Mux4:
//   - Antwort je Messung: „V2:#mm#######-00001.250000“ + CR LF
//     (Gerät, Einheit, Toleranz, Vorzeichen, 5 + 6 Stellen)
//   - Fehler: „N12:E1“ (E1 Verbindung, E3 Lesefehler)
//   - „@*N2“ CR LF wählt Gerät 2 (Fusspedal und „Messen“ lesen dann dieses)
//   - „@*LD“ CR LF liest das gewählte Gerät
//   - „@*R“ CR LF zurück zum Normalbetrieb: jedes Gerät sendet mit seiner
//     eigenen Taste, ohne dass man etwas anwählen muss.
//  Darum muss man im Normalfall gar nichts mehr umschalten: Taste am
//  Messmittel drücken, der Wert landet im Messfeld mit dem Cursor.
// =================================================================

import { winmuxWert, wertSetzen, springen, istMessfeld } from "./winmux.js";

const NAMEN_SCHLUESSEL = "messbox_namen"; // je Gerät (Browser) die Namen der Anschlüsse
const WAHL_SCHLUESSEL = "messbox_wahl";

export const hatSerial = () => typeof navigator !== "undefined" && !!navigator.serial;

let port = null;
let leser = null;
let zustand = "aus"; // aus | verbinde | an | fehler
let zustandText = "";
let letzter = null; // { kanal, wert, zeit }
let letztesFeld = null; // zuletzt angetipptes Messfeld
const hoerer = new Set();

function melden() { for (const h of hoerer) { try { h(); } catch { /* egal */ } } }
export function messboxAbo(fn) { hoerer.add(fn); return () => hoerer.delete(fn); }
export function messboxZustand() { return { zustand, text: zustandText, letzter, wahl: wahlLesen(), namen: namenLesen() }; }

export function namenLesen() {
  try { return { 1: "", 2: "", 3: "", 4: "", ...JSON.parse(localStorage.getItem(NAMEN_SCHLUESSEL) || "{}") }; } catch { return { 1: "", 2: "", 3: "", 4: "" }; }
}
export function namenAblegen(n) { try { localStorage.setItem(NAMEN_SCHLUESSEL, JSON.stringify(n)); } catch { /* egal */ } melden(); }
export const kanalName = (k) => namenLesen()[k] || "Gerät " + k;
function wahlLesen() { try { return localStorage.getItem(WAHL_SCHLUESSEL) || "alle"; } catch { return "alle"; } }

// Eine Zeile der Box lesen. Gibt { kanal, wert, einheit } oder { fehler } zurück.
export function zeileLesen(zeile) {
  const s = String(zeile || "").trim();
  const v = /^V(\d+):(.*)$/.exec(s);
  if (v) {
    const z = /([+-]?)(\d+(?:[.,]\d+)?)\s*$/.exec(v[2]);
    if (!z) return null;
    // Gleiche Aufbereitung wie bei Winmux: „-00001.250000“ → „1.25“ (ohne Vorzeichen, Patrick)
    const roh = (z[1] || "+") + z[2].replace(",", ".");
    const einheit = (v[2].split("#").filter(Boolean)[0] || "").trim();
    return { kanal: Number(v[1]), wert: winmuxWert(roh), einheit: /\d/.test(einheit) ? "" : einheit };
  }
  const f = /^N(\d)(\d)?:E(\d)/.exec(s);
  if (f) return { fehler: f[3] === "1" ? "keine Verbindung zum Messmittel an Anschluss " + f[2] : "Lesefehler an Anschluss " + (f[2] || f[1]) };
  return null;
}

// Wert ins Messfeld schreiben: das Feld mit dem Cursor, sonst das zuletzt
// angetippte; danach wie bei Winmux ins nächste leere Messfeld springen.
export function wertEintragen(wert) {
  let el = document.activeElement;
  if (!istMessfeld(el)) el = letztesFeld && letztesFeld.isConnected && istMessfeld(letztesFeld) ? letztesFeld : null;
  if (!el) return false;
  wertSetzen(el, wert);
  springen(el);
  return true;
}

let beiOhneFeld = null; // Meldung, wenn kein Messfeld offen ist (setzt die Oberfläche)
export function ohneFeldMelden(fn) { beiOhneFeld = fn; }

function zeileVerarbeiten(zeile) {
  const r = zeileLesen(zeile);
  if (!r) return;
  if (r.fehler) { zustandText = r.fehler; melden(); return; }
  letzter = { ...r, zeit: Date.now() };
  zustandText = "";
  if (!wertEintragen(r.wert) && beiOhneFeld) beiOhneFeld(r);
  melden();
}

async function schreiben(text) {
  if (!port || !port.writable) return;
  const w = port.writable.getWriter();
  try { await w.write(new TextEncoder().encode(text + "\r\n")); } finally { w.releaseLock(); }
}

// Gerät wählen: „alle“ = Normalbetrieb (Taste am Messmittel), 1–4 = dieses
// Gerät für Fusspedal und Knopf „Messen“
export async function geraetWaehlen(wahl) {
  try { localStorage.setItem(WAHL_SCHLUESSEL, String(wahl)); } catch { /* egal */ }
  melden();
  if (wahl === "alle") await schreiben("@*R");
  else await schreiben("@*N" + wahl);
}
export async function jetztMessen() {
  const w = wahlLesen();
  if (w === "alle") return false;
  await schreiben("@*LD");
  return true;
}

async function lesen() {
  const dec = new TextDecoder();
  let puffer = "";
  while (port && port.readable) {
    leser = port.readable.getReader();
    try {
      for (;;) {
        const { value, done } = await leser.read();
        if (done) break;
        puffer += dec.decode(value, { stream: true });
        let i;
        while ((i = puffer.search(/[\r\n]/)) >= 0) {
          const z = puffer.slice(0, i);
          puffer = puffer.slice(i + 1);
          if (z.trim()) zeileVerarbeiten(z);
        }
        if (puffer.length > 200) puffer = "";
      }
    } catch { /* Gerät gezogen oder Lesefehler: unten aufräumen */ } finally {
      try { leser.releaseLock(); } catch { /* egal */ }
      leser = null;
    }
    break;
  }
  if (zustand === "an") { zustand = "aus"; zustandText = "Messbox getrennt"; port = null; melden(); }
}

async function oeffnen(p) {
  zustand = "verbinde"; zustandText = ""; melden();
  try {
    await p.open({ baudRate: 9600, dataBits: 8, parity: "none", stopBits: 1 });
  } catch (f) {
    zustand = "fehler";
    zustandText = /already open|InvalidState|Failed to open/i.test(String(f && f.message || f))
      ? "Messbox ist belegt. Winmux schliessen (oder anderes Fenster), dann nochmals."
      : "Messbox liess sich nicht öffnen: " + (f && f.message || f);
    melden();
    return false;
  }
  port = p; zustand = "an"; melden();
  lesen();
  const w = wahlLesen();
  try { await geraetWaehlen(w); } catch { /* egal */ }
  return true;
}

// Erstes Mal: Browser fragt, welcher Anschluss (einmal je PC, danach merkt er es)
export async function messboxVerbinden() {
  if (!hatSerial()) return false;
  if (zustand === "an") return true;
  let p;
  try { p = await navigator.serial.requestPort(); } catch { return false; } // abgebrochen
  return oeffnen(p);
}

export async function messboxTrennen() {
  const p = port;
  zustand = "aus"; zustandText = ""; port = null; melden();
  try { if (leser) await leser.cancel(); } catch { /* egal */ }
  try { if (p) await p.close(); } catch { /* egal */ }
}

// Schon erlaubte Box still verbinden (beim Öffnen eines Protokolls und
// wenn sie eingesteckt wird); so muss man nach dem ersten Mal nichts tun.
export async function messboxStill() {
  if (!hatSerial() || zustand === "an" || zustand === "verbinde") return;
  try {
    const ports = await navigator.serial.getPorts();
    if (ports.length) await oeffnen(ports[0]);
  } catch { /* egal */ }
}

if (typeof document !== "undefined" && !window.__messbox) {
  window.__messbox = true;
  document.addEventListener("focusin", (e) => { if (istMessfeld(e.target)) letztesFeld = e.target; }, true);
  if (hatSerial()) navigator.serial.addEventListener("connect", () => { if (hoerer.size) messboxStill(); });
}
