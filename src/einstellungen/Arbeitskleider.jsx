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
import { TABELLE, ARTIKEL_TABELLE, STUECKE, wert, traegt, datumCh, artText, artikelSchluessel, laden, artikelLaden, excelHerunterladen, KATEGORIEN, nachKategorie } from "../daten/berufskleider.js";
import { PLANAM } from "../daten/planamGroessen.js";
import { positionOeffnen, werkzeugWaehlen } from "../seiten/bestellungen/PositionFenster.jsx";

// Welcher Unterreiter und welche Person zuletzt offen war
// „Summen für Bestellung“ ist seit 1.1239.0 weg (Patrick: „das brauch ich nicht“)
// „Bestellnummern“ ist seit 1.1242.0 der Unterreiter „Artikel“
let merkTeil = "erfassen";
let merkId = null;

const TEILE = [["erfassen", "Erfassen"], ["uebersicht", "Übersicht"], ["artikel", "Artikel"], ["groessen", "Grössentabelle"]];

export default function Arbeitskleider() {
  const [liste, setListe] = useState(null);
  const [teil, setTeil] = useState(merkTeil);
  const [id, setId] = useState(merkId);
  const [filter, setFilter] = useState("");
  const [artikel, setArtikel] = useState([]);
  // Eingeklappte Kategorien je Gerät (seit 1.1243.0, Patrick: „man soll
  // Kategorien einklappen können, dass man nicht zu viel auf einmal sieht“)
  const [zu, setZu] = useState(() => { try { return JSON.parse(localStorage.getItem("hofer.bk.zu")) || []; } catch (f) { return []; } });
  const umklappen = (k) => setZu((z) => {
    const n = z.includes(k) ? z.filter((x) => x !== k) : [...z, k];
    try { localStorage.setItem("hofer.bk.zu", JSON.stringify(n)); } catch (f) { /* dann nur bis zum Neuladen */ }
    return n;
  });
  const katName = (k) => (KATEGORIEN.find(([x]) => x === k) || [, k])[1];
  const katKopf = (k, anzahl, imTisch) => {
    const offen = !zu.includes(k);
    const knopf = (
      <button type="button" className="bk__kategorie" data-bk-kat={k || "ohne"} aria-expanded={offen} onClick={(e) => { e.stopPropagation(); umklappen(k); }}>
        <span>{offen ? "▾" : "▸"}</span> {katName(k)} <small>({anzahl})</small></button>);
    return imTisch ? <tr key={"k" + k} className="bk__archivkopf"><td colSpan={STUECKE.length + 1}>{knopf}</td></tr> : knopf;
  };
  // Immer der neuste Stand: zwei schnelle Änderungen (Feld verlassen und
  // gleich das nächste ändern) dürfen sich nicht gegenseitig überschreiben
  const stand = useRef(null);
  stand.current = liste;

  const artikelNeu = () => artikelLaden().then(setArtikel).catch(() => setArtikel([]));
  const neuLaden = () => {
    artikelNeu();
    return laden().then(setListe).catch((f) => { setListe([]); alt.meldung(alt.fehlertext(f), "fehler"); });
  };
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

  const kategorieAendern = async (p, kategorie) => {
    setListe((l) => l.map((x) => (x.id === p.id ? { ...x, kategorie } : x)));
    const { error } = await alt.db.from(TABELLE).update({ kategorie }).eq("id", p.id);
    if (error) { alt.meldung("Kategorie geht noch nicht: sql/berufskleider.sql einspielen. " + alt.fehlertext(error), "fehler"); neuLaden(); return; }
    alt.merkeSchritt("Arbeitskleider: Kategorie " + p.name, alt.rueckSetz(TABELLE, { kategorie: p.kategorie || "" }, { id: p.id }));
  };

  const neuePerson = async () => {
    const { data, error } = await alt.db.from(TABELLE).insert({ name: "Neue Person", daten: {} }).select("*").single();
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
              {nachKategorie(liste).filter((p) => (p.name || "").toLowerCase().includes(filter.toLowerCase())).map((p, i, alle) => {
                const n = STUECKE.filter((s) => traegt(p, s)).length;
                // Überschrift, wo eine neue Kategorie beginnt; eingeklappt nur
                // die Überschrift (beim Suchen immer alles offen)
                const kat = p.kategorie || "", neueKat = i === 0 || (alle[i - 1].kategorie || "") !== kat;
                const versteckt = !filter && zu.includes(kat);
                if (versteckt && !neueKat) return null;
                return (
                  <li key={p.id}>
                    {neueKat && katKopf(kat, alle.filter((x) => (x.kategorie || "") === kat).length)}
                    {!versteckt && <button className={"bk__person" + (person && p.id === person.id ? " aktiv" : "")} onClick={() => waehlen(p.id)}>
                      <span>{p.name || "(ohne Name)"}</span>
                      <span className={"bk__zahl" + (n ? "" : " bk__zahl--leer")} title={n + " Kleidungsstücke angekreuzt"}>{n}</span>
                    </button>}
                  </li>);
              })}
            </ul>
            <button className="knopf knopf--klein" id="bk-neu" onClick={neuePerson}>+ Person</button>
          </aside>
          {person ? <Bearbeiten key={person.id} p={person} artikel={artikel} artikelNeu={artikelNeu} feldAendern={feldAendern} nameAendern={nameAendern} kategorieAendern={kategorieAendern} entfernen={entfernen} />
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
                {nachKategorie(liste).map((p, i, alle) => [
                  (i === 0 || (alle[i - 1].kategorie || "") !== (p.kategorie || "")) &&
                    katKopf(p.kategorie || "", alle.filter((x) => (x.kategorie || "") === (p.kategorie || "")).length, true),
                  !zu.includes(p.kategorie || "") && <tr key={p.id} onClick={() => { waehlen(p.id); teilWaehlen("erfassen"); }}>
                    <td className="bk__name">{p.name}</td>
                    {STUECKE.map((s) => {
                      if (!traegt(p, s)) return <td key={s.k} className="bk__s">–</td>;
                      const g = wert(p, s.k, "g"), rest = [artText(artikel, s, wert(p, s.k, "a")), wert(p, s.k, "n") && wert(p, s.k, "n") + "×",
                        wert(p, s.k, "d") && datumCh(wert(p, s.k, "d"))].filter(Boolean).join(" · ");
                      // Antippen der Art legt sie wie im Pad Mode in die Bestellungen (Offen)
                      const art = artikel.find((x) => x.stueck === s.k && artikelSchluessel(x) === wert(p, s.k, "a"));
                      return <td key={s.k}><b className="bk__g">{g || "?"}</b>{rest && <span className="bk__s"> {rest}</span>}
                        {art && <button type="button" className="bk__bestell" title={"Bestellen: " + art.bezeichnung} data-bk-bestellen-ueb={s.k}
                          onClick={(e) => { e.stopPropagation(); bkBestellen(art, { name: p.name, stueck: s.t, groesse: g, anzahl: +wert(p, s.k, "n") || 1 }, artikelNeu); }}>🛒</button>}</td>;
                    })}
                  </tr>])}
              </tbody>
            </table>
          </div>
        </>
      )}

      {teil === "artikel" && <ArtikelListe artikel={artikel} neu={artikelNeu} />}
      {teil === "groessen" && <Groessentabelle />}
    </section>
  );
}

