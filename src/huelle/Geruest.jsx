// =================================================================
//  GERÜST
//  Kopfzeile, Navigation links und der Inhaltsbereich (#inhalt), in
//  den die Seiten zeichnen. Nach dem Anmelden einmal aufgebaut.
//
//  Ein paar Stellen im alten Programm ändern Teile der Kopfzeile
//  direkt (Rückgängig-Knopf, angezeigter Name). React setzt diese
//  Werte nur beim ersten Zeichnen und überschreibt sie danach nicht.
//  #inhalt hat keine React-Kinder; die Seiten hängen sich selbst ein.
// =================================================================
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { alt } from "../bruecke.jsx";
import { anmeldungAbbauen } from "./Anmeldung.jsx";
import { GeraetMarke } from "../pad/geraet.jsx";
import { UNTERREITER, reiterAktiv, reiterBeobachten, reiterWaehlen, menuePunkt, hatUnter } from "./unterreiter.js";
import { todosSichtbar, istPlanerTab } from "../pad/planerTab.js";
import { zeitAppOeffnen } from "../seiten/zeit/app.js";
import { erpImEigenenFenster, erpFensterOeffnen, istErpFenster, erpAppOeffnen } from "../seiten/erp/erpFenster.js";

// Todo des Planers unten in der Seitenleiste, nur für Admins (seit 1.536.0).
// Erst nachgeladen, damit der Planer nicht im Startpaket steckt.
function NavTodoPlatz() {
  const [Teil, setTeil] = useState(null);
  // Im Planer-Tab steht dieselbe Liste schon gross
  const darf = todosSichtbar() && !(alt.istArchiv && alt.istArchiv()) && !istPlanerTab() && !istErpFenster();
  useEffect(() => {
    if (!darf) return;
    let weg = false;
    import("../pad/Planer.jsx").then((m) => { if (!weg) setTeil(() => m.NavTodos); }).catch(() => {});
    return () => { weg = true; };
  }, [darf]);
  // Die Leiste bekommt eine Klasse statt der Regel .nav:has(.nav-todo), die
  // bei jeder Änderung auf der Seite alle Stile neu rechnen liess (1.971.4)
  const an = !!(darf && Teil);
  useEffect(() => {
    const nav = document.querySelector(".rahmen > .nav");
    if (!nav || !an) return;
    nav.classList.add("nav--mit-todo");
    return () => nav.classList.remove("nav--mit-todo");
  }, [an]);
  return an ? <Teil /> : null;
}

// Am Handy im neuen Look (seit 1.713.0, Wunsch Patrick 23. November 2026:
// „auch Hochformat Handy neuer Look, und es soll Sinn machen“): dort gibt es
// keine Seitenleiste, darum oben ein Knopf, der die Todos als Blatt unter der
// Kopfzeile öffnet. Geladen erst beim Öffnen, damit nichts doppelt läuft.
function KopfTodos() {
  const [auf, setAuf] = useState(false);
  const [Teil, setTeil] = useState(null);
  const darf = todosSichtbar() && !(alt.istArchiv && alt.istArchiv()) && !istPlanerTab() && !istErpFenster();
  useEffect(() => {
    if (!auf || Teil) return;
    import("../pad/Planer.jsx").then((m) => setTeil(() => m.NavTodos)).catch(() => {});
  }, [auf, Teil]);
  useEffect(() => {
    if (!auf) return;
    const zu = () => setAuf(false);
    // Ein Todo führt zur Planwand: dann geht das Blatt zu
    window.addEventListener("hashchange", zu);
    const taste = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault(); e.stopPropagation(); zu();
    };
    document.addEventListener("keydown", taste, true);
    return () => { window.removeEventListener("hashchange", zu); document.removeEventListener("keydown", taste, true); };
  }, [auf]);
  if (!darf) return null;
  return <>
    <button type="button" className={"kopf__todos" + (auf ? " kopf__todos--auf" : "")} id="kopf-todos"
      title="Todos" aria-label="Todos" aria-expanded={auf} onClick={() => setAuf(!auf)}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 6.5l1.6 1.6L8.5 5" /><path d="M4 12.5l1.6 1.6 2.9-3.1" /><path d="M4 18.5l1.6 1.6 2.9-3.1" />
        <path d="M11.5 7h8.5" /><path d="M11.5 13h8.5" /><path d="M11.5 19h8.5" /></svg>
    </button>
    {auf && <>
      <div className="kopf-todos__schleier" onClick={() => setAuf(false)} />
      <div className="kopf-todos" role="dialog" aria-label="Todos">
        {Teil ? <Teil id="kopf-todo-liste" /> : <p className="kopf-todos__laden">Todos werden geladen …</p>}
      </div>
    </>}
  </>;
}

