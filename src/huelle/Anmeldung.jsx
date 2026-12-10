// =================================================================
//  ANMELDUNG
//  Kachelwand mit allen Konten (alphabetisch, immer im gewohnten Blau).
//  Antippen öffnet das Feld für Passwort oder PIN. Konten mit PIN
//  (Punkt auf der Kachel) melden sich mit ihrer PIN an; der Server
//  prüft sie und sperrt nach fünf falschen Versuchen fünf Minuten.
//
//  Ohne lesbare Kacheln (kein Netz, fremdes Gerät ohne bekannte Konten)
//  erscheint ein Formular mit Benutzername und Passwort.
//
//  Gezeichnet wird in eine eigene Hülle im Wurzelelement. Das Gerüst
//  nach dem Anmelden leert die Wurzel; die Hülle wird danach abgebaut.
// =================================================================
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { alt } from "../bruecke.jsx";
import { bildHell } from "../teile/profilbilder.js";
import { planwandVorladenHoechstens } from "../daten/planwandStand.js";
import { zeitApp, istTerminal, zeitHandy, mobilGeraet } from "../seiten/zeit/app.js";

let wurzel = null;

export function anmeldungZeigen(ziel) {
  anmeldungAbbauen();
  obenZuruecksetzen();
  ziel.innerHTML = "";
  const huelle = document.createElement("div");
  huelle.className = "react-seite";
  ziel.appendChild(huelle);
  wurzel = createRoot(huelle);
  flushSync(() => wurzel.render(<Anmeldung />));
}

// Später abbauen: Der Aufruf kommt meist aus dem Anmelden-Knopf selbst
export function anmeldungAbbauen() {
  if (!wurzel) return;
  const w = wurzel;
  wurzel = null;
  queueMicrotask(() => w.unmount());
}

// Wechsel zwischen Kachelwand und Anmeldefeld: kurz ausblenden, dann
// das andere einblenden.
const REIN = 260;
// So lange schwebt die gewählte Kachel in die Mitte oder ins Feld
// Seit 1.449.0 schneller: die Anmeldung dauert nur so lange, wie das Laden
// braucht, die Animation läuft ganz, aber in kürzerer Zeit (Wunsch Patrick
// 7. November 2026: „so schnell wie möglich, Animation schneller machen
// und nicht abkürzen“). Vorher 520 ms Flug, 1650 ms fester Halt und
// 2200 ms Farbwelle.
const FLUG = 360;
// Länger als so wartet die Anmeldung nicht auf das Vorladen
const VORLADEN_MAX = 2500;
// Mit Passwort oder PIN gibt es keinen Ladebildschirm, nur den Knopf:
// dort höchstens eine Sekunde zusätzlich
const VORLADEN_MAX_KNOPF = 1000;
const SCHWUNG = "cubic-bezier(.2,.8,.2,1)";

const wenigBewegung = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Wo die schwebende Kachel in der Mitte stehen bleibt: etwas unter der
// Bildschirmmitte, damit die Wellen nicht ins Logo oben laufen
// (Wunsch Patrick, 14. Oktober 2026). Name und Gruss passen darunter.
const MITTE_TIEFER = 24;
// Dauer der Farbwelle (wie loginFarbwelle in stil.css)
const FARBWELLE = 850;
function mitteRechteck() {
  const g = Math.round(Math.min(132, Math.max(96, window.innerWidth * 0.28)));
  return { left: (window.innerWidth - g) / 2, top: window.innerHeight / 2 - g / 2 + MITTE_TIEFER, width: g, height: g };
}

// Die schwebende Kachel von einem Rechteck zum anderen bringen. Das
// Element steht schon am Ziel; die Bewegung läuft nur über transform
// (FLIP), damit nichts neu gesetzt werden muss und es flüssig bleibt.
function fliegen(el, von, nach) {
  Object.assign(el.style, { left: nach.left + "px", top: nach.top + "px",
    width: nach.width + "px", height: nach.height + "px" });
  if (!von || wenigBewegung() || typeof el.animate !== "function") return Promise.resolve();
  const s = von.width / nach.width;
  const a = el.animate([
    { transform: `translate(${von.left - nach.left}px, ${von.top - nach.top}px) scale(${s})` },
    { transform: "none" }], { duration: FLUG, easing: SCHWUNG });
  return a.finished.catch(() => {});
}

// Farbwechsel, sobald das Profil da ist (Wunsch Patrick, 14. Oktober
// 2026: „keine Themenfarbe, nur dunkel oder weiss als Effekt; auch ohne
// Dark Mode soll der Bildschirm von blau weiss werden, gleich wie bei
// Dark Mode“): Von der Kachel aus wächst ein Kreis über den ganzen
// Bildschirm, weiss oder im dunklen Modus fast schwarz. Logo, Gruss und
// Name werden dabei auf Weiss dunkel.
function farbwechselZiel() {
  return { dunkel: !!alt.einstellung("dunkel") };
}

