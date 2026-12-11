// =================================================================
//  SEITE PRÜFMITTEL (provisorisch, seit 1.558.0, Wunsch Patrick
//  15. November 2026: „Prüfmittelverwaltung … bisher über Gewatec …
//  eine bessere Übersicht, wo was ist, dass man sagen kann, dieser
//  Prüfstift oder diese Lehre ist auf der Maschine“).
//  Seit 1.797.0 eine Seite: oben die zwei Zahlen (zur Prüfung raus,
//  Rückgabekiste), Knopf „An Maschinen“ mit Hallenplan
//  (pruefmittel/Halle.jsx), darunter die Liste wie im Gewatec mit
//  Filter und Sortieren. Ein Tipp auf ein Prüfmittel öffnet sein
//  Fenster: gleich zum Ändern, breit wie das Auftragsfenster (1.1103.0), mit Austragen, Zurück, Heute geprüft, Verlauf.
//  Nur Admins, nie Externe (seiteSichtbar in app.js, Regeln in der
//  Datenbank). Daten in src/daten/pruefmittel.js.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { alt, useDaten, useGemerkt } from "../bruecke.jsx";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { useSeitenSuche, hinzeigen } from "../teile/seitenSuche.js";
import { useEntwurfZurueck } from "../teile/lokalZurueck.js";
import Halle, { LAGE, EXTRA, extraVon } from "./pruefmittel/Halle.jsx";
import { pruefmittelLaden, verlaufLaden, zertifikateLaden, ARTEN, artText, ORTE, STATUS, fehltTabelle,
  maschineText, naechstePruefung, istFaellig, ortText, suchText, zeilenLesen,
  gruppeVon, gruppeText, PRUEFUNG_WO, pruefWoText, baldFaellig, einsatzTage, pruefungenLaden, istNio } from "../daten/pruefmittel.js";
import { pruefungErfassen, Protokoll, ausscheiden, anweisungOeffnen } from "./pruefmittel/Pruefung.jsx";

const gemerkt = { suche: "", kurz: "", typ: "", zustand: "", ort: "", sort: "nr", ab: false, mehr: false };
const T = "pruefmittel";
const ZEIGEN = 300;

