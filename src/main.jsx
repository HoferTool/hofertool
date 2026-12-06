// Einstieg der App. Lädt die Gestaltung und das Programm.
//
// Das bisherige Programm aus der einen grossen index.html liegt in
// src/alt/ und läuft dort unverändert weiter. Bereiche, die schon
// in React neu gebaut sind, liegen in src/seiten/ und werden über
// src/bruecke.jsx in die alte Hülle eingehängt.
// Kurze Adresse …/ auf …/index.html, damit die Seite im Bereich ihrer App liegt
import "./adresse.js";
import "./alt/stil.css";
import "./alt/app.js";
// Fenster verschieben, mehrere offen, Fensterleiste oben
import "./teile/fensterVerwalter.js";
// Strg + P druckt das Blatt im obersten Fenster, nicht den Bildschirm
import "./teile/strgP.js";
// Profilbilder grau, sehr helle mässig umgekehrt
import "./teile/profilbilder.js";
// Dateien vom Computer in jedes Dateifeld ziehen
import "./teile/dateiAblegen.js";
// Über jedem Textfeld der Knopf Ø, in Feldern mit Format auch Farben
import "./teile/schreibleiste.js";
import "./teile/datumTasten.js";
import "./teile/winmux.js";
import "./teile/kwAnzeige.js";
// Mehr Bewegung: gleitende Markierungen, Licht, Welle, Seitenwechsel
import "./effekte/effekte.css";
import "./effekte/effekte.js";