// Der Rand ganz oben (am iPhone bei Uhr und Akku) nimmt Safari aus dem
// Grund der Seite. Er wechselt genau dann weich auf Weiss oder Dunkel,
// wenn die Welle oben ankommt, statt nach der Anmeldung zu springen
// (Wunsch Patrick, 14. Oktober 2026). Der Zeitpunkt folgt aus der Kurve
// der Welle in stil.css (cubic-bezier(.7,0,.3,1), FARBWELLE, Radius bis
// 150vmax, Mitte 24px unter der Bildschirmmitte).
const OBEN_KLASSEN = ["login-oben-hell", "login-oben-dunkel"];
function obenZuruecksetzen() {
  document.documentElement.classList.remove(...OBEN_KLASSEN);
}
function welleObenNach() {
  const b = (s, p1, p2) => 3 * (1 - s) * (1 - s) * s * p1 + 3 * (1 - s) * s * s * p2 + s * s * s;
  const anteil = (innerHeight / 2 + MITTE_TIEFER) / (1.5 * Math.max(innerWidth, innerHeight));
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (b(m, 0, 1) < anteil) lo = m; else hi = m;
  }
  return b(lo, 0.7, 0.3) * FARBWELLE;
}
function obenWechseln(ziel) {
  const klasse = ziel.dunkel ? "login-oben-dunkel" : "login-oben-hell";
  setTimeout(() => {
    obenZuruecksetzen();
    document.documentElement.classList.add(klasse);
    // Leiste oben (Fenster am PC, Handy) im selben Moment wie der Grund
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", ziel.dunkel ? "#1c2229" : "#ffffff");
  }, wenigBewegung() ? 0 : welleObenNach());
}

// Gruss über dem Namen, während die Anmeldung läuft
function gruss() {
  const h = new Date().getHours();
  return h < 5 ? "Gute Nacht" : h < 11 ? "Guten Morgen" : h < 17 ? "Guten Tag" : h < 22 ? "Guten Abend" : "Gute Nacht";
}

// Die Gerätekonten Pad Mode und QS Pad heissen seit 1.777.0 „Prod“ und
// „QS“, damit überall, wo etwas vom Pad aus gemacht wurde, dieser Name
// steht (Wunsch Patrick 24. November 2026). Auf der Anmeldung bleiben
// die Kacheln erkennbar wie bisher.
const KACHEL_NAMEN = { "pad.mode@hoferco.ch": "Pad Mode", "qs@hoferco.ch": "QS Pad" };
function kachelName(u) {
  return KACHEL_NAMEN[String(u.email || "").toLowerCase()] || alt.personName(u);
}

function Bildchen({ konto, className }) {
  const name = kachelName(konto);
  return konto.bild_url
    ? <img className={className} src={konto.bild_url} alt="" data-hell={bildHell(konto.bild_url) ? "" : undefined} />
    : <span className={className + " login__buchstabe"}>{name.charAt(0).toUpperCase()}</span>;
}

// Kacheln holen. Externes Gerät: nur Konten, die sich hier schon
// angemeldet haben. Eigenes Gerät: Externe und das Dienstkonto
// erscheinen nicht auf eurer Kachelwand.
async function kachelnLaden() {
  const antwort = await alt.db.from("login_kacheln").select("*");
  if (antwort.error || !antwort.data) throw antwort.error || new Error("leer");
  const bekannt = alt.geraetKonten();
  const data = alt.istExternGeraet()
    ? antwort.data.filter((u) => bekannt.indexOf(String(u.email || "").toLowerCase()) !== -1)
    : antwort.data.filter((u) => u.role !== "extern" && u.role !== "dienst")
      // Konten nur für HOFERTIME stehen nur in HOFERTIME; dort von den
      // Gerätekonten nur die Stempel-Panels (seit 1.626.0)
      .filter((u) => zeitApp ? (!istAndererNutzer(u) || u.nur_zeit) : !u.nur_zeit);
  if (!data.length) throw new Error("leer");
  // Immer in derselben Reihenfolge: nach Namen, wie im Telefonbuch
  data.sort((x, y) => kachelName(x).localeCompare(kachelName(y), "de", { sensitivity: "base" }));
  return data;
}

// Gerätekonten wie Planwand, Pad Mode oder Päckli Pad stehen nicht
// zwischen den Leuten, sondern unten unter „Andere Nutzer“ (Wunsch
// Patrick, 7. Oktober 2026). Das Häkchen setzt der Admin unter
// Einstellungen → Nutzer. Die Regel selbst (samt Ersatz, solange
// sql/andere-nutzer.sql fehlt) steht im alten Programm, weil sie auch
// die Abmeldung braucht: Solche Konten werden nie von selbst abgemeldet.
export function istAndererNutzer(u) {
  return alt.istAndererNutzer(u);
}

