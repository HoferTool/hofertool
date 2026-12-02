// Sprung von den Stammdaten einer HOCO Nr. in QS → Prüfberichte zum
// Bearbeiten der Prüfmasse (seit 1.837.0). Eigene Datei, damit Qs.jsx,
// Pruefberichte.jsx und hoco/Pruefung.jsx sich nicht gegenseitig laden.
import { alt } from "../../bruecke.jsx";

// blatt: beim Sprung gleich das bearbeitbare Masse-Blatt öffnen (seit 1.1021.0)
export const qsSprung = { ansicht: null, masse: null, blatt: false };

export function masseInQsOeffnen(hoco) {
  qsSprung.ansicht = "pruefberichte";
  qsSprung.masse = hoco;
  qsSprung.blatt = true;
  // offene Fenster (Stammdaten) schliessen
  document.querySelectorAll(".dialog-huelle").forEach((d) => { try { d.__hoferZu ? d.__hoferZu() : d.remove(); } catch (_) { /* egal */ } });
  if (location.hash === "#/qs") alt.zeichneSeite();
  else location.hash = "#/qs";
}