// Seit 1.797.0 eine einzige Seite (Wunsch Patrick 25. November 2026: „ich will
// beides kombiniert … Prüfmittel an Maschine per Knopf … unten alle wie Gewatec:
// Status (Icon), Nr, Bez., Typ, Hersteller, Nennmass, Bereich, Lagerort … alles
// andere sieht man, wenn man draufklickt … oben Filter und Sortieren“).
export default function Pruefmittel({ auffrischen, eingebettet }) {
  const [suche, setSuche] = useState(gemerkt.suche);
  const [kurz, setKurz] = useState(gemerkt.kurz);
  const [typ, setTyp] = useState(gemerkt.typ);
  const [zustand, setZustand] = useState(gemerkt.zustand);
  const [ort, setOrt] = useState(gemerkt.ort);
  const [sort, setSort] = useState(gemerkt.sort);
  const [ab, setAb] = useState(gemerkt.ab);
  const [mehr, setMehr] = useState(gemerkt.mehr);
  useGemerkt(gemerkt, { suche, kurz, typ, zustand, ort, sort, ab, mehr });
  // Mehrfachauswahl (seit 1.1118.0): gewählte Ids, Anker für Shift-Klick
  const [wahl, setWahl] = useState(() => new Set());
  const anker = useRef(null);
  const { daten, fehler, neu } = useDaten(pruefmittelLaden, [auffrischen]);

  useSeitenSuche({
    name: "Prüfmittel", platzhalter: "Nr., Bezeichnung, Typ, Hersteller, Mass, Maschine …",
    eintraege: () => ((daten && daten.liste) || []).map((p) => ({
      gruppe: "Prüfmittel", zeichen: "📏", titel: [p.nr, p.bezeichnung].filter(Boolean).join(" · "),
      zeile: [p.typ, p.nennmass || p.mass, ortText(p, daten.maschinen)].filter(Boolean).join(" · "),
      such: suchText(p, daten.maschinen), p })),
    springen: (x) => pmFenster(x.p, daten, neu),
  });

  if (fehler && !daten) {
    return (<>
      {!eingebettet && <h1 className="seitentitel">Prüfmittel</h1>}
      <div className="karte karte--fehler"><p>{fehltTabelle(fehler)
        ? "Die Prüfmittel brauchen noch sql/pruefmittel.sql in Supabase." : alt.fehlertext(fehler)}</p></div>
    </>);
  }
  if (!daten) return (<>{!eingebettet && <h1 className="seitentitel">Prüfmittel</h1>}<div className="laedt">Wird geladen …</div></>);

  const typen = [...new Set(daten.liste.map((p) => p.typ).filter(Boolean))].sort((x, y) => x.localeCompare(y, "de"));
  const s = suche.trim().toLowerCase();
  const passt = (p) => (!s || s.split(/\s+/).every((w) => suchText(p, daten.maschinen).includes(w)))
    && (!typ || p.typ === typ) && (!ort || p.ort_art === ort)
    && (zustand ? zustandVon(p) === zustand : p.status !== "weg");
  const wert = SPALTEN.find((x) => x[0] === sort) || SPALTEN[1];
  const liste = daten.liste.filter(passt).map((p) => [p, wert[2](p, daten)])
    .sort((x, y) => gruppe(x[0]) - gruppe(y[0]) || vergleich(x[1], y[1]) * (ab ? -1 : 1) || vergleich(x[0].nr, y[0].nr)).map((x) => x[0]);
  // dazu Prüfmittel der Maschinen ohne Datenbank-Eintrag (Takamaz, Fräsen), am Text erkannt
  const anMaschinen = daten.liste.filter((p) => p.status !== "weg" && (p.ort_art === "maschine" || (!p.machine_id && extraVon(p))));
  const sortieren = (k) => { if (k === sort) setAb(!ab); else { setSort(k); setAb(false); } };
  const gefiltert = !!(s || typ || ort || zustand);

  return (
    <>
      {!eingebettet && <h1 className="seitentitel">Prüfmittel</h1>}
      <Kurz d={daten} neu={neu} offen={kurz} setOffen={setKurz} vorne={
        <button className="pm-kurz__zahl pm-kurz__zahl--masch" id="pm-maschinen" onClick={() => maschinenFenster(anMaschinen, daten, neu)}>
          <b className="pm-kurz__bild" aria-hidden="true">🏭</b><span>Hallenplan ›</span></button>} />
      <div className="pm-filter" id="pm-filter">
        <div className="pm-suchzeile">
          <label className="pm-such"><span className="pm-such__lupe" aria-hidden="true">⌕</span>
            <input id="pm-suche" type="search" value={suche}
              placeholder="Suchen: Nr., Bezeichnung, Typ, Hersteller, Mass, Maschine" onChange={(e) => setSuche(e.target.value)} /></label>
          <button className="knopf knopf--haupt" id="pm-neu" onClick={() => bearbeiten(null, daten, neu)}>+ Prüfmittel</button>
        </div>
        <div className="pm-fk-reihe">
          <label className={"pm-fk" + (typ ? " pm-fk--an" : "")}><span>Typ</span>
            <select id="pm-f-typ" value={typ} onChange={(e) => setTyp(e.target.value)}>
              <option value="">Alle</option>{typen.map((t) => <option key={t} value={t}>{t}</option>)}</select></label>
          <label className={"pm-fk" + (zustand ? " pm-fk--an" : "")}><span>Status</span>
            <select id="pm-f-status" value={zustand} onChange={(e) => setZustand(e.target.value)}>
              <option value="">Alle</option>{ZUSTAENDE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label className={"pm-fk" + (ort ? " pm-fk--an" : "")}><span>Lagerort</span>
            <select id="pm-f-ort" value={ort} onChange={(e) => setOrt(e.target.value)}>
              <option value="">Alle</option>{ORTE.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
          <label className="pm-fk"><span>Sortieren</span>
            <select id="pm-f-sort" value={sort + (ab ? "-" : "")} onChange={(e) => { const v = e.target.value; setSort(v.replace(/-$/, "")); setAb(v.endsWith("-")); }}>
              {SPALTEN.map(([k, t]) => [<option key={k} value={k}>{t} ↑</option>, <option key={k + "-"} value={k + "-"}>{t} ↓</option>])}</select></label>
        </div>
        {gefiltert && <button className="knopf knopf--still" id="pm-f-weg" onClick={() => { setSuche(""); setTyp(""); setZustand(""); setOrt(""); }}>Filter weg</button>}
        <span className="klein pm-filter__zahl">{zahlText(liste.length)} {gefiltert ? "gefunden" : "Prüfmittel"}</span>
      </div>
      {!daten.liste.length
        ? <div className="karte karte--hinweis"><p>Noch keine Prüfmittel erfasst. Mit „+ Prüfmittel“ eines erfassen.</p></div>
        : !liste.length ? <div className="karte karte--hinweis"><p>Nichts gefunden.</p></div>
        : <Liste liste={mehr ? liste : liste.slice(0, ZEIGEN)} alle={liste} d={daten} neu={neu} sort={sort} ab={ab} sortieren={sortieren}
            wahl={wahl} setWahl={setWahl} anker={anker} />}
      {!mehr && liste.length > ZEIGEN && <div className="pm-mehr"><button className="knopf" id="pm-mehr" onClick={() => setMehr(true)}>
        Alle {zahlText(liste.length)} zeigen</button></div>}
      {wahl.size > 0 && <div className="pm-sammel-platz" aria-hidden="true" />}
      {wahl.size > 0 && <Sammel ps={daten.liste.filter((p) => wahl.has(p.id))} sichtbar={liste} d={daten}
        neu={neu} leeren={() => { setWahl(new Set()); anker.current = null; }} />}
    </>
  );
}

// Status wie in Gewatec als farbiger Punkt
const ZUSTAENDE = [["ok", "In Ordnung"], ["bald", "Bald fällig (30 Tage)"], ["faellig", "Prüfung fällig"],
  ["gesperrt", "Gesperrt"], ["weg", "Ausgeschieden"]];
function zustandVon(p) {
  if (p.status === "weg") return "weg";
  if (p.status === "gesperrt") return "gesperrt";
  if (istFaellig(p)) return "faellig";
  if (baldFaellig(p)) return "bald";
  return "ok";
}
// Immer zuerst die gesperrten, dann die gelben (bald fällig), dann alle anderen in der
// gewählten Sortierung (Patrick 25. November 2026: „alle, welche gesperrt sind, ganz nach
// oben, dann alle, die gelb sind, dann die restlichen“)
// Seit 1.827.0 sind gesperrte rot wie fällige und stehen mit ihnen zuoberst (Patrick: „grau soll rot sein“).
const gruppe = (p) => { const z = zustandVon(p); return z === "gesperrt" || z === "faellig" ? 0 : z === "bald" ? 1 : 2; };
const ZUSTAND_RANG = { faellig: 0, gesperrt: 1, bald: 2, ok: 3, weg: 4 };
const vergleich = (x, y) => {
  if (x == null || x === "") return y == null || y === "" ? 0 : 1;
  if (y == null || y === "") return -1;
  return typeof x === "number" && typeof y === "number" ? x - y
    : String(x).localeCompare(String(y), "de", { numeric: true, sensitivity: "base" });
};
const SPALTEN = [
  ["status", "Status", (p) => ZUSTAND_RANG[zustandVon(p)]],
  ["nr", "Nr.", (p) => p.nr],
  ["bezeichnung", "Bezeichnung", (p) => p.bezeichnung],
  ["typ", "Typ", (p) => p.typ],
  ["hersteller", "Hersteller", (p) => p.hersteller],
  ["nennmass", "Nennmass", (p) => p.nennmass || p.mass],
  ["messbereich", "Messbereich", (p) => p.messbereich],
  ["ort", "Lagerort", (p, d) => ortText(p, d.maschinen)],
];

function StatusPunkt({ p }) {
  const z = zustandVon(p);
  return <span className={"pm-punkt pm-punkt--" + z} title={(ZUSTAENDE.find((x) => x[0] === z) || [0, ""])[1]} data-pmstatus={z} />;
}

// ---------- Übersicht: nur Prüfung fällig und Rückgabekiste ----------

// Gesperrte müssen auch zur Prüfung raus (1.827.0, Patrick 25. November 2026: „die Null kann ja nicht sein“)
export const fuerPruefung = (p) => p.ort_art !== "extern" && (p.status === "gesperrt" || (p.status === "aktiv" && istFaellig(p)));

function Kurz({ d, neu, offen, setOffen, vorne }) {
  const raus = d.liste.filter(fuerPruefung);
  const kiste = d.liste.filter((p) => p.ort_art === "rueckgabe");
  const liste = offen === "raus" ? raus : offen === "kiste" ? kiste : [];
  return (
    <div className="pm-kurz">
      <div className="pm-kurz__zahlen">
        {vorne}
        <button className={"pm-kurz__zahl pm-kurz__zahl--rot" + (offen === "raus" ? " aktiv" : "")}
          id="pm-kurz-raus" onClick={() => setOffen(offen === "raus" ? "" : "raus")}>
          <b>{raus.length}</b><span>Prüfmittel, die zur Prüfung raus müssen</span></button>
        <button className={"pm-kurz__zahl" + (offen === "kiste" ? " aktiv" : "")}
          id="pm-kurz-kiste" onClick={() => setOffen(offen === "kiste" ? "" : "kiste")}>
          <b>{kiste.length}</b><span>In der Rückgabekiste</span></button>
      </div>
      {offen === "kiste" && kiste.length > 0 && <div className="pm-kurz__knopf">
        <button className="knopf knopf--haupt" id="pm-quittieren" onClick={async () => {
          if (await quittieren(kiste)) neu();
        }}>✓ Alle {kiste.length} quittieren und einbuchen</button>
        <span className="klein">Sie kommen in den Prüfmittelschrank, die Einsatztage zählen nicht mehr weiter.</span>
      </div>}
      {offen && (liste.length
        ? <section className="karte" data-pmkurz={offen}>{liste.map((p) => <Zeile key={p.id} p={p} d={d} neu={neu} />)}</section>
        : <div className="karte karte--hinweis"><p>{offen === "raus" ? "Nichts fällig." : "Die Rückgabekiste ist leer."}</p></div>)}
    </div>);
}

// Rückgabekiste quittieren: alles in den Schrank, Einsatztage bis jetzt festhalten
async function quittieren(liste) {
  const vorher = [];
  for (const p of liste) vorher.push(...await alt.rueckSichern(T, { id: p.id }));
  const fehler = (await Promise.all(liste.map((p) => alt.db.from(T).update({
    ort_art: "schrank", machine_id: null, job_id: null, ort_text: null,
    einsatz_tage: Math.round(einsatzTage(p) * 1000) / 1000, zaehlt_seit: null,
  }).eq("id", p.id)))).find((r) => r.error);
  if (vorher.length) alt.merkeSchritt("Rückgabekiste quittiert", [alt.rueckRein(T, vorher)].flat());
  if (fehler) { alt.meldung(alt.fehlertext(fehler.error), "fehler"); return true; }
  alt.meldung(liste.length + " Prüfmittel eingebucht.", "gut");
  return true;
}

// ---------- An Maschinen (Fenster) ----------

function maschinenFenster(liste, d, neu) {
  fensterOeffnen((zu) => <AnMaschinen liste={liste} d={d} zu={zu} neu={neu} />, null, "pm-huelle");
}

function AnMaschinen({ liste, d, zu, neu }) {
  // Gewählte Maschine samt Lage im Bild; ihre Prüfmittel stehen in einem kleinen
  // Fenster gleich daneben wie die Schnellvorschau der Planwand (Patrick 25. November 2026)
  const [wahl, setWahl] = useState(null);
  const gewaehlt = wahl && wahl.id;
  const jeMaschine = new Map();
  const ort = (p) => p.machine_id || extraVon(p);
  liste.forEach((p) => {
    if (!jeMaschine.has(ort(p))) jeMaschine.set(ort(p), []);
    jeMaschine.get(ort(p)).push(p);
  });
  const zahl = new Map([...jeMaschine].map(([id, l]) => [id, l.length]));
  const faellig = new Set(liste.filter(istFaellig).map(ort));
  // Maschinen mit Prüfmitteln, die nicht im Hallenplan stehen (z.B. 303/304)
  const ausserhalb = [...jeMaschine.keys()].filter((id) => !EXTRA.some((e) => e.id === id)).map((id) => d.maschinen.find((m) => m.id === id))
    .filter((m) => !m || !LAGE[String(m.machine_number || "")]);
  const waehlen = (id, el) => setWahl(id ? { id, rect: el && el.getBoundingClientRect ? el.getBoundingClientRect() : null } : null);
  const oeffnen = (p) => { zu(); pmFenster(p, d, neu); };
  // Tipp daneben schliesst das kleine Fenster
  useEffect(() => {
    if (!wahl) return undefined;
    const weg = (e) => {
      if (e.target.closest && (e.target.closest(".pm-pop") || e.target.closest("[data-pmmaschine]") || e.target.closest(".pm-ausserhalb"))) return;
      setWahl(null);
    };
    const taste = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setWahl(null); } };
    document.addEventListener("pointerdown", weg, true);
    document.addEventListener("keydown", taste, true);
    return () => { document.removeEventListener("pointerdown", weg, true); document.removeEventListener("keydown", taste, true); };
  }, [wahl]);
  const mGew = gewaehlt && d.maschinen.find((m) => m.id === gewaehlt);
  const pms = gewaehlt ? jeMaschine.get(gewaehlt) || [] : [];
  let lage = { left: 16, top: 80 };
  if (wahl && wahl.rect) {
    const r = wahl.rect, B = 360, vw = window.innerWidth, vh = window.innerHeight;
    const left = r.right + 10 + B <= vw ? r.right + 10 : Math.max(8, r.left - 10 - B);
    lage = { left, top: Math.max(8, Math.min(r.top, vh - 80)), maxHeight: Math.max(160, vh - Math.max(8, Math.min(r.top, vh - 80)) - 12) };
  }
  return (
    <div className="dialog dialog--breit pm-fenster pm-anmaschinen" role="dialog" aria-modal="true" id="pm-maschinen-fenster">
      <div className="blatt__kopf">
        <h2>Hallenplan</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Schliessen</button>
      </div>
      <p className="hinweis">Maschine antippen zeigt ihre Prüfmittel. Die Zahl sagt, wie viele dort sind, rot = Prüfung fällig.</p>
      <Halle maschinen={d.maschinen} zahl={zahl} faellig={faellig} gewaehlt={gewaehlt} waehlen={waehlen} />
      {ausserhalb.length > 0 && (
        <div className="pm-ausserhalb">Nicht im Plan:{" "}
          {ausserhalb.map((m, i) => (
            <button key={m ? m.id : "x" + i} className={"knopf knopf--klein" + (m && gewaehlt === m.id ? " aktiv" : "")}
              onClick={(e) => m && waehlen(gewaehlt === m.id ? null : m.id, e.currentTarget)}>
              {maschineText(m)} ({jeMaschine.get(m ? m.id : null)?.length || 0})
            </button>))}
        </div>)}
      {!liste.length && <p className="hinweis">An keiner Maschine ist ein Prüfmittel ausgetragen.</p>}
      {wahl && (
        <div className="pm-pop" id="pm-pop" style={lage} data-pmmaschine-pop={gewaehlt}>
          <div className="pm-pop__kopf">
            <b>{mGew ? maschineText(mGew) : (EXTRA.find((e) => e.id === gewaehlt) || {}).name}</b>
            <button className="knopf knopf--still knopf--klein" aria-label="Schliessen" onClick={() => setWahl(null)}>✕</button>
          </div>
          {pms.length ? <div className="pm-maschine" data-pmmaschine={gewaehlt}>
            {pms.map((p) => <Zeile key={p.id} p={p} d={d} neu={neu} ohneOrt klick={oeffnen} />)}
          </div> : <p className="hinweis">An dieser Maschine ist kein Prüfmittel ausgetragen.</p>}
        </div>)}
    </div>);
}

