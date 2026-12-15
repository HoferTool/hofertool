// =================================================================
//  INFOS ZUM RICHTEN
//  Reiter der Produktion, um Einrichtblätter in der App zu ändern
//  (Wunsch Patrick, 24. Oktober 2026: „noch eine Option zum
//  Bearbeiten“). Im Pad Mode ist das Blatt nur zum Lesen, hier
//  bearbeitet man es.
//
//  Seit 1.181.0 (Wunsch Patrick 25. Oktober 2026: „ganz oben soll die
//  Suche hin, die meisten werden nach HOCO Nr. suchen“): oben ein
//  grosses Suchfeld. Es findet jede HOCO Nr. mit allen Typen, für die
//  es ein Blatt in der App oder ein Excel gibt, und daneben „Neu für
//  Typ …“. Darunter seit 1.182.0 statt der Maschinen die zuletzt
//  bearbeiteten Blätter (Patrick: „an den Maschinen braucht es gar
//  nicht, die letzten“), nach Park und darin nach Typ, nur Typen aus
//  den eigenen Parks. Was die App nur aus dem Excel eingelesen hat und
//  niemand angefasst hat, zählt nicht als bearbeitet. Die Liste
//  „Noch nicht bestätigt“ ist weg: bestätigt wird erst, wenn der
//  Artikel auf eine Maschine kommt, und die Suche zeigt den Stand.
//  Gibt es noch kein Blatt in der App, aber ein Excel, wird das zuerst
//  eingelesen. Nicht für Externe.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt, useDaten, useVerzoegert } from "../../bruecke.jsx";
import { einrichtblattAppOeffnen } from "../../einrichtblatt/Blatt.jsx";
import { dokZeigen } from "../../teile/DokAbruf.jsx";
import { protokollWwZeigen } from "../../pad/Werkzeugwechsel.jsx";
import { stueckzeitText, laengeText } from "../../daten/stueckzahl.js";
import { Zahlen, Lage, Vorschau, lageBerechnen, zusatzLaden } from "./RichtenUebersicht.jsx";

const gemerkt = { suche: "", typ: null, nurOffen: false };

// Was an der Maschine dran ist
function auftragDran(m) {
  const j = ((alt.prod.auftraege || {})[m.id]);
  if (j) return j;
  const naechste = (alt.plan.auftraege || [])
    .filter((a) => a.machine_id === m.id && a.plan_status === "geplant" && a.job_number)
    .sort((x, y) => String(x.planned_from || "").localeCompare(String(y.planned_from || "")));
  return naechste[0] || null;
}

const schl = (h, t) => h + "|" + t;
// Zum Vergleichen: nur Buchstaben und Ziffern, „10844 49“ = „10844-49“
const roh = (s) => String(s || "").toLowerCase().replace(/[^0-9a-z]/g, "");

// Was man tippt, als Muster für die Datenbank: „108440049“ und
// „10844 0049“ werden zu „10844-0049“, sonst Leerzeichen als Joker
function muster(q) {
  const t = q.trim();
  const m = t.match(/^(\d{5})[\s\-–_.\/]*(\d{1,4})$/);
  const kern = m ? m[1] + "-" + m[2] : t.replace(/[%_]/g, "").replace(/\s+/g, "%");
  return "%" + kern + "%";
}

const JE_TYP = 6;

