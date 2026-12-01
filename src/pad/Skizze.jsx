// =================================================================
//  PAD MODE: SKIZZE
//  Zeichenfläche rechts im Dashboard: kurze Hinweise mit dem Finger
//  (Wunsch Patrick 5. Oktober 2026). Die Zeichnung gehört zum Auftrag,
//  steht also auf jedem Pad dieser Maschine und verschwindet, sobald
//  der Auftrag fertig ist (Auslöser in sql/pad-skizze.sql) oder jemand
//  "Löschen" drückt.
//
//  Gespeichert werden die Striche, kein Bild: Farbe, Dicke und Punkte.
//  Die Punkte sind durch die Breite der Fläche geteilt, darum passt
//  die Zeichnung auf jedes Pad, egal wie breit die Spalte dort ist,
//  und wird nie verzerrt.
//
//  Mit dem Knopf oben rechts in der Fläche geht die Skizze gross über
//  das ganze Pad auf und mit demselben Knopf (oder Escape) wieder
//  zurück in die kleine Kachel (Wunsch Patrick 6. Oktober 2026).
//  Klein und gross ist dasselbe Blatt im Querformat 16:10, klein einfach
//  verkleinert: gleiche Umbrüche, nichts abgeschnitten (Wunsch Patrick
//  6. Oktober 2026, "meistens macht man es eh auf"). Nur ältere
//  Zeichnungen, die über das Blatt hinausgehen, werden kleiner gezeigt.
//
//  Knopf "T" setzt ein Textfeld auf die Skizze, mit Fett, Kursiv,
//  Unterstrichen und Schriftgrösse wie die Info an der Maschine
//  (Wunsch Patrick 6. Oktober 2026). Textfelder stehen in derselben
//  Liste wie die Striche, darum gelten dieselben Regeln (je Auftrag,
//  auf allen Pads, weg bei Fertig) und es braucht kein neues SQL.
//
//  Der Farbeimer malt eine geschlossene Fläche in der gewählten Farbe
//  aus (Wunsch Patrick 9. Oktober 2026). Gespeichert wird nur der
//  Punkt, an dem man hingetippt hat, und die Farbe, wieder in derselben
//  Liste; beim Zeichnen wird an dieser Stelle in der Reihenfolge der
//  Liste ausgemalt. So passt es auf jedem Pad, Rückgängig und Löschen
//  gehen wie bei den Strichen. Der Radierer nimmt eine Füllung weg,
//  wenn man auf sie tippt.
//
//  Bilder (seit 1.991.0, Wunsch Patrick 1. Dezember 2026: „bei Skizze
//  auch Bilder einfügen, auch per Drag and Drop oder Einfügen“): Knopf
//  mit dem Bild, Datei auf die Skizze ziehen oder Strg + V / Einsetzen.
//  Das Bild kommt verkleinert in die Ablage „zeichnungen“, in der Liste
//  steht nur die Adresse, wieder ohne neues SQL. Bilder liegen unter
//  den Strichen, man kann also darauf zeichnen; der Griff oben links
//  verschiebt, der unten rechts ändert die Grösse, der Radierer nimmt
//  ein Bild weg, wenn man darauf tippt. Nur im Pad, nicht im Infoboard.
// =================================================================
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { alt } from "../bruecke.jsx";
import { FettText } from "../teile/FettText.jsx";
import { rund, strichZeichnen, getroffen, Symbol, RADIERER, ZURUECK, EIMER, FARBEIMER, TEXT, GROSS, KLEIN,
  flaecheFuellen } from "../teile/zeichnen.jsx";

// Alles zum Zeichnen steht auf einer Zeile (Wunsch Patrick 6. Oktober
// 2026): ein Farbknopf mit dem Farbwähler des Geräts (dort gibt es auch
// die Pipette; Weiss und Schwarz gibt es dort auch, darum keine eigenen
// Knöpfe mehr dafür) und ein Knopf, der die Stiftdicke reihum wechselt
// (Start: mittel).
// Dicke in Bildpunkten bei 400 px Breite, wächst mit der Fläche mit
const DICKEN = [["duenn", 3], ["mittel", 7], ["dick", 14]];
// Seit 1.616.0 alle 45 statt alle 15 Sekunden, schont die Datenbank
const NACHLADEN_MS = 45000;
// Höhe des Blatts im Verhältnis zur Breite (16:10, wie die grosse
// Skizze auf dem iPad quer)
const BLATT_PAD = 0.625;
// Textfelder werden auf einem gedachten Blatt dieser Breite gesetzt und
// als Ganzes skaliert, damit sie klein genau so umbrechen wie gross
const TEXTBLATT = 1000;
// Schriftgrösse der Textfelder in Bildpunkten bei 400 px Breite,
// wächst wie die Striche mit der Fläche mit
const SCHRIFTEN = [["klein", "Klein", 14], ["mittel", "Mittel", 20], ["gross", "Gross", 30],
                   ["riesig", "Sehr gross", 44]];
const schriftPx = (g) => (SCHRIFTEN.find((x) => x[0] === g) || SCHRIFTEN[1])[2];
// Ein Textfeld: { t: 1, h: Text (mit <b>, <i>, <u>, <s>, <br>), x, y, g: Grösse,
// f: "#hex", b: Breite (fehlt = so breit wie der Text), p: [] }. Das leere p lässt ältere Fassungen der App, die
// noch auf einem Pad offen sind, das Feld einfach übergehen.
const istText = (s) => !!(s && s.t);
// Eine Füllung: { u: 1, x, y, f: "#hex", p: [] }, x und y wie bei den
// Strichen. Das leere p lässt ältere Fassungen sie übergehen.
const istFuellung = (s) => !!(s && s.u);
// Ein Bild: { i: 1, src: Adresse, x, y, b: Breite, a: Höhe durch Breite, p: [] }
const istBild = (s) => !!(s && s.i && s.src);
const BILD = "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5a1.5 1.5 0 1 0 0-.01";

