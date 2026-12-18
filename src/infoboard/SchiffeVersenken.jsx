// =================================================================
//  SCHIFFE VERSENKEN (Spiel im Pausenraum)
//  Wunsch Patrick 18. Dezember 2026: „Mach bei Pausenraum ein Schiffe
//  versenken rein“. Das alte Papier-und-Bleistift-Spiel, eigene Umsetzung
//  mit Hofer + Co Charakter wie die anderen Spiele: gegen den Computer
//  spielt man gegen die Flotte des Spänemonsters, zu zweit am selben
//  Bildschirm mit einem Schleier beim Wechsel, damit niemand die Schiffe
//  des anderen sieht.
//  Regeln: Feld 10 × 10, fünf Schiffe (5, 4, 3, 3, 2), Schiffe dürfen
//  sich nicht berühren (auch nicht über Eck). Treffer = nochmal
//  schiessen. Wer zuerst alle Schiffe versenkt, gewinnt.
//  Eigene Datei, damit die anderen Spiele in Spiele.jsx ruhig bleiben.
//  Rekord gegen den Computer: am wenigsten Schüsse bis zum Sieg, je Gerät
//  im localStorage (darf fehlen).
// =================================================================
import { useEffect, useMemo, useState } from "react";
import { usePause } from "./spielPause.js";
import { SpaeneMonster } from "./Spiele.jsx";

const N = 10;
const BUCHSTABEN = "ABCDEFGHIJ";
const FLOTTE = [
  { name: "Frachter", laenge: 5 },
  { name: "Tanker", laenge: 4 },
  { name: "Fähre", laenge: 3 },
  { name: "Kutter", laenge: 3 },
  { name: "Schlepper", laenge: 2 },
];
const REKORD = "hofer.pausenraum.rekord.schiffe";

function rekordLesen() {
  try { return Number(localStorage.getItem(REKORD)) || 0; } catch { return 0; }
}
// Weniger Schüsse = besser
function rekordMerken(schuesse) {
  const alt0 = rekordLesen();
  if (alt0 && schuesse >= alt0) return false;
  try { localStorage.setItem(REKORD, String(schuesse)); } catch { /* ohne Speicher */ }
  return true;
}

// ------------------------------ Hilfen ------------------------------
const nachbarn8 = (i) => {
  const x = i % N, y = Math.floor(i / N), r = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (!dx && !dy) continue;
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && nx < N && ny >= 0 && ny < N) r.push(ny * N + nx);
  }
  return r;
};
const nachbarn4 = (i) => {
  const x = i % N, y = Math.floor(i / N), r = [];
  if (x > 0) r.push(i - 1);
  if (x < N - 1) r.push(i + 1);
  if (y > 0) r.push(i - N);
  if (y < N - 1) r.push(i + N);
  return r;
};
// Felder eines Schiffs ab (x, y) nach rechts (quer) oder nach unten
function zellenVon(x, y, laenge, quer) {
  if (quer ? x + laenge > N : y + laenge > N) return null;
  return Array.from({ length: laenge }, (_, k) => (quer ? y * N + x + k : (y + k) * N + x));
}
// Belegung: je Feld die Nummer des Schiffs oder -1
function belegung(schiffe) {
  const b = Array(N * N).fill(-1);
  schiffe.forEach((s, k) => { if (s.zellen) for (const z of s.zellen) b[z] = k; });
  return b;
}
// Passt das Schiff k mit diesen Feldern? Frei und ohne Berührung mit anderen.
function passt(schiffe, k, zellen) {
  if (!zellen) return false;
  const b = belegung(schiffe);
  return zellen.every((z) => (b[z] === -1 || b[z] === k) && nachbarn8(z).every((n) => b[n] === -1 || b[n] === k));
}
function zufallsFlotte() {
  for (let versuch = 0; versuch < 200; versuch++) {
    const schiffe = FLOTTE.map((f) => ({ ...f, zellen: null }));
    let ok = true;
    for (let k = 0; k < schiffe.length && ok; k++) {
      ok = false;
      for (let t = 0; t < 300; t++) {
        const quer = Math.random() < 0.5;
        const z = zellenVon(Math.floor(Math.random() * N), Math.floor(Math.random() * N), schiffe[k].laenge, quer);
        if (passt(schiffe, k, z)) { schiffe[k] = { ...schiffe[k], zellen: z, quer }; ok = true; break; }
      }
    }
    if (ok) return schiffe;
  }
  return FLOTTE.map((f, k) => ({ ...f, zellen: zellenVon(0, k * 2, f.laenge, true), quer: true }));
}
const versenkt = (schiff, schuesse) => schiff.zellen.every((z) => schuesse[z] === "treffer");

