// =================================================================
//  STARTSEITE ANPASSEN (seit 1.1202.0, Wunsch Patrick 12. Dezember
//  2026: „man soll die Bereiche selber anordnen können und auch die
//  Bereiche wählen, welche angezeigt werden“)
//
//  Jede Person legt fest, in welcher Reihenfolge die Karten stehen und
//  welche Bereiche sie sieht. Gespeichert wird je Person am Konto
//  (Einstellung „startAnordnung“, JSON { reihe, aus }), über
//  einstellungAblegen, wie andere persönliche Einstellungen: es braucht
//  keine Änderung an der Datenbank. Leer = heutige Anordnung.
//
//  Nur im neuen Look (alle ausser Externen und Dienst). Externe bekommen
//  die Funktion erst nach Rückfrage bei Patrick (Projektregel).
//  Angeboten wird nur, was die Person ohnehin sehen darf.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { ZiehListe } from "../../teile/ZiehListe.jsx";
import { umfrageSehen } from "./Umfragen.jsx";
import { kalenderDarf } from "../Kalender.jsx";

export const EINSTELLUNG = "startAnordnung";
const EREIGNIS = "hofer-start-anordnung";

const rolle = () => (alt.meineRolle ? alt.meineRolle() : "");
const intern = () => rolle() !== "extern" && rolle() !== "dienst";

// Oben stehen die breiten Bereiche fest an ihrem Platz, man kann sie nur
// aus- und einschalten
export const OBEN = [
  { key: "band", titel: "Band mit Uhr, Logo und Wetter", zeichen: "🕒" },
  { key: "solar", titel: "Solaranlage", zeichen: "☀️" },
  { key: "gruss", titel: "Begrüssung", zeichen: "👋" },
];

// Karten in den zwei Spalten, in der heutigen Reihenfolge (Standard)
export const KARTEN = [
  { key: "umfragen", titel: "Umfragen", zeichen: "🗳️", darf: umfrageSehen },
  { key: "kalender", titel: "Kalender", zeichen: "📅", darf: () => kalenderDarf() },
  { key: "bestellungen", titel: "Bestellungen", zeichen: "📦" },
  { key: "probleme", titel: "Probleme", zeichen: "⚠️", darf: intern },
  { key: "material", titel: "Materialausgabe Extern", zeichen: "🧱", darf: () => !alt.istExtern() },
  { key: "geburtstage", titel: "Geburtstage", zeichen: "🎂" },
  { key: "ohnewbg", titel: "Laufende Aufträge ohne WBG", zeichen: "📄", darf: intern, selten: true },
  { key: "batterien", titel: "Backup-Batterien", zeichen: "🔋", darf: intern, selten: true },
  { key: "jubilaeen", titel: "Dienstjubiläen", zeichen: "🎉", darf: () => !!(alt.zeitAdmin && alt.zeitAdmin()), selten: true },
  { key: "notizen", titel: "Notizen", zeichen: "📝" },
  { key: "einkauf", titel: "Einkaufsliste", zeichen: "🛒" },
];

const darfSehen = (b) => { try { return !b.darf || !!b.darf(); } catch (_) { return false; } };

// Gespeicherten Stand lesen. Karten, die später neu dazukommen, stehen an
// ihrem Standardplatz (nach der Karte, die im Standard davor steht)
export function anordnungLesen() {
  let roh = {};
  try { roh = JSON.parse((alt.einstellungWert && alt.einstellungWert(EINSTELLUNG, "")) || "{}") || {}; } catch (_) { roh = {}; }
  const alle = KARTEN.map((k) => k.key);
  const reihe = (Array.isArray(roh.reihe) ? roh.reihe : []).filter((k, i, a) => alle.includes(k) && a.indexOf(k) === i);
  alle.forEach((k, i) => {
    if (reihe.includes(k)) return;
    const vor = alle.slice(0, i).reverse().find((v) => reihe.includes(v));
    reihe.splice(vor ? reihe.indexOf(vor) + 1 : 0, 0, k);
  });
  const aus = new Set((Array.isArray(roh.aus) ? roh.aus : []).filter((k) => typeof k === "string"));
  return { reihe, aus, angepasst: !!(roh.reihe || (roh.aus && roh.aus.length)) };
}

