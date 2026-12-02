// =================================================================
//  STÜCKZAHLEN ZU MELDEN (seit 1.1026.0, ersetzt die rote Karte
//  „Heute noch offen“ auf der Startseite, die seit 1.186.0 dort stand)
//
//  Patrick 3. Dezember 2026: „soll neben Padmode links oben beim Balken
//  ein roter Balken mit … Stückzahlen zum Melden“: sitzt in der Leiste
//  oben links neben dem Knopf „Pad Mode“, ohne ihn zu verschieben; Stückzeit braucht es
//  nicht, die wird beim Beenden des Auftrags ohnehin gefragt.
//  Gezählt werden Maschinen der eigenen (nicht externen) Parks, deren
//  Auftrag läuft und für die heute noch kein Zählerstand gemeldet ist
//  (wie die Mahnung im Pad, escobarDarf: nicht beim Rüsten, nicht am
//  ersten Tag; Samstag und Sonntag nicht). Ein Klick zeigt die
//  Maschinen, ein Klick auf eine öffnet sie im Pad Mode.
//  Nicht für Externe und das Dienstkonto.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { alt } from "../bruecke.jsx";
import { escobarDarf } from "../daten/mahnbilder.js";

export async function heuteOffenLaden() {
  // Parks zuerst: ohne ihre Namen weiss parkErlaubt nicht, welcher Park
  // zu Kurz- oder Langdrehern gehört
  await alt.ladeParks(false);
  const [maschinen, laufend] = await Promise.all([alt.ladeMaschinen(false), alt.ladeLaufendeAuftraege()]);
  // Maschinen externer Parks mahnt die Karte nicht (Wunsch Patrick 26. Oktober 2026)
  const zeilen = maschinen.filter((m) => laufend[m.id] && !alt.parkIstExtern(m.park_id)).map((m) => ({ m, j: laufend[m.id] }));
  if (!zeilen.length) return { stk: [] };

  const jetzt = new Date();
  const heute = alt.isoDatum(jetzt);
  const werktag = jetzt.getDay() !== 0 && jetzt.getDay() !== 6;

  // Stückzahl: was heute gemeldet wurde, auch für den Arbeitstag davor
  // („Wurde heute schon produziert? Nein“ legt den Stand auf gestern)
  let stk = [];
  // Wie im Pad: nicht beim Rüsten und nicht am ersten Tag (escobarDarf)
  const laeuft = zeilen.filter((z) => escobarDarf(z.j));
  if (werktag && laeuft.length) {
    const ab = alt.isoDatum(new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate() - 4));
    const r = await alt.zeitlimit(alt.db.from("production_records")
      .select("machine_id, record_date, created_at, updated_at")
      .in("machine_id", laeuft.map((z) => z.m.id)).gte("record_date", ab), 10000, "Stückzahlen");
    if (r.error) throw r.error;
    const gemeldet = new Set();
    (r.data || []).forEach((p) => {
      const zeit = p.updated_at || p.created_at;
      if (p.record_date === heute || (zeit && alt.isoDatum(new Date(zeit)) === heute)) gemeldet.add(p.machine_id);
    });
    stk = laeuft.filter((z) => !gemeldet.has(z.m.id));
  }

  return { stk };
}

function padZeigen(m) {
  alt.padOeffnen({ wo: "maschine", parkId: m.park_id, typId: m.type_id || "__ohne",
    typUebersprungen: false, maschineId: m.id, reiter: "uebersicht" });
}

// Alle 10 Minuten (mit Streuung, damit nicht alle Geräte gleichzeitig
// fragen) und beim Zurückkehren in den Tab neu zählen
export function StueckzahlMahnung() {
  const r = alt.meineRolle && alt.meineRolle();
  const zeigen = !!r && r !== "extern" && r !== "dienst";
  const [liste, setListe] = useState([]);
  const [auf, setAuf] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!zeigen) return;
    let weg = false, uhr = null;
    const laden = () => heuteOffenLaden().then((d) => { if (!weg) setListe(d.stk); }).catch(() => {});
    const takt = () => { uhr = setTimeout(() => { laden(); takt(); }, 600000 + Math.round(Math.random() * 60000)); };
    const sicht = () => { if (document.visibilityState === "visible") laden(); };
    uhr = setTimeout(() => { laden(); takt(); }, 1500);
    document.addEventListener("visibilitychange", sicht);
    window.addEventListener("hofer-stueckzahl", laden);
    return () => { weg = true; clearTimeout(uhr); document.removeEventListener("visibilitychange", sicht);
      window.removeEventListener("hofer-stueckzahl", laden); };
  }, [zeigen]);
  // Klick daneben schliesst die Liste
  useEffect(() => {
    if (!auf) return;
    const zu = (e) => { if (box.current && !box.current.contains(e.target)) setAuf(false); };
    document.addEventListener("pointerdown", zu);
    return () => document.removeEventListener("pointerdown", zu);
  }, [auf]);
  if (!zeigen || !liste.length) return null;
  const n = liste.length;
  return (
    <div className="stk-mahnung" ref={box}>
      <button type="button" className="stk-mahnung__balken hell-bleibt" id="stk-mahnung" aria-expanded={auf}
        title="Maschinen ohne Stückzahl von heute" onClick={() => setAuf(!auf)}>
        {n} {n === 1 ? "Stückzahl" : "Stückzahlen"} zu melden
      </button>
      {auf && <div className="stk-mahnung__liste" role="menu">
        {liste.map(({ m, j }) => (
          <button key={m.id} type="button" role="menuitem" className="stk-mahnung__maschine"
            data-heuteoffen="stk" data-maschine={m.id} title="Im Pad Mode öffnen"
            onClick={() => { setAuf(false); padZeigen(m); }}>
            <b>{m.machine_number || m.name}</b>
            {j.job_number && <span className="klein">{j.job_number}</span>}
          </button>))}
      </div>}
    </div>
  );
}

// Von padKnopfEinbauen (app.js) aufgerufen: in die Werkzeugleiste oben,
// links neben „Pad Mode“
export function stueckzahlMahnungEinbauen(platz) {
  createRoot(platz).render(<StueckzahlMahnung />);
}
