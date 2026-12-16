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
import { TABELLE, ARTIKEL_TABELLE, STUECKE, wert, traegt, datumCh, artText, artikelSchluessel, laden, artikelLaden, excelHerunterladen, KATEGORIEN, nachKategorie, musterBild } from "../daten/berufskleider.js";
import { formularPdf } from "../daten/berufskleiderPdf.js";
import { PLANAM } from "../daten/planamGroessen.js";
import { positionOeffnen, werkzeugWaehlen } from "../seiten/bestellungen/PositionFenster.jsx";
import { betrachter } from "../teile/Betrachter.jsx";
import { Logo } from "../seiten/bestellungen/teile.jsx";
import Lieferanten from "../seiten/bestellungen/Lieferanten.jsx";

// Welcher Unterreiter und welche Person zuletzt offen war
// „Summen für Bestellung“ ist seit 1.1239.0 weg (Patrick: „das brauch ich nicht“)
// „Bestellnummern“ ist seit 1.1242.0 der Unterreiter „Artikel“
let merkId = null;

// Übersicht ganz links (seit 1.1256.1, Patrick: „übersicht steht ganz links“)
const TEILE = [["uebersicht", "Übersicht"], ["erfassen", "Erfassen"], ["artikel", "Artikel"], ["groessen", "Grössentabelle"],
  // Eigene Lieferantenliste nur für Kleider (seit 1.1257.0)
  ["lieferanten", "Lieferanten"]];

