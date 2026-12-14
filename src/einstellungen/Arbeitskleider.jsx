// =================================================================
//  EINSTELLUNGEN · ARBEITSKLEIDER (seit 1.1238.0)
//  Wunsch Patrick 14. Dezember 2026: „mach bei Einstellungen einen
//  weiteren Reiter mit Arbeitskleidern, welchen jeder sieht und anpassen
//  kann von jedem“. Alle ausser Externen und Dienst sehen und ändern die
//  Grössen aller Personen. Aufbau nach Patricks Seite „Berufskleider
//  Grössen“: Erfassen (Person links, Stücke rechts), Übersicht, Summen
//  für die Bestellung, Bestellnummern; Excel-Export.
//  Jede Änderung wird sofort gespeichert und lässt sich mit Strg + Z
//  zurücknehmen (merkeSchritt).
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { useSeitenSuche } from "../teile/seitenSuche.js";
import { TABELLE, STUECKE, SPALTEN, ARTIKEL, SHORTS_NR, STICK, wert, hat, datumCh, laden, summen, excelHerunterladen } from "../daten/berufskleider.js";

// Welcher Unterreiter und welche Person zuletzt offen war
let merkTeil = "erfassen";
let merkId = null;

const TEILE = [["erfassen", "Erfassen"], ["uebersicht", "Übersicht"], ["summen", "Summen für Bestellung"], ["nummern", "Bestellnummern"]];