// Was beim Rüsten hilft, je HOCO Nr. (seit 1.701.0, Wunsch Patrick
// 22. November 2026: „ähnliche Infos, welche helfen könnten, wie Länge
// und so, soll man auch bei Infos fürs Rüsten sehen“): Länge, Material,
// Stückzeit je Typ, wann und wo zuletzt gelaufen, Zeichnung, WBG und
// Protokoll WW des jüngsten Auftrags mit Werkzeugwechseln.
async function rustInfoLaden(hoco) {
  const db = alt.db;
  const [teil, jobs, typ] = await Promise.all([
    db.from("hoco_parts").select("teil_laenge_mm,teil_mass_bestaetigt,zeichnung_url").eq("hoco_nr", hoco).maybeSingle(),
    db.from("jobs").select("id,fa_nr,planned_from,plan_status,material_bez,wbg_url,machine_id,wz_historie_url")
      .eq("job_number", hoco).order("planned_from", { ascending: false }).limit(30),
    db.from("hoco_type_data").select("type_id,stueckzeit_s").eq("hoco_nr", hoco),
  ]);
  const liste = (jobs && jobs.data) || [];
  let ww = null;
  if (liste.length) {
    try {
      const w = await db.from("tool_changes").select("job_id").in("job_id", liste.map((j) => j.id));
      const mit = new Set(((w && w.data) || []).map((z) => z.job_id));
      ww = liste.find((j) => mit.has(j.id) || j.wz_historie_url) || null;
    } catch (f) { ww = liste.find((j) => j.wz_historie_url) || null; }
  }
  const zeiten = {};
  for (const z of (typ && typ.data) || []) if (z.stueckzeit_s) zeiten[z.type_id] = z.stueckzeit_s;
  return {
    teil: (teil && teil.data) || {},
    letzter: liste.find((j) => j.plan_status !== "geplant") || liste[0] || null,
    material: (liste.find((j) => j.material_bez) || {}).material_bez || "",
    wbg: liste.find((j) => j.wbg_url) || null,
    ww, zeiten,
  };
}

function RustInfo({ hoco, zeit }) {
  const { daten: i } = useDaten(() => rustInfoLaden(hoco), [hoco]);
  useEffect(() => { if (i && zeit) zeit(i.zeiten); }, [i]);
  if (!i) return <p className="ri-leer">Infos werden geladen …</p>;
  const masch = (id) => { const m = ((alt.prod.maschinen || []).find((x) => x.id === id)); return m ? (m.machine_number || m.name) : ""; };
  const l = i.teil.teil_laenge_mm ? Number(i.teil.teil_laenge_mm) : null;
  return (
    <div className="ri-info" data-richten-info={hoco}>
      <div className="hocoteil__angaben">
        <span className="hocoteil__angabe" data-richten-laenge={l || ""}><small>Länge Fertigteil</small>
          <b>{l ? laengeText(l) + (i.teil.teil_mass_bestaetigt ? "" : " · nicht bestätigt") : "—"}</b></span>
        <span className="hocoteil__angabe"><small>Material</small><b>{i.material || "—"}</b></span>
        <span className="hocoteil__angabe"><small>Zuletzt</small>
          <b>{i.letzter ? (i.letzter.planned_from ? new Date(i.letzter.planned_from).toLocaleDateString("de-CH") : "—") + (masch(i.letzter.machine_id) ? " · " + masch(i.letzter.machine_id) : "")
            + (i.letzter.fa_nr ? " · FA " + i.letzter.fa_nr : "") : "noch nie geplant"}</b></span>
      </div>
      <div className="pdfreihe ri-info__knoepfe">
        <button className="knopf knopf--klein" data-richten-zeichnung={hoco}
          onClick={() => dokZeigen({ art: "zeichnung", titel: "Zeichnung " + hoco, adresse: i.teil.zeichnung_url, hoco })}>Zeichnung</button>
        {i.wbg && <button className="knopf knopf--klein" data-richten-wbg={hoco}
          onClick={() => dokZeigen({ art: "wbg", titel: "WBG " + (i.wbg.fa_nr || hoco), adresse: i.wbg.wbg_url, hoco, auftragId: i.wbg.id, fa: i.wbg.fa_nr })}>WBG</button>}
        {i.ww && <button className="knopf knopf--klein hocoteil__anhang--wz" data-richten-ww={hoco}
          onClick={() => protokollWwZeigen(i.ww.id)}>Protokoll WW{i.ww.fa_nr ? " (FA " + i.ww.fa_nr + ")" : ""}</button>}
      </div>
    </div>
  );
}