// Admins: Seitenleiste zeigt die Todos, der Knopf ☰ holt das Menü für
// eine Minute (seit 1.606.0, Wunsch Patrick 17. November 2026: „admins
// das Menü nicht einklappen können … oben auf den Button kommt das Menü,
// sonst steht ganz oben Todos … nach 1 min verschwindet es wieder“).
// Seit 1.611.1 nach 3 Minuten ohne Bewegung in der Leiste zurück zu den
// Todos (Patrick 17. November 2026: „soll nach 3 min statt einer weg“;
// 1.610.0 bis 1.611.0 blieb es offen bzw. ging beim Klick zu).
export const TODO_MENUE_MS = 180000;
function todoModusDarf() {
  // Im Prüfstand nur, wenn ein Test es will (nav_todo.py): sonst wären
  // die Menüpunkte für alle Tests mit Admin verborgen.
  if (window.TEST && !window.TEST.navTodos) return false;
  return todosSichtbar() && !(alt.istArchiv && alt.istArchiv()) && !istPlanerTab() && !istErpFenster();
}
// Wahl je Person (seit 1.644.0, Wunsch Patrick 19. November 2026: „dass
// bei mir der Leistenbereich nicht verschwindet und die Todos hoch rücken
// … man soll auswählen können, ob man es will“): mit „Menü immer zeigen“
// unter Einstellungen → Allgemein bleiben die Menüpunkte stehen und die
// Todos stehen darunter, ohne Wechsel nach 3 Minuten.
// Seit 1.772.0 ist „Menü immer zeigen“ die Vorgabe für alle (Wunsch Patrick
// 24. November 2026: „das mit Menü immer drin soll bei allen rein ausser bei
// Michel“); wer es ausgeschaltet hat (Michel), behält die Uhr.
export function menueFest() {
  if (!alt.einstellungWert) return false;
  const w = alt.einstellungWert("navmenuefest", null);
  return w === null || w === undefined || w === "" ? true : (w === "true" || w === "1" || w === true);
}
// Seit 1.717.0 (Wunsch Patrick 23. November 2026: „wenn man Menü immer an
// hat, soll man per Schalter ausfahren oder einfahren, ohne Zeit“): mit
// „Menü immer zeigen“ wechselt ☰ trotzdem zwischen Menü und Todos, aber
// ohne Uhr; eingefahren bleibt es, bis man ☰ wieder drückt (je Tab).
let festZu = false;
export function menueFestAnwenden() {
  festZu = false;
  if (todoModusDarf()) menueZeigen(menueFest() || document.body.classList.contains("nav--zeigt-menue"));
}
let menueUhr = 0, wechselUhr = 0;
let menueSetzen = () => {};
const WECHSEL = ["nav--zum-menue", "nav--menue-weg"];
const ruhig = () => matchMedia("(prefers-reduced-motion: reduce)").matches || !!(window.TEST && window.TEST.ohneWechsel);
function menueZeigen(an) {
  clearTimeout(menueUhr);
  const b = document.body;
  if (!todoModusDarf()) { b.classList.remove("nav--todos", "nav--zeigt-menue", ...WECHSEL); return; }
  b.classList.remove("nav--schmal", "nav--klappt-auf", "nav--klappt-zu");
  const fest = menueFest();
  an = !!an || (fest && !festZu);
  const setzen = () => {
    b.classList.toggle("nav--todos", !an);
    b.classList.toggle("nav--zeigt-menue", an);
    menueSetzen(an);
  };
  if (an && !fest) menueUhr = setTimeout(() => menueZeigen(false), (window.TEST && window.TEST.todoMenueMs) || TODO_MENUE_MS);
  // Wechsel wie Auf- und Zuklappen (Patrick 17. November 2026). Die Todos
  // bleiben dabei immer sichtbar und gleiten an ihre neue Stelle (seit
  // 1.607.1, Patrick: „soll nicht kurz verschwinden“): zum Menü fliegen die
  // Punkte ein und die Todos gleiten darunter, zurück verweht das Menü und
  // dann gleiten die Todos hoch. Ohne Wechsel (nur Uhr neu) nichts.
  const istMenue = b.classList.contains("nav--zeigt-menue");
  const ziel = b.dataset.navZiel;
  if (an === istMenue && ziel === undefined) { setzen(); return; }
  if (ziel !== undefined && (ziel === "1") === an) return;
  clearTimeout(wechselUhr);
  b.classList.remove(...WECHSEL);
  if (ruhig() || (!b.classList.contains("nav--todos") && !istMenue)) { delete b.dataset.navZiel; setzen(); return; }
  b.dataset.navZiel = an ? "1" : "0";
  const fertig = (ms) => { wechselUhr = setTimeout(() => { b.classList.remove(...WECHSEL); delete b.dataset.navZiel; }, ms); };
  const umstellen = () => {
    const vorher = todoOben();
    setzen();
    todoGleiten(vorher, an ? 620 : 560);
  };
  void b.offsetWidth;
  if (an) {
    umstellen();
    b.classList.add("nav--zum-menue");
    fertig(1600);
  } else {
    b.classList.add("nav--menue-weg");
    wechselUhr = setTimeout(() => { b.classList.remove(...WECHSEL); umstellen(); fertig(600); }, 470);
  }
}
function todoOben() {
  const el = document.getElementById("nav-todo");
  return el ? el.getBoundingClientRect().top : null;
}
// FLIP: die Todos stehen schon an der neuen Stelle und gleiten von der alten
// dorthin, ohne je unsichtbar zu werden.
function todoGleiten(vorher, ms) {
  const el = document.getElementById("nav-todo");
  if (!el || vorher == null || !el.animate) return;
  const dy = vorher - el.getBoundingClientRect().top;
  if (Math.abs(dy) < 1) return;
  el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }],
    { duration: ms, easing: "cubic-bezier(.22, 1, .36, 1)" });
}
// Nach zeichneGeruest (das nav--schmal aus der Einstellung setzt) nochmals
// anwenden: Admins mit Todos klappen nie ein.
export function navTodoAnwenden() {
  if (todoModusDarf()) menueZeigen(document.body.classList.contains("nav--zeigt-menue"));
}
function menueNochDa() {
  if (document.body.classList.contains("nav--zeigt-menue")) menueZeigen(true);
}

