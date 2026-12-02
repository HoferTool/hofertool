// =================================================================
//  KEYENCE BERICHTE (seit 1.443.0, Wunsch Patrick 6. November 2026:
//  „bei Prod einen weiteren Unterreiter mit Keyence Berichten, nach
//  HOCO Nr. abgespeichert mit Datum Zeit zum Nachschauen, 30 Tage“ (seit 1.814.0 bleiben sie),
//  „bei Padmode QS oben neben Offene Meldungen der Button dafür“)
//
//  <KeyenceBerichte />: Suche, darunter je HOCO Nr. eine Zeile mit der
//  Zahl der Berichte und dem letzten; antippen zeigt die Berichte mit
//  Datum und Zeit, ein Bericht klappt seine Messwerte auf.
//  Reiter „Keyence Berichte“ der Produktion und Fenster aus dem
//  QS Check im Pad (keyenceOeffnen). Nicht für Externe.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "./Fenster.jsx";
import { wiederOeffner } from "./wiederherstellen.js";
import { Suchfeld, passtWoerter } from "./Suchfeld.jsx";
import { messberichteLaden, fehltMessTabelle, urteil, nachHoco, messTabelle, keyencePdf, keyencePdfMehrere, protokolleFuerHoco, keyenceZuweisen, keyenceZuweisenMehrere, messKopf } from "../daten/messberichte.js";
import { artName } from "../daten/pruefbericht.js";

// Mit hoco (Kachel an der Maschine im Pad, seit 1.444.0) zeigt das
// Fenster nur die Berichte dieser HOCO Nr., „Alle Berichte“ holt die
// übrigen zur Wahl dazu.
export function keyenceOeffnen(hoco) {
  fensterOeffnen((zu) => (
    <div className="dialog dialog--breit unterlagen messberichte" id="keyence-fenster">
      <div className="blatt__kopf">
        <h2>Keyence Berichte</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Schliessen</button>
      </div>
      <div className="unterlagen__rolle"><KeyenceBerichte nur={typeof hoco === "string" ? hoco : ""} /></div>
    </div>), null, "unterlagen-huelle", { art: "keyence", daten: { hoco: typeof hoco === "string" ? hoco : "" } });
}
wiederOeffner("keyence", (d) => keyenceOeffnen(d && d.hoco));

const zeitText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("de-CH") + " " + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
};

function Schild({ text }) {
  if (!text) return null;
  const u = urteil(text);
  return <span className={"mess-schild" + (u ? " mess-schild--" + u : "")}>{text}</span>;
}

// Gemerkt, solange die App offen ist: Suche und offene HOCO Nr.
const merk = { suche: "", hoco: null, bericht: null, wahl: [] };

