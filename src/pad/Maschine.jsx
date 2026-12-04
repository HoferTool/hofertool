// =================================================================
//  PAD MODE: DASHBOARD EINER MASCHINE
//  Drei Spalten: links der Auftrag mit der Info an der Maschine, in der Mitte alles zur
//  Stückzahl samt Tagesdiagramm, rechts Tag, Wetter der nächsten Tage und die Skizze.
//  Darunter die grossen Knöpfe.
//
//  Alle Felder und Knöpfe stehen immer da. Fehlt etwas, steht ein
//  Hinweis statt eines leeren Platzes — so sieht die Maschine an der
//  Wand immer gleich aus.
//
//  Zifferblock, Werkzeugwechsel, Einrichtblatt und der Betrachter
//  für Zeichnung und WBG sind noch Fenster aus dem alten Programm.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { padZeichnen, padZurueck, PadNeuLadenKnopf } from "./Pad.jsx";
import { GeraetMarke } from "./geraet.jsx";
import { istMacodel, wz508Sichtbar } from "./Wz508.jsx";
import { unterlagenOeffnen } from "../teile/Unterlagen.jsx";
import { dokZeigen } from "../teile/DokAbruf.jsx";
import { planwandFensterOeffnen } from "./PlanwandFenster.jsx";
import { Ziffern } from "../effekte/Ziffern.jsx";
import { FettText, infoTeilen, infoZusammen } from "../teile/FettText.jsx";
import Skizze from "./Skizze.jsx";
import { notizbuecherFuerPark, buecherFuerPark, BUCH } from "../notizbuch/Notizbuecher.jsx";
import Bildschirmschoner from "./Bildschirmschoner.jsx";
import { keyenceOeffnen } from "../teile/Messberichte.jsx";
import { messberichteZahl } from "../daten/messberichte.js";
import { WartungKachel } from "./Wartung.jsx";
import { einrichtblattHinweis } from "../einrichtblatt/PadHinweis.jsx";
import { neuHinweisZeigen } from "./NeuHinweis.jsx";
import { useWaschprog, useWbgIndex } from "../daten/waschprog.js";
import { mahnBilder, escobarDarf } from "../daten/mahnbilder.js";
import { wetterFensterOeffnen } from "./Wetter.jsx";
import { useQsMeldungen, useProbleme, PadMeldungen } from "./QsMeldung.jsx";
import { standTagWaehlen, standTagHinweis, stueckzeitText, stueckzeitSetzen, artInfoFragen, laengeText,
  laengeSetzen } from "../daten/stueckzahl.js";
import { laengeVersuchen } from "../daten/material.js";
import { PpQsKachel, useFreigabeWache } from "./PpQs.jsx";
import { PadRkFeld, PadRkBlinken, useMassnahmen, drehenAbmeldenFragen } from "../teile/RkMassnahmen.jsx";
import { freigabeWarten, freigabeWartet } from "../daten/prodSelbst.js";
import { faDruckenAusPlanwand } from "../planwand/faDrucken.js";
import { erpBereichDarf } from "../daten/erpRechte.js";
import {
  holeWetterTage, wetterZeichen, tagesmengen, letzteTage, schnitte,
  schnittTage, schnittLang, prognose,
} from "./daten.js";

const zweistellig = (n) => String(n).padStart(2, "0");
const prozent = (j) => Math.min(100, Math.round((j.stand || 0) / j.target_quantity * 100));

// Alles, was das Dashboard zeigt. null, wenn die Maschine fehlt.
export async function maschineLaden(p) {
  const [maschinen, laufend] = await Promise.all([alt.ladeAlleMaschinen(), alt.ladeLaufendeAuftraege()]);
  const m = maschinen.find((x) => x.id === p.maschineId);
  if (!m) return null;

  const j = laufend[m.id] || null;
  let teil = null;
  if (j && j.job_number) {
    try { teil = await alt.ladeHocoEins(j.job_number); } catch (f) { /* Beiwerk */ }
  }

  // Was im Einrichtblatt steht, hängt an HOCO Nr. und Maschinentyp.
  // Warum steht dort nichts? Das Pad soll den Grund nennen, statt
  // stumm "keine vorhanden" zu zeigen.
  let programm = "", blattDaten = null, programmGrund = "";
  if (!j) programmGrund = "kein Auftrag";
  else if (!m.type_id) programmGrund = "Maschine ohne Typ";
  if (j && j.job_number && m.type_id) {
    try {
      const r = await alt.db.from("hoco_type_data").select("*")
        .eq("hoco_nr", j.job_number).eq("type_id", m.type_id).limit(1);
      blattDaten = ((r && r.data) || [])[0] || null;
      programm = (blattDaten && blattDaten.programm_nr) || "";
    } catch (f) { /* Beiwerk */ }
    if (!programm) programmGrund = "nicht eingetragen";
  }

  const [jeTag, wetter] = await Promise.all([
    // Statistik nur des laufenden Auftrags: Sie beginnt bei jedem
    // Auftragswechsel neu. Ohne Auftrag alles dieser Maschine.
    tagesmengen(m.id, j ? j.id : null),
    holeWetterTage().catch(() => null),
  ]);
  if (!p.reiter) p.reiter = "uebersicht";
  return { art: "maschine", m, j, teil, blattDaten, programm, programmGrund, jeTag, wetter };
}

// ---------- Aktionen ----------