function Zeile({ p, d, neu, ohneOrt, klick }) {
  const faellig = istFaellig(p);
  return (
    <button className={"pm-zeile" + (p.status !== "aktiv" ? " pm-zeile--aus" : "")} data-pm={p.id}
      onClick={() => klick ? klick(p) : pmFenster(p, d, neu)}>
      <span className="pm-zeile__nr">{p.nr || "–"}</span>
      <span className="pm-zeile__was">
        <b>{p.bezeichnung}</b>{(p.nennmass || p.mass) ? " " + (p.nennmass || p.mass) : ""}
        <span className="klein">
          {[p.ort_text && (ohneOrt ? p.ort_art === "maschine" : p.ort_art !== "person") ? p.ort_text : null,
            p.hoco ? "für " + p.hoco : null,
            p.ort_art !== "schrank" && p.seit ? "seit " + alt.kurzDatum(String(p.seit).slice(0, 10)) : null,
            einsatzTage(p) >= 0.05 ? tageText(p) : null].filter(Boolean).join(" · ")}
        </span>
      </span>
      {faellig && <span className="pm-schild pm-schild--warn">{p.pruefung_wo === "extern" ? "Kalibrierung fällig" : "Prüfung fällig"}</span>}
      {!faellig && baldFaellig(p) && <span className="pm-schild">fällig {alt.kurzDatum(naechstePruefung(p))}</span>}
      {p.status === "gesperrt" && <span className="pm-schild pm-schild--rot">{istNio(p) ? "n.i.O. gesperrt" : "Gesperrt"}</span>}
      {p.status === "weg" && <span className="pm-schild">Ausgeschieden</span>}
    </button>);
}

const tageText = (p) => {
  const t = einsatzTage(p);
  return (t < 10 ? t.toFixed(1) : Math.round(t)) + (p.intervall_tage ? " / " + p.intervall_tage : "")
    + " Einsatztage" + (p.zaehlt_seit ? " (läuft)" : "");
};

// ---------- Liste wie Gewatec ----------