function ablegen(reihe, aus) {
  const standard = reihe.join() === KARTEN.map((k) => k.key).join() && !aus.size;
  alt.einstellungAblegen(EINSTELLUNG, standard ? "" : JSON.stringify({ reihe, aus: [...aus] }));
  window.dispatchEvent(new Event(EREIGNIS));
}

// Die Startseite zeichnet neu, sobald jemand die Anordnung ändert
export function useAnordnung() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const neu = () => setTick((t) => t + 1);
    window.addEventListener(EREIGNIS, neu);
    return () => window.removeEventListener(EREIGNIS, neu);
  }, []);
  return anordnungLesen();
}

function AnpassenFenster({ zu }) {
  const [stand, setStand] = useState(anordnungLesen);
  const setzen = (reihe, aus) => { ablegen(reihe, aus); setStand({ reihe, aus, angepasst: true }); };
  const umschalten = (key) => {
    const aus = new Set(stand.aus);
    if (aus.has(key)) aus.delete(key); else aus.add(key);
    setzen(stand.reihe, aus);
  };
  const nachKey = Object.fromEntries(KARTEN.map((k) => [k.key, k]));
  // Nur, was die Person sehen darf; die übrigen behalten ihren Platz in der Reihe
  const meine = stand.reihe.filter((k) => nachKey[k] && darfSehen(nachKey[k]));
  const zeile = (b) => (
    <label className={"sa-zeile" + (stand.aus.has(b.key) ? " sa-zeile--aus" : "")} data-sa-bereich={b.key}>
      <input type="checkbox" checked={!stand.aus.has(b.key)} onChange={() => umschalten(b.key)} data-sa-an={b.key} />
      <span className="sa-zeichen" aria-hidden="true">{b.zeichen}</span>
      <span className="sa-titel">{b.titel}
        {b.selten && <span className="klein sa-hinweis">erscheint nur, wenn etwas ansteht</span>}</span>
    </label>
  );
  return (
    <div className="dialog sa-fenster" role="dialog" aria-modal="true" id="start-anpassen">
      <div className="blatt__kopf">
        <h2>Startseite anpassen</h2>
      </div>
      <p className="klein sa-erklaerung">Häkchen = Bereich wird angezeigt. Am Griff ⠿ ziehen ändert die Reihenfolge,
        mit Maus oder Finger. Gilt nur für dich und wird sofort gespeichert.</p>
      <h3 className="sa-gruppe">Oben</h3>
      <div className="sa-oben">{OBEN.map((b) => <div key={b.key}>{zeile(b)}</div>)}</div>
      <h3 className="sa-gruppe">Karten</h3>
      <ZiehListe id="sa-karten" className="sa-karten" darf={true}
        ordnen={(neu) => {
          // Nicht sichtbare Karten bleiben, wo sie waren; die sichtbaren
          // nehmen der Reihe nach die Plätze der sichtbaren ein
          const r = stand.reihe.slice();
          let i = 0;
          for (let p = 0; p < r.length; p++) if (meine.includes(r[p])) r[p] = neu[i++];
          setzen(r, stand.aus);
        }}
        eintraege={meine.map((k) => ({ key: k, inhalt: zeile(nachKey[k]) }))} />
      {/* „Standard“ steht ausserhalb von dialog__knoepfe: Escape klickt dort
          den ersten stillen Knopf, das hätte die Anordnung zurückgesetzt */}
      <div className="sa-knoepfe">
        <button type="button" className="knopf knopf--still" data-sa-standard=""
          onClick={() => setzen(KARTEN.map((k) => k.key), new Set())}>↺ Standard wiederherstellen</button>
        <button type="button" className="knopf knopf--haupt" data-zu="" onClick={zu}>Fertig</button>
      </div>
    </div>
  );
}

export function anpassenOeffnen() {
  fensterOeffnen((zu) => <AnpassenFenster zu={zu} />, null, "sa-huelle");
}

export function AnpassenKnopf() {
  return (
    <button type="button" className="knopf knopf--still sa-knopf" data-start-anpassen=""
      onClick={anpassenOeffnen} title="Bereiche der Startseite wählen und anordnen">⚙ Startseite anpassen</button>
  );
}