// Früher gemerkte Farben waren Namen aus der Palette, jetzt #hex
function farbHex(wert) {
  if (/^#[0-9a-f]{6}$/i.test(wert || "")) return wert.toLowerCase();
  const f = (alt.PLANFARBEN || []).find((x) => x.wert === wert);
  return f ? f.hex : "#ffffff";
}

function fehltTabelle(e) {
  const t = String((e && (e.message || e.code)) || "");
  return /pad_skizzen|infoboard_skizzen|PGRST205|42P01|does not exist|schema cache/i.test(t);
}

// Das Infoboard braucht dieselbe Fläche, aber gespeichert je Bereich
// statt je Auftrag und mit dem Blatt im Format des Bereichs (A4 hoch
// oder A3 quer): speicher = { tabelle, spalte, wert, hinweis, loeschenText },
// blatt = Höhe durch Breite, grossZiel = wohin die grosse Skizze kommt.
export default function Skizze({ j, speicher, blatt, grossZiel }) {
  const jobId = speicher ? speicher.wert : (j ? j.id : null);
  const TABELLE = speicher ? speicher.tabelle : "pad_skizzen";
  const SPALTE = speicher ? speicher.spalte : "job_id";
  const BLATT = blatt || BLATT_PAD;
  const darf = !!(jobId && alt.darfSchreiben && alt.darfSchreiben());
  // Bilder nur im Pad (Wunsch Patrick); das Infoboard hat eigene Bilder
  const bilderGehen = !speicher;
  const [bildLaedt, setBildLaedt] = useState(0);
  const [bildZieh, setBildZieh] = useState(null); // Bild, das gerade verschoben oder gross gezogen wird
  // Griffe nur am angetippten Bild; jede andere Berührung blendet sie
  // wieder aus (Wunsch Patrick 1. Dezember 2026)
  const [bildWahl, setBildWahl] = useState(null);
  useEffect(() => {
    if (bildWahl === null) return;
    const weg = (e) => {
      if (e.target && e.target.closest && e.target.closest(".pad-skizze__bildgriff")) return;
      setBildWahl(null);
    };
    const taste = () => setBildWahl(null);
    window.addEventListener("pointerdown", weg, true);
    window.addEventListener("keydown", taste, true);
    return () => { window.removeEventListener("pointerdown", weg, true); window.removeEventListener("keydown", taste, true); };
  }, [bildWahl]);
  const dateiFeld = useRef(null);
  const [striche, setStriche] = useState([]);
  const [farbe, setFarbe] = useState(() => farbHex(alt.pad.skizzeFarbe || "#ffffff"));
  const [dicke, setDicke] = useState(() => alt.pad.skizzeDicke || "mittel");
  const [radierer, setRadierer] = useState(false);
  const [eimer, setEimer] = useState(false);
  const [zustand, setZustand] = useState("laedt"); // laedt | bereit | fehlt
  const [gross, setGross] = useState(false);
  const [masse, setMasse] = useState({ w: 0, k: 1 });
  const [zieh, setZieh] = useState(null); // Textfeld, das gerade verschoben wird
  const [breiteZieh, setBreiteZieh] = useState(null); // Textfeld, dessen Breite gerade gezogen wird
  const verlauf = useRef([]);        // frühere Fassungen für Rückgängig
  const ziehen = useRef(null);
  const getippt = useRef(null);
  const massstab = useRef(1);        // < 1, wenn die Zeichnung sonst nicht ganz hineinpasst
  const flaeche = useRef(null);
  const raum = useRef(null);         // Platz in der Kachel, in den das Blatt passen muss
  const leinwand = useRef(null);
  const breite = useRef(0);
  const aktuell = useRef(null);      // Strich, der gerade entsteht
  const zeiger = useRef(null);       // nur ein Finger zeichnet
  const stand = useRef("");          // geaendert_am der geladenen Fassung
  const offen = useRef(null);        // wartendes Speichern
  const bildRef = useRef(null);      // fertige Striche und Füllungen, damit beim Zeichnen nicht jedes Mal neu ausgemalt wird
  const strichRef = useRef(striche);
  strichRef.current = striche;

  // ---------- Zeichnen ----------
  const allesZeichnen = useCallback(() => {
    const cv = leinwand.current;
    if (!cv) return;
    const c = cv.getContext("2d");
    const w = breite.current;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    const dpr = cv.width / (w || 1);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Passt die Zeichnung nicht ganz hinein (gross gezeichnet, oder auf
    // einem Pad mit höherer Fläche), wird sie verkleinert, damit überall
    // alles zu sehen ist. Nur die fertigen Striche zählen, sonst würde
    // der Strich unter dem Finger springen.
    let mx = 0, my = 0;
    strichRef.current.forEach((s) => {
      // Bei Textfeldern zählt der Anfang; verschieben lassen sie sich nur in der Fläche
      if (istText(s)) { mx = Math.max(mx, s.x); my = Math.max(my, s.y + 0.03); return; }
      if (istFuellung(s)) return;
      if (istBild(s)) { mx = Math.max(mx, s.x + s.b); my = Math.max(my, s.y + s.b * s.a); return; }
      const p = s.p || [], r = (s.d || 0) / 2;
      for (let i = 0; i + 1 < p.length; i += 2) { mx = Math.max(mx, p[i] + r); my = Math.max(my, p[i + 1] + r); }
    });
    const hoehe = BLATT;
    let k = 1;
    // mit etwas Rand, damit nichts an der Kante klebt
    if (mx > 1) k = Math.min(k, 0.98 / mx);
    if (my > hoehe) k = Math.min(k, 0.98 * hoehe / my);
    massstab.current = k;
    // Die Textfelder liegen als Elemente über der Leinwand und brauchen
    // dieselbe Breite und Verkleinerung
    setMasse((m) => (m.w === w && m.k === k ? m : { w, k }));
    // Die fertigen Striche liegen in einem eigenen Bild: Füllungen
    // brauchen jeden Bildpunkt, das soll nicht bei jeder Fingerbewegung
    // wieder laufen
    const liste = strichRef.current;
    let b = bildRef.current;
    if (!b || b.liste !== liste || b.cv.width !== cv.width || b.cv.height !== cv.height || b.k !== k) {
      const bcv = (b && b.cv) || document.createElement("canvas");
      bcv.width = cv.width; bcv.height = cv.height;
      const bc = bcv.getContext("2d", { willReadFrequently: true });
      bc.setTransform(1, 0, 0, 1, 0, 0);
      bc.clearRect(0, 0, bcv.width, bcv.height);
      bc.setTransform(dpr, 0, 0, dpr, 0, 0);
      let besitzer = null;
      liste.forEach((s, i) => {
        if (istFuellung(s)) {
          if (!besitzer) besitzer = new Uint16Array(bcv.width * bcv.height);
          bc.setTransform(1, 0, 0, 1, 0, 0);
          flaecheFuellen(bc, s.x * w * k * dpr, s.y * w * k * dpr, s.f, besitzer, i + 1);
          bc.setTransform(dpr, 0, 0, dpr, 0, 0);
        } else if (!istBild(s)) strichZeichnen(bc, s, w * k);
      });
      b = bildRef.current = { cv: bcv, liste, k, besitzer, dpr };
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(b.cv, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (aktuell.current) strichZeichnen(c, aktuell.current, w * k);
  }, [BLATT]);

  useLayoutEffect(() => { allesZeichnen(); }, [striche, allesZeichnen]);

  // Die Fläche folgt der Grösse der Kachel
  useLayoutEffect(() => {
    const el = flaeche.current, cv = leinwand.current, rm = raum.current;
    if (!el || !cv || !rm) return;
    const anpassen = () => {
      // Das grösste Blatt 16:10, das in den Platz passt. Gemessen ohne
      // Verkleinerung von aussen: Das Infoboard zeichnet die ganze Tafel
      // verkleinert oder vergrössert (transform), das zählt nur für die
      // Bildpunkte der Leinwand.
      const r = { width: rm.clientWidth, height: rm.clientHeight };
      const skal = r.width ? rm.getBoundingClientRect().width / r.width : 1;
      const w = Math.max(1, Math.floor(Math.min(r.width, r.height / BLATT)));
      const h = Math.max(1, Math.round(w * BLATT));
      el.style.width = w + "px"; el.style.height = h + "px";
      const dpr = Math.min((window.devicePixelRatio || 1) * Math.max(skal, 0.5), 4);
      breite.current = w;
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = w + "px"; cv.style.height = h + "px";
      allesZeichnen();
    };
    anpassen();
    const ro = new ResizeObserver(anpassen);
    ro.observe(rm);
    return () => ro.disconnect();
  }, [allesZeichnen, gross]);

  const grossUmschalten = () => setGross(!gross);

  // Escape macht die grosse Skizze klein, statt das ganze Pad zu
  // schliessen: darum schon auf window und vor allen anderen
  useEffect(() => {
    if (!gross) return;
    const taste = (e) => {
      if (e.key !== "Escape" || document.querySelector(".dialog-huelle")) return;
      e.preventDefault(); e.stopPropagation();
      setGross(false);
    };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, [gross]);

  // Auftrag gewechselt: wieder klein
  useEffect(() => { setGross(false); }, [jobId]);

  // ---------- Laden und Speichern ----------
  const laden = useCallback(async (still) => {
    if (!jobId) { setZustand("bereit"); return; }
    try {
      const r = await alt.zeitlimit(alt.db.from(TABELLE)
        .select("striche, geaendert_am").eq(SPALTE, jobId).maybeSingle(), 8000, "Skizze");
      if (r && r.error) throw r.error;
      // Während jemand hier zeichnet oder noch gespeichert wird, nichts überschreiben
      if (zeiger.current !== null || offen.current) return;
      const d = r && r.data;
      const neu = d ? String(d.geaendert_am || "") : "";
      if (!still || neu !== stand.current) {
        stand.current = neu;
        verlauf.current = [];
        setStriche(Array.isArray(d && d.striche) ? d.striche : []);
      }
      setZustand("bereit");
    } catch (e) {
      if (fehltTabelle(e)) setZustand("fehlt");
      else { setZustand("bereit"); if (!still) alt.fehlerMerken && alt.fehlerMerken("Skizze laden", alt.fehlertext(e)); }
    }
  }, [jobId, TABELLE, SPALTE]);

  useEffect(() => {
    setStriche([]); stand.current = ""; verlauf.current = []; setZustand("laedt");
    laden(false);
    // Andere Pads derselben Maschine zeichnen mit: regelmässig nachsehen
    const t = setInterval(() => { if (!document.hidden) laden(true); }, NACHLADEN_MS);
    return () => clearInterval(t);
  }, [laden]);

  const speichern = useCallback((liste) => {
    if (!jobId) return;
    clearTimeout(offen.current && offen.current.t);
    const auftrag = { t: 0 };
    offen.current = auftrag;
    auftrag.t = setTimeout(async () => {
      const jetzt = new Date().toISOString();
      try {
        const r = await alt.zeitlimit(alt.db.from(TABELLE)
          .upsert({ [SPALTE]: jobId, striche: liste, geaendert_am: jetzt }, { onConflict: SPALTE }),
          8000, "Skizze speichern");
        if (r && r.error) throw r.error;
        stand.current = jetzt;
      } catch (e) {
        if (fehltTabelle(e)) {
          setZustand("fehlt");
        } else {
          alt.meldung("Skizze nicht gespeichert: " + alt.fehlertext(e), "fehler");
        }
      } finally {
        if (offen.current === auftrag) offen.current = null;
      }
    }, 500);
  }, [jobId, TABELLE, SPALTE]);

  // Beim Verlassen nichts verlieren: wartendes Speichern sofort senden
  useEffect(() => () => {
    if (offen.current && jobId) {
      clearTimeout(offen.current.t);
      offen.current = null;
      alt.db.from(TABELLE).upsert({ [SPALTE]: jobId, striche: strichRef.current,
        geaendert_am: new Date().toISOString() }, { onConflict: SPALTE }).then(() => {}, () => {});
    }
  }, [jobId, TABELLE, SPALTE]);

  // Jede Änderung merkt sich die Fassung davor, damit Rückgängig auch
  // Verschieben, Bearbeiten und Löschen zurücknimmt
  const merken = () => {
    verlauf.current.push(strichRef.current);
    if (verlauf.current.length > 60) verlauf.current.shift();
  };
  const aendern = (liste) => { merken(); strichRef.current = liste; setStriche(liste); speichern(liste); };

  // ---------- Finger ----------
  const punkt = (e) => {
    const r = leinwand.current.getBoundingClientRect();
    const w = (r.width || 1) * massstab.current;
    return [rund((e.clientX - r.left) / w), rund((e.clientY - r.top) / w)];
  };

  const radieren = (x, y) => {
    const r = 12 / ((breite.current || 400) * massstab.current);
    let rest = strichRef.current.filter((s) => istText(s) || istFuellung(s) || istBild(s) || !getroffen(s, x, y, r));
    // Kein Strich getroffen: vielleicht eine Füllung
    const b = bildRef.current;
    if (rest.length === strichRef.current.length && b && b.besitzer && b.liste === strichRef.current) {
      const k = massstab.current * (breite.current || 1) * b.dpr;
      const px = Math.floor(x * k), py = Math.floor(y * k);
      if (px >= 0 && py >= 0 && px < b.cv.width && py < b.cv.height) {
        const nr = b.besitzer[py * b.cv.width + px];
        if (nr) rest = rest.filter((_, i) => i !== nr - 1);
      }
    }
    if (rest.length !== strichRef.current.length) { strichRef.current = rest; setStriche(rest); }
  };

  const runter = (e) => {
    if (!darf || zustand === "fehlt" || zeiger.current !== null) return;
    e.preventDefault();
    zeiger.current = e.pointerId;
    try { leinwand.current.setPointerCapture(e.pointerId); } catch (f) { /* egal */ }
    const [x, y] = punkt(e);
    if (radierer) {
      merken();
      const vorher = strichRef.current;
      radieren(x, y);
      // Nichts anderes getroffen: das oberste Bild unter dem Finger weg
      if (strichRef.current === vorher) {
        for (let i = vorher.length - 1; i >= 0; i--) {
          const b = vorher[i];
          if (istBild(b) && x >= b.x && x <= b.x + b.b && y >= b.y && y <= b.y + b.b * b.a) {
            const rest = vorher.filter((_, n) => n !== i);
            strichRef.current = rest; setStriche(rest);
            break;
          }
        }
      }
      return;
    }
    if (eimer) {
      // Ausmalen braucht nur den Tipp, kein Ziehen
      zeiger.current = null;
      aendern([...strichRef.current, { u: 1, x, y, f: farbe, p: [] }]);
      return;
    }
    const px = (DICKEN.find((d) => d[0] === dicke) || DICKEN[1])[1];
    aktuell.current = { f: farbe, d: rund(px / 400), p: [x, y] };
    allesZeichnen();
  };

  const bewegen = (e) => {
    if (zeiger.current !== e.pointerId) return;
    e.preventDefault();
    // Zwischenpunkte, die der Browser zusammengefasst hat, mitnehmen
    const liste = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (liste.length ? liste : [e]).forEach((ev) => {
      const [x, y] = punkt(ev);
      if (radierer) { radieren(x, y); return; }
      const s = aktuell.current;
      if (!s) return;
      const n = s.p.length;
      // Sehr dichte Punkte bringen nichts und machen die Daten gross
      if (Math.hypot(x - s.p[n - 2], y - s.p[n - 1]) < 0.002) return;
      s.p.push(x, y);
    });
    if (!radierer) allesZeichnen();
  };

  const hoch = (e) => {
    if (zeiger.current !== e.pointerId) return;
    zeiger.current = null;
    if (radierer) {
      // Nichts getroffen: auch nichts zum Zurücknehmen
      const vorher = verlauf.current[verlauf.current.length - 1];
      if (vorher === strichRef.current) verlauf.current.pop();
      else speichern(strichRef.current);
      return;
    }
    const s = aktuell.current;
    aktuell.current = null;
    // Nur angetippt (kein Strich) und auf einem Bild: Bild wählen statt Punkt
    if (s && s.p.length === 2 && bilderGehen) {
      const [x, y] = s.p, l = strichRef.current;
      for (let i = l.length - 1; i >= 0; i--) {
        const b = l[i];
        if (istBild(b) && x >= b.x && x <= b.x + b.b && y >= b.y && y <= b.y + b.b * b.a) {
          allesZeichnen(); setBildWahl(i); return;
        }
      }
    }
    if (s) aendern([...strichRef.current, s]);
  };

  // ---------- Leiste ----------
  // Eine neue Farbe lässt den Farbeimer an: erst Farbe, dann ausmalen
  const farbeWaehlen = (f) => { setFarbe(f); setRadierer(false); alt.pad.skizzeFarbe = f; };
  const dickeWechseln = () => {
    const i = DICKEN.findIndex((d) => d[0] === dicke);
    const d = DICKEN[(i + 1) % DICKEN.length][0];
    setDicke(d); setRadierer(false); setEimer(false); alt.pad.skizzeDicke = d;
  };
  const dickePx = (DICKEN.find((d) => d[0] === dicke) || DICKEN[1])[1];
  const zurueck = () => {
    const vorher = verlauf.current.pop();
    const liste = vorher || striche.slice(0, -1);
    if (!vorher && !striche.length) return;
    strichRef.current = liste; setStriche(liste); speichern(liste);
  };

  // ---------- Textfelder ----------
  const textDialog = (wert) => alt.dialogFelder({
    titel: wert ? "Text bearbeiten" : "Text einfügen",
    felder: [
      { name: "text", label: "Text", typ: "textarea", fett: true, durch: true, wert: wert ? wert.h : "",
        hinweis: wert ? "Text leeren und speichern nimmt das Feld weg." : "Danach mit dem Finger verschieben." },
      { name: "schrift", label: "Schriftgrösse", wert: wert ? wert.g : (alt.pad.skizzeSchrift || "mittel"),
        auswahl: SCHRIFTEN.map((x) => [x[0], x[1]]) }],
    bestaetigen: wert ? "Speichern" : "Einfügen" });

  const textNeu = async () => {
    setRadierer(false); setEimer(false);
    const w = await textDialog(null);
    if (!w || !(w.text || "").trim()) return;
    alt.pad.skizzeSchrift = w.schrift;
    // Links oben, ein weiteres unter den Texten, die schon da sind
    const k = massstab.current || 1;
    const f = flaeche.current.getBoundingClientRect();
    let unten = 0.05;
    flaeche.current.querySelectorAll("[data-skizzetext]").forEach((el) => {
      unten = Math.max(unten, (el.getBoundingClientRect().bottom - f.top) / (f.width || 1) + 0.015);
    });
    if (unten > BLATT - 0.06) unten = 0.05;
    aendern([...strichRef.current, { t: 1, h: w.text.trim(), x: rund(0.05 / k),
      y: rund(unten / k), g: w.schrift, f: farbe, p: [] }]);
  };

  const textBearbeiten = async (i) => {
    const alt0 = strichRef.current[i];
    const w = await textDialog(alt0);
    if (!w || strichRef.current[i] !== alt0) return;
    const text = (w.text || "").trim();
    const liste = strichRef.current.slice();
    if (text) liste[i] = { ...alt0, h: text, g: w.schrift };
    else liste.splice(i, 1);
    aendern(liste);
  };

  // Antippen bearbeitet, Ziehen verschiebt, mit dem Radierer weg
  const textRunter = (e, i) => {
    if (!darf || zeiger.current !== null) return;
    e.preventDefault(); e.stopPropagation();
    if (radierer) { aendern(strichRef.current.filter((_, n) => n !== i)); return; }
    zeiger.current = e.pointerId;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (f) { /* egal */ }
    const s = strichRef.current[i];
    ziehen.current = { i, s, sx: e.clientX, sy: e.clientY, weit: false };
    setZieh({ i, x: s.x, y: s.y });
  };
  const textBewegen = (e) => {
    const z = ziehen.current;
    if (!z || zeiger.current !== e.pointerId) return;
    e.preventDefault();
    const dx = e.clientX - z.sx, dy = e.clientY - z.sy;
    if (!z.weit && Math.hypot(dx, dy) < 8) return;
    z.weit = true;
    const cv = leinwand.current.getBoundingClientRect();
    const einheit = (cv.width || 1) * massstab.current;
    // In der Fläche bleiben
    const x = Math.max(0, Math.min((cv.width - 30) / einheit, z.s.x + dx / einheit));
    const y = Math.max(0, Math.min((cv.height - 20) / einheit, z.s.y + dy / einheit));
    setZieh({ i: z.i, x: rund(x), y: rund(y) });
    z.x = rund(x); z.y = rund(y);
  };
  const textHoch = (e) => {
    const z = ziehen.current;
    if (!z || zeiger.current !== e.pointerId) return;
    zeiger.current = null; ziehen.current = null; setZieh(null);
    if (strichRef.current[z.i] !== z.s) return;
    if (z.weit) {
      const liste = strichRef.current.slice();
      liste[z.i] = { ...z.s, x: z.x, y: z.y };
      aendern(liste);
    } else if (e.type === "pointerup") getippt.current = z.i;
  };
  // Bearbeiten erst beim Klick, sonst landet der Klick nach dem Antippen
  // auf dem Hintergrund des neuen Fensters und schliesst es gleich wieder
  const textKlick = (i) => {
    if (getippt.current !== i) return;
    getippt.current = null;
    textBearbeiten(i);
  };
  // Breite eines Textfelds mit dem Griff rechts ziehen (Wunsch Patrick
  // 7. Oktober 2026: „Grösse vom Feld anpassen“). Gespeichert als b in
  // Breitenanteilen wie x; ohne b ist das Feld so breit wie sein Text.
  const breiteRunter = (e, i) => {
    if (!darf || zeiger.current !== null) return;
    e.preventDefault(); e.stopPropagation();
    const ziel = e.currentTarget, s0 = strichRef.current[i];
    try { ziel.setPointerCapture(e.pointerId); } catch (f) { /* egal */ }
    const cv = leinwand.current.getBoundingClientRect();
    const einheit = (cv.width || 1) * massstab.current;
    // Ecke unten rechts: Breite und Höhe zugleich (Wunsch Patrick
    // 7. Oktober 2026: „in beide Richtungen“); m ist die Mindesthöhe
    const r0 = ziel.parentNode.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, b0 = r0.width / einheit, m0 = r0.height / einheit;
    let b = b0, m = s0.m || 0;
    const bewegt = (ev) => {
      b = rund(Math.max(0.08, Math.min(1 / massstab.current - s0.x, b0 + (ev.clientX - sx) / einheit)));
      m = rund(Math.max(0.02, m0 + (ev.clientY - sy) / einheit));
      setBreiteZieh({ i, b, m });
    };
    const fertig = () => {
      ziel.removeEventListener("pointermove", bewegt);
      ziel.removeEventListener("pointerup", fertig);
      ziel.removeEventListener("pointercancel", fertig);
      setBreiteZieh(null);
      if (strichRef.current[i] !== s0 || (Math.abs(b - b0) < 0.005 && Math.abs(m - (s0.m || 0)) < 0.005)) return;
      const liste = strichRef.current.slice();
      liste[i] = { ...s0, b, m };
      aendern(liste);
    };
    ziel.addEventListener("pointermove", bewegt);
    ziel.addEventListener("pointerup", fertig);
    ziel.addEventListener("pointercancel", fertig);
  };

  // ---------- Bilder ----------
  const bilderDazu = async (dateien, wo) => {
    const bilder = [...(dateien || [])].filter((d) => /^image\//.test(d.type || "") || /\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(d.name || ""));
    if (!bilder.length) { if (dateien && dateien.length) alt.meldung("Nur Bilder gehen auf die Skizze.", "warn"); return; }
    setRadierer(false); setEimer(false);
    for (const [n, d] of bilder.entries()) {
      setBildLaedt((z) => z + 1);
      try {
        const blob = await alt.bildVerkleinern(d, 1600);
        const groesse = await new Promise((ok, nein) => {
          const im = new Image();
          const u = URL.createObjectURL(blob);
          im.onload = () => { URL.revokeObjectURL(u); ok([im.naturalWidth || 1, im.naturalHeight || 1]); };
          im.onerror = () => { URL.revokeObjectURL(u); nein(new Error("Bild nicht lesbar")); };
          im.src = u;
        });
        const pfad = "pad-skizze/" + jobId + "/" + Date.now() + "-" + n + ".jpg";
        const up = await alt.zeitlimit(alt.db.storage.from("zeichnungen").upload(pfad, blob,
          { contentType: "image/jpeg", upsert: false }), 30000, "Skizze Bild");
        if (up && up.error) throw up.error;
        const src = alt.db.storage.from("zeichnungen").getPublicUrl(pfad).data.publicUrl;
        const k = massstab.current || 1;
        const a = rund(groesse[1] / groesse[0]);
        // Höchstens halb so breit wie das Blatt und nicht höher als 80 %
        const b = rund(Math.min(0.5, (0.8 * BLATT) / a) / k);
        let x = 0.05 / k + n * 0.03, y = 0.05 / k + n * 0.03;
        if (wo) { x = wo[0] - b / 2; y = wo[1] - (b * a) / 2; }
        x = Math.max(0, Math.min(1 / k - b, x)); y = Math.max(0, Math.min(BLATT / k - b * a, y));
        aendern([...strichRef.current, { i: 1, src, x: rund(x), y: rund(y), b, a, p: [] }]);
      } catch (f) {
        const t = alt.fehlertext(f);
        alt.meldung(/exceeded|too large|413|maximum/i.test(t) ? "Bild ist zu gross für die Ablage." : "Bild nicht eingefügt: " + t, "fehler");
      } finally { setBildLaedt((z) => z - 1); }
    }
  };
  const bilderRef = useRef(bilderDazu);
  bilderRef.current = bilderDazu;

  // Einfügen (Strg + V, am iPad „Einsetzen“): Bilder kommen auf die
  // Skizze, solange kein Fenster offen ist und nicht in ein Feld getippt wird
  const kannBild = bilderGehen && darf && zustand === "bereit";
  useEffect(() => {
    if (!kannBild) return;
    const einfuegen = (e) => {
      if (!flaeche.current || !flaeche.current.isConnected) return;
      if (document.querySelector(".dialog-huelle")) return;
      const z = e.target;
      if (z && z.closest && z.closest("input, textarea, [contenteditable=''], [contenteditable='true']")) return;
      const dateien = [...((e.clipboardData && e.clipboardData.files) || [])].filter((d) => /^image\//.test(d.type || ""));
      if (!dateien.length) return;
      e.preventDefault(); e.stopPropagation();
      bilderRef.current(dateien);
    };
    window.addEventListener("paste", einfuegen, true);
    return () => window.removeEventListener("paste", einfuegen, true);
  }, [kannBild]);

  // Datei auf die Skizze ziehen: das Bild kommt dorthin, wo man loslässt
  const ziehUeber = (e) => {
    if (!kannBild || !e.dataTransfer || ![...(e.dataTransfer.types || [])].includes("Files")) return;
    e.preventDefault(); e.stopPropagation();
    e.dataTransfer.dropEffect = "copy";
  };
  const ablegen = (e) => {
    if (!kannBild || !e.dataTransfer || !e.dataTransfer.files || !e.dataTransfer.files.length) return;
    e.preventDefault(); e.stopPropagation();
    let wo = null;
    const cv = leinwand.current && leinwand.current.getBoundingClientRect();
    if (cv && e.clientX >= cv.left && e.clientX <= cv.right && e.clientY >= cv.top && e.clientY <= cv.bottom) wo = punkt(e);
    bilderDazu(e.dataTransfer.files, wo);
  };

  // Griffe: oben links verschieben, unten rechts grösser oder kleiner
  // (Seitenverhältnis bleibt)
  const bildGriff = (e, i, art) => {
    if (!darf || zeiger.current !== null) return;
    e.preventDefault(); e.stopPropagation();
    const ziel = e.currentTarget, s0 = strichRef.current[i];
    try { ziel.setPointerCapture(e.pointerId); } catch (f) { /* egal */ }
    const cv = leinwand.current.getBoundingClientRect();
    const einheit = (cv.width || 1) * massstab.current;
    const sx = e.clientX, sy = e.clientY;
    let neu = s0;
    const bewegt = (ev) => {
      const dx = (ev.clientX - sx) / einheit, dy = (ev.clientY - sy) / einheit;
      if (art === "zieh") {
        const x = Math.max(-s0.b * 0.8, Math.min((cv.width - 30) / einheit, s0.x + dx));
        const y = Math.max(-s0.b * s0.a * 0.8, Math.min((cv.height - 20) / einheit, s0.y + dy));
        neu = { ...s0, x: rund(x), y: rund(y) };
      } else {
        // Die grössere Bewegung zählt, damit es sich in beide Richtungen natürlich anfühlt
        const d = Math.abs(dx) > Math.abs(dy * 1 / s0.a) ? dx : dy / s0.a;
        neu = { ...s0, b: rund(Math.max(0.05, Math.min(1 / massstab.current, s0.b + d))) };
      }
      setBildZieh({ i, s: neu });
    };
    const fertig = () => {
      ziel.removeEventListener("pointermove", bewegt);
      ziel.removeEventListener("pointerup", fertig);
      ziel.removeEventListener("pointercancel", fertig);
      setBildZieh(null);
      if (strichRef.current[i] !== s0 || neu === s0) return;
      const liste = strichRef.current.slice();
      liste[i] = neu;
      aendern(liste);
    };
    ziel.addEventListener("pointermove", bewegt);
    ziel.addEventListener("pointerup", fertig);
    ziel.addEventListener("pointercancel", fertig);
  };

  const loeschen = async () => {
    if (!striche.length) return;
    const ok = await alt.nachfragen({ titel: "Skizze löschen?",
      text: (speicher && speicher.loeschenText) || "Die ganze Zeichnung verschwindet auf allen Pads dieser Maschine.",
      bestaetigen: "Ja, löschen", gefahr: true });
    if (ok) aendern([]);
  };

  const leer = !striche.length && !aktuell.current;
  const kannZurueck = !!(striche.length || verlauf.current.length);
  const hinweis = !jobId ? "Kein Auftrag: nichts zum Zeichnen."
    : zustand === "fehlt" ? "Zeichnen geht, sobald die Datei " + (speicher ? "infoboard" : "pad-skizze")
      + ".sql in Supabase ausgeführt ist."
    : zustand === "laedt" ? "Wird geladen …"
    : !darf ? "Keine Zeichnung."
    : (speicher && speicher.hinweis) || "Mit dem Finger zeichnen. Bleibt, bis der Auftrag fertig ist.";

  const grossKnopf = jobId && zustand !== "fehlt" &&
    <button type="button" data-skizze="gross" className="pad-skizze__knopf pad-skizze__gross"
      aria-label={gross ? "Verkleinern" : "Gross öffnen"} title={gross ? "Verkleinern" : "Gross öffnen"}
      onClick={grossUmschalten}>
      <Symbol d={gross ? KLEIN : GROSS} />{gross && <span>Verkleinern</span>}</button>;

  const flaecheTeil = (
    <div className="pad-skizze__raum" ref={raum}>
    <div className={"pad-skizze__flaeche" + (bildLaedt ? " pad-skizze__flaeche--laedt" : "")} ref={flaeche}
      onDragOver={ziehUeber} onDrop={ablegen}>
      {masse.w > 0 && striche.some(istBild) &&
      <div className="pad-skizze__textblatt pad-skizze__bildblatt" style={{ width: TEXTBLATT, height: TEXTBLATT * BLATT,
        transform: "scale(" + masse.w / TEXTBLATT + ")" }}>
        {striche.map((s0, i) => {
          if (!istBild(s0)) return null;
          const s = bildZieh && bildZieh.i === i ? bildZieh.s : s0;
          const e = TEXTBLATT * masse.k;
          return <img key={"b" + i} className="pad-skizze__bild" data-skizzebild={i} src={s.src} alt="" draggable={false}
            style={{ left: s.x * e, top: s.y * e, width: s.b * e, height: s.b * s.a * e }} />;
        })}
      </div>}
      <canvas ref={leinwand} className={"pad-skizze__leinwand" + (radierer ? " pad-skizze__leinwand--radierer" : "")
        + (eimer ? " pad-skizze__leinwand--eimer" : "")}
        onPointerDown={runter} onPointerMove={bewegen} onPointerUp={hoch} onPointerCancel={hoch}
        onLostPointerCapture={hoch} />
      {masse.w > 0 &&
      <div className="pad-skizze__textblatt" style={{ width: TEXTBLATT, height: TEXTBLATT * BLATT,
        transform: "scale(" + masse.w / TEXTBLATT + ")" }}>
      {darf && striche.map((s0, i) => {
        if (!istBild(s0) || bildWahl !== i) return null;
        const s = bildZieh && bildZieh.i === i ? bildZieh.s : s0;
        const e = TEXTBLATT * masse.k;
        return (
          <div key={"g" + i} className={"pad-skizze__bildrahmen" + (bildZieh && bildZieh.i === i ? " pad-skizze__bildrahmen--zieht" : "")}
            style={{ left: s.x * e, top: s.y * e, width: s.b * e, height: s.b * s.a * e,
              "--gz": Math.min(3, TEXTBLATT / masse.w) }}>
            <span className="pad-skizze__bildgriff pad-skizze__bildgriff--zieh" data-skizzebildzieh={i}
              title="Bild verschieben" aria-label="Bild verschieben" onPointerDown={(ev) => bildGriff(ev, i, "zieh")} />
            <span className="pad-skizze__bildgriff pad-skizze__bildgriff--gross" data-skizzebildgross={i}
              title="Bildgrösse ändern" aria-label="Bildgrösse ändern" onPointerDown={(ev) => bildGriff(ev, i, "gross")} />
          </div>);
      })}
      {striche.map((s, i) => {
        if (!istText(s)) return null;
        const pos = zieh && zieh.i === i ? zieh : s;
        const e = TEXTBLATT * masse.k;
        const links = pos.x * e;
        const b = breiteZieh && breiteZieh.i === i ? breiteZieh.b : s.b;
        const m = breiteZieh && breiteZieh.i === i ? breiteZieh.m : s.m;
        return (
          <div key={"t" + i} className={"pad-skizze__text" + (darf ? " pad-skizze__text--darf" : "")
            + (zieh && zieh.i === i ? " pad-skizze__text--zieht" : "")}
            data-skizzetext={i}
            style={{ left: links, top: pos.y * e, color: s.f,
                     fontSize: schriftPx(s.g) / 400 * e,
                     width: b ? b * e : undefined, minHeight: m ? m * e : undefined, maxWidth: b ? undefined : Math.max(120, TEXTBLATT - links - 8) }}
            onPointerDown={(ev) => textRunter(ev, i)} onPointerMove={textBewegen}
            onPointerUp={textHoch} onPointerCancel={textHoch} onClick={() => textKlick(i)}>
            <FettText text={s.h} />
            {darf && <span className="pad-skizze__breite" data-skizzebreite={i} aria-label="Grösse ändern"
              title="Grösse ändern" onPointerDown={(ev) => breiteRunter(ev, i)} onClick={(ev) => ev.stopPropagation()} />}
            </div>
        );
      })}
      </div>}
      {leer && <span className="pad-skizze__hinweis">{hinweis}</span>}
      {bildLaedt > 0 && <span className="pad-skizze__bildlaedt">Bild wird eingefügt …</span>}
      {!gross && grossKnopf}
    </div>
    </div>
  );

  const karte = (
    <div className={"pad-karte2 pad-karte2--skizze" + (gross ? " pad-karte2--skizze-gross" : "")}
      data-padfeld="skizze" data-skizzegross={gross ? "" : undefined}>
      <div className="pad-skizze__kopf">
        <span className="pad-name">Skizze</span>
        {darf && zustand !== "fehlt" &&
          <div className="pad-skizze__leiste">
            {/* Der Farbwähler liegt unsichtbar über dem Knopf: ein Tipp
                öffnet direkt den des Geräts */}
            <label className={"pad-skizze__farbe pad-skizze__farbe--waehler" + (!radierer
              ? " aktiv" : "")} style={{ "--f": farbe }}
              aria-label="Farbe wählen" title="Farbe wählen">
              <input type="color" value={farbe} data-skizzefarbwahl=""
                onChange={(e) => farbeWaehlen(e.target.value.toLowerCase())} />
            </label>
            <button type="button" data-skizze="text" aria-label="Text einfügen" title="Text einfügen"
              className="pad-skizze__knopf" onClick={textNeu}><Symbol d={TEXT} /></button>
            {bilderGehen && <button type="button" data-skizze="bild" aria-label="Bild einfügen"
              title="Bild einfügen (auch hineinziehen oder Strg + V)" className="pad-skizze__knopf" data-ablegen=""
              onClick={() => dateiFeld.current && dateiFeld.current.click()}><Symbol d={BILD} /></button>}
            {bilderGehen && <input ref={dateiFeld} type="file" accept="image/*" multiple hidden data-skizzebilddatei=""
              onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ""; bilderDazu(f); }} />}
            <button type="button" aria-label={"Stiftdicke " + dicke} title="Stiftdicke wechseln"
              data-skizzedicke={dicke} className="pad-skizze__knopf" onClick={dickeWechseln}>
              <i style={{ width: Math.max(4, dickePx * 1.1), height: Math.max(4, dickePx * 1.1),
                          background: farbe, boxShadow: "0 0 0 1px rgba(255,255,255,.5)" }} /></button>
            <button type="button" data-skizze="eimer" aria-label="Farbeimer: Fläche ausmalen"
              title="Farbeimer: Fläche ausmalen"
              className={"pad-skizze__knopf" + (eimer ? " aktiv" : "")}
              onClick={() => { setEimer(!eimer); setRadierer(false); }}><Symbol d={FARBEIMER} /></button>
            <button type="button" data-skizze="radierer" aria-label="Radierer"
              className={"pad-skizze__knopf" + (radierer ? " aktiv" : "")}
              onClick={() => { setRadierer(!radierer); setEimer(false); }}><Symbol d={RADIERER} /></button>
            <button type="button" data-skizze="zurueck" aria-label="Rückgängig"
              className="pad-skizze__knopf" disabled={!kannZurueck}
              onClick={zurueck}><Symbol d={ZURUECK} /></button>
            <button type="button" data-skizze="loeschen" aria-label="Alles löschen"
              className="pad-skizze__knopf pad-skizze__knopf--rot"
              disabled={!striche.length} onClick={loeschen}><Symbol d={EIMER} /></button>
          </div>}
        {gross && grossKnopf}
      </div>
      {flaecheTeil}
    </div>
  );

  if (!gross) return karte;
  // Gross liegt die Skizze über dem ganzen Pad; in der Spalte bleibt
  // eine leere Kachel, damit sich das Dashboard darunter nicht verschiebt
  const ziel = grossZiel || document.getElementById("pad") || document.body;
  return (
    <>
      <div className="pad-karte2 pad-karte2--skizze" aria-hidden="true" />
      {createPortal(<div className="pad-skizze-gross">{karte}</div>, ziel)}
    </>
  );
}