// Ein Schuss von Spieler wer auf die Flotte des anderen. Gibt den neuen
// Stand zurück; Treffer = derselbe nochmal, Wasser = der andere ist dran.
function schiessen(st, wer, i) {
  const gegner = 1 - wer;
  if (st.schuesse[wer][i] || st.sieger !== null) return st;
  const b = belegung(st.flotten[gegner]);
  const treffer = b[i] >= 0;
  const s = st.schuesse.map((a) => a.slice());
  s[wer][i] = treffer ? "treffer" : "wasser";
  const zaehler = st.zaehler.slice();
  zaehler[wer] += 1;
  let meldung = "Wasser.", art = "wasser";
  let sieger = null;
  if (treffer) {
    const schiff = st.flotten[gegner][b[i]];
    if (versenkt(schiff, s[wer])) {
      meldung = schiff.name + " versenkt!"; art = "versenkt";
      if (st.flotten[gegner].every((f) => versenkt(f, s[wer]))) sieger = wer;
    } else { meldung = "Treffer!"; art = "treffer"; }
  }
  return { ...st, schuesse: s, zaehler, sieger, letzter: { wer, i, meldung, art },
    dran: treffer ? wer : gegner };
}

// Computer: erst angeschossene Schiffe fertig versenken (in der Linie
// weiter), sonst ein freies Feld im Schachbrettmuster (kein Schiff ist
// kürzer als 2). Rund um versenkte Schiffe sucht er nicht, dort darf
// nach den Regeln keins liegen. Ab und zu ein ganz zufälliger Schuss,
// damit man auch gewinnen kann.
function computerZiel(schuesse, flotte) {
  const gesperrt = new Set();
  const offen = [];
  for (const s of flotte) {
    if (versenkt(s, schuesse)) s.zellen.forEach((z) => nachbarn8(z).forEach((n) => gesperrt.add(n)));
    else s.zellen.forEach((z) => { if (schuesse[z] === "treffer") offen.push(z); });
  }
  const frei = (i) => !schuesse[i] && !gesperrt.has(i);
  if (offen.length) {
    const zeile = (i) => Math.floor(i / N);
    let quer = null;
    if (offen.length > 1) quer = offen.every((z) => zeile(z) === zeile(offen[0]));
    let kand = [];
    for (const z of offen) for (const n of nachbarn4(z)) {
      if (!frei(n)) continue;
      if (quer === true && zeile(n) !== zeile(z)) continue;
      if (quer === false && n % N !== z % N) continue;
      kand.push(n);
    }
    if (!kand.length) kand = offen.flatMap(nachbarn4).filter(frei);
    if (kand.length) return kand[Math.floor(Math.random() * kand.length)];
  }
  const alle = [...Array(N * N).keys()].filter(frei);
  const muster = alle.filter((i) => ((i % N) + Math.floor(i / N)) % 2 === 0);
  const wahl = muster.length && Math.random() > 0.15 ? muster : alle;
  if (wahl.length) return wahl[Math.floor(Math.random() * wahl.length)];
  const rest = [...Array(N * N).keys()].filter((i) => !schuesse[i]);
  return rest[Math.floor(Math.random() * rest.length)];
}

