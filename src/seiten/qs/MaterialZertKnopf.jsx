// Materialzertifikat im Prüfbericht ansehen (seit 1.1286.0, Wunsch Patrick 17. Dezember 2026:
// „bei berichten einen zusätzlichen button … für materialzertifikat (der wird ja im erp abgelegt
// zu den bestellungen), wenn der verfügbar ist soll es dort ansehbar sein und so möglich sein
// bsp charge nr oder so herauszulesen und beim bericht einzutragen“).
//
// Weg zum Zertifikat wie beim FA im ERP (faBestellungen in erp/Zertifikate.jsx): Bestellnummern
// beim Material des Planwand-Auftrags („Menge vorhanden oder bestellt“, Material, Notiz) und die
// WE-Chargen, die im ERP auf den FA gebucht sind. Gelesen wird über die Funktion
// qs_materialzertifikate (sql/qs-materialzertifikate.sql), weil die Tabelle selbst nur Leute
// mit ERP-Vermerk sehen, die Berichte aber alle ausfüllen. Fehlt die Funktion noch auf dem
// Server, liest die App die Tabelle direkt (geht dann nur mit ERP-Vermerk).
// Im Betrachter steht oben ein Feld „Charge“: was man dort aus dem Zertifikat abliest,
// geht mit „Eintragen“ in „Mat. Charge“ des Berichts. Nicht für Externe.
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { Betrachter } from "../../teile/Betrachter.jsx";
import { beNrnAusText } from "../erp/Zertifikate.jsx";

const fehltFunktion = (e) => /qs_materialzertifikate|schema cache|PGRST202|42883/i.test(String((e && (e.message || e.code)) || e));

// Bestellnummern beim Material des Planwand-Auftrags
async function planwandBestellungen(jobId, fa) {
  if (!jobId && !fa) return [];
  let q = alt.db.from("jobs").select("material_bez, material_menge, plan_note");
  q = jobId ? q.eq("id", jobId) : q.eq("fa_nr", fa);
  const r = await alt.zeitlimit(q.limit(5), 15000, "Planwand lesen");
  return [...new Set((r.data || []).flatMap((j) => beNrnAusText(j.material_menge, j.material_bez, j.plan_note)))];
}

export async function materialZertifikateFuerBericht({ jobId, fa }) {
  fa = String(fa || "").trim();
  let nrn = [];
  try { nrn = await planwandBestellungen(jobId, fa); } catch { /* ohne Planwand nur die ERP-Buchungen */ }
  if (!nrn.length && !fa) return { nrn, liste: [] };
  const r = await alt.zeitlimit(alt.db.rpc("qs_materialzertifikate", { p_be_nrn: nrn, p_fa: fa || null }), 15000, "Materialzertifikate");
  if (!r.error) return { nrn, liste: r.data || [] };
  if (!fehltFunktion(r.error) || !nrn.length) throw r.error;
  const d = await alt.zeitlimit(alt.db.from("material_zertifikate").select("id, be_nr, pos, charge, name, url, erstellt_am")
    .in("be_nr", nrn).order("erstellt_am", { ascending: false }), 15000, "Materialzertifikate");
  if (d.error) throw d.error;
  return { nrn, liste: d.data || [] };
}