// Mehrfachauswahl (seit 1.1118.0, Wunsch Patrick 7. Dezember 2026: „bei Verwaltung
// mehrere anwählen können, z.B. alle zum Kalibrieren schicken, dass man nicht alle
// einzeln machen muss“): Häkchen vorne je Zeile, oben alle gefundenen, Strg-Klick
// auf eine Zeile wählt dazu, Shift-Klick wählt von der letzten bis hierher.
// Ein gewöhnlicher Klick auf die Zeile öffnet weiterhin das Fenster.
function Liste({ liste, alle, d, neu, sort, ab, sortieren, wahl, setWahl, anker }) {
  const alleAn = alle.length > 0 && alle.every((p) => wahl.has(p.id));
  const teils = !alleAn && alle.some((p) => wahl.has(p.id));
  const kopfHaken = useRef(null);
  useEffect(() => { if (kopfHaken.current) kopfHaken.current.indeterminate = teils; }, [teils]);
  const umschalten = (p) => setWahl((w) => { const n = new Set(w); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; });
  const bereich = (p) => {
    const i = liste.findIndex((x) => x.id === anker.current), j = liste.findIndex((x) => x.id === p.id);
    if (i < 0 || j < 0) { umschalten(p); return; }
    const teil = liste.slice(Math.min(i, j), Math.max(i, j) + 1);
    setWahl((w) => { const n = new Set(w); teil.forEach((x) => n.add(x.id)); return n; });
  };
  const waehlen = (e, p) => {
    if (e.shiftKey && anker.current) bereich(p); else umschalten(p);
    anker.current = p.id;
  };
  return (
    <div className="karte pm-tabelle-karte">
      <table className="pm-tabelle pm-tabelle--gw" id="pm-tabelle">
        <thead><tr>{SPALTEN.map(([k, t]) => (
          <th key={k} data-pmsort={k} className={sort === k ? "aktiv" : ""} onClick={() => sortieren(k)}
            aria-sort={sort === k ? (ab ? "descending" : "ascending") : "none"}>
            {k === "status" ? <input type="checkbox" className="pm-haken" id="pm-alle-waehlen" ref={kopfHaken} checked={alleAn}
              title={"Alle " + zahlText(alle.length) + " gefundenen auswählen"} aria-label="Alle gefundenen auswählen"
              onClick={(e) => e.stopPropagation()}
              onChange={() => { anker.current = null; setWahl((w) => { const n = new Set(w); alle.forEach((p) => alleAn ? n.delete(p.id) : n.add(p.id)); return n; }); }} />
              : t}{k !== "status" && sort === k ? (ab ? " ↓" : " ↑") : ""}</th>))}</tr></thead>
        <tbody>
          {liste.map((p) => (
            <tr key={p.id} data-pm={p.id} className={wahl.has(p.id) ? "pm-gewaehlt" : ""}
              onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
              onClick={(e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) waehlen(e, p); else pmFenster(p, d, neu); }}>
              <td className="pm-td-status" onClick={(e) => { e.stopPropagation(); waehlen(e, p); }}>
                <input type="checkbox" className="pm-haken" data-pmhaken={p.id} checked={wahl.has(p.id)} readOnly tabIndex={-1}
                  aria-label={"Auswählen " + (p.nr || p.bezeichnung)} /><StatusPunkt p={p} /></td>
              <td className="pm-td-nr">{p.nr || "–"}</td>
              <td className="pm-td-bez"><b>{p.bezeichnung}</b></td>
              <td>{p.typ || ""}</td>
              <td>{p.hersteller || ""}</td>
              <td>{p.nennmass || p.mass || ""}</td>
              <td>{p.messbereich || ""}</td>
              <td>{ortText(p, d.maschinen)}</td>
            </tr>))}
        </tbody>
      </table>
    </div>);
}

// ---------- Sammelaktionen für die gewählten ----------
// Dieselben Änderungen wie im Fenster eines Prüfmittels, nur für alle gewählten
// auf einmal; den Verlauf je Prüfmittel schreibt die Datenbank wie gewohnt selbst.
// Ein Strg + Z nimmt die ganze Sammelaktion zurück.

function Sammel({ ps, sichtbar, d, neu, leeren }) {
  const n = ps.length;
  const versteckt = n - ps.filter((p) => sichtbar.includes(p)).length;
  const fertig = (ok) => { if (ok) { leeren(); neu(); } };
  const nText = zahlText(n) + " Prüfmittel";
  const kalibrieren = async () => {
    const w = await alt.dialogFelder({ titel: nText + " zum Kalibrieren schicken",
      text: "Sie werden als „Extern / Kalibrierung“ ausgetragen. Zurück kommen sie später mit „Heute geprüft“ oder „Zurück in den Schrank“.",
      felder: [{ name: "text", label: "Firma / Grund (freiwillig)", wert: "", platzhalter: "z.B. Kalibrierung bei …" }],
      bestaetigen: "Zum Kalibrieren schicken" });
    if (!w) return;
    fertig(await sammelAendern([[ps, { ort_art: "extern", machine_id: null, ort_text: (w.text || "").trim() || null }]],
      nText + " zum Kalibrieren"));
  };
  const schrank = async () => fertig(await sammelAendern([[ps.filter((p) => p.ort_art !== "schrank"),
    { ort_art: "schrank", machine_id: null, ort_text: null }]], nText + " zurück in den Schrank"));
  const geprueft = async () => {
    const heute = alt.isoDatum(new Date()), jetzt = new Date().toISOString();
    // Seit 1.1178.0 je Prüfmittel ein Eintrag i.O. im Prüfprotokoll; die Datenbank setzt
    // dann „Zuletzt geprüft“ selbst, hier trotzdem gleich mit (auch ohne die Tabelle).
    const ich = (alt.meinName && alt.meinName()) || null;
    const zeilen = ps.map((p) => ({ pruefmittel_id: p.id, am: heute, ergebnis: "io",
      wo: p.pruefung_wo === "extern" ? "extern" : "intern",
      pruefer: p.pruefung_wo === "extern" ? (p.ort_art === "extern" && p.ort_text) || null : ich, bemerkung: "Sammelquittung" }));
    const r = await alt.db.from("pruefmittel_pruefungen").insert(zeilen).select("id");
    if (r.error && !fehltTabelle(r.error)) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    const extra = r.error ? [] : (r.data || []).map((x) => alt.rueckWeg("pruefmittel_pruefungen", { id: x.id }));
    const laufen = ps.filter((p) => p.zaehlt_seit), still = ps.filter((p) => !p.zaehlt_seit);
    fertig(await sammelAendern([[laufen, { letzte_pruefung: heute, einsatz_tage: 0, zaehlt_seit: jetzt }],
      [still, { letzte_pruefung: heute, einsatz_tage: 0, zaehlt_seit: null }]], nText + " heute geprüft", extra));
  };
  const status = async () => {
    const s = await alt.auswahlDialog("Status für " + nText, STATUS.map(([wert, text]) => ({ wert, text })));
    if (!s) return;
    fertig(await sammelAendern([[ps.filter((p) => p.status !== s), { status: s }]], nText + ": Status"));
  };
  const loeschenAlle = async () => {
    const ok = await alt.nachfragen({ titel: nText + " löschen",
      text: nText + " samt Verlauf löschen? Ausgeschiedene besser mit „Status“ → „Ausgeschieden“.",
      bestaetigen: "Alle " + zahlText(n) + " löschen", gefahr: true });
    if (ok) fertig(await sammelLoeschen(ps, nText + " gelöscht"));
  };
  // Als Portal in body: ein Vorfahr der Seite hat transform, darum würde fixed sonst nicht greifen
  return createPortal(
    <div className="pm-sammel" id="pm-sammel" role="toolbar" aria-label="Sammelaktionen">
      <b className="pm-sammel__zahl" id="pm-sammel-zahl">{nText} gewählt{versteckt ? " (" + versteckt + " ausgeblendet)" : ""}</b>
      <button className="knopf knopf--klein knopf--haupt" id="pm-s-kalib" onClick={kalibrieren}>🚚 Zum Kalibrieren schicken</button>
      <button className="knopf knopf--klein" id="pm-s-ort" onClick={() => austragen(ps, d, () => fertig(true))}>Ort ändern …</button>
      <button className="knopf knopf--klein" id="pm-s-schrank" onClick={schrank}>Zurück in den Schrank</button>
      <button className="knopf knopf--klein" id="pm-s-geprueft" onClick={geprueft}>Heute geprüft</button>
      <button className="knopf knopf--klein" id="pm-s-status" onClick={status}>Status …</button>
      <button className="knopf knopf--klein knopf--gefahr" id="pm-s-loeschen" onClick={loeschenAlle}>Löschen</button>
      <button className="knopf knopf--klein knopf--still" id="pm-s-weg" onClick={leeren}>Auswahl aufheben</button>
    </div>, document.body);
}

