// =================================================================
//  HOFER-ERP IM EIGENEN FENSTER (seit 1.971.0, Wunsch Patrick
//  30. November 2026: „Das Hofer ERP muss in einem eigenen Fenster
//  aufgehen, wenn es über den Reiter geöffnet wird“).
//  Am Computer öffnet der Menüpunkt #/erp/fenster in einem eigenen
//  Browserfenster mit festem Namen (ein zweiter Klick holt dasselbe
//  Fenster nach vorne), bildschirmgross ohne Kopf, Menü und Todos (Patrick:
//  „soll aber Vollbild sein, die Reiter vom HoferTool brauche ich dort
//  nicht, auch nicht die Todos“). Am iPad und Handy bleibt das ERP auf
//  derselben Seite.
// =================================================================
import { alt } from "../../bruecke.jsx";

// =================================================================
//  HOFER-ERP ALS EIGENE APP (seit 1.995.0, Wunsch Patrick 1. Dezember
//  2026: „können wir das hofer erp als eigene app machen? ich möchte es
//  nicht im hofertool im reiter haben“). Eigene Adresse …/erp/ mit eigenem
//  Manifest und Symbol (gebaut in vite.config.js wie HOFERTIME), gleiche
//  Anmeldung und Daten. Dort zeigt die App nur das ERP, ohne Kopf, Menü
//  und Todos. Im HoferTool gibt es keinen Reiter mehr; alte Verweise auf
//  #/erp und #/kalkulation führen in die ERP-App.
// =================================================================
const NAME = "hofer-erp";
export const erpApp = /\/erp\/(index\.html)?$/.test(location.pathname);
// Adresse der ERP-App, auf Wunsch gleich mit einem Reiter (z. B. "kalk")
export function erpAdresse(reiter) {
  const basis = location.href.split(/[?#]/)[0].replace(/[^/]*$/, "").replace(/erp\/$/, "");
  return basis + "erp/#/erp" + (reiter ? "/" + reiter : "");
}
if (erpApp) {
  try {
    document.title = "HOFER-ERP";
    let t = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (!t) { t = document.createElement("meta"); t.setAttribute("name", "apple-mobile-web-app-title"); document.head.appendChild(t); }
    t.setAttribute("content", "HOFER-ERP");
  } catch (f) { /* egal */ }
}

// =================================================================
//  KNOPF „ERP“ IN DER KOPFZEILE (seit 1.1011.0, Wunsch Patrick 2. Dezember
//  2026: „links neben suchleiste oben im balken soll erp aufgehen … am
//  besten gleich die installierte Version, aber wenn sie nicht installiert
//  ist einfach in einem Tab“).
//  Eine Webseite kann eine installierte App nicht direkt starten und auch
//  nicht sicher erkennen, ob sie installiert ist. Darum:
//  - Die ERP-App merkt sich auf diesem Gerät, dass sie als App läuft
//    (gleicher Ursprung = gleicher localStorage wie das HoferTool im Browser).
//  - Ihr Manifest meldet die Adressart „web+hofererp:“ (protocol_handlers).
//    Ein Aufruf davon startet am Computer (Chrome/Edge) die installierte App;
//    beim ersten Mal fragt der Browser einmal „Öffnen?“.
//  - Ohne Vermerk, am iPad/Handy oder wenn die App nicht aufgeht (Fenster
//    verliert den Fokus nicht), geht das ERP in einem Tab auf.
// =================================================================
const APP_MERK = "hofer_erp_app";
const alsApp = () => !!(window.matchMedia && ["standalone", "window-controls-overlay", "minimal-ui", "fullscreen"]
  .some((m) => window.matchMedia("(display-mode: " + m + ")").matches));
if (erpApp) {
  try {
    if (alsApp()) localStorage.setItem(APP_MERK, String(Date.now()));
    window.addEventListener("appinstalled", () => { try { localStorage.setItem(APP_MERK, String(Date.now())); } catch (f) { /* egal */ } });
  } catch (f) { /* egal */ }
}
// Nur am Computer: iPad, iPhone und Android starten keine App über eigene Adressarten
const appStartMoeglich = () => mitMaus() && !/iPad|iPhone|Android/i.test(navigator.userAgent || "")
  && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent || ""));

