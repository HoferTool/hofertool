// Im Dezember steht der Wichtel-Knopf in der Mitte der Pausenraum-Anzeige
// (eigene kleine Datei, damit Infoboard.jsx das grosse Wichteln.jsx erst
// beim Öffnen lädt)
export function wichtelZeit(d = new Date()) { return d.getMonth() === 11; }
