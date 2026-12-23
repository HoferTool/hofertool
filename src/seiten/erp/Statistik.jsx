// Test ERP → Statistik (seit 1.959.0, Wunsch Patrick 28. November 2026: „mach mir einen
// bereich statistik. darin will ich als erstes auftrags, und bestell journale“, Vorlage
// Auftragsjournal aus dem Gewatec). Je Journal oben die Filter, darunter eine Zeile je
// Liefertermin (Termin oder Abruf) mit offener Menge und offenem Wert, unten die Summen.
// Zeilen anhaken ergibt „Summe offen (markiert)“. Drucken und CSV für Excel.
// Erledigtes kann den Gewatec-Verlauf (erp_belege_gewatec) mitnehmen; der hat keine Termine.
import { useState, useMemo, useEffect, useRef } from "react";
import { alt } from "../../bruecke.jsx";
import { erpZugang } from "../../daten/erpRechte.js";
import { useGemerkt } from "../../bruecke.jsx";
import { teilMerken } from "../../teile/wiederherstellen.js";
import { briefBlatt } from "../../teile/briefkopf.js";
import { useSortierung, sortiert } from "../../teile/sortieren.js";
import { SortKopf } from "./teile.jsx";
import { useSpalten } from "./spalten.jsx";
import { belegOeffnen, geliefert, bestellArt, abrufVerteilung } from "./Belege.jsx";
import { useGewatecBelege, gwBelegOeffnen, gwBestellArt } from "./GewatecBelege.jsx";
import { zahl, chf, mengeText, datumText, kwText, kwZuDatum, posPe, posBetrag, gebucht, eingegangen, posErledigt, belegSumme, identNr, lsLieferdatum } from "../../daten/erp.js";
import { erpDarfSchreiben } from "../../daten/erpRechte.js";

const JOURNALE = [["auftrag", "Auftragsjournal"], ["bestellung", "Bestelljournal"], ["umsatz", "Umsatzentwicklung"]];
const gemerkt = { journal: "auftrag", filter: {} };
teilMerken("erp-statistik", () => ({ ...gemerkt }), (z) => { Object.assign(gemerkt, z); });

export default function Statistik({ d, neu }) {
  const [journal, setJournal] = useState(gemerkt.journal);
  useGemerkt(gemerkt, { journal });
  return <>
    <div className="mat-kopf">
      {JOURNALE.map(([w, t]) => <button key={w} className={"knopf" + (journal === w ? " knopf--haupt" : "")} data-erp-statistik={w}
        onClick={() => setJournal(w)}>{t}</button>)}
    </div>
    {journal === "umsatz" ? <Umsatz d={d} /> : <Journal key={journal} d={d} neu={neu} typ={journal} />}
  </>;
}

const LEER = { partnerCode: "", partnerName: "", artCode: "", artName: "", zeichnung: "", ident: "", nrVon: "", nrBis: "",
  ihreVon: "", ihreBis: "", terminVon: "", terminBis: "", datumVon: "", datumBis: "", art: "", stand: "offen", termine: "alle", gw: false };

// Liefertermin einer Abrufzeile als Datum (für Filter und Sortierung)
// Ein Abruf ohne Termin zählt wie im Gewatec mit seinem „bis“-Datum
const terminIso = (x) => x.termin || (x.kw ? kwZuDatum(x.kw) : "") || (x.abruf && x.bis) || "";
const terminAnzeige = (x) => (x.abruf ? "Abruf" + (x.bis ? " bis " + datumText(x.bis) : "")
  : x.kw && !x.termin ? "KW " + x.kw : x.termin ? (x.kw ? "KW " + kwText(x.termin) + " · " : "") + datumText(x.termin) : "–");

// Eine Zeile je Liefertermin. Bei Rahmen mit Lieferplan wird die gelieferte bzw.
// eingegangene Menge der Reihe nach auf die Termine verteilt (wie im Lieferplan).
function journalZeilen(d, typ) {
  const z = [];
  d.belege.filter((b) => b.typ === typ && b.status !== "storniert").forEach((b) => {
    const partner = d.partnerMap.get(b.partner_id) || {};
    (d.posJe.get(b.id) || []).forEach((p, pi) => {
      const a = d.artikelMap.get(p.artikel_id) || {};
      const pd = p.daten || {};
      const da = typ === "auftrag" ? geliefert(d, p) : eingegangen(d, p) + zahl(pd.geliefert_gewatec);
      // Wert je Stück wie im Beleg (mit Rabatt und Teuerung)
      const preis = zahl(p.menge) > 0 ? posBetrag(p) / zahl(p.menge) : p.preis != null ? zahl(p.preis) / (posPe(p) || 1) : 0;
      // Gewählte Fälligkeiten der Lieferscheine zuerst (abrufVerteilung), nur bei Aufträgen
      const ver = typ === "auftrag" ? abrufVerteilung(d, p) : null;
      const abrufe = (pd.abrufe || []).map((x, k) => (ver ? { ...x, _da: ver[k] } : x)).filter((x) => zahl(x.menge) > 0);
      const termine = abrufe.length ? abrufe : [{ termin: p.termin || "", kw: p.termin_kw ? (p.termin ? kwText(p.termin) : p.termin_kw) : "", menge: zahl(p.menge) }];
      let rest = da;
      termine.forEach((x, ti) => {
        const m = zahl(x.menge);
        const weg = x._da != null ? Math.min(m, x._da) : Math.min(m, Math.max(0, rest)); rest -= weg;
        // Im Gewatec erledigte Position eines noch offenen Auftrags zählt nicht mehr (sql/gewatec-abgleich.sql
        // markiert sie seit 1.989.2 mit erledigt_gewatec; Patrick 1. Dezember 2026: 1'000 CHF Differenz)
        const offen = b.status === "abgeschlossen" || posErledigt(p) ? 0 : Math.max(0, m - weg);
        z.push({ key: p.id + ":" + ti, b, p, echt: true, partnerCode: partner.nr || "", partnerName: partner.name || "",
          artCode: a.nr ? a.nr + (pd.idx || a.idx ? " " + (pd.idx || a.idx) : "") : p.text || "", artName: a.bezeichnung || p.text || "",
          zeichnung: a.zeichnung || "", ident: identNr(a), nr: b.nr, pos: p.pos || (pi + 1) * 10,
          ihre: (b.daten || {}).ihre_nr || (b.daten || {}).bestellung || "", datum: b.datum || "", art: b.art || "einzel",
          beArt: typ === "bestellung" ? bestellArt(d, b) : "", abruf: !!x.abruf, termin: terminIso(x), terminText: terminAnzeige(x),
          menge: m, da: weg, offen, me: p.einheit || a.einheit || "", wert: offen * preis });
      });
    });
  });
  return z;
}

// Gewatec-Verlauf als erledigte Zeilen (eine je Position, ohne Termin)
function gwZeilen(d, typ, zeilen) {
  return zeilen.map((g) => {
    const a = (g.artikel_id && d.artikelMap.get(g.artikel_id)) || {};
    const pa = (g.partner_id && d.partnerMap.get(g.partner_id)) || {};
    return { key: g.gw_key, gw: g, echt: false, partnerCode: pa.nr || "", partnerName: pa.name || g.partner || "",
      artCode: a.nr || g.artikelcode || "", artName: a.bezeichnung || g.text || "", zeichnung: a.zeichnung || "", ident: identNr(a),
      nr: g.nr, pos: (g.daten || {}).pos || "", ihre: g.ihre_nr || "", datum: g.datum || "", art: "einzel",
      beArt: typ === "bestellung" ? gwBestellArt(d, { pos: [g] }) : "", abruf: false, termin: "", terminText: "Gewatec",
      menge: zahl(g.menge), da: zahl(g.menge), offen: 0, me: g.einheit || "", wert: 0 };
  });
}

const enthaelt = (t, s) => !s.trim() || String(t || "").toLowerCase().includes(s.trim().toLowerCase());
const zwischen = (w, von, bis) => (!von || (w && w >= von)) && (!bis || (w && w <= bis));
const nrZwischen = (w, von, bis) => (!von || String(w) >= von.trim()) && (!bis || String(w) <= bis.trim());

