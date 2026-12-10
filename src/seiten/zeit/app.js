// =================================================================
//  EIGENE APP-ADRESSE DER ZEITERFASSUNG (seit 1.626.0, Wunsch Patrick
//  18. November 2026: „können wir dafür eine eigene App-Adresse machen?“,
//  „alles im Stil vom HoferTool“)
//  …/hofertool/hofertime/ leitet auf …/hofertool/?app=hofertime#/zeit. Mit ?app=hofertime
//  in der Adresse zeigt die App nur die Zeiterfassung, ohne Kopfzeile und
//  Menü (Klasse ze-app am body), jede andere Seite führt zurück. Name,
//  Symbol und Manifest wechseln auf „HOFERTIME“, damit das Symbol auf dem
//  Startbildschirm (iPad, Handy) direkt hierher führt. Ausgewertet beim
//  Laden des Moduls, bevor die App die Adresse ändert.
// =================================================================
// Seit 1.627.1 hat HOFERTIME eine echte eigene Adresse …/hofertime/
// (eigenes Manifest, sonst bot Chrome nur „In App öffnen“ des HoferTools an).
// Alte Adressen mit ?app=hofertime führen dorthin.
import { appStarten, appVermerken } from "../../teile/appStarten.js";

export const zeitApp = /\/hofertime\/(index\.html)?$/.test(location.pathname)
  || /(^|[?&])app=hofertime(&|$)/.test(location.search);
if (zeitApp && !/\/hofertime\//.test(location.pathname) && location.protocol === "https:") {
  location.replace(new URL("hofertime/", location.href.split(/[?#]/)[0].replace(/[^/]*$/, "")).href + "#/zeit");
}
export const istZeitAdresse = () => /^#\/?zeit(\/|$)/.test(location.hash);

// Knopf „TIME“ in der Kopfzeile des HoferTools (seit 1.1017.0, Wunsch Patrick
// 2. Dezember 2026: „neben dran gleich time button für hofertime“): wie der
// ERP-Knopf die installierte App HOFERTIME, wenn möglich, sonst ein Tab.
// Die App meldet dafür die Adressart „web+hofertime:“ (public/hofertime/app.webmanifest).
const ZEIT_APP_MERK = "hofer_zeit_app";
if (zeitApp) appVermerken(ZEIT_APP_MERK);
export function zeitAdresse() {
  return location.href.split(/[?#]/)[0].replace(/[^/]*$/, "").replace(/(erp|hofertime)\/$/, "") + "hofertime/#/zeit";
}
export function zeitAppOeffnen() {
  return appStarten({ merk: ZEIT_APP_MERK, protokoll: "web+hofertime", adresse: zeitAdresse(), name: "hofertime",
    titel: "HOFERTIME", ohneApp: !!(window.TEST && window.TEST.zeitOhneApp) });
}

if (zeitApp) {
  try {
    document.title = "HOFERTIME";
    let t = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (!t) { t = document.createElement("meta"); t.setAttribute("name", "apple-mobile-web-app-title"); document.head.appendChild(t); }
    t.setAttribute("content", "HOFERTIME");
    if (!istZeitAdresse()) history.replaceState(null, "", location.pathname + location.search + "#/zeit");
  } catch (f) { /* egal */ }
}

// Stempel-Terminal: ein iPad in der Firma, an dem viele stempeln. Das
// Gerät merkt sich keine Anmeldung (sonst käme jeder mit einem Tipp in
// fremde Konten), und nach dem Stempeln meldet es von selbst ab.
// Eingeschaltet von einem Admin in HOFERTIME → Alle Mitarbeiter.
const TERMINAL = "hofer.hofertime.terminal";
export function istTerminal() {
  try { return localStorage.getItem(TERMINAL) === "1"; } catch (f) { return false; }
}
export function terminalSetzen(an) {
  try { if (an) localStorage.setItem(TERMINAL, "1"); else localStorage.removeItem(TERMINAL); } catch (f) { /* egal */ }
  if (an) gemerkteVergessen();
}

// Am Stempel-Pad gilt nie eine gemerkte Anmeldung, immer PIN oder
// Passwort (Wunsch Patrick 19. November 2026: „auf dem Stempel-Pad nie
// Auto-Login akzeptieren, es muss immer der PIN eingegeben werden“).
// Darum vergisst ein Terminal alle aufgehobenen Schlüssel, von HOFERTIME
// und vom HoferTool, auch die von früher, bevor es Terminal wurde.
function gemerkteVergessen() {
  try {
    localStorage.removeItem("hofer.geraet.sitzungen");
    localStorage.removeItem("hofer.geraet.sitzungen.zeit");
  } catch (f) { /* egal */ }
}
if (istTerminal()) gemerkteVergessen();

// HOFERTIME am Handy bleibt angemeldet (seit 1.650.0, Wunsch Patrick
// 19. November 2026: „flavia will mit dem samsung aber immer direkt
// einsteigen können. auf den handys kannst du das freigeben“): keine
// Abmeldung nach 5 Minuten Ruhe und nach 4 Stunden, die Anmeldung wird
// immer gemerkt. Handy = Finger und kurze Bildschirmseite unter 600
// Punkten (iPads und PCs nicht), nie am Stempel-Terminal.
export function zeitHandy() {
  if (!zeitApp || istTerminal()) return false;
  try {
    return matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
  } catch (f) { return false; }
}

// Handy und iPad bleiben in allen Apps angemeldet (seit 1.1177.0, Wunsch
// Patrick 10. Dezember 2026: „egal welche app, man soll angemeldet bleiben
// (ausser PC), es nervt sich immer wieder mit PIN anzumelden“): keine
// Abmeldung nach 5 Minuten und nach 4 Stunden, die Anmeldung wird immer
// gemerkt. Erkannt am Finger als Hauptbedienung (pointer: coarse); PCs mit
// Maus oder Touchpad melden „fine“ und bleiben wie bisher. Nie am
// Stempel-Terminal von HOFERTIME.
export function mobilGeraet() {
  if (istTerminal()) return false;
  try { return matchMedia("(pointer: coarse)").matches; } catch (f) { return false; }
}
