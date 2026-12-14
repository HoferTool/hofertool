// =================================================================
//  EINSTELLUNGEN · ARBEITSKLEIDER (seit 1.1238.0)
//  Wunsch Patrick 14. Dezember 2026: „mach bei Einstellungen einen
//  weiteren Reiter mit Arbeitskleidern, welchen jeder sieht und anpassen
//  kann von jedem“. Alle ausser Externen und Dienst sehen und ändern die
//  Grössen aller Personen. Aufbau nach Patricks Seite „Berufskleider
//  Grössen“: Erfassen (Person links, Stücke rechts), Übersicht, Summen
//  für die Bestellung, Bestellnummern; Excel-Export.
//  Seit 1.1239.0 kreuzt man je Person an, welche Stücke sie trägt; nur
//  diese erscheinen mit Grösse, Art, Anzahl und „zuletzt bezogen“.
//  Jede Änderung wird sofort gespeichert und lässt sich mit Strg + Z
//  zurücknehmen (merkeSchritt).
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt } from "../bruecke.jsx";
import { useSeitenSuche } from "../teile/seitenSuche.js";
import { TABELLE, STUECKE, ARTIKEL, SHORTS_NR, STICK, wert, traegt, datumCh, artText, laden, excelHerunterladen } from "../daten/berufskleider.js";

// Welcher Unterreiter und welche Person zuletzt offen war
// „Summen für Bestellung“ ist seit 1.1239.0 weg (Patrick: „das brauch ich nicht“)
let merkTeil = "erfassen";
let merkId = null;

const TEILE = [["erfassen", "Erfassen"], ["uebersicht", "Übersicht"], ["nummern", "Bestellnummern"]];