// Reihen ausgleichen: lieber 3 + 3 als 5 + 1. Höchstens drei Zeilen,
// waagrecht gefüllt: aus 18 Personen werden 6 · 6 · 6. Bei wenigen
// Personen mindestens drei nebeneinander, sonst stünde bei drei
// Personen eine senkrechte Spalte da.
// In HOFERTIME grössere Bilder (Wunsch Patrick 22. November 2026): dort
// höchstens `spalten` nebeneinander, dafür beliebig viele Zeilen.
function reihenBilden(data, spalten) {
  const anzahl = data.length;
  const reihen = spalten ? Math.max(1, Math.ceil(anzahl / spalten))
    : Math.min(3, Math.max(1, Math.ceil(anzahl / 3)));
  const grund = Math.floor(anzahl / reihen);
  const mehr = anzahl % reihen;          // so viele Zeilen kriegen eine mehr
  const raus = [];
  let zeiger = 0;
  for (let r = 0; r < reihen; r++) {
    const inReihe = grund + (r < mehr ? 1 : 0);
    raus.push(data.slice(zeiger, zeiger + inReihe));
    zeiger += inReihe;
  }
  // Die vollste Zeile bestimmt die Kachelbreite — so sind am Handy
  // alle Kacheln gleich gross, auch in der kürzeren letzten Zeile
  return { reihen: raus, breiteste: grund + (mehr ? 1 : 0) };
}