function Journal({ d, neu, typ }) {
  const auftrag = typ === "auftrag";
  const [f, setF] = useState(() => ({ ...LEER, ...((gemerkt.filter || {})[typ] || {}) }));
  useGemerkt(gemerkt, { filter: { ...(gemerkt.filter || {}), [typ]: f } });
  const set = (n) => (e) => { const v = e.target.type === "checkbox" ? e.target.checked : e.target.value; setF((x) => ({ ...x, [n]: v })); };
  const [mark, setMark] = useState(() => new Set());
  const [sort, sortKlick] = useSortierung();
  const [gwAnzahl, setGwAnzahl] = useState(3000);
  const gwAn = f.gw && f.stand !== "offen" && f.termine !== "abrufe";
  const gw = useGewatecBelege({ an: gwAn, typen: [typ], anzahl: gwAnzahl, suche: "" });
  const alle = useMemo(() => journalZeilen(d, typ), [d, typ]);
  const echteNr = useMemo(() => new Set(d.belege.filter((b) => b.typ === typ).map((b) => b.nr)), [d, typ]);
  const zeilen = alle.concat(gwAn ? gwZeilen(d, typ, gw.zeilen.filter((g) => !echteNr.has(g.nr))) : []).filter((z) =>
    enthaelt(z.partnerCode, f.partnerCode) && enthaelt(z.partnerName, f.partnerName) && enthaelt(z.artCode, f.artCode)
    && enthaelt(z.artName, f.artName) && enthaelt(z.zeichnung, f.zeichnung) && enthaelt(z.ident, f.ident)
    && nrZwischen(z.nr, f.nrVon, f.nrBis) && nrZwischen(z.ihre, f.ihreVon, f.ihreBis)
    && zwischen(z.termin, f.terminVon, f.terminBis) && zwischen(z.datum, f.datumVon, f.datumBis)
    && (!f.art || (auftrag ? z.art === f.art : z.beArt === f.art))
    && (f.stand === "alle" || (f.stand === "offen" ? z.offen > 0 : z.offen <= 0))
    && (f.termine === "alle" || (f.termine === "abrufe" ? z.abruf : !z.abruf)));
  const spalten = [
    ["Artikel-Code", (z) => z.artCode], ["Artikel-Matchcode", (z) => z.artName], ["Zeichnungs-Nr.", (z) => z.zeichnung],
    ["Ident-Nr.", (z) => z.ident], [auftrag ? "Kunden-Code" : "Lieferanten-Code", (z) => z.partnerCode], [auftrag ? "Kunde" : "Lieferant", (z) => z.partnerName],
    [auftrag ? "Auftrags-Nr-Pos." : "Bestell-Nr-Pos.", (z) => z.nr + (z.pos ? "-" + z.pos : "")], ["Liefertermin", (z) => z.terminText, (z) => z.termin],
    ["Fälligkeitsmenge", (z) => mengeText(z.menge), (z) => z.menge], [auftrag ? "Geliefert" : "Eingegangen", (z) => mengeText(z.da), (z) => z.da],
    ["Offene Menge", (z) => mengeText(z.offen), (z) => z.offen], ["ME", (z) => z.me],
    [auftrag ? "Offener Auftragswert" : "Offener Bestellwert", (z) => chf(z.wert), (z) => z.wert],
  ];
  const RECHTS = [8, 9, 10, 12];
  // Eigene Spaltenordnung je Person, getrennt für Auftrags- und Bestelljournal
  const sp = useSpalten("journal." + typ, spalten.map((s) => s[0]));
  const textVon = (z, i) => { const s = spalten[i - 1]; return s ? String(s[2] ? s[2](z) : s[1](z)) : ""; };
  const reihe = sortiert(zeilen, sort, textVon);
  const summeOffen = zeilen.reduce((s, z) => s + z.offen, 0);
  const summeMark = zeilen.filter((z) => mark.has(z.key)).reduce((s, z) => s + z.offen, 0);
  const summeWert = zeilen.reduce((s, z) => s + z.wert, 0);
  const oeffnen = (z) => (z.echt ? belegOeffnen(d, neu, z.b) : gwBelegOeffnen(d, typ, z.nr));
  const markUm = (k) => setMark((m) => { const n = new Set(m); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const titel = auftrag ? "Auftragsjournal" : "Bestelljournal";
  const F = ({ l, n, typ: t, w }) => <label className="gf-f"><span className="gf-l">{l}</span>
    <input type={t || "text"} value={f[n]} onChange={set(n)} data-journal-feld={n} style={w ? { maxWidth: w } : undefined} /></label>;
  return <div className="journal" data-journal={typ}>
    <div className="journal__filter">
      <fieldset className="gf-gruppe"><legend>{auftrag ? "Kunde" : "Lieferant"}</legend>
        {F({ l: "Code", n: "partnerCode" })}{F({ l: "Matchcode", n: "partnerName" })}</fieldset>
      <fieldset className="gf-gruppe"><legend>Artikel</legend>
        {F({ l: "Code", n: "artCode" })}{F({ l: "Matchcode", n: "artName" })}{F({ l: "Zeichnungs-Nr.", n: "zeichnung" })}{F({ l: "Ident-Nr.", n: "ident" })}</fieldset>
      <fieldset className="gf-gruppe journal__bereich"><legend>{auftrag ? "Auftrag" : "Bestellung"}</legend>
        <div className="journal__vonbis"><span>{auftrag ? "Auftrags-Nr." : "Bestell-Nr."}</span>{F({ l: "von", n: "nrVon" })}{F({ l: "bis", n: "nrBis" })}</div>
        <div className="journal__vonbis"><span>{auftrag ? "Bestell-Nr. Kunde" : "Bestätigung"}</span>{F({ l: "von", n: "ihreVon" })}{F({ l: "bis", n: "ihreBis" })}</div>
        <div className="journal__vonbis"><span>Liefertermin</span>{F({ l: "von", n: "terminVon", typ: "date" })}{F({ l: "bis", n: "terminBis", typ: "date" })}</div>
        <div className="journal__vonbis"><span>{auftrag ? "Auftragsdatum" : "Bestelldatum"}</span>{F({ l: "von", n: "datumVon", typ: "date" })}{F({ l: "bis", n: "datumBis", typ: "date" })}</div>
        <label className="gf-f"><span className="gf-l">{auftrag ? "Auftragsart" : "Bestellart"}</span>
          <select value={f.art} onChange={set("art")} data-journal-feld="art">
            <option value="">Alle</option>
            {(auftrag ? [["einzel", "Einzelauftrag"], ["rahmen", "Rahmenauftrag"]] : [["roh", "Rohmaterial"], ["za", "ZA extern"], ["andere", "Andere"]])
              .map(([w, t]) => <option key={w} value={w}>{t}</option>)}
          </select></label>
      </fieldset>
      <fieldset className="gf-gruppe"><legend>Liefertermine</legend>
        {[["offen", "Offen"], ["erledigt", "Erledigt"], ["alle", "Alle"]].map(([w, t]) => <label key={w} className="feld-haken" data-journal-stand={w}>
          <input type="radio" name={"stand-" + typ} checked={f.stand === w} onChange={() => setF((x) => ({ ...x, stand: w }))} /><span>{t}</span></label>)}
        <hr />
        {[["termine", "Termine"], ["abrufe", "Abrufe"], ["alle", "Alle"]].map(([w, t]) => <label key={w} className="feld-haken" data-journal-termine={w}>
          <input type="radio" name={"termine-" + typ} checked={f.termine === w} onChange={() => setF((x) => ({ ...x, termine: w }))} /><span>{t}</span></label>)}
        <hr />
        <label className="feld-haken" title="Alte Belege aus dem Gewatec, nur bei Erledigt oder Alle" data-journal-gw="">
          <input type="checkbox" checked={f.gw} onChange={set("gw")} /><span>Gewatec-Verlauf{gwAn && gw.laedt ? " …" : ""}</span></label>
      </fieldset>
    </div>
    <div className="mat-kopf">
      <button className="knopf knopf--klein" onClick={() => { setF({ ...LEER }); setMark(new Set()); }}>Filter leeren</button>
      <span className="klein" data-journal-anzahl="">{alt.zahlText(zeilen.length)} Zeilen</span>
      {gwAn && gw.mehr && <button className="knopf knopf--klein" onClick={() => setGwAnzahl((n) => n + 10000)}>Mehr aus dem Gewatec</button>}
      {gwAn && gw.fehlt && <span className="klein">Gewatec-Verlauf auf dem Server noch nicht eingerichtet.</span>}
    </div>
    <div className="gf-tab-huelle journal__tabelle">
      <table className="gf-tab">
        <thead><tr><th></th>{sp.reihe.map((i) => <SortKopf key={i} k={spalten[i][0]} i={i + 1} sort={sort} klick={sortKlick} className={RECHTS.includes(i) ? "rechts" : ""} attr={sp.kopfAttr(i)} griff={sp.griff(i)} />)}{sp.knopf}</tr></thead>
        <tbody>
          {!reihe.length && <tr><td colSpan={sp.reihe.length + 2} className="gf-tab__leer">Keine Zeilen für diese Filter.</td></tr>}
          {reihe.slice(0, 2000).map((z) => <tr key={z.key} className={"erp-klick" + (z.echt ? "" : " erp-gewatec") + (mark.has(z.key) ? " gewaehlt" : "")}
            data-journal-zeile={z.nr} onDoubleClick={() => oeffnen(z)}>
            <td><input type="checkbox" checked={mark.has(z.key)} onChange={() => markUm(z.key)} aria-label="markieren" /></td>
            {sp.reihe.map((i) => { const fn = spalten[i][1]; return <td key={i} className={RECHTS.includes(i) ? "rechts" : ""} onClick={i === 6 ? () => oeffnen(z) : undefined}>
              {i === 6 ? <b className="journal__nr">{fn(z)}</b> : fn(z)}</td>; })}<td className="erp-spalten-rest" />
          </tr>)}
        </tbody>
      </table>
    </div>
    {reihe.length > 2000 && <p className="klein">Es werden die ersten 2'000 von {alt.zahlText(reihe.length)} Zeilen gezeigt. Summen, Druck und CSV enthalten alle.</p>}
    <div className="journal__summen">
      <span>Summe offen <b data-journal-summe="offen">{mengeText(summeOffen)}</b></span>
      <span>Summe offen (markiert) <b data-journal-summe="markiert">{mengeText(summeMark)}</b></span>
      <span>{auftrag ? "Offener Auftragswert" : "Offener Bestellwert"} CHF <b data-journal-summe="wert">{chf(summeWert)}</b></span>
      <button className="knopf" data-journal-drucken="" onClick={() => journalDrucken(titel, spalten, RECHTS, reihe, f, summeOffen, summeWert)}>Journal drucken</button>
      <button className="knopf" data-journal-csv="" onClick={() => journalCsv(titel, spalten, reihe)}>⬇ CSV für Excel</button>
    </div>
  </div>;
}

function journalDrucken(titel, spalten, rechts, reihe, f, summeOffen, summeWert) {
  const esc = alt.esc;
  const filter = [f.partnerCode, f.partnerName, f.artCode, f.artName, f.nrVon && "Nr. ab " + f.nrVon, f.nrBis && "bis " + f.nrBis,
    f.terminVon && "Termin ab " + datumText(f.terminVon), f.terminBis && "bis " + datumText(f.terminBis),
    { offen: "offene", erledigt: "erledigte", alle: "alle" }[f.stand] + " Liefertermine"].filter(Boolean).join(" · ");
  const roh = "<!doctype html><html><head><meta charset='utf-8'><title>" + esc(titel) + "</title><style>"
    + "@page{size:A4 landscape;margin:10mm}body{font:8.5pt Arial,sans-serif;color:#111}h1{font-size:14pt;margin:24px 0 2px}"
    + "table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border-bottom:1px solid #ccc;padding:3px 3px;text-align:left;vertical-align:top}"
    + "th{background:#eef2f7}.r{text-align:right}.summe{margin-top:8px;font-size:10pt}small{color:#555}</style></head><body><!--INHALT-->"
    + "<h1>" + esc(titel) + "</h1><small>" + esc(filter) + " · Stand " + esc(datumText(new Date().toISOString().slice(0, 10))) + "</small>"
    + "<table><thead><tr>" + spalten.map(([k], i) => "<th" + (rechts.includes(i) ? " class='r'" : "") + ">" + esc(k) + "</th>").join("") + "</tr></thead><tbody>"
    + reihe.map((z) => "<tr>" + spalten.map(([, fn], i) => "<td" + (rechts.includes(i) ? " class='r'" : "") + ">" + esc(String(fn(z))) + "</td>").join("") + "</tr>").join("")
    + "</tbody></table><p class='summe'>Summe offen <b>" + esc(mengeText(summeOffen)) + "</b> · Offener Wert CHF <b>" + esc(chf(summeWert)) + "</b></p>"
    + "<script>setTimeout(()=>print(),300)</script></body></html>";
  const w = window.open("", "_blank");
  if (!w) { alt.meldung("Das Fenster wurde vom Browser blockiert.", "warn"); return; }
  w.document.write(briefBlatt(roh));
  w.document.close();
}

function journalCsv(titel, spalten, reihe) {
  const feld = (t) => '"' + String(t ?? "").replace(/"/g, '""') + '"';
  const text = [spalten.map(([k]) => feld(k)).join(";")]
    .concat(reihe.map((z) => spalten.map(([, fn, roh]) => feld(roh && typeof roh(z) === "number" ? String(roh(z)).replace(".", ".") : fn(z))).join(";"))).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }));
  const l = document.createElement("a");
  l.href = url; l.download = titel + "-" + new Date().toISOString().slice(0, 10) + ".csv";
  document.body.appendChild(l); l.click(); l.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- Umsatzentwicklung (seit 1.959.0, Wunsch Patrick 28. November 2026: „dann brauche ich das
// in den statistiken, mit auswahl für den zeitraum“, Vorlage Gewatec-Blatt „Umsatzentwicklung“) ----------
// Je Monat: Umsatz fakturiert (Rechnungen minus Gutschriften, netto), Umsatz geliefert (Lieferscheine
// ohne Rechnung, zum Auftragspreis), Umsatz Auftragsbestand (offene Liefertermine; ohne Termin bzw. Abruf
// im Dezember wie im Gewatec „auf Abruf“, überfällige aus Vorjahren im Januar), Budget und Differenz.
// Frühere Jahre kommen aus dem Gewatec-Verlauf. Das Budget je Monat steht in app_config „erp_budget“.
const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
const BUDGET_KONFIG = "erp_budget";
const rund = (n) => alt.zahlText(Math.round(n));

async function budgetLaden() {
  const r = await alt.db.from("app_config").select("wert").eq("schluessel", BUDGET_KONFIG).maybeSingle();
  try { return r.data && r.data.wert ? (typeof r.data.wert === "string" ? JSON.parse(r.data.wert) : r.data.wert) : {}; } catch { return {}; }
}

// ---------- Filter Kunde, Artikel, Maschine (seit 1.1060.0, Wunsch Patrick 4. Dezember 2026: „auch weitere
// filterfunktionen einfügen. Kunde, Artikel, Maschine (falls möglich, ich denke ab neuem erp)“) ----------
// Mit Filter wird je Position statt je Beleg gerechnet. Die Maschine kommt über die Charge: jede Lieferung
// bucht die Charge = FA-Nr. (Fertigmeldung), der FA im HOFER-ERP kennt seine Maschine von der Planwand
// (daten.planwand, Auslöser jobs_erp_fa). Rechnung → Lieferschein-Position → Charge → FA → Maschine;
// offene Aufträge über den verknüpften FA (daten.kunde_auftrag.position_id). Gewatec-Verlauf über seine Charge.
// Was keiner Maschine zuzuordnen ist, läuft als „ohne Maschine“, damit die Summen aufgehen.
export const OHNE_MASCHINE = "(ohne Maschine)";
// Seit 1.1156.0 (Patrick 9. Dezember 2026: „kannst du ohne maschine aufsplitten in unterkategorien?“):
// was keiner Maschine gehört, läuft in eine dieser Gruppen; jede ist einzeln wählbar, zusammen = „ohne Maschine“.
export const OHNE_TEILE = [
  ["porto", "ohne Maschine: Porto und Verpackung"],
  ["einmal", "ohne Maschine: Werkzeug-/Einmalkosten"],
  ["hofer", "ohne Maschine: HOCO-Artikel ohne FA/Arbeitsplan"],
  // Seit 1.1159.0 (Patrick 9. Dezember 2026: „Für handelsteile mach eine separate zeile“): HOCO-Artikel, die
  // eingekauft und nur kontrolliert werden (Arbeitsgang EINKHT „Einkauf Handelsteil“)
  ["handelsteil", "ohne Maschine: HOCO-Handelsteile (eingekauft)"],
  // Seit 1.1159.0 (Patrick 9. Dezember 2026: „Pauschal und muster sind dienstleistungen z.b. auch vermietung von
  // personal und pauschal verkaufte maschinenstunden für prototyping“)
  ["dienst", "ohne Maschine: Dienstleistungen (Pauschal, Muster, Personal)"],
  ["frueher", "ohne Maschine: frühere Maschine (nur Arbeitsplan)"],
  ["handel", "ohne Maschine: Handelsware (Werkzeug, Material)"],
  ["frei", "ohne Maschine: Freitext / Artikel unbekannt"],
];
const OHNE = Object.fromEntries(OHNE_TEILE);
// Dienstleistungen ohne Maschine: Pauschalen, Muster, Personalvermietung, verkaufte Maschinenstunden (Prototyping)
const DIENST = /pauschal|muster|vermiet|personal|maschinenstunde|prototyp|dienstleist/i;
const OHNE_KEYS = OHNE_TEILE.map(([, t]) => t);
const maschineText = (pw) => (pw ? [pw.maschine_nr, pw.maschine].filter(Boolean).join(" ") : "");
// FA-Nr. aus einer Charge: ganz, sonst die ersten 6 Ziffern (FA-Nummernkreis 6-stellig, Charge „123456-1“ o. ä.)
const faNrAus = (ch) => { const t = String(ch || "").trim(); const m = t.match(/^\d{6}/); return [t, m ? m[0] : ""]; };
// Seit 1.1060.1 (Patrick 4. Dezember 2026 mit Bildschirmfoto: Maschine 128 überall 0): die Gewatec-Rechnungen
// und -Lieferscheine tragen keine FA-Nr. als Charge. Darum zweiter Weg über den Artikel: der FA dieses Artikels,
// der zuletzt vor dem Belegdatum begann (sonst der nächste danach), sonst die Maschine im Arbeitsplan des Artikels.
// Seit 1.1158.0 (Patrick 9. Dezember 2026: „Ja mach das“, alte Gewatec-FAs übernehmen): zweiter Parameter
// altFa = Zeilen der Ansicht erp_fa_gewatec (sql/erp-fa-gewatec.sql), je alter Gewatec-FA die Maschine von der
// Planwand. Damit zählt ein Gewatec-Umsatz zur Maschine des letzten FA dieses Artikels vor dem Beleg statt
// zur Maschine im Arbeitsplan. FAs aus dem HOFER-ERP (daten.planwand) gehen vor.
export function maschinenIndex(d, altFa) {
  const jeFa = new Map(), jeAuftragPos = new Map(), jeArtikel = new Map();
  const altErste = new Map((altFa || []).map((z) => [String(z.fa), z.erste || ""]));
  d.belege.forEach((b) => {
    if (b.typ !== "fertigung" || b.status === "storniert") return;
    const m = maschineText((b.daten || {}).planwand);
    if (!m) return;
    jeFa.set(String(b.nr), m);
    const pw = (b.daten || {}).planwand || {};
    const aid = pw.artikel_id || ((d.posJe.get(b.id) || [])[0] || {}).artikel_id;
    // Seit 1.1159.5 (Patrick 9. Dezember 2026: „Maschine 202 hat jetzt gar keinen umsatz mehr“): ein FA, der auf
    // der Planwand schon lange läuft (2025008079 seit 2023 auf 202), zählt ab seiner ersten Gewatec-Buchung,
    // sonst gewinnen ältere Gewatec-FAs desselben Artikels, die danach begannen
    const gwErste = altErste.get(String(b.nr)) || "";
    const datum = [b.datum || "", gwErste].sort().pop();
    if (aid) { if (!jeArtikel.has(aid)) jeArtikel.set(aid, []); jeArtikel.get(aid).push({ datum, m }); }
    const ka = (b.daten || {}).kunde_auftrag;
    if (ka && ka.position_id && !jeAuftragPos.has(ka.position_id)) jeAuftragPos.set(ka.position_id, m);
  });
  // Alte Gewatec-FAs: Artikel über die ID, sonst über die HOCO Nr. (Artikelcode); Datum = erste Buchung
  const nrZuId = new Map();
  d.artikel.forEach((a) => { if (a.nr && !nrZuId.has(a.nr)) nrZuId.set(a.nr, a.id); });
  (altFa || []).forEach((z) => {
    const m = [z.maschine_nr, z.maschine].filter(Boolean).join(" ");
    if (!m || !z.fa || jeFa.has(String(z.fa))) return;
    jeFa.set(String(z.fa), m);
    const aid = (z.artikel_id && d.artikelMap.has(z.artikel_id) && z.artikel_id) || nrZuId.get(String(z.artikelcode || "").trim());
    if (aid) { if (!jeArtikel.has(aid)) jeArtikel.set(aid, []); jeArtikel.get(aid).push({ datum: z.erste || z.letzte || "", m }); }
  });
  // Charge je Lieferschein-Position aus den Lieferbuchungen
  const chargeJePos = new Map();
  (d.bewegungen || []).forEach((w) => { if (w.art === "lieferung" && w.position_id && w.charge && !chargeJePos.has(w.position_id)) chargeJePos.set(w.position_id, w.charge); });
  jeArtikel.forEach((l) => l.sort((x, y) => String(x.datum).localeCompare(String(y.datum))));
  const liste = [...new Set(jeFa.values())].sort((x, y) => x.localeCompare(y, "de", { numeric: true }));
  // Arbeitsplan-Maschine („128“) auf den vollen Namen von der Planwand („128 Star SW-20“) bringen
  // Seit 1.1157.1 (Patrick 9. Dezember 2026: „Wie kommst du … auf 1000 kontrolle/ 1001 maschine einrichten/ 1002
  // reinigungsanlage/ 1003 spedition?“): im Arbeitsplan stehen auch Arbeitsplätze ab Nr. 1000 (Kontrolle,
  // Einrichten, Reinigung, Spedition); das sind keine Maschinen und zählen nicht. Kalkulations-Varianten wie
  // „121 10-14h SW-20“ gehören über die Nummer zur Maschine „121 …“ der Planwand.
  // Seit 1.1159.4 (Patrick 9. Dezember 2026: „Maschine 107/108/109/110/112/118 gibt es nicht mehr“): nur Maschinen,
  // die es in der Maschinenliste noch gibt. Arbeitspläne mit einer früheren Maschine kommen in die Untergruppe
  // „frühere Maschine (nur Arbeitsplan)“, sofern weder FA noch Stückliste/Grundartikel eine Maschine liefern.
  const vorhanden = altFa && Array.isArray(altFa.maschinen) && altFa.maschinen.length ? new Set(altFa.maschinen) : null;
  const vollName = (t) => {
    const k = String(t || "").trim(); if (!k) return "";
    // Nur echte Maschinen-Nummern 100–999 (Planwand); „1“, Lieferanten-Namen und Arbeitsplätze ab 1000 nicht (1.1157.2)
    const nr = (k.match(/^(\d+)\b/) || [])[1];
    if (!nr || Number(nr) < 100 || Number(nr) >= 1000) return "";
    if (vorhanden && !vorhanden.has(nr)) return "";
    const ohneZeit = k.replace(/\s+\d+-\d+h\b/, "");
    return liste.find((x) => x === k || x === ohneZeit || x.startsWith(k + " ") || (nr && (x === nr || x.startsWith(nr + " ")))) || ohneZeit;
  };
  const planAg = (a) => ((a && a.arbeitsplan) || []).find((x) => !x.extern && vollName(x.maschine));
  // Seit 1.1156.0: auch Arbeitsplan-Maschinen ohne FA in die Liste, sonst fehlte ihr Umsatz, wenn alle
  // Maschinen markiert sind, und die Summe ginge nicht mehr auf den Gesamtumsatz auf
  const ausPlan = new Set();
  d.artikel.forEach((a) => { const ag = planAg(a); if (ag) ausPlan.add(vollName(ag.maschine)); });
  ausPlan.forEach((m) => { if (m && !liste.includes(m)) liste.push(m); });
  liste.sort((x, y) => x.localeCompare(y, "de", { numeric: true }));
  const artikelNr = new Map();
  // Gleiche HOCO Nr. mehrfach (alte Indexe): der Artikel mit FA bzw. Arbeitsplan gewinnt
  const gewicht = (a) => (jeArtikel.has(a.id) ? 2 : 0) + (((a.arbeitsplan || []).length) ? 1 : 0);
  d.artikel.forEach((a) => {
    if (a.art !== "hofer" || !a.nr) return;
    const alt2 = artikelNr.get(a.nr);
    if (!alt2 || gewicht(a) > gewicht(d.artikelMap.get(alt2))) artikelNr.set(a.nr, a.id);
  });
  // Seit 1.1159.0 (Patrick 9. Dezember 2026: „die panikstifte sind baugruppen … das sind artikel, welche auf
  // den maschinen hergestellt werden und fa's haben“): eine Baugruppe ohne eigenen FA und ohne Maschine im
  // Arbeitsplan zählt zur Maschine ihres ersten Stücklisten-Teils, das eine Maschine hat (FA, sonst Arbeitsplan).
  const ausArtikel = (artikelId, code, datum, tiefe = 0) => {
    const aid = artikelId || (code && artikelNr.get(String(code).trim().split(/\s+/)[0])) || null;
    if (!aid) return "";
    const l = jeArtikel.get(aid);
    if (l && l.length) {
      const vor = datum ? l.filter((x) => x.datum && x.datum <= datum) : [];
      return (vor.length ? vor[vor.length - 1] : l[0]).m;
    }
    const a = d.artikelMap.get(aid);
    const ag = planAg(a);
    if (ag) return vollName(ag.maschine);
    const sl = a && a.daten && Array.isArray(a.daten.stueckliste) ? a.daten.stueckliste : [];
    if (tiefe < 3) for (const t of sl) {
      const m = ausArtikel(t.artikel_id && d.artikelMap.has(t.artikel_id) ? t.artikel_id : null, t.nr, datum, tiefe + 1);
      if (m) return m;
    }
    // Seit 1.1159.2 (Patrick 9. Dezember 2026: „Such bei nur fremdbearbeitung nach einem fa oder einem arbeitsplan,
    // wo der artikel auch drehen drinn hatte und nimm die letzte maschine wo er gedreht wurde“): eigene frühere FAs
    // mit Maschine zählen oben schon (jeArtikel). Variante „10156-0026/1“ (nur Fremdbearbeitung, ab HFL-Teilen am
    // Lager) zählt zur letzten Maschine des gedrehten Grundartikels „10156-0026“ vor dem Belegdatum.
    const grund = a && a.nr && a.nr.includes("/") ? a.nr.split("/")[0].trim() : "";
    if (grund && tiefe < 3) return ausArtikel(null, grund, datum, tiefe + 1);
    return "";
  };
  const ausCharge = (ch) => { const [a, b] = faNrAus(ch); return jeFa.get(a) || (b && jeFa.get(b)) || ""; };
  const lsPos = (p, datum) => (p ? ausCharge(chargeJePos.get(p.id) || (p.daten || {}).charge) || ausArtikel(p.artikel_id, "", datum) : "");
  const artikelId = (id, code) => id || (code && artikelNr.get(String(code).trim().split(/\s+/)[0])) || null;
  const fruehereMaschine = (a) => !!vorhanden && ((a && a.arbeitsplan) || []).some((x) => {
    const nr = (String(x.maschine || "").trim().match(/^(\d+)\b/) || [])[1];
    return !x.extern && nr && Number(nr) >= 100 && Number(nr) < 1000 && !vorhanden.has(nr);
  });
  return { ausCharge, lsPos, ausArtikel, liste, artikelId, fruehereMaschine,
    gw: (g) => ausCharge(g.charge) || ausArtikel(g.artikel_id, g.artikelcode, g.datum),
    auftragPos: (p, datum) => jeAuftragPos.get(p.id) || ausArtikel(p.artikel_id, "", datum) };
}
// Seit 1.1156.0 (Wunsch Patrick 9. Dezember 2026: „in der maschinenauswahl maschinen markieren können.
// Dann sollen die markierten maschinen in der umsatzentwicklung aufgelistet sein“): mehrere Maschinen
// markieren, auch „(ohne Maschine)“. Keine markiert = alle ohne Aufteilung. Jeder Umsatz gehört genau
// einer Maschine (oder „ohne“), Porto/Verpackung des Kopfes zählt zu „ohne Maschine“; darum ergibt
// alles markiert exakt den Gesamtumsatz.
const UMSATZ_FILTER_LEER = { kunde: "", artikel: "", maschinen: [] };
// Gemerkter Filter von früher hatte eine einzelne Maschine (Text)
const filterLaden = (g) => { const f = { ...UMSATZ_FILTER_LEER, ...(g || {}) };
  if (!Array.isArray(f.maschinen)) f.maschinen = [];
  if (typeof f.maschine === "string" && f.maschine && !f.maschinen.length) f.maschinen = [f.maschine];
  // „(ohne Maschine)“ als Ganzes (frühere Wahl) = alle Untergruppen
  if (f.maschinen.includes(OHNE_MASCHINE)) f.maschinen = f.maschinen.filter((m) => m !== OHNE_MASCHINE).concat(OHNE_KEYS.filter((k) => !f.maschinen.includes(k)));
  delete f.maschine; return f; };
const filterAktiv = (f) => !!(f && (f.kunde.trim() || f.artikel.trim() || (f.maschinen || []).length));
// Prüft eine Umsatzzeile {partner, artikel} gegen den Filter Kunde/Artikel (Maschine separat)
function umsatzPasst(d, f, x) {
  const pa = (x.partner_id && d.partnerMap.get(x.partner_id)) || {};
  const a = (x.artikel_id && d.artikelMap.get(x.artikel_id)) || {};
  return enthaelt([pa.nr, pa.name, x.partner].filter(Boolean).join(" "), f.kunde)
    && enthaelt([a.nr, a.bezeichnung, a.zeichnung, identNr(a), x.artikel].filter(Boolean).join(" "), f.artikel);
}

function umsatzRechnen(d, jahr, gwZeilen, gwLs, f, altFa) {
  const filt = filterAktiv(f) ? f : null;
  const mset = filt && filt.maschinen.length ? new Set(filt.maschinen) : null;
  const mi = mset ? maschinenIndex(d, altFa) : null;
  const leer = () => Array(12).fill(0);
  const fakt = leer(), lief = leer(), best = leer();
  // Je markierter Maschine dieselben drei Reihen
  const jeM = {};
  if (mset) mset.forEach((m) => { jeM[m] = { fakt: leer(), lief: leer(), best: leer() }; });
  // passt(x, maschine): prüft Kunde/Artikel und die markierten Maschinen; gibt die Maschine (bzw. true ohne
  // Maschinenfilter) zurück oder false. buche(art, monat, betrag, m) zählt ins Total und zur Maschine.
  // Untergruppe von „ohne Maschine“: Porto/Verpackung (Kopf oder Gewatec-Zeile ohne Artikel), Unterpositionen
  // (Werkzeugkosten u. ä.), sonst nach dem Artikel: HOCO-Artikel, Handelsware oder gar kein Artikel
  const ohneGruppe = (x) => {
    if (x.neben) return OHNE.porto;
    if (x.up) return OHNE.einmal;
    const aid = mi.artikelId(x.artikel_id, x.code);
    const a = aid && d.artikelMap.get(aid);
    if (!a && /porto|verpackung|fracht|versand/i.test(x.text || "")) return OHNE.porto;
    if (!a && DIENST.test(x.text || "")) return OHNE.dienst;
    if (!a && /werkzeug|einricht|einmal/i.test(x.text || "")) return OHNE.einmal;
    if (!a) return OHNE.frei;
    if (/^pauschal/i.test(a.nr || "") || DIENST.test(a.bezeichnung || "")) return OHNE.dienst;
    if (mi.fruehereMaschine(a)) return OHNE.frueher;
    if (a.art === "hofer" && (a.arbeitsplan || []).some((g) => /^EINKHT$/i.test(String(g.ag_code || g.code || "").trim()) || /handelsteil/i.test(g.bez || ""))) return OHNE.handelsteil;
    return a.art === "hofer" ? OHNE.hofer : OHNE.handel;
  };
  const passt = (x, m) => {
    if (filt && !umsatzPasst(d, filt, x)) return false;
    if (!mset) return true;
    const k = m || ohneGruppe(x);
    return mset.has(k) ? k : false;
  };
  const reihe = { fakt, lief, best };
  const buche = (art, mo, w, k) => { reihe[art][mo] += w; if (mset && jeM[k]) jeM[k][art][mo] += w; };
  const imJahr = (iso) => iso && iso.slice(0, 4) === String(jahr);
  const monat = (iso) => Number(iso.slice(5, 7)) - 1;
  const echteRe = new Set();
  d.belege.filter((b) => (b.typ === "rechnung" || b.typ === "gutschrift") && b.status !== "storniert").forEach((b) => {
    echteRe.add(b.typ + ":" + b.nr);
    if (!imJahr(b.datum)) return;
    const vz = (n) => (b.typ === "gutschrift" ? -Math.abs(n) : n);
    if (!filt) { buche("fakt", monat(b.datum), vz(belegSumme(d, b).netto)); return; }
    // Je Position; Nebenkosten des Kopfes (Porto, Verpackung …) gehören zu keinem Artikel und keiner Maschine
    (d.posJe.get(b.id) || []).forEach((p) => {
      const ls = p.bezug_id && d.posMap.get(p.bezug_id);
      const k = passt({ partner_id: b.partner_id, artikel_id: p.artikel_id, artikel: p.text, text: p.text, up: !!(p.daten && p.daten.up) }, mi ? mi.lsPos(ls, b.datum) || mi.ausArtikel(p.artikel_id, "", b.datum) : "");
      if (k) buche("fakt", monat(b.datum), vz(posBetrag(p)), k);
    });
    if (!filt.artikel.trim()) {
      const k = passt({ partner_id: b.partner_id, neben: true }, "");
      if (k) buche("fakt", monat(b.datum), vz(belegSumme(d, b).neben), k);
    }
  });
  gwZeilen.forEach((g) => {
    if ((g.typ !== "rechnung" && g.typ !== "gutschrift") || echteRe.has(g.typ + ":" + g.nr) || !imJahr(g.datum) || (g.daten && g.daten.storniert)) return;
    const k = passt({ partner_id: g.partner_id, partner: g.partner, artikel_id: g.artikel_id, artikel: [g.artikelcode, g.text].filter(Boolean).join(" "), code: g.artikelcode, text: g.text }, mi ? mi.gw(g) : "");
    if (!k) return;
    const w = zahl(g.betrag);
    buche("fakt", monat(g.datum), g.typ === "gutschrift" ? -Math.abs(w) : w, k);
  });
  // Lieferscheine ohne Rechnung
  const verrechnet = new Set();
  d.positionen.forEach((p) => { if (p.bezug_id && (d.belegMap.get(p.beleg_id) || {}).typ === "rechnung") verrechnet.add(p.bezug_id); });
  const posMap = new Map(d.positionen.map((p) => [p.id, p]));
  // Abgeschlossene Lieferscheine sind verrechnet (aus dem Gewatec übernommen: dort fakturiert)
  // Aus dem Gewatec übernommene Lieferscheine zählen unten über den Gewatec-Verlauf (dort steht, ob
  // verrechnet); sonst fiel ein übernommener, noch nicht verrechneter LS ganz weg (Patrick 29.11.2026)
  const ausGw = (b) => !!(b.daten && b.daten.gewatec);
  // Seit 1.1319.2 (Patrick 23. Dezember 2026: „wenn lieferscheine jetzt im dezember erstellt sind, das
  // lieferdatum aber auf einen späteren zeitpunkt lautet, darfst du sie nicht im dezember in die
  // umsatzstatistik rechnen“): Monat und Jahr kommen vom Lieferdatum (lsLieferdatum), nicht vom
  // Erstellungsdatum. Ein im Dezember erstellter LS mit Lieferdatum Januar zählt also im Januar.
  d.belege.filter((b) => b.typ === "lieferschein" && !ausGw(b) && b.status !== "storniert" && b.status !== "abgeschlossen" && imJahr(lsLieferdatum(b))).forEach((b) => {
    const ld = lsLieferdatum(b);
    (d.posJe.get(b.id) || []).forEach((p) => {
      if (verrechnet.has(p.id)) return;
      const k = passt({ partner_id: b.partner_id, artikel_id: p.artikel_id, artikel: p.text, text: p.text, up: !!(p.daten && p.daten.up) }, mi ? mi.lsPos(p, ld) : "");
      if (!k) return;
      const ap = p.bezug_id && posMap.get(p.bezug_id);
      const quelle = p.preis != null ? p : ap;
      if (!quelle || quelle.preis == null) return;
      buche("lief", monat(ld), zahl(p.menge) * zahl(quelle.preis) / (posPe(quelle) || 1) * (1 - zahl((quelle.daten || {}).rabatt) / 100), k);
    });
  });
  // Gewatec-Lieferscheine, die dort noch nicht verrechnet sind (wie die Gewatec-Umsatzentwicklung:
  // Position ohne Faktura-Datum, Kopf nicht „ohne Berechnung“, Liefermenge × Preis des Auftrags; der
  // Abgleich setzt dafür erledigt = false und den Betrag, seit sql/gewatec-abgleich.sql vom 29.11.2026)
  const echteLs = new Set(d.belege.filter((b) => b.typ === "lieferschein" && !ausGw(b)).map((b) => b.nr));
  // Seit 1.1277.2 (Patrick 17. Dezember 2026: „woher kommt umsatz geliefert?? ich habe im hofer erp keine
  // lieferscheine zum verrechnen“): ein aus dem Gewatec übernommener LS, der im HOFER-ERP schon auf einer
  // Rechnung steht (bzw. abgeschlossen oder storniert ist), zählte über den Gewatec-Verlauf weiter als
  // geliefert, solange er im Gewatec selbst noch nicht fakturiert ist (Faulhaber 2026015485/86 = 10'107,
  // verrechnet mit Rechnung 2026009639). Er steckte damit doppelt drin: fakturiert und geliefert.
  // „abgeschlossen“ allein reicht nicht: übernommene LS kommen so an, ohne dass sie verrechnet sind.
  const imErpErledigt = new Set(d.belege.filter((b) => b.typ === "lieferschein" && ausGw(b)).filter((b) => {
    if (b.status === "storniert") return true;
    const ps = d.posJe.get(b.id) || [];
    return ps.length > 0 && ps.every((p) => verrechnet.has(p.id));
  }).map((b) => b.nr));
  (gwLs || []).forEach((g) => {
    if (g.typ !== "lieferschein" || g.erledigt !== false || echteLs.has(g.nr) || imErpErledigt.has(g.nr) || !imJahr(g.datum)) return;
    const k = passt({ partner_id: g.partner_id, partner: g.partner, artikel_id: g.artikel_id, artikel: [g.artikelcode, g.text].filter(Boolean).join(" "), code: g.artikelcode, text: g.text }, mi ? mi.gw(g) : "");
    if (k) buche("lief", monat(g.datum), zahl(g.betrag), k);
  });
  // Auftragsbestand
  journalZeilen(d, "auftrag").filter((z) => z.offen > 0 && z.b.status !== "abgeschlossen").forEach((z) => {
    const k = passt({ partner_id: z.b.partner_id, artikel_id: z.p.artikel_id, artikel: z.p.text, text: z.p.text }, mi ? mi.auftragPos(z.p, z.termin || z.datum) : "");
    if (!k) return;
    // Wie das Gewatec (Abgleich mit Patricks Blatt 28. November 2026): Termine anderer Jahre zählen
    // nicht, Abrufe gar nicht (Patrick: „die abrufe dürfen nicht zählen“), ohne Datum im Dezember
    // Seit 1.968.1: ein Abruf mit Datum im gewählten Jahr zählt in seinem Monat wie im Gewatec (Abruf bis
    // 31.12.2026 = 671 im Dezember, Vergleich mit der Gewatec-Umsatzentwicklung 29. November 2026); Abrufe
    // ohne Datum oder mit Datum in späteren Jahren (die meisten, 31.12.2027) zählen weiterhin nicht
    if (z.abruf) { if (z.termin && imJahr(z.termin)) buche("best", monat(z.termin), z.wert, k); return; }
    const t = z.termin;
    if (!t) { buche("best", 11, z.wert, k); return; }
    if (imJahr(t)) buche("best", monat(t), z.wert, k);
  });
  return { fakt, lief, best, jeM };
}

// Alte Gewatec-FAs mit Maschine (Ansicht erp_fa_gewatec, seit 1.1158.0) einmal je Sitzung laden. Fehlt die
// Ansicht oder geht das Lesen schief, rechnet die Umsatzentwicklung wie vorher (Arbeitsplan).
let alteFaCache = null;
function alteFaLaden() {
  if (alteFaCache) return alteFaCache;
  alteFaCache = (async () => {
    const alle = [];
    for (let ab = 0; ab < 50000; ab += 1000) {
      const r = await alt.zeitlimit(alt.db.from("erp_fa_gewatec").select("fa, artikelcode, artikel_id, erste, letzte, maschine_nr, maschine")
        .not("maschine_nr", "is", null).order("fa").range(ab, ab + 999), 20000, "Alte FAs lesen");
      if (r.error) { alt.fehlerMerken && alt.fehlerMerken("Alte Gewatec-FAs", r.error.message); break; }
      alle.push(...(r.data || []));
      if (!r.data || r.data.length < 1000) break;
    }
    // Seit 1.1159.4: Nummern der vorhandenen Maschinen (Tabelle machines) als Eigenschaft der Liste; Maschinen
    // aus alten Arbeitsplänen, die es nicht mehr gibt (107, 108 …), zählen dann nicht als Maschine
    try {
      const m = await alt.zeitlimit(alt.db.from("machines").select("machine_number"), 15000, "Maschinen lesen");
      if (!m.error && m.data && m.data.length) alle.maschinen = m.data.map((x) => String(x.machine_number || "").trim()).filter(Boolean);
    } catch { /* ohne Liste wie bisher */ }
    return alle;
  })().catch(() => []);
  return alteFaCache;
}
function useAlteFa() {
  const [z, setZ] = useState(null);
  useEffect(() => { let weg = false; alteFaLaden().then((x) => { if (!weg) setZ(x); }); return () => { weg = true; }; }, []);
  return z;
}

// Mehrfachauswahl der Maschinen (seit 1.1156.0): Knopf mit Klappliste und Häkchen, „alle“/„keine“
// zum schnellen Umschalten. Escape oder Klick daneben schliesst nur die Klappliste.
function MaschinenWahl({ liste, wahl, setWahl }) {
  const [offen, setOffen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!offen) return;
    const weg = (e) => { if (ref.current && !ref.current.contains(e.target)) setOffen(false); };
    const taste = (e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); setOffen(false); } };
    document.addEventListener("mousedown", weg); document.addEventListener("keydown", taste, true);
    return () => { document.removeEventListener("mousedown", weg); document.removeEventListener("keydown", taste, true); };
  }, [offen]);
  const alle = [...liste, ...OHNE_KEYS];
  const umschalten = (m) => setWahl(wahl.includes(m) ? wahl.filter((x) => x !== m) : [...wahl, m]);
  // „(ohne Maschine)“ schaltet alle Untergruppen zusammen
  const ohneAlle = OHNE_KEYS.every((k) => wahl.includes(k)), ohneTeil = !ohneAlle && OHNE_KEYS.some((k) => wahl.includes(k));
  const ohneUmschalten = () => setWahl(ohneAlle ? wahl.filter((x) => !OHNE_KEYS.includes(x)) : [...wahl.filter((x) => !OHNE_KEYS.includes(x)), ...OHNE_KEYS]);
  const text = !wahl.length ? "alle (ohne Aufteilung)" : wahl.length === alle.length ? "alle markiert" : wahl.length === 1 ? wahl[0] : wahl.length + " markiert";
  return <div className="gf-f umsatz-mw" ref={ref}>
    <span className="gf-l">Maschine</span>
    <button type="button" className="umsatz-mw__knopf" data-umsatz-filter="maschine" onClick={() => setOffen(!offen)}>{text} ▾</button>
    {offen && <div className="umsatz-mw__liste" data-umsatz-maschinen-liste="">
      <div className="umsatz-mw__schnell">
        <button type="button" className="knopf knopf--klein" data-umsatz-maschinen-alle="" onClick={() => setWahl(alle)}>alle markieren</button>
        <button type="button" className="knopf knopf--klein" data-umsatz-maschinen-keine="" onClick={() => setWahl([])}>keine</button>
      </div>
      {liste.map((m) => <label key={m} className="umsatz-mw__zeile"><input type="checkbox" checked={wahl.includes(m)} onChange={() => umschalten(m)} data-umsatz-maschine-wahl={m} /> {m}</label>)}
      <label className="umsatz-mw__zeile umsatz-mw__ohne"><input type="checkbox" checked={ohneAlle} ref={(el) => { if (el) el.indeterminate = ohneTeil; }} onChange={ohneUmschalten} data-umsatz-maschine-wahl={OHNE_MASCHINE} /> {OHNE_MASCHINE}</label>
      {OHNE_KEYS.map((m) => <label key={m} className="umsatz-mw__zeile umsatz-mw__unter"><input type="checkbox" checked={wahl.includes(m)} onChange={() => umschalten(m)} data-umsatz-maschine-wahl={m} /> {m.replace("ohne Maschine: ", "")}</label>)}
    </div>}
  </div>;
}