export default function Arbeitskleider() {
  const [liste, setListe] = useState(null);
  const [teil, setTeil] = useState(merkTeil);
  const [id, setId] = useState(merkId);
  const [filter, setFilter] = useState("");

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
  const feldAendern = async (p, k, fk, v) => {
    if (fk === "n" && v !== "") v = String(Math.max(0, Math.round(+v)));
    const daten = { ...(p.daten || {}), [k]: { ...((p.daten || {})[k] || {}), [fk]: v } };
    if (!v) delete daten[k][fk];
    if (!Object.keys(daten[k]).length) delete daten[k];
    setListe((l) => l.map((x) => (x.id === p.id ? { ...x, daten } : x)));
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

  const ohne = liste.filter((p) => !STUECKE.some((s) => hat(p, s))).length;

  return (
    <section className="karte es-gruppe bk">
      <div className="es-gruppe__kopf">
        <div className="es-gruppe__titel">
          <h2>Arbeitskleider</h2>
          <p className="es-gruppe__text">{liste.length} Personen · {ohne} ohne erfasste Grössen. Änderungen werden sofort für alle gespeichert.</p>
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
                const n = STUECKE.filter((s) => hat(p, s)).length;
                return (
                  <li key={p.id}>
                    <button className={"bk__person" + (person && p.id === person.id ? " aktiv" : "")} onClick={() => waehlen(p.id)}>
                      <span>{p.name || "(ohne Name)"}</span>
                      <span className={"bk__zahl" + (n ? "" : " bk__zahl--leer")} title={n + " von " + STUECKE.length + " Kleidungsstücken erfasst"}>{n}/{STUECKE.length}</span>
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
          <p className="es-gruppe__text">Fett = Grösse, grau = Anzahl, Artikel oder Datum. Zeile antippen, um die Person zu bearbeiten.</p>
          <div className="bk__rollen">
            <table className="tabelle bk__tabelle">
              <thead>
                <tr><th rowSpan={2}>Name</th>{STUECKE.map((s) => <th key={s.k} colSpan={s.f.length}>{s.t}</th>)}</tr>
                <tr>{SPALTEN.map(([s, fk, t]) => <th key={s.k + fk}>{t}</th>)}</tr>
              </thead>
              <tbody>
                {liste.map((p) => (
                  <tr key={p.id} onClick={() => { waehlen(p.id); teilWaehlen("erfassen"); }}>
                    <td className="bk__name">{p.name}</td>
                    {SPALTEN.map(([s, fk]) => {
                      const v = wert(p, s.k, fk);
                      return <td key={s.k + fk} className={fk === "g" ? "bk__g" : "bk__s"}>{fk === "d" ? datumCh(v) : v}</td>;
                    })}
                  </tr>))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {teil === "summen" && (
        <>
          <p className="es-gruppe__text">Stückzahl je Grösse über alle Personen (ohne Anzahl = 1 Stück), für Sammelbestellungen.</p>
          <div className="bk__summen">
            {STUECKE.map((s) => {
              const z = summen(liste, s), max = Math.max(1, ...z.map((x) => x[1])), tot = z.reduce((a, x) => a + x[1], 0);
              return (
                <div key={s.k} className="bk__summe">
                  <h3>{s.t}<span>{tot ? tot + " Stk." : ""}</span></h3>
                  {z.length ? z.map(([g, n]) => (
                    <div key={g} className="bk__balken"><span>{g}</span><span style={{ width: (n / max * 100) + "%" }} /><b>{n}</b></div>))
                    : <p className="leer">Noch nichts erfasst.</p>}
                </div>);
            })}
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
            <tbody>{ARTIKEL.map(([nr, t]) => <tr key={nr}><td>{t}</td><td>{nr}</td></tr>)}</tbody>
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
    const f = s.f.find((x) => x[0] === fk);
    if (!f) return <span className="bk__nichts">–</span>;
    const [, lab, art] = f, v = wert(p, s.k, fk), al = s.t + " " + lab, id = "bk-" + s.k + "-" + fk;
    const weiter = (e) => feldAendern(p, s.k, fk, e.target.value);
    if (art === "int") return <input key={id + v} id={id} aria-label={al} type="number" min="0" step="1" inputMode="numeric" placeholder="–" defaultValue={v} onBlur={(e) => { if (e.target.value !== v) weiter(e); }} />;
    if (art === "date") return <input id={id} aria-label={al} type="date" value={v} onChange={weiter} />;
    if (art === "art") {
      const bekannt = ARTIKEL.some((a) => a[0] === v);
      return (
        <select id={id} aria-label={al} value={v} onChange={weiter}>
          <option value="">–</option>
          {v && !bekannt && <option value={v}>{v}</option>}
          {ARTIKEL.map(([nr, t]) => <option key={nr} value={nr}>{nr} · {t}</option>)}
        </select>);
    }
    const reihe = art.includes(v) || !v ? art : [v, ...art];
    return (
      <select id={id} aria-label={al} value={v} onChange={weiter}>
        <option value="">–</option>
        {reihe.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>);
  };

  return (
    <div className="bk__bearbeiten">
      <div className="bk__kopf">
        <label>Name
          <input id="bk-name" value={name} autoComplete="off" onChange={(e) => setName(e.target.value)}
            onBlur={() => nameAendern(p, name)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} /></label>
        <button className="knopf knopf--klein knopf--gefahr" id="bk-weg" onClick={() => entfernen(p)}>Entfernen</button>
      </div>
      <div className="bk__zeile bk__zeile--kopf"><span>Kleidungsstück</span><span>Grösse</span><span>Anzahl</span><span>Artikel / bestellt am</span></div>
      {STUECKE.map((s) => {
        const nr = s.k === "shorts" ? SHORTS_NR.find((x) => x[0] === wert(p, "shorts", "g")) : null;
        const extra = s.f.find((f) => f[0] === "a" || f[0] === "d");
        return (
          <div key={s.k}>
            {s.grp && <div className="bk__gruppe">{s.grp}</div>}
            <div className={"bk__zeile" + (hat(p, s) ? " bk__zeile--voll" : "")} data-stueck={s.k}>
              <span className="bk__stueck">{s.t}{nr && <small>BRW {nr[1]}</small>}</span>
              <span>{feld(s, "g")}</span>
              <span>{feld(s, "n")}</span>
              <span>{extra ? feld(s, extra[0]) : <span className="bk__nichts">–</span>}</span>
            </div>
          </div>);
      })}
    </div>
  );
}
