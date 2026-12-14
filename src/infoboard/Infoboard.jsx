// =================================================================
//  INFOBOARD
//  Seite zum Gestalten des grossen Bildschirms (Samsung, zuerst 43, jetzt
//  50 Zoll, hochkant) und die Anzeige über den ganzen Bildschirm
//  (Wunsch Patrick 20. Oktober 2026). Links die Tafel genau wie am
//  Bildschirm, rechts Knöpfe für neue Dateien und Texte und für das
//  angetippte Teil: eine Datei (PDF, Bild, Video, Excel) oder Text wie
//  in Word (TextFeld.jsx; früher die Zeichenfläche, die alte Teile noch
//  zeigen). Seit 1.132.0 ohne Raster: Dateien auf die Tafel ziehen, frei
//  verschieben, an der Ecke vergrössern, oben drehen (Tafel.jsx).
//
//  Gestalten dürfen nur Admins (auch in der Datenbank). Gerätekonten
//  („Andere Nutzer“) sehen die Seite auch, damit man am Bildschirm
//  „Dieses Gerät ist das Infoboard“ einschalten kann: Dann geht die
//  Anzeige nach jedem Anmelden und Neuladen von selbst auf.
// =================================================================
import { logoGroesse } from "./EmpfangKopf.jsx";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { wichtelZeit, winterZeit } from "./wichtelZeit.js";
// Wichtel-Drehrad (Dezember 2026) erst laden, wenn es jemand öffnet
const Wichteln = lazy(() => import("./Wichteln.jsx"));
const Winter = lazy(() => import("./Winter.jsx"));
import { createRoot } from "react-dom/client";
import { alt } from "../bruecke.jsx";
import { Tafel } from "./Tafel.jsx";
import { istNacht, istEmpfangDunkel } from "./Nacht.jsx";
import { textBearbeiten, wordLesen, sauber } from "./TextFeld.jsx";
import { webBearbeiten, programmBearbeiten, NEU_LADEN, useFensterMelden } from "./WebFeld.jsx";
import { aufbauLaden, aufbauSpeichern, aufbauOrdnen, dateiHochladen, dateiTyp, fehltTabelle, neueId,
  istInfoboardGeraet, infoboardGeraetSetzen, SEKUNDEN, verhaeltnisLesen, neuesTeil, TAFELN, tafelFarben,
  layoutsLaden, layoutSpeichern, layoutLoeschen, gleicherAufbau, ohneEffekte } from "./daten.js";
import { EFFEKTE } from "./Wetterhimmel.jsx";
import { kachelBearbeiten, inhaltBearbeiten, inhaltName } from "./Kachel.jsx";
import { umfrageWaehlen, lageTauschen } from "./UmfrageFeld.jsx";

// 0 = nicht von selbst blättern, die Seite wechselt nur beim Antippen
// (Wunsch Patrick 21. Oktober 2026).
const WECHSEL = [[0, "Nicht selber blättern"], [10, "alle 10 Sekunden"], [20, "alle 20 Sekunden"], [30, "alle 30 Sekunden"], [60, "jede Minute"], [120, "alle 2 Minuten"]];

// Sehen und gestalten dürfen das Infoboard seit 1.241.0 alle ausser Externen
// und dem Dienstkonto (Wunsch Patrick 28. Oktober 2026: „sollen alle
// bearbeiten können, ausser die Externen“); den Empfang weiter nur Admins.
export function infoboardSichtbar() {
  return !alt.istExtern() && alt.meineRolle() !== "dienst";
}

export default function Infoboard() { return <Gestalten mass={TAFELN.haupt} />; }

// Der Bildschirm am Empfang, quer, 1920 × 1080 (Wunsch Patrick 26. Oktober
// 2026: „einen neuen Bereich, um das Empfangsdisplay zu gestalten“). Gleich
// wie das Infoboard, nur eigene Zeile in der Tabelle und eigenes Gerät.
export function Empfang() { return <Gestalten mass={TAFELN.empfang} />; }

// Der Bildschirm im Pausenraum, quer, 1920 × 1080, mit Touch (Wunsch
// Patrick 30. Oktober 2026). Kopf wie das Infoboard, dazu antippbare
// Kacheln (Kachel.jsx); gestalten dürfen alle wie beim Infoboard.
export function Pausenraum() { return <Gestalten mass={TAFELN.pausenraum} />; }

