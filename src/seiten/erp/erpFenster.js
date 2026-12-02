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
