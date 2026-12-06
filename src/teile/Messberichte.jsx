// =================================================================
//  KEYENCE BERICHTE (seit 1.443.0, Wunsch Patrick 6. November 2026:
//  „bei Prod einen weiteren Unterreiter mit Keyence Berichten, nach
//  HOCO Nr. abgespeichert mit Datum Zeit zum Nachschauen, 30 Tage“ (seit 1.814.0 bleiben sie),
//  „bei Padmode QS oben neben Offene Meldungen der Button dafür“)
//
//  <KeyenceBerichte />: Suche, darunter je HOCO Nr. eine Zeile mit der
//  Zahl der Berichte und dem letzten; antippen zeigt die Berichte mit
//  Datum und Zeit; ein Bericht öffnet sich seit 1.1027.0 gleich als
//  fertiger Bericht mit Briefkopf (PDF), nicht mehr als grosse Tabelle
//  (Patrick 3. Dezember 2026: „soll gleich so öffnen, nicht diese Tabelle“).
//  Reiter „Keyence Berichte“ der Produktion und Fenster aus dem
//  QS Check im Pad (keyenceOeffnen). Nicht für Externe.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "./Fenster.jsx";
import { wiederOeffner } from "./wiederherstellen.js";
import { Suchfeld, passtWoerter } from "./Suchfeld.jsx";
import { messberichteLaden, keyenceStatusLaden, fehltMessTabelle, urteil, nachHoco, keyencePdf, keyencePdfMehrere } from "../daten/messberichte.js";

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
const merk = { suche: "", hoco: null, wahl: [] };