function Anmeldung() {
  // undefined: lädt · null: Formular ohne Kacheln · Liste: Kachelwand
  const [kacheln, setKacheln] = useState(undefined);
  // Das gewählte Konto, und ob es sich mit PIN anmeldet
  const [wahl, setWahl] = useState(null);
  const [auswahlKlasse, setAuswahlKlasse] = useState("");
  const [anmeldungKlasse, setAnmeldungKlasse] = useState("");
  // Die schwebende Kachel: { konto, laedt } oder null
  const [flieger, setFlieger] = useState(null);
  // Karte ausgeblendet, solange die Kachel allein in der Mitte schwebt
  const [karteWeg, setKarteWeg] = useState(false);
  // Das grosse Bild im Anmeldefeld wartet unsichtbar, bis die Kachel landet
  const [landet, setLandet] = useState(false);
  const [auswahlFehler, setAuswahlFehler] = useState("");
  // Kachel, die gerade an ihren Platz zurückschwebt (dort solange leer)
  const [heim, setHeim] = useState(null);
  // Welche Kacheln die Wand zeigt: die Leute oder die anderen Nutzer
  const [andere, setAndere] = useState(false);
  const fliegerRef = useRef(null);
  const beschaeftigt = useRef(false);
  const uhr = useRef([]);
  const spaeter = (fn, ms) => uhr.current.push(setTimeout(fn, ms));

  useEffect(() => {
    let weg = false;
    kachelnLaden().then((d) => { if (!weg) setKacheln(d); }, () => { if (!weg) setKacheln(null); });
    return () => { weg = true; uhr.current.forEach(clearTimeout); };
  }, []);

  // Kachel aus der Mitte ins Anmeldefeld bringen (oder direkt von der
  // Wand, wenn sie nicht in der Mitte gewartet hat)
  const insFeld = async (konto, mitPin, hinweis, von) => {
    flushSync(() => {
      setFlieger({ konto, laedt: false });
      setWahl({ konto, mitPin, hinweis });
      setKarteWeg(false);
      setLandet(true);
      setAnmeldungKlasse("login__wechsel--rein");
    });
    const el = fliegerRef.current;
    const ziel = document.querySelector("#lg-anmeldung .login__gross");
    if (el && ziel) await fliegen(el, von || el.getBoundingClientRect(), ziel.getBoundingClientRect());
    setLandet(false);
    setFlieger(null);
    beschaeftigt.current = false;
  };

  // Tipp auf eine Kachel: Sie schwebt los. Kennt das Gerät die Person
  // schon, wartet sie in der Mitte mit Ladezeichen, bis die Anmeldung
  // steht. Sonst landet sie oben im Anmeldefeld, für PIN oder Passwort.
  const kontoWaehlen = async (konto, ev) => {
    if (beschaeftigt.current) return;
    beschaeftigt.current = true;
    setAuswahlFehler("");
    const quelle = ev.currentTarget.querySelector(".login__kachel-bild");
    const von = quelle ? quelle.getBoundingClientRect() : null;
    // Am Stempel-Pad nie mit gemerkter Anmeldung hinein (seit 1.640.1)
    const gemerkt = !istTerminal() && alt.sitzungGemerkt(konto.email);

    if (!gemerkt) return insFeld(konto, !!konto.ohne_passwort, "", von);

    flushSync(() => { setFlieger({ konto, laedt: true }); setKarteWeg(true); });
    const flug = fliegerRef.current ? fliegen(fliegerRef.current, von, mitteRechteck()) : Promise.resolve();
    // Die Kachel kommt immer erst in der Mitte an (Wunsch Patrick,
    // 6. Oktober 2026: „auch bei Leuten ohne PIN in die Mitte“); einen
    // festen Halt dort gibt es seit 1.449.0 nicht mehr.

    const hinein = async () => {
      alt.geraetKontoMerken(konto.email);
      // Neue Fassung auf dem Server? Dann lädt die Seite neu, und die
      // Anmeldung bleibt (Wunsch Patrick, 8. Oktober 2026)
      const fassung = alt.fassungPruefen(true);
      // Erst das Profil (Rechte, Extern), dann die Planwand vorladen,
      // während die Kachel noch schwebt
      await alt.profilLaden(true);
      // Planwand vorladen. Die Welle startet erst, wenn die Kachel in der
      // Mitte steht und die Planwand da ist (höchstens VORLADEN_MAX): so
      // wartet die Kachel mit Lichtbogen, solange wirklich geladen wird,
      // und nach der Welle steht die App gleich da (Patrick 8. November
      // 2026: „Animation geht schneller, als es dann wirklich laden geht“)
      await Promise.all([flug, planwandVorladenHoechstens(VORLADEN_MAX)]);
      const ziel = farbwechselZiel();
      if (ziel) { setFlieger((f) => (f ? { ...f, farbe: ziel } : f)); obenWechseln(ziel); }
      // Antwortet der Server spät, soll die Farbwelle trotzdem fertig
      // laufen, statt mitten im Verlauf abzubrechen
      const welle = !wenigBewegung() ? new Promise((ok) => setTimeout(ok, FARBWELLE)) : null;
      await welle;
      if (await fassung) { location.reload(); return; }
      alt.zeichneGeruest();
    };
    try {
      if (gemerkt && await alt.gemerktAnmelden(konto.email)) return await hinein();
      // Ein Tipp ohne PIN geht seit 1.75.0 nicht mehr (Wunsch Patrick
      // 14. Oktober 2026): ohne_passwort heisst jetzt immer „mit PIN“
      await flug;
      return insFeld(konto, !!konto.ohne_passwort, "", null);
    } catch (f) {
      // Etwas ging schief: Kachelwand wieder zeigen, Grund darunter
      await flug;
      setFlieger(null);
      setKarteWeg(false);
      setAuswahlFehler(alt.fehlertext(f));
      beschaeftigt.current = false;
    }
  };

  // „anderes Konto“: Die Kachel schwebt aus dem Anmeldefeld zurück an
  // ihren Platz in der Kachelwand (Wunsch Patrick, 6. Oktober 2026).
  const zurueck = async () => {
    if (beschaeftigt.current || !wahl) return;
    beschaeftigt.current = true;
    const konto = wahl.konto;
    const gross = document.querySelector("#lg-anmeldung .login__gross");
    const von = gross ? gross.getBoundingClientRect() : null;
    flushSync(() => {
      setFlieger({ konto, laedt: false });
      setHeim(konto.email);
      setWahl(null);
      setAnmeldungKlasse("");
      setAuswahlKlasse("login__wechsel--rein");
    });
    const el = fliegerRef.current;
    const platz = [...document.querySelectorAll("#lg-auswahl .login__kachel")]
      .find((k) => k.dataset.email === konto.email);
    const ziel = platz && platz.querySelector(".login__kachel-bild");
    if (el && ziel && von) await fliegen(el, von, ziel.getBoundingClientRect());
    setHeim(null);
    setFlieger(null);
    spaeter(() => setAuswahlKlasse(""), REIN);
    beschaeftigt.current = false;
  };

  // Zwischen Leuten und anderen Nutzern wechseln: kurz ausblenden und
  // die andere Gruppe einblenden, wie beim Wechsel ins Anmeldefeld
  const umschalten = () => {
    if (beschaeftigt.current) return;
    setAuswahlFehler("");
    setAndere((a) => !a);
    setAuswahlKlasse("login__wechsel--rein");
    spaeter(() => setAuswahlKlasse(""), REIN);
  };

  // Mit Escape zurück zur Auswahl
  useEffect(() => {
    if (!wahl) return undefined;
    const taste = (e) => { if (e.key === "Escape") zurueck(); };
    document.addEventListener("keydown", taste);
    return () => document.removeEventListener("keydown", taste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wahl]);

  // HOFERTIME: Bilder so gross, dass alle ohne Rollen auf den Bildschirm
  // passen (Wunsch Patrick 22. November 2026: „Alle Bilder so gross, dass
  // sie alle auf dem Bildschirm Platz haben“). Gemessen wird, wie viel
  // Platz unter dem Logo bleibt, dann für jede Spaltenzahl die Kachelgrösse
  // gerechnet und die grösste genommen.
  const [zeitMass, setZeitMass] = useState(null);
  const [fensterTakt, setFensterTakt] = useState(0);
  useEffect(() => {
    if (!zeitApp) return undefined;
    let t = 0;
    const neu = () => { clearTimeout(t); t = setTimeout(() => setFensterTakt((n) => n + 1), 120); };
    window.addEventListener("resize", neu);
    window.addEventListener("orientationchange", neu);
    return () => { clearTimeout(t); window.removeEventListener("resize", neu); window.removeEventListener("orientationchange", neu); };
  }, []);
  const zeitAnzahl = kacheln ? ((andere && kacheln.some(istAndererNutzer)) || !kacheln.some((u) => !istAndererNutzer(u))
    ? kacheln.filter(istAndererNutzer).length : kacheln.filter((u) => !istAndererNutzer(u)).length) : 0;
  useLayoutEffect(() => {
    if (!zeitApp || !zeitAnzahl || wahl) return;
    const ausw = document.getElementById("lg-auswahl");
    const karte = ausw && ausw.closest(".login__karte");
    const huelle = karte && karte.closest(".login");
    if (!ausw || !karte || !huelle) return;
    const px = (el, w) => parseFloat(getComputedStyle(el)[w]) || 0;
    const vw = window.innerWidth, vh = window.innerHeight;
    const handy = vw < 600;
    // Am PC (Maus, breiter Bildschirm) etwas kleinere Kacheln (Wunsch Patrick
    // 2. Dezember 2026: „die Felder etwas kleiner bei PC-Version“); iPad und
    // Handy haben einen Finger als Zeiger und bleiben wie bisher.
    const pc = vw >= 1024 && window.matchMedia && window.matchMedia("(pointer: fine)").matches;
    const luecke = handy ? 10 : 14;
    const karteX = px(karte, "paddingLeft") + px(karte, "paddingRight");
    const breiteMax = Math.min(vw * 0.96, vw - px(huelle, "paddingLeft") - px(huelle, "paddingRight"));
    const W = breiteMax - karteX;
    const oben = ausw.getBoundingClientRect().top + window.scrollY;
    const knopf = document.getElementById("lg-andere");
    const unten = (knopf ? knopf.offsetHeight + 14 : 0) + px(karte, "paddingBottom") + px(huelle, "paddingBottom") + 14;
    const H = vh - oben - unten;
    const name = ausw.querySelector(".login__kachel-name");
    const zusatz = (name ? name.offsetHeight : 20) + 6 + 12;   // Name, Abstand, Polster der Kachel
    let best = { spalten: 3, kachel: 44 };
    for (let c = 1; c <= zeitAnzahl; c++) {
      const r = Math.ceil(zeitAnzahl / c);
      const nachBreite = (W - (c - 1) * luecke) / c;
      const nachHoehe = (H - (r - 1) * luecke) / r - zusatz + 8;
      const k = Math.floor(Math.min(nachBreite, nachHoehe, handy ? 170 : pc ? 160 : 240));
      if (k > best.kachel) best = { spalten: c, kachel: k };
    }
    const mass = { ...best, karte: Math.ceil(Math.min(breiteMax, Math.max(320,
      best.spalten * best.kachel + (best.spalten - 1) * luecke + karteX + 2))) };
    huelle.style.setProperty("--zk", best.kachel + "px");
    setZeitMass((alt) => (alt && alt.spalten === mass.spalten && alt.kachel === mass.kachel
      && alt.karte === mass.karte ? alt : mass));
  }, [zeitAnzahl, wahl, fensterTakt, !!zeitMass]);

  // Die Karte ist von Haus aus schmal. Bei sechs Kacheln in einer Zeile
  // liefe die Reihe über den Rand; also wächst sie mit, höchstens aber
  // auf die Fensterbreite.
  let karteStil;
  let wand = null;
  let leute = [], geraete = [], gezeigt = [];
  if (kacheln) {
    leute = kacheln.filter((u) => !istAndererNutzer(u));
    geraete = kacheln.filter(istAndererNutzer);
    // Ohne Leute gleich die anderen, ohne andere gibt es nichts umzuschalten
    gezeigt = (andere && geraete.length) || !leute.length ? geraete : leute;
    if (zeitApp && zeitMass) {
      wand = reihenBilden(gezeigt, zeitMass.spalten);
      karteStil = { maxWidth: zeitMass.karte + "px" };
    } else {
      wand = reihenBilden(gezeigt, zeitApp ? 3 : 0);
      const breit = wand.breiteste * 112 + (wand.breiteste - 1) * 14 + 56;
      karteStil = { maxWidth: "min(96vw, " + Math.max(380, breit) + "px)" };
    }
  }

  let auswahl;
  if (kacheln === undefined) auswahl = <div className="login__laedt">Wird geladen …</div>;
  else if (kacheln === null) auswahl = <AnmeldeFormular />;
  else {
    auswahl = (<>
      <div className="login__kacheln login__kacheln--reihen" style={{ "--spalten": Math.max(1, wand.breiteste) }}>
        {wand.reihen.map((reihe, r) => (
          <div className="login__reihe" key={r}>
            {reihe.map((u) => (
              <button type="button" key={u.email || u.full_name} data-email={u.email}
                className={"login__kachel" + (heim && heim === u.email ? " login__kachel--heim" : "")}
                onClick={(ev) => kontoWaehlen(u, ev)}>
                <Bildchen konto={u} className={"login__kachel-bild" + (u.bild_url ? "" : " login__kachel-buchstabe")} />
                <span className="login__kachel-name">{kachelName(u)}</span>
                {u.ohne_passwort && <span className="login__offen" title="Mit PIN">•</span>}
              </button>
            ))}
          </div>
        ))}
      </div>
      {auswahlFehler && <div className="login__fehler" role="alert">{auswahlFehler}</div>}
      {leute.length > 0 && geraete.length > 0 && (
        <button type="button" className="linkknopf login__anderekonto" id="lg-andere"
          onClick={umschalten}>{gezeigt === geraete ? "Personen" : "Andere Nutzer"}</button>
      )}
    </>);
  }

  return (
    <div className={"login" + (zeitApp ? " login--zeit" : "")}>
      <div className={"login__karte" + (karteWeg ? " login__karte--weg" : "")} style={karteStil}>
        <div className="login__marke" id="lg-marke">
          <div className="login__band">
            <img className="login__logo-svg" src="./logo-weiss.svg" alt="Hofer + Co. Präzisionsdrehteile" />
          </div>
          <div className="login__untertitel">{alt.APP_UNTERTITEL}</div>
        </div>
        <div id="lg-auswahl" className={auswahlKlasse} hidden={!!wahl}>{auswahl}</div>
        {wahl && (
          <div id="lg-anmeldung" className={anmeldungKlasse}>
            <KontoAnmeldung key={wahl.konto.email + (wahl.mitPin ? "-pin" : "")} konto={wahl.konto}
              mitPin={wahl.mitPin} hinweis={wahl.hinweis} wartet={landet}
              // Klappt die PIN-Anmeldung grundsätzlich nicht (nicht
              // eingerichtet), geht es mit dem Passwort weiter
              aufPasswort={(text) => setWahl({ konto: wahl.konto, mitPin: false, hinweis: text })} />
            <button type="button" className="linkknopf login__anderekonto" id="lg-anderes"
              onClick={zurueck}>anderes Konto</button>
          </div>
        )}
        <SpeicherHinweis />
      </div>
      {flieger && flieger.laedt && (
        // Bühne hinter der wartenden Kachel: dunkler Rand, Licht in der
        // Mitte, unten klein das Logo (Wunsch Patrick 13. Oktober 2026:
        // „Ladebildschirm soll cooler sein“). Nur CSS, verzögert nichts.
        <div className="login__buehne" aria-hidden="true">
          {flieger.farbe && (<>
            <div className={"login__farbwelle" + (flieger.farbe.dunkel ? " login__farbwelle--dunkel" : "")} />
            <div className="login__farbwelle-saum" />
          </>)}
          {/* Schmaler fester Streifen ganz oben: Safari am Handy nimmt die
              Farbe des Rands bei Uhr und Akku von so einem Streifen */}
          <div className="login__kappe" />
          <img className="login__buehne-logo" src="./logo-weiss.svg" alt="" />
          {flieger.farbe && !flieger.farbe.dunkel && (
            // Auf Weiss ein dunkles Logo, das mit derselben Welle kommt
            <div className="login__buehne-logo login__logo-dunkel"
              style={{ WebkitMaskImage: "url(./logo-weiss.svg)", maskImage: "url(./logo-weiss.svg)" }} />
          )}
        </div>
      )}
      {flieger && (
        <div className={"login__flieger" + (flieger.laedt ? " login__flieger--laedt" : "")
          + (flieger.farbe && !flieger.farbe.dunkel ? " login__flieger--hell" : "")} ref={fliegerRef}>
          {flieger.laedt && (<>
            <span className="login__wellen" aria-hidden="true"><i /><i /><i /></span>
            <span className="login__ring" aria-hidden="true" />
          </>)}
          <Bildchen konto={flieger.konto} className="login__flieger-bild" />
          {flieger.laedt && (
            <div className="login__flieger-name" role="status">
              <span className="login__gruss">{gruss()}</span>
              {alt.personName(flieger.konto)}<span className="login__sr"> wird angemeldet</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Hinweis, wenn der Browser die Anmeldung vergisst (1.1084.0): In Brave
// hilft nur die Einstellung, siehe speicherVergisst in app.js. Einmal beim
// Öffnen geprüft, damit der Hinweis nicht während der Anmeldung springt.
function SpeicherHinweis() {
  const [art] = useState(() => { try { return alt.speicherVergisst(); } catch (f) { return ""; } });
  if (!art) return null;
  return (
    <div className="login__speicher" id="lg-speicher" role="note">
      {art === "brave"
        ? <><b>Musst du dich in Brave jedes Mal neu anmelden?</b> Dann löscht Brave die Daten dieser Seite.
            Rechts in der Adresszeile auf den Löwen klicken und „Vergiss mich, wenn ich diese Website schliesse“
            ausschalten. Unter Einstellungen → Datenschutz und Sicherheit darf „Cookies und Websitedaten beim
            Schliessen aller Fenster löschen“ nicht eingeschaltet sein.</>
        : <><b>Dieser Browser speichert nichts.</b> Darum bleibt hier niemand angemeldet. In den
            Browser-Einstellungen Cookies und Websitedaten für diese Seite erlauben.</>}
    </div>
  );
}

// Meldet an und baut danach das Gerüst auf. vorgabeMail ist die Adresse
// der gewählten Kachel; beim Formular kommt sie aus dem Namensfeld.
// aufPasswort gesetzt heisst: Das Feld nimmt eine PIN.
// Rückmeldungen gibt es keine als Meldung unten rechts: Nur wenn etwas
// nicht stimmt, erscheint der Grund direkt unter dem Feld.
function useAnmelden(vorgabeMail, aufPasswort, hinweis, immerMerkenKonto) {
  // HOFERTIME am Handy merkt die Anmeldung immer (seit 1.650.0), seit
  // 1.1177.0 jede App auf Handy und iPad (nie am Stempel-Terminal)
  const immerMerken = immerMerkenKonto || zeitHandy() || mobilGeraet();
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState(hinweis ? { text: hinweis, n: 0 } : null);
  const nameRef = useRef(null);
  const pwRef = useRef(null);
  const merkRef = useRef(null);

  const zeigen = (text) => {
    setFehler((alt0) => ({ text, n: alt0 ? alt0.n + 1 : 0 }));
    const el = pwRef.current;
    if (el && !wenigBewegung() && typeof el.animate === "function") {
      el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-7px)" },
        { transform: "translateX(6px)" }, { transform: "translateX(-4px)" },
        { transform: "translateX(2px)" }, { transform: "translateX(0)" }], { duration: 360, easing: "ease-out" });
    }
  };

  const nochmal = (text) => {
    zeigen(text);
    setLaeuft(false);
    if (pwRef.current) { pwRef.current.value = ""; pwRef.current.focus(); }
  };

  const absenden = async (e) => {
    e.preventDefault();
    if (laeuft) return;
    const eingabe = (vorgabeMail || (nameRef.current ? nameRef.current.value : "")).trim().toLowerCase();
    const pw = pwRef.current ? pwRef.current.value : "";
    if (!eingabe || !pw) {
      zeigen(!eingabe ? "Benutzername und Passwort eingeben." : aufPasswort ? "PIN eingeben." : "Passwort eingeben.");
      if (pwRef.current && eingabe) pwRef.current.focus();
      return;
    }
    // Ohne @ wird daraus automatisch eine gültige Adresse
    const email = eingabe.includes("@") ? eingabe : eingabe + alt.LOGIN_ENDUNG;

    setFehler(null);
    setLaeuft(true);
    try {
      if (aufPasswort) {
        const e2 = await alt.pinAnmelden(email, pw);
        if (e2.status === "fehler" || e2.status === "keine_pin") {
          aufPasswort(alt.pinMeldung(e2));
          return;
        }
        if (e2.status !== "ok") return nochmal(alt.pinMeldung(e2));
      } else {
        let { error } = await alt.zeitlimit(
          alt.db.auth.signInWithPassword({ email, password: pw }), 15000, "Anmeldung");
        // Nur Ziffern und kein passendes Passwort? Dann als PIN versuchen
        if (error && /^\d{4,8}$/.test(pw)) {
          const e2 = await alt.pinAnmelden(email, pw);
          if (e2.status === "ok") error = null;
          else if (e2.status === "falsch" || e2.status === "gesperrt") return nochmal(alt.pinMeldung(e2));
        }
        if (error) throw error;
      }
      alt.geraetKontoMerken(email);
      // Häkchen „Auf diesem Gerät merken“: Schlüssel der Sitzung aufheben.
      // Andere Nutzer (Planwand, Päckli Pad …) immer, die bleiben
      // angemeldet (Wunsch Patrick, 8. Oktober 2026).
      const s = await alt.sitzung();
      const merken = !istTerminal() && (immerMerken || (merkRef.current && merkRef.current.checked));
      alt.sitzungMerken(email, merken && s ? s.refresh_token : null);
      // Neue Fassung auf dem Server? Dann neu laden, auch ohne Häkchen
      const fassung = alt.fassungPruefen(true);
      await alt.profilLaden(true);
      await planwandVorladenHoechstens(VORLADEN_MAX_KNOPF);
      if (await fassung) { location.reload(); return; }
      alt.zeichneGeruest();
    } catch (f) {
      nochmal(alt.fehlertext(f));
    }
  };

  // Der Grund steht direkt unter dem Feld und gleitet herein; der
  // Schlüssel n spielt das Hereingleiten bei jedem neuen Fehler ab.
  const fehlerZeile = fehler
    ? <div className="login__fehler" role="alert" key={fehler.n}>{fehler.text}</div>
    : null;

  const knopf = (<>
    {istTerminal() ? null : immerMerken
      ? <div className="login__merken login__merken--immer" id="lmerk-immer">{immerMerkenKonto ? "Dieses Konto bleibt angemeldet." : "Dieses Gerät bleibt angemeldet."}</div>
      : <label className="schalter login__merken"><input type="checkbox" id="lmerk" defaultChecked ref={merkRef} />
          <span>Auf diesem Gerät merken</span></label>}
    <button type="submit" className={"knopf knopf--haupt knopf--breit" + (laeuft ? " login__knopf--laeuft" : "")}
      id="lk" disabled={laeuft} aria-busy={laeuft}>
      {laeuft ? <><span className="login__punkt" aria-hidden="true" />Anmelden …</> : "Anmelden"}</button>
  </>);
  return { absenden, nameRef, pwRef, knopf, laeuft, fehlerZeile };
}

function KontoAnmeldung({ konto, mitPin, aufPasswort, hinweis, wartet }) {
  const { absenden, pwRef, knopf, fehlerZeile } = useAnmelden(konto.email, mitPin ? aufPasswort : null, hinweis,
    istAndererNutzer(konto));
  // autoFocus wirkt beim Wechsel nicht zuverlässig, darum von Hand
  useLayoutEffect(() => { if (pwRef.current) pwRef.current.focus({ preventScroll: true }); }, [pwRef]);
  const name = kachelName(konto);
  return (
    <>
      <div className={"login__gross-rahmen" + (wartet ? " login__gross-rahmen--wartet" : "")}>
        <Bildchen konto={konto} className="login__gross" />
      </div>
      <div className="login__name">{name}</div>
      <form id="lf" noValidate onSubmit={absenden}>
        {mitPin
          // inputMode none: Am Tablet soll nicht die Handytastatur den
          // Ziffernblock verdecken. Eine echte Tastatur geht trotzdem.
          ? <><input type="password" id="lp" className="login__pw login__pw--pin" placeholder="PIN" ref={pwRef}
              inputMode="none" pattern="[0-9]*" maxLength={8} autoComplete="off" required />
            {fehlerZeile}
            <PinTasten feld={pwRef} /></>
          : <><input type="password" id="lp" className="login__pw" placeholder="Passwort" ref={pwRef}
              autoComplete="current-password" required />{fehlerZeile}</>}
        {knopf}
      </form>
    </>
  );
}

// Ziffernblock unter dem PIN-Feld. Schreibt direkt ins Feld, damit
// Tasten und echte Tastatur zusammen funktionieren.
function PinTasten({ feld }) {
  const tippen = (t) => {
    const el = feld.current;
    if (!el) return;
    if (t === "C") el.value = "";
    else if (t === "⌫") el.value = el.value.slice(0, -1);
    else if (el.value.length < 8) el.value += t;
    el.focus();
  };
  return (
    <div className="zb-tasten login__ziffern">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map((t) => (
        <button type="button" key={t} data-lz={t} onClick={() => tippen(t)}
          className={t === "C" || t === "⌫" ? "zb-taste--neben" : undefined}>{t}</button>
      ))}
    </div>
  );
}

function AnmeldeFormular() {
  const { absenden, nameRef, pwRef, knopf, fehlerZeile } = useAnmelden(null, null, "");
  return (
    <form id="lf" noValidate onSubmit={absenden}>
      <label className="feld"><span>Benutzername</span>
        <input type="text" id="le" autoComplete="username" autoCapitalize="none"
          spellCheck="false" required ref={nameRef} /></label>
      <label className="feld"><span>Passwort oder PIN</span>
        <input type="password" id="lp" autoComplete="current-password" required ref={pwRef} /></label>
      {fehlerZeile}
      {knopf}
    </form>
  );
}
