// =================================================================
//  ENDKONTROLLE BEIM LIEFERSCHEIN (seit 1.1179.0)
//  Patrick 10. Dezember 2026 (Prüfung „Prüfberichte auf Vollständigkeit“, Punkt 3):
//  beim Lieferschein ein Hinweis, wenn zum FA die Endkontrolle noch offen oder
//  n.i.O. ist. Nur Hinweis, nichts wird gesperrt (QS_SPERRE bleibt false).
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { istZwischen } from "./pruefbericht.js";

const ENTSCHEID = { nacharbeit: "Nacharbeit / Sortieren", neu: "Neuanfertigung" };

// Stand der Endkontrolle aus den Protokollen eines FA:
// ok = letzte abgeschlossene Endkontrolle mit Freigabe; nio = Nacharbeit / Sortieren oder Neuanfertigung;
// offen = keine abgeschlossene (in Arbeit oder gar keine). Zwischenkontrollen zählen nicht.
export function endkontrolleStand(protokolle) {
  const end = (protokolle || []).filter((p) => (p.kopf || {}).art === "endkontrolle" && !istZwischen(p.kopf));
  const zu = end.filter((p) => p.abgeschlossen_am)
    .sort((a, b) => String(b.abgeschlossen_am).localeCompare(String(a.abgeschlossen_am)));
  if (zu.length) {
    const e = String(zu[0].entscheid || "");
    // Nur ein klarer Gegen-Entscheid gilt als n.i.O., sonst gibt es Fehlalarme bei älteren Einträgen
    if (ENTSCHEID[e] || /n\.?\s*i\.?\s*o/i.test(e)) return { stand: "nio", text: "Endkontrolle n.i.O. (" + (ENTSCHEID[e] || e) + ")" };
    return { stand: "ok", text: "Endkontrolle freigegeben" };
  }
  return { stand: "offen", text: end.length ? "Endkontrolle noch in Arbeit" : "Endkontrolle fehlt noch" };
}

// FA-Nummer zu einer Lager-Charge: die Charge ist die FA-Nr. oder eine Fertigmeldung eines FA
export function faAusCharge(d, artikelId, charge) {
  const c = String(charge || "").split("|")[0];
  if (!c) return "";
  if ((d.belege || []).some((b) => b.typ === "fertigung" && String(b.nr) === c)) return c;
  const x = (d.bewegungen || []).find((m) => m.charge === c && m.artikel_id === artikelId && m.art === "fertig");
  const f = x && d.belegMap && d.belegMap.get(x.beleg_id);
  return f && f.typ === "fertigung" ? String(f.nr) : "";
}

// Stand je FA-Nr. (Map), null solange geladen wird; ohne Tabelle oder Leserecht leer
export function useEndkontrolleJeFa(fas) {
  const liste = [...new Set((fas || []).filter(Boolean).map(String))].sort();
  const schluessel = liste.join(",");
  const [st, setSt] = useState(null);
  useEffect(() => {
    let weg = false;
    if (!liste.length) { setSt(new Map()); return undefined; }
    setSt(null);
    (async () => {
      const je = new Map(liste.map((f) => [f, []]));
      try {
        for (let i = 0; i < liste.length; i += 100) {
          const r = await alt.zeitlimit(alt.db.from("pruefprotokolle").select("id, fa_nr, kopf, entscheid, abgeschlossen_am")
            .in("fa_nr", liste.slice(i, i + 100)), 15000, "Endkontrolle");
          if (r.error) throw r.error;
          (r.data || []).forEach((p) => { const k = String(p.fa_nr || ""); if (je.has(k)) je.get(k).push(p); });
        }
      } catch { if (!weg) setSt(new Map()); return; }
      const aus = new Map();
      je.forEach((l, f) => aus.set(f, endkontrolleStand(l)));
      if (!weg) setSt(aus);
    })();
    return () => { weg = true; };
  }, [schluessel]);
  return st;
}

// Nur die FAs, bei denen etwas fehlt: [[fa, {stand, text}], …]
export const endkontrolleProbleme = (st, fas) => (!st ? [] : [...new Set((fas || []).filter(Boolean).map(String))]
  .map((f) => [f, st.get(f)]).filter(([, s]) => s && s.stand !== "ok"));