export default function Arbeitskleider() {
  const [liste, setListe] = useState(null);
  const [teil, setTeil] = useState(merkTeil);
  const [id, setId] = useState(merkId);
  const [filter, setFilter] = useState("");
  // Immer der neuste Stand: zwei schnelle Änderungen (Feld verlassen und
  // gleich das nächste ändern) dürfen sich nicht gegenseitig überschreiben
  const stand = useRef(null);
  stand.current = liste;

  const neuLaden = () => laden().then(setListe).catch((f) => { setListe([]); alt.meldung(alt.fehlertext(f), "fehler"); });
  useEffect(() => {
    neuLaden();
    // Nach Strg + Z / Wiederholen den Stand aus der Datenbank holen
    window.addEventListener("hofer-rueckgaengig", neuLaden);
    return () => window.removeEventListener("hofer-rueckgaengig", neuLaden);
  }, []);

  const waehlen = (pid) => { merkId = pid; setId(pid); };
  const teilWaehlen = (t) => { merkTeil = t; setTeil(t); };

  useSeitenSuche({
    name: "Arbeitskleider", platzhalter: "Name suchen …",
    eintraege: () => (liste || []).map((p) => ({ titel: p.name || "(ohne Name)", zeile: "Arbeitskleider", p })),
    springen: (x) => { teilWaehlen("erfassen"); waehlen(x.p.id); },
  });

  if (!liste) return <section className="karte es-gruppe"><p className="leer">Arbeitskleider werden geladen …</p></section>;

  const person = liste.find((p) => p.id === id) || liste[0] || null;

  // Ein Feld ändern: nur daten dieser Person schreiben
  const feldAendern = async (alt0, k, fk, v) => {
    const p = (stand.current || []).find((x) => x.id === alt0.id) || alt0;
    if (fk === "n" && v !== "") v = String(Math.max(0, Math.round(+v)));
    const daten = { ...(p.daten || {}), [k]: { ...((p.daten || {})[k] || {}), [fk]: v } };
    if (!v) delete daten[k][fk];
    if (!Object.keys(daten[k]).length) delete daten[k];
    stand.current = (stand.current || []).map((x) => (x.id === p.id ? { ...x, daten } : x));
    setListe(stand.current);
    const { error } = await alt.db.from(TABELLE).update({ daten }).eq("id", p.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); neuLaden(); return; }
    const s = STUECKE.find((x) => x.k === k);
    alt.merkeSchritt("Arbeitskleider " + p.name + ": " + s.t, alt.rueckSetz(TABELLE, { daten: p.daten || {} }, { id: p.id }));
  };

  const nameAendern = async (p, name) => {
    name = name.trim();
    if (name === p.name) return;
    setListe((l) => l.map((x) => (x.id === p.id ? { ...x, name } : x)));
    const { error } = await alt.db.from(TABELLE).update({ name }).eq("id", p.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); neuLaden(); return; }
    alt.merkeSchritt("Arbeitskleider: Name " + p.name, alt.rueckSetz(TABELLE, { name: p.name }, { id: p.id }));
  };

  const neuePerson = async () => {
    const { data, error } = await alt.db.from(TABELLE).insert({ name: "Neue Person", daten: {} }).select("id, name, daten, erstellt_am").single();
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: neue Person", alt.rueckWeg(TABELLE, { id: data.id }));
    setListe((l) => [...l, data]);
    teilWaehlen("erfassen"); waehlen(data.id);
    setTimeout(() => { const f = document.getElementById("bk-name"); if (f) { f.focus(); f.select(); } }, 50);
  };

  const entfernen = async (p) => {
    const ja = await alt.nachfragen({ titel: "Person entfernen",
      text: "Soll „" + (p.name || "(ohne Name)") + "“ mit allen Grössen aus den Arbeitskleidern entfernt werden?",
      bestaetigen: "Entfernen", gefahr: true });
    if (!ja) return;
    const vorher = await alt.rueckSichern(TABELLE, { id: p.id });
    const { error } = await alt.db.from(TABELLE).delete().eq("id", p.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: " + p.name + " entfernt", alt.rueckRein(TABELLE, vorher));
    const rest = liste.filter((x) => x.id !== p.id);
    setListe(rest);
    waehlen(rest[0] ? rest[0].id : null);
  };

  const ohne = liste.filter((p) => !STUECKE.some((s) => traegt(p, s))).length;

  return (
    <section className="karte es-gruppe bk">
      <div className="es-gruppe__kopf">
        <div className="es-gruppe__titel">
          <h2>Arbeitskleider</h2>
          <p className="es-gruppe__text">{liste.length} Personen · {ohne} ohne angekreuzte Kleider. Änderungen werden sofort für alle gespeichert.</p>
        </div>
        <div className="es-gruppe__aktionen">
          <button className="knopf knopf--klein" id="bk-excel"
            onClick={() => excelHerunterladen(liste).catch((f) => alt.meldung("Excel geht nicht: " + alt.fehlertext(f), "fehler"))}>Als Excel</button>
        </div>
      </div>
      <div className="reiter bk__teile" role="tablist">
        {TEILE.map(([k, t]) => (
          <button key={k} role="tab" aria-selected={k === teil} data-bk-teil={k}
            className={"reiter__knopf" + (k === teil ? " aktiv" : "")} onClick={() => teilWaehlen(k)}>{t}</button>))}
      </div>

      {teil === "erfassen" && (
        <div className="bk__erfassen">
          <aside className="bk__personen">
            <input type="search" placeholder="Name suchen …" aria-label="Person suchen" value={filter}
              onChange={(e) => setFilter(e.target.value)} />
            <ul>
              {liste.filter((p) => (p.name || "").toLowerCase().includes(filter.toLowerCase())).map((p) => {
                const n = STUECKE.filter((s) => traegt(p, s)).length;
                return (
                  <li key={p.id}>
                    <button className={"bk__person" + (person && p.id === person.id ? " aktiv" : "")} onClick={() => waehlen(p.id)}>
                      <span>{p.name || "(ohne Name)"}</span>
                      <span className={"bk__zahl" + (n ? "" : " bk__zahl--leer")} title={n + " Kleidungsstücke angekreuzt"}>{n}</span>
                    </button>
                  </li>);
              })}
            </ul>
            <button className="knopf knopf--klein" id="bk-neu" onClick={neuePerson}>+ Person</button>
          </aside>
          {person ? <Bearbeiten key={person.id} p={person} feldAendern={feldAendern} nameAendern={nameAendern} entfernen={entfernen} />
            : <p className="leer">Noch keine Personen erfasst.</p>}
        </div>
      )}

      {teil === "uebersicht" && (
        <>
          <p className="es-gruppe__text">Nur angekreuzte Kleider: fett die Grösse, dahinter Art, Anzahl und wann zuletzt bezogen. Zeile antippen, um die Person zu bearbeiten.</p>
          <div className="bk__rollen">
            <table className="tabelle bk__tabelle">
              <thead>
                <tr><th>Name</th>{STUECKE.map((s) => <th key={s.k}>{s.t}</th>)}</tr>
              </thead>
              <tbody>
                {liste.map((p) => (
                  <tr key={p.id} onClick={() => { waehlen(p.id); teilWaehlen("erfassen"); }}>
                    <td className="bk__name">{p.name}</td>
                    {STUECKE.map((s) => {
                      if (!traegt(p, s)) return <td key={s.k} className="bk__s">–</td>;
                      const g = wert(p, s.k, "g"), rest = [artText(s, wert(p, s.k, "a")), wert(p, s.k, "n") && wert(p, s.k, "n") + "×",
                        wert(p, s.k, "d") && datumCh(wert(p, s.k, "d"))].filter(Boolean).join(" · ");
                      return <td key={s.k}><b className="bk__g">{g || "?"}</b>{rest && <span className="bk__s"> {rest}</span>}</td>;
                    })}
                  </tr>))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {teil === "nummern" && (
        <div className="bk__nummern">
          <table className="tabelle">
            <thead><tr><th>Shorts Planam Norrit (BRW)</th><th>Grösse</th><th>BRW Artikelnr.</th></tr></thead>
            <tbody>{SHORTS_NR.map(([g, nr]) => <tr key={g}><td>Shorts PLANAM NORIT kornblumenblau/schwarz</td><td>{g}</td><td>{nr}</td></tr>)}</tbody>
          </table>
          <table className="tabelle">
            <thead><tr><th>Hoodie / Jacke (BRW)</th><th>BRW Art.</th></tr></thead>
            <tbody>{ARTIKEL.filter((a) => !a[2]).map(([nr, t]) => <tr key={nr}><td>{t}</td><td>{nr}</td></tr>)}</tbody>
          </table>
          <table className="tabelle bk__archiv">
            <thead><tr><th>Archiv Hoodie / Jacke (nicht mehr bestellen)</th><th>BRW Art.</th></tr></thead>
            <tbody>{ARTIKEL.filter((a) => a[2]).map(([nr, t]) => <tr key={nr}><td>{t}</td><td>{nr}</td></tr>)}</tbody>
          </table>
          <div className="bk__stick"><b>HOCO Stick</b>{STICK.map((z) => <div key={z}>{z}</div>)}</div>
        </div>
      )}
    </section>
  );
}

function Bearbeiten({ p, feldAendern, nameAendern, entfernen }) {
  const [name, setName] = useState(p.name);
  useEffect(() => setName(p.name), [p.name]);

  const feld = (s, fk) => {
    const v = wert(p, s.k, fk), id = "bk-" + s.k + "-" + fk;
    const weiter = (e) => feldAendern(p, s.k, fk, e.target.value);
    if (fk === "n") return <input key={id + v} id={id} aria-label={s.t + " Anzahl"} type="number" min="0" step="1" inputMode="numeric" placeholder="–" defaultValue={v} onBlur={(e) => { if (e.target.value !== v) weiter(e); }} />;
    if (fk === "d") return <input id={id} aria-label={s.t + " zuletzt bezogen"} type="date" value={v} onChange={weiter} />;
    if (fk === "a" && s.artikel) {
      // Archivierte nur, wenn die Person ihn schon hat
      const bekannt = ARTIKEL.some((a) => a[0] === v);
      return (
        <select id={id} aria-label={s.t + " Art"} value={v} onChange={weiter}>
          <option value="">–</option>
          {v && !bekannt && <option value={v}>{v}</option>}
          {ARTIKEL.filter((a) => !a[2] || a[0] === v).map(([nr, t, archiv]) => <option key={nr} value={nr}>{nr} · {t}{archiv ? " (Archiv)" : ""}</option>)}
        </select>);
    }
    if (fk === "a") return <input key={id + v} id={id} aria-label={s.t + " Art"} type="text" placeholder="z. B. Farbe, Modell" defaultValue={v} onBlur={(e) => { if (e.target.value.trim() !== v) feldAendern(p, s.k, fk, e.target.value.trim()); }} />;
    const reihe = s.gr.includes(v) || !v ? s.gr : [v, ...s.gr];
    return (
      <select id={id} aria-label={s.t + " Grösse"} value={v} onChange={weiter}>
        <option value="">–</option>
        {reihe.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>);
  };

  const getragen = STUECKE.filter((s) => traegt(p, s));

  return (
    <div className="bk__bearbeiten">
      <div className="bk__kopf">
        <label>Name
          <input id="bk-name" value={name} autoComplete="off" onChange={(e) => setName(e.target.value)}
            onBlur={() => nameAendern(p, name)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} /></label>
        <button className="knopf knopf--klein knopf--gefahr" id="bk-weg" onClick={() => entfernen(p)}>Entfernen</button>
      </div>
      <div className="bk__wahl" role="group" aria-label="Welche Kleider hat diese Person?">
        <div className="bk__wahl-titel">Welche Kleider hat {p.name || "diese Person"}?</div>
        {STUECKE.map((s) => (
          <label key={s.k} className={"bk__haken" + (traegt(p, s) ? " an" : "")}>
            <input type="checkbox" id={"bk-x-" + s.k} checked={traegt(p, s)}
              onChange={(e) => feldAendern(p, s.k, "x", e.target.checked)} />{s.t}</label>))}
      </div>
      {getragen.length ? <>
        <div className="bk__zeile bk__zeile--kopf"><span>Kleidungsstück</span><span>Grösse</span><span>Art</span><span>Anzahl</span><span>Zuletzt bezogen</span></div>
        {getragen.map((s) => {
          const nr = s.k === "shorts" ? SHORTS_NR.find((x) => x[0] === wert(p, "shorts", "g")) : null;
          return (
            <div key={s.k} className="bk__zeile bk__zeile--voll" data-stueck={s.k}>
              <span className="bk__stueck">{s.t}{nr && <small>BRW {nr[1]}</small>}</span>
              <span>{feld(s, "g")}</span>
              <span>{feld(s, "a")}</span>
              <span>{feld(s, "n")}</span>
              <span>{feld(s, "d")}</span>
            </div>);
        })}
      </> : <p className="leer">Noch nichts angekreuzt. Oben ankreuzen, welche Kleider diese Person hat.</p>}
    </div>
  );
}