export function KeyenceBerichte({ nur = "" }) {
  const [liste, setListe] = useState(null);
  const [nurHoco, setNurHoco] = useState(nur);
  const [fehler, setFehler] = useState("");
  const [suche, setSucheS] = useState(merk.suche);
  const [hoco, setHocoS] = useState(merk.hoco);
  const [bericht, setBerichtS] = useState(merk.bericht);
  const setSuche = (x) => { merk.suche = x; setSucheS(x); };
  const setHoco = (x) => { merk.hoco = x; setHocoS(x); };
  const setBericht = (x) => { merk.bericht = x; setBerichtS(x); };
  // Mehrfachauswahl (seit 1.1014.0): Häkchen je Bericht oder je HOCO Nr.,
  // dann gemeinsam drucken oder einem Prüfprotokoll anfügen
  const [wahl, setWahlS] = useState(merk.wahl);
  const setWahl = (x) => { merk.wahl = x; setWahlS(x); };
  const kippen = (ids, an) => setWahl(an ? [...wahl, ...ids.filter((x) => !wahl.includes(x))] : wahl.filter((x) => !ids.includes(x)));
  const laden = () => messberichteLaden()
    .then((l) => { setListe(l); setFehler(""); })
    .catch((f) => { setFehler(fehltMessTabelle(f) ? "Die Datenbank kennt die Keyence Berichte noch nicht." : alt.fehlertext(f)); setListe((x) => x || []); });
  // Jede Minute frisch, so oft wie der Pool-Rechner nachschaut
  useEffect(() => { laden(); const t = setInterval(laden, 60000); return () => clearInterval(t); }, []);

  const gruppen = nachHoco(liste || []).filter((g) => nurHoco
    ? g.hoco === nurHoco
    : passtWoerter(suche, [g.hoco, ...g.berichte.map((m) => m.einstellung)]));

  return (
    <div className="keyence" id="keyence-berichte">
      {nurHoco
        ? <div className="keyence__leiste">
            <b className="keyence__nur">HOCO Nr. {nurHoco}</b>
            <button type="button" className="knopf knopf--still" data-keyence-alle="" onClick={() => setNurHoco("")}>Alle Berichte</button>
          </div>
        : <div className="keyence__leiste">
            <Suchfeld id="keyence-suche" wert={suche} setzen={setSuche} platzhalter="HOCO Nr. oder Messeinstellung …" />
            <span className="klein">{liste ? liste.length + " Berichte" : ""}</span>
          </div>}
      {fehler && <p className="fehlertext">{fehler}</p>}
      {wahl.length > 0 && liste ? <WahlLeiste gewaehlt={(liste || []).filter((m) => wahl.includes(m.id))} leeren={() => setWahl([])} /> : null}
      {liste === null
        ? <p className="klein">Lädt …</p>
        : !gruppen.length
        ? <p className="unterlagen__leer">{suche ? "Nichts gefunden." : "Noch keine Berichte. Sie kommen von selbst, "
            + "sobald am Keyence gemessen wird (Ordner W:\\KONTROLLE\\Keyence)."}</p>
        : <ul className="mess__liste">
            {gruppen.map((g) => {
              const auf = nurHoco ? true : (hoco === g.hoco || (gruppen.length === 1 && hoco === null));
              const neu = g.berichte[0];
              const gIds = g.berichte.map((m) => m.id);
              const gZahl = gIds.filter((x) => wahl.includes(x)).length;
              return <li key={g.hoco} className={"mess__eintrag" + (auf ? " mess__eintrag--offen" : "")}>
                <div className="mess__zeile">
                <input type="checkbox" className="mess__haken" title="Alle Berichte dieser HOCO Nr. wählen" data-keyence-wahl-hoco={g.hoco}
                  checked={gZahl === gIds.length} ref={(el) => { if (el) el.indeterminate = gZahl > 0 && gZahl < gIds.length; }}
                  onChange={(e) => kippen(gIds, e.target.checked)} />
                <button type="button" className="mess__kopf" data-keyence-hoco={g.hoco}
                  onClick={() => setHoco(auf ? "" : g.hoco)}>
                  <span className="mess__pfeil">{auf ? "▾" : "▸"}</span>
                  <b className="mess__hoco">{g.hoco || "Ohne HOCO Nr."}</b>
                  <span className="mess__name">{g.berichte.length} {g.berichte.length === 1 ? "Bericht" : "Berichte"} · zuletzt {zeitText(neu.gemessen_am)}</span>
                  <Schild text={neu.ergebnis} />
                </button>
                </div>
                {auf && <ul className="mess__liste mess__liste--innen">
                  {g.berichte.map((m) => <li key={m.id} className={"mess__eintrag" + (wahl.includes(m.id) ? " mess__eintrag--gewaehlt" : "")}>
                    <div className="mess__zeile">
                    <input type="checkbox" className="mess__haken" title="Bericht wählen" data-keyence-wahl={m.id}
                      checked={wahl.includes(m.id)} onChange={(e) => kippen([m.id], e.target.checked)} />
                    <button type="button" className="mess__kopf" data-messbericht={m.id}
                      onClick={() => setBericht(bericht === m.id ? null : m.id)}>
                      <span className="mess__pfeil">{bericht === m.id ? "▾" : "▸"}</span>
                      <b>{zeitText(m.gemessen_am)}</b>
                      <span className="mess__name">{m.einstellung || ""}</span>
                      <Schild text={m.ergebnis} />
                    </button>
                    </div>
                    {bericht === m.id && <MessWerte m={m} />}
                  </li>)}
                </ul>}
              </li>;
            })}
          </ul>}
    </div>
  );
}