// Mit anfuegen (seit 1.1095.0, Patrick 6. Dezember 2026: „wenn man da drauf
// drückt sollen alle Berichte bei Keyence angezeigt werden, wie beim Keyence
// Reiter … zum Anwählen welche man will“): dieselbe Liste im Prüfprotokoll,
// angehakte werden mit einem Knopf angefügt. ohne = schon angefügte (nicht
// wählbar), offen = HOCO Nr. des Protokolls, die gleich aufgeklappt ist.
// Eigener Zustand, damit Auswahl und Suche im Reiter unberührt bleiben.
export function KeyenceBerichte({ nur = "", anfuegen = null, ohne = [], offen = null }) {
  const imProtokoll = typeof anfuegen === "function";
  const [liste, setListe] = useState(null);
  const [nurHoco, setNurHoco] = useState(nur);
  const [fehler, setFehler] = useState("");
  const [suche, setSucheS] = useState(imProtokoll ? "" : merk.suche);
  const [hoco, setHocoS] = useState(imProtokoll ? offen : merk.hoco);
  // Bericht, dessen PDF gerade entsteht (für „Lädt …“ in der Zeile)
  const [bericht, setBericht] = useState(null);
  const setSuche = (x) => { if (!imProtokoll) merk.suche = x; setSucheS(x); };
  const setHoco = (x) => { if (!imProtokoll) merk.hoco = x; setHocoS(x); };
  const oeffnen = async (m) => {
    if (bericht) return;
    setBericht(m.id);
    try {
      const blob = await keyencePdf(m);
      alt.betrachter(URL.createObjectURL(blob), ("Messbericht Keyence " + (m.hoco_nr || "") + ".pdf").replace(/[\\/:*?"<>|]/g, ""), true);
    } catch (f) { alt.meldung("Bericht ging nicht: " + alt.fehlertext(f), "fehler"); }
    setBericht(null);
  };
  // Mehrfachauswahl (seit 1.1014.0): Häkchen je Bericht oder je HOCO Nr.,
  // dann gemeinsam drucken oder einem Prüfprotokoll anfügen
  const [wahl, setWahlS] = useState(imProtokoll ? [] : merk.wahl);
  const setWahl = (x) => { if (!imProtokoll) merk.wahl = x; setWahlS(x); };
  const kippen = (ids0, an) => {
    const ids = ids0.filter((x) => !ohne.includes(x));
    setWahl(an ? [...wahl, ...ids.filter((x) => !wahl.includes(x))] : wahl.filter((x) => !ids.includes(x)));
  };
  const [fuegt, setFuegt] = useState(false);
  const jetztAnfuegen = async () => {
    if (!wahl.length || fuegt) return;
    setFuegt(true);
    try { await anfuegen(wahl); setWahl([]); } finally { setFuegt(false); }
  };
  const laden = () => messberichteLaden()
    .then((l) => { setListe(l); setFehler(""); })
    .catch((f) => { setFehler(fehltMessTabelle(f) ? "Die Datenbank kennt die Keyence Berichte noch nicht." : alt.fehlertext(f)); setListe((x) => x || []); });
  // Jede Minute frisch, so oft wie der Pool-Rechner nachschaut
  useEffect(() => { laden(); const t = setInterval(laden, 60000); return () => clearInterval(t); }, []);
  // Stand des Keyence-Programms am Pool-Rechner (seit 1.1088.0, Patrick
  // 5. Dezember 2026: „wann kam der letzte Keyence-Bericht rein … zeigt aber
  // 04.12“). So sieht man ohne Rechner selbst, ob das Programm läuft, ob es
  // den Ordner erreicht und welche Datei dort die neuste ist.
  const [stand, setStand] = useState(null);
  useEffect(() => {
    if (imProtokoll) return undefined;
    const holen = () => keyenceStatusLaden().then(setStand).catch(() => {});
    holen(); const t = setInterval(holen, 60000); return () => clearInterval(t);
  }, []);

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
      {/* Patrick 3. Dezember 2026: „soll oben stehen, wie lange die Berichte
          gespeichert werden“. Seit 1.814.0 wird nichts mehr von selbst gelöscht. */}
      {imProtokoll ? null : <p className="klein keyence__dauer" id="keyence-dauer">Die Berichte bleiben dauerhaft gespeichert, es wird nichts von selbst gelöscht.</p>}
      {stand && !imProtokoll ? <KeyenceStand st={stand} /> : null}
      {fehler && <p className="fehlertext">{fehler}</p>}
      {imProtokoll
        ? <div className="mess__wahlleiste" id="pb-keyence-wahlleiste">
            <b>{wahl.length ? wahl.length + (wahl.length === 1 ? " Bericht" : " Berichte") + " gewählt" : "Berichte anhaken"}</b>
            <button type="button" className="knopf knopf--klein knopf--haupt" id="pb-keyence-hinzufuegen" disabled={!wahl.length || fuegt} onClick={jetztAnfuegen}>
              {fuegt ? "Fügt an …" : wahl.length ? wahl.length + " anfügen" : "Anfügen"}</button>
            {wahl.length ? <button type="button" className="knopf knopf--klein knopf--still" onClick={() => setWahl([])}>Auswahl aufheben</button> : null}
          </div>
        : wahl.length > 0 && liste ? <WahlLeiste gewaehlt={(liste || []).filter((m) => wahl.includes(m.id))} leeren={() => setWahl([])} /> : null}
      {liste === null
        ? <p className="klein">Lädt …</p>
        : !gruppen.length
        ? <p className="unterlagen__leer">{suche ? "Nichts gefunden." : "Noch keine Berichte. Sie kommen von selbst, "
            + "sobald am Keyence gemessen wird (Ordner W:\\KONTROLLE\\Keyence)."}</p>
        : <ul className="mess__liste">
            {gruppen.map((g) => {
              const auf = nurHoco ? true : (hoco === g.hoco || (gruppen.length === 1 && hoco === null));
              const neu = g.berichte[0];
              const gIds = g.berichte.map((m) => m.id).filter((x) => !ohne.includes(x));
              const gZahl = gIds.filter((x) => wahl.includes(x)).length;
              return <li key={g.hoco} className={"mess__eintrag" + (auf ? " mess__eintrag--offen" : "")}>
                <div className="mess__zeile">
                <input type="checkbox" className="mess__haken" title="Alle Berichte dieser HOCO Nr. wählen" data-keyence-wahl-hoco={g.hoco}
                  checked={gIds.length > 0 && gZahl === gIds.length} disabled={!gIds.length} ref={(el) => { if (el) el.indeterminate = gZahl > 0 && gZahl < gIds.length; }}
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
                    {ohne.includes(m.id)
                      ? <input type="checkbox" className="mess__haken" title="Schon angefügt" checked disabled readOnly />
                      : <input type="checkbox" className="mess__haken" title="Bericht wählen" data-keyence-wahl={m.id}
                          data-pbkeyence-wahl={imProtokoll ? m.id : undefined}
                          checked={wahl.includes(m.id)} onChange={(e) => kippen([m.id], e.target.checked)} />}
                    <button type="button" className="mess__kopf" data-messbericht={m.id}
                      title="Bericht öffnen" onClick={() => oeffnen(m)}>
                      <span className="mess__pfeil">📄</span>
                      <b>{zeitText(m.gemessen_am)}</b>
                      <span className="mess__name">{m.einstellung || ""}</span>
                      {bericht === m.id ? <span className="klein">Lädt …</span> : null}
                      {ohne.includes(m.id) ? <span className="klein">schon angefügt</span> : null}
                      <Schild text={m.ergebnis} />
                    </button>
                    </div>
                  </li>)}
                </ul>}
              </li>;
            })}
          </ul>}
    </div>
  );
}