// ------------------------------ Spielfeld ------------------------------
// Ein Feld 10 × 10 mit Buchstaben und Zahlen am Rand. zeigen = eigene
// Schiffe sichtbar; schuesse = was auf dieses Feld geschossen wurde.
function Feld({ z, schiffe, zeigen, schuesse, tipp, letzter, markiert, vorschau, vorschauOk, wo, dataSp }) {
  const b = useMemo(() => belegung(schiffe), [schiffe]);
  const zellen = [];
  zellen.push(<div key="ecke" />);
  for (let x = 0; x < N; x++) zellen.push(<div key={"b" + x} className="sv-rand">{BUCHSTABEN[x]}</div>);
  for (let y = 0; y < N; y++) {
    zellen.push(<div key={"z" + y} className="sv-rand">{y + 1}</div>);
    for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const k = b[i];
      const schiff = k >= 0 ? schiffe[k] : null;
      const schuss = schuesse ? schuesse[i] : null;
      const unten = schiff && schuesse && versenkt(schiff, schuesse);
      const sichtbar = schiff && (zeigen || unten);
      let kl = "sv-zelle";
      if (sichtbar) {
        kl += " sv-zelle--schiff";
        const pos = schiff.zellen.indexOf(i);
        if (pos === 0) kl += schiff.quer ? " sv-bug-l" : " sv-bug-o";
        if (pos === schiff.zellen.length - 1) kl += schiff.quer ? " sv-bug-r" : " sv-bug-u";
        if (unten) kl += " sv-zelle--unten";
        if (markiert === k) kl += " sv-zelle--gewaehlt";
      }
      if (schuss === "wasser") kl += " sv-zelle--wasser";
      if (schuss === "treffer") kl += " sv-zelle--treffer";
      if (letzter === i) kl += " sv-zelle--letzter";
      if (vorschau && vorschau.includes(i)) kl += vorschauOk ? " sv-zelle--vorschau" : " sv-zelle--falsch";
      if (tipp && !schuss) kl += " sv-zelle--ziel";
      zellen.push(
        <button type="button" key={i} className={kl} data-sv={wo + "-" + i} tabIndex={-1}
          onPointerDown={tipp ? (e) => { e.preventDefault(); tipp(i, x, y); } : undefined}>
          {schuss === "treffer" ? (unten ? "✕" : "💥") : schuss === "wasser" ? "•" : ""}
        </button>
      );
    }
  }
  return (
    <div className="sv-feld" data-sp={dataSp}
      style={{ gridTemplateColumns: `${Math.round(z * 0.6)}px repeat(${N}, ${z}px)`, gridAutoRows: z + "px",
        gridTemplateRows: `${Math.round(z * 0.6)}px`, fontSize: Math.round(z * 0.5) }}>
      {zellen}
    </div>
  );
}

