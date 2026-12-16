// Test ERP: gemeinsame Bausteine (Formularfenster, Listen in Formularen, Druckblatt)
import { useState } from "react";
import { useSortierung, sortiert, zellText, sortPfeil } from "../../teile/sortieren.js";
import { alt } from "../../bruecke.jsx";
import { mitLager } from "./lagerSpalten.jsx";
import { useSpalten } from "./spalten.jsx";
import { useListeFixiert } from "../../teile/listeFixiert.js";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { briefBlatt } from "../../teile/briefkopf.js";
import { adresseText, chf, datumText, mengeText, terminText, belegSumme, BELEGTYP, artikelText, artikelIdxText, posIdx, posPe, posBetrag, peKurz, kwText, folgePositionen,
  HOFER_LAGERARTEN, istHoferLager, lagerFuer, lagerName, lagerplatzId, bestand, hauptAdresse, DIREKT_ZA } from "../../daten/erp.js";

// Felder eines Arbeitsgangs (Arbeitsplan beim Artikel und Fenster Arbeitsplan)
export const AG_FELDER = [
  { name: "bez", label: "Arbeitsgang" }, { name: "maschine", label: "Betriebsmittel / Lieferant" },
  { name: "te", label: "te s/Stk" }, { name: "ruest", label: "Rüsten h" },
  { name: "extern", label: "extern", typ: "haken" }, { name: "pruef", label: "Prüfung / Hinweis" },
];

// Ein Feld nach Beschreibung: { name, label, typ (text|zahl|datum|textarea|haken|liste),
//   auswahl: [[wert, text]], felder (bei liste), breit, hinweis }
export function Feld({ f, wert, setzen }) {
  const v = wert ?? "";
  if (f.typ === "haken") {
    return <label className="feld-haken erp-feld"><input type="checkbox" checked={!!wert}
      onChange={(e) => setzen(e.target.checked)} /><span>{f.label}</span></label>;
  }
  if (f.typ === "liste") return <Liste f={f} wert={wert || []} setzen={setzen} />;
  let eingabe;
  // Nur anzeigen (seit 1.1185.0, Maske ZA extern): sieht aus wie ein Feld, lässt sich aber nicht ändern
  if (f.nurLesen) {
    eingabe = <div className="erp-feld-nurlesen" data-erp-feld={f.name}>{v}</div>;
  } else if (f.auswahl) {
    eingabe = <select value={String(v)} onChange={(e) => setzen(e.target.value)} data-erp-feld={f.name}>
      {f.auswahl.map(([w, t]) => <option key={w} value={w}>{t}</option>)}</select>;
  } else if (f.typ === "textarea") {
    eingabe = <textarea rows={f.zeilen || 3} value={v} onChange={(e) => setzen(e.target.value)} data-erp-feld={f.name} />;
  } else {
    eingabe = <input type={f.typ === "datum" ? "date" : "text"} value={v} placeholder={f.platzhalter || ""}
      inputMode={f.typ === "zahl" ? "decimal" : undefined} data-erp-feld={f.name}
      onChange={(e) => setzen(e.target.value)} />;
  }
  return <label className={"feld erp-feld" + (f.breit ? " erp-feld--breit" : "")}><span>{f.label}</span>{eingabe}
    {f.hinweis && <span className="feldhinweis">{f.hinweis}</span>}</label>;
}

// ---------- Lager beim Buchen ----------
// Hofer + Co Artikel: Lagerart (FL, HFL, EXT, SPL) wählen und Platz frei
// eintippen, ohne Stammdaten (Patrick 25. November 2026). Rohmaterial und
// Werkzeug: Lagerplatz aus den Stammdaten wie bisher.
const istHofer = (artikel) => !artikel || artikel.art === "hofer";

// Der Platz gehört zur Einbuchung und bleibt, solange aus ihr Teile am Lager
// sind (Patrick 25. November 2026): Bestand je Charge und Platz. Ist alles weg,
// erscheint der Platz nirgends mehr, auch nicht als Vorschlag.
const plaetzeMitBestand = (d, lart, artikelId) => {
  const ids = new Set(bestand(d).filter((e) => e.menge > 0 && (!artikelId || e.artikel_id === artikelId)).map((e) => e.lager_id));
  return [...new Set(d.lager.filter((l) => ids.has(l.id) && l.lagerart === lart).map((l) => l.platz).filter(Boolean))].sort();
};