async function zustandWechseln(m, j) {
  try {
    if (j) {
      const PLANSTATUS = alt.PLANSTATUS;
      const wahl = await alt.auswahlDialog("Zustand — " + j.job_number,
        Object.keys(PLANSTATUS).filter((k) => k !== j.plan_status)
          .map((k) => ({ wert: k,
            text: PLANSTATUS[k].zeichen + "  " + PLANSTATUS[k].name
              + (k === "fertig" ? "  · nächster auf Rüsten" : "") })));
      if (!wahl) return;
      if (wahl === "fertig") {
        const ok = await alt.nachfragen({
          titel: "Auftrag beenden",
          text: "Auftrag " + j.job_number + " wird abgeschlossen. "
            + "Der nächste Auftrag auf dieser Maschine rückt nach und steht auf Rüsten.",
          bestaetigen: "Auftrag beenden",
        });
        if (!ok) return;
        // Massnahmen aus Reklamationen nochmals bestätigen (seit 1.1045.0)
        if (!(await drehenAbmeldenFragen(j))) return;
      }
      const vorher = j.plan_status || "geplant";
      // Selbst am Pad umgestellt: keine Meldung „Freigabe erhalten“ (PP QS)
      freigabeWarten(j.id, false);
      const r = await alt.zustandSetzen(j, wahl);
      alt.meldung((wahl === "fertig" ? "Auftrag beendet." : "Zustand geändert.")
        + (r.hinweis ? " " + r.hinweis : ""));
      if (wahl === "fertig") { if (r.naechster && r.hinweis) await einrichtblattHinweis(r.naechster, r.naechster.plan_status); }
      else if (vorher === "geplant") await einrichtblattHinweis(j, wahl);
    } else {
      const n = await alt.db.from("jobs").select("*").eq("machine_id", m.id)
        .is("ended_at", null).not("planned_from", "is", null)
        .order("planned_from").limit(1);
      const naechster = n && n.data && n.data[0];
      if (!naechster) {
        alt.meldung("Für diese Maschine ist nichts eingeplant.", "warn");
        return;
      }
      const ok = await alt.nachfragen({
        titel: "Auftrag starten",
        text: naechster.job_number + " auf " + m.name + " starten?",
        bestaetigen: "Starten",
      });
      if (!ok) return;
      const vorher = naechster.plan_status || "geplant";
      const r = await alt.zustandSetzen(naechster, "laeuft");
      alt.meldung(naechster.job_number + " läuft." + (r.hinweis ? " " + r.hinweis : ""));
      if (vorher === "geplant") await einrichtblattHinweis(naechster, "laeuft");
    }
    try { alt.prod.auftraege = await alt.ladeLaufendeAuftraege(); } catch (g) { /* egal */ }
    padZeichnen();
  } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

// Ein Feld am Blatt (HOCO Nr. und Typ) setzen, etwa die Info oder
// das Abendstück. Fehlt die Spalte noch, kommt ein Hinweis aufs SQL.
async function blattFeldSetzen(j, m, feld, wert) {
  const { error } = await alt.db.from("hoco_type_data").upsert(
    { hoco_nr: j.job_number, type_id: m.type_id, [feld]: wert },
    { onConflict: "hoco_nr,type_id" });
  if (error) {
    alt.meldung(new RegExp(feld).test(error.message || "")
      ? "Dafür fehlt noch " + (feld === "stueckzeit_s" ? "die Spalte stueckzeit_s" : "blattpdf.sql") + " in der Datenbank."
      : alt.fehlertext(error), "fehler");
    return;
  }
  alt.meldung(wert ? "Gespeichert." : "Eintrag entfernt.");
  padZeichnen();
}

async function infoBearbeiten(j, m, blattDaten) {
  const info = infoTeilen(blattDaten && blattDaten.pad_info);
  const w = await alt.dialogFelder({ titel: "Info an der Maschine",
    felder: [
      { name: "text", label: "Text", typ: "textarea", fett: true, wert: info.text },
      { name: "schrift", label: "Schriftgrösse", wert: info.schrift,
        auswahl: [["auto", "Automatisch (nach Textmenge)"], ["klein", "Klein"],
                  ["mittel", "Mittel"], ["gross", "Gross"], ["riesig", "Sehr gross"]] }],
    bestaetigen: "Speichern" });
  if (w) blattFeldSetzen(j, m, "pad_info", infoZusammen(w.schrift, (w.text || "").trim()) || null);
}

// „Laufen lassen“ (Wunsch Patrick 16. Oktober 2026): keine Stückzahl,
// die Maschine läuft über Nacht einfach weiter. Gespeichert als -1 in
// abend_stk, damit keine neue Spalte nötig ist.
const LAUFEN_LASSEN = -1;

async function abendBearbeiten(j, m, blattDaten) {
  const alt_ = blattDaten && blattDaten.abend_stk;
  const zahl = await alt.zifferblock({ titel: "Stück am Abend",
    hinweis: "Wie viele Stück sind am Abend einzutragen?",
    wert: alt_ > 0 ? alt_ : "",
    schritte: [50, 100, 500],
    // Auch Externe (Entscheid Patrick 16. Oktober 2026)
    extra: { text: "Laufen lassen", wert: "laufen" } });
  if (zahl === "laufen") blattFeldSetzen(j, m, "abend_stk", LAUFEN_LASSEN);
  else if (zahl !== null) blattFeldSetzen(j, m, "abend_stk", zahl ? Math.round(zahl) : null);
}

// Art. Info (Wunsch Patrick 15. Oktober 2026, vorher nur „Stückzeit“):
// ein Fenster mit Stückzeit (je HOCO Nr. und Maschinentyp) und Länge
// des Fertigteils (je HOCO Nr.). Eine Stückzeit leeren fragt einmal.
// Externe sehen nur die Stückzeit, Material ist nichts für sie.
function teilLaenge(teil) {
  if (alt.istExtern() || !teil || !("teil_laenge_mm" in teil)) return null;
  return { mm: teil.teil_laenge_mm ? Number(teil.teil_laenge_mm) : null, sicher: !!teil.teil_mass_bestaetigt };
}

async function artInfoBearbeiten(j, m, blattDaten, teil) {
  const da = blattDaten && blattDaten.stueckzeit_s ? Number(blattDaten.stueckzeit_s) : 0;
  const laenge = teilLaenge(teil);
  // Fehlt die Länge, zuerst selbst im Einrichtblatt nachsehen
  if (laenge && !laenge.mm) {
    const g = await alt.zeitlimit(laengeVersuchen(j.job_number, m.type_id), 6000, "Länge").catch(() => null);
    if (g) Object.assign(laenge, { mm: g.mm, sicher: false });
  }
  const w = await artInfoFragen({ titel: "Art. Info " + j.job_number, auf: m.name, zeit: da, laenge,
    mitZeit: true, mitLaenge: !!laenge });
  if (!w) return;
  if (da && !w.zeit) {
    // Eine Rückfrage, dann ist sie weg (Wunsch 6. Oktober 2026)
    const ja = await alt.nachfragen({ titel: "Stückzeit löschen?",
      text: "Die Stückzeit " + stueckzeitText(da) + " von " + j.job_number + " auf " + (m.name || "dieser Maschine")
        + " wird entfernt.", bestaetigen: "Löschen", gefahr: true });
    if (!ja) return;
  }
  try {
    if (w.zeit !== da) await stueckzeitSetzen(j.job_number, m.type_id, w.zeit || null);
    if (laenge && w.laenge && (w.laenge !== Number(laenge.mm || 0) || !laenge.sicher))
      await laengeSetzen(j.job_number, w.laenge);
    alt.meldung("Gespeichert.");
  } catch (f) {
    alt.meldung(/stueckzeit_s/.test(f.message || "") ? "Dafür fehlt noch die Spalte stueckzeit_s in der Datenbank."
      : alt.fehlertext(f), "fehler");
  }
  padZeichnen();
}

async function standEintragen(j, m) {
  // Das Feld ist leer: man tippt den neuen Zählerstand, statt den
  // alten erst zu löschen (Wunsch 8. Oktober 2026)
  const zahl = await alt.zifferblock({ titel: "Stückzahl eintragen",
    hinweis: "Zählerstand, gesamt seit Auftragsbeginn · bisher " + alt.zahlText(j.stand || 0)
      + (j.target_quantity ? " · Ziel " + alt.zahlText(j.target_quantity) : ""),
    wert: "" });
  if (zahl === null) return;
  // Vor dem Speichern merken: danach steht der neue Wert schon im Auftrag
  const standVorher = j.stand || 0;
  const neu = Math.max(0, Math.round(zahl));
  try {
    const tag = await standTagWaehlen(j, alt.isoDatum(new Date()));
    if (!tag) return;
    await alt.speichereStand(m.id, tag, neu, j.id);
    // Dieselbe Ablage wie in der Produktion — was hier eingetragen
    // wird, steht dort und auf der Planwand, und umgekehrt.
    try { alt.prod.auftraege = await alt.ladeLaufendeAuftraege(); } catch (g) { /* egal */ }
    alt.meldung("Stückzahl eingetragen." + standTagHinweis(tag));
    // Die neue Zahl zählt nach dem Neuzeichnen sichtbar hoch
    alt.pad.zaehlen = { von: standVorher, auf: neu };
    padZeichnen();
  } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

function knopfGedrueckt(wert, { m, j, zeichnung, wbg }) {
  if (wert === "blatt") {
    if (!j) { alt.meldung("Auf dieser Maschine läuft kein Auftrag — ohne HOCO Nr. "
      + "gibt es kein Einrichtblatt.", "warn"); return; }
    if (!m.type_id) { alt.meldung("Dieser Maschine ist kein Typ zugewiesen. Das wird "
      + "unter Produktion → Maschinen eingestellt.", "warn"); return; }
    alt.einrichtblattPdfOeffnen(j.job_number, m.type_id, j.job_number);
    return;
  }
  if (wert === "wechsel") {
    if (!m.type_id) { alt.meldung("Dieser Maschine ist kein Typ zugewiesen — ohne Typ "
      + "gibt es keine Werkzeugplätze.", "warn"); return; }
    alt.werkzeugWechselDialog(m, j);
    return;
  }
  if (!j) {
    // Ohne Auftrag keine HOCO Nr., also nichts zum Nachschauen
    if (wert === "zeichnung" && zeichnung) { alt.betrachter(zeichnung, "Zeichnung", !/\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(zeichnung)); return; }
    alt.meldung(wert === "wbg" ? "Ohne laufenden Auftrag gibt es keine WBG."
      : "Ohne laufenden Auftrag gibt es keine Zeichnung.", "warn");
    return;
  }
  // Zeichnung und WBG öffnen im selben Betrachter wie das
  // Einrichtblatt. Was schon da ist, kommt sofort; der Pool-Rechner
  // schaut dabei im Ordner nach Neuerem (Wunsch Patrick 8. Oktober
  // 2026). Ist nichts da, steht dort „Keine WBG vorhanden“.
  const istWbg = wert === "wbg";
  dokZeigen({ art: istWbg ? "wbg" : "zeichnung", titel: (istWbg ? "WBG " : "Zeichnung ") + (j.job_number || ""),
    adresse: istWbg ? wbg : zeichnung, hoco: j.job_number, auftragId: j.id, fa: j.fa_nr,
    neu: (a) => {
      if (istWbg) j.wbg_url = a; else j.drawing_url = a;
      // Die Knöpfe sind danach nicht mehr grau
      padZeichnen();
    } });
}

// ---------- Teile ----------

// Eine Zeile im Auftragsblock, nur wenn es etwas zu zeigen gibt
function Zeile({ name, wert }) {
  if (!wert) return null;
  return <><b>{name}</b><span>{wert}</span></>;
}

// Heute noch keine Stückzahl gemeldet: nur für einen laufenden Auftrag an
// einem Arbeitstag. Gemeldet heisst ein Eintrag für heute oder ein heute
// gemachter Eintrag (auf „Wurde heute schon produziert? Nein“ landet die
// Zahl auf dem letzten Arbeitstag, ist aber trotzdem heute gemeldet).
function heuteKeineStueckzahl(j, jeTag) {
  if (!escobarDarf(j)) return false;
  // Stände nicht geladen: nicht mahnen, das Pad lädt gleich nochmals
  if (!jeTag || jeTag.unbekannt) return false;
  const jetzt = new Date();
  if (jetzt.getDay() === 0 || jetzt.getDay() === 6) return false;
  const heute = alt.isoDatum(jetzt);
  return !Object.entries(jeTag || {}).some(([tag, e]) =>
    tag === heute || (e && e.zeit && alt.isoDatum(new Date(e.zeit)) === heute));
}

// Bild neben einer fehlenden Stückzeit oder Stückzahl, aus der Datenbank
// (daten/mahnbilder.js), nur geholt, wenn es gebraucht wird
function useMahnBild(art, noetig) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!noetig) return;
    let weg = false;
    mahnBilder().then((b) => { if (!weg) setUrl(b[art] || null); });
    return () => { weg = true; };
  }, [art, noetig]);
  return url;
}

