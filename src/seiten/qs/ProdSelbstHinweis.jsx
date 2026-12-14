// =================================================================
//  QS: STAND DER PROD-SELBSTPRÜFUNG (PP QS) BEIM ERSTTEIL
//  (seit 1.1025.0, Wunsch Patrick 2. Dezember 2026)
//  Früher lag das ausgefüllte Papierprotokoll der Produktion bei den
//  Erstteilen als Zeichen, dass ein ganzes Teil gemessen wurde. Jetzt
//  steht hier, ob und von wem die Produktion im Pad gemessen hat, und
//  welche Masse sie als Abweichung eingetragen hat.
// =================================================================
import { useEffect, useState } from "react";
import { tolVon, toleranzText } from "../../daten/pruefbericht.js";
import { masseLaden, prodLaden, prodStand } from "../../daten/prodSelbst.js";
import { lehrenText } from "../../pad/PpQsLehren.jsx";

const zeitText = (iso) => {
  const d = new Date(iso);
  return d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" }) + ", "
    + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" }) + " Uhr";
};

export function ProdSelbstHinweis({ jobId, hoco }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!jobId) return undefined;
    let weg = false;
    Promise.all([prodLaden(jobId).catch(() => null), masseLaden(hoco).catch(() => [])])
      .then(([p, masse]) => { if (!weg) setD({ p, masse }); });
    return () => { weg = true; };
  }, [jobId, hoco]);
  if (!jobId || !d) return null;
  const { p, masse } = d;
  // seit 1.1105.0: welche Lehren / GLD / Prüfstifte die Produktion bei PP QS angegeben hat
  const le = p && p.werte && p.werte._lehren;
  const lehren = le && (le.liste || []).length
    ? <small className="pb-prod__lehren" data-pbprodlehren="">Benutzte Lehren: <b>{lehrenText(le.liste)}</b>{le.von ? " · " + le.von : ""}{le.am ? " · " + zeitText(le.am) : ""}</small> : null;
  // seit 1.1237.0: Bestätigung der QS, dass die PP QS gemacht wurde
  const q = p && p.werte && p.werte._qs;
  const qs = q && q.visum
    ? <small className="pb-prod__qs" data-pbprodqs="">✓ QS geprüft: <b>{q.visum}</b>{q.am ? " am " + zeitText(q.am) : ""}</small> : null;
  if (!p || !p.erledigt_am) {
    const st = p ? prodStand(p.werte, masse) : null;
    return <div className="pb-prod pb-prod--offen" id="pb-prod" data-pbprod="offen">
      <b>Prod-Selbstprüfung (PP QS): noch nicht erledigt</b>
      {st && st.ok + st.abw ? <small> · {st.ok + st.abw} von {st.gesamt} Massen abgehakt</small> : null}
      {lehren}
      {qs}
    </div>;
  }
  const st = prodStand(p.werte, masse);
  return (
    <div className={"pb-prod" + (st.abw ? " pb-prod--abw" : "")} id="pb-prod" data-pbprod="erledigt">
      <b>✓ Prod-Selbstprüfung: erledigt von {p.visum || "?"} am {zeitText(p.erledigt_am)}</b>
      {st.abw
        ? <ul className="pb-prod__liste">
            {st.abweichungen.map(({ z, ist, schlecht }) => (
              <li key={z.id} className={schlecht ? "pb-prod--schlecht" : ""}>
                Abweichung {z.nr ? "Nr. " + z.nr + " " : ""}<b>{z.soll}</b>
                {tolVon(z) ? " (" + toleranzText(tolVon(z)) + ")" : ""}: gemessen <b>{ist}</b>
                {schlecht ? " · ausserhalb der Toleranz" : ""}
              </li>))}
          </ul>
        : <small> · alle {st.gesamt} Masse i.O.</small>}
      {lehren}
      {qs}
    </div>
  );
}

// Kurzer Vermerk für die Liste „anstehend“
export function prodKurz(p) {
  if (!p) return "";
  const q = p.werte && p.werte._qs && p.werte._qs.visum ? " · QS ✓ " + p.werte._qs.visum : "";
  return prodKurzOhneQs(p) + q;
}
function prodKurzOhneQs(p) {
  const le = p.werte && p.werte._lehren && (p.werte._lehren.liste || []).length;
  if (!p.erledigt_am) return le ? " · PP QS Lehre ✓" : " · PP QS läuft";
  const abw = Object.values(p.werte || {}).filter((v) => v && !v.ok && String(v.ist || "").trim()).length;
  return " · PP QS ✓ " + (p.visum || "") + (abw ? " · " + abw + " Abw." : "");
}