// Liste der Schiffe mit Kästchen je Länge; versenkte durchgestrichen
function Flottenliste({ schiffe, schuesse, titel }) {
  return (
    <div className="sv-liste">
      <div className="sv-liste__titel">{titel}</div>
      {schiffe.map((s, k) => {
        const unten = schuesse && versenkt(s, schuesse);
        return (
          <div key={k} className={"sv-liste__schiff" + (unten ? " sv-liste__schiff--unten" : "")}>
            <span>{s.name}</span>
            <span className="sv-liste__kaestchen">{Array.from({ length: s.laenge }, (_, j) => <i key={j} />)}</span>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------ Aufstellen ------------------------------
// Die Flotte steht schon zufällig da. Ein Schiff antippen wählt es (gelb),
// dann ein freies Feld antippen setzt es dort hin (Bug oben bzw. links),
// „Drehen“ stellt das gewählte an Ort und Stelle quer oder längs.
// „Neu verteilen“ würfelt alles neu.
function Aufstellen({ wer, namen, z, fertig }) {
  const [schiffe, setSchiffe] = useState(zufallsFlotte);
  const [auf, setAuf] = useState(null); // Nummer des gewählten Schiffs
  const [falsch, setFalsch] = useState(null);
  const [hinweis, setHinweis] = useState("");

  const setzen = (k, zellen, quer) => {
    if (!passt(schiffe, k, zellen)) {
      setFalsch(zellen ? zellen.filter((i) => belegung(schiffe)[i] !== k) : null);
      setHinweis(zellen ? "Geht nicht: Schiffe dürfen sich nicht berühren." : "Geht nicht: das Schiff ragt über den Rand.");
      return false;
    }
    setSchiffe(schiffe.map((s, j) => (j === k ? { ...s, zellen, quer } : s)));
    setFalsch(null); setHinweis("");
    return true;
  };
  const tipp = (i, x, y) => {
    const k = belegung(schiffe)[i];
    if (k >= 0) {
      setFalsch(null);
      if (k === auf) { setAuf(null); setHinweis(""); return; }
      setAuf(k); setHinweis(schiffe[k].name + " gewählt. Tipp aufs Feld, wo es hin soll, oder auf „Drehen“.");
      return;
    }
    if (auf === null) { setHinweis("Zuerst ein Schiff antippen."); return; }
    const s = schiffe[auf];
    if (setzen(auf, zellenVon(x, y, s.laenge, s.quer), s.quer)) setAuf(null);
  };
  const drehen = () => {
    if (auf === null) { setHinweis("Zuerst ein Schiff antippen, dann drehen."); return; }
    const s = schiffe[auf], bug = s.zellen[0];
    setzen(auf, zellenVon(bug % N, Math.floor(bug / N), s.laenge, !s.quer), !s.quer);
  };
  return (
    <div className="sv-reihe" data-sp="sv-aufstellen">
      <Feld z={z} schiffe={schiffe} zeigen tipp={tipp} markiert={auf} vorschau={falsch} vorschauOk={false} wo="auf" dataSp="sv-auf-feld" />
      <div className="sp-seite sv-seite">
        <div className="sv-titel">{namen[wer]}: Flotte aufstellen</div>
        <div className="sv-text">Schiff antippen, dann das Feld, wo es hin soll. Schiffe dürfen sich nicht berühren.</div>
        <div className="sv-hinweis" data-sp="sv-hinweis">{hinweis}</div>
        <div className="sv-knoepfe">
          <button type="button" className="sp-klein" data-sp="sv-drehen" onClick={drehen}>↻ Drehen</button>
          <button type="button" className="sp-klein" data-sp="sv-mischen"
            onClick={() => { setSchiffe(zufallsFlotte()); setAuf(null); setFalsch(null); setHinweis(""); }}>🎲 Neu verteilen</button>
        </div>
        <button type="button" className="sp-gross" data-sp="sv-bereit" onClick={() => fertig(schiffe)}>⚓ Bereit</button>
      </div>
    </div>
  );
}

// ------------------------------ Spiel ------------------------------
export default function SchiffeVersenken({ breite, hoehe }) {
  const pause = usePause();
  const [art, setArt] = useState(null); // "computer" | "zwei"
  const [st, setSt] = useState(null);
  // Zwischenschritte: aufstellen 0/1, schleier (Wechsel zu zweit)
  const [schritt, setSchritt] = useState(null);
  const [rekord, setRekord] = useState(rekordLesen);
  const [neuerRekord, setNeuerRekord] = useState(false);

  const namen = art === "computer" ? ["Du", "Spänemonster"] : ["Spieler 1", "Spieler 2"];
  // Feldgrössen aus dem Platz: ein Feld ist 10.6 Zellen plus rund 50 Punkte
  // Rand breit/hoch. Im Kampf links das kleine eigene Feld mit der
  // Flottenliste darunter, Mitte das grosse Zielfeld, rechts 380 Punkte.
  const zAuf = Math.max(30, Math.floor(Math.min((hoehe - 70) / 10.6, (breite - 560) / 10.6)));
  const zk = Math.max(22, Math.min(Math.floor((hoehe - 360) / 10.6), 52));
  let z = Math.floor((hoehe - 110) / 10.6);
  while (z > 30 && 10.6 * (z + zk) + 100 + 380 + 88 + 20 > breite) z--;

  const starten = (a) => {
    setArt(a); setNeuerRekord(false);
    setSt({ flotten: [null, null], schuesse: [Array(N * N).fill(null), Array(N * N).fill(null)],
      zaehler: [0, 0], dran: 0, sieger: null, letzter: null });
    setSchritt({ art: "aufstellen", wer: 0 });
  };

  const aufgestellt = (wer, schiffe) => {
    const flotten = st.flotten.slice();
    flotten[wer] = schiffe;
    if (art === "computer") {
      flotten[1] = zufallsFlotte();
      setSt({ ...st, flotten }); setSchritt(null);
    } else if (wer === 0) {
      setSt({ ...st, flotten }); setSchritt({ art: "schleier", danach: { art: "aufstellen", wer: 1 } });
    } else {
      setSt({ ...st, flotten }); setSchritt({ art: "schleier", danach: null, wer: 0 });
    }
  };

  // Ein Schuss des Menschen auf das gegnerische Feld
  const schuss = (i) => {
    if (!st || st.sieger !== null || schritt) return;
    if (art === "computer" && st.dran !== 0) return;
    const neu = schiessen(st, st.dran, i);
    if (neu === st) return;
    setSt(neu);
    if (neu.sieger !== null) return;
    // Zu zweit: nach Wasser kurz zeigen, dann Schleier für den Wechsel
    if (art === "zwei" && neu.dran !== st.dran) setSchritt({ art: "warten", wer: neu.dran });
  };

  // Zu zweit: nach Wasser eine Sekunde das Ergebnis zeigen, dann Schleier
  useEffect(() => {
    if (!schritt || schritt.art !== "warten") return;
    const t = setTimeout(() => setSchritt({ art: "schleier", danach: null, wer: schritt.wer }), 1300);
    return () => clearTimeout(t);
  }, [schritt]);

  // Computer schiesst, solange er dran ist (Treffer = nochmal); in der
  // Pause wartet er.
  useEffect(() => {
    if (art !== "computer" || !st || schritt || st.sieger !== null || st.dran !== 1) return;
    let t;
    const los = () => {
      if (pause.current) { t = setTimeout(los, 300); return; }
      setSt((s) => (s.dran === 1 && s.sieger === null ? schiessen(s, 1, computerZiel(s.schuesse[1], s.flotten[0])) : s));
    };
    t = setTimeout(los, 900);
    return () => clearTimeout(t);
  }, [art, st, schritt, pause]);

  // Sieg gegen den Computer: Rekord (am wenigsten Schüsse)
  useEffect(() => {
    if (art === "computer" && st && st.sieger === 0) {
      if (rekordMerken(st.zaehler[0])) { setNeuerRekord(true); setRekord(st.zaehler[0]); }
    }
  }, [art, st && st.sieger]); // eslint-disable-line

  if (!art || !st) {
    return (
      <div className="sp-start sv-start" data-sp="sv-start">
        <div className="sp-start__titel">⚓ Schiffe versenken</div>
        <div className="sv-text sv-start__text">Zehn mal zehn Felder, fünf Schiffe. Treffer heisst nochmal schiessen.
          Wer zuerst die ganze Flotte versenkt, gewinnt.</div>
        <div className="sp-start__knoepfe">
          <button type="button" className="sp-gross sv-gegner" data-sp="sv-computer" onClick={() => starten("computer")}>
            <span className="sv-monster"><SpaeneMonster /></span> Gegen das Spänemonster</button>
          <button type="button" className="sp-gross" data-sp="sv-zwei" onClick={() => starten("zwei")}>👥 Zu zweit</button>
        </div>
        {rekord > 0 && <div className="sv-text">Rekord an diesem Gerät: gewonnen mit {rekord} Schüssen</div>}
      </div>
    );
  }

  if (schritt && schritt.art === "aufstellen") {
    return <Aufstellen key={"auf" + schritt.wer} wer={schritt.wer} namen={namen} z={zAuf}
      fertig={(s) => aufgestellt(schritt.wer, s)} />;
  }
  if (schritt && schritt.art === "schleier") {
    const wer = schritt.danach ? schritt.danach.wer : schritt.wer;
    return (
      <div className="sp-ueber sv-schleier" data-sp="sv-schleier">
        <div className="sp-ueber__titel">⚓ {namen[wer]} ist dran</div>
        <div className="sp-ueber__text">{namen[1 - wer]}, bitte wegschauen. {namen[wer]} tippt auf „Bereit“, wenn niemand mehr hinschaut.</div>
        <button type="button" className="sp-gross" data-sp="sv-weiter" onClick={() => setSchritt(schritt.danach)}>Bereit</button>
      </div>
    );
  }

  // Kampf: links die eigene Flotte (klein), rechts das Ziel (gross)
  const ich = art === "computer" ? 0 : (schritt && schritt.art === "warten" ? 1 - schritt.wer : st.dran);
  const gegner = 1 - ich;
  const l = st.letzter;
  const meinZug = st.sieger === null && !schritt && (art === "zwei" || st.dran === 0);
  let text;
  if (st.sieger !== null) text = "";
  else if (art === "computer" && st.dran === 1) text = "Das Spänemonster zielt …";
  else if (schritt && schritt.art === "warten") text = "Wasser. Gleich ist " + namen[schritt.wer] + " dran.";
  else text = (art === "computer" ? "Du bist dran" : namen[ich] + " ist dran") + ": tipp aufs Feld rechts.";
  return (
    <div className="sv-kampf" data-sp="sv-kampf">
      <div className="sv-spalte">
        <div className="sv-feldtitel">{art === "computer" ? "Deine Flotte" : "Flotte " + namen[ich]}</div>
        <Feld z={zk} schiffe={st.flotten[ich]} zeigen schuesse={st.schuesse[gegner]}
          letzter={l && l.wer === gegner ? l.i : null} wo="eigen" dataSp="sv-eigen" />
        <Flottenliste titel={art === "computer" ? "Flotte des Spänemonsters" : "Flotte " + namen[gegner]}
          schiffe={st.flotten[gegner]} schuesse={st.schuesse[ich]} />
      </div>
      <div className="sv-spalte">
        <div className="sv-feldtitel">{art === "computer" ? "Hier schiessen: Meer des Spänemonsters" : "Hier schiessen: Meer von " + namen[gegner]}</div>
        <Feld z={z} schiffe={st.flotten[gegner]} zeigen={st.sieger !== null} schuesse={st.schuesse[ich]} tipp={meinZug ? schuss : null}
          letzter={l && l.wer === ich ? l.i : null} wo="ziel" dataSp="sv-ziel" />
      </div>
      <div className="sp-seite sv-seite sv-seite--kampf">
        <div className={"sv-knall" + (l ? " sv-knall--" + l.art : "")} key={l ? l.wer + "-" + l.i : "leer"} data-sp="sv-meldung">
          {l ? (art === "computer" ? (l.wer === 0 ? "Du: " : "Monster: ") : namen[l.wer] + ": ") + BUCHSTABEN[l.i % N] + (Math.floor(l.i / N) + 1) + " " + l.meldung : "Feuer frei!"}
        </div>
        <div className="sv-text">{text}</div>
        <div className="sp-zahlen">
          <div><span>Schüsse {namen[0]}</span><b data-sp="sv-schuesse">{st.zaehler[0]}</b></div>
          <div><span>Schüsse {namen[1]}</span><b>{st.zaehler[1]}</b></div>
          {art === "computer" && rekord > 0 && <div><span>Rekord</span><b>{rekord}</b></div>}
        </div>
        <button type="button" className="sp-klein" data-sp="sv-neu" onClick={() => { setArt(null); setSt(null); setSchritt(null); }}>Neues Spiel</button>
      </div>
      {st.sieger !== null &&
        <div className="sp-ueber" data-sp="sv-ende">
          <div className="sp-ueber__titel">
            {art === "computer" ? (st.sieger === 0 ? "🎉 Gewonnen! Die Flotte des Spänemonsters ist versenkt." : "Das Spänemonster hat gewonnen.")
              : "🎉 " + namen[st.sieger] + " gewinnt!"}</div>
          <div className="sp-ueber__text">{namen[st.sieger]} brauchte {st.zaehler[st.sieger]} Schüsse.</div>
          {neuerRekord && <div className="sp-ueber__rekord">Neuer Rekord!</div>}
          <button type="button" className="sp-gross" data-sp="sv-nochmal" onClick={() => starten(art)}>Nochmal</button>
          <button type="button" className="sp-klein" onClick={() => { setArt(null); setSt(null); setSchritt(null); }}>Andere Spielart</button>
        </div>}
    </div>
  );
}
