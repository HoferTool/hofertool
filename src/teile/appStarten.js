// =================================================================
//  INSTALLIERTE APP STARTEN, SONST TAB (seit 1.1017.0, aus dem ERP-Knopf
//  von 1.1011.0 herausgelöst, damit HOFER-ERP und HOFERTIME dieselbe Logik
//  nutzen; Wunsch Patrick 2. Dezember 2026: „neben dran gleich time button
//  für hofertime“).
//  Eine Webseite kann eine installierte App nicht direkt starten und auch
//  nicht sicher erkennen, ob sie installiert ist. Darum:
//  - Die App merkt sich auf diesem Gerät, dass sie als App läuft
//    (gleicher Ursprung = gleicher localStorage wie das HoferTool im Browser).
//  - Ihr Manifest meldet eine eigene Adressart (protocol_handlers). Ein
//    Aufruf davon startet am Computer (Chrome/Edge) die installierte App;
//    beim ersten Mal fragt der Browser einmal „Öffnen?“.
//  - Ohne Vermerk, am iPad/Handy oder wenn die App nicht aufgeht (Fenster
//    verliert den Fokus nicht), geht sie in einem Tab auf.
// =================================================================
// Ohne festen Bezug auf bruecke.jsx, damit auch src/seiten/zeit/app.js (lädt sehr früh) dies einbinden kann

const alsApp = () => !!(window.matchMedia && ["standalone", "window-controls-overlay", "minimal-ui", "fullscreen"]
  .some((m) => window.matchMedia("(display-mode: " + m + ")").matches));
const mitMaus = () => !!(window.matchMedia && window.matchMedia("(pointer: fine)").matches);
// Nur am Computer: iPad, iPhone und Android starten keine App über eigene Adressarten
const appStartMoeglich = () => mitMaus() && !/iPad|iPhone|Android/i.test(navigator.userAgent || "")
  && !(navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent || ""));

// In der App selbst aufrufen: merkt sich, dass sie hier installiert läuft
export function appVermerken(merk) {
  try {
    if (alsApp()) localStorage.setItem(merk, String(Date.now()));
    window.addEventListener("appinstalled", () => { try { localStorage.setItem(merk, String(Date.now())); } catch (f) { /* egal */ } });
  } catch (f) { /* egal */ }
}

// win: das Fenster, in dem geklickt wurde. Nur dort gilt der Klick als Erlaubnis für ein neues
// Fenster bzw. den App-Start (Chrome prüft das je Fenster); aus dem Hauptfenster heraus blockiert
// der Browser beides still, wenn im eigenen Auftragsfenster geklickt wurde (Patrick 4. Dezember 2026:
// „es passiert nichts und öffnet erp nicht“)
function tabOeffnen(adresse, name, titel, win = window) {
  let w = null;
  try { w = win.open(adresse, name); } catch (f) { w = null; }
  if (w) { try { w.focus(); } catch (f) { /* egal */ } return; }
  import("../bruecke.jsx").then((m) => m.alt.meldung("Der Browser hat den neuen Tab für " + titel + " blockiert. Oben rechts in der Adresszeile Pop-ups für das HoferTool erlauben.", "warn"));
}

// { merk, protokoll, adresse, name, titel, ohneApp, ziel, fenster }; ziel (z. B. "artikel/10007-0322") geht
// hinter die Adressart, die App liest es aus ?start= bzw. der launchQueue
export function appStarten(o) {
  let merk = null;
  try { merk = localStorage.getItem(o.merk); } catch (f) { merk = null; }
  const win = o.fenster || window;
  if (!merk || !appStartMoeglich() || o.ohneApp) { tabOeffnen(o.adresse, o.name, o.titel, win); return "tab"; }
  // Geht die App auf, verliert dieses Fenster den Fokus. Sonst nach 1,5 s doch der Tab,
  // und der Vermerk fällt weg (App deinstalliert oder Browser ohne Unterstützung).
  // fenster: das Browserfenster, in dem geklickt wurde (z. B. das eigene Fenster des Auftrags);
  // nur dort verliert sich der Fokus, wenn die App aufgeht
  let weg = false;
  const fort = () => { weg = true; };
  win.addEventListener("blur", fort);
  win.document.addEventListener("visibilitychange", fort);
  // Über einen Verweis im Dokument des geklickten Fensters, damit der Start von dort ausgeht
  try {
    const a = win.document.createElement("a");
    a.href = o.protokoll + ":" + (o.ziel ? encodeURIComponent(o.ziel) : "start");
    a.style.display = "none";
    win.document.body.appendChild(a);
    a.click();
    a.remove();
  } catch (f) { /* Tab unten */ }
  setTimeout(() => {
    win.removeEventListener("blur", fort);
    win.document.removeEventListener("visibilitychange", fort);
    if (weg) return;
    try { localStorage.removeItem(o.merk); } catch (f) { /* egal */ }
    tabOeffnen(o.adresse, o.name, o.titel, win);
  }, 1500);
  return "app";
}