let wurzel = null;
let aktivSetzen = () => {};

export function geruestZeichnen(ziel) {
  geruestAbbauen();
  anmeldungAbbauen();
  ziel.innerHTML = "";
  const huelle = document.createElement("div");
  huelle.className = "react-seite";
  ziel.appendChild(huelle);
  wurzel = createRoot(huelle);
  // Sofort fertig, damit #inhalt gleich danach bereitsteht
  flushSync(() => wurzel.render(<Geruest />));
}

// Vor der Anmeldeseite, die das Gerüst überschreibt
export function geruestAbbauen() {
  if (!wurzel) return;
  const w = wurzel;
  wurzel = null;
  aktivSetzen = () => {};
  w.unmount();
}

// Welcher Punkt der Navigation hervorgehoben ist (zeichneSeite)
export function navAktiv(pfad) { aktivSetzen(pfad); }

function Logo() {
  // Das Logo wird als Maske gezeichnet und mit der Themenfarbe gefüllt
  // — so trifft es die gewählte Farbe genau, auch im dunklen Modus.
  // Die Breite kommt aus dem Seitenverhältnis des Bildes.
  const [breite, setBreite] = useState(null);
  useEffect(() => {
    const bild = new Image();
    bild.onload = () => {
      if (bild.naturalHeight) setBreite(Math.round(30 * bild.naturalWidth / bild.naturalHeight));
    };
    bild.src = "./logo.png";
  }, []);
  return <span className="kopf__logo kopf__logo--maske" role="img" aria-label="Hofer + Co."
    style={breite ? { width: breite + "px" } : undefined} />;
}