// Zuletzt bearbeitete Blätter. Das Einlesen im Hintergrund legt Blätter
// mit erstellt_am = geaendert_am an; erst ein Speichern von Hand oder
// „EB OK“ macht daraus ein bearbeitetes.
async function letzteLaden(typIds) {
  if (!typIds.length) return [];
  const r = await alt.db.from("einrichtblatt_app").select("hoco_nr,type_id,gut_am,gut_von,erstellt_am,geaendert_am,geaendert_von")
    .in("type_id", typIds).order("geaendert_am", { ascending: false }).range(0, 999);
  if (r.error) throw r.error;
  const bearbeitet = (b) => b.gut_am || !b.erstellt_am
    || new Date(b.geaendert_am) - new Date(b.erstellt_am) > 5000;
  return (r.data || []).filter(bearbeitet);
}

// HOCO Nummern zur Suche, je mit allen Typen, die ein Blatt haben
async function sucheLaden(q) {
  if (q.trim().length < 2) return null;
  const db = alt.db;
  const mu = muster(q);
  const [app, typ, teile] = await Promise.all([
    db.from("einrichtblatt_app").select("hoco_nr,type_id,gut_am").ilike("hoco_nr", mu).limit(300),
    db.from("hoco_type_data").select("hoco_nr,type_id,blatt_url").ilike("hoco_nr", mu).limit(300),
    db.from("hoco_parts").select("hoco_nr,bezeichnung").ilike("hoco_nr", mu).limit(60),
  ]);
  const nr = new Map();
  const holen = (h) => { if (!nr.has(h)) nr.set(h, { hoco: h, bez: "", typen: new Map() }); return nr.get(h); };
  for (const p of teile.data || []) holen(p.hoco_nr).bez = p.bezeichnung || "";
  for (const x of typ.data || []) if (x.blatt_url) {
    const e = holen(x.hoco_nr); const t = e.typen.get(x.type_id) || {}; t.excel = x.blatt_url; e.typen.set(x.type_id, t);
  }
  for (const b of app.data || []) {
    const e = holen(b.hoco_nr); const t = e.typen.get(b.type_id) || {}; t.app = b; e.typen.set(b.type_id, t);
  }
  // Genau getroffen zuerst, sonst nach Nummer
  const ziel = roh(q);
  return [...nr.values()].sort((a, b) => (roh(b.hoco) === ziel) - (roh(a.hoco) === ziel)
    || a.hoco.localeCompare(b.hoco, "de", { numeric: true })).slice(0, 40);
}

function Stand({ app, excel }) {
  if (app && app.gut_am) return <span className="ri-stand ri-stand--gut">In der App, bestätigt</span>;
  if (app) return <span className="ri-stand ri-stand--offen">In der App, noch nicht bestätigt</span>;
  if (excel) return <span className="ri-stand">Nur Excel</span>;
  return <span className="ri-stand ri-stand--keins">Kein Einrichtblatt</span>;
}

const knopfText = (darf, app, excel) => !darf ? "Ansehen" : app ? "Bearbeiten" : excel ? "Excel einlesen" : "Neu anlegen";