function erpTabOeffnen() {
  let w = null;
  try { w = window.open(erpAdresse(), NAME); } catch (f) { w = null; }
  if (w) { try { w.focus(); } catch (f) { /* egal */ } return; }
  alt.meldung("Der Browser hat den neuen Tab blockiert. Oben rechts in der Adresszeile Pop-ups für das HoferTool erlauben.", "warn");
}

export function erpAppOeffnen() {
  let merk = null;
  try { merk = localStorage.getItem(APP_MERK); } catch (f) { merk = null; }
  if (!merk || !appStartMoeglich() || (window.TEST && window.TEST.erpOhneApp)) { erpTabOeffnen(); return "tab"; }
  // Geht die App auf, verliert dieses Fenster den Fokus. Sonst nach 1,5 s doch der Tab,
  // und der Vermerk fällt weg (App deinstalliert oder Browser ohne Unterstützung).
  let weg = false;
  const fort = () => { weg = true; };
  window.addEventListener("blur", fort);
  document.addEventListener("visibilitychange", fort);
  try { location.href = "web+hofererp:start"; } catch (f) { /* Tab unten */ }
  setTimeout(() => {
    window.removeEventListener("blur", fort);
    document.removeEventListener("visibilitychange", fort);
    if (weg) return;
    try { localStorage.removeItem(APP_MERK); } catch (f) { /* egal */ }
    erpTabOeffnen();
  }, 1500);
  return "app";
}
export const istErpAdresse = () => /^#\/?erp(\/|$)/.test(location.hash);
export const istErpFenster = () => erpApp || /^#\/?erp\/fenster(\/|$)/.test(location.hash);
const mitMaus = () => !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
// Eigenes Fenster nur am Computer und nicht aus dem ERP-Fenster selbst
export const erpImEigenenFenster = () => mitMaus() && !istErpFenster() && !(alt.istArchiv && alt.istArchiv());

// Einen Beleg in der ERP-App öffnen, auf Wunsch bei einer Position (seit 1.1002.0, Lieferpositionen der
// Planwand). Am Computer im Fenster der ERP-App (ist es schon offen, wechselt es nur dorthin), sonst in
// einem neuen Tab.
export function erpBelegOeffnen(belegId, posId) {
  const url = erpAdresse("beleg/" + encodeURIComponent(belegId) + (posId ? "/" + encodeURIComponent(posId) : ""));
  let w = null;
  try { w = mitMaus() ? window.open(url, NAME) : window.open(url, "_blank"); } catch (f) { w = null; }
  if (w) { try { w.focus(); } catch (f) { /* egal */ } return; }
  location.href = url;
}

export function erpFensterOeffnen() {

  // Fenster so gross wie der Bildschirm (maximiert), kein Vollbildmodus
  const b = screen.availWidth || 1400, h = screen.availHeight || 900;
  const x = screen.availLeft || 0, y = screen.availTop || 0;
  let w = null;
  try { w = window.open(erpAdresse(), NAME, `popup=yes,width=${b},height=${h},left=${x},top=${y}`); } catch (f) { w = null; }
  if (w) { try { w.focus(); } catch (f) { /* egal */ } return true; }
  alt.meldung("Der Browser hat das eigene Fenster blockiert. Oben rechts in der Adresszeile Pop-ups für das HoferTool erlauben.", "warn");
  location.href = erpAdresse();
  return false;
}

// Kein echter Vollbildmodus (Patrick 30. November 2026: „ich meinte nur das Fenster maximieren, nicht
// in den Vollbildmodus“): das Fenster geht oben bildschirmgross auf, mehr nicht. Bleibt als leere
// Funktion, damit ältere Aufrufe nichts tun.
export function erpVollbildNachholen() {}