function Leer({ children }) {
  return <span className="pad-leer">{children}</span>;
}

// Die Balken der Stückzahl-Kachel: Tage zeigen die Menge je Tag,
// Wochen und Monate den Schnitt pro Produktionstag
function StkBalken({ jeTag, art }) {
  const zahlText = alt.zahlText;
  if (art === "woche" || art === "monat") {
    const g = schnitte(jeTag, art);
    const hoechste = Math.max(1, ...g.map((x) => x.schnitt || 0));
    return g.map((x) => (
      <div key={x.von} className={"pad-tag" + (x.jetzt ? " pad-tag--heute" : "")}>
        <b>{x.schnitt === null ? "–" : zahlText(x.schnitt)}</b>
        <i style={{ height: (x.schnitt ? Math.max(3, Math.round(x.schnitt / hoechste * 100)) : 2) + "%" }} />
        <u>{x.titel}</u>
        <small>{x.tage ? zahlText(x.summe) + " · " + x.tage + " T" : "—"}</small>
      </div>
    ));
  }
  const tage = letzteTage(jeTag);
  const hoechste = Math.max(1, ...tage.map((t) => t.menge || 0));
  return tage.map((t) => (
    <div key={t.datum} className={"pad-tag" + (t.heute ? " pad-tag--heute" : "")}>
      <b>{t.menge === null || t.menge === undefined ? "–" : zahlText(t.menge)}</b>
      <i style={{ height: (t.menge ? Math.max(3, Math.round(t.menge / hoechste * 100)) : 2) + "%" }} />
      <u>{t.heute ? "Heute" : t.wochentag + " " + t.nummer + "."}</u>
      <small>{t.uhr || "—"}</small>
    </div>
  ));
}

// Seit wann die Statistik zählt: Beginn des laufenden Auftrags
function seitText(auftrag) {
  if (!auftrag || !auftrag.started_at) return "";
  const d = new Date(auftrag.started_at);
  return isNaN(d) ? "" : "seit Auftragsbeginn " + alt.kurzDatum(alt.isoDatum(d));
}

