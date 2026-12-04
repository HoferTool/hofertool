// Zeichnung zur HOCO Nr. ansehen, jederzeit aus Protokoll, Checkliste und
// Vorlage (Wunsch Patrick 27. November 2026: „zum Ansehen und Nachschauen“).
// Seit 1.1079.0 eigene Datei und überall in den Prüfberichten, auch in den Listen
// und im Masse-Blatt (Patrick 4. Dezember 2026: „Zeichnungen öffnen soll überall möglich sein“).
// Nicht für Externe.
import { alt } from "../../bruecke.jsx";
import { dokZeigen } from "../../teile/DokAbruf.jsx";

export async function zeichnungZeigen(hoco) {
  try {
    const { data } = await alt.db.from("hoco_parts").select("zeichnung_url").eq("hoco_nr", hoco).maybeSingle();
    dokZeigen({ art: "zeichnung", titel: "Zeichnung " + hoco, adresse: (data && data.zeichnung_url) || null, hoco });
  } catch (f) { alt.meldung("Zeichnung ging nicht: " + String((f && f.message) || f), "fehler"); }
}

// klein: nur das Zeichen 📄, für Zeilen in Listen; der Tipp öffnet nur die Zeichnung, nicht die Zeile
export function ZeichnungKnopf({ hoco, klein }) {
  if (!hoco || alt.istExtern()) return null;
  return <button type="button" className={"knopf knopf--klein" + (klein ? " pb-zeichnung-klein" : "")} data-pbzeichnung={hoco}
    title={"Zeichnung " + hoco + " ansehen"}
    onClick={(e) => { e.stopPropagation(); zeichnungZeigen(hoco); }}>{klein ? "📄" : "📄 Zeichnung"}</button>;
}