// Stücke zu 150, damit die Adresse der Anfrage (id=in.(…)) nicht zu lang wird
const stuecke = (ids) => { const aus = []; for (let i = 0; i < ids.length; i += 150) aus.push(ids.slice(i, i + 150)); return aus; };

// gruppen: [[Prüfmittel, Änderung], …]; alles zusammen ein Rückgängig-Schritt
async function sammelAendern(gruppen, schritt, extra) {
  const vorher = [];
  let fehler = null, zahl = 0;
  for (const [ps, daten] of gruppen) {
    for (const ids of stuecke(ps.map((p) => p.id))) {
      vorher.push(...await alt.rueckSichern(T, { id: ids }));
      const r = await alt.db.from(T).update(daten).in("id", ids);
      if (r.error) { fehler = r.error; break; }
      zahl += ids.length;
    }
    if (fehler) break;
  }
  if (vorher.length || (extra && extra.length)) alt.merkeSchritt(schritt, [...(extra || []), ...[alt.rueckRein(T, vorher)].flat()]);
  if (fehler) { alt.meldung(alt.fehlertext(fehler), "fehler"); return zahl > 0; }
  alt.meldung(zahl ? zahlText(zahl) + " Prüfmittel gespeichert." : "Nichts zu ändern.", "gut");
  return true;
}

async function sammelLoeschen(ps, schritt) {
  const vorher = [];
  let fehler = null;
  for (const ids of stuecke(ps.map((p) => p.id))) {
    vorher.push(...await alt.rueckSichern(T, { id: ids }));
    const r = await alt.db.from(T).delete().in("id", ids);
    if (r.error) { fehler = r.error; break; }
  }
  if (vorher.length) alt.merkeSchritt(schritt, alt.rueckRein(T, vorher));
  if (fehler) { alt.meldung(alt.fehlertext(fehler), "fehler"); return true; }
  alt.meldung(zahlText(ps.length) + " Prüfmittel gelöscht.", "gut");
  return true;
}

// ---------- Fenster eines Prüfmittels ----------
// Seit 1.1103.0 geht das Fenster gleich zum Ändern auf (Wunsch Patrick
// 7. Dezember 2026: „soll gleich so aufgehen, dass man es gleich bearbeiten
// kann … das Bearbeitenfeld ist nicht gut, mache es ähnlich wie beim
// Planwand-Auftragsfenster, so quer, dass alles auf einmal ansehbar ist“).
// Darum keine Liste mehr und kein Knopf „Bearbeiten“: alle Angaben stehen
// als Felder in einem breiten Raster. Speichern schreibt nur Geändertes;
// wer mit Änderungen schliesst (Schliessen, Escape, daneben tippen),
// speichert sie ebenfalls, damit nichts verloren geht. Ein neues Prüfmittel
// nutzt dasselbe Fenster (ohne Knöpfe und Verlauf).

// Felder des Fensters: [Name im Entwurf, Spalte in der Tabelle, Beschriftung, Art, Platzhalter/Auswahl]
// Seit 1.1187.0 in zwei Gruppen „Stammdaten“ und „Prüfung“ (Wunsch Patrick
// 11. Dezember 2026: „besseres Layout“). Doppeltes ist aus dem Fenster weg:
// „Mass“ war immer gleich Nennmass bzw. Messbereich (live geprüft, 0 Abweichungen)
// und wird jetzt daraus gesetzt; „Art“ (Gruppe Lehre/Messmittel) folgt aus dem
// Typ (`artAusTyp`); „Für HOCO Nr.“ war bei keinem einzigen Prüfmittel
// ausgefüllt und nirgends gebraucht (Patrick: „braucht es meiner Meinung nach
// nicht“). Die Spalten bleiben in der Tabelle, nur das Fenster zeigt sie nicht mehr.
const STAMM = [
  ["nr", "nr", "Nr. (wie Gewatec)", "text", "PM-0123"],
  ["bezeichnung", "bezeichnung", "Bezeichnung", "text", "Grenzlehrdorn …"],
  ["typ", "typ", "Typ", "typ", "Grenzlehrdorn, Messschieber …"],
  ["hersteller", "hersteller", "Hersteller", "text", ""],
  ["nennmass", "nennmass", "Nennmass", "text", "4.000 H7"],
  ["messbereich", "messbereich", "Messbereich", "text", "0–150 mm"],
  ["status", "status", "Status", "wahl", STATUS],
];
const PRUEF = [
  ["wo", "pruefung_wo", "Wer prüft", "wahl", [["", "–"], ...PRUEFUNG_WO]],
  ["intervall", "intervall_monate", "Prüfen alle … Monate", "zahl", "leer = keine Frist"],
  ["tage", "intervall_tage", "Oder nach … Einsatztagen", "zahl", "leer = nur nach Monaten"],
  ["letzte", "letzte_pruefung", "Zuletzt geprüft", "datum", ""],
];
const FELDER = [...STAMM, ...PRUEF];

// Art (für Gruppe Lehre/Prüfstift/Messmittel und Kacheln) aus dem Typ, wie ihn das
// Gewatec schreibt („Gewinde-Grenzdorn“, „Bügelmessschraube“ …)
export const artAusTyp = (typ) => {
  const t = String(typ || "").toLowerCase().trim();
  if (!t) return null;
  const genau = ARTEN.find(([, txt]) => txt.toLowerCase() === t);
  if (genau) return genau[0];
  if (/gewinde/.test(t)) return /ring/.test(t) ? "gewindering" : "gewindedorn";
  if (/kontrollring/.test(t)) return "kontrollring";
  if (/lehrring/.test(t)) return "lehrring";
  if (/lehrdorn|grenzdorn/.test(t)) return "lehrdorn";
  if (/stift/.test(t)) return "pruefstift";
  if (/radius|formlehre/.test(t)) return "radius";
  if (/messschieber/.test(t)) return "messschieber";
  if (/bügelmess|^mikrometer/.test(t)) return "mikrometer";
  if (/messuhr|fühlhebel/.test(t)) return "messuhr";
  return "anderes";
};

const entwurfVon = (p) => {
  const e = { notiz: (p && p.notiz) || "" };
  for (const [k, sp] of FELDER) e[k] = p && p[sp] != null ? String(p[sp]) : (k === "status" ? "aktiv" : "");
  return e;
};