function StkFuss({ jeTag, art, auftrag }) {
  const zahlText = alt.zahlText;
  const seit = seitText(auftrag);
  if (art === "woche" || art === "monat") {
    const mitWert = schnitte(jeTag, art).filter((x) => x.tage);
    const summe = mitWert.reduce((n, x) => n + x.summe, 0);
    const tage = mitWert.reduce((n, x) => n + x.tage, 0);
    return (
      <>
        <span>Ø {tage ? zahlText(Math.round(summe / tage)) : "–"} pro Produktionstag</span>
        <span>{seit || (art === "woche" ? "letzte 8 Wochen" : "letzte 6 Monate")} · Zahl oben = Ø pro Tag</span>
      </>
    );
  }
  // Für die Prognose zählt der längere Schnitt — ein einzelner
  // schwacher Tag soll das Enddatum nicht wegschieben
  const schnitt = schnittTage(letzteTage(jeTag));
  return (
    <>
      <span>Schnitt {zahlText(schnitt)} pro Arbeitstag{seit && <span className="pad-stk-seit"> · {seit}</span>}</span>
      <span>{prognose(auftrag, schnittLang(jeTag) || schnitt)}</span>
    </>
  );
}

// Kurzer Verlauf unter den Tagesbalken: wie sich die Stückzahl
// entwickelt hat, dazu die Linie, die der Plan vorgibt.
function Verlauf({ tage, auftrag }) {
  const punkte = tage
    .map((t, i) => ({ i, stand: t.eintrag ? t.eintrag.stand : null }))
    .filter((x) => x.stand !== null);
  if (punkte.length < 2 || !auftrag) return null;

  const B = 600, H = 70;
  const ziel = Number(auftrag.target_quantity) || 0;
  const gross = Math.max(ziel || 1, ...punkte.map((x) => x.stand));
  const letzte = Math.max(1, tage.length - 1);
  const x = (i) => (i / letzte) * B;
  const y = (w) => H - (w / gross) * (H - 6) - 3;

  const linie = punkte.map((pk, k) => (k ? "L" : "M")
    + x(pk.i).toFixed(1) + " " + y(pk.stand).toFixed(1)).join(" ");
  const flaeche = linie + " L" + x(punkte[punkte.length - 1].i).toFixed(1)
    + " " + H + " L" + x(punkte[0].i).toFixed(1) + " " + H + " Z";

  return (
    <div className="pad-verlauf">
      <svg viewBox={"0 0 " + B + " " + H} preserveAspectRatio="none">
        <defs><linearGradient id="padFuell" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#9fd0ff" stopOpacity=".45" />
          <stop offset="100%" stopColor="#9fd0ff" stopOpacity="0" />
        </linearGradient></defs>
        {!!ziel && <line x1="0" y1={y(ziel).toFixed(1)} x2={B} y2={y(ziel).toFixed(1)}
          className="pad-verlauf__ziel" />}
        <path d={flaeche} className="pad-verlauf__flaeche" />
        <path d={linie} className="pad-verlauf__linie" />
      </svg>
      <div className="pad-verlauf__achse"><span>Verlauf der Stückzahl</span>
        {!!ziel && <span>Ziel {alt.zahlText(ziel)}</span>}</div>
    </div>
  );
}

function Fortschritt({ j }) {
  const r = j ? alt.fortschrittRechnen(j) : null;
  if (!r) {
    return <><span className="pad-name">Fortschritt</span>
      <span className="pad-wert"><Leer>kein Auftrag</Leer></span></>;
  }
  const t = r.tage;
  return (
    <>
      <span className="pad-name">{t < -0.5 ? "Verzug" : (t > 0.5 ? "Vorsprung" : "Im Plan")}</span>
      <span className={"pad-wert " + (t < -0.5 ? "pad-wert--rot" : "")}>
        {Math.abs(t) <= 0.5 ? "±0" : (t > 0 ? "+" : "") + t.toFixed(1).replace(".", ",")}
        {" "}<small>Tage{r.stueck ? " · " + (r.stueck > 0 ? "+" : "") + alt.zahlText(r.stueck) + " Stk" : ""}</small>
      </span>
    </>
  );
}

// Notizbücher des Parks: ersetzt die Kachel Vorsprung (Wunsch Patrick
// 15. Oktober 2026). Zu sehen sind nur Bücher, die beim Buch diesem
// Park zugewiesen sind, und nur zum Lesen.
function Notizen({ m }) {
  const [buecher, setBuecher] = useState(null);
  useEffect(() => {
    let weg = false;
    buecherFuerPark(m.park_id).then((l) => { if (!weg) setBuecher(l); });
    return () => { weg = true; };
  }, [m.park_id]);
  const da = !!(buecher && buecher.length);
  return (
    <div className={"pad-karte2 pad-app pad-karte2--notiz" + (da ? "" : " pad-karte2--notizleer")} data-padfeld="notizen"
      onClick={da ? () => notizbuecherFuerPark(m.park_id, undefined,
        { machine_number: m.machine_number, name: m.name }) : undefined}>
      {/* Wie ein App-Symbol: Bild gross, Name darunter, seit 1.444.2 ohne Zahl
          (Wunsch Patrick 6. November 2026, seit 1.444.1) */}
      <svg className="pad-app__bild" viewBox="0 0 24 24" aria-hidden="true"><path d={BUCH} /></svg>
      <span className="pad-app__name">Notizbücher</span>
    </div>
  );
}

// Keyence Berichte: teilt sich seit 1.444.0 den Platz der Notizbücher
// (Wunsch Patrick 6. November 2026: „mit Platzteilen von Notizen …
// wenn da, alle mit der gleichen HOCO Nr. anzeigen, sonst wie Prod
// Fenster zum Anwählen“). Nicht für Externe.
// Symbol für die Messberichte: Lupe mit Fadenkreuz wie am Bildmessgerät
const MESSEN = "M16 10a6 6 0 1 1-12 0a6 6 0 1 1 12 0M14.5 14.5L20.5 20.5M10 7v6M7 10h6";

function Keyence({ j }) {
  const hoco = j ? j.job_number : "";
  const [zahl, setZahl] = useState(null);
  useEffect(() => {
    let weg = false;
    const holen = () => messberichteZahl(hoco).then((n) => { if (!weg) setZahl(n); }).catch(() => { if (!weg) setZahl(0); });
    holen();
    const t = setInterval(() => { if (!document.hidden) holen(); }, 300000);
    return () => { weg = true; clearInterval(t); };
  }, [hoco]);
  const da = !!zahl;
  return (
    <div className={"pad-karte2 pad-app pad-karte2--keyence" + (da ? "" : " pad-karte2--keyenceleer")} data-padfeld="keyence"
      onClick={() => (da ? keyenceOeffnen(hoco) : keyenceOeffnen())}>
      <svg className="pad-app__bild" viewBox="0 0 24 24" aria-hidden="true"><path d={MESSEN} /></svg>
      <span className="pad-app__name">Keyence</span>
    </div>
  );
}