export function lagerStart(d, artikel) {
  if (istHofer(artikel)) {
    // Vorschlag: FL-Platz, an dem dieser Artikel schon liegt, sonst leer
    const da = artikel ? plaetzeMitBestand(d, "FL", artikel.id) : [];
    return { lart: "FL", lplatz: da[0] || "", lager: "" };
  }
  const l = lagerFuer(d.lager.filter((x) => !istHoferLager(x.lagerart)), artikel.art)[0];
  return { lart: "", lplatz: "", lager: l ? l.id : "" };
}

export async function lagerAus(d, artikel, w, ohnePlatz) {
  if (istHofer(artikel)) return lagerplatzId(d, w.lart, w.lplatz, ohnePlatz);
  return w.lager || null;
}

// direkt: Wareneingang ZA extern bietet zusätzlich „Direkt zum nächsten ZA“ an; dann gibt es keinen Lagerplatz
export function LagerEingabe({ d, artikel, w, setzen, id, ohnePlatz, direkt }) {
  if (istHofer(artikel)) {
    const liste = "erp-lplaetze-" + (id || "x");
    const plaetze = plaetzeMitBestand(d, w.lart);
    const arten = HOFER_LAGERARTEN.map((a) => [a.code, a.code + " · " + a.text]).concat(direkt ? [[DIREKT_ZA.code, DIREKT_ZA.text]] : []);
    const lartFeld = <Feld f={{ name: "lart", label: "Lagerart", auswahl: arten }} wert={w.lart} setzen={(v) => setzen("lart", v)} />;
    if (direkt && w.lart === DIREKT_ZA.code) return <>{lartFeld}<p className="klein" data-erp-direkt-za="">Ohne Lagerplatz und ohne Lagerbuchung: die Teile gehen direkt zum nächsten externen Arbeitsgang.</p></>;
    return (
      <>
        {lartFeld}
        <label className="feld erp-feld"><span>Lagerplatz</span>
          <input type="text" value={w.lplatz || ""} list={liste} data-erp-feld="lplatz" placeholder={ohnePlatz ? "frei eintippen oder leer lassen" : "frei eintippen"}
            onChange={(e) => setzen("lplatz", e.target.value)} />
          <datalist id={liste}>{plaetze.map((p) => <option key={p} value={p} />)}</datalist></label>
      </>
    );
  }
  const wahl = lagerFuer(d.lager.filter((x) => !istHoferLager(x.lagerart)), artikel.art)
    .map((l) => [l.id, lagerName(l) + (l.bezeichnung ? " · " + l.bezeichnung : "")]);
  return <Feld f={{ name: "lager", label: "Lager", auswahl: [["", "—"]].concat(wahl) }} wert={w.lager} setzen={(v) => setzen("lager", v)} />;
}