function Gestalten({ mass }) {
  const admin = mass.id === "empfang" ? alt.istAdmin() : infoboardSichtbar();
  const [aufbau, setAufbau] = useState(null);
  const [fehler, setFehler] = useState("");
  const [gewaehlt, setGewaehlt] = useState(null);
  const [probe, setProbe] = useState("");     // Wetter-Effekt zum Ausprobieren, nur in der Gestaltung
  const [laedt, setLaedt] = useState("");
  const [geraet, setGeraet] = useState(() => istInfoboardGeraet(mass));
  const datei = useRef(null);
  // Wohin „Datei wählen“ die Datei legt: neues Teil oder dieses ersetzen
  const dateiZiel = useRef(null);
  const stand = useRef(null);
  stand.current = aufbau;

  useEffect(() => {
    aufbauLaden(mass.id).then((d) => setAufbau(d.aufbau), (e) => {
      setFehler(fehltTabelle(e) ? "Das Infoboard braucht noch die Datei infoboard.sql in Supabase." : alt.fehlertext(e));
      setAufbau(aufbauOrdnen(null));
    });
  }, [mass]);

  if (!aufbau) return <section className="karte"><p className="hinweis">{mass.name} wird geladen …</p></section>;

  // Immer vom neusten Stand aus ändern: mehrere Dateien auf einmal kommen
  // nacheinander an, jede soll die vorherigen behalten
  const aendern = async (machen) => {
    const vorher = stand.current;
    const neu = { ...vorher, frei: true, teile: machen(vorher.teile) };
    stand.current = neu;
    setAufbau(neu);
    try { await aufbauSpeichern(neu, mass.id); setFehler(""); }
    catch (e) {
      stand.current = vorher; setAufbau(vorher);
      alt.meldung("Nicht gespeichert: " + (fehltTabelle(e) ? "infoboard.sql fehlt in Supabase." : alt.fehlertext(e)), "fehler");
    }
  };
  // Farben nur im Aufbau, die Teile bleiben, wie sie sind
  const ganzSetzen = async (patch) => {
    const vorher = stand.current;
    const neu = { ...vorher, ...patch };
    stand.current = neu; setAufbau(neu);
    try { await aufbauSpeichern(neu, mass.id); }
    catch (e) { stand.current = vorher; setAufbau(vorher); alt.meldung("Nicht gespeichert: " + alt.fehlertext(e), "fehler"); }
  };
  // Ein gespeichertes Layout aktivieren: der ganze Bildschirm wird ersetzt
  const ganzErsetzen = async (neu) => {
    const vorher = stand.current;
    // Die Wetter-Effekte bleiben, wie sie sind, egal welches Layout kommt
    neu = { ...ohneEffekte(neu), ...(vorher.effekte ? { effekte: true } : {}) };
    stand.current = neu; setAufbau(neu); setGewaehlt(null);
    try { await aufbauSpeichern(neu, mass.id); return true; }
    catch (e) { stand.current = vorher; setAufbau(vorher); alt.meldung("Nicht aktiviert: " + alt.fehlertext(e), "fehler"); return false; }
  };
  const farbenSetzen = (farben) => ganzSetzen({ farben });
  const logoSetzen = (logo) => ganzSetzen({ logo });
  const teilAendern = (id, patch) => aendern((teile) => teile.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  const wahl = aufbau.teile.find((t) => t.id === gewaehlt) || null;

  // Dateien auf die Tafel legen: über „Datei hinzufügen …“ oder vom
  // Computer an die gewünschte Stelle gezogen. Ersetzt ein Teil seine
  // Datei, bleiben Platz und Breite, die Höhe passt sich dem Inhalt an.
  const dateienAblegen = async (dateien, mitte, ersetzen) => {
    for (const d of dateien) {
      const typ = dateiTyp(d.name, d.type);
      if (!typ) { alt.meldung("Nur PDF, Bilder, Videos, Excel oder Word (.docx).", "warn"); continue; }
      setLaedt(d.name);
      try {
        let feld;
        if (typ === "word") feld = { art: "text", html: sauber(await wordLesen(d)) };
        else {
          const [neu, v] = await Promise.all([dateiHochladen(d), verhaeltnisLesen(d, typ)]);
          feld = { art: "datei", datei: neu, sekunden: ersetzen ? ersetzen.sekunden ?? SEKUNDEN : SEKUNDEN, verhaeltnis: v };
        }
        const v = feld.verhaeltnis || Math.SQRT2;
        delete feld.verhaeltnis;
        const id = neueId();
        if (ersetzen) {
          await aendern((teile) => teile.map((t) => (t.id === ersetzen.id
            ? { ...feld, id, x: t.x, y: t.y, w: t.w, h: Math.round(t.w * v), drehung: t.drehung } : t)));
          ersetzen = null;
        } else {
          const t = neuesTeil({ ...feld, id }, v, mitte, mass);
          await aendern((teile) => [...teile, t]);
          // Mehrere Dateien auf einmal: leicht versetzt, nicht genau übereinander
          if (mitte) mitte = { x: mitte.x + 40, y: mitte.y + 40 };
        }
        setGewaehlt(id);
      } catch (f) { alt.meldung("Hochladen ging nicht: " + alt.fehlertext(f), "fehler"); }
      finally { setLaedt(""); }
    }
  };

  const dateiGewaehlt = (e) => {
    const d = Array.from(e.target.files || []);
    e.target.value = "";
    if (d.length) dateienAblegen(d, null, dateiZiel.current);
  };
  const dateiWaehlen = (ersetzen) => { dateiZiel.current = ersetzen || null; datei.current && datei.current.click(); };

  // Text wie in Word (Wunsch Patrick 20. Oktober 2026). Neu ein A4 in der Mitte.
  // Text ohne Hintergrund (Wunsch Patrick 26. Oktober 2026): frei auf der
  // Tafel, ohne weisses Blatt, zuerst breit und flach wie eine Zeile
  const textOeffnen = async (t, ohneGrund) => {
    const frei = t ? !!t.ohneGrund : !!ohneGrund;
    const v = t ? t.h / t.w : frei ? 0.25 : Math.SQRT2;
    const format = v < 1 ? "a3" : "a4";
    const html = await textBearbeiten({ html: t && t.art === "text" ? t.html : "", format,
      seitenVerhaeltnis: v, titel: t ? "Text bearbeiten" : "Neuer Text", ohneGrund: frei, grund: tafelFarben(mass, aufbau).grund });
    if (html == null) return;
    if (t && t.art === "text") { await teilAendern(t.id, { html }); return; }
    const neu = neuesTeil({ id: neueId(), art: "text", html, ...(frei ? { ohneGrund: true } : {}) }, v, null, mass);
    await aendern((teile) => [...teile, neu]);
    setGewaehlt(neu.id);
  };

  // Webseite als Teil (Wunsch Patrick 29. Oktober 2026), zuerst quer
  const webOeffnen = async (t) => {
    const feld = await webBearbeiten(t);
    if (!feld) return;
    if (t) { await teilAendern(t.id, feld); return; }
    const neu = neuesTeil({ id: neueId(), art: "web", ...feld }, 0.75, null, mass);
    await aendern((teile) => [...teile, neu]);
    setGewaehlt(neu.id);
  };

  // Programmfenster am PC, z. B. BlueStacks mit Tapo (Wunsch Patrick 29. Oktober 2026), zuerst 16:9
  const programmOeffnen = async (t) => {
    const feld = await programmBearbeiten(t);
    if (!feld) return;
    if (t) { await teilAendern(t.id, feld); return; }
    const neu = neuesTeil({ id: neueId(), art: "programm", ...feld }, 9 / 16, null, mass);
    await aendern((teile) => [...teile, neu]);
    setGewaehlt(neu.id);
  };

  // Umfrage mit QR-Code (seit 1.762.0, Wunsch Patrick 24. November 2026),
  // quer (Frage und QR-Code nebeneinander) oder seit 1.765.0 im Hochformat
  const umfrageOeffnen = async (t) => {
    const feld = await umfrageWaehlen();
    if (!feld) return;
    if (t) { await teilAendern(t.id, feld); return; }
    const lage = await alt.auswahlDialog("Wie soll die Umfrage stehen?",
      [{ wert: "quer", text: "Quer" }, { wert: "hoch", text: "Hochformat" }]);
    if (!lage) return;
    const neu = neuesTeil({ id: neueId(), art: "umfrage", ...feld }, lage === "hoch" ? 1.45 : 0.5, null, mass);
    await aendern((teile) => [...teile, neu]);
    setGewaehlt(neu.id);
  };

  // Antippbare Kachel (nur Pausenraum), zuerst klein und fast quadratisch
  const kachelOeffnen = async (t) => {
    const feld = await kachelBearbeiten(t);
    if (!feld) return;
    if (t) { await teilAendern(t.id, feld); return; }
    const neu = { ...neuesTeil({ id: neueId(), art: "kachel", ...feld }, 0.7, null, mass), w: 320, h: 230 };
    neu.x = Math.round((mass.breite - neu.w) / 2); neu.y = Math.round(mass.kopf + (mass.hoehe - mass.kopf - neu.h) / 2);
    await aendern((teile) => [...teile, neu]);
    setGewaehlt(neu.id);
  };
  const kachelInhalt = async (t, art) => {
    setLaedt(art === "datei" ? "Datei" : "");
    try {
      const inhalt = await inhaltBearbeiten(art, t.inhalt);
      if (inhalt) await teilAendern(t.id, { inhalt });
    } finally { setLaedt(""); }
  };

  const entfernen = async () => {
    if (!wahl) return;
    const ok = await alt.nachfragen({ titel: "Vom " + mass.name + " entfernen?",
      text: wahl.art === "skizze" ? "Die Zeichenfläche und alles darauf verschwindet vom Infoboard."
        : wahl.art === "text" ? "Der Text verschwindet vom Infoboard."
        : wahl.art === "web" ? "Die Webseite verschwindet vom Infoboard."
        : wahl.art === "programm" ? "Das Programmfenster verschwindet vom Infoboard."
        : wahl.art === "umfrage" ? "Die Umfrage verschwindet vom " + mass.name + ". Sie selbst bleibt bestehen."
        : wahl.art === "kachel" ? "Die Kachel verschwindet vom " + mass.name + ". Die Datei bleibt in der Ablage."
        : "Die Datei verschwindet vom Infoboard.", bestaetigen: "Entfernen", gefahr: true });
    if (!ok) return;
    if (wahl.art === "skizze") {
      alt.db.from("infoboard_skizzen").delete().eq("bereich", wahl.id).then(() => {}, () => {});
    }
    await aendern((teile) => teile.filter((t) => t.id !== wahl.id));
    setGewaehlt(null);
  };

  // Reihenfolge: was hinten in der Liste steht, liegt oben
  const ebene = (nachVorne) => wahl && aendern((teile) => {
    const rest = teile.filter((t) => t.id !== wahl.id);
    return nachVorne ? [...rest, wahl] : [wahl, ...rest];
  });

  // Ein Gerät ist höchstens ein Bildschirm
  const geraetUmschalten = (an) => {
    if (an) for (const t of Object.values(TAFELN)) infoboardGeraetSetzen(false, t);
    infoboardGeraetSetzen(an, mass); setGeraet(an);
  };

  const inhaltText = (f) => f.art === "skizze" ? "Zeichenfläche" : f.art === "text" ? "Text"
    : f.art === "web" ? "Webseite: " + (f.adresse || "")
    : f.art === "programm" ? "Programmfenster: " + (f.titel || "")
    : f.art === "kachel" ? "Kachel: " + (f.titel || "")
    : f.art === "umfrage" ? "Umfrage: " + (f.titel || "")
    : f.art === "datei" && f.datei ? ({ pdf: "PDF", bild: "Bild", video: "Video", excel: "Excel" }[f.datei.typ] || "Datei") + ": " + (f.datei.name || "")
    : "Leer";

  return (
    <section className={"karte ib-gestalten ib-gestalten--" + mass.id}>
      <div className="ib-gestalten__kopf">
        <h2>{mass.name}</h2>
        {mass.breite > mass.hoehe && <span className="klein">Bildschirm quer, genau 1920 × 1080 Punkte{mass.touch ? ", mit Touch" : ""}</span>}
        <button type="button" className="knopf" data-ib="anzeige" onClick={() => infoboardOeffnen(true, mass)}>
          Anzeige öffnen</button>
      </div>
      {fehler && <p className="hinweis">{fehler}</p>}
      <div className="ib-gestalten__teile">
        <div className="ib-gestalten__vorschau">
          <Tafel mass={mass} aufbau={aufbau} bearbeiten={admin} gewaehlt={gewaehlt} waehlen={setGewaehlt} effektProbe={probe || null}
            teilAendern={admin ? teilAendern : null} logoSetzen={admin ? logoSetzen : null}
            ablegen={admin && !laedt ? (dateien, punkt) => dateienAblegen(dateien, punkt, null) : null}
            doppelt={admin ? (id) => { const t = aufbau.teile.find((x) => x.id === id); if (t && t.art === "text") textOeffnen(t); if (t && t.art === "web") webOeffnen(t); if (t && t.art === "programm") programmOeffnen(t); if (t && t.art === "kachel") kachelOeffnen(t); if (t && t.art === "umfrage") umfrageOeffnen(t); } : null} />
        </div>
        <div className="ib-gestalten__seite">
          {admin && <>
            <div className="ib-wahl__knoepfe">
              {mass.touch &&
                <button type="button" className="knopf knopf--haupt" data-ib="neu-kachel" onClick={() => kachelOeffnen(null)}>
                  Kachel zum Antippen …</button>}
              <button type="button" className={"knopf" + (mass.touch ? "" : " knopf--haupt")} data-ib="neu-datei" disabled={!!laedt}
                onClick={() => dateiWaehlen(null)}>{laedt ? "Lädt " + laedt + " …" : "Datei hinzufügen …"}</button>
              <button type="button" className="knopf" data-ib="neu-text" onClick={() => textOeffnen(null, false)}>
                Text hinzufügen</button>
              <button type="button" className="knopf" data-ib="neu-text-frei" onClick={() => textOeffnen(null, true)}>
                Text ohne Hintergrund</button>
              <button type="button" className="knopf" data-ib="neu-web" onClick={() => webOeffnen(null)}>
                Webseite hinzufügen</button>
              <button type="button" className="knopf" data-ib="neu-umfrage" onClick={() => umfrageOeffnen(null)}>
                Umfrage mit QR-Code</button>
              {mass.id === "haupt" &&
                <button type="button" className="knopf" data-ib="neu-programm" onClick={() => programmOeffnen(null)}>
                  Programmfenster (Kamera) …</button>}
            </div>
            <input ref={datei} type="file" hidden multiple onChange={dateiGewaehlt}
              accept="application/pdf,image/*,video/*,.xlsx,.xlsm,.xls,.ods,.docx" />
            {mass.ruhig && <Layouts mass={mass} aufbau={aufbau} aktivieren={ganzErsetzen} />}
            {(mass.ruhig || mass.hell) && <Farben mass={mass} aufbau={aufbau} setzen={farbenSetzen} />}
            {(mass.ruhig || mass.hell) && <LogoWahl lage={aufbau.logo} setzen={logoSetzen} />}
            {mass.ruhig &&
              <div className="ib-effekte">
                <label className="ib-geraet">
                  <input type="checkbox" checked={!!aufbau.effekte} data-ib="effekte"
                    onChange={(e) => ganzSetzen({ effekte: e.target.checked || undefined })} />
                  <span>Wetter-Effekte<small>Je nach Wetter und Jahreszeit fällt Schnee, Regen, Laub oder Blüten,
                    bei Sonne leuchtet es sanft. Gilt für jedes Layout.</small></span>
                </label>
                <label className="feld">Zum Ausprobieren (nur hier, nicht am Bildschirm)
                  <select value={probe} data-ib="effekt-probe" onChange={(e) => setProbe(e.target.value)}>
                    {EFFEKTE.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
                  </select></label>
              </div>}
            {!wahl && <p className="klein">Dateien vom Computer einfach auf die Tafel ziehen, dorthin, wo sie hin sollen,
              oder kopieren und mit Strg + V einfügen (kommt dorthin, wo die Maus auf der Tafel steht).
              Antippen wählt ein Teil: ziehen verschiebt es, die Ecke unten rechts ändert die Grösse,
              der runde Griff oben dreht es.</p>}
            {wahl &&
              <div className="ib-wahl" data-ibwahl={wahl.id}>
                <h3>{inhaltText(wahl)}</h3>
                <p className="klein ib-wahl__mass">{Math.round(wahl.w)} × {Math.round(wahl.h)} Punkte
                  {wahl.drehung ? " · gedreht um " + wahl.drehung + "°" : ""}</p>
                <div className="ib-wahl__knoepfe">
                  {wahl.art === "text"
                    ? <button type="button" className="knopf" data-ib="text" onClick={() => textOeffnen(wahl)}>Text bearbeiten</button>
                    : wahl.art === "web"
                    ? <button type="button" className="knopf" data-ib="web" onClick={() => webOeffnen(wahl)}>Webseite ändern</button>
                    : wahl.art === "programm"
                    ? <button type="button" className="knopf" data-ib="programm" onClick={() => programmOeffnen(wahl)}>Programmfenster ändern</button>
                    : wahl.art === "umfrage"
                    ? <>
                        <button type="button" className="knopf" data-ib="umfrage" onClick={() => umfrageOeffnen(wahl)}>Andere Umfrage …</button>
                        <button type="button" className="knopf knopf--still" data-ib="umfrage-lage"
                          onClick={() => teilAendern(wahl.id, lageTauschen(wahl, mass))}>
                          {wahl.w > wahl.h ? "Hochformat" : "Quer"}</button>
                      </>
                    : wahl.art === "kachel"
                    ? <button type="button" className="knopf" data-ib="kachel" onClick={() => kachelOeffnen(wahl)}>Titel und Farbe …</button>
                    : wahl.art === "datei" &&
                      <button type="button" className="knopf" data-ib="datei" disabled={!!laedt}
                        onClick={() => dateiWaehlen(wahl)}>Andere Datei …</button>}
                  {wahl.drehung ? <button type="button" className="knopf knopf--still" data-ib="gerade"
                    onClick={() => teilAendern(wahl.id, { drehung: 0 })}>Gerade stellen</button> : null}
                  <button type="button" className="knopf knopf--still" data-ib="vorne" onClick={() => ebene(true)}>Nach vorne</button>
                  <button type="button" className="knopf knopf--still" data-ib="hinten" onClick={() => ebene(false)}>Nach hinten</button>
                  <button type="button" className="knopf knopf--gefahr" data-ib="leeren" onClick={entfernen}>Entfernen</button>
                </div>
                {wahl.art === "kachel" &&
                  <div className="ib-kachelwahl">
                    <p className="klein" data-ib="kachel-inhalt">Beim Antippen: {inhaltName(wahl.inhalt)}</p>
                    <div className="ib-wahl__knoepfe">
                      <button type="button" className="knopf knopf--still" data-ib="kachel-datei" disabled={!!laedt}
                        onClick={() => kachelInhalt(wahl, "datei")}>Datei …</button>
                      <button type="button" className="knopf knopf--still" data-ib="kachel-web"
                        onClick={() => kachelInhalt(wahl, "web")}>Webseite …</button>
                      <button type="button" className="knopf knopf--still" data-ib="kachel-text"
                        onClick={() => kachelInhalt(wahl, "text")}>Text …</button>
                      <button type="button" className="knopf knopf--still" data-ib="kachel-spiel"
                        onClick={() => kachelInhalt(wahl, "spiel")}>Spiel …</button>
                      <button type="button" className="knopf knopf--still" data-ib="kachel-eier"
                        onClick={() => kachelInhalt(wahl, "eier")}>Eierzähler</button>
                      <button type="button" className="knopf knopf--still" data-ib="kachel-menu"
                        onClick={() => kachelInhalt(wahl, "menu")}>Menüplan</button>
                    </div>
                  </div>}
                {wahl.art === "text" &&
                  <label className="ib-geraet">
                    <input type="checkbox" checked={!!wahl.ohneGrund} data-ib="ohne-grund"
                      onChange={(e) => teilAendern(wahl.id, { ohneGrund: e.target.checked })} />
                    <span>Ohne Hintergrund<small>Nur der Text, ohne weisses Blatt und ohne Rand. Breite und Höhe
                      lassen sich an der Ecke frei ziehen, die Schrift richtet sich nach der Breite.</small></span>
                  </label>}
                {wahl.art === "web" &&
                  <label className="feld">Neu laden
                    <select value={wahl.neuLaden || 0} data-ib="neu-laden"
                      onChange={(e) => teilAendern(wahl.id, { neuLaden: Number(e.target.value) })}>
                      {NEU_LADEN.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
                    </select></label>}
                {wahl.art === "web" && mass.id === "haupt" &&
                  <label className="ib-geraet">
                    <input type="checkbox" checked={!!wahl.amPc} data-ib="am-pc"
                      onChange={(e) => teilAendern(wahl.id, { amPc: e.target.checked || undefined })} />
                    <span>Als echtes Chrome-Fenster am Infoboard-PC<small>Für Seiten, die sich nicht einbetten lassen
                      oder eine Anmeldung brauchen. Das Programm infoboard-fenster am PC legt ein Chrome-Fenster genau
                      über dieses Feld. Drehen geht dann nicht.</small></span>
                  </label>}
                {wahl.art === "web" && wahl.gesperrt && !wahl.amPc &&
                  <p className="hinweis" data-ib="web-gesperrt">Diese Seite lässt sich nicht einbetten ({wahl.gesperrt}).
                    Am Bildschirm steht darum nur ein Hinweis{mass.id === "haupt" ? ", ausser mit dem Häkchen oben" : ""}.</p>}
                <Drehung key={wahl.id} wert={wahl.drehung || 0} setzen={(g) => teilAendern(wahl.id, { drehung: g })} />
                {wahl.art === "datei" && wahl.datei && (wahl.datei.typ === "pdf" || wahl.datei.typ === "excel") &&
                  <label className="feld">Mehrere Seiten wechseln
                    <select value={wahl.sekunden ?? SEKUNDEN} data-ib="sekunden"
                      onChange={(e) => teilAendern(wahl.id, { sekunden: Number(e.target.value) })}>
                      {WECHSEL.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
                    </select></label>}
                <p className="klein">PDF, Bild, Video oder Excel. PDF und Excel zeigen die ganze Seite wie ausgedruckt;
                  antippen am Bildschirm zeigt die nächste. Eine Word-Datei wird zu Text, den man danach noch ändern kann.
                  Doppelklick auf einen Text öffnet ihn.</p>
              </div>}
          </>}
          <label className="ib-geraet">
            <input type="checkbox" checked={geraet} data-ib="geraet" onChange={(e) => geraetUmschalten(e.target.checked)} />
            <span>{mass.id === "empfang" ? "Dieses Gerät ist der Bildschirm am Empfang"
              : mass.id === "pausenraum" ? "Dieses Gerät ist der Bildschirm im Pausenraum" : "Dieses Gerät ist der Infoboard-Bildschirm"}<small>Nach dem Anmelden und nach jedem Neuladen geht die Anzeige
              von selbst über den ganzen Bildschirm auf.</small></span>
          </label>
        </div>
      </div>
    </section>
  );
}

// Gespeicherte Layouts am Empfang (Wunsch Patrick 27. Oktober 2026):
// „Speichern“ legt den ganzen Bildschirm mit allem Inhalt (Dateien, Texte,
// Farben, Logo) unter einem Namen ab, „Aktivieren“ holt ihn zurück auf den
// Bildschirm. Was gerade auf dem Bildschirm ist, ist markiert.
function Layouts({ mass, aufbau, aktivieren }) {
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const laden = () => layoutsLaden(mass.id).then((l) => { setListe(l); setFehler(""); },
    (e) => { setListe([]); setFehler(alt.fehlertext(e)); });
  useEffect(() => { laden(); }, [mass]);
  const aktiv = (liste || []).find((l) => gleicherAufbau(l.layout, aufbau));

  const speichern = async () => {
    const w = await alt.dialogFelder({ titel: "Layout speichern",
      text: "Alles, was jetzt auf dem Bildschirm am " + mass.name + " ist, mit Dateien, Texten, Farben und Logo.",
      felder: [{ name: "name", label: "Name", pflicht: true, hinweis: "Zum Beispiel „Besuch Kunde“ oder „Weihnachten“." }],
      bestaetigen: "Speichern" });
    if (!w) return;
    const name = String(w.name || "").trim();
    if (!name) return;
    const gleich = (liste || []).find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (gleich && !(await alt.nachfragen({ titel: "„" + gleich.name + "“ ersetzen?",
      text: "Unter diesem Namen ist schon ein Layout gespeichert. Es wird durch den jetzigen Bildschirm ersetzt.",
      bestaetigen: "Ersetzen" }))) return;
    try { await layoutSpeichern(mass.id, name, aufbau, gleich && gleich.id); alt.meldung("Layout „" + name + "“ gespeichert.", "gut"); laden(); }
    catch (e) { alt.meldung("Nicht gespeichert: " + alt.fehlertext(e), "fehler"); }
  };

  const holen = async (l) => {
    const ok = await alt.nachfragen({ titel: "„" + l.name + "“ aktivieren?",
      text: aktiv ? "Der Bildschirm zeigt danach dieses Layout. „" + aktiv.name + "“ bleibt gespeichert."
        : "Der Bildschirm zeigt danach dieses Layout. Was jetzt drauf ist, ist nicht als Layout gespeichert und geht verloren. Vorher mit „Jetzt speichern …“ ablegen, wenn es bleiben soll.",
      bestaetigen: "Aktivieren" });
    if (ok && (await aktivieren(l.layout))) alt.meldung("„" + l.name + "“ ist jetzt auf dem Bildschirm.", "gut");
  };

  const weg = async (l) => {
    const ok = await alt.nachfragen({ titel: "Layout „" + l.name + "“ löschen?",
      text: "Der Bildschirm bleibt, wie er ist. Nur das gespeicherte Layout ist danach weg.", bestaetigen: "Löschen", gefahr: true });
    if (!ok) return;
    try { await layoutLoeschen(l.id); laden(); } catch (e) { alt.meldung("Nicht gelöscht: " + alt.fehlertext(e), "fehler"); }
  };

  return (
    <div className="ib-layouts" data-ib="layouts">
      <div className="ib-layouts__kopf">
        <h3>Layouts</h3>
        <button type="button" className="knopf" data-ib="layout-speichern" onClick={speichern}>Jetzt speichern …</button>
      </div>
      {fehler && <p className="hinweis">{fehler}</p>}
      {liste && !liste.length && !fehler && <p className="klein">Noch keine Layouts gespeichert. „Jetzt speichern …“ legt den
        ganzen Bildschirm mit allem Inhalt unter einem Namen ab, später holt „Aktivieren“ ihn wieder.</p>}
      {liste && liste.map((l) => (
        <div key={l.id} className={"ib-layout" + (aktiv === l ? " ib-layout--aktiv" : "")} data-iblayout={l.name}>
          <span className="ib-layout__name">{l.name}{aktiv === l && <small> · ist auf dem Bildschirm</small>}</span>
          {aktiv !== l && <button type="button" className="knopf knopf--still" data-ib="layout-aktivieren" onClick={() => holen(l)}>Aktivieren</button>}
          <button type="button" className="knopf knopf--still knopf--gefahr" data-ib="layout-loeschen" title="Layout löschen"
            onClick={() => weg(l)}>Löschen</button>
        </div>))}
    </div>
  );
}

// Farben von Kopf und Hintergrund am Empfang (Wunsch Patrick 26. Oktober
// 2026: „ich möchte es einstellen können“). Der Farbwähler meldet beim
// Ziehen laufend, darum zeigt die Tafel sofort und gespeichert wird kurz
// nach dem letzten Zug.
function Farben({ mass, aufbau, setzen }) {
  const jetzt = tafelFarben(mass, aufbau);
  const uhr = useRef(null);
  useEffect(() => () => clearTimeout(uhr.current), []);
  const neu = (patch, sofort) => {
    const f = { ...jetzt, ...patch };
    document.querySelectorAll(".ib-gestalten--" + mass.id + " .ib-blatt").forEach((b) => {
      b.style.background = f.grund;
      const k = b.querySelector(".ek"); if (k) k.style.background = f.kopf;
    });
    clearTimeout(uhr.current);
    uhr.current = setTimeout(() => setzen(f), sofort ? 0 : 400);
  };
  const vorgabe = !aufbau.farben;
  return (
    <div className="ib-farben">
      <label className="ib-farbe">Kopf
        <input type="color" value={jetzt.kopf} data-ib="farbe-kopf" onChange={(e) => neu({ kopf: e.target.value })} /></label>
      <label className="ib-farbe">Hintergrund
        <input type="color" value={jetzt.grund} data-ib="farbe-grund" onChange={(e) => neu({ grund: e.target.value })} /></label>
      <button type="button" className="knopf knopf--still" data-ib="farben-tauschen"
        onClick={() => neu({ kopf: jetzt.grund, grund: jetzt.kopf }, true)}>Tauschen</button>
      {!vorgabe && <button type="button" className="knopf knopf--still" data-ib="farben-vorgabe"
        onClick={() => { clearTimeout(uhr.current); setzen(null); }}>Wie am Anfang</button>}
    </div>
  );
}

// Logo am Empfang: ziehen verschiebt es auf der Tafel, hier die Grösse
// (Wunsch Patrick 26. Oktober 2026: „kann ich es auch zoomen?“).
// Gespeichert kurz nach dem letzten Zug wie die Drehung.
function LogoWahl({ lage, setzen }) {
  const s0 = Math.round(((lage && lage.s) || 1) * 100);
  const [g, setG] = useState(s0);
  const uhr = useRef(null);
  useEffect(() => { setG(s0); }, [s0]);
  useEffect(() => () => clearTimeout(uhr.current), []);
  const neu = (x) => {
    setG(x);
    clearTimeout(uhr.current);
    uhr.current = setTimeout(() => setzen({ ...(lage || {}), s: logoGroesse(x / 100) }), 300);
  };
  return (
    <div className="ib-logowahl">
      <label className="feld ib-drehung">Grösse des Logos: {g} %
        <input type="range" min="30" max="250" step="1" value={g} data-ib="logo-groesse"
          onChange={(e) => neu(Number(e.target.value))} /></label>
      <p className="klein">Das Logo im Kopf mit der Maus an eine andere Stelle ziehen, das Mausrad darauf
        macht es grösser oder kleiner.</p>
      {lage && <button type="button" className="knopf knopf--still" data-ib="logo-zurueck"
        onClick={() => { clearTimeout(uhr.current); setzen(null); }}>Logo wie am Anfang</button>}
    </div>
  );
}

// Drehen auch mit einem Schieber: der runde Griff kann beim Rand der
// Tafel ausserhalb liegen. Gespeichert wird kurz nach dem letzten Zug.
function Drehung({ wert, setzen }) {
  const [g, setG] = useState(wert > 180 ? wert - 360 : wert);
  const uhr = useRef(null);
  useEffect(() => { setG(wert > 180 ? wert - 360 : wert); }, [wert]);
  useEffect(() => () => clearTimeout(uhr.current), []);
  const neu = (x) => {
    setG(x);
    clearTimeout(uhr.current);
    uhr.current = setTimeout(() => setzen(((x % 360) + 360) % 360), 400);
  };
  return (
    <label className="feld ib-drehung">Drehung: {g}°
      <input type="range" min="-180" max="180" step="1" value={g} data-ib="drehung"
        onChange={(e) => neu(Number(e.target.value))} />
    </label>
  );
}

// ---------- Anzeige über den ganzen Bildschirm ----------
let offen = null;

export function infoboardOeffnen(vonHand, mass = TAFELN.haupt, { beimZu } = {}) {
  if (offen) return;
  const huelle = document.createElement("div");
  huelle.className = "ib-voll ib-voll--" + mass.id;
  huelle.id = "infoboard";
  document.body.appendChild(huelle);
  document.body.classList.add("ib-offen");
  const wurzel = createRoot(huelle);
  offen = { huelle, wurzel, vonSelbst: !vonHand, beimZu };
  // Nur der echte Bildschirm meldet die Lage der Chrome-Fenster (WebFeld.jsx),
  // nicht wer am eigenen PC mal „Anzeige öffnen“ drückt
  wurzel.render(<Anzeige huelle={huelle} mass={mass} melden={!vonHand || istInfoboardGeraet(mass)} />);
  // Vollbild erlaubt der Browser nur nach einem Tipp oder Klick. Beim Start
  // von selbst (Konto Infoboard, Bildschirm-Gerät) holt darum der erste
  // Tipp, Klick oder Tastendruck irgendwo das Vollbild nach, damit Adress-
  // leiste und Bildlaufleiste verschwinden wie bei „Anzeige öffnen“
  // (Wunsch Patrick 21. Oktober 2026). Klappt es schon ohne, umso besser.
  vollbild(huelle);
  if (!vonHand) {
    const nachholen = () => { if (offen && offen.huelle === huelle) vollbild(huelle); };
    for (const art of ["pointerdown", "keydown", "touchend"]) document.addEventListener(art, nachholen, true);
    offen.weg = () => { for (const art of ["pointerdown", "keydown", "touchend"]) document.removeEventListener(art, nachholen, true); };
  }
}

// Neuladen beendet das Vollbild, und von selbst darf die Seite es ohne
// Tipp nicht wieder holen: dann steht die Browserleiste oben (Patrick
// 7. November 2026: „beim Display Empfang fällt der Bildschirm ständig aus
// dem Vollbildmodus“; jede neue Fassung und das stündliche Neuladen taten
// das). Darum lädt ein Bildschirm im Vollbild nur in seiner Ruhezeit neu:
// Empfang abends und nachts (schwarz), Infoboard und Pausenraum nachts.
// Ohne Vollbild (oder im Kiosk-Modus des Browsers) wie bisher sofort.
//
// Seit 1.453.6 (Patrick 9. November 2026: „die Leiste kommt immer wieder“,
// Samsung-Bildschirm mit Fernbedienung): Dessen Browser meldet das Vollbild
// nur mit Vorsilbe (webkit…), darum lud er tagsüber trotzdem neu. Jetzt
// zählen beide Meldungen, und ein Bildschirm, der von selbst aufging (das
// Gerät an der Wand), wartet auch ohne gemeldetes Vollbild bis zur
// Ruhezeit. Nur wenn das Browserfenster schon den ganzen Bildschirm
// füllt (Kiosk-Modus), lädt er sofort neu, dort bleibt ja keine Leiste.
function imVollbild() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement || document.webkitIsFullScreen);
}

function kioskFenster() {
  const s = window.screen || {};
  return !imVollbild() && s.height > 0 && window.innerHeight >= s.height - 2 && window.innerWidth >= s.width - 2;
}

export function bildschirmDarfNeuLaden(d = new Date()) {
  if (!offen) return true;
  // Mitten im Spiel nie neu laden, sonst fliegt man hinaus (27. November 2026)
  if (document.querySelector("[data-spiel-offen]")) return false;
  if (!imVollbild() && (!offen.vonSelbst || kioskFenster())) return true;
  const empfang = offen.huelle.classList.contains("ib-voll--empfang");
  return empfang ? istEmpfangDunkel(d) : istNacht(d);
}

function vollbild(el) {
  try {
    if (imVollbild()) return;
    const f = el.requestFullscreen || el.webkitRequestFullscreen;
    const p = f && f.call(el);
    if (p && p.catch) p.catch(() => {});
  } catch (e) { /* ohne Tipp verweigert, der nächste Tipp versucht es wieder */ }
}

export function infoboardSchliessen() {
  if (!offen) return;
  const { huelle, wurzel, weg, beimZu } = offen;
  offen = null;
  if (weg) weg();
  try { if (imVollbild()) (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); } catch (f) { /* egal */ }
  wurzel.unmount();
  huelle.remove();
  document.body.classList.remove("ib-offen");
  if (beimZu) beimZu();
}

const NACHSEHEN_MS = 30000;
// Wird ein Bildschirm benutzt (Tipp, Klick, Taste, Mausrad), egal wann,
// bleibt er bis 15 Minuten nach der letzten Benutzung wach, erst dann
// kommt der Nachtmodus wieder (Wunsch Patrick 1. November 2026: „wenn
// irgendein Bildschirm gebraucht wird, egal wann, soll es nicht in den
// Nachtmodus gehen, erst dann wieder nach etwa 15 Minuten“)
const WACH_MS = 15 * 60000;

// Zeigt, wie fein der Browser des Bildschirms zeichnet: meldet er bei
// einem 4K-Bildschirm nur 1080 Punkte mit Faktor 1, vergrössert das
// Display selbst und die App kann nicht schärfer werden
function aufloesungText() {
  const f = window.devicePixelRatio || 1;
  const s = window.screen || {};
  return "Browser " + window.innerWidth + " × " + window.innerHeight + ", Faktor " +
    Math.round(f * 100) / 100 + " = " + Math.round(window.innerWidth * f) + " × " +
    Math.round(window.innerHeight * f) + " Pixel · Bildschirm " + (s.width || "?") + " × " + (s.height || "?");
}

function Anzeige({ huelle, mass, melden }) {
  const [aufbau, setAufbau] = useState(null);
  // Rand um die Tafel in derselben Farbe wie ihr Hintergrund
  useEffect(() => { if (mass.ruhig || mass.hell) huelle.style.background = tafelFarben(mass, aufbau).grund; }, [aufbau, mass, huelle]);
  const [fehler, setFehler] = useState("");
  const [zu, setZu] = useState(false);
  const stand = useRef("");
  // Bildschirmschoner (Nacht.jsx): nachts und sonntags unter dem Kopf
  // Hühner statt Dokumente. Jede Benutzung holt sie für 15 Minuten.
  const [nacht, setNacht] = useState(istNacht);
  // Empfang abends und nachts ganz schwarz, Benutzung zeigt ihn 15 Minuten
  const istEmpfang = mass.id === "empfang";
  const [dunkel, setDunkel] = useState(() => istEmpfang && istEmpfangDunkel());
  const [wachBis, setWachBis] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      setNacht(istNacht());
      setDunkel(istEmpfang && istEmpfangDunkel());
      setWachBis((w) => (w && Date.now() > w ? 0 : w));
    }, 15000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let zuletzt = 0;
    const benutzt = () => {
      const jetzt = Date.now();
      // Höchstens alle paar Sekunden neu setzen, damit die Tafel nicht bei jedem Tipp neu zeichnet
      if (jetzt - zuletzt < 5000) return;
      zuletzt = jetzt;
      setWachBis(jetzt + WACH_MS);
    };
    const arten = ["pointerdown", "keydown", "wheel", "touchstart"];
    arten.forEach((a) => window.addEventListener(a, benutzt, { capture: true, passive: true }));
    return () => arten.forEach((a) => window.removeEventListener(a, benutzt, { capture: true }));
  }, []);
  // Ein offenes Spiel im Pausenraum hält den Bildschirmschoner fern,
  // auch wenn man länger überlegt (gross ist erst weiter unten bekannt)
  const [spielOffen, setSpielOffen] = useState(false);
  const schoner = nacht && !wachBis && !spielOffen;
  const schwarz = dunkel && !wachBis;

  useEffect(() => {
    let gueltig = true;
    const holen = () => aufbauLaden(mass.id).then((d) => {
      if (!gueltig) return;
      setFehler("");
      if (d.stand !== stand.current || !stand.current) { stand.current = d.stand; setAufbau(d.aufbau); }
    }, (e) => {
      if (!gueltig) return;
      setFehler(fehltTabelle(e) ? "infoboard.sql fehlt in Supabase." : alt.fehlertext(e));
      setAufbau((a) => a || aufbauOrdnen(null));
    });
    holen();
    // Was jemand in der App ändert, kommt so von selbst auf den Bildschirm
    const t = setInterval(() => { if (!document.hidden) holen(); }, NACHSEHEN_MS);
    return () => { gueltig = false; clearInterval(t); };
  }, []);

  // Escape schliesst, solange kein Fenster offen ist
  useEffect(() => {
    const taste = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".dialog-huelle, .pad-skizze-gross, .wi-huelle")) return;
      // Vor allen anderen, sonst fragt Escape darunter „Abmelden?“
      e.preventDefault(); e.stopPropagation();
      infoboardSchliessen();
    };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, []);

  // Ein Tipp auf den Kopf zeigt kurz den Knopf zum Schliessen; ein
  // fester Knopf würde am Bildschirm im Gang zu oft gedrückt
  useEffect(() => {
    if (!zu) return;
    const t = setTimeout(() => setZu(false), 6000);
    return () => clearTimeout(t);
  }, [zu]);

  // Kachel im Pausenraum gross offen (Kachel.jsx)
  const [gross, setGross] = useState(null);
  const grossZu = useCallback(() => setGross(null), []);
  useEffect(() => { setSpielOffen(!!(gross && (gross.inhalt || {}).art === "spiel")); }, [gross]);
  useEffect(() => { if (schoner) setGross(null); }, [schoner]);
  // Im Pausenraum tippen alle auf den Bildschirm: dort zeigt erst ein
  // langer Druck (3 Sekunden) auf den Kopf „Schliessen“, damit niemand
  // aus Versehen in die App dahinter kommt
  const halten = useRef(null);
  const loslassen = () => { clearTimeout(halten.current); halten.current = null; };
  useEffect(() => loslassen, []);

  // Wichteln (Wunsch Patrick 14. Dezember 2026): im Dezember ein Knopf in
  // der Mitte des Pausenraums, dahinter PIN und Drehrad (Wichteln.jsx)
  const [wichteln, setWichteln] = useState(false);
  const wichtelZu = useCallback(() => setWichteln(false), []);
  // Seit 1.1229.2 grösser, seit 1.1233.0 in der Mitte der Spiele, die
  // rundherum stehen (Patrick 14. Dezember 2026): Lage in Punkten der
  // Tafel (1920 × 1080), umgerechnet auf die eingepasste Tafel
  const [wichtelLage, setWichtelLage] = useState(null);
  useEffect(() => {
    if (mass.id !== "pausenraum") return undefined;
    const messen = () => {
      const b = huelle.querySelector(".ib-blatt"), h = huelle.getBoundingClientRect();
      if (!b) return;
      const r = b.getBoundingClientRect(), f = r.width / 1920;
      setWichtelLage((vorher) => {
        const neu = { left: r.left - h.left + 960 * f, top: r.top - h.top + 774 * f, d: 196 * f };
        return vorher && Math.abs(vorher.left - neu.left) < 1 && Math.abs(vorher.top - neu.top) < 1 && Math.abs(vorher.d - neu.d) < 1 ? vorher : neu;
      });
    };
    messen();
    const t0 = setTimeout(messen, 150);
    const t = setInterval(messen, 1000);
    window.addEventListener("resize", messen);
    return () => { clearTimeout(t0); clearInterval(t); window.removeEventListener("resize", messen); };
  }, [mass.id, huelle, aufbau]);

  const kopfTipp = (e) => {
    const r = huelle.getBoundingClientRect();
    const oben = e.clientY - r.top < r.height * 0.2;
    if (oben && mass.touch) { loslassen(); halten.current = setTimeout(() => setZu(true), 3000); }
    else if (oben) setZu(true);
  };

  // Chrome-Fenster am PC gibt es nur am Infoboard und am Empfang
  useFensterMelden(melden && !mass.touch ? mass.id : null, huelle, [aufbau, schoner]);

  return (
    <div className="ib-voll__innen" onPointerDown={kopfTipp} onPointerUp={loslassen} onPointerCancel={loslassen} onPointerLeave={loslassen}>
      {aufbau && <Tafel mass={mass} aufbau={aufbau} grossZiel={huelle} nacht={schoner}
        antippen={mass.touch ? setGross : null} gross={gross} grossZu={grossZu} />}
      {schwarz && <div className="ib-voll__schwarz" data-ib="schwarz" />}
      {fehler && <div className="ib-voll__fehler">{fehler}</div>}
      {zu && <button type="button" className="ib-voll__zu" data-ib="schliessen"
        onClick={() => infoboardSchliessen()}>Schliessen</button>}
      {zu && <div className="ib-voll__aufloesung">{aufloesungText()}</div>}
      {mass.id === "pausenraum" && wichtelZeit() && !schoner && !gross && !wichteln && (
        <button type="button" className="wi-knopf" data-wi="knopf"
          style={wichtelLage ? { left: wichtelLage.left, top: wichtelLage.top, width: wichtelLage.d, height: wichtelLage.d, fontSize: wichtelLage.d * 0.13 } : undefined}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setWichteln(true)}><span className="wi-knopf__zeichen">🎁</span><span>Wichteln</span></button>
      )}
      {wichteln && <Suspense fallback={null}><Wichteln zu={wichtelZu} /></Suspense>}
      {mass.id === "pausenraum" && winterZeit() && !schoner && <Suspense fallback={null}><Winter huelle={huelle} /></Suspense>}
    </div>
  );
}
