// =================================================================
//  HOFER-ERP IM EIGENEN FENSTER (seit 1.971.0, Wunsch Patrick
//  30. November 2026: „Das Hofer ERP muss in einem eigenen Fenster
//  aufgehen, wenn es über den Reiter geöffnet wird“).
//  Am Computer öffnet der Menüpunkt #/erp/fenster in einem eigenen
//  Browserfenster mit festem Namen (ein zweiter Klick holt dasselbe
//  Fenster nach vorne), im Vollbild ohne Kopf, Menü und Todos (Patrick:
//  „soll aber Vollbild sein, die Reiter vom HoferTool brauche ich dort
//  nicht, auch nicht die Todos“). Am iPad und Handy bleibt das ERP auf
//  derselben Seite.
// =================================================================
import { alt } from "../../bruecke.jsx";

const NAME = "hofer-erp";
export const istErpFenster = () => /^#\/?erp\/fenster(\/|$)/.test(location.hash);
const mitMaus = () => !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
// Eigenes Fenster nur am Computer und nicht aus dem ERP-Fenster selbst
export const erpImEigenenFenster = () => mitMaus() && !istErpFenster() && !(alt.istArchiv && alt.istArchiv());

export function erpFensterOeffnen() {
  const basis = location.href.split("#")[0].replace(/([?&])fassung=[^&]*&?/, "$1").replace(/[?&]$/, "");
  // Ganzer Bildschirm; das echte Vollbild holt der erste Klick im Fenster nach
  const b = screen.availWidth || 1400, h = screen.availHeight || 900;
  const x = screen.availLeft || 0, y = screen.availTop || 0;
  let w = null;
  try { w = window.open(basis + "#/erp/fenster", NAME, `popup=yes,width=${b},height=${h},left=${x},top=${y}`); } catch (f) { w = null; }
  if (w) { try { w.focus(); } catch (f) { /* egal */ } return true; }
  alt.meldung("Der Browser hat das eigene Fenster blockiert. Oben rechts in der Adresszeile Pop-ups für das HoferTool erlauben.", "warn");
  location.hash = "#/erp";
  return false;
}

// Echtes Vollbild lässt der Browser nur nach einem Klick oder Tipp zu; darum
// holt es der erste Klick im ERP-Fenster nach (wie beim Planwand-Vollbild).
let angemeldet = false;
export function erpVollbildNachholen() {
  if (angemeldet) return;
  angemeldet = true;
  const holen = () => {
    if (!istErpFenster() || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    document.documentElement.requestFullscreen().catch(() => {});
  };
  document.addEventListener("pointerdown", holen, { once: true, capture: true });
}