function Bearbeiten({ p, artikel, artikelNeu, feldAendern, nameAendern, kategorieAendern, entfernen }) {
  const [name, setName] = useState(p.name);
  useEffect(() => setName(p.name), [p.name]);

  const feld = (s, fk) => {
    const v = wert(p, s.k, fk), id = "bk-" + s.k + "-" + fk;
    const weiter = (e) => feldAendern(p, s.k, fk, e.target.value);
    if (fk === "n") return <input key={id + v} id={id} aria-label={s.t + " Anzahl"} type="number" min="0" step="1" inputMode="numeric" placeholder="–" defaultValue={v} onBlur={(e) => { if (e.target.value !== v) weiter(e); }} />;
    if (fk === "d") return <input id={id} aria-label={s.t + " zuletzt bezogen"} type="date" value={v} onChange={weiter} />;
    if (fk === "a") {
      // Artikel zu diesem Kleidungsstück zur Auswahl, archivierte nur,
      // wenn die Person ihn schon hat; ohne Artikel freier Text
      const zum = artikel.filter((x) => x.stueck === s.k);
      if (!zum.length) return <input key={id + v} id={id} aria-label={s.t + " Art"} type="text" placeholder="z. B. Farbe, Modell" defaultValue={v} onBlur={(e) => { if (e.target.value.trim() !== v) feldAendern(p, s.k, fk, e.target.value.trim()); }} />;
      const bekannt = zum.some((x) => artikelSchluessel(x) === v);
      return (
        <select id={id} aria-label={s.t + " Art"} value={v} onChange={weiter}>
          <option value="">–</option>
          {v && !bekannt && <option value={v}>{v}</option>}
          {zum.filter((x) => !x.archiv || artikelSchluessel(x) === v).map((x) => (
            <option key={x.id} value={artikelSchluessel(x)}>
              {[x.nummer, x.bezeichnung + (x.groesse ? " " + x.groesse : "")].filter(Boolean).join(" · ")}{x.archiv ? " (Archiv)" : ""}</option>))}
        </select>);
    }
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
        <label className="bk__kat-wahl">Kategorie
          <select id="bk-kategorie" value={p.kategorie || ""} onChange={(e) => kategorieAendern(p, e.target.value)}>
            {KATEGORIEN.map(([k, t]) => <option key={k} value={k}>{k ? t : "–"}</option>)}
            {p.kategorie && !KATEGORIEN.some(([k]) => k === p.kategorie) && <option value={p.kategorie}>{p.kategorie}</option>}
          </select></label>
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
        <div className="bk__zeile bk__zeile--kopf"><span>Kleidungsstück</span><span>Grösse</span><span>Art</span><span>Anzahl</span><span>Zuletzt bezogen</span><span></span></div>
        {getragen.map((s) => {
          // Gibt es zur gewählten Grösse einen eigenen Artikel, steht seine Nummer darunter
          const g = wert(p, s.k, "g");
          const nr = g && artikel.find((x) => x.stueck === s.k && x.groesse === g && x.nummer && !x.archiv);
          return (
            <div key={s.k} className="bk__zeile bk__zeile--voll" data-stueck={s.k}>
              <span className="bk__stueck">{s.t}{nr && <small>{(nr.lieferant ? nr.lieferant + " " : "Nr. ") + nr.nummer}</small>}</span>
              <span>{feld(s, "g")}</span>
              <span>{feld(s, "a")}</span>
              <span>{feld(s, "n")}</span>
              <span>{feld(s, "d")}</span>
              <span><button className="knopf knopf--klein" data-bk-bestellen={s.k} title="In Bestellungen → Offen legen, wie im Pad Mode"
                onClick={() => {
                  // Gewählte Art, sonst der Artikel zur Grösse, sonst der einzige des Stücks
                  const a = wert(p, s.k, "a");
                  const zum = artikel.filter((x) => x.stueck === s.k && !x.archiv);
                  const art = artikel.find((x) => x.stueck === s.k && artikelSchluessel(x) === a)
                    || (g && zum.find((x) => x.groesse === g)) || (zum.length === 1 ? zum[0] : null);
                  bkBestellen(art, { name: p.name, stueck: s.t + (art ? "" : a ? " " + a : ""), groesse: g, anzahl: +wert(p, s.k, "n") || 1 }, artikelNeu);
                }}>Bestellen</button></span>
            </div>);
        })}
      </> : <p className="leer">Noch nichts angekreuzt. Oben ankreuzen, welche Kleider diese Person hat.</p>}
    </div>
  );
}