// Entwurf → Spalten der Tabelle (leer = null), wie früher im Dialog.
// p = gespeicherter Stand (für Art und Mass, die nicht mehr als Feld da sind)
const datenVon = (w, p) => {
  const t = (x) => (x || "").trim() || null;
  const z = (x) => Number(x) > 0 ? Math.round(Number(x)) : null;
  const typ = t(w.typ), nennmass = t(w.nennmass), messbereich = t(w.messbereich);
  // Art nur neu bestimmen, wenn der Typ neu ist oder geändert wurde
  const art = p && (p.typ || null) === typ ? (p.art || null) : (artAusTyp(typ) || (p && p.art) || null);
  return {
    nr: t(w.nr), bezeichnung: (w.bezeichnung || "").trim(), art,
    typ, hersteller: t(w.hersteller), nennmass, messbereich,
    // Mass (für Suche und Ausbuchen) = Nennmass, sonst Messbereich, sonst wie bisher
    mass: nennmass || messbereich || (p && p.mass) || null,
    intervall_monate: z(w.intervall), intervall_tage: z(w.tage),
    pruefung_wo: w.wo || null, letzte_pruefung: /^\d{4}-\d{2}-\d{2}$/.test(w.letzte || "") ? w.letzte : null,
    status: w.status || "aktiv", notiz: t(w.notiz),
  };
};

// Nur was sich gegenüber dem gespeicherten Stand geändert hat
const geaendertVon = (p, w) => {
  const d = datenVon(w, p), aus = {};
  for (const k of Object.keys(d)) {
    const alt_ = p[k] == null || p[k] === "" ? null : p[k];
    if (String(alt_ ?? "") !== String(d[k] ?? "")) aus[k] = d[k];
  }
  return aus;
};

function pmFenster(p, d, neu) {
  const merk = { speichern: null };
  fensterOeffnen((zu) => <PmFenster p={p} d={d} zu={zu} neu={neu} merk={merk} />,
    () => { if (merk.speichern) merk.speichern(); }, "pm-huelle");
}

