// =================================================================
//  VORSCHAU IM EIGENEN FENSTER
//  Die Schnellvorschau beim Darüberfahren über einen Auftrag (und über
//  Ferien) kann in einem eigenen kleinen Browserfenster stehen, das man
//  hinstellt, wo man will, auch ausserhalb des HoferTools oder auf einem
//  anderen Bildschirm (Wunsch Patrick 3. November 2026: „das Fenster,
//  wenn man über die Aufträge fährt, in einem eigenen kleinen Tab“).
//
//  Ein- und ausgeschaltet mit dem Knopf oben auf der Planwand. Solange
//  das Fenster offen ist, zeigt es den Auftrag unter der Maus und bleibt
//  danach beim zuletzt gezeigten stehen; in der Planwand selbst geht
//  dann keine Vorschau mehr auf. Lage und Grösse merkt das Gerät.
//
//  Seit 1.380.1 bleibt es immer zuoberst (Patrick 3. November 2026:
//  „beim Verschieben der Zeitachse darf das Fenster nicht verschwinden“;
//  ein normales Browserfenster rutschte beim ersten Klick in die
//  Planwand hinter sie). Dafür das Bild-im-Bild-Fenster von Chrome und
//  Edge (Document Picture-in-Picture); wo es das nicht gibt, wie bisher
//  ein eigenes Browserfenster. Das Bild-im-Bild-Fenster geht beim
//  Neuladen zu, darum wartet das stündliche Neuladen, solange es offen
//  ist. Das normale Fenster holt die App nach dem Neuladen über seinen
//  Namen zurück. Schliessen des Fensters schaltet es aus, Abmelden
//  schliesst es.
//
//  Seit 1.1182.0 gehören an/aus, Lage und Grösse zur Person, nicht zum
//  Gerät (Wunsch Patrick 11. Dezember 2026: „bei neuem Anmelden
//  geschlossen und Position und Grösse nicht mehr wie eingestellt“).
//  Gespeichert in den Einstellungen am Konto (`vorschaufenster`), gilt
//  also auf jedem PC. Abmelden schliesst das Fenster, lässt es aber
//  „an“; nach der Anmeldung geht es auf der Planwand wieder auf. Ein
//  Bild-im-Bild-Fenster (und ein gesperrtes Pop-up) darf der Browser
//  nur nach einer Eingabe öffnen, darum dann beim ersten Klick oder
//  Tastendruck auf der Planwand.
// =================================================================
import { stileUebertragen } from "../teile/eigenesFenster.js";
import { alt } from "../bruecke.jsx";

const NAME = "hofer-vorschau";
const EINST = "vorschaufenster";
// Frühere Gerätewerte, werden einmal übernommen
const LAGE = "hofer.vorschauFenster.lage";
const AN = "hofer.vorschauFenster.an";

let w = null;
let pip = false;
let wache = null;
let warteAufKlick = null;
const zuhoerer = new Set();

const lesen = (k) => { try { return localStorage.getItem(k); } catch (f) { return null; } };

// Zustand der Person: { an, x, y, b, h }
let wartend = null;      // noch nicht ans Konto geschickt
let sendeUhr = null;
function zustand() {
  if (wartend) return { ...wartend };
  let z = null;
  try { z = JSON.parse(alt.einstellungWert(EINST, "") || "null"); } catch (f) { z = null; }
  if (z && typeof z === "object") return z;
  // Noch nichts am Konto: die alten Werte dieses Geräts übernehmen
  let lage = null;
  try { lage = JSON.parse(lesen(LAGE) || "null"); } catch (f) { lage = null; }
  return { ...(lage || {}), an: lesen(AN) === "1" };
}

export function vorschauFensterSichern() {
  if (!wartend) return;
  clearTimeout(sendeUhr); sendeUhr = null;
  const s = JSON.stringify(wartend);
  wartend = null;
  try { alt.einstellungAblegen(EINST, s); } catch (f) { /* ohne Konto */ }
}

// Nur Änderungen schreiben; beim Ziehen ändert die Lage laufend, darum
// erst nach drei Sekunden Ruhe ans Konto (Festplatte schonen)
function ablegen(teil, sofort) {
  const alt_ = zustand();
  const neu = { ...alt_, ...teil };
  if (JSON.stringify(neu) === JSON.stringify(alt_)) return;
  wartend = neu;
  clearTimeout(sendeUhr);
  if (sofort) vorschauFensterSichern();
  else sendeUhr = setTimeout(vorschauFensterSichern, 3000);
}

if (typeof window !== "undefined") window.addEventListener("pagehide", vorschauFensterSichern);

function lageMerken() {
  if (!w || w.closed) return;
  try {
    // Innenmasse: so will sie window.open und Bild im Bild wieder haben
    const lage = { b: w.innerWidth, h: w.innerHeight };
    if (!pip) { lage.x = w.screenX; lage.y = w.screenY; }
    if (lage.b > 50 && lage.h > 50) ablegen(lage);
  } catch (f) { /* egal */ }
}

function melden() { zuhoerer.forEach((f) => { try { f(!!vorschauFensterOffen()); } catch (e) { /* weiter */ } }); }

// Für den Knopf: meldet jede Änderung (offen / zu)
export function vorschauFensterBeobachten(f) {
  zuhoerer.add(f);
  return () => zuhoerer.delete(f);
}

export const vorschauFensterOffen = () => (w && !w.closed ? w : null);
export const vorschauImmerOben = () => !!(pip && vorschauFensterOffen());