function Liste({ f, wert, setzen }) {
  const neu = () => setzen(wert.concat([Object.fromEntries(f.felder.map((x) => [x.name, x.vorgabe ?? ""]))]));
  return (
    <fieldset className="erp-liste erp-feld--breit"><legend>{f.label}</legend>
      {wert.map((z, i) => (
        <div key={i} className="erp-liste__zeile">
          {f.felder.map((x) => <Feld key={x.name} f={x} wert={z[x.name]}
            setzen={(w) => setzen(wert.map((y, j) => (j === i ? { ...y, [x.name]: w } : y)))} />)}
          <button type="button" className="knopf knopf--klein knopf--gefahr" title="Entfernen"
            onClick={() => setzen(wert.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button type="button" className="knopf knopf--klein" onClick={neu}>+ {f.neu || "Zeile"}</button>
    </fieldset>
  );
}

// Fenster mit Formular. speichern(werte) wirft bei Fehler, sonst schliesst es.
// gross: Stammdaten-Fenster mit viel Platz für die Übersicht (Wunsch Patrick
// 21. November 2026: „gross mit viel Platz für die Übersicht“)
export function formular({ titel, felder, wert, speichern, loeschen, breit, gross }) {
  fensterOeffnen((zu) => <Formular titel={titel} felder={felder} wert={wert || {}} speichern={speichern}
    loeschen={loeschen} zu={zu} breit={breit} gross={gross} />);
}

function Formular({ titel, felder, wert, speichern, loeschen, zu, breit, gross }) {
  const [w, setW] = useState(wert);
  const [laeuft, setLaeuft] = useState(false);
  const los = async () => {
    setLaeuft(true);
    try { await speichern(w); zu(); } catch (e) { alt.meldung(alt.fehlertext(e), "fehler"); setLaeuft(false); }
  };
  return (
    <div className={"dialog erp-fenster" + (gross ? " erp-fenster--gross" : breit ? " erp-fenster--breit" : "")} role="dialog">
      <h2>{titel}</h2>
      <div className="erp-formular">
        {felder.filter(Boolean).map((f) => f.titel
          ? <h3 key={f.titel} className="erp-formular__titel">{f.titel}</h3>
          : <Feld key={f.name} f={f} wert={w[f.name]} setzen={(x) => setW((a) => ({ ...a, [f.name]: x }))} />)}
      </div>
      <div className="dialog__knoepfe">
        {loeschen && <button className="knopf knopf--gefahr" onClick={async () => {
          if (await alt.nachfragen({ titel: "Löschen", text: titel + " löschen?", bestaetigen: "Löschen", gefahr: true })) {
            try { await loeschen(); zu(); } catch (e) { alt.meldung(alt.fehlertext(e), "fehler"); }
          }
        }}>Löschen</button>}
        <button className="knopf knopf--still" data-nein="" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" disabled={laeuft} data-erp-speichern="" onClick={los}>Speichern</button>
      </div>
    </div>
  );
}

// Tabelle mit Kopf; zeilen: [{ key, zellen: [...], klick }]
// Ein Tipp auf den Spaltenkopf sortiert (seit 1.898.0, src/teile/sortieren.js);
// z.sort[i] gibt bei Bedarf einen eigenen Sortierwert für Spalte i.
// max: zeigt nur so viele Zeilen, aber erst NACH dem Sortieren; sonst sortiert
// der Spaltenkopf nur die ersten 200 (Artikel absteigend zeigte 10007-0006 als
// höchste Nr., Patrick 4. Dezember 2026).
// name: Kennung der Liste für die eigene Spaltenordnung (spalten.jsx);
// ohne Namen gilt eine aus den ersten Spaltentiteln.
export function Tabelle({ kopf: kopf0, zeilen: zeilen0, leer, max, name, lager, lagerNurPlatz }) {
  const [sort, sortKlick] = useSortierung();
  // Lagerbestand und Lagerplatz des Artikels je Zeile (lagerSpalten.jsx)
  const [kopf, zeilen] = mitLager(lager, kopf0, zeilen0, lagerNurPlatz);
  const sp = useSpalten(name, kopf);
  const huelle = useListeFixiert(!!zeilen.length);
  if (!zeilen.length) return <div className="karte karte--hinweis"><p>{leer || "Noch keine Einträge."}</p></div>;
  const reihe = max != null ? sortiert(zeilen, sort, sortText).slice(0, max) : sortiert(zeilen, sort, sortText);
  return (
    <div className="erp-tabelle-huelle" ref={huelle}>
      <table className="erp-tabelle">
        <thead><tr>{sp.reihe.map((i) => <SortKopf key={i} k={kopf[i]} i={i} sort={sort} klick={sortKlick} attr={sp.kopfAttr(i)} griff={sp.griff(i)} />)}{sp.knopf}</tr></thead>
        <tbody>{reihe.map((z) => (
          <tr key={z.key} className={(z.klick ? "erp-klick" : "") + (z.klasse ? " " + z.klasse : "")}
            onClick={z.klick} data-erp-zeile={z.key}>
            {sp.reihe.map((i) => <td key={i}>{z.zellen[i]}</td>)}<td className="erp-spalten-rest" /></tr>))}</tbody>
      </table>
    </div>
  );
}

// Text einer Zelle zum Sortieren
export const sortText = (z, i) => (z.sort && z.sort[i] != null ? String(z.sort[i]) : zellText(z.zellen[i]));

// Spaltenkopf zum Antippen; ohne Titel (z. B. Häkchen-Spalte) nicht sortierbar
// attr: zusätzliche Eigenschaften, z. B. zum Ziehen der Spalte (spalten.jsx)
// griff: Rand zum Einstellen der Spaltenbreite (spalten.jsx)
export function SortKopf({ k, i, sort, klick, className, attr, griff }) {
  if (!zellText(k).trim()) return <th className={className} {...(attr || {})}>{k}{griff}</th>;
  return <th className={(className ? className + " " : "") + "erp-sortkopf" + (sort && sort.spalte === i ? " erp-sortkopf--an" : "")}
    {...(attr || {})} data-erp-sort={i} title="Antippen sortiert" onClick={() => klick(i)}>{k}{sortPfeil(sort, i)}{griff}</th>;
}

export function Suche({ wert, setzen, platzhalter, fokus }) {
  return <input className="mat-sucheingabe erp-suche" type="search" value={wert} placeholder={platzhalter || "Suchen …"}
    autoFocus={!!fokus} onChange={(e) => setzen(e.target.value)} />;
}

// Listen zeigen erst mit Suchbegriff etwas (Wunsch Patrick 26. November 2026:
// „mach das überall so im test erp, nicht nur in der kalk“), damit die Seite
// nicht erst Tausende Zeilen zeichnen muss.
// Im Prüfstand zeigt TEST.erpAlle alles wie vorher, damit die Abläufe nicht
// überall erst suchen müssen.
export const ohneSuche = (s) => !(window.TEST && window.TEST.erpAlle) && !String(s || "").trim();
export const sucheLeer = (was) => "Suchbegriff eintippen oder „Liste anzeigen“ anhaken, dann erscheinen die " + was + ".";

// Häkchen „Liste anzeigen“: zeigt eine Liste auch ohne Suchbegriff, je Liste
// und je Person gemerkt (Wunsch Patrick 28. November 2026: „mach das überall
// so, das Häkchen soll pro Benutzer gemerkt werden“)
export function useListeAnzeigen(name) {
  const schluessel = "listeAnzeigen." + name;
  const [an, setAn] = useState(() => {
    const w = alt.einstellungWert ? alt.einstellungWert(schluessel, false) : false;
    return w === true || w === "true" || w === "1";
  });
  const setzen = (w) => { setAn(w); if (alt.einstellungSetzenWert) alt.einstellungSetzenWert(schluessel, w ? "1" : "0"); };
  const haken = <label className="feld-haken" data-liste-anzeigen={name}>
    <input type="checkbox" checked={an} onChange={(e) => setzen(e.target.checked)} /><span>Liste anzeigen</span></label>;
  return [an, haken];
}

export const passt = (suche, text) => {
  const s = suche.trim().toLowerCase();
  return !s || s.split(/\s+/).every((x) => String(text).toLowerCase().includes(x));
};

export async function tun(fn, gut) {
  try { const r = await fn(); if (gut) alt.meldung(gut, "gut"); return r; }
  catch (e) { alt.meldung(alt.fehlertext(e), "fehler"); return null; }
}

// ---------- Druckblatt eines Belegs ----------
export function belegDrucken(d, b) {
  const t = BELEGTYP[b.typ];
  const p = d.partnerMap.get(b.partner_id) || {};
  const pd = p.daten || {};
  const an = (b.daten && b.daten.anschrift) || hauptAdresse(p);
  const pos = d.posJe.get(b.id) || [];
  const mitPreis = b.typ !== "lieferschein" && b.typ !== "fertigung";
  const s = belegSumme(d, b);
  const esc = alt.esc;
  const bed = (id) => (d.bedingungen.find((x) => x.id === id) || {}).text || "";
  const zeilen = pos.map((x) => {
    const a = d.artikelMap.get(x.artikel_id);
    const ix = posIdx(d, x);
    const text = a ? esc(artikelIdxText(a, ix)) + (a.zeichnung ? "<br><small>Zeichnung " + esc(a.zeichnung) + (ix ? " Index " + esc(ix) : "") + "</small>" : "") : esc(x.text || "");
    return "<tr><td>" + x.pos + "</td><td>" + text
      + (x.daten && x.daten.charge ? "<br><small>Charge " + esc(x.daten.charge) + "</small>" : "")
      + (x.text && a ? "<br><small>" + esc(x.text) + "</small>" : "") + "</td><td class='r'>" + mengeText(x.menge) + " " + esc(x.einheit || "")
      + "</td><td>" + esc(terminText(x)) + "</td>"
      + (mitPreis ? "<td class='r'>" + chf(x.preis) + (posPe(x) > 1 ? " " + peKurz(posPe(x)) : "") + "</td><td class='r'>" + chf(posBetrag(x)) + "</td>" : "") + "</tr>";
  }).join("");
  const roh = "<!doctype html><html><head><meta charset='utf-8'><title>" + esc(t.name + " " + b.nr) + "</title><style>"
    + "body{font:11pt Arial,sans-serif;margin:18mm 16mm;color:#111}h1{font-size:16pt;margin:30px 0 4px}table{width:100%;border-collapse:collapse;margin-top:16px}"
    + "th,td{border-bottom:1px solid #ccc;padding:5px 4px;vertical-align:top;text-align:left}th{background:#eef2f7}.r{text-align:right}"
    + ".kopf{display:flex;justify-content:space-between}.adr{white-space:pre-line;margin-top:24px}.summe{margin-left:auto;width:260px;margin-top:10px}"
    + ".summe div{display:flex;justify-content:space-between}.test{color:#b00;font-weight:bold}small{color:#555}@media print{.test{display:none}}</style></head><body>"
    + "<!--INHALT-->"
    + "<div class='adr'>" + esc(adresseText(an)) + "</div>"
    + "<h1>" + esc(t.name) + " " + esc(b.nr) + "</h1>"
    + "<div>Datum " + datumText(b.datum) + " · Kunde/Lieferant " + esc(p.nr || "")
    + (b.daten && b.daten.ihre_nr ? " · Ihre Bestellung " + esc(b.daten.ihre_nr) : "")
    + (b.art === "rahmen" ? " · Rahmenauftrag" : "") + "</div>"
    + "<table><thead><tr><th>Pos</th><th>Artikel</th><th class='r'>Menge</th><th>Termin</th>"
    + (mitPreis ? "<th class='r'>Preis CHF</th><th class='r'>Betrag CHF</th>" : "") + "</tr></thead><tbody>" + zeilen + "</tbody></table>"
    + (mitPreis ? "<div class='summe'><div><span>Netto</span><b>" + chf(s.netto) + "</b></div><div><span>MWST " + s.satz + " %</span><span>"
      + chf(s.steuer) + "</span></div><div><span>Total CHF</span><b>" + chf(s.brutto) + "</b></div></div>" : "")
    + "<p>" + esc([bed(b.daten && b.daten.liefer), bed(b.daten && b.daten.zahlung)].filter(Boolean).join(" · ")) + "</p>"
    + (b.daten && b.daten.text ? "<p style='white-space:pre-line'>" + esc(b.daten.text) + "</p>" : "")
    + "<script>setTimeout(()=>print(),300)</script></body></html>";
  const html = briefBlatt(roh);
  const w = window.open("", "_blank");
  if (!w) { alt.meldung("Das Fenster wurde vom Browser blockiert.", "warn"); return; }
  w.document.write(html);
  w.document.close();
}

// Auftragsbestätigung, Lieferschein, Rechnung und Bestellung wie im
// Gewatec stehen seit 1.935.0 in formulare.js
export { code39Svg, abDrucken, lsDrucken, reDrucken, beDrucken } from "./formulare.js";