// Unterreiter „Artikel“ (seit 1.1242.0, seit 1.1243.0 wie im Pad Mode):
// Neuer Artikel über das Fenster der Bestellungen, Bestellen, Bearbeiten, Archiv, Löschen mit einer Nachfrage;
// archivierte stehen grau darunter
function ArtikelListe({ artikel, neu }) {
  const [archivZeigen, setArchivZeigen] = useState(true);
  const stueckName = (k) => (STUECKE.find((s) => s.k === k) || {}).t || "Allgemein";

  // Neuer Artikel wie im Pad Mode (seit 1.1243.0, Patrick: „mach die
  // Artikel und Bestellung gleich wie beim Pad Mode“): zuerst im Fenster
  // der Bestellungen suchen oder neu anlegen (werkzeugWaehlen), dann nur
  // noch Kleidungsstück und Grösse dazu
  const neuerArtikel = async () => {
    const h = await werkzeugWaehlen();
    if (!h) return;
    const w = await zuordnen(null, h);
    if (!w) return;
    const zeile = Object.assign(ausHauptartikel(h), w);
    const { data, error } = await alt.db.from(ARTIKEL_TABELLE).insert(zeile).select("id").single();
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: neuer Artikel " + zeile.bezeichnung, alt.rueckWeg(ARTIKEL_TABELLE, { id: data.id }));
    alt.meldung("Artikel gespeichert.", "gut");
    neu();
  };

  // Kleidungsstück, Grösse und Archiv eines Artikels
  const zuordnen = (a, h) => alt.dialogFelder({
    titel: a ? "Artikel bearbeiten" : "Artikel zuordnen",
    text: [(a || {}).nummer || (h || {}).article_number, (a || {}).bezeichnung || (h || {}).name].filter(Boolean).join(" · "),
    felder: [
      { name: "stueck", label: "Kleidungsstück", wert: a ? a.stueck : "", auswahl: [["", "Allgemein (z. B. Besticken)"], ...STUECKE.map((s) => [s.k, s.t])] },
      { name: "groesse", label: "Grösse", wert: a ? a.groesse : "", hinweis: "Nur, wenn die Nummer je Grösse anders ist, sonst leer lassen." },
      { name: "archiv", label: "Archiv (nicht mehr zur Auswahl)", typ: "haken", wert: a ? a.archiv : false },
    ],
  });

  const bearbeiten = async (a) => {
    const w = await zuordnen(a);
    if (!w) return;
    const vorher = {}; Object.keys(w).forEach((k) => { vorher[k] = a[k]; });
    const { error } = await alt.db.from(ARTIKEL_TABELLE).update(w).eq("id", a.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: Artikel " + a.bezeichnung, alt.rueckSetz(ARTIKEL_TABELLE, vorher, { id: a.id }));
    neu();
  };

  const loeschen = async (a) => {
    const ja = await alt.nachfragen({ titel: "Artikel löschen",
      text: "Soll „" + [a.nummer, a.bezeichnung].filter(Boolean).join(" · ") + "“ gelöscht werden? Wer ihn hat, behält den Eintrag."
        + " Soll er nur nicht mehr zur Auswahl stehen, besser ins Archiv legen.",
      bestaetigen: "Löschen", gefahr: true });
    if (!ja) return;
    const vorher = await alt.rueckSichern(ARTIKEL_TABELLE, { id: a.id });
    const { error } = await alt.db.from(ARTIKEL_TABELLE).delete().eq("id", a.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: Artikel " + a.bezeichnung + " gelöscht", alt.rueckRein(ARTIKEL_TABELLE, vorher));
    neu();
  };

  const archivUmschalten = async (a) => {
    const { error } = await alt.db.from(ARTIKEL_TABELLE).update({ archiv: !a.archiv }).eq("id", a.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: Artikel " + a.bezeichnung + (a.archiv ? " aus dem Archiv" : " ins Archiv"),
      alt.rueckSetz(ARTIKEL_TABELLE, { archiv: a.archiv }, { id: a.id }));
    neu();
  };

  const zeile = (a) => (
    <tr key={a.id} className={a.archiv ? "bk__archiv" : ""} data-artikel={a.nummer || a.bezeichnung}>
      <td className="bk__name">{a.nummer}</td>
      <td>{a.bezeichnung}{a.beschreibung && <small className="bk__beschr">{a.beschreibung}</small>}</td>
      <td>{stueckName(a.stueck)}</td>
      <td>{a.groesse}</td>
      <td>{a.lieferant}</td>
      <td className="bk__knoepfe">
        <button className="knopf knopf--klein" data-bk-bestellen="" onClick={() => bkBestellen(a, null, neu)}>Bestellen</button>
        <button className="knopf knopf--klein knopf--still" title="Bearbeiten" data-bk-bearbeiten="" onClick={() => bearbeiten(a)}>✎</button>
        <button className="knopf knopf--klein knopf--still" data-bk-archiv="" title={a.archiv ? "Aus dem Archiv holen" : "Ins Archiv"} onClick={() => archivUmschalten(a)}>{a.archiv ? "↩" : "🗄"}</button>
        <button className="knopf knopf--klein knopf--still" title="Löschen" data-bk-loeschen="" onClick={() => loeschen(a)}>✕</button>
      </td>
    </tr>);
  const aktiv = artikel.filter((a) => !a.archiv), archiv = artikel.filter((a) => a.archiv);
  const kopf = <thead><tr><th>Artikelnummer</th><th>Bezeichnung</th><th>Kleidungsstück</th><th>Grösse</th><th>Lieferant</th><th></th></tr></thead>;

  return (
    <div className="bk__artikel">
      <div className="bk__artikel-leiste">
        <button className="knopf knopf--klein knopf--haupt" id="bk-artikel-neu" onClick={neuerArtikel}>+ Neuer Artikel</button>
        {archiv.length > 0 && (
          <label className="feld-haken"><input type="checkbox" checked={archivZeigen} onChange={(e) => setArchivZeigen(e.target.checked)} /><span>Archiv zeigen ({archiv.length})</span></label>)}
      </div>
      <div className="bk__rollen">
        <table className="tabelle bk__tabelle bk__artikeltabelle">
          {kopf}
          <tbody>
            {aktiv.length ? aktiv.map(zeile) : <tr><td colSpan={6} className="leer">Noch keine Artikel.</td></tr>}
            {archivZeigen && archiv.length > 0 && <tr className="bk__archivkopf"><td colSpan={6}>Archiv (nicht mehr bestellen)</td></tr>}
            {archivZeigen && archiv.map(zeile)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Unterreiter „Grössentabelle“ (seit 1.1242.0): Körpermasstabelle Planam
function Groessentabelle() {
  return (
    <div className="bk__groessen">
      <p className="es-gruppe__text">Körpermasstabelle Planam, Warnschutz- und Arbeitskleidung. Alle Masse in cm, nur für Planam-Produkte.</p>
      {PLANAM.map((t) => (
        <div key={t.titel} className="bk__groesse">
          <h3>{t.titel}</h3>
          <div className="bk__rollen">
            <table className="tabelle bk__tabelle bk__masse">
              <thead><tr><th>{t.kopf}</th>{t.groessen.map((g) => <th key={g}>{g}</th>)}</tr></thead>
              <tbody>{t.zeilen.map(([name, ...w]) => (
                <tr key={name}><td className="bk__name">{name}</td>{w.map((x, i) => <td key={i}>{x}</td>)}</tr>))}</tbody>
            </table>
          </div>
        </div>))}
    </div>
  );
}

// Felder aus dem Artikel der Bestellungen (artikel_uebersicht)
function ausHauptartikel(h) {
  return { artikel_id: h.id, nummer: h.article_number || "", bezeichnung: h.name || "",
    lieferant: h.supplier_name || "", beschreibung: h.description || "" };
}

// Bestellen wie im Pad Mode: Fenster „Neue Bestellposition“ mit dem
// Artikel, Ziel „Anderes“ mit dem Namen der Person. Ist der Artikel noch
// nicht mit einem Artikel der Bestellungen verbunden (die alten BRW-
// Nummern), zuerst dort suchen oder anlegen und die Verbindung merken.
async function bkBestellen(a, info, neu) {
  let h = null;
  if (a && a.artikel_id) {
    const r = await alt.db.from("artikel_uebersicht").select("*").eq("id", a.artikel_id).maybeSingle();
    h = r && r.data;
  }
  if (!h) {
    h = await werkzeugWaehlen({ suche: a ? (a.nummer || a.bezeichnung) : "" });
    if (!h) return;
    if (a) {
      const { error } = await alt.db.from(ARTIKEL_TABELLE).update(ausHauptartikel(h)).eq("id", a.id);
      if (error) alt.meldung(alt.fehlertext(error), "warn");
      else if (neu) neu();
    }
  }
  const notiz = info ? ["Arbeitskleider " + info.name, info.stueck, info.groesse && "Grösse " + info.groesse].filter(Boolean).join(", ") : "Arbeitskleider";
  positionOeffnen(null, {
    artikel: h, notiz, menge: info && info.anzahl ? info.anzahl : 1, zielFrei: info ? "Arbeitskleider " + info.name : "Arbeitskleider",
  });
}