// Leiste über der Liste, sobald Berichte angehakt sind: alle gewählten
// zusammen als ein PDF (jeder auf eigener Seite) oder alle auf einmal einem
// Prüfprotokoll anfügen (nur wenn alle dieselbe HOCO Nr. haben).
function WahlLeiste({ gewaehlt, leeren }) {
  const [liste, setListe] = useState(null);
  const darf = !alt.istExtern() && alt.meineRolle() !== "dienst";
  const hocos = [...new Set(gewaehlt.map((m) => m.hoco_nr || ""))];
  const eineHoco = hocos.length === 1 && hocos[0] ? hocos[0] : "";
  const ids = gewaehlt.map((m) => m.id);
  const schluessel = ids.join(",");
  // Andere Auswahl: Protokollliste neu holen lassen
  useEffect(() => { setListe(null); }, [schluessel]);
  const drucken = async () => {
    try {
      const blob = await keyencePdfMehrere(gewaehlt);
      alt.betrachter(URL.createObjectURL(blob), ("Messberichte Keyence " + hocos.filter(Boolean).join(" ") + ".pdf").replace(/[\\/:*?"<>|]/g, ""), true);
    } catch (f) { alt.meldung("Drucken ging nicht: " + alt.fehlertext(f), "fehler"); }
  };
  const auf = async () => {
    if (liste) { setListe(null); return; }
    setListe("laedt");
    try { setListe(await protokolleFuerHoco(eineHoco)); } catch (f) { setListe([]); alt.meldung("Prüfprotokolle nicht geladen: " + alt.fehlertext(f), "fehler"); }
  };
  const anfuegen = async (p) => {
    try {
      const kopf = await keyenceZuweisenMehrere(p, ids);
      setListe((l) => l.map((x) => x.id === p.id ? { ...x, kopf } : x));
      alt.meldung(ids.length === 1 ? "Dem Prüfprotokoll angefügt" : ids.length + " Berichte dem Prüfprotokoll angefügt", "gut");
    } catch (f) { alt.meldung("Ging nicht: " + alt.fehlertext(f), "fehler"); }
  };
  return (
    <div className="mess__wahlleiste" id="keyence-wahl">
      <b>{gewaehlt.length} {gewaehlt.length === 1 ? "Bericht" : "Berichte"} gewählt</b>
      <button type="button" className="knopf knopf--klein knopf--haupt" id="keyence-wahl-drucken" onClick={drucken}>🖨 Zusammen drucken</button>
      {darf && eineHoco ? <button type="button" className="knopf knopf--klein" id="keyence-wahl-zuweisen" onClick={auf}>
        {liste ? "Schliessen" : "Zu Prüfprotokoll hinzufügen …"}</button> : null}
      {darf && !eineHoco && hocos.length > 1 ? <span className="klein">Hinzufügen geht nur mit Berichten derselben HOCO Nr.</span> : null}
      <button type="button" className="knopf knopf--klein knopf--still" id="keyence-wahl-leeren" onClick={leeren}>Auswahl aufheben</button>
      {liste === "laedt" ? <span className="klein">Lädt …</span>
        : Array.isArray(liste) ? (liste.length
          ? <ul className="mess__protokolle">{liste.map((p) => {
              const drin = ids.every((x) => ((p.kopf || {}).keyence || []).includes(x));
              return <li key={p.id}><button type="button" className={"knopf knopf--klein" + (drin ? " knopf--haupt" : "")} data-keyence-wahl-protokoll={p.id}
                disabled={drin} onClick={() => anfuegen(p)}>
                {drin ? "✓ " : "+ "}{artName(p.kopf || {}).name}{p.fa_nr ? " · FA " + p.fa_nr : ""}{p.datum ? " · " + String(p.datum).split("-").reverse().join(".") : ""}{p.abgeschlossen_am ? " · abgeschlossen" : ""}
              </button></li>;
            })}</ul>
          : <span className="klein">Noch kein Prüfprotokoll zu {eineHoco}.</span>) : null}
    </div>
  );
}

// Unter dem offenen Bericht (seit 1.978.0): sauberer Bericht als PDF und
// Zuweisen zu einem Prüfprotokoll derselben HOCO Nr.
function BerichtKnoepfe({ m }) {
  const [liste, setListe] = useState(null);
  const darf = !alt.istExtern() && alt.meineRolle() !== "dienst";
  const pdf = async () => {
    try {
      const blob = await keyencePdf(m);
      alt.betrachter(URL.createObjectURL(blob), ("Messbericht Keyence " + (m.hoco_nr || "") + ".pdf").replace(/[\\/:*?"<>|]/g, ""), true);
    } catch (f) { alt.meldung("Bericht ging nicht: " + alt.fehlertext(f), "fehler"); }
  };
  const auf = async () => {
    if (liste) { setListe(null); return; }
    setListe("laedt");
    try { setListe(await protokolleFuerHoco(m.hoco_nr)); } catch (f) { setListe([]); alt.meldung("Prüfprotokolle nicht geladen: " + alt.fehlertext(f), "fehler"); }
  };
  const umschalten = async (p) => {
    const an = !((p.kopf || {}).keyence || []).includes(m.id);
    try {
      const kopf = await keyenceZuweisen(p, m.id, an);
      setListe((l) => l.map((x) => x.id === p.id ? { ...x, kopf } : x));
      alt.meldung(an ? "Dem Prüfprotokoll angefügt" : "Vom Prüfprotokoll entfernt", "gut");
    } catch (f) { alt.meldung("Ging nicht: " + alt.fehlertext(f), "fehler"); }
  };
  return (
    <div className="mess__knoepfe">
      <button type="button" className="knopf knopf--klein" data-keyence-pdf={m.id} onClick={pdf}>📄 Bericht</button>
      {/* Knopf „Zu Prüfprotokoll …“ entfernt (1.1013.0, Patrick 2. Dezember 2026:
          „braucht nicht diesen Button“); das Zuweisen darunter bleibt für später. */}
      {false && darf && m.hoco_nr ? <button type="button" onClick={auf} /> : null}
      {liste === "laedt" ? <span className="klein">Lädt …</span>
        : Array.isArray(liste) ? (liste.length
          ? <ul className="mess__protokolle">{liste.map((p) => {
              const drin = ((p.kopf || {}).keyence || []).includes(m.id);
              return <li key={p.id}><button type="button" className={"knopf knopf--klein" + (drin ? " knopf--haupt" : "")} data-keyence-protokoll={p.id} onClick={() => umschalten(p)}>
                {drin ? "✓ " : "+ "}{artName(p.kopf || {}).name}{p.fa_nr ? " · FA " + p.fa_nr : ""}{p.datum ? " · " + String(p.datum).split("-").reverse().join(".") : ""}{p.abgeschlossen_am ? " · abgeschlossen" : ""}
              </button></li>;
            })}</ul>
          : <span className="klein">Noch kein Prüfprotokoll zu {m.hoco_nr}.</span>) : null}
    </div>
  );
}

function MessWerte({ m }) {
  const { namen, zeilen, breite } = messTabelle(m);
  const kopf = messKopf(m);
  return (
    <div className="mess__werte">
      <BerichtKnoepfe m={m} />
      {kopf.length > 0 && <dl className="mess__angaben">
        {kopf.map(([k, w]) => <div key={k}><dt>{k}</dt><dd>{w}</dd></div>)}</dl>}
      {zeilen.length
        ? <div className="mess__tabelle"><table>
            <thead><tr>{namen.map((n, i) => <th key={i}>{n}</th>)}</tr></thead>
            <tbody>{zeilen.map((z, j) => {
              const u = urteil(z[breite - 1]);
              return <tr key={j} className={u ? "mess__zeile--" + u : ""}>
                {namen.map((_, i) => <td key={i}>{i === breite - 1 && z[i] ? <Schild text={z[i]} /> : z[i] || ""}</td>)}
              </tr>;
            })}</tbody></table></div>
        : <p className="klein">Keine Messwerte im Bericht.</p>}
    </div>
  );
}
