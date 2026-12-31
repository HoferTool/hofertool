// =================================================================
//  SCHNELLRAD AUF DER PLANWAND
//  Lange auf einen Auftrag drücken (Maus oder Finger, etwa eine halbe
//  Sekunde still halten): Um den Zeiger erscheint ein Rad mit Zeichnung,
//  Einrichtblatt, WBG und Problem. Gedrückt halten, auf ein Feld fahren
//  und loslassen öffnet es direkt, ohne Auftragsfenster (Wunsch Patrick
//  31. Dezember 2026). Wer in der Mitte loslässt, kann danach noch
//  ein Feld antippen; ein Klick daneben oder Escape schliesst das Rad.
//
//  Solange das Rad offen ist, gehört die Geste ihm: Der Balken lässt
//  sich dann nicht verschieben, auch nicht nach langem Warten
//  (radGeste() fragt balkenVerhalten in app.js ab). Verschoben wird
//  wie bisher, indem man gleich losfährt.
//
//  Externe bekommen das Rad auch, mit allen vier Feldern (Entscheid
//  Patrick 31. Dezember 2026: „Ja, alles“).
// =================================================================
import { alt } from "../bruecke.jsx";

const HALTEN_MS = 500;
const INNEN = 38;           // leere Mitte
const AUSSEN = 128;         // äusserer Rand der Kreisstücke
const LUECKE = 2.5;         // Grad Abstand zwischen den Stücken
const RADIUS = (INNEN + AUSSEN) / 2;   // dort steht die Schrift
const MITTE = 26;           // innerhalb davon ist nichts gewählt

const FELDER = [
  { id: "zeichnung", text: "Zeichnung", zeichen: "📐", winkel: -90 },
  { id: "einrichtblatt", text: "Einrichtblatt", zeichen: "🛠", winkel: 0 },
  { id: "wbg", text: "WBG", zeichen: "📄", winkel: 90 },
  { id: "problem", text: "Problem", zeichen: "⚠", winkel: 180 },
];

let letztesB = null;
let warten = null;          // { timer, x, y, art, id, el }
let rad = null;             // { el, x, y, auftrag, gewaehlt, gedrueckt }
let geste = false;          // die laufende Geste hat das Rad geöffnet

// Für balkenVerhalten: gehört die laufende Geste dem Rad?
export function radGeste() { return geste || !!rad; }
export function radOffen() { return !!rad; }

// Liegt der Zeiger auf einem Feld, gilt das. Sonst zählt die Richtung,
// in die man vom Startpunkt aus gefahren ist; am Bildrand ist das Rad
// nämlich ins Bild gerückt und seine Mitte liegt nicht unter dem Finger.
// Beim Antippen im offenen Rad ist der Start die Mitte des Rads.
function feldAn(x, y) {
  if (!rad) return null;
  // Noch am Startpunkt: nichts gewählt, auch wenn dort ein Feld liegt
  if (Math.hypot(x - rad.sx, y - rad.sy) < MITTE) return null;
  const unter = document.elementFromPoint(x, y);
  const feld = unter && unter.closest && unter.closest("[data-radfeld]");
  if (feld) return feld.dataset.radfeld;
  const dx = x - rad.sx, dy = y - rad.sy;
  const weit = Math.hypot(dx, dy);
  if (weit < MITTE || weit > RADIUS + 70) return null;
  const w = Math.atan2(dy, dx) * 180 / Math.PI;
  // Nächstes Feld nach Winkel
  let best = null, bestAbst = 999;
  for (const f of FELDER) {
    let d = Math.abs(((w - f.winkel) % 360 + 540) % 360 - 180);
    if (d < bestAbst) { bestAbst = d; best = f; }
  }
  return best ? best.id : null;
}

function markieren(id) {
  if (!rad) return;
  rad.gewaehlt = id;
  rad.el.querySelectorAll("[data-radfeld]").forEach((k) =>
    k.classList.toggle("schnellrad__feld--an", k.dataset.radfeld === id));
}

function zu() {
  if (!rad) return;
  rad.el.remove();
  rad = null;
  document.documentElement.classList.remove("schnellrad-offen");
}