function PmFenster({ p: start, d, zu, neu, merk }) {
  const [p, setP] = useState(start);   // gespeicherter Stand (nach Speichern nachgeführt)
  const [w, setW] = useState(() => entwurfVon(start));
  const { daten: verlauf } = useDaten(() => start ? verlaufLaden(start.id) : Promise.resolve([]), []);
  const { daten: zerts } = useDaten(() => start ? zertifikateLaden(start.nr) : Promise.resolve([]), []);
  // Prüfprotokoll (seit 1.1178.0); null = Tabelle fehlt noch, dann wie vorher „Heute geprüft“
  const { daten: pruefungen } = useDaten(() => start ? pruefungenLaden(start.id).catch(() => null) : Promise.resolve([]), []);
  const nachher = d.liste.find((x) => p && p.ersetzt_durch && x.nr === p.ersetzt_durch);
  const vorgaenger = p && p.nr ? d.liste.filter((x) => x.ersetzt_durch === p.nr) : [];
  useEntwurfZurueck(w, setW, true, alt.meldung);
  const aenderung = p ? geaendertVon(p, w) : null;
  const offen = p ? Object.keys(aenderung).length > 0 : true;
  const setze = (k) => (e) => setW((x) => ({ ...x, [k]: e.target.value }));
  // Vorschau aus dem Entwurf, damit „Nächste Prüfung“ gleich mitgeht
  const vor = { ...(p || {}), ...datenVon(w, p) };
  const n = naechstePruefung(vor);
  const fertig = () => { if (merk) merk.speichern = null; zu(); neu(); };

  const speichern = async (schliessen) => {
    const daten = datenVon(w, p);
    if (!daten.bezeichnung) { alt.meldung("Bitte eine Bezeichnung eintragen.", "warn"); return false; }
    if (!p) {
      const { data, error } = await alt.db.from(T).insert({ ...daten, ort_art: "schrank" }).select("id");
      if (error) { alt.meldung(fehltTabelle(error) ? "Die Prüfmittel brauchen noch sql/pruefmittel.sql in Supabase." : alt.fehlertext(error), "fehler"); return false; }
      const id = Array.isArray(data) && data[0] && data[0].id;
      if (id) alt.merkeSchritt("Prüfmittel " + daten.bezeichnung, alt.rueckWeg(T, { id }));
      alt.meldung("Erfasst. Es steht im Prüfmittelschrank.", "gut");
      fertig();
      if (id) setTimeout(() => hinzeigen('[data-pm="' + id + '"]'), 300);
      return true;
    }
    const nur = geaendertVon(p, w);
    if (!Object.keys(nur).length) { if (schliessen) fertig(); return true; }
    if (!(await aendern(p, nur, "Ändern von " + daten.bezeichnung))) return false;
    setP({ ...p, ...nur });
    if (schliessen) fertig(); else neu();
    return true;
  };
  // Beim Zugehen ohne Speichern: Geändertes trotzdem sichern (nur bei bestehenden)
  if (merk) merk.speichern = p && offen ? () => { speichern(false); } : null;
  const enter = (e) => { if (e.key === "Enter" && !e.shiftKey && e.target.tagName !== "TEXTAREA") { e.preventDefault(); speichern(true); } };

  const feld = ([k, , label, art, extra]) => (
    <label key={k} className="feld pm-feld">
      <span>{label}{k === "bezeichnung" ? " *" : ""}</span>
      {art === "wahl"
        ? <select id={"pmf-" + k} value={w[k]} onChange={setze(k)}>{extra.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        : <input id={"pmf-" + k} type={art === "zahl" ? "number" : art === "datum" ? "date" : "text"} min={art === "zahl" ? 0 : undefined}
            value={w[k]} placeholder={extra || ""} onChange={setze(k)} onKeyDown={enter}
            list={art === "typ" ? "pm-typen" : undefined}
            data-fokus={!p && k === "nr" ? "" : undefined} />}
    </label>);
  // Vorschläge für den Typ: die schon vorhandenen Typen, sonst die Arten
  const typen = [...new Set([...d.liste.map((x) => x.typ).filter(Boolean), ...ARTEN.filter((x) => x[0] !== "anderes").map((x) => x[1])])].sort();

  // Knöpfe (seit 1.1187.0, Patrick 11. Dezember 2026: „schwierig, sich dort
  // zurechtzufinden“): Speichern/Schliessen oben rechts im Kopf, Ort-Knöpfe direkt
  // beim Ort, Prüf-Knöpfe beim Abschnitt Prüfung, Ausscheiden und Löschen
  // abgesetzt ganz unten, damit man sie nicht aus Versehen erwischt.
  return (
    <div className="dialog dialog--breit pm-fenster pm-fenster--quer" role="dialog" aria-modal="true" id="pm-fenster">
      <div className="blatt__kopf">
        <h2>{p ? [p.nr, p.bezeichnung].filter(Boolean).join(" · ") : "Neues Prüfmittel"}</h2>
        <div className="pm-kopfknoepfe">
          <button className={"knopf" + (offen ? " knopf--haupt" : "")} id="pm-speichern" disabled={!offen}
            title={offen ? "" : "Nichts geändert"}
            onClick={() => speichern(true)}>{p ? "Speichern" : "Erfassen"}</button>
          <button className="knopf knopf--still" data-zu="" onClick={zu}>{p ? "Schliessen" : "Abbrechen"}</button>
        </div>
      </div>
      {p && <div className="pm-oben">
        <div className="pm-wo-jetzt" id="pm-wo-jetzt">
          <span className="klein">Ist jetzt</span>
          <b>{ortText(p, d.maschinen)}</b>
          {p.ort_art !== "schrank" && p.seit ? <span className="klein">seit {alt.datumZeitKurz(p.seit)}</span> : null}
          <span className="pm-knoepfe pm-knoepfe--ort">
            <button className="knopf knopf--haupt pm-knopf-ort" id="pm-austragen"
              onClick={() => { zu(); austragen(p, d, neu); }}>Austragen / Ort ändern</button>
            {p.ort_art !== "schrank" && <button className="knopf" id="pm-zurueck"
              onClick={async () => { if (await ortSetzen(p, { ort_art: "schrank", machine_id: null, ort_text: null }, "Zurück in den Schrank")) fertig(); }}>
              Zurück in den Schrank</button>}
          </span>
        </div>
      </div>}
      {p && istNio(p) && p.status !== "weg" && <div className="pm-banner pm-banner--rot" id="pm-nio-banner">
        <b>Gesperrt: n.i.O. seit {tagText(p.nio_seit)}.</b> Wird nicht mehr ausgebucht. Wieder frei mit einer Prüfung i.O., sonst ausscheiden.</div>}
      {p && p.status === "weg" && <div className="pm-banner" id="pm-weg-banner">
        <b>Ausgeschieden{p.ausgeschieden_am ? " am " + tagText(p.ausgeschieden_am) : ""}</b>
        {p.ausgeschieden_grund ? " · Grund: " + p.ausgeschieden_grund : ""}
        {p.ersetzt_durch ? <> · ersetzt durch {nachher
          ? <button type="button" className="knopf knopf--klein knopf--still" id="pm-ersetzt-durch" onClick={() => { zu(); pmFenster(nachher, d, neu); }}>{nachher.nr} {nachher.bezeichnung}</button>
          : <b>{p.ersetzt_durch}</b>}</> : null}</div>}
      {vorgaenger.length > 0 && <div className="pm-banner" id="pm-ersetzt-banner">Ersetzt {vorgaenger.map((x) => (
        <button key={x.id} type="button" className="knopf knopf--klein knopf--still" onClick={() => { zu(); pmFenster(x, d, neu); }}>{x.nr} {x.bezeichnung}</button>))}</div>}
      <datalist id="pm-typen">{typen.map((x) => <option key={x} value={x} />)}</datalist>

      <section className="pm-gruppe" id="pm-gruppe-stamm">
        <h3 className="pm-gruppe__titel">Stammdaten</h3>
        <div className="pm-raster" id="pm-raster">
          {STAMM.map(feld)}
          <label className="feld pm-feld pm-feld--notiz1">
            <span>Notiz</span>
            <textarea id="pmf-notiz" rows={1} value={w.notiz} onChange={setze("notiz")} />
          </label>
        </div>
      </section>

      <section className="pm-gruppe" id="pm-gruppe-pruefung">
        <div className="pm-gruppe__kopf">
          <h3 className="pm-gruppe__titel">Prüfung</h3>
          {p && <span className="pm-knoepfe">
            {pruefungen === null
              ? <button className="knopf knopf--klein" id="pm-geprueft" onClick={async () => {
                  if (await aendern(p, { letzte_pruefung: alt.isoDatum(new Date()), einsatz_tage: 0,
                    zaehlt_seit: p.zaehlt_seit ? new Date().toISOString() : null }, "Prüfung " + p.bezeichnung)) fertig();
                }}>{p.pruefung_wo === "extern" ? "Heute kalibriert zurück" : "Heute geprüft"}</button>
              : <button className="knopf knopf--klein" id="pm-pruefung" onClick={() => pruefungErfassen(p, zerts, fertig)}>
                  ✓ Prüfung erfassen</button>}
            <button className="knopf knopf--klein knopf--still" id="pm-anweisung-knopf" onClick={() => anweisungOeffnen(p)}>Prüfanweisung</button>
          </span>}
        </div>
        <div className="pm-raster" id="pm-raster-pruefung">
          {PRUEF.map(feld)}
          <div className="feld pm-feld pm-feld--info">
            <span>Status jetzt</span>
            <div className="pm-info"><StatusPunkt p={vor} /> {(ZUSTAENDE.find((x) => x[0] === zustandVon(vor)) || [0, ""])[1]}</div>
          </div>
          <div className="feld pm-feld pm-feld--info">
            <span>Nächste Prüfung</span>
            <div className={"pm-info" + (istFaellig(vor) ? " pm-rot" : "")} id="pm-naechste">{n ? alt.langDatum(n) : "–"}</div>
          </div>
          {p && <div className="feld pm-feld pm-feld--info">
            <span>Einsatztage seit letzter Prüfung</span>
            <div className="pm-info">{tageText(p)}</div>
          </div>}
          {/* Was „Einsatztage“ heisst (Patrick 11. Dezember 2026: „was ist das mit prüfen nach Einsatztagen?“) */}
          <p className="hinweis pm-tage-hinweis" id="pm-tage-hinweis">
            Einsatztage zählen nur, solange es an einem laufenden Auftrag ausgebucht ist.
            Fällig wird es nach den Monaten <b>oder</b> den Einsatztagen, was zuerst kommt.</p>
        </div>
      </section>

      {p && <>
        <Protokoll pruefungen={pruefungen} p={p} fertig={fertig} namen={d.personen} />
        {/* Zertifikate aus dem Gewatec (seit 1.1176.0, Wunsch Patrick 10. Dezember 2026), neuste zuoberst; Tipp öffnet */}
        <h3 className="pm-verlauf__titel">Zertifikate{zerts && zerts.length ? " (" + zerts.length + ")" : ""}</h3>
        {!zerts ? <div className="laedt">Wird geladen …</div>
          : !zerts.length ? <p className="hinweis" id="pm-zert-keine">Keine Zertifikate.</p>
          : <ul className="pm-verlauf pm-zert" id="pm-zert">
              {zerts.map((z) => (
                <li key={z.id}><button type="button" className="pm-zert__knopf" data-pmzert={z.id}
                    onClick={() => alt.betrachter(z.url, (z.name || "Zertifikat") + " · " + (p.nr || ""), /\.pdf$/i.test(z.url || z.name || ""))}>
                  <span aria-hidden="true">📄</span> <b>{(z.name || "Zertifikat").replace(/\.[a-z0-9]+$/i, "")}</b></button>
                  <span className="klein">{tagText(z.datum)}{z.gueltig_bis ? " · gültig bis " + tagText(z.gueltig_bis) : ""}</span></li>))}
            </ul>}
        <h3 className="pm-verlauf__titel">Verlauf</h3>
        {!verlauf ? <div className="laedt">Wird geladen …</div>
          : !verlauf.length ? <p className="hinweis">Noch nichts.</p>
          : <ul className="pm-verlauf" id="pm-verlauf">
              {verlauf.map((v) => (
                <li key={v.id}><span className="klein">{alt.datumZeitKurz(v.am)}</span>
                  <b>{{ erfasst: "Erfasst", "zurück": "Zurück", ausgetragen: "Ausgetragen", "geprüft": "Geprüft", status: "Status" }[v.was] || v.was}</b>
                  <span>{v.was === "status" ? (STATUS.find((x) => x[0] === v.nach) || [0, v.nach])[1] : v.nach}</span>
                  <span className="klein">{d.personen.get(v.von) || alt.SYSTEM_NAME}</span></li>))}
            </ul>}
        <div className="pm-gefahr" id="pm-gefahr">
          <span className="klein">Nicht mehr gebraucht?</span>
          {p.status !== "weg" && <button className="knopf knopf--klein knopf--still" id="pm-ausscheiden" onClick={() => ausscheiden(p, fertig)}>Ausscheiden</button>}
          <button className="knopf knopf--klein knopf--still pm-loeschen" id="pm-loeschen" onClick={async () => { if (await loeschen(p)) fertig(); }}>Löschen</button>
        </div>
      </>}
    </div>);
}

// 2026-11-20… → 20.11.2026
const tagText = (t) => /^\d{4}-\d{2}-\d{2}/.test(t || "") ? t.slice(8, 10) + "." + t.slice(5, 7) + "." + t.slice(0, 4) : "";

// ---------- Austragen: wohin? ----------

// p: ein Prüfmittel oder (Sammelaktion, seit 1.1118.0) eine Liste davon
function austragen(p, d, neu) {
  const ps = Array.isArray(p) ? p : [p];
  fensterOeffnen((zu) => <Austragen ps={ps} d={d} zu={zu} neu={neu} />, null, "pm-huelle");
}

function Austragen({ ps, d, zu, neu }) {
  const einer = ps.length === 1;
  // Bei mehreren gilt der Ort des ersten nur, wenn alle am selben Ort sind
  const p = einer || ps.every((x) => x.ort_art === ps[0].ort_art && x.machine_id === ps[0].machine_id) ? ps[0] : { ort_art: "schrank" };
  const [art, setArt] = useState(p.ort_art === "schrank" ? "maschine" : p.ort_art);
  const [maschine, setMaschine] = useState(p.ort_art === "maschine" ? p.machine_id : null);
  const [text, setText] = useState((einer && p.ort_text) || "");
  const jePark = d.parks.map((park) => [park, d.maschinen.filter((m) => m.park_id === park.id)]).filter(([, ms]) => ms.length);
  const speichern = async () => {
    if (art === "maschine" && !maschine) { alt.meldung("Bitte eine Maschine wählen.", "warn"); return; }
    if (art === "person" && !text.trim()) { alt.meldung("Bitte die Person eintragen.", "warn"); return; }
    // Gesperrt wegen n.i.O. (seit 1.1178.0): nicht mehr an Maschine oder Person, nur Schrank oder extern
    const gesperrt = ps.filter(istNio);
    if (gesperrt.length && (art === "maschine" || art === "person")) {
      alt.meldung((gesperrt.length === 1 ? (gesperrt[0].nr || gesperrt[0].bezeichnung) + " ist" : gesperrt.length + " Prüfmittel sind")
        + " wegen n.i.O. gesperrt und kann nicht ausgebucht werden.", "warn");
      return;
    }
    const ort = { ort_art: art, machine_id: art === "maschine" ? maschine : null, ort_text: text.trim() || null };
    const ok = einer ? await ortSetzen(p, ort, "Austragen " + p.bezeichnung)
      : await sammelAendern([[ps, ort]], zahlText(ps.length) + " Prüfmittel ausgetragen");
    if (ok) { zu(); neu(); }
  };
  return (
    <div className="dialog dialog--breit pm-fenster" role="dialog" aria-modal="true" id="pm-austragen-fenster">
      <div className="blatt__kopf">
        <h2>{einer ? <>Wohin kommt {p.nr ? p.nr + " " : ""}{p.bezeichnung}?</> : <>Wohin kommen die {zahlText(ps.length)} Prüfmittel?</>}</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Abbrechen</button>
      </div>
      <div className="pm-ortwahl">
        {ORTE.map(([o, t, z]) => (
          <button key={o} className={"pm-ortknopf" + (art === o ? " aktiv" : "")} data-pmortwahl={o}
            onClick={() => { setArt(o); if (o !== p.ort_art) setText(""); }}>{z}<span>{t}</span></button>))}
      </div>
      {art === "maschine" && <div className="pm-maschinenwahl">
        {jePark.map(([park, ms]) => (
          <div key={park.id}>
            <h3 className="pm-park__titel">{park.name}</h3>
            <div className="typwahl">
              {ms.map((m) => (
                <button key={m.id} className={"typwahl__knopf" + (maschine === m.id ? " aktiv" : "")}
                  data-pmwahlmaschine={m.id} onClick={() => setMaschine(m.id)}>{maschineText(m)}</button>))}
            </div>
          </div>))}
      </div>}
      <label className="feld pm-ortfeld">
        <span>{art === "person" ? "Person" : art === "extern" ? "Firma / Grund (freiwillig)" : art === "schrank" ? "Fach (freiwillig)" : "Notiz (freiwillig)"}</span>
        <input id="pm-orttext" type="text" value={text} list={art === "person" ? "pm-namen" : undefined}
          placeholder={art === "person" ? "Name" : art === "extern" ? "z.B. Kalibrierung bei …" : ""}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") speichern(); }} />
        <datalist id="pm-namen">{d.namen.map((n) => <option key={n} value={n} />)}</datalist>
      </label>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--haupt" id="pm-austragen-ok" onClick={speichern}>Speichern</button>
      </div>
    </div>);
}

// ---------- Speichern ----------

async function aendern(p, daten, schritt) {
  const vorher = await alt.rueckSichern(T, { id: p.id });
  const { error } = await alt.db.from(T).update(daten).eq("id", p.id);
  if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return false; }
  alt.merkeSchritt(schritt, alt.rueckRein(T, vorher));
  alt.meldung("Gespeichert.", "gut");
  return true;
}
const ortSetzen = (p, ort, schritt) => aendern(p, ort, schritt);

