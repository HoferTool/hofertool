// =================================================================
//  TEILEGEWICHT NACHFRAGEN (seit 1.1065.0, Wunsch Patrick 4. Dezember 2026:
//  „Wenn in einem Hoco Artikel kein Teilegewicht eingetragen ist, soll bei
//  der Erstteilprüfung, Zwischen- und Endkontrolle, sowie bei der
//  Lieferscheinerstellung und Erstellung ZA extern ein Fenster aufgehen,
//  um das Teilegewicht einzugeben.“)
//
//  Das Teilegewicht steht im ERP-Artikel (Art hofer) unter daten.gewicht in
//  kg/Stk, eingegeben wird es wie im Artikelfenster in g/Stk. Der ERP-Artikel
//  ist für die HOCO Nr. führend; bei mehreren Einträgen gilt der aktuelle
//  (aktuellerArtikel, wie Auftragsfenster und Pad).
//
//  Gespeichert wird über die Server-Funktion artikel_gewicht_setzen
//  (sql/teilegewicht-setzen.sql): so dürfen auch QS und Logistik ohne
//  ERP-Recht „Artikel“ ein fehlendes Gewicht nachtragen (nur ein leeres,
//  ein bestehendes ändert weiter nur das Artikelfenster). Fehlt die Funktion
//  noch, versucht die App das Ändern direkt (geht mit ERP-Recht Artikel).
//
//  „Später“ lässt die Arbeit weiterlaufen: ein fehlendes Gewicht soll keine
//  Prüfung und keinen Lieferschein aufhalten, das Fenster kommt beim
//  nächsten Mal wieder.
// =================================================================
import { alt } from "../bruecke.jsx";
import { aktuellerArtikel } from "./rkMassnahmen.js";

export const hatGewicht = (a) => Number(((a && a.daten) || {}).gewicht) > 0;

// g/Stk aus der Eingabe („12,5“, „1'200“) → kg/Stk, sonst null
export function grammZuKg(text) {
  const g = Number(String(text || "").replace(",", ".").replace(/['’\s]/g, ""));
  if (!(g > 0) || g > 1e6) return null;
  return Math.round(g * 1e3) / 1e6;
}

const fehltFunktion = (e) => {
  const t = String((e && (e.message || e.code)) || e || "");
  return /PGRST202|artikel_gewicht_setzen|could not find|does not exist/i.test(t) || (e && e.code === "PGRST202");
};

// Speichert das Gewicht am Artikel; wirft mit verständlichem Text, wenn es nicht ging
export async function gewichtSpeichern(a, kg) {
  const r = await alt.zeitlimit(alt.db.rpc("artikel_gewicht_setzen", { p_id: a.id, p_kg: kg }), 15000, "Teilegewicht");
  if (!r.error && r.data === "ok") return;
  if (!r.error && r.data === "schon") return; // jemand anderes war schneller, das Gewicht steht
  if (!r.error && r.data === "verboten") throw new Error("Keine Berechtigung, das Teilegewicht zu speichern.");
  if (r.error && !fehltFunktion(r.error)) throw r.error;
  // Ohne Server-Funktion (altes SQL): direkt, prüft mit .select(), ob wirklich geändert wurde
  const daten = { ...(a.daten || {}), gewicht: kg };
  const u = await alt.zeitlimit(alt.db.from("erp_artikel").update({ daten }).eq("id", a.id).select("id"), 15000, "Artikel");
  if (u.error) throw u.error;
  if (Array.isArray(u.data) && !u.data.length) throw new Error("Keine Berechtigung, den Artikel " + a.nr + " zu ändern (ERP-Recht Artikel).");
}

// Fragt für jeden Hofer-Artikel ohne Teilegewicht einmal nach. anlass steht im Fenster
// („Erstteilprüfung“, „Lieferschein“ …). Setzt das Gewicht auch im übergebenen Objekt,
// damit Anzeigen wie das Nettogewicht im Lieferschein gleich stimmen.
// Gibt die Zahl der gespeicherten Gewichte zurück.
export async function teilegewichtFragen(artikel, anlass) {
  if (alt.istExtern && alt.istExtern()) return 0;
  // Prüfstand: ältere Tests laufen ohne diese Frage (fake-supabase.js)
  if (typeof window !== "undefined" && window.TEST && window.TEST.teilegewichtAus) return 0;
  const gesehen = new Set();
  const offen = (artikel || []).filter((a) => a && a.id && (a.art || "hofer") === "hofer" && !hatGewicht(a)
    && !gesehen.has(a.id) && gesehen.add(a.id));
  let n = 0;
  for (const a of offen) {
    const titel = "Teilegewicht fehlt" + (a.nr ? " · " + a.nr : "");
    const w = await alt.dialogFelder({
      titel,
      text: "Im Artikel " + [a.nr, a.idx ? "Index " + a.idx : "", a.bezeichnung].filter(Boolean).join(" · ")
        + " ist kein Teilegewicht eingetragen." + (anlass ? " Bitte für " + anlass + " ein Teil wägen und das Gewicht eintragen." : ""),
      felder: [{ name: "gramm", label: "Teilegewicht g/Stk", dezimal: true, pflicht: true, platzhalter: "z. B. 12,5",
        hinweis: "Wird im Artikel gespeichert (Nettogewicht im Lieferschein)." }],
      bestaetigen: "Speichern", abbrechen: "Später",
    });
    if (!w) continue;
    const kg = grammZuKg(w.gramm);
    if (!kg) { alt.meldung("Kein gültiges Gewicht, nicht gespeichert.", "warn"); continue; }
    try {
      await gewichtSpeichern(a, kg);
      a.daten = { ...(a.daten || {}), gewicht: kg };
      n++;
      alt.meldung("Teilegewicht " + String(Math.round(kg * 1e6) / 1e3).replace(".", ",") + " g/Stk bei " + (a.nr || "Artikel") + " gespeichert.", "gut");
    } catch (e) {
      alt.meldung("Teilegewicht nicht gespeichert: " + ((e && e.message) || e), "fehler");
      if (alt.fehlerMerken) alt.fehlerMerken("Teilegewicht speichern", String((e && e.message) || e));
    }
  }
  return n;
}

// Für eine HOCO Nr.: aktuellen ERP-Artikel lesen und bei fehlendem Gewicht fragen.
// Fehler beim Lesen halten nichts auf (die Prüfung geht trotzdem weiter).
export async function teilegewichtFuerHoco(hoco, anlass) {
  const nr = String(hoco || "").trim();
  if (!nr || (alt.istExtern && alt.istExtern())) return 0;
  try {
    const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id, art, nr, idx, aktiv, geaendert_am, bezeichnung, daten")
      .eq("art", "hofer").eq("nr", nr), 8000, "Artikel");
    if (r.error) return 0;
    const a = aktuellerArtikel(r.data);
    return a ? await teilegewichtFragen([a], anlass) : 0;
  } catch (_) { return 0; }
}
