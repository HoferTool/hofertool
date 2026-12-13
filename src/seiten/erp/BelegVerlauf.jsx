// =================================================================
//  HOFER-ERP: ERSTELLER UND VERLAUF EINES BELEGS (seit 1.1215.0)
//
//  Wunsch Patrick 13. Dezember 2026: „ich will irgendwo in den Formularen
//  sehen, wer der Ersteller ist und wer was bearbeitet hat.“ Auf dem
//  Ausdruck bleibt als Sachbearbeiter, wer druckt („lass es wie es ist“).
//
//  Ersteller: bei Belegen aus dem Gewatec die dortige Personalnummer
//  (daten.gewatec.Personal, Namen in app_config „gewatec_personal“),
//  sonst erstellt_von. Verlauf: Tabelle erp_beleg_verlauf, die die
//  Datenbank bei jeder Änderung an Beleg und Positionen selbst füllt
//  (sql/erp-beleg-verlauf.sql). Ohne das SQL steht nur der Ersteller da.
// =================================================================
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { useNamen } from "./Bewegungen.jsx";

let gwPersonal = null;
function useGwPersonal() {
  const [m, setM] = useState(gwPersonal || {});
  useEffect(() => {
    if (gwPersonal) return;
    let weg = false;
    alt.db.from("app_config").select("wert").eq("schluessel", "gewatec_personal").maybeSingle().then((r) => {
      try { gwPersonal = JSON.parse((r.data && r.data.wert) || "{}") || {}; } catch { gwPersonal = {}; }
      if (!weg) setM(gwPersonal);
    });
    return () => { weg = true; };
  }, []);
  return m;
}

function zeitText(iso) {
  if (!iso) return "";
  const t = new Date(iso);
  if (isNaN(t)) return "";
  const z = (n) => String(n).padStart(2, "0");
  return z(t.getDate()) + "." + z(t.getMonth() + 1) + "." + t.getFullYear() + " " + z(t.getHours()) + ":" + z(t.getMinutes());
}

// Ersteller als Text: „Michel Bolinger (Gewatec)“, „Patrick Ruch“ oder „unbekannt“
export function useErsteller(b) {
  const namen = useNamen();
  const gw = useGwPersonal();
  if (!b) return null;
  const g = (b.daten || {}).gewatec;
  if (g && g.Personal != null && g.Personal !== "") {
    return (gw[String(g.Personal)] || "Gewatec-Benutzer " + g.Personal) + " (Gewatec)";
  }
  if (b.erstellt_von) return namen.get(b.erstellt_von) || "…";
  return "unbekannt";
}

const FELDNAME = {
  typ: "Belegart", nr: "Nummer", partner_id: "Kunde/Lieferant", art: "Art", status: "Status", datum: "Datum",
  bezug_id: "Bezug", pos: "Pos.", artikel_id: "Artikel", text: "Text", menge: "Menge", einheit: "Einheit",
  preis: "Preis", termin: "Termin", termin_kw: "Termin KW",
  "daten.ihre_nr": "Ihre Bestellung", "daten.ihre_datum": "Bestelldatum", "daten.zeichen": "Ihr Zeichen",
  "daten.versand": "Versandbedingung", "daten.verpackung": "Verpackung", "daten.endverpackung": "Endverpackung",
  "daten.anschrift": "Lieferanschrift", "daten.rechnung_an": "Rechnungsanschrift", "daten.liefer": "Lieferbedingung",
  "daten.zahlung": "Zahlungsbedingung", "daten.vortext": "Vortext", "daten.text": "Nachtext", "daten.abrufe": "Lieferplan",
  "daten.fibu_am": "Fibu", "daten.bestellart": "Bestellart", "daten.idx": "Index", "daten.gewicht_brutto": "Gewicht brutto",
  "daten.auftrag_offen": "Zum Auftrag",
};
const WAS = { beleg_neu: "erstellt", beleg: "Kopf geändert", beleg_weg: "gelöscht", pos_neu: "neu", pos: "geändert", pos_weg: "gelöscht" };
const wasText = (z) => (z.was.startsWith("pos") ? "Position " + (z.pos != null ? z.pos + " " : "") : "") + (WAS[z.was] || z.was);