function wartenWeg() {
  if (warten) clearTimeout(warten.timer);
  warten = null;
}

function oeffnen() {
  const w = warten;
  warten = null;
  if (!w) return;
  // Hat das Verschieben oder das Ziehen am Griff schon begonnen, kein Rad
  if (document.querySelector(".pw-balken--zieht, .pw-balken--groesse, .pw-tafel--zieht")) return;
  const auftrag = ((alt.plan && alt.plan.auftraege) || []).find((j) => j.id === w.id);
  if (!auftrag) return;
  geste = true;
  if (w.art === "touch") alt.plan.zugInGeste = true;   // kein Blättern beim Loslassen
  const sel = window.getSelection && window.getSelection();
  if (sel) sel.removeAllRanges();
  if (navigator.vibrate) navigator.vibrate(25);

  // Ganz im Bild halten, auch am Rand und am Handy
  const rand = AUSSEN + 8;
  const x = Math.max(rand, Math.min(window.innerWidth - rand, w.x));
  const y = Math.max(rand, Math.min(window.innerHeight - rand, w.y));

  const el = document.createElement("div");
  el.className = "schnellrad";
  el.style.left = x + "px";
  el.style.top = y + "px";
  // Vier Kreisstücke um eine leere Mitte, nur Text (Wunsch Patrick
  // 31. Dezember 2026: „in der Mitte nix, keine Bilder, Teilkreis-Felder,
  // nicht so Blöcke, etwas durchsichtiger“)
  const punkt = (r, w) => (Math.cos(w * Math.PI / 180) * r).toFixed(1) + " " + (Math.sin(w * Math.PI / 180) * r).toFixed(1);
  const stueck = (w) => {
    const a = w - 45 + LUECKE, z = w + 45 - LUECKE;
    return "M" + punkt(AUSSEN, a) + " A" + AUSSEN + " " + AUSSEN + " 0 0 1 " + punkt(AUSSEN, z)
      + " L" + punkt(INNEN, z) + " A" + INNEN + " " + INNEN + " 0 0 0 " + punkt(INNEN, a) + " Z";
  };
  const g = AUSSEN + 2;
  el.innerHTML = '<svg class="schnellrad__svg" width="' + 2 * g + '" height="' + 2 * g + '" viewBox="' + (-g) + " " + (-g) + " " + 2 * g + " " + 2 * g + '">'
    + FELDER.map((f) => {
      const t = punkt(RADIUS, f.winkel).split(" ");
      return '<g class="schnellrad__feld" data-radfeld="' + f.id + '"><path d="' + stueck(f.winkel) + '"/>'
        + '<text x="' + t[0] + '" y="' + t[1] + '" text-anchor="middle" dominant-baseline="central">' + f.text + "</text></g>";
    }).join("") + "</svg>";
  document.body.appendChild(el);
  document.documentElement.classList.add("schnellrad-offen");
  rad = { el, x, y, sx: w.x, sy: w.y, auftrag, gewaehlt: null, gedrueckt: true };
}

