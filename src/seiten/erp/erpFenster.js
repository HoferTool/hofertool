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
import { appStarten, appVermerken } from "../../teile/appStarten.js";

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
if (erpApp) appVermerken(APP_MERK);

export function erpAppOeffnen() {
  return appStarten({ merk: APP_MERK, protokoll: "web+hofererp", adresse: erpAdresse(), name: NAME, titel: "das ERP",
    ohneApp: !!(window.TEST && window.TEST.erpOhneApp) });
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

// Einen Hofer-Artikel (HOCO Nr.) in der ERP-App öffnen (seit 1.1063.0, aus dem Auftragsfenster der
// Planwand). Seit 1.1066.1 wie der Knopf ERP über die installierte App (Patrick 4. Dezember 2026: „der erp
// artikel wird jetzt im browser geöffnet und nicht über das erp app. so wird jedes mal ein separates erp
// fenster im browser geöffnet“): die Adressart web+hofererp:artikel/<nr> holt das schon offene App-Fenster
// nach vorne (launch_handler focus-existing) und gibt ihm den Artikel über die launchQueue. Ohne App ein Tab.
export function erpArtikelOeffnen(nr, fenster) {
  const ziel = "artikel/" + encodeURIComponent(String(nr || "").trim());
  return appStarten({ merk: APP_MERK, protokoll: "web+hofererp", adresse: erpAdresse(ziel), name: NAME, titel: "das ERP",
    ziel, fenster, ohneApp: !!(window.TEST && window.TEST.erpOhneApp) });
}

// Einen Kunden oder Lieferanten bzw. einen Artikel über seine id in der ERP-App öffnen (seit 1.1082.0,
// aus der Suche oben „auch im HOFER-ERP“). Gleicher Weg wie erpArtikelOeffnen; über die id, weil
// Werkzeug- und Rohmaterialnummern Schrägstriche und Leerzeichen haben können.
export function erpZielOeffnen(art, id) {
  const ziel = art + "/" + encodeURIComponent(String(id || ""));
  return appStarten({ merk: APP_MERK, protokoll: "web+hofererp", adresse: erpAdresse(ziel), name: NAME, titel: "das ERP",
    ziel, ohneApp: !!(window.TEST && window.TEST.erpOhneApp) });
}

// In der ERP-App: Start über web+hofererp:<ziel> (?start=…) in die Adresse #/erp/<ziel> übersetzen,
// beim ersten Start und wenn das schon offene App-Fenster einen neuen Aufruf bekommt
function startZiel(url) {
  try {
    const s = new URL(url).searchParams.get("start") || "";
    const m = decodeURIComponent(s).match(/^web\+hofererp:(.+)$/i);
    if (!m) return null;
    const z = decodeURIComponent(m[1]);
    return /^(artikel|artikelid|partner|beleg)\/[^?#]+$/.test(z) ? z : null;
  } catch (f) { return null; }
}
if (erpApp) {
  const ersteAdresse = location.href;
  const z = startZiel(ersteAdresse);
  if (z) {
    try { history.replaceState(history.state, "", location.pathname + "#/erp/" + z); } catch (f) { /* egal */ }
  }
  try {
    if (window.launchQueue && window.launchQueue.setConsumer) {
      window.launchQueue.setConsumer((p) => {
        if (!p || !p.targetURL || p.targetURL === ersteAdresse) return;
        const n = startZiel(p.targetURL);
        if (n) location.hash = "#/erp/" + n;
      });
    }
  } catch (f) { /* ältere Browser */ }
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