async function loeschen(p) {
  const ok = await alt.nachfragen({ titel: "Prüfmittel löschen",
    text: "„" + p.bezeichnung + "“ samt Verlauf löschen? Ausgeschiedene besser im Fenster unter Status „Ausgeschieden“.",
    bestaetigen: "Löschen", gefahr: true });
  if (!ok) return false;
  const vorher = await alt.rueckSichern(T, { id: p.id });
  const { error } = await alt.db.from(T).delete().eq("id", p.id);
  if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return false; }
  alt.merkeSchritt("Löschen von " + p.bezeichnung, alt.rueckRein(T, vorher));
  alt.meldung("Gelöscht.", "gut");
  return true;
}

// Neu erfassen im selben breiten Fenster (seit 1.1103.0, vorher eine lange Liste)
const bearbeiten = (p, d, neu) => pmFenster(p, d, neu);

async function einfuegen(neu) {
  const w = await alt.dialogFelder({
    titel: "Prüfmittel einfügen",
    text: "Aus Gewatec oder Excel kopieren und hier einfügen. Eine Zeile je Prüfmittel, Spalten mit Tab oder Semikolon:"
      + " Nr; Bezeichnung; Mass; Art; Intervall in Monaten; intern oder extern. Nur die Bezeichnung ist Pflicht. Alle kommen in den Prüfmittelschrank.",
    felder: [{ name: "text", label: "Zeilen", typ: "textarea", wert: "", platzhalter: "PM-001\tGrenzlehrdorn\tØ 4.000 H7\tGrenzlehrdorn\t12" }],
    bestaetigen: "Einfügen",
  });
  if (!w) return;
  const zeilen = zeilenLesen(w.text);
  if (!zeilen.length) { alt.meldung("Keine Zeilen erkannt.", "warn"); return; }
  const { data, error } = await alt.db.from(T).insert(zeilen).select("id");
  if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
  const ids = (data || []).map((x) => x.id);
  if (ids.length) alt.merkeSchritt(ids.length + " Prüfmittel eingefügt", ids.map((id) => alt.rueckWeg(T, { id })).flat());
  alt.meldung(zahlText(ids.length) + " Prüfmittel eingefügt.", "gut");
  neu();
}
const zahlText = (n) => alt.zahlText ? alt.zahlText(n) : String(n);
