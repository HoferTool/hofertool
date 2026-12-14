// Wann der Wichtel-Knopf da ist (Pausenraum-Anzeige und HOFERTIME):
// ab 1. Dezember bis Freitag, 18. Dezember 2026, 22:00 (Wunsch Patrick
// 14. Dezember 2026: „der Button soll weg am 18. Dez um 22:00“).
// Eigene kleine Datei, damit Infoboard.jsx das grosse Wichteln.jsx erst
// beim Öffnen lädt.
export const WICHTEL_ENDE = new Date(2026, 11, 18, 22, 0);
export function wichtelZeit(d = new Date()) { return d.getMonth() === 11 && d < WICHTEL_ENDE; }

// Schnee und Winterdeko im Pausenraum bleiben den ganzen Dezember
export function winterZeit(d = new Date()) { return d.getMonth() === 11; }