function Umsatz({ d }) {
  const jetzt = new Date().getFullYear();
  const [jahr, setJahr] = useState(gemerkt.umsatzJahr || jetzt);
  const [von, setVon] = useState(1);
  const [bis, setBis] = useState(12);
  const [budget, setBudget] = useState(null);
  // Vergleich mit Vorjahren (Wunsch Patrick 28. November 2026: „option mit vergleich zu vorjahren“):
  // fakturierter Umsatz der gewählten Vorjahre je Monat und die Abweichung dazu
  const [vergleich, setVergleich] = useState(gemerkt.umsatzVergleich || 0);
  const [uf, setUf] = useState(() => filterLaden(gemerkt.umsatzFilter));
  useGemerkt(gemerkt, { umsatzJahr: jahr, umsatzVergleich: vergleich, umsatzFilter: uf });
  const setU = (n) => (e) => { const v = e.target.value; setUf((x) => ({ ...x, [n]: v })); };
  const mitFilter = filterAktiv(uf);
  const altFa = useAlteFa();
  const maschinen = useMemo(() => maschinenIndex(d, altFa).liste, [d, altFa]);
  // Vorschläge zum Tippen: Kunden und Hofer-Artikel aus den Stammdaten
  const kunden = useMemo(() => d.partner.filter((p) => p.art === "kunde").map((p) => p.nr + " " + p.name), [d]);
  useEffect(() => { let weg = false; budgetLaden().then((b) => { if (!weg) setBudget(b); }); return () => { weg = true; }; }, []);
  // 99 = „alle bis 2016“ (Wunsch Patrick 28. November 2026); nie vor 2016 zurück, dort beginnt der Gewatec-Verlauf
  const nVj = Math.max(0, Math.min(vergleich, jahr - ERSTES_JAHR));
  const gw = useGewatecBelege({ an: true, typen: ["rechnung", "gutschrift"], von: (jahr - nVj) + "-01-01", bis: jahr + "-12-31", anzahl: 20000 * (nVj + 1), suche: "" });
  const gwLs = useGewatecBelege({ an: true, typen: ["lieferschein"], offen: true, von: jahr + "-01-01", bis: jahr + "-12-31", anzahl: 5000, suche: "" });
  const { fakt, lief, best, jeM } = useMemo(() => umsatzRechnen(d, jahr, gw.zeilen, gwLs.zeilen, uf, altFa), [d, jahr, gw.zeilen, gwLs.zeilen, uf, altFa]);
  const vorjahre = useMemo(() => Array.from({ length: nVj }, (x, k) => jahr - 1 - k)
    .map((y) => ({ y, fakt: umsatzRechnen(d, y, gw.zeilen, null, uf, altFa).fakt })), [d, jahr, nVj, gw.zeilen, uf, altFa]);
  // Das Budget gilt für den ganzen Betrieb: mit Filter Kunde/Artikel/Maschine ohne Budget und Differenz
  const bud = mitFilter ? [] : ((budget || {})[jahr] || []).map(zahl);
  const monate = MONATE.map((m, i) => i).filter((i) => i + 1 >= von && i + 1 <= bis);
  const gesamt = (i) => fakt[i] + lief[i] + best[i];
  const summe = (arr) => monate.reduce((s, i) => s + (typeof arr === "function" ? arr(i) : arr[i] || 0), 0);
  const diffKlasse = (n) => (n < 0 ? "umsatz__minus" : "umsatz__plus");
  const budgetAendern = async () => {
    const w = await alt.dialogFelder({ titel: "Budget " + jahr + " je Monat (CHF)",
      felder: MONATE.map((m, i) => ({ name: "m" + i, label: m, wert: bud[i] != null ? String(bud[i]) : "" })), bestaetigen: "Speichern" });
    if (!w) return;
    const neu = { ...(budget || {}), [jahr]: MONATE.map((m, i) => zahl(w["m" + i])) };
    if (!erpDarfSchreiben("statistik")) { alt.meldung("Nur lesen: In der Statistik darfst du nichts ändern.", "warn"); return; }
    const r = await alt.db.from("app_config").upsert([{ schluessel: BUDGET_KONFIG, wert: JSON.stringify(neu) }], { onConflict: "schluessel" });
    if (r.error) { alt.meldung("Budget nicht gespeichert: " + r.error.message, "fehler"); return; }
    setBudget(neu); alt.meldung("Budget gespeichert.", "gut");
  };
  const zeilen = [["Umsatz (fakt.)", (i) => fakt[i]], ["Umsatz (geliefert)", (i) => lief[i]], ["Umsatz Auftr. Best.", (i) => best[i]]];
  const jahre = []; for (let j = jetzt + 1; j >= ERSTES_JAHR; j--) jahre.push(j);
  const mAuswahl = uf.maschinen;
  // Markierte Maschinen in der Reihenfolge der Liste, „ohne Maschine“ zuletzt
  const mZeilen = [...maschinen, ...OHNE_KEYS].filter((m) => mAuswahl.includes(m))
    .concat(mAuswahl.filter((m) => !OHNE_KEYS.includes(m) && !maschinen.includes(m)))
    .map((m) => [m, (i) => (jeM[m] ? jeM[m].fakt[i] + jeM[m].lief[i] + jeM[m].best[i] : 0)]);
  const filterText = [uf.kunde.trim() && "Kunde: " + uf.kunde.trim(), uf.artikel.trim() && "Artikel: " + uf.artikel.trim(),
    mAuswahl.length && (mAuswahl.length === maschinen.length + OHNE_KEYS.length ? "Maschinen: alle" : (mAuswahl.length > 1 ? "Maschinen: " : "Maschine: ") + mZeilen.map(([m]) => m).join(", "))].filter(Boolean).join(" · ");
  const drucken = () => umsatzDrucken(jahr, monate, zeilen, gesamt, bud, vorjahre.map(({ y, fakt: vf }) => [y, (i) => vf[i], (i) => fakt[i] - vf[i]]), filterText, mZeilen);
  return <div className="umsatz" data-umsatz={jahr}>
    <div className="mat-kopf">
      <label className="gf-f"><span className="gf-l">Jahr</span>
        <select value={jahr} onChange={(e) => setJahr(Number(e.target.value))} data-umsatz-jahr="">{jahre.map((j) => <option key={j} value={j}>{j}</option>)}</select></label>
      <label className="gf-f"><span className="gf-l">von Monat</span>
        <select value={von} onChange={(e) => setVon(Number(e.target.value))} data-umsatz-von="">{MONATE.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
      <label className="gf-f"><span className="gf-l">bis Monat</span>
        <select value={bis} onChange={(e) => setBis(Number(e.target.value))} data-umsatz-bis="">{MONATE.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
      <label className="gf-f"><span className="gf-l">Vergleich</span>
        <select value={vergleich} onChange={(e) => setVergleich(Number(e.target.value))} data-umsatz-vergleich="">
          {[[0, "ohne"], [1, "mit Vorjahr"], [2, "2 Vorjahre"], [3, "3 Vorjahre"], [5, "5 Vorjahre"], [99, "alle bis " + ERSTES_JAHR]].map(([w, t]) => <option key={w} value={w}>{t}</option>)}
        </select></label>
      <label className="gf-f"><span className="gf-l">Kunde</span>
        <input list="umsatz-kunden" value={uf.kunde} onChange={setU("kunde")} data-umsatz-filter="kunde" placeholder="alle" style={{ maxWidth: 200 }} /></label>
      <datalist id="umsatz-kunden">{kunden.map((k) => <option key={k} value={k} />)}</datalist>
      <label className="gf-f"><span className="gf-l">Artikel</span>
        <input value={uf.artikel} onChange={setU("artikel")} data-umsatz-filter="artikel" placeholder="Nr., Bezeichnung, Zeichnung" style={{ maxWidth: 200 }} /></label>
      <MaschinenWahl liste={maschinen} wahl={mAuswahl} setWahl={(w) => setUf((x) => ({ ...x, maschinen: w }))} />
      {mitFilter && <button className="knopf knopf--klein" data-umsatz-filter-weg="" onClick={() => setUf({ ...UMSATZ_FILTER_LEER })}>Filter weg</button>}
      {/* Budget ist eine Einstellung: alle mit ERP-Zugang (seit 1.1210.0) */}
      {erpZugang(alt.profil) && <button className="knopf knopf--klein" data-umsatz-budget="" onClick={budgetAendern}>Budget {jahr}</button>}
      <button className="knopf knopf--klein" onClick={drucken}>Drucken</button>
      {gw.laedt && <span className="klein">Gewatec lädt …</span>}
      {gw.fehlt && <span className="klein">Gewatec-Verlauf auf dem Server noch nicht eingerichtet, frühere Jahre fehlen.</span>}
    </div>
    {mAuswahl.length > 0 && <div className="klein" data-umsatz-maschine-hinweis="">Maschine über die Charge (FA-Nr.) der Lieferung bzw. den verknüpften FA, sonst über den letzten FA des Artikels bzw. seinen Arbeitsplan; Umsätze ohne Zuordnung stehen unter „{OHNE_MASCHINE}“, aufgeteilt in Porto/Verpackung, Werkzeug-/Einmalkosten, HOCO-Artikel ohne FA/Arbeitsplan, Handelsware und Freitext.</div>}
    {mitFilter && <div className="klein">Gefiltert: Budget und Differenz gelten nur für den ganzen Umsatz und fehlen darum.</div>}
    {vorjahre.length > 0 && <UmsatzGrafik jahr={jahr} fakt={fakt} vorjahre={vorjahre} monate={monate} bud={bud} />}
    <div className="gf-tab-huelle">
      <table className="gf-tab umsatz__tab">
        <thead><tr><th>Umsätze</th>{monate.map((i) => <th key={i} className="rechts">{MONATE[i]}{i === 11 ? <><br /><small>(auf Abruf)</small></> : null}</th>)}<th className="rechts">Total</th></tr></thead>
        <tbody>
          {zeilen.map(([t, fn]) => <tr key={t} data-umsatz-zeile={t}><td>{t}</td>{monate.map((i) => <td key={i} className="rechts">{rund(fn(i))}</td>)}<td className="rechts"><b>{rund(summe(fn))}</b></td></tr>)}
          <tr className="umsatz__gesamt" data-umsatz-zeile="gesamt"><td><b>Umsatz gesamt</b></td>{monate.map((i) => <td key={i} className="rechts"><b>{rund(gesamt(i))}</b></td>)}<td className="rechts"><b>{rund(summe(gesamt))}</b></td></tr>
          {mZeilen.length > 0 && <tr className="umsatz__mkopf"><td colSpan={monate.length + 2}><b>Umsatz gesamt je Maschine</b></td></tr>}
          {mZeilen.map(([m, fn]) => <tr key={"m" + m} className="umsatz__maschine" data-umsatz-maschine={m}><td>{m}</td>{monate.map((i) => <td key={i} className="rechts">{rund(fn(i))}</td>)}<td className="rechts"><b>{rund(summe(fn))}</b></td></tr>)}
          {!mitFilter && <tr><td>Budget</td>{monate.map((i) => <td key={i} className="rechts">{rund(bud[i] || 0)}</td>)}<td className="rechts"><b>{rund(summe((i) => bud[i] || 0))}</b></td></tr>}
          {!mitFilter && <tr data-umsatz-zeile="differenz"><td>Differenz</td>{monate.map((i) => { const n = gesamt(i) - (bud[i] || 0); return <td key={i} className={"rechts " + diffKlasse(n)}>{rund(n)}</td>; })}
            <td className={"rechts " + diffKlasse(summe(gesamt) - summe((i) => bud[i] || 0))}><b>{rund(summe(gesamt) - summe((i) => bud[i] || 0))}</b></td></tr>}
          {vorjahre.map(({ y, fakt: vf }) => { const ab = (i) => fakt[i] - vf[i]; const tv = summe(vf), ta = summe(ab); return [
            <tr key={y} className="umsatz__vorjahr" data-umsatz-zeile={"vorjahr-" + y}><td>Umsatz (fakt.) {y}</td>{monate.map((i) => <td key={i} className="rechts">{rund(vf[i])}</td>)}<td className="rechts"><b>{rund(tv)}</b></td></tr>,
            <tr key={y + "a"} data-umsatz-zeile={"abweichung-" + y}><td>Abweichung fakt. zu {y}</td>{monate.map((i) => <td key={i} className={"rechts " + diffKlasse(ab(i))}>{rund(ab(i))}</td>)}
              <td className={"rechts " + diffKlasse(ta)}><b>{rund(ta)}</b>{tv ? " (" + (ta >= 0 ? "+" : "") + (Math.round(ta / tv * 1000) / 10) + " %)" : ""}</td></tr>]; })}
        </tbody>
      </table>
    </div>
  </div>;
}

function umsatzDrucken(jahr, monate, zeilen, gesamt, bud, vorjahre, filterText, mZeilen) {
  const esc = alt.esc;
  const zelle = (n, fett, farbe) => "<td class='r" + (farbe ? (n < 0 ? " minus" : " plus") : "") + "'>" + (fett ? "<b>" : "") + esc(rund(n)) + (fett ? "</b>" : "") + "</td>";
  const tot = (fn) => monate.reduce((s, i) => s + fn(i), 0);
  const b = (i) => bud[i] || 0;
  const roh = "<!doctype html><html><head><meta charset='utf-8'><title>Umsatzentwicklung " + jahr + "</title><style>"
    + "@page{size:A4 landscape;margin:10mm}body{font:9pt Arial,sans-serif;color:#111}h1{font-size:15pt;margin:24px 0 2px}"
    + "table{width:100%;border-collapse:collapse;margin-top:12px}th,td{padding:3px 4px;text-align:left}th{border-bottom:1px solid #111}"
    + ".r{text-align:right}.plus{color:#0a7a0a}.minus{color:#c00}tr.g td{border-top:1px solid #111}h2{font-size:13pt;margin-top:24px}"
    + ".j td{font-size:11pt;padding:2px 30px 2px 0}</style></head><body><!--INHALT-->"
    + "<h1>Umsatzentwicklung " + jahr + "</h1><small>Druckdatum " + esc(datumText(new Date().toISOString().slice(0, 10))) + (filterText ? " · " + esc(filterText) : "") + "</small>"
    + "<table><thead><tr><th>Umsätze</th>" + monate.map((i) => "<th class='r'>" + MONATE[i] + (i === 11 ? "<br>(auf Abruf)" : "") + "</th>").join("") + "</tr></thead><tbody>"
    + zeilen.map(([t, fn]) => "<tr><td>" + esc(t) + "</td>" + monate.map((i) => zelle(fn(i), true)).join("") + "</tr>").join("")
    + "<tr class='g'><td><b>Umsatz gesamt</b></td>" + monate.map((i) => zelle(gesamt(i), true)).join("") + "</tr>"
    + ((mZeilen || []).length ? "<tr class='g'><td colspan='" + (monate.length + 1) + "'><b>Umsatz gesamt je Maschine</b></td></tr>"
      + mZeilen.map(([m, fn]) => "<tr><td>" + esc(m) + "</td>" + monate.map((i) => zelle(fn(i))).join("") + "</tr>").join("") : "")
    + (filterText ? "" : "<tr><td>Budget</td>" + monate.map((i) => zelle(b(i), true)).join("") + "</tr>"
    + "<tr><td>Differenz</td>" + monate.map((i) => zelle(gesamt(i) - b(i), true, true)).join("") + "</tr>")
    + (vorjahre || []).map(([y, vf, ab]) => "<tr class='g'><td>Umsatz (fakt.) " + y + "</td>" + monate.map((i) => zelle(vf(i))).join("") + "</tr>"
      + "<tr><td>Abweichung fakt. zu " + y + "</td>" + monate.map((i) => zelle(ab(i), false, true)).join("") + "</tr>").join("")
    + "</tbody></table>"
    + "<h2>Jahreswerte " + jahr + "</h2><table class='j' style='width:auto'>"
    + zeilen.map(([t, fn]) => "<tr><td>" + esc(t) + "</td>" + zelle(tot(fn)) + "</tr>").join("")
    + "<tr class='g'><td><b>Umsatz gesamt</b></td>" + zelle(tot(gesamt), true) + "</tr>"
    + (mZeilen || []).map(([m, fn]) => "<tr><td>" + esc(m) + "</td>" + zelle(tot(fn)) + "</tr>").join("") + (filterText ? "" : "<tr><td>Budget</td>" + zelle(tot(b), true) + "</tr>"
    + "<tr><td>Differenz</td>" + zelle(tot(gesamt) - tot(b), true, true) + "</tr>")
    + (vorjahre || []).map(([y, vf, ab]) => "<tr><td>Umsatz (fakt.) " + y + "</td>" + zelle(tot(vf)) + "</tr><tr><td>Abweichung fakt. zu " + y + "</td>" + zelle(tot(ab), false, true) + "</tr>").join("")
    + "</table>"
    + "<script>setTimeout(()=>print(),300)</script></body></html>";
  const w = window.open("", "_blank");
  if (!w) { alt.meldung("Das Fenster wurde vom Browser blockiert.", "warn"); return; }
  w.document.write(briefBlatt(roh));
  w.document.close();
}

// ---------- Grafik zum Vorjahresvergleich (seit 1.962.0, Wunsch Patrick 28. November 2026: „sobald ich
// mit vorjahren vergleiche, will ich eine coole graphische ansicht“) ----------
// Oben Kacheln: Umsatz im gewählten Zeitraum gegen jedes Vorjahr (gleiche Monate) mit Prozent.
// Links Balken je Monat (gewähltes Jahr kräftig blau, Vorjahre heller), Budget als gestrichelte Linie;
// rechts der aufgelaufene Umsatz als Linien, damit man sieht, wann ein Jahr das andere überholt.
// Reines SVG ohne Zusatzbibliothek, passt sich der Breite an (viewBox), Werte beim Darüberfahren.
const ERSTES_JAHR = 2016;
const FARBEN = ["#0b5cad", "#f39c12", "#16a085", "#8e44ad", "#c0392b", "#7f8c8d", "#d35400", "#2c3e50", "#27ae60", "#e84393", "#6c5ce7", "#00838f"];
const kurzChf = (n) => (Math.abs(n) >= 1e6 ? (Math.round(n / 1e5) / 10) + " Mio" : Math.abs(n) >= 1e3 ? Math.round(n / 1e3) + "k" : String(Math.round(n)));
function schritt(max) {
  const roh = max / 4; const p = Math.pow(10, Math.floor(Math.log10(roh || 1)));
  return [1, 2, 2.5, 5, 10].map((f) => f * p).find((x) => x >= roh) || p * 10;
}

function UmsatzGrafik({ jahr, fakt, vorjahre, monate, bud }) {
  const [zeige, setZeige] = useState(null);
  const jetzt = new Date();
  // Im laufenden Jahr nur bis zum aktuellen Monat vergleichen, sonst wäre der Rest immer „schlechter“
  const bisMonat = jahr === jetzt.getFullYear() ? jetzt.getMonth() : 11;
  const reihen = [{ y: jahr, w: fakt, farbe: FARBEN[0] }].concat(vorjahre.map((v, k) => ({ y: v.y, w: v.fakt, farbe: FARBEN[(k + 1) % FARBEN.length] })));
  const vergleichMonate = monate.filter((i) => i <= bisMonat);
  const summe = (w) => vergleichMonate.reduce((s, i) => s + (w[i] || 0), 0);
  const aktuell = summe(fakt);
  // Balken
  const B = reihen.length > 6 ? 1100 : reihen.length > 4 ? 820 : 640, H = 240, L = 48, U = 26, O = 12;
  const maxBalken = Math.max(1, ...monate.flatMap((i) => reihen.map((r) => r.w[i] || 0)), ...monate.map((i) => bud[i] || 0));
  const st = schritt(maxBalken); const top = Math.ceil(maxBalken / st) * st;
  const yB = (v) => O + (H - O - U) * (1 - v / top);
  const gruppe = (B - L - 8) / Math.max(1, monate.length);
  const breite = Math.max(3, Math.min(26, (gruppe - 8) / reihen.length));
  // Kumuliert
  const kum = reihen.map((r) => { let s = 0; return { ...r, k: monate.map((i) => (r.y === jahr && i > bisMonat ? null : (s += r.w[i] || 0))) }; });
  const maxKum = Math.max(1, ...kum.flatMap((r) => r.k.filter((x) => x != null)));
  const st2 = schritt(maxKum); const top2 = Math.ceil(maxKum / st2) * st2;
  const xK = (j) => L + (monate.length > 1 ? j * (B - L - 30) / (monate.length - 1) : (B - L) / 2);
  const yK = (v) => O + (H - O - U) * (1 - v / top2);
  const achse = (topW, stW, yF) => { const z = []; for (let v = 0; v <= topW + 1e-6; v += stW) z.push(v); return z.map((v) =>
    <g key={v}><line x1={L} x2={B - 4} y1={yF(v)} y2={yF(v)} className="ug__gitter" /><text x={L - 6} y={yF(v) + 4} textAnchor="end" className="ug__achse">{kurzChf(v)}</text></g>); };
  return <div className={"ug" + (reihen.length > 4 ? " ug--viele" : "")} data-umsatz-grafik="">
    <div className="ug__kacheln">
      <div className="ug__kachel ug__kachel--haupt" style={{ borderColor: FARBEN[0] }}>
        <span>{jahr}{vergleichMonate.length < monate.length ? " bis " + MONATE[bisMonat] : ""}</span><b>{rund(aktuell)}</b><small>CHF fakturiert</small></div>
      {reihen.slice(1).map((r) => { const v = summe(r.w); const d = v ? (aktuell - v) / v * 100 : 0; const auf = aktuell >= v;
        return <div key={r.y} className="ug__kachel" style={{ borderColor: r.farbe }} data-ug-kachel={r.y}>
          <span>gegen {r.y}</span><b className={auf ? "umsatz__plus" : "umsatz__minus"}>{auf ? "▲" : "▼"} {v ? (d >= 0 ? "+" : "") + (Math.round(d * 10) / 10) + " %" : "–"}</b>
          <small>{r.y}: {rund(v)} · {auf ? "+" : ""}{rund(aktuell - v)}</small></div>; })}
    </div>
    <div className="ug__flaechen">
      <figure className="ug__bild">
        <figcaption>Umsatz fakturiert je Monat</figcaption>
        <svg viewBox={"0 0 " + B + " " + H} role="img" aria-label="Umsatz je Monat im Vergleich">
          {achse(top, st, yB)}
          {monate.map((i, j) => <g key={i}>
            {reihen.map((r, k) => { const v = r.w[i] || 0; const x = L + 4 + j * gruppe + (gruppe - breite * reihen.length) / 2 + k * breite;
              return <rect key={r.y} x={x} y={yB(v)} width={Math.max(1, breite - 1.5)} height={Math.max(0, yB(0) - yB(v))} rx="2" fill={r.farbe}
                className={"ug__balken" + (r.y === jahr ? "" : " ug__balken--alt") + (zeige && zeige.m === i ? " ug__balken--hell" : "")}
                onMouseEnter={() => setZeige({ m: i })} onMouseLeave={() => setZeige(null)}>
                <title>{MONATE[i] + " " + r.y + ": " + rund(v) + " CHF"}</title></rect>; })}
            {bud[i] > 0 && <line x1={L + 2 + j * gruppe} x2={L + 2 + (j + 1) * gruppe - 4} y1={yB(bud[i])} y2={yB(bud[i])} className="ug__budget"><title>{"Budget " + MONATE[i] + ": " + rund(bud[i])}</title></line>}
            <text x={L + 4 + j * gruppe + gruppe / 2} y={H - 8} textAnchor="middle" className="ug__achse">{MONATE[i]}</text>
          </g>)}
        </svg>
      </figure>
      <figure className="ug__bild">
        <figcaption>Aufgelaufener Umsatz</figcaption>
        <svg viewBox={"0 0 " + B + " " + H} role="img" aria-label="Aufgelaufener Umsatz im Vergleich">
          {achse(top2, st2, yK)}
          {kum.slice().reverse().map((r) => { const p = r.k.map((v, j) => (v == null ? null : [xK(j), yK(v)])).filter(Boolean);
            const letzte = p[p.length - 1];
            return <g key={r.y}>
              <polyline points={p.map((q) => q.join(",")).join(" ")} fill="none" stroke={r.farbe} className={"ug__linie" + (r.y === jahr ? " ug__linie--haupt" : "")} />
              {p.map((q, j) => <circle key={j} cx={q[0]} cy={q[1]} r={r.y === jahr ? 3.5 : 2.5} fill={r.farbe}><title>{r.y + " bis " + MONATE[monate[j]] + ": " + rund(r.k[j])}</title></circle>)}
              {letzte && <text x={Math.min(letzte[0] + 6, B - 2)} y={letzte[1] - 6} className="ug__ende" fill={r.farbe} textAnchor={letzte[0] > B - 60 ? "end" : "start"}>{r.y}</text>}
            </g>; })}
          {monate.map((i, j) => <text key={i} x={xK(j)} y={H - 8} textAnchor="middle" className="ug__achse">{MONATE[i]}</text>)}
        </svg>
      </figure>
    </div>
    <div className="ug__legende">
      {reihen.map((r) => <span key={r.y}><i style={{ background: r.farbe }} />{r.y}</span>)}
      {bud.some((x) => x > 0) && <span><i className="ug__legende-budget" />Budget {jahr}</span>}
    </div>
  </div>;
}