const istPdf = (z) => /\.pdf$/i.test(z.name || "") || /\.pdf$/i.test(String(z.url || "").split(/[?#]/)[0]) || !/\.(png|jpe?g|gif|webp)$/i.test(String(z.name || z.url || ""));
const zertName = (z) => (z.charge ? "Charge " + z.charge : z.name || "Zertifikat") + " · Bestellung " + z.be_nr;

// Betrachter mit Wahl (mehrere Zertifikate, z. B. zwei Chargen) und dem Feld „Charge“
function ZertBetrachter({ liste, zu, chargeJetzt, eintragen }) {
  const [i, setI] = useState(0);
  const z = liste[i];
  const [charge, setCharge] = useState(z.charge || chargeJetzt || "");
  const knoepfe = <span className="pb-zert-leiste" data-pbzertleiste="">
    {liste.length > 1 ? <select className="pb-zert-wahl" data-pbzertwahl="" value={i} aria-label="Zertifikat wählen"
      onChange={(e) => { const n = Number(e.target.value); setI(n); if (liste[n].charge) setCharge(liste[n].charge); }}>
      {liste.map((x, k) => <option key={x.id} value={k}>{(k + 1) + "/" + liste.length + " " + zertName(x)}</option>)}
    </select> : null}
    {eintragen ? <>
      <input className="pb-zert-charge" data-pbzertcharge="" value={charge} placeholder="Charge aus dem Zertifikat" aria-label="Charge"
        data-ohne-leiste="" onChange={(e) => setCharge(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && charge.trim()) { e.preventDefault(); eintragen(charge.trim()); zu(); } }} />
      <button type="button" className="knopf knopf--klein knopf--haupt" data-pbzerteintragen="" disabled={!charge.trim()}
        title="In „Mat. Charge“ des Berichts eintragen" onClick={() => { eintragen(charge.trim()); zu(); }}>Eintragen</button>
    </> : null}
  </span>;
  return <Betrachter key={z.id} adresse={z.url} titel={"Materialzertifikat · " + zertName(z)} art={istPdf(z) ? "pdf" : "bild"}
    zu={zu} knoepfe={knoepfe} />;
}

export function zertifikatZeigen(liste, { chargeJetzt, eintragen } = {}) {
  fensterOeffnen((zu) => <ZertBetrachter liste={liste} zu={zu} chargeJetzt={chargeJetzt} eintragen={eintragen} />, null, "betrachter-huelle");
}

// Knopf im Kopf des Berichts. eintragen: (charge) => …, nur wenn der Bericht ein Feld dafür hat
// und noch bearbeitet werden darf.
export function MaterialZertKnopf({ jobId, fa, chargeJetzt, eintragen }) {
  const [st, setSt] = useState({ liste: null, nrn: [], fehler: "" });
  const extern = alt.istExtern();
  useEffect(() => {
    if (extern) return undefined;
    let weg = false;
    setSt({ liste: null, nrn: [], fehler: "" });
    materialZertifikateFuerBericht({ jobId, fa })
      .then((x) => { if (!weg) setSt({ ...x, fehler: "" }); })
      .catch((e) => { if (!weg) setSt({ liste: [], nrn: [], fehler: alt.fehlertext ? alt.fehlertext(e) : String((e && e.message) || e) }); });
    return () => { weg = true; };
  }, [jobId || "", String(fa || "").trim(), extern]);
  if (extern) return null;
  const n = (st.liste || []).length;
  const klick = () => {
    if (st.liste === null) { alt.meldung("Materialzertifikate werden noch gesucht …", "warn"); return; }
    if (st.fehler) { alt.meldung("Materialzertifikat ging nicht: " + st.fehler, "fehler"); return; }
    if (!n) {
      alt.meldung(st.nrn.length ? "Zu Bestellung " + st.nrn.join(", ") + " ist im ERP noch kein Materialzertifikat abgelegt."
        : !jobId && !String(fa || "").trim() ? "Der Bericht hat noch keine FA Nr., darum ist kein Materialzertifikat zu finden."
          : "Beim Material dieses Auftrags steht keine Rohmaterial-Bestellnummer, darum ist kein Materialzertifikat zu finden.", "warn");
      return;
    }
    zertifikatZeigen(st.liste, { chargeJetzt, eintragen });
  };
  return <button type="button" className={"knopf knopf--klein" + (n ? "" : " pb-zert-knopf--leer")} id="pb-materialzertifikat"
    data-pbzertanzahl={st.liste === null ? "" : n}
    title={n ? "Materialzertifikat ansehen (" + n + ")" : st.liste === null ? "Materialzertifikat wird gesucht …" : "Kein Materialzertifikat gefunden"}
    onClick={klick}>📜 Materialzertifikat{n > 1 ? " (" + n + ")" : ""}</button>;
}
