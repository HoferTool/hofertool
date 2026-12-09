// Hauptbereiche des HOFER-ERP (die Kacheln oben) und die Wahl je Person, welche
// davon zu sehen sind und welcher beim Öffnen kommt. Eigene kleine Datei, damit
// die Einstellungen die Liste kennen, ohne das ganze ERP mitzuladen.
import { alt } from "../../bruecke.jsx";
import { erpBereichDarf } from "../../daten/erpRechte.js";

// Reihenfolge: zuerst Kalkulation, Stammdaten gleich nach Rechnungen
// (Wunsch Patrick 21. November 2026; 27. November 2026: Artikel nach Kalkulation,
// Stammdaten nach Rechnungen, kein Lagerjournal mehr; 28. November 2026: Fibu unter
// Rechnungen, neu Statistik mit Auftrags- und Bestelljournal)
// Seit 1.1061.0 als kleine Kacheln mit Zeichen wie in Logistik, alle in einer Linie,
// Reihenfolge je Person ziehbar (Patrick 4. Dezember 2026: „mach mir für die hauptreiter
// im erp auch kacheln wie bei logistik. aber nicht so gross. es müssen alle auf einer
// linie platz haben … diese sollen auch benutzer definiert angeordnet werden können“)
export const REITER = [
  ["kalk", "Kalkulation", "🧮"], ["artikel", "Artikel", "🔩"],
  ["auftrag", "Aufträge", "📝"], ["fertigung", "Fertigung", "⚙️"], ["bestellung", "Bestellungen", "🛒"], ["logistik", "Logistik", "🚚"], ["lieferschein", "Lieferscheine", "📄"],
  ["rechnung", "Rechnungen", "💰"], ["reklamation", "Reklamationen", "⚠️"], ["qms", "QMS", "✅"], ["stamm", "Stammdaten", "🗂️"], ["statistik", "Statistik", "📊"],
];

// Reklamationen sehen wie bisher nur Admins (die Datenbank lässt nur sie
// lesen, bin_admin()); darum kein Gruppenrecht, Externe nie
// QMS sieht, wer es auch im Menü sieht (Admins oder Vermerk qmSehen, nie Externe,
// die Datenbank prüft qm_darf())
export const reiterDarf = (w) => w === "reklamation" ? !!(alt.istAdmin && alt.istAdmin())
  : w === "qms" ? !!(alt.seiteSichtbar && alt.seiteSichtbar("qmalt")) : erpBereichDarf(w);

// Wahl je Person in den Einstellungen → Allgemein (seit 1.1131.0, Patrick
// 9. Dezember 2026: „in den einstellungen, soll benutzerdefiniert das
// startfenster und die angezeigten bereiche eingestellt werden können“).
// Ausgeblendet ist nur eine Frage der Anzeige: die Rechte bleiben, und ein
// Verweis (Beleg aus der Planwand, Suche oben) öffnet den Bereich trotzdem.
export const AUS = "erpReiterAus";
export const START = "erpStartReiter";
const wert = (n) => String((alt.einstellungWert && alt.einstellungWert(n, "")) || "");
export const reiterAus = () => wert(AUS).split(",").filter((id) => REITER.some(([w]) => w === id));
// "" = wie zuletzt geöffnet (so war es bisher)
export const startReiter = () => { const s = wert(START); return REITER.some(([w]) => w === s) ? s : ""; };