// Lange Werte (Anschrift, Lieferplan) nur kurz, Kennungen gar nicht: sie sagen niemandem etwas
function wertText(d, feld, w) {
  if (w == null || w === "") return "leer";
  if (feld === "artikel_id") { const a = d.artikelMap.get(w); return a ? a.nr : "anderer Artikel"; }
  if (feld === "partner_id") { const p = d.partnerMap.get(w); return p ? p.name : "anderer"; }
  // Verknüpfungen (Beleg oder Position) als „Beleg-Nr. Pos.“, nie als Kennung
  const s = String(w);
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(s)) {
    const x = d.belegMap.get(s);
    if (x) return x.nr;
    const pp = d.posMap && d.posMap.get(s), pb = pp && d.belegMap.get(pp.beleg_id);
    return pb ? pb.nr + " Pos. " + pp.pos : "anderer Beleg";
  }
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}

function aenderungen(d, felder) {
  if (!felder) return "";
  return Object.entries(felder).map(([k, v]) => {
    const name = FELDNAME[k] || k.replace(/^daten\./, "");
    if (!Array.isArray(v)) return name + ": " + wertText(d, k, v);
    if (k === "daten.abrufe" || k === "daten.anschrift" || k === "daten.rechnung_an") return name;
    return name + ": " + wertText(d, k, v[0]) + " → " + wertText(d, k, v[1]);
  }).join(" · ");
}

export function BelegVerlauf({ d, b }) {
  const ersteller = useErsteller(b);
  const [zeilen, setZeilen] = useState(null);
  const [fehlt, setFehlt] = useState(false);
  useEffect(() => {
    let weg = false;
    alt.db.from("erp_beleg_verlauf").select("am, von_name, was, pos, felder").eq("beleg_id", b.id).order("am", { ascending: false }).limit(300)
      .then((r) => { if (weg) return; if (r.error) { setFehlt(true); setZeilen([]); } else setZeilen(r.data || []); });
    return () => { weg = true; };
  }, [b.id, b.geaendert_am]);
  const gw = (b.daten || {}).gewatec;
  return <div data-erp-verlauf="">
    <dl className="erp-kopf">
      <div><dt>Erstellt von</dt><dd data-erp-ersteller="">{ersteller}</dd></div>
      <div><dt>Erstellt am</dt><dd>{gw ? "im Gewatec" : zeitText(b.erstellt_am)}</dd></div>
      {b.geaendert_am && <div><dt>Zuletzt geändert</dt><dd>{zeitText(b.geaendert_am)}</dd></div>}
    </dl>
    <h4 style={{ margin: "14px 0 6px" }}>Wer hat was bearbeitet</h4>
    {zeilen === null && <p className="klein">Lädt …</p>}
    {zeilen && !zeilen.length && <p className="klein">{fehlt ? "Der Verlauf ist noch nicht eingerichtet." : "Seit dem 13. Dezember 2026 noch keine Änderung."}</p>}
    {zeilen && zeilen.length > 0 && <div className="erp-verlauf-liste" style={{ overflowX: "auto" }}>
      <table className="tabelle"><thead><tr><th>Wann</th><th>Wer</th><th>Was</th><th>Änderung</th></tr></thead>
        <tbody>{zeilen.map((z, i) => <tr key={i} data-erp-verlauf-zeile="">
          <td style={{ whiteSpace: "nowrap" }}>{zeitText(z.am)}</td>
          <td>{z.von_name || "System"}</td>
          <td>{wasText(z)}</td>
          <td className="klein">{aenderungen(d, z.felder)}</td>
        </tr>)}</tbody></table>
    </div>}
  </div>;
}