// Öffnen zum Bearbeiten; ohne Blatt in der App liest es sich dort selbst
// aus dem Excel vor (seit 1.178.0)
async function oeffnen(hoco, typId) {
  if (!hoco || !typId) return;
  try { await einrichtblattAppOeffnen(hoco, typId, { bearbeiten: true }); }
  catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

// Parks wie in der Produktion (nur die eigenen), darin die Typen ihrer
// Maschinen als Block in der Reihenfolge der Planwand
function parkTypen(parks, maschinen) {
  return parks.map((p) => {
    const typen = [];
    for (const m of maschinen) if (m.park_id === p.id && m.type_id && !typen.includes(m.type_id)) typen.push(m.type_id);
    return { id: p.id, name: p.name, typen };
  }).filter((p) => p.typen.length);
}

export default function Richten() {
  const prod = alt.prod;
  const [suche, setSuche] = useState(gemerkt.suche);
  // Filter nach Typ (seit 1.183.0, Wunsch Patrick 25. Oktober 2026)
  const [typWahl, setTypWahl] = useState(gemerkt.typ);
  // Nur Blätter, die noch nicht bestätigt sind (seit 1.1087.0)
  const [nurOffen, setNurOffen] = useState(gemerkt.nurOffen);
  const frage = useVerzoegert(suche, 250);
  const feld = useRef(null);
  useEffect(() => { Object.assign(gemerkt, { suche, typ: typWahl, nurOffen }); }, [suche, typWahl, nurOffen]);
  // Am Computer gleich ins Suchfeld tippen; am Tablet nicht, sonst
  // springt die Tastatur auf
  useEffect(() => { if (feld.current && matchMedia("(pointer: fine)").matches) feld.current.focus(); }, []);
  const typen = prod.typen || [];
  const typName = (id) => ((typen.find((t) => t.id === id) || {}).name || "");
  const darf = alt.darfSchreiben();

  const maschinen = prod.maschinen || [];
  const gruppen = parkTypen(prod.parks || [], maschinen);
  const typIds = [...new Set(gruppen.flatMap((p) => p.typen))];
  const filter = typIds.includes(typWahl) ? typWahl : null;
  const passt = (t) => !filter || t === filter;
  const { daten: letzte, neu } = useDaten(() => letzteLaden(typIds), [typIds.join(",")]);
  // Was an den eigenen Maschinen läuft und bald kommt (seit 1.1087.0)
  const parkIds = new Set(gruppen.map((p) => p.id));
  const lage = lageBerechnen(maschinen.filter((m) => parkIds.has(m.park_id) && m.type_id));
  // Die sichtbaren zuletzt bearbeiteten je Typ
  const letzteJe = (t) => (letzte || []).filter((b) => b.type_id === t && (!nurOffen || !b.gut_am)).slice(0, filter ? 30 : JE_TYP);
  const sichtbar = typIds.filter(passt).flatMap(letzteJe);
  const hocos = [...new Set([...sichtbar.map((b) => b.hoco_nr), ...lage.laeuft.map((x) => x.j.job_number), ...lage.bald.map((x) => x.j.job_number)])].sort();
  const personen = [...new Set(sichtbar.map((b) => b.geaendert_von || b.gut_von))].sort();
  const { daten: zusatz, neu: zusatzNeu } = useDaten(() => zusatzLaden(hocos, personen), [hocos.join(","), personen.join(",")]);
  const q = roh(frage);
  const { daten: treffer, neu: sucheNeu, laedt: sucheLaedt } = useDaten(() => sucheLaden(frage), [frage]);

  // Nach dem Schliessen des Blatts die Listen neu holen
  const bearbeiten = async (h, t) => {
    await oeffnen(h, t);
    const takt = setInterval(() => {
      if (!document.querySelector(".eba-huelle")) { clearInterval(takt); neu(); sucheNeu(); zusatzNeu(); }
    }, 800);
  };
  // Wo läuft eine HOCO Nr. gerade? Steht bei Treffern und Letzten dabei
  const anMaschine = (h, t) => maschinen.filter((m) => m.type_id === t && (auftragDran(m) || {}).job_number === h)
    .map((m) => m.machine_number || m.name).join(", ");

  return (
    <div className="ri" data-richten="">
      <div className="ri-suchkopf">
        <input ref={feld} type="search" inputMode="search" enterKeyHint="search" className="ri-eingabe ri-suchfeld"
          data-richten-suche="" placeholder="HOCO Nr. suchen, z. B. 10844-0049" value={suche}
          onChange={(e) => setSuche(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape" && suche) { e.preventDefault(); setSuche(""); } }} />
        {suche && <button className="ri-leeren" aria-label="Suche leeren" onClick={() => { setSuche(""); feld.current && feld.current.focus(); }}>✕</button>}
      </div>
      {typIds.length >= 2 && <div className="typwahl ri-typwahl" role="group" aria-label="Nach Maschinentyp filtern">
        <button className={"typwahl__knopf" + (!filter ? " aktiv" : "")} data-richten-typfilter=""
          aria-pressed={!filter} onClick={() => setTypWahl(null)}>Alle</button>
        {[...typIds].sort((a, b) => typName(a).localeCompare(typName(b), "de", { numeric: true })).map((t) => (
          <button key={t} className={"typwahl__knopf" + (filter === t ? " aktiv" : "")} data-richten-typfilter={t}
            aria-pressed={filter === t} onClick={() => setTypWahl(filter === t ? null : t)}>{typName(t)}</button>))}
        <button className={"typwahl__knopf ri-nuroffen" + (nurOffen ? " aktiv" : "")} data-richten-nuroffen=""
          aria-pressed={nurOffen} onClick={() => setNurOffen(!nurOffen)}>Nur nicht bestätigt</button>
      </div>}

      {q.length >= 2 ? (
        <div className="karte ri-karte" data-richten-treffer="">
          <h2>HOCO Nr.</h2>
          <div className="ri-liste">
            {(treffer || []).map((t) => <Treffer key={t.hoco} t={t} typen={typen} typName={typName} darf={darf} passt={passt}
              anMaschine={anMaschine} bearbeiten={bearbeiten}
              offen={treffer.length <= 3 || roh(t.hoco) === q} />)}
            {treffer && !treffer.length && !sucheLaedt && <p className="ri-leer">Keine HOCO Nr. gefunden.
              {darf && /^\d{5}-?\d{4}$/.test(frage.trim()) && <> Neu anlegen: <NeuFuerTyp hoco={frage.trim().replace(/^(\d{5})-?/, "$1-")}
                typen={typen} vorhanden={new Map()} bearbeiten={bearbeiten} /></>}</p>}
            {!treffer && <p className="ri-leer">Wird gesucht …</p>}
          </div>
        </div>
      ) : (<>
        <Zahlen letzte={(letzte || []).filter((b) => typIds.includes(b.type_id) && passt(b.type_id))}
          lage={{ laeuft: lage.laeuft.filter((x) => passt(x.m.type_id)), bald: lage.bald.filter((x) => passt(x.m.type_id)) }}
          zusatz={zusatz} nurOffen={nurOffen} setNurOffen={setNurOffen} />
        <Lage lage={lage} zusatz={zusatz} typName={typName} darf={darf} bearbeiten={bearbeiten} nurOffen={nurOffen} passt={passt} />
        <div className="karte ri-karte" data-richten-letzte="">
          <h2>Zuletzt bearbeitet</h2>
          {!letzte && <p className="ri-leer">Wird geladen …</p>}
          {letzte && gruppen.map((p) => {
            const typenMit = p.typen.filter(passt).map((t) => ({ t, liste: letzteJe(t) }))
              .filter((x) => x.liste.length);
            if (!typenMit.length) return null;
            // Heisst der einzige Typ gleich wie der Park, nur einmal (vorher
            // „INDEX“ und darunter „Index“)
            const gleich = (t) => typName(t).trim().toLowerCase() === String(p.name || "").trim().toLowerCase();
            return (
              <div key={p.id} className="ri-park" data-richten-park={p.id}>
                <h3 className="ri-park__name">{p.name}</h3>
                {typenMit.map(({ t, liste }) => (
                  <div key={t} className="ri-typ" data-richten-typ-gruppe={t}>
                    {!(typenMit.length === 1 && gleich(t)) && <h4 className="ri-typ__name">{typName(t)}</h4>}
                    <div className="ri-liste">{liste.map((b) => {
                      const wo = anMaschine(b.hoco_nr, t);
                      const teil = zusatz && zusatz.teil.get(b.hoco_nr);
                      const wer = zusatz && zusatz.person.get(b.geaendert_von || b.gut_von);
                      return (
                        <div key={b.hoco_nr} className="ri-zeile ri-zeile--letzte" data-richten-letzt={b.hoco_nr}>
                          <Vorschau hoco={b.hoco_nr} url={teil && teil.zeichnung_url} />
                          <span className="ri-auftrag"><b>{b.hoco_nr}</b>{wo && <small>läuft auf {wo}</small>}
                            {teil && teil.bezeichnung && <small className="ri-bez">{teil.bezeichnung}</small>}</span>
                          <span><Stand app={b} /></span>
                          <span><small>{alt.datumZeitKurz(b.geaendert_am)}</small>
                            {wer && <small data-richten-wer={b.hoco_nr}>{wer}</small>}</span>
                          <span className="ri-knopf"><button className="knopf knopf--klein" data-richten-bearbeiten={b.hoco_nr}
                            onClick={() => bearbeiten(b.hoco_nr, t)}>{darf ? "Bearbeiten" : "Ansehen"}</button></span>
                        </div>
                      );
                    })}</div>
                  </div>
                ))}
              </div>
            );
          })}
          {letzte && !sichtbar.length &&
            <p className="ri-leer">{nurOffen ? "Alle bearbeiteten Blätter sind bestätigt." : "Noch kein Blatt bearbeitet. Such oben nach der HOCO Nr."}</p>}
        </div>
      </>)}

      <p className="ri-erklaerung">Hier änderst du die Einrichtblätter in der App. Im Pad Mode sind sie nur zum Lesen
        und erscheinen dort erst, wenn jemand „EB OK“ gedrückt hat.</p>
    </div>
  );
}

// Eine HOCO Nr. mit allen ihren Blättern
function Treffer({ t, typen, typName, darf, passt, anMaschine, bearbeiten, offen }) {
  const [zeiten, setZeiten] = useState({});
  const [infoAuf, setInfoAuf] = useState(!!offen);
  const liste = [...t.typen.entries()].filter(([typId]) => passt(typId)).sort((a, b) => typName(a[0]).localeCompare(typName(b[0]), "de"));
  return (
    <div className="ri-treffer" data-richten-hoco-treffer={t.hoco}>
      <div className="ri-treffer__kopf"><b>{t.hoco}</b>{t.bez && <small>{t.bez}</small>}</div>
      {/* Bei vielen Treffern erst auf Tipp, damit nicht 40 Teile auf einmal laden */}
      {infoAuf ? <RustInfo hoco={t.hoco} zeit={setZeiten} />
        : <button className="knopf knopf--klein" data-richten-info-auf={t.hoco} onClick={() => setInfoAuf(true)}>ⓘ Infos zum Teil</button>}
      {liste.map(([typId, x]) => {
        const wo = anMaschine(t.hoco, typId);
        return (
          <div key={typId} className="ri-zeile ri-zeile--treffer" data-richten-treffer-typ={typId}>
            <span className="ri-maschine">{typName(typId) || "Unbekannter Typ"}{wo && <small>läuft auf {wo}</small>}
              {zeiten[typId] && <small data-richten-stueckzeit={typId}>Stückzeit {stueckzeitText(zeiten[typId])}</small>}</span>
            <span><Stand app={x.app} excel={x.excel} /></span>
            <span className="ri-knopf">{(x.app || darf) &&
              <button className="knopf knopf--klein" data-richten-bearbeiten={t.hoco}
                onClick={() => bearbeiten(t.hoco, typId)}>{knopfText(darf, x.app, x.excel)}</button>}</span>
          </div>
        );
      })}
      {!liste.length && <p className="ri-leer">Noch kein Einrichtblatt.</p>}
      {darf && <div className="ri-treffer__neu"><NeuFuerTyp hoco={t.hoco} typen={typen} vorhanden={t.typen} bearbeiten={bearbeiten} /></div>}
    </div>
  );
}

// Blatt für einen Typ, der bei dieser HOCO Nr. noch keins hat
function NeuFuerTyp({ hoco, typen, vorhanden, bearbeiten }) {
  const frei = typen.filter((x) => !vorhanden.has(x.id));
  if (!frei.length) return null;
  return (
    <select className="ri-eingabe" data-richten-neu={hoco} value="" onChange={(e) => e.target.value && bearbeiten(hoco, e.target.value)}>
      <option value="">+ Blatt für anderen Typ …</option>
      {frei.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
    </select>
  );
}