// Das Dokument im Fenster neu aufbauen: Gestaltung, hell/dunkel und
// eine leere Fläche mit Hinweis
function aufbauen() {
  const d = w.document;
  if (!d.head) d.documentElement.appendChild(d.createElement("head"));
  if (!d.body) d.documentElement.appendChild(d.createElement("body"));
  d.head.innerHTML = "";
  d.body.innerHTML = "";
  d.title = "Vorschau – HoferTool";
  stileUebertragen(d);
  d.body.classList.add("vf-body");
  d.body.innerHTML = '<div class="vf-inhalt"><div class="vf-leer">Mit der Maus über einen Auftrag auf der Planwand fahren.</div></div>';
}

function wacheStarten() {
  clearInterval(wache);
  wache = setInterval(() => {
    if (!w || w.closed) {
      // Von Hand geschlossen: ausgeschaltet
      clearInterval(wache); wache = null; w = null; pip = false;
      ablegen({ an: false }, true);
      melden();
      return;
    }
    lageMerken();
  }, 1000);
}

function klickWarten(weg) {
  if (warteAufKlick) { warteAufKlick(); warteAufKlick = null; }
  if (weg) return;
  const los = (e) => {
    klickWarten(true);
    // Der Knopf selbst öffnet es schon
    if (e && e.target && e.target.closest && e.target.closest("#pw-vorschaufenster")) return;
    if (!vorschauFensterOffen() && zustand().an) oeffnen(true);
  };
  document.addEventListener("click", los, true);
  document.addEventListener("keydown", los, true);
  warteAufKlick = () => {
    document.removeEventListener("click", los, true);
    document.removeEventListener("keydown", los, true);
  };
}

// Öffnen. stumm: beim Wiederherstellen ohne Meldung über ein gesperrtes
// Pop-up, dann eben beim nächsten Klick.
async function oeffnen(stumm) {
  klickWarten(true);
  const lage = zustand();
  const b = lage.b || 300, h = lage.h || 520;
  // Zuerst das Fenster, das immer zuoberst bleibt. Wo es steht, merkt
  // sich der Browser selbst; die Grösse geben wir mit.
  const dpip = window.documentPictureInPicture;
  if (dpip && dpip.requestWindow && !(window.TEST && !window.TEST.bildImBild)) {
    try {
      w = await dpip.requestWindow({ width: b, height: h });
      pip = true;
      aufbauen();
      ablegen({ an: true }, true);
      wacheStarten();
      melden();
      return true;
    } catch (f) { w = null; pip = false; /* dann das normale Fenster */ }
  }
  const x = lage.x != null ? lage.x : window.screenX + 40, y = lage.y != null ? lage.y : window.screenY + 120;
  let neu = null;
  try { neu = window.open("", NAME, `popup=yes,width=${b},height=${h},left=${x},top=${y}`); } catch (f) { neu = null; }
  if (!neu) {
    if (!stumm) alt.meldung("Der Browser hat das Fenster blockiert. Oben rechts in der Adresszeile Pop-ups für das HoferTool erlauben.", "warn");
    return false;
  }
  w = neu;
  pip = false;
  aufbauen();
  ablegen({ an: true }, true);
  wacheStarten();
  melden();
  return true;
}

// Knopf: öffnen oder schliessen
export async function vorschauFensterUmschalten() {
  if (vorschauFensterOffen()) { vorschauFensterZu(); return; }
  await oeffnen(false);
}

// abmelden: Fenster schliessen, aber für die nächste Anmeldung „an“
// lassen (das Profil ist dann schon weg, darum nichts mehr speichern)
export function vorschauFensterZu(abmelden) {
  clearInterval(wache); wache = null;
  klickWarten(true);
  if (abmelden === true) {
    wartend = null; clearTimeout(sendeUhr);
    if (w && !w.closed) w.close();
  } else {
    if (w && !w.closed) { lageMerken(); w.close(); }
    ablegen({ an: false }, true);
  }
  w = null; pip = false;
  melden();
}

// Beim Abmelden zuerst aufrufen, solange das Profil noch da ist
export function vorschauFensterAbmelden() {
  lageMerken();
  vorschauFensterSichern();
}

// Auf der Planwand (nach Anmelden oder Neuladen): war das Fenster an,
// wieder öffnen. Ein noch offenes normales Fenster holt window.open über
// den Namen ohne Klick zurück; sonst geht es beim ersten Klick oder
// Tastendruck auf. Gibt eine Aufräumfunktion zurück.
export function vorschauFensterWiederholen() {
  if (vorschauFensterOffen() || !zustand().an) return () => {};
  if (alt.isMobil && alt.isMobil()) return () => {};
  const bip = window.documentPictureInPicture && !(window.TEST && !window.TEST.bildImBild);
  const aktiv = navigator.userActivation && navigator.userActivation.isActive;
  if (!bip || aktiv) {
    oeffnen(true).then((ok) => { if (!ok && !vorschauFensterOffen()) klickWarten(); });
  } else klickWarten();
  return () => klickWarten(true);
}

// Die fertige Vorschau (ein .pw-info) ins Fenster stellen statt in die
// Planwand. Gibt false zurück, wenn kein Fenster offen ist.
export function vorschauInsFenster(el) {
  const f = vorschauFensterOffen();
  if (!f) return false;
  const d = f.document;
  let platz = d.querySelector(".vf-inhalt");
  if (!platz) { aufbauen(); platz = d.querySelector(".vf-inhalt"); }
  // hell/dunkel und Themenfarbe können inzwischen gewechselt haben
  for (const a of document.body.attributes) if (a.name !== "class") d.body.setAttribute(a.name, a.value);
  d.body.className = document.body.className + " vf-body";
  platz.innerHTML = "";
  platz.appendChild(el);
  el.classList.add("pw-info--eigen");
  return true;
}

export const imVorschauFenster = (el) => !!(el && el.classList && el.classList.contains("pw-info--eigen") && el.isConnected);