export default function Arbeitskleider() {
  const [liste, setListe] = useState(null);
  // Beim Öffnen immer zuerst die Übersicht (seit 1.1254.2, Patrick: „beim öffnen der
  // arbeitskleider soll immer zuerst die übersicht kommen“)
  const [teil, setTeil] = useState("uebersicht");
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
  const katKopf = (k, anzahl, imTisch, breite) => {
    const offen = !zu.includes(k);
    const knopf = (
      <button type="button" className="bk__kategorie" data-bk-kat={k || "ohne"} aria-expanded={offen} onClick={(e) => { e.stopPropagation(); umklappen(k); }}>
        <span>{offen ? "▾" : "▸"}</span> {katName(k)} <small>({anzahl})</small></button>);
    return imTisch ? <tr key={"k" + k} className="bk__archivkopf bk__ueb-kat"><td colSpan={breite || STUECKE.length + 1}>{knopf}</td></tr> : knopf;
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
  const teilWaehlen = (t) => setTeil(t);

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
          <button className="knopf knopf--klein" id="bk-pdf" title="Die Übersicht als PDF auf Hofer-Papier"
            onClick={() => formularPdf(liste, artikel, false).catch((f) => alt.meldung("PDF geht nicht: " + alt.fehlertext(f), "fehler"))}>Als PDF</button>
          <button className="knopf knopf--klein" id="bk-formular" title="PDF auf Hofer-Papier: was fehlt, ist leer zum Ausfüllen von Hand"
            onClick={() => formularPdf(liste, artikel).catch((f) => alt.meldung("PDF geht nicht: " + alt.fehlertext(f), "fehler"))}>PDF zum Ausfüllen</button>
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

      {teil === "uebersicht" && <Uebersicht liste={liste} artikel={artikel} zu={zu} katKopf={katKopf}
        oeffnen={(pid) => { waehlen(pid); teilWaehlen("erfassen"); }} artikelNeu={artikelNeu} />}

      {teil === "artikel" && <ArtikelListe artikel={artikel} neu={artikelNeu} />}
      {teil === "groessen" && <Groessentabelle />}
      {teil === "lieferanten" && <div className="bk__lieferanten"><Lieferanten nurKleider /></div>}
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
      // Alle erfassten Kleider-Artikel zur Auswahl (seit 1.1244.0, Patrick:
      // „alle Artikel sollen im Dropdown kommen, die erfasst sind“), die zu
      // diesem Stück zuerst; archivierte nur, wenn die Person ihn schon hat;
      // ohne Artikel freier Text
      const sichtbar = artikel.filter((x) => !x.archiv || artikelSchluessel(x) === v);
      if (!sichtbar.length) return <input key={id + v} id={id} aria-label={s.t + " Art"} type="text" placeholder="z. B. Farbe, Modell" defaultValue={v} onBlur={(e) => { if (e.target.value.trim() !== v) feldAendern(p, s.k, fk, e.target.value.trim()); }} />;
      const eigene = sichtbar.filter((x) => x.stueck === s.k), andere = sichtbar.filter((x) => x.stueck !== s.k);
      const bekannt = artikel.some((x) => artikelSchluessel(x) === v);
      const opt = (x) => (
        <option key={x.id} value={artikelSchluessel(x)}>
          {[x.nummer, x.bezeichnung + (x.groesse ? " " + x.groesse : "")].filter(Boolean).join(" · ")}{x.archiv ? " (Archiv)" : ""}</option>);
      return (
        <select id={id} aria-label={s.t + " Art"} value={v} onChange={weiter}>
          <option value="">–</option>
          {v && !bekannt && <option value={v}>{v}</option>}
          {eigene.length > 0 && andere.length > 0 ? <>
            <optgroup label={s.t}>{eigene.map(opt)}</optgroup>
            <optgroup label="Weitere Artikel">{andere.map(opt)}</optgroup>
          </> : sichtbar.map(opt)}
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
              <span className="bk__art">{feld(s, "a")}{(() => {
                const x = wert(p, s.k, "a") && artikel.find((y) => artikelSchluessel(y) === wert(p, s.k, "a"));
                return x && x.bild ? <img className="bk__bild bk__bild--klein" src={x.bild} alt="" title={x.bezeichnung}
                  onClick={() => betrachter(x.bild, x.bezeichnung, false)} /> : null;
              })()}</span>
              <span>{feld(s, "n")}</span>
              <span>{feld(s, "d")}</span>
              <span><button className="knopf knopf--klein" data-bk-bestellen={s.k} title="In Bestellungen → Offen legen, wie im Pad Mode"
                onClick={() => {
                  // Gewählte Art, sonst der Artikel zur Grösse, sonst der einzige des Stücks
                  const a = wert(p, s.k, "a");
                  const zum = artikel.filter((x) => x.stueck === s.k && !x.archiv);
                  const art = artikel.find((x) => x.stueck === s.k && artikelSchluessel(x) === a)
                    || artikel.find((x) => a && artikelSchluessel(x) === a)
                    || (g && zum.find((x) => x.groesse === g)) || (zum.length === 1 ? zum[0] : null);
                  bkBestellen(art, { name: p.name, stueck: s.t + (art ? "" : a ? " " + a : ""), groesse: g }, artikelNeu);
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
  const [archivZeigen, setArchivZeigen] = useState(false); // Archiv zu Beginn zu (seit 1.1254.3, Patrick: „archiv ist prinzipiell nicht angewählt“)
  // Lieferanten aus den Bestellungen (seit 1.1244.0, Patrick: „Lieferanten
  // sollen von hier ausgewählt werden können“): Auswahl im Fenster und Logo
  const [lieferanten, setLieferanten] = useState([]);
  useEffect(() => { alt.ladeLieferanten().then(setLieferanten).catch(() => {}); }, []);
  const liefZu = (name) => lieferanten.find((l) => (l.name || "").trim().toLowerCase() === String(name || "").trim().toLowerCase());
  const liefAuswahl = (a, h) => {
    const jetzt = (!a && h && h.supplier_id) || (liefZu(a && a.lieferant) || {}).id;
    const kl = lieferanten.filter((l) => l.kleider || l.id === jetzt);
    return lieferanten.some((l) => l.kleider) ? kl : lieferanten;
  };
  const stueckName = (k) => (STUECKE.find((s) => s.k === k) || {}).t || "Allgemein";

  // Neuer Artikel wie im Pad Mode (seit 1.1243.0, Patrick: „mach die
  // Artikel und Bestellung gleich wie beim Pad Mode“): zuerst im Fenster
  // der Bestellungen suchen oder neu anlegen (werkzeugWaehlen), dann nur
  // noch Kleidungsstück und Grösse dazu
  const neuerArtikel = async () => {
    // Gesucht und angelegt wird nur in der eigenen Ablage der Kleider (seit 1.1244.0)
    const h = await werkzeugWaehlen({ kleider: true });
    if (!h) return;
    const w = await zuordnen(null, h);
    if (!w) return;
    if (!await uebernehmen(w, h.id)) return;
    const zeile = Object.assign(ausHauptartikel(h), w);
    // Hinzufügen, Löschen und Archivieren fragen einmal nach (Patrick
    // 14. Dezember 2026: „Artikel hinzufügen, löschen etc. muss bestätigt werden“)
    if (!await alt.nachfragen({ titel: "Artikel hinzufügen?",
      text: [zeile.nummer, zeile.bezeichnung, w.groesse && "Grösse " + w.groesse].filter(Boolean).join(" · "),
      bestaetigen: "Hinzufügen" })) return;
    const { data, error } = await alt.db.from(ARTIKEL_TABELLE).insert(zeile).select("id").single();
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: neuer Artikel " + zeile.bezeichnung, alt.rueckWeg(ARTIKEL_TABELLE, { id: data.id }));
    alt.meldung("Artikel gespeichert.", "gut");
    neu();
  };

  // Alle Angaben eines Artikels in einem Fenster (seit 1.1245.0, Patrick:
  // „wo kann ich die Daten der Artikel bearbeiten, Preis, Lieferant etc.?“).
  // Nummer, Bezeichnung, Lieferant und Beschreibung gehören dem Artikel der
  // Bestellungen und werden dort mitgeändert; Preis, Kleidungsstück, Grösse
  // und Archiv nur in der Kleider-Liste.
  const zuordnen = (a, h) => {
    const q = a || ausHauptartikel(h || {});
    return alt.dialogFelder({
      titel: a ? "Artikel bearbeiten" : "Neuer Kleider-Artikel",
      felder: [
        { name: "nummer", label: "Artikelnummer", wert: q.nummer },
        { name: "bezeichnung", label: "Bezeichnung", wert: q.bezeichnung, pflicht: true },
        { name: "lieferant_id", label: "Lieferant", wert: (!a && h && h.supplier_id) || (liefZu(q.lieferant) || {}).id || "",
          // Zur Auswahl nur die Kleider-Lieferanten (seit 1.1257.0) und der bisherige;
          // ist noch keiner vermerkt, alle wie vorher
          auswahl: [["", "– kein Lieferant –"], ...liefAuswahl(a, h).map((l) => [l.id, l.name])] },
        { name: "preis", label: "Preis CHF (netto, je Stück)", wert: a && a.preis != null ? Number(a.preis).toFixed(2) : "", dezimal: true, platzhalter: "z. B. 23.00" },
        { name: "beschreibung", label: "Beschreibung", typ: "textarea", wert: q.beschreibung },
        { name: "stueck", label: "Kleidungsstück", wert: a ? a.stueck : "", auswahl: [["", "Allgemein (z. B. Besticken)"], ...STUECKE.map((s) => [s.k, s.t])] },
        { name: "groesse", label: "Grösse", wert: a ? a.groesse : "", hinweis: "Nur, wenn die Nummer je Grösse anders ist, sonst leer lassen." },
        { name: "archiv", label: "Archiv (nicht mehr zur Auswahl)", typ: "haken", wert: a ? a.archiv : false },
      ],
    });
  };

  // Werte aus dem Fenster aufbereiten und den verbundenen Artikel der
  // Bestellungen nachführen, damit Bestellen beim richtigen Lieferanten mit
  // der richtigen Nummer landet. false = nicht speichern.
  const uebernehmen = async (w, artikelId) => {
    const l = lieferanten.find((x) => x.id === w.lieferant_id);
    delete w.lieferant_id;
    w.lieferant = l ? l.name : "";
    w.nummer = String(w.nummer || "").trim();
    w.bezeichnung = String(w.bezeichnung || "").trim();
    w.beschreibung = String(w.beschreibung || "").trim();
    const p = String(w.preis || "").replace(/['’\s]/g, "").replace(",", ".").replace(/^chf/i, "");
    if (p && !isFinite(Number(p))) { alt.meldung("Der Preis ist keine Zahl.", "warn"); return false; }
    w.preis = p ? Math.round(Number(p) * 100) / 100 : null;
    if (artikelId) {
      const { error } = await alt.db.from("articles").update({ article_number: w.nummer || null, name: w.bezeichnung,
        description: w.beschreibung || null, supplier_id: l ? l.id : null }).eq("id", artikelId);
      if (error) {
        const m = String(error.message || "").toLowerCase();
        alt.meldung(m.includes("duplicate") || m.includes("unique") ? "Diese Artikelnummer gibt es schon." : alt.fehlertext(error), "fehler");
        return false;
      }
    }
    return w;
  };

  const bearbeiten = async (a) => {
    const w = await zuordnen(a);
    if (!w || !await uebernehmen(w, a.artikel_id)) return;
    const vorher = {}; Object.keys(w).forEach((k) => { vorher[k] = a[k]; });
    const { error } = await alt.db.from(ARTIKEL_TABELLE).update(w).eq("id", a.id);
    if (error) { alt.meldung(/preis/.test(alt.fehlertext(error)) ? "Preis geht noch nicht: sql/berufskleider-ablage.sql einspielen." : alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: Artikel " + a.bezeichnung, alt.rueckSetz(ARTIKEL_TABELLE, vorher, { id: a.id }));
    alt.meldung("Gespeichert.", "gut");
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

  // Musterbild (seit 1.1244.0): verkleinert als JPEG in der Datenbank; auf
  // Wunsch für alle Artikel mit gleicher Bezeichnung (die Grössen einer Jacke)
  const bildSetzen = async (a, datei) => {
    let bild;
    try { bild = await verkleinern(datei, 360); } catch (f) { alt.meldung("Bild lässt sich nicht lesen.", "warn"); return; }
    const gleiche = artikel.filter((x) => x.bezeichnung === a.bezeichnung && x.id !== a.id);
    let ids = [a.id];
    if (gleiche.length && await alt.nachfragen({ titel: "Musterbild auch für die anderen?",
      text: "Es gibt noch " + gleiche.length + " Artikel „" + a.bezeichnung + "“ (andere Grössen). Das Bild auch dort einsetzen?",
      bestaetigen: "Ja, für alle", abbrechen: "Nur für diesen" })) ids = ids.concat(gleiche.map((x) => x.id));
    const { error } = await alt.db.from(ARTIKEL_TABELLE).update({ bild }).in("id", ids);
    if (error) { alt.meldung(/bild/.test(alt.fehlertext(error)) ? "Musterbild geht noch nicht: sql/berufskleider-ablage.sql einspielen." : alt.fehlertext(error), "fehler"); return; }
    alt.meldung("Musterbild gespeichert.", "gut");
    neu();
  };

  const archivUmschalten = async (a) => {
    if (!await alt.nachfragen({ titel: a.archiv ? "Aus dem Archiv holen?" : "Ins Archiv legen?",
      text: [a.nummer, a.bezeichnung].filter(Boolean).join(" · ") + (a.archiv ? "" : ". Er steht dann nicht mehr zur Auswahl."),
      bestaetigen: a.archiv ? "Zurückholen" : "Ins Archiv" })) return;
    const { error } = await alt.db.from(ARTIKEL_TABELLE).update({ archiv: !a.archiv }).eq("id", a.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Arbeitskleider: Artikel " + a.bezeichnung + (a.archiv ? " aus dem Archiv" : " ins Archiv"),
      alt.rueckSetz(ARTIKEL_TABELLE, { archiv: a.archiv }, { id: a.id }));
    neu();
  };

  const zeile = (a) => (
    <tr key={a.id} className={a.archiv ? "bk__archiv" : ""} data-artikel={a.nummer || a.bezeichnung}>
      <td className="bk__bildzelle">
        {a.bild ? <img className="bk__bild" src={a.bild} alt="" onClick={() => betrachter(a.bild, a.bezeichnung, false)} />
          : <span className="bk__bild bk__bild--leer">–</span>}</td>
      <td className="bk__name">{a.nummer}</td>
      <td>{a.bezeichnung}{a.beschreibung && <small className="bk__beschr">{a.beschreibung}</small>}</td>
      <td>{stueckName(a.stueck)}</td>
      <td>{a.groesse}</td>
      <td className="bk__preis">{a.preis != null && a.preis !== "" ? "CHF " + Number(a.preis).toFixed(2) : ""}</td>
      <td className="bk__lief">{a.lieferant && <><Logo lief={liefZu(a.lieferant)} name={a.lieferant} />{a.lieferant}</>}</td>
      <td className="bk__knoepfe">
        <button className="knopf knopf--klein" data-bk-bestellen="" onClick={() => bkBestellen(a, null, neu)}>Bestellen</button>
        <button className="knopf knopf--klein knopf--still" title="Bearbeiten" data-bk-bearbeiten="" onClick={() => bearbeiten(a)}>✎</button>
        <label className="knopf knopf--klein knopf--still" title="Musterbild wählen" data-bk-bild="">🖼
          <input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; if (f) bildSetzen(a, f); }} /></label>
        <button className="knopf knopf--klein knopf--still" data-bk-archiv="" title={a.archiv ? "Aus dem Archiv holen" : "Ins Archiv"} onClick={() => archivUmschalten(a)}>{a.archiv ? "↩" : "🗄"}</button>
        <button className="knopf knopf--klein knopf--still" title="Löschen" data-bk-loeschen="" onClick={() => loeschen(a)}>✕</button>
      </td>
    </tr>);
  const aktiv = artikel.filter((a) => !a.archiv), archiv = artikel.filter((a) => a.archiv);
  const kopf = <thead><tr><th>Bild</th><th>Artikelnummer</th><th>Bezeichnung</th><th>Kleidungsstück</th><th>Grösse</th><th>Preis</th><th>Lieferant</th><th></th></tr></thead>;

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
            {aktiv.length ? aktiv.map(zeile) : <tr><td colSpan={8} className="leer">Noch keine Artikel.</td></tr>}
            {archivZeigen && archiv.length > 0 && <tr className="bk__archivkopf"><td colSpan={8}>Archiv (nicht mehr bestellen)</td></tr>}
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
// Die Menge kommt nicht aus der erfassten Anzahl (das ist der Bestand der
// Person), sondern wird im Bestellfenster erst eingetippt (seit 1.1254.0).
async function artikelImStamm(a) {
  let { data: st } = await alt.db.from("articles").select("id").eq("article_number", a.nummer).limit(1);
  let id = st && st[0] && st[0].id;
  if (!id) {
    // Lieferant nach Namen, sonst „Diverse“ (im Artikelstamm ist ein Lieferant Pflicht)
    const lief = await alt.ladeLieferanten().catch(() => []);
    const name = (x) => String(x || "").trim().toLowerCase();
    const l = lief.find((x) => name(x.name) === name(a.lieferant)) || lief.find((x) => name(x.name) === "diverse");
    if (!l) return null;
    const { data, error } = await alt.db.from("articles").insert({ article_number: a.nummer, name: a.bezeichnung || a.nummer,
      description: a.beschreibung || null, supplier_id: l.id, kleider: true }).select("id").single();
    if (error) throw error;
    id = data.id;
  }
  await alt.db.from(ARTIKEL_TABELLE).update({ artikel_id: id }).eq("id", a.id);
  const r = await alt.db.from("artikel_uebersicht").select("*").eq("id", id).maybeSingle();
  return r && r.data;
}

async function bkBestellen(a, info, neu) {
  let h = null;
  if (a && a.artikel_id) {
    const r = await alt.db.from("artikel_uebersicht").select("*").eq("id", a.artikel_id).maybeSingle();
    h = r && r.data;
  }
  // Artikel, der nur hier bei den Arbeitskleidern steht (z. B. die Bundhosen): im
  // Artikelstamm der Bestellungen suchen bzw. von selbst anlegen und verknüpfen, statt
  // „Kein Artikel gefunden“ zu zeigen (seit 1.1254.3, Patrick: „warum kommt zum teil das
  // wenn ich auf bestellen drücke? der artikel ist ja erfasst“)
  if (!h && a && a.nummer) {
    try { h = await artikelImStamm(a); } catch (f) { if (alt.fehlerMerken) alt.fehlerMerken("Arbeitskleider Artikel anlegen", alt.fehlertext(f)); }
    if (h && neu) neu();
  }
  if (!h) {
    h = await werkzeugWaehlen({ suche: a ? (a.nummer || a.bezeichnung) : "", kleider: true });
    if (!h) return;
    if (a) {
      const { error } = await alt.db.from(ARTIKEL_TABELLE).update(ausHauptartikel(h)).eq("id", a.id);
      if (error) alt.meldung(alt.fehlertext(error), "warn");
      else if (neu) neu();
    }
  }
  const notiz = info ? ["Arbeitskleider " + info.name, info.stueck, info.groesse && "Grösse " + info.groesse].filter(Boolean).join(", ") : "Arbeitskleider";
  positionOeffnen(null, {
    artikel: h, notiz, kleider: true, menge: "", zielFrei: info ? "Arbeitskleider " + info.name : "Arbeitskleider",
  });
}

// Übersicht (seit 1.1244.0 schlanker, Patrick: „die Übersicht ist gar nicht
// übersichtlich“): nur Spalten, die jemand angekreuzt hat, je Zelle fett die
// Grösse mit Anzahl, darunter klein Artikelnummer und Datum; Name bleibt
// beim seitlichen Rollen stehen; 🛒 legt den Artikel in die Bestellungen
function Uebersicht({ liste, artikel, zu, katKopf, oeffnen, artikelNeu }) {
  const spalten = STUECKE.filter((s) => liste.some((p) => traegt(p, s)));
  const kurzDatum = (d) => { if (!d) return ""; const [y, m, t] = d.split("-"); return t + "." + m + "." + y.slice(2); };
  return (
    <>
      <p className="es-gruppe__text">Nur angekreuzte Kleider. Fett die Grösse, darunter Artikel und wann zuletzt bezogen. Name antippen zum Bearbeiten, 🛒 zum Bestellen.</p>
      <div className="bk__rollen bk__ueb-rollen">
        <table className="tabelle bk__ueb">
          <thead>
            <tr><th className="bk__ueb-name">Name</th>{spalten.map((s) => {
              const m = musterBild(artikel, s.k);
              return <th key={s.k}>{m && <img className="bk__ueb-muster" src={m.bild} alt="" title={m.titel}
                onClick={() => betrachter(m.bild, m.titel, false)} />}{s.t}</th>;
            })}</tr>
          </thead>
          <tbody>
            {/* Alle auf einmal nach Namen, ohne Abteilungen (seit 1.1254.1, Patrick: „bei der
                übersicht sollen die namen nicht nach abteilung getrennt sein, alle auf einmal“) */}
            {[...liste].sort((a, b) => (a.name || "").localeCompare(b.name || "", "de")).map((p) => {
              return (
                <tr key={p.id}>
                  <td className="bk__ueb-name"><button type="button" className="bk__ueb-person" onClick={() => oeffnen(p.id)}>{p.name || "(ohne Name)"}</button></td>
                  {spalten.map((s) => {
                    if (!traegt(p, s)) return <td key={s.k} className="bk__ueb-leer"></td>;
                    const g = wert(p, s.k, "g"), n = wert(p, s.k, "n"), d = wert(p, s.k, "d"), a = wert(p, s.k, "a");
                    const art = a && artikel.find((x) => artikelSchluessel(x) === a);
                    return (
                      <td key={s.k} title={[s.t, g && "Grösse " + g, artText(artikel, s, a), n && n + " Stück", d && "zuletzt bezogen " + datumCh(d)].filter(Boolean).join("\n")}>
                        <div className="bk__ueb-oben"><b>{g || "?"}</b>{n && <span className="bk__ueb-anz">{n}×</span>}
                          {art && <button type="button" className="bk__bestell" title={"Bestellen: " + art.bezeichnung} data-bk-bestellen-ueb={s.k}
                            onClick={() => bkBestellen(art, { name: p.name, stueck: s.t, groesse: g }, artikelNeu)}>🛒</button>}</div>
                        {(a || d) && <div className="bk__ueb-unten">{[art ? (art.nummer || art.bezeichnung) : a, kurzDatum(d)].filter(Boolean).join(" · ")}</div>}
                      </td>);
                  })}
                </tr>);
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

// Bild auf höchstens „max“ Pixel verkleinern, als JPEG-data:-Adresse
function verkleinern(datei, max) {
  return new Promise((ok, nein) => {
    const url = URL.createObjectURL(datei);
    const img = new Image();
    img.onload = () => {
      const f = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => { URL.revokeObjectURL(url); nein(new Error("Bild")); };
    img.src = url;
  });
}