// Material und Werkstoff: eigene Kachel in der Farbe des Balkens auf
// der Planwand (Wunsch Patrick 16. Oktober 2026, vorher die Farbe der
// Werkstoffgruppe, die vom Auftrag abweichen konnte)
function Material({ j, teil, ort }) {
  const bez = (j && j.material_bez) || (teil && teil.material) || "";
  const g = alt.werkstoffErkennen(bez);
  const f = alt.auftragFarbe(j, bez);
  const menge = j && j.material_menge ? String(j.material_menge) : "";
  return (
    <div className={"pad-karte2 pad-karte2--material" + (f ? " pad-karte2--gefuellt" : "")}
      style={f ? { "--wf": f.hex, "--wfs": f.schrift } : undefined}>
      <span className="pad-name">Material</span>
      <div className="pad-mat-zeile">
        <span className="pad-mat-bez">{bez || <Leer>nicht erfasst</Leer>}</span>
        {g && <span className="pad-mat-gruppe"><i />{g.name}{g.zusatz && <> <small>{g.zusatz}</small></>}</span>}
      </div>
      <div className="pad-mat-unten">
        {menge && <span>Menge <b>{menge}</b></span>}
        {g && g.spaene && <span>Späne <b>{g.spaene}</b></span>}
        {g && g.schrott && g.schrott !== g.spaene && <span>Schrott <b>{g.schrott}</b></span>}
        {ort && <span>📦 {ort}</span>}
      </div>
    </div>
  );
}

// Uhr, die von selbst weiterläuft (Wunsch Patrick 8. Oktober 2026):
// vorher stand die Zeit vom Öffnen still, bis man neu lud. Der Takt
// richtet sich auf den Minutenwechsel aus, damit die Anzeige nicht bis
// zu einer Minute hinterherhinkt; Wochentag und Datum ziehen mit.
function useJetzt() {
  const [jetzt, setJetzt] = useState(() => new Date());
  useEffect(() => {
    let takt;
    const weiter = () => {
      const d = new Date();
      setJetzt(d);
      takt = setTimeout(weiter, 60000 - d.getSeconds() * 1000 - d.getMilliseconds() + 50);
    };
    takt = setTimeout(weiter, 60000 - jetzt.getSeconds() * 1000 - jetzt.getMilliseconds() + 50);
    // Ein schlafendes Tablet verpasst Takte: beim Aufwachen gleich nachstellen
    const sichtbar = () => { if (!document.hidden) { clearTimeout(takt); weiter(); } };
    document.addEventListener("visibilitychange", sichtbar);
    return () => { clearTimeout(takt); document.removeEventListener("visibilitychange", sichtbar); };
  }, []);
  return jetzt;
}

// Uhr und Wetter. Statt Stunde für Stunde zeigt das Wetter die nächsten
// Tage, im gleichen Stil wie vorher die Stunden (Wunsch Patrick
// 8. Oktober 2026). Die Tage stehen nebeneinander, damit die Skizze
// darunter Platz hat. Ein Tipp aufs Wetter öffnet das Wetterfenster mit
// Stunden und mehr (Wunsch Patrick 9. Oktober 2026).
// Eine offene QS-Meldung der Maschine steht anstelle des Wetters, bis
// jemand quittiert (seit 1.77.0, src/pad/QsMeldung.jsx), seit 1.352.0
// ebenso die gemeldeten Probleme der Aufträge dieser Maschine.
function Saeule({ wetter, maschineId, auftragId }) {
  const jetzt = useJetzt();
  const heute = alt.isoDatum(jetzt);
  const [qs, qsWeg] = useQsMeldungen(maschineId);
  const probleme = useProbleme(maschineId, auftragId);
  const mitQs = qs.length > 0 || probleme.length > 0;
  const tage = wetter && !mitQs ? wetter.tage.filter((x) => x.datum >= heute).slice(0, 6) : [];
  return (
    <div className="pad-karte2 pad-karte2--saeule">
      <div className="pad-uhrblock">
        <div><span className="pad-wtag">{alt.WOCHENTAGE[(jetzt.getDay() + 6) % 7]}</span>
          <div className="pad-uhr" id="pad-uhr"><Ziffern text={zweistellig(jetzt.getHours()) + ":" + zweistellig(jetzt.getMinutes())} /></div>
          <span className="pad-wdatum">{alt.kurzDatum(heute)} · KW {alt.kalenderwoche(heute)}</span></div>
        {mitQs ? null : wetter
          ? <div className="pad-wetterblock pad-wetterknopf" role="button" tabIndex={0} data-wetteroeffnen=""
              onClick={wetterFensterOeffnen} title="Mehr Wetter">
              <span className="pad-wzeichen">{wetterZeichen(wetter.code)}</span>
              <span className="pad-grad">{wetter.temperatur}°</span>
              <span className="pad-ort">{wetter.text}<br />Lohn-Ammannsegg</span>
            </div>
          : <span className="pad-ort">Wetter nicht verfügbar</span>}
      </div>

      {mitQs && <PadMeldungen qs={qs} qsWeg={qsWeg} probleme={probleme} />}
      {tage.length > 0 && <>
        <div className="pad-stunden pad-stunden--regen pad-wetterknopf" data-padtage="" role="button"
          onClick={wetterFensterOeffnen} title="Mehr Wetter">
          {tage.map((x) => (
            <div key={x.datum} className="pad-stunde pad-wettertag">
              <b>{x.datum === heute ? "Heute" : TAGNAME[new Date(x.datum + "T12:00").getDay()]}</b>
              <i>{wetterZeichen(x.code)}</i>
              <u>{x.hoch}°</u><span className="pad-tief">{x.tief}°</span>
              {x.regen !== null && x.regen !== undefined &&
                <span className={"pad-regen" + (x.regen >= 50 ? " pad-regen--viel" : "")}>{x.regen}%</span>}
            </div>
          ))}
        </div>
        {wetter.untergang && <span className="pad-klein">Sonnenuntergang {wetter.untergang}</span>}
      </>}
    </div>
  );
}

const TAGNAME = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

// ---------- Dashboard ----------