// Die Reiter der offenen Seite unter ihrem Punkt in der Seitenleiste.
// Nur ab Tablet-Breite sichtbar (CSS); unten in der Leiste wäre kein Platz.
// Seit 1.112.0 klappt die Gruppe weich auf: die Höhe wächst, ein Ast
// zieht von der Seite nach unten und die Reiter gleiten nacheinander
// hinein; beim Seitenwechsel klappt die alte Gruppe wieder zu
// (Wunsch Patrick 20. Oktober 2026: „cooler, mit den Reitern“).
function Unterreiter({ seite, zu }) {
  const u = UNTERREITER[seite];
  const [, zeichnen] = useState(0);
  useEffect(() => reiterBeobachten(() => zeichnen((x) => x + 1)), []);
  const aktiv = reiterAktiv(seite);
  return (
    <div className={"nav__unter" + (zu ? " nav__unter--zu" : "")} role="group" aria-hidden={zu || undefined}>
      <div className="nav__unterinnen">
        {u.liste().map(([wert, text], i) => (
          <button key={wert} type="button" style={{ "--i": i }} tabIndex={zu ? -1 : undefined}
            className={"nav__unterpunkt" + (aktiv === wert ? " aktiv" : "")}
            {...(zu ? {} : { "data-unter": seite + "/" + wert })}
            onClick={() => reiterWaehlen(seite, wert, true)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

// Merkt sich die zuletzt offene Seite mit Reitern, damit ihre Gruppe
// noch kurz zuklappen darf, statt schlagartig zu verschwinden
function useZuklappend(aktiv) {
  const [zu, setZu] = useState(null);
  const vorher = useRef(null);
  useEffect(() => {
    const alteSeite = vorher.current;
    vorher.current = aktiv;
    if (!alteSeite || alteSeite === aktiv || !UNTERREITER[alteSeite]) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setZu(alteSeite);
    const t = setTimeout(() => setZu(null), 320);
    return () => { clearTimeout(t); setZu(null); };
  }, [aktiv]);
  return zu;
}

// Ein- und Ausklappen der Seitenleiste mit Auftritt (seit 1.114.0,
// Wunsch Patrick 20. Oktober 2026: „mehr Emotionen, man macht es ja
// selten“). Auf: die Leiste schnellt über ihr Ziel hinaus und federt
// zurück, ein Lichtstreifen fährt durch, die Zeichen drehen sich ein und
// die Namen fliegen nacheinander scharf herein. Zu: die Namen verwehen,
// die Leiste schnurrt zusammen, erst dann wird sie schmal und die Zeichen
// springen an ihren Platz. Der Inhalt rückt nur einmal, nicht bei jedem
// Bild, damit die Planwand nicht laufend neu rechnet.
const KLAPP_AUF_MS = 950, KLAPP_ZU_MS = 720, KLAPP_ZU_SCHMAL_MS = 330;
let klappUhren = [];
function klappenZeigen(schmal) {
  const b = document.body;
  klappUhren.forEach(clearTimeout);
  klappUhren = [];
  b.classList.remove("nav--klappt-auf", "nav--klappt-zu");
  const ruhig = matchMedia("(prefers-reduced-motion: reduce)").matches || innerWidth < 780;
  if (ruhig) { b.classList.toggle("nav--schmal", schmal); return; }
  void b.offsetWidth; // Animation neu starten, auch bei schnellem Doppelklick
  if (schmal) {
    b.classList.remove("nav--schmal");
    b.classList.add("nav--klappt-zu");
    klappUhren.push(setTimeout(() => b.classList.add("nav--schmal"), KLAPP_ZU_SCHMAL_MS));
    klappUhren.push(setTimeout(() => b.classList.remove("nav--klappt-zu"), KLAPP_ZU_MS));
  } else {
    b.classList.remove("nav--schmal");
    b.classList.add("nav--klappt-auf");
    klappUhren.push(setTimeout(() => b.classList.remove("nav--klappt-auf"), KLAPP_AUF_MS));
  }
  inhaltMitziehen();
}

// Die Seite gleitet mit dem Rand der Leiste mit, statt beim Klappen auf
// einmal dahinter zu stehen (seit 1.121.0, Wunsch Patrick 20. Oktober
// 2026: „die Seite soll mit der Menüleiste mitgehen, dass es sauber
// ist“). Die Spalte wechselt weiterhin nur einmal, sonst rechnete der
// Browser bei jedem Bild die ganze Planwand neu; verschoben wird nur
// das fertige Bild, jedes Bild genau um den Abstand zum Rand der Leiste.
let mitziehBild = 0;
function inhaltMitziehen() {
  cancelAnimationFrame(mitziehBild);
  const nav = document.querySelector(".nav"), inhalt = document.getElementById("inhalt");
  if (!nav || !inhalt) return;
  const b = document.body;
  const schritt = () => {
    if (!b.classList.contains("nav--klappt-auf") && !b.classList.contains("nav--klappt-zu")) {
      inhalt.style.transform = "";
      return;
    }
    const spalte = b.classList.contains("nav--klappt-zu") || b.classList.contains("nav--schmal") ? 62 : 236;
    const versatz = nav.getBoundingClientRect().width - spalte;
    inhalt.style.transform = Math.abs(versatz) < .5 ? "" : `translateX(${versatz.toFixed(1)}px)`;
    mitziehBild = requestAnimationFrame(schritt);
  };
  schritt();
}

function Geruest() {
  const profil = alt.profil;
  const [offeneSeite, setAktiv] = useState(null);
  useLayoutEffect(() => { aktivSetzen = setAktiv; }, []);
  // Infoboard, Empfang und Pausenraum leuchten im Menü unter „Bildschirme“
  const aktiv = menuePunkt(offeneSeite);
  const sucheVorgeladen = useRef(false);
  const zuklappend = useZuklappend(aktiv);

  const anzeige = (profil && (profil.full_name || profil.email)) || "";
  const navSeiten = alt.SEITEN.filter((s) => !s.gruppe && alt.seiteSichtbar(s.pfad));
  const [menueAuf, setMenueAuf] = useState(false);
  const todoModus = todoModusDarf();
  useLayoutEffect(() => {
    menueSetzen = setMenueAuf;
    menueZeigen(menueFest());
    return () => { clearTimeout(menueUhr); menueSetzen = () => {};
      document.body.classList.remove("nav--todos", "nav--zeigt-menue"); };
  }, []);
  const klappen = () => {
    // Mit Todos klappt die Leiste nie ein: der Knopf wechselt zwischen Todos
    // und Menü (seit 1.711.0 für alle ausser Externen)
    if (todoModus) {
      const auf = !document.body.classList.contains("nav--zeigt-menue");
      if (menueFest()) festZu = !auf;
      menueZeigen(auf); return;
    }
    const b = document.body;
    const schmal = !b.classList.contains("nav--schmal") || b.classList.contains("nav--klappt-zu");
    alt.einstellungSetzenWert("navschmal", schmal ? "1" : "0");
    klappenZeigen(schmal);
  };
  // Die Suche schon beim Darüberfahren laden — bis zum Klick ist sie meist da
  const vorladen = () => {
    if (sucheVorgeladen.current) return;
    sucheVorgeladen.current = true;
    alt.sucheVorladen();
  };

  return (
    <>
      <header className="kopf">
        <button className={"kopf__klapp" + (todoModus && menueAuf ? " kopf__klapp--auf" : "")} id="nav-klapp"
          title={todoModus ? (menueAuf ? "Zurück zu den Todos" : "Menü zeigen (1 Minute)") : "Menü ein- oder ausklappen"}
          onClick={klappen}>
          {/* Drei Striche als Bild statt Zeichen ☰: das Schriftzeichen sprang nach der
              Drehung um einen halben Punkt (Patrick 17. November 2026) */}
          <svg className="kopf__klapp-bild" viewBox="0 0 18 14" width="18" height="14" aria-hidden="true">
            <rect y="0" width="18" height="2" rx="1" /><rect y="6" width="18" height="2" rx="1" /><rect y="12" width="18" height="2" rx="1" />
          </svg>
        </button>
        {/* Das Logo lädt die Seite neu. Im Vollbild gibt es sonst keinen
            Weg, eine hängende Ansicht aufzufrischen. Der Link auf hoferco.ch
            (111.42.0) ist wieder weg (Wunsch 5. Oktober 2026 abends). */}
        <button className="kopf__logolink" id="kopf-neuladen" title="Seite neu laden"
          onClick={() => location.reload()}><Logo />
          {/* Am Handy im neuen Look das Logo wie oben in der Leiste am Computer */}
          <img className="kopf__logobild kopf__logobild--hell" src="logo-empfang.png" alt="" />
          <img className="kopf__logobild kopf__logobild--dunkel" src="logo-weiss.svg" alt="" /></button>
        {/* Gesperrt und freigegeben wird er von knopfRueckgaengigZeigen im
            alten Programm. Kein disabled hier: React würde Klicks sonst
            auch nach dem Freigeben verschlucken. */}
        <button className="kopf__rueck kopf__symbol" id="rueck-knopf" title="Rückgängig (Strg + Z)"
          aria-label="Rückgängig" onClick={() => alt.knopfZurueckDruck()}>
          {/* Gebogener Pfeil zurück im Strich der Suche statt des Schriftzeichens ↶,
              das je nach Gerät anders aussah (Wunsch 6. Oktober 2026).
              Seit 1.1174.0 nur noch Symbole, daneben ↷ Wiederholen (Wunsch
              Patrick 10. Dezember 2026: „neben rückgängig auch vorgänig, sybole beides“) */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14L4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg></button>
        <button className="kopf__rueck kopf__symbol kopf__vor" id="vor-knopf" title="Wiederholen (Strg + Y)"
          aria-label="Wiederholen" onClick={() => alt.knopfVorDruck()}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 14l5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg></button>
        <span className="kopf__luecke" />
        {/* Konto Pad Mode: welche Maschine dieses iPad ist */}
        <GeraetMarke />
        {/* HOFER-ERP und HOFERTIME links neben der Suche (seit 1.1011.0 bzw. 1.1017.0, Wunsch Patrick
            2. Dezember 2026: „soll einfach erp stehen ohne symbole, und neben dran gleich time button“):
            nur Text; installierte App, wenn möglich, sonst ein Tab; nur wer darf, nie Externe */}
        {alt.erpKnopfSehen && alt.erpKnopfSehen() &&
          <button type="button" className="kopf__erp" id="kopf-erp" title="HOFER-ERP öffnen"
            onClick={() => erpAppOeffnen()}>ERP</button>}
        {alt.zeitKnopfSehen && alt.zeitKnopfSehen() &&
          <button type="button" className="kopf__erp kopf__time" id="kopf-time" title="HOFERTIME öffnen"
            onClick={() => zeitAppOeffnen()}>TIME</button>}
        <button className="kopf__suche" id="kopf-suche" title="Suchen (Strg + F)"
          onClick={() => alt.sucheOeffnen()} onMouseEnter={vorladen} onFocus={vorladen}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <span>Suchen</span><kbd>Strg F</kbd>
        </button>
        {/* Ordner der HOCO Nummern: von jeder Seite aus erreichbar, nur das
            Ordnerzeichen (Wunsch Patrick 2. Dezember 2026, vorher Knopf
            „HOCO Nr.“ auf der Planwand). Externe sehen ihn nicht (wie bisher,
            CSS body.rolle-extern #pw-hoco), das Archiv auch nicht. */}
        {!alt.istExtern() && !(alt.istArchiv && alt.istArchiv()) && !istErpFenster() &&
          <button className="kopf__rueck kopf__hoco" id="pw-hoco" title="HOCO Nr." aria-label="HOCO Nr."
            onClick={() => alt.hocoFenster(document.getElementById("inhalt"))}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
              strokeLinejoin="round" aria-hidden="true">
              <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2z" /></svg>
          </button>}
        {/* Das Bild ganz rechts führt in die Einstellungen */}
        {/* Nur am Handy im neuen Look sichtbar (statt „Pad Mode“ als Schild) */}
        <KopfTodos />
        <button type="button" className="kopf__pad" id="kopf-pad" title="Pad Mode" aria-label="Pad Mode"
          onClick={() => alt.padOeffnen()}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
        </button>
        <span className="kopf__benutzer" data-benutzername="">{anzeige}</span>
        <button className="kopf__ich" id="kopf-einstellungen" title="Einstellungen"
          onClick={() => alt.einstellungenOeffnen()}>
          {profil && profil.bild_url
            ? <img className="kopf__bild" src={profil.bild_url} alt="" />
            : <span className="kopf__bild kopf__bild--leer">{(anzeige || "?").charAt(0).toUpperCase()}</span>}
        </button>
      </header>
      <div className="rahmen">
        <nav className="nav" aria-label="Hauptnavigation"
          onPointerMove={menueNochDa} onPointerDown={menueNochDa} onWheel={menueNochDa} onKeyDown={menueNochDa}>
          {/* Am Computer auf allen Seiten oben in der Leiste: Logo, darunter ☰
              (wechselt zwischen Menü und Todos), Pad Mode und das Bild für die
              Einstellungen (seit 1.711.0, Wunsch Patrick 22. November 2026:
              „links überhalb vom Menü Hoferlogo, darunter der Button für Menü
              hoch und runterfahren wegen Todos“); die Kopfzeile ist dort weg */}
          <div className="nav__oben">
            <button type="button" className="nav__logo" title="Seite neu laden" onClick={() => location.reload()}>
              <img className="nav__logo--hell" src="logo-empfang.png" alt="Hofer + Co." />
              <img className="nav__logo--dunkel" src="logo-weiss.svg" alt="Hofer + Co." />
            </button>
            <div className="nav__knoepfe">
              <button type="button" className={"nav__klapp" + (todoModus && menueAuf ? " nav__klapp--auf" : "")} id="nav-klapp2"
                title={todoModus ? (menueAuf ? "Zurück zu den Todos" : "Menü zeigen") : "Menü"} aria-label="Menü oder Todos zeigen"
                onClick={klappen}>
                <svg viewBox="0 0 18 14" width="18" height="14" aria-hidden="true">
                  <rect y="0" width="18" height="2" rx="1" /><rect y="6" width="18" height="2" rx="1" /><rect y="12" width="18" height="2" rx="1" />
                </svg>
              </button>
              <button type="button" className="nav__pad" id="nav-pad" title="Pad Mode" aria-label="Pad Mode"
                onClick={() => alt.padOeffnen()}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="4" y="2.5" width="16" height="19" rx="2.5" /><path d="M11 18.5h2" /></svg>
                <span>Pad Mode</span>
              </button>
              <button type="button" className="nav__ich" id="nav-ich" title="Einstellungen"
                aria-label="Einstellungen" onClick={() => alt.einstellungenOeffnen()}>
                {profil && profil.bild_url
                  ? <img className="kopf__bild" src={profil.bild_url} alt="" />
                  : <span className="kopf__bild kopf__bild--leer">{(anzeige || "?").charAt(0).toUpperCase()}</span>}
              </button>
            </div>
          </div>
          {navSeiten.map((s, i) => (
            <Fragment key={s.pfad}>
              <a className={"nav__punkt" + (aktiv === s.pfad ? " aktiv" : "")}
                data-nav={s.pfad} href={"#/" + s.pfad} style={{ "--n": i }}
                // HOFER-ERP geht am Computer im eigenen Fenster auf (seit 1.971.0)
                onClick={s.pfad === "erp" ? (e) => { if (erpImEigenenFenster()) { e.preventDefault(); erpFensterOeffnen(); } } : undefined}>
                {/* Die Zeichen sind fest eingebaute SVG aus dem Programm */}
                <span className="nav__zeichen" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s.zeichen }} />
                <span className="nav__text">{s.titel}{s.unter && <small className="nav__zusatz">{s.unter}</small>}</span>
              </a>
              {aktiv === s.pfad && hatUnter(s.pfad) && <Unterreiter key="offen" seite={s.pfad} />}
              {zuklappend === s.pfad && aktiv !== s.pfad && hatUnter(s.pfad) && <Unterreiter key="zu" seite={s.pfad} zu />}
            </Fragment>
          ))}
          <NavTodoPlatz />
        </nav>
        {/* Am Handy statt der Leiste unten ein Knopf mit Fenster (seit 1.57.0).
            Externe behalten die Leiste, sie haben nur zwei Punkte. */}
        {!alt.istExtern() && <HandyMenue aktiv={aktiv} />}
                <main className="inhalt" id="inhalt" />
      </div>
    </>
  );
}

// Die Symbole in möglichst gleich vollen Zeilen, höchstens vier je
// Zeile: 8 → 4 4, 7 → 4 3, 6 → 3 3, 5 → 3 2, 10 → 4 3 3. Eine kürzere
// Zeile steht in der Mitte (Wunsch Patrick 14. Oktober 2026: „gleich
// viele pro Zeile, sonst so symmetrisch wie möglich“).
export function menueZeilen(n) {
  if (n <= 0) return [];
  const zeilen = Math.ceil(n / 4);
  const basis = Math.floor(n / zeilen), mehr = n % zeilen;
  return Array.from({ length: zeilen }, (_, i) => basis + (i < mehr ? 1 : 0));
}

// Im Menü ist ein Feld nur ein Viertel breit: lange Namen bekommen eine
// weiche Trennstelle, nicht jeder Browser trennt Deutsch von selbst.
// Zwei Wörter brechen immer am selben Ort um (Wunsch Patrick 4. November
// 2026: „Bei Handy-Menü soll es einen Textumbruch haben“)
const TRENNSTELLEN = { "Qualitätssicherung": "Qualitäts\u00ADsicherung",
  "Einlagen Generator": <>Einlagen<br />Generator</>,
  "HOFER2DTO3D": <>HOFER<wbr />2DTO3D</> };
const trennbar = (t) => TRENNSTELLEN[t] || t;

// Menü am Handy (Wunsch Patrick 14. Oktober 2026): unten ein breiter
// Knopf „Menü“, ein Tipp öffnet ein kleines Fenster mit
// allen Symbolen. Ab Tablet-Breite blendet CSS es aus, dort bleibt die
// Leiste links.
function HandyMenue({ aktiv }) {
  // zu → offen → schliesst (Ausblenden läuft) → zu
  const [zustand, setZustand] = useState("zu");
  const offen = zustand === "offen";
  const ebeneRef = useRef(null), zurueckRef = useRef(() => {});

  const schliessen = () => setZustand((z) => (z === "offen" ? "schliesst" : z));
  useEffect(() => {
    if (zustand !== "schliesst") return;
    const t = setTimeout(() => setZustand("zu"), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 580);
    return () => clearTimeout(t);
  }, [zustand]);
  // Seitenwechsel von woanders (Suche, Zurück) schliesst es auch
  useEffect(() => { schliessen(); }, [aktiv]);
  useEffect(() => {
    document.body.classList.add("nav--menue");
    return () => document.body.classList.remove("nav--menue");
  }, []);
  useEffect(() => {
    if (!offen) return;
    // Escape schliesst nur dieses Fenster, sonst nichts (wie überall)
    const taste = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault(); e.stopPropagation();
      // In den Unterpunkten zuerst zurück zum normalen Menü
      if (ebeneRef.current) { zurueckRef.current(); return; }
      schliessen();
    };
    document.addEventListener("keydown", taste, true);
    return () => document.removeEventListener("keydown", taste, true);
  }, [offen]);

  // Nur Hauptpunkte (seit 1.795.0, Wunsch Patrick 24. November 2026: „soll nur
  // Hauptreiter anzeigen, wenn es Unterreiter hat, sollen die per Animation
  // kommen … oder Zurücktaste zum normalen Menü“). Vorher standen Material und
  // Bestellungen (imHandy) zwischen den Hauptpunkten, andere Unterpunkte fehlten.
  const seiten = alt.SEITEN.filter((s) => !s.gruppe && alt.seiteSichtbar(s.pfad));
  const punkte = seiten.map((s) => ({ schluessel: s.pfad, titel: s.titel, unter: s.unter, href: "#/" + s.pfad,
    mitUnter: hatUnter(s.pfad),
    zeichen: <span className="handymenue__zeichen" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s.zeichen }} /> }));

  // Zweite Ebene: die Unterpunkte eines Hauptpunkts; "zurueck" läuft rückwärts herein
  const [ebene, setEbene] = useState(null);
  const [richtung, setRichtung] = useState("vor");
  zurueckRef.current = () => { setRichtung("zurueck"); setEbene(null); };
  useEffect(() => { if (zustand === "zu") { setEbene(null); setRichtung("vor"); } }, [zustand]);
  ebeneRef.current = ebene;
  const ebeneSeite = ebene && alt.SEITEN.find((s) => s.pfad === ebene);
  let unterpunkte = [];
  if (ebene && UNTERREITER[ebene]) {
    unterpunkte = UNTERREITER[ebene].liste();
    // Seiten, deren Unterpunkte andere Seiten sind (Hilfsprogramme, Anzeigen),
    // bekommen ihre Übersicht als ersten Punkt
    if (UNTERREITER[ebene].gehe && !unterpunkte.some(([w]) => w === ebene))
      unterpunkte = [[ebene, "Übersicht"], ...unterpunkte];
  }
  const unterAktiv = ebene ? reiterAktiv(ebene) : null;

  // Zeilen aus der Verteilung bauen; die laufende Nummer steuert das
  // gestaffelte Einblenden
  const zeilen = [];
  let nr = 0;
  for (const anzahl of menueZeilen(punkte.length)) {
    zeilen.push(punkte.slice(nr, nr + anzahl).map((p, i) => ({ ...p, nr: nr + i })));
    nr += anzahl;
  }

  const huepfen = (k) => { k.classList.remove("handymenue__punkt--tipp"); void k.offsetWidth; k.classList.add("handymenue__punkt--tipp"); };
  const waehlen = (e, p) => {
    if (p.mitUnter) {
      // Hauptpunkt mit Unterpunkten: zweite Ebene statt Seitenwechsel
      e.preventDefault();
      setRichtung("vor"); setEbene(p.schluessel);
      return;
    }
    // Das Symbol hüpft kurz, dann geht das Fenster zu
    huepfen(e.currentTarget);
    setTimeout(schliessen, 120);
  };
  const unterWaehlen = (e, wert) => {
    huepfen(e.currentTarget);
    const seite = ebene;
    setTimeout(() => { reiterWaehlen(seite, wert, aktiv === seite); schliessen(); }, 120);
  };

  return (
    <div className={"handymenue handymenue--" + zustand}>
      {zustand !== "zu" && <>
        <div className="handymenue__schleier" onClick={schliessen} />
        {/* Das Fenster wächst aus dem Menüknopf heraus: der Knopf wird zum
            Schliessen-Knopf unten, darüber zieht die Fläche hoch (seit 1.79.0,
            Wunsch Patrick 16. Oktober 2026). Der Schatten liegt aussen, damit
            ihn das Beschneiden innen nicht wegnimmt. */}
        <div className="handymenue__fenster" role="dialog" aria-label="Menü">
          <div className="handymenue__flaeche" style={{ "--anzahl": punkte.length }}>
          {!ebene ? (
            <div key="haupt" className={"handymenue__ebene" + (richtung === "zurueck" ? " handymenue__ebene--zurueck" : "")}>
              {zeilen.map((zeile, z) => (
                <div key={z} className="handymenue__zeile">
                  {zeile.map((p) => (
                    <a key={p.schluessel} href={p.href} style={{ "--nr": p.nr }}
                      className={"handymenue__punkt" + (p.schluessel === aktiv ? " aktiv" : "") + (p.mitUnter ? " handymenue__punkt--unter" : "")}
                      data-handy-punkt={p.schluessel}
                      onClick={(e) => waehlen(e, p)}>
                      {p.zeichen}
                      <span className="handymenue__text">{trennbar(p.titel)}{p.mitUnter && <span className="handymenue__weiter" aria-hidden="true"> ›</span>}{p.unter && <small className="nav__zusatz">{p.unter}</small>}</span>
                    </a>
                  ))}
                </div>
              ))}
            </div>
          ) : (
            <div key={"unter-" + ebene} className="handymenue__ebene handymenue__ebene--unter" data-handy-ebene={ebene}>
              <div className="handymenue__unterkopf">
                <button type="button" className="handymenue__zurueck" data-handy-zurueck
                  onClick={() => { setRichtung("zurueck"); setEbene(null); }}>‹ Zurück</button>
                <span className="handymenue__untertitel">
                  {ebeneSeite && <span className="handymenue__zeichen handymenue__zeichen--klein" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ebeneSeite.zeichen }} />}
                  {ebeneSeite ? ebeneSeite.titel : ebene}
                </span>
              </div>
              <div className="handymenue__unterliste">
                {unterpunkte.map(([wert, text], i) => (
                  <button key={wert} type="button" style={{ "--nr": i }} data-handy-unter={wert}
                    className={"handymenue__unterpunkt" + (aktiv === ebene && unterAktiv === wert ? " aktiv" : "")}
                    onClick={(e) => unterWaehlen(e, wert)}>
                    <span>{text}</span><span className="handymenue__weiter" aria-hidden="true">›</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <button type="button" className="handymenue__schliessen" onClick={schliessen}>
            <span className="handymenue__glanz" aria-hidden="true" />
            <span className="handymenue__schliessentext">Schliessen</span>
          </button>
          </div>
        </div>
      </>}
      <button type="button" className="handymenue__knopf" aria-expanded={offen}
        onClick={() => setZustand(offen ? "schliesst" : "offen")}>
        <span className="handymenue__glanz" aria-hidden="true" />
        {/* Zugeklappt steht nur gross „Menü“, nicht die offene Seite
            (seit 1.89.1, Wunsch Patrick 17. Oktober 2026) */}
        <span className="handymenue__knopftext">Menü</span>
      </button>
    </div>
  );
}
