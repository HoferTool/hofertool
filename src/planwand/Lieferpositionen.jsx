// Feld „Lieferpositionen“ im Auftragsfenster der Planwand (seit 1.1001.0,
// Wunsch Patrick 2. Dezember 2026): unter der Abrufinformation, getrennt
// davon, die Lieferungen der Position des Kundenauftrags (Menge, Datum,
// Bemerkung). Nur zum Lesen; geändert wird im Kundenauftrag.
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { lieferpositionenLaden, lieferZeilen } from "./lieferpositionen.js";
import { erpBelegOeffnen } from "../seiten/erp/erpFenster.js";

const datum = (t) => (t ? String(t).slice(0, 10).split("-").reverse().join(".") : "");

export function Lieferpositionen({ auftrag, faNr }) {
  const [t, setT] = useState(undefined);   // undefined = lädt
  const nr = String(faNr || "").trim();
  useEffect(() => {
    let weg = false;
    setT(undefined);
    lieferpositionenLaden({ ...auftrag, fa_nr: nr || auftrag.fa_nr })
      .then((x) => { if (!weg) setT(x); }, () => { if (!weg) setT(null); });
    return () => { weg = true; };
  }, [auftrag && auftrag.id, nr, auftrag && auftrag.wbg_url]);

  // Ohne ERP-Leserecht, ohne FA und ohne WBG gibt es nichts zu zeigen
  if ((t === null && !nr) || (t && t.keinRecht)) return null;
  let kopf = "", inhalt, oeffnen = null;
  if (t === undefined) inhalt = <span className="feldhinweis">Lädt …</span>;
  else if (t && t.lager) inhalt = <span className="feldhinweis">Lager-FA ohne Kundenauftrag.</span>;
  else if (t && t.nurWbg) inhalt = <span className="feldhinweis">Auftrag {t.nurWbg.nr}{t.nurWbg.pos ? " / Pos " + t.nurWbg.pos : ""} aus der WBG ist im HOFER-ERP nicht zu finden.</span>;
  else if (!t || !t.b) inhalt = <span className="feldhinweis">Kein Kundenauftrag verknüpft{nr ? " (FA " + nr + ")" : ""}.</span>;
  else {
    const { b, p } = t;
    // Antippen fragt zuerst und öffnet dann den Auftrag im HOFER-ERP bei dieser Position
    // (Patrick 2. Dezember 2026: „der Auftrag im ERP direkt in dieser Position aufgeht“,
    // „wenn man draufklickt, soll es fragen, ob der Auftrag geöffnet werden soll“)
    oeffnen = async () => {
      const ok = await alt.nachfragen({ titel: "Auftrag öffnen?", text: "Auftrag " + b.nr + " im HOFER-ERP bei Position " + p.pos + " öffnen?", bestaetigen: "Öffnen" });
      if (ok) erpBelegOeffnen(b.id, p.id);
    };
    const ihre = (b.daten || {}).ihre_nr;
    kopf = " · Auftrag " + b.nr + " / Pos " + p.pos + (t.kunde ? " · " + t.kunde.name : "") + (ihre ? " · Best. " + ihre : "");
    const zeilen = lieferZeilen(p);
    const einheit = p.einheit || "Stk";
    inhalt = <table className="auf-liefer__tabelle" data-lieferpos={b.nr + "/" + p.pos}>
      <thead><tr><th>Menge</th><th>Datum</th><th>Bemerkung</th></tr></thead>
      <tbody>{zeilen.map((z, i) => <tr key={i} className={z.erledigt ? "auf-liefer__erledigt" : undefined} title={z.erledigt ? "Im Gewatec erledigt" : undefined}>
        <td className="zahl">{alt.zahlText(z.menge)} {einheit}</td>
        <td>{datum(z.termin)}{z.kw ? <span className="auf-liefer__kw"> KW {z.kw}</span> : null}</td>
        <td>{z.erledigt ? "✓ geliefert" + (z.bemerkung ? " · " : "") : ""}{z.bemerkung}</td></tr>)}</tbody>
    </table>;
  }
  return <div className={"feld auf-liefer" + (oeffnen ? " auf-liefer--klick" : "")} id="pl-lieferpos"
    role={oeffnen ? "button" : undefined} tabIndex={oeffnen ? 0 : undefined}
    title={oeffnen ? "Antippen öffnet den Auftrag im HOFER-ERP" : undefined}
    onClick={oeffnen || undefined}
    onKeyDown={oeffnen ? (e) => { if (e.key === "Enter") { e.preventDefault(); oeffnen(); } } : undefined}>
    <span className="feldlabel">Lieferpositionen{kopf}</span>
    {inhalt}
  </div>;
}