export default function Maschine({ d }) {
  const { m, j, teil, blattDaten, programm, programmGrund, jeTag, wetter } = d;
  const pad = alt.pad;
  const zahlText = alt.zahlText;
  const [stkAnsicht, setStkAnsicht] = useState(pad.stkAnsicht || "tag");
  const mitTyp = !!(j && m.type_id);
  // Einmal je Gerät: was am Einrichtblatt neu ist (seit 1.614.0)
  useEffect(() => { neuHinweisZeigen(m); }, [m.id]);
  // Massnahmen aus Reklamationen zum Artikel (seit 1.1045.0): seit 1.1059.0 fest unter
  // „Info an der Maschine“ statt Knopf „Hinweise“ oben,
  // beim Einrichten blinkt ein Kasten bis „Zur Kenntnis genommen“ (auch für Externe,
  // Patrick 3. Dezember 2026: „ja“)
  const [rkmNochmal, setRkmNochmal] = useState(0);
  // FA anzeigen und drucken (seit 1.1066.0, Wunsch Patrick 4. Dezember 2026: „im pad mode muss
  // ein button hin fa druck/anzeigen“): dasselbe Blatt wie „FA drucken“ im Auftragsfenster
  const [faLaeuft, setFaLaeuft] = useState(false);
  const faNr = j && String(j.fa_nr || "").trim();
  const faKlick = async () => {
    if (faLaeuft) return;
    // Ohne Leserecht Fertigung im HOFER-ERP liefert die Datenbank nichts: lieber klar sagen
    if (!erpBereichDarf("fertigung")) {
      alt.meldung("Zum FA anzeigen braucht dieser Benutzer Leserecht im HOFER-ERP (Fertigung).", "warn"); return;
    }
    setFaLaeuft(true);
    try { await faDruckenAusPlanwand(faNr); } finally { setFaLaeuft(false); }
  };
  const [rkm] = useMassnahmen(j ? j.job_number : "", rkmNochmal + ":" + (j ? j.plan_status : ""));
  // Die Hinweise kommen später als der Rest: dann die Schrift der Info neu einpassen
  useEffect(() => { alt.padTextEinpassen && alt.padTextEinpassen(); }, [rkm]);

  // Die Zeichnung kommt vom Auftrag, sonst aus den Stammdaten der
  // HOCO Nr. — sie ist für jeden Durchlauf dieselbe. Die WBG gehört zu
  // genau einer FA Nr., deshalb gibt es dort keine Ausweichsuche.
  const zeichnung = (j && j.drawing_url) || (teil && teil.zeichnung_url) || "";
  const wbg = (j && j.wbg_url) || "";
  // Die Kachel mahnt, solange Stückzeit oder bestätigte Länge fehlen
  const laenge = teilLaenge(teil);
  const laengeFehlt = mitTyp && !!laenge && !(laenge.mm && laenge.sicher);
  // Gemahnt wird erst, wenn der Auftrag läuft, nicht schon beim Rüsten
  // oder geplant (Wunsch Patrick 26. Oktober 2026: „erst wenn läuft drin ist“)
  // Seit 1.265.0 auch nicht, solange an der Maschine gerüstet wird, und
  // nicht am Tag, an dem er auf „läuft“ ging (escobarDarf)
  const zeitFehlt = mitTyp && escobarDarf(j)
    && (!(blattDaten && blattDaten.stueckzeit_s) || laengeFehlt);
  const stkFehlt = heuteKeineStueckzahl(j, jeTag);
  // Stände nicht geladen (z. B. gleich nach der Anmeldung): nach einer
  // Weile still nochmals holen, damit Balken und Mahnung stimmen
  const standUnbekannt = !!(jeTag && jeTag.unbekannt);
  useEffect(() => {
    if (!standUnbekannt) return undefined;
    const t = setTimeout(() => padZeichnen(), 20000);
    return () => clearTimeout(t);
  }, [standUnbekannt, m.id]);
  // PP QS (seit 1.1025.0, Wunsch Patrick 2. Dezember 2026): auf Rüsten
  // steht statt Art. Info die Prod-Selbstprüfung. Geht der Auftrag danach
  // auf „läuft“ (Freigabe der QS), kommt einmal die Meldung mit dem
  // Hinweis auf Stücklänge und Stückzeit, und die Kachel ist wieder Art. Info.
  const ppQs = !!(j && j.plan_status === "ruesten" && !alt.istExtern());
  useFreigabeWache(ppQs ? j.id : null, ppQs, padZeichnen);
  useEffect(() => {
    if (!j || alt.istExtern()) return;
    if (j.plan_status === "ruesten") { freigabeWarten(j.id); return; }
    if (j.plan_status !== "laeuft" || !freigabeWartet(j.id)) return;
    freigabeWarten(j.id, false);
    (async () => {
      const ja = await alt.nachfragen({ titel: "✓ Freigabe erhalten",
        text: "Die QS hat " + j.job_number + " freigegeben. Du kannst die Produktion starten. "
          + "Bitte jetzt in Art. Info die Stücklänge und die Stückzeit eintragen.",
        bestaetigen: "Art. Info eintragen", abbrechen: "Später" });
      if (ja && mitTyp) artInfoBearbeiten(j, m, blattDaten, teil);
    })();
  }, [j && j.id, j && j.plan_status]);
  const stkBild = useMahnBild("stueckzahl", stkFehlt);
  const mahnFoto = useMahnBild("stueckzeit", zeitFehlt);
  // Aus der WBG gelesen (Wunsch Patrick, 12. Oktober 2026)
  const waschprog = useWaschprog(wbg);
  // Index der Zeichnung aus der WBG (Wunsch Patrick 25. November 2026),
  // nicht für Externe
  const wbgIndex = useWbgIndex(alt.istExtern() ? "" : wbg, !alt.istExtern() && j && j.wbg_index);
  const datei = pad.reiter === "zeichnung" ? zeichnung : (pad.reiter === "wbg" ? wbg : "");
  const kontext = { m, j, zeichnung, wbg };

  const padInfo = (blattDaten && blattDaten.pad_info) || "";
  const tage = letzteTage(jeTag);
  // Der jüngste Tag mit einer Menge
  const zuletzt = [...tage].reverse().find((t) => t.menge !== null && t.menge !== undefined);
  const status = j ? (alt.PLANSTATUS[j.plan_status] || alt.PLANSTATUS.geplant) : null;

  const ansichtWaehlen = (e, w) => {
    e.stopPropagation();
    pad.stkAnsicht = w;
    setStkAnsicht(w);
  };

  const druck = (e) => {
    const rahmen = e.currentTarget.closest("#pad").querySelector("iframe");
    try { rahmen.contentWindow.focus(); rahmen.contentWindow.print(); }
    catch (f) { window.open(datei, "_blank"); }
  };
  const neuerTab = () => {
    const w = window.open(datei, "_blank");
    if (!w) alt.meldung("Das Fenster wurde blockiert. Bitte Pop-ups erlauben.", "warn");
  };
  const speichern = () => {
    const a = document.createElement("a");
    a.href = datei; a.download = (pad.reiter === "wbg" ? "WBG" : "Zeichnung") + ".pdf";
    a.target = "_blank"; a.rel = "noopener";
    document.body.appendChild(a); a.click(); a.remove();
  };

  // Die Sprünge sitzen in der Kopfzeile, neben Name und Nummer.
  // Dadurch bleibt für die Zeichnung die ganze Fläche übrig.
  const kopf = (
    <div className="pad__kopf pad__kopf--dash">
      {/* Kein Logo mehr oben (Wunsch Patrick, 10. Oktober 2026, 1.20.3):
          oben stehen wie überall im Pad nur Zurück und Schliessen. Damit
          ist „Logo antippen lädt neu“ weg; dafür gibt es seit 1.21.0 den
          Knopf Neu laden neben Schliessen. */}
      <button className="pad__zurueck" data-padzurueck="" onClick={padZurueck}>‹ Zurück</button>
      <span className="pad__titel pad__titel--links">
        {m.name}{m.machine_number && <> <span className="pad__nr">{m.machine_number}</span></>}
      </span>
      <div className="pad__sprunge">
        {/* Handbücher, Elektroschemas … dieser Maschine (Wunsch Patrick
            19. Oktober 2026); Externe vorerst nicht */}
        {!datei && !alt.istExtern() &&
          <button className="pad__unterlagen" data-padunterlagen="" onClick={() => unterlagenOeffnen(m)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2z" />
              <path d="M4 19V5M8 7h6M8 11h6" /></svg>Unterlagen</button>}
        {/* FA des laufenden Auftrags als Blatt anzeigen und drucken (seit 1.1066.0); nicht für Externe */}
        {!datei && faNr && !alt.istExtern() &&
          <button className="pad__unterlagen" data-padfa="" disabled={faLaeuft} onClick={faKlick}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9V3h12v6M6 18H4v-7h16v7h-2" /><path d="M6 14h12v7H6z" /></svg>
            {faLaeuft ? "Lädt …" : "FA"}</button>}
        {/* Macodel: direkt zu den 508 Werkzeugen (seit 1.501.0, Wunsch
            Patrick 12. November 2026), Zurück führt wieder hierher */}
        {!datei && wz508Sichtbar() && istMacodel(m) &&
          <button className="pad__unterlagen" data-padwz508="" onClick={() => {
            alt.pad.wo = "wz508"; alt.pad.wz508Von = "maschine"; padZeichnen(); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z" /></svg>508 Werkzeuge</button>}
        {/* Den Knopf Spezialwerkzeuge gibt es im Pad seit 1.305.0 nicht
            mehr: die Zeichnung des Werkzeugs steht im Einrichtblatt beim
            Antippen des Platzes (Wunsch Patrick 30. Oktober 2026) */}
        {datei && <>
          <button className="pad-sprung" data-paddruck="" onClick={druck}>Drucken</button>
          <button className="pad-sprung" data-padspeichern="" onClick={speichern}>Speichern</button>
          <button className="pad-sprung" data-padtab="" onClick={neuerTab}>Neuer Tab</button>
        </>}
      </div>
      <GeraetMarke />
      <PadNeuLadenKnopf />
      <button className="pad__zu" data-padzu="" onClick={() => alt.padSchliessen()}
        aria-label="Schliessen">✕<span className="pad__zutext"> Schliessen</span></button>
    </div>
  );

  if (datei) {
    return <>{kopf}<div className="pad__datei">
      <iframe id="pad-datei" src={alt.pdfGanz(datei, true)} title="Ansicht" /></div></>;
  }

  return (
    <>
      {kopf}
      {/* Nach einer Minute ohne Berührung das Einrichtblatt gross (Wunsch Patrick, 13. Oktober 2026) */}
      <PadRkBlinken d={rkm} j={j} neu={() => setRkmNochmal((x) => x + 1)} />
      <Bildschirmschoner maschine={m} hoco={j ? j.job_number : null} typId={m.type_id || null} mahnt={zeitFehlt || stkFehlt} />
      {!j && <p className="pad__hinweis">Auf dieser Maschine läuft gerade kein Auftrag.</p>}
      <div className="pad-flaeche">

        {/* ----- linke Spalte ----- */}
        <div className="pad-spalte">
          <div className="pad-karte2 pad-karte2--hoco">
            <span className="pad-name">HOCO Nr.</span>
            {/* Tipp auf die Nummer: Planwand als Fenster, Balken angewählt
                (Wunsch Patrick 29. Oktober 2026) */}
            {j
              ? <button type="button" className="pad-wert pad-wert--gross pad-hoco-knopf" data-padplanwand=""
                  onClick={() => planwandFensterOeffnen(j)}>{j.job_number}</button>
              : <span className="pad-wert pad-wert--gross">kein Auftrag</span>}
            {/* Der Textteil richtet seine Schrift nach der Menge (padTextEinpassen) */}
            <div className="pad-hocotext">
              <div className="pad-zeilen">
                <Zeile name="FA Nr." wert={j && j.fa_nr} />
                <Zeile name="Programm" wert={programm} />
                <Zeile name="Waschprog." wert={waschprog} />
                <Zeile name="Index" wert={wbgIndex && wbgIndex !== "-" ? wbgIndex : ""} />
              </div>
              {/* Die Notiz zum Auftrag steht hier nicht mehr (Wunsch Patrick
                  5. Oktober 2026), ihr Platz geht an die Info darunter. */}
              {/* Eigenes Feld nur fürs Pad: hängt an HOCO Nr. und Typ, steht
                  also wieder da, wenn dasselbe Teil hier erneut läuft. */}
              {mitTyp &&
                <div className="pad-info" data-padfeld="info" data-schrift={infoTeilen(padInfo).schrift}
                  onClick={() => infoBearbeiten(j, m, blattDaten)}>
                  <span className="pad-name">Info an der Maschine · antippen</span>
                  {padInfo
                    ? <p><FettText text={padInfo} /></p>
                    : <p className="pad-leer">antippen und eintragen</p>}
                </div>}
            </div>
            {/* Hinweise zum Artikel fest darunter (seit 1.1059.0, Wunsch Patrick 4. Dezember 2026) */}
            <PadRkFeld d={rkm} hoco={j ? j.job_number : ""} j={j} neu={() => setRkmNochmal((x) => x + 1)} />
          </div>

          {/* Stück am Abend teilt sich die Reihe mit der Wartung (bis 1.336.x
              Internet, Wunsch Patrick, 9. Oktober 2026); Externe haben keine. */}
          <div className={alt.istExtern() ? "pad-reihe1" : "pad-reihe2 pad-reihe2--abend"}>
            <div className="pad-karte2 pad-karte2--abend" data-padfeld={mitTyp ? "abend" : ""}
              onClick={mitTyp ? () => abendBearbeiten(j, m, blattDaten) : undefined}>
              <span className="pad-name">Stück am Abend{mitTyp ? " · antippen" : ""}</span>
              <span className="pad-wert">
                {blattDaten && blattDaten.abend_stk === LAUFEN_LASSEN
                  ? "Laufen lassen"
                  : blattDaten && blattDaten.abend_stk
                  ? zahlText(blattDaten.abend_stk) + " Stk"
                  : <Leer>{mitTyp ? "antippen und eintragen" : (programmGrund || "—")}</Leer>}
              </span>
            </div>
            {/* Statt „Internet“ seit 1.337.0 die Wartung (Wunsch Patrick
                2. November 2026); Externe haben sie wie vorher nicht. */}
            {!alt.istExtern() && <WartungKachel m={m} />}
          </div>

          {/* Vorsprung und Stückzeit teilen sich die Reihe (Wunsch 8. Oktober 2026).
              Statt Vorsprung stehen seit 1.63.0 die Notizbücher des Parks da
              (Wunsch Patrick 15. Oktober 2026); Externe behalten den Vorsprung. */}
          <div className="pad-reihe2">
            {alt.istExtern()
              ? <div className="pad-karte2 pad-karte2--verzug"><Fortschritt j={j} /></div>
              : <div className="pad-geteilt"><Notizen m={m} /><Keyence j={j} /></div>}
            {ppQs ? <PpQsKachel key={j.id} j={j} m={m} /> : <>
            {/* Fehlt die Stückzeit, pulsiert die Kachel absichtlich lästig,
                bis sie eingetragen ist (Wunsch Patrick, 12. Oktober 2026) */}
            <div className={"pad-karte2 pad-karte2--zeit" + (zeitFehlt ? " pad-karte2--zeitfehlt pad-karte2--nervt" : "")}
              data-padfeld={mitTyp ? "stueckzeit" : ""}
              onClick={mitTyp ? () => artInfoBearbeiten(j, m, blattDaten, teil) : undefined}>
              <span className="pad-name">{laenge ? "Art. Info" : "Stückzeit"}{mitTyp ? " · antippen" : ""}</span>
              {/* Dazu ein kleines Foto (Wunsch Patrick, 12. Oktober 2026) */}
              {zeitFehlt && mahnFoto && <img className="pad-zeit-foto" src={mahnFoto} alt="" />}
              <span className="pad-wert">
                {blattDaten && blattDaten.stueckzeit_s
                  ? stueckzeitText(blattDaten.stueckzeit_s)
                  : <Leer>{mitTyp ? (laenge ? "Stückzeit fehlt" : "antippen und eintragen") : (programmGrund || "—")}</Leer>}
              </span>
              {mitTyp && laenge && <span className="pad-artinfo-laenge" data-laenge={laenge.mm || ""}>
                {laenge.mm ? "Länge " + laengeText(laenge.mm) + (laenge.sicher ? "" : " · prüfen") : "Länge fehlt"}</span>}
            </div></>}
          </div>
        </div>

        {/* ----- Mitte: alles zur Stückzahl ----- */}
        <div className="pad-spalte">
          {/* Läuft der Auftrag und ist heute noch keine Stückzahl gemeldet,
              mahnt die Kachel wie bei der Stückzeit (Wunsch Patrick,
              12. Oktober 2026). */}
          <div className={"pad-karte2 pad-karte2--stk" + (stkFehlt ? " pad-karte2--stkfehlt pad-karte2--nervt" : "")}
            data-padfeld={j ? "stand" : ""}
            onClick={j ? () => standEintragen(j, m) : undefined}>
            {stkFehlt && stkBild && <img className="pad-zeit-foto" src={stkBild} alt="" />}
            <div className="pad-stk-kopf">
              <div><span className="pad-name">Stückzahl{j ? " · antippen" : ""}</span>
                <div className="pad-stk-zahl">{j ? zahlText(j.stand || 0) : "—"}</div></div>
              <div className="pad-stk-neben">
                {!!(j && j.target_quantity) && <span>von {zahlText(j.target_quantity)} · {prozent(j)} %</span>}
                <span>{zuletzt
                  ? (zuletzt.heute ? "heute" : zuletzt.wochentag + " " + zuletzt.nummer + ".")
                    + " " + zahlText(zuletzt.menge) + " Stk"
                  : "noch keine Tagesmenge"}</span>
              </div>
            </div>
            <div className="pad-stk-leiste"><div className="pad-stk-wahl">
              {[["tag", "Tage"], ["woche", "Wochen"], ["monat", "Monate"]].map(([w, t]) => (
                <button key={w} type="button" className={"pad-stk-wahl__knopf" + (stkAnsicht === w ? " aktiv" : "")}
                  data-stkansicht={w} onClick={(e) => ansichtWaehlen(e, w)}>{t}</button>
              ))}
            </div></div>
            <div className="pad-tage" id="pad-stk-balken"><StkBalken jeTag={jeTag} art={stkAnsicht} /></div>
            <div id="pad-stk-verlauf" hidden={stkAnsicht !== "tag"}><Verlauf tage={tage} auftrag={j} /></div>
            <div className="pad-stk-fuss" id="pad-stk-fuss"><StkFuss jeTag={jeTag} art={stkAnsicht} auftrag={j} /></div>
          </div>
          <Material j={j} teil={teil} ort={alt.materialPlatz(j)} />
        </div>

        {/* ----- rechte Säule ----- */}
        <div className="pad-spalte pad-spalte--rechts"><Saeule wetter={wetter} maschineId={m.id} auftragId={j && j.id} />
          {/* Der Rest der Spalte ist zum Zeichnen da (Wunsch Patrick 5. Oktober 2026) */}
          <Skizze key={j ? j.id : "ohne"} j={j} /></div>
      </div>

      {/* ----- Knöpfe ----- */}
      <div className="pad-knoepfe">
        {[["zeichnung", "Zeichnung", !!zeichnung, "zeichnung"],
          ["wbg", "WBG", !!wbg, "wbg"],
          ["blatt", "Einrichtblatt", !!m.type_id, "blatt"],
          ["wechsel", "Werkzeugwechsel", !!m.type_id, "wz"]].map(([wert, text, da, farbe]) => (
          <button key={wert} className={"pad-knopf pad-knopf--" + farbe + (da ? "" : " pad-knopf--leer")}
            data-padreiter={wert} onClick={() => knopfGedrueckt(wert, kontext)}>{text}</button>
        ))}
        {status
          ? <button className={"pad-knopf pad-knopf--zustand pad-zustand--" + (j.plan_status || "geplant")}
              data-padstatus="wechseln" onClick={() => zustandWechseln(m, j)}>
              {status.zeichen} {status.name}</button>
          : <button className="pad-knopf pad-knopf--start" data-padstatus="start"
              onClick={() => zustandWechseln(m, null)}>Auftrag starten</button>}
      </div>

      {!!(j && j.target_quantity) &&
        <div className="pad__balken"><div className="pad__balken__fuellung" style={{ width: prozent(j) + "%" }} />
          <span>{prozent(j)} % · {zahlText(j.stand || 0)} von {zahlText(j.target_quantity)}</span></div>}
    </>
  );
}