async function ausfuehren(id, auftrag) {
  const b = letztesB;
  const nr = auftrag.job_number || "";
  try {
    if (id === "zeichnung") {
      const adresse = auftrag.drawing_url || await alt.zeichnungAnheften(auftrag);
      alt.dokZeigen({ art: "zeichnung", hoco: nr || null, titel: "Zeichnung " + nr, adresse: adresse || null });
    } else if (id === "wbg") {
      alt.dokZeigen({ art: "wbg", hoco: nr || null, auftragId: auftrag.id, fa: auftrag.fa_nr,
        titel: "WBG " + nr, adresse: auftrag.wbg_url || null });
    } else if (id === "einrichtblatt") {
      if (!nr) { alt.meldung("Dieser Auftrag hat keine HOCO Nr., darum gibt es kein Einrichtblatt.", "warn"); return; }
      const m = ((alt.prod && alt.prod.maschinen) || []).find((x) => x.id === auftrag.machine_id);
      alt.einrichtblattPdfOeffnen(nr, m && m.type_id, nr, {
        // Bearbeiten geht in der Produktion, wie aus dem Auftragsfenster
        bearbeitenAnders: async (h, t, a) => {
          const { blattInProduktionBearbeiten } = await import("../einrichtblatt/Blatt.jsx");
          blattInProduktionBearbeiten(h, t, a);
        } });
    } else if (id === "problem") {
      alt.problemMelden(b, auftrag);
    }
  } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

// Nach dem Loslassen schickt der Browser noch einen Klick; der darf
// weder den Balken anklicken noch im eben geöffneten Fenster landen.
function klickSchlucken() {
  const bis = Date.now() + 700;
  const weg = (e) => {
    window.removeEventListener("click", weg, true);
    if (Date.now() > bis) return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", weg, true);
  setTimeout(() => window.removeEventListener("click", weg, true), 800);
}

let angemeldet = false;
export function schnellRadAnmelden(b) {
  letztesB = b;
  if (angemeldet) return;
  angemeldet = true;

  window.addEventListener("pointerdown", (e) => {
    if (rad) {
      // Rad steht offen (in der Mitte losgelassen): Feld antippen oder daneben schliessen
      const feld = e.target.closest && e.target.closest("[data-radfeld]");
      e.preventDefault();
      e.stopPropagation();
      if (feld) { rad.gedrueckt = true; rad.sx = rad.x; rad.sy = rad.y; markieren(feld.dataset.radfeld); }
      else if (e.target.closest && e.target.closest(".schnellrad")) { rad.gedrueckt = true; markieren(null); }
      else { zu(); geste = true; klickSchlucken(); }
      return;
    }
    geste = false;
    wartenWeg();
    if (e.button !== undefined && e.button !== 0) return;
    const el = e.target.closest && e.target.closest(".pw-tafel [data-auftrag]");
    if (!el || e.target.closest("[data-griff]")) return;
    warten = { x: e.clientX, y: e.clientY, art: e.pointerType || "mouse", id: el.dataset.auftrag,
      timer: setTimeout(oeffnen, HALTEN_MS) };
  }, true);

  window.addEventListener("pointermove", (e) => {
    if (warten) {
      // Gleich losgefahren heisst verschieben (Maus) oder wischen (Finger)
      const spiel = warten.art === "touch" ? 12 : 6;
      if (Math.abs(e.clientX - warten.x) > spiel || Math.abs(e.clientY - warten.y) > spiel) wartenWeg();
      return;
    }
    if (!rad || !rad.gedrueckt) return;
    markieren(feldAn(e.clientX, e.clientY));
  }, true);

  window.addEventListener("pointerup", (e) => {
    wartenWeg();
    if (!rad) return;
    const id = rad.gedrueckt ? (feldAn(e.clientX, e.clientY) || rad.gewaehlt) : null;
    rad.gedrueckt = false;
    // In der Mitte losgelassen: Rad bleibt offen, daneben schliesst es
    if (!id) {
      const mitte = Math.hypot(e.clientX - rad.sx, e.clientY - rad.sy) < MITTE
        || Math.hypot(e.clientX - rad.x, e.clientY - rad.y) < MITTE;
      markieren(null); klickSchlucken();
      if (!mitte) zu();
      return;
    }
    const auftrag = rad.auftrag;
    zu();
    klickSchlucken();
    ausfuehren(id, auftrag);
  }, true);

  window.addEventListener("pointercancel", () => {
    wartenWeg();
    if (rad) rad.gedrueckt = false;
  }, true);

  // Mit dem Finger: Solange das Rad offen ist, scrollt die Wand nicht,
  // und das lange Drücken bringt kein Menü des Browsers.
  window.addEventListener("touchmove", (e) => {
    if (rad && e.cancelable) e.preventDefault();
  }, { passive: false, capture: true });
  window.addEventListener("contextmenu", (e) => {
    if (rad || warten) e.preventDefault();
  }, true);

  window.addEventListener("keydown", (e) => {
    if (!rad || e.key !== "Escape" || e.defaultPrevented) return;
    e.preventDefault();
    e.stopPropagation();
    zu();
  }, true);

  // Wird die Seite gewechselt, steht kein Rad mehr herum
  window.addEventListener("hashchange", () => { wartenWeg(); zu(); });
}