// Leiste über der Liste, sobald Berichte angehakt sind: alle gewählten
// zusammen als ein PDF (jeder auf eigener Seite). „Zu Prüfprotokoll hinzufügen …“
// ist seit 1.1090.0 weg (Patrick 6. Dezember 2026: „will zu Prüfbericht hinzufügen hier
// selber nicht … bei Bericht dann klickt anfügen und den passenden anfügt“): angefügt wird
// nur noch im Prüfprotokoll mit „+ Keyence-Bericht anfügen“.
function WahlLeiste({ gewaehlt, leeren }) {
  const hocos = [...new Set(gewaehlt.map((m) => m.hoco_nr || ""))];
  const drucken = async () => {
    try {
      const blob = await keyencePdfMehrere(gewaehlt);
      alt.betrachter(URL.createObjectURL(blob), ("Messberichte Keyence " + hocos.filter(Boolean).join(" ") + ".pdf").replace(/[\\/:*?"<>|]/g, ""), true);
    } catch (f) { alt.meldung("Drucken ging nicht: " + alt.fehlertext(f), "fehler"); }
  };
  return (
    <div className="mess__wahlleiste" id="keyence-wahl">
      <b>{gewaehlt.length} {gewaehlt.length === 1 ? "Bericht" : "Berichte"} gewählt</b>
      <button type="button" className="knopf knopf--klein knopf--haupt" id="keyence-wahl-drucken" onClick={drucken}>🖨 Zusammen drucken</button>
      <button type="button" className="knopf knopf--klein knopf--still" id="keyence-wahl-leeren" onClick={leeren}>Auswahl aufheben</button>
    </div>
  );
}

// Eine Zeile zum Programm am Pool-Rechner: wann zuletzt nachgesehen, Fehler,
// neuste Datei im Ordner. Rot, wenn es länger als 10 Minuten still ist.
function KeyenceStand({ st }) {
  const zeit = st.zeit ? new Date(st.zeit) : null;
  const still = !zeit || Date.now() - zeit.getTime() > 10 * 60000;
  const neuste = Array.isArray(st.alle) && st.alle.length ? String(st.alle[0]).split(" | ").slice(0, 2).join(" · ") : "";
  return (
    <p className={"klein keyence__stand" + (still || st.fehler ? " keyence__stand--rot" : "")} id="keyence-stand">
      Keyence-Programm{st.rechner ? " (" + st.rechner + ")" : ""}: zuletzt nachgesehen {zeit ? alt.datumZeitKurz(st.zeit) : "nie"}
      {still ? " – läuft nicht mehr" : ""}
      {st.fehler ? " · Fehler: " + st.fehler : ""}
      {neuste ? " · neuste Datei im Ordner: " + neuste : ""}
    </p>
  );
}
