// =================================================================
//  PAD MODE: PP QS, PROD-SELBSTPRÜFUNG VOR DER ERSTTEILPRÜFUNG
//  (seit 1.1025.0, Wunsch Patrick 2. Dezember 2026: „wenn die Maschine
//  zu richten ist, soll der Button ersetzt werden durch Erstteilprüfung
//  (kurz PP QS) und man soll es dort machen können“)
//  Steht der Auftrag auf Rüsten, steht im Dashboard statt der Kachel
//  Art. Info die Kachel PP QS. Seit 1.1038.0 zeigt sie gleich die
//  Druckvorschau des leeren Protokolls (ohne das, was erst nach der
//  Produktion kommt) zum Ausfüllen von Hand. Nicht für Externe.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { stammMitMassen } from "../daten/pruefbericht.js";
import { masseLaden } from "../daten/prodSelbst.js";

// Kachel im Dashboard an der Stelle von Art. Info. Seit 1.1039.0 öffnet ein
// Tipp gleich die Druckvorschau des leeren Protokolls für ein Teil, wie bei
// WBG oder Zeichnungen; die Abhakliste am Pad ist weg (Patrick 3. Dezember
// 2026: „das weg, soll gleich Druckvorschau kommen wie bei WBG oder Zeichnungen“).
export function PpQsKachel({ j, m }) {
  const [masse, setMasse] = useState(null);
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => {
    let weg = false;
    masseLaden(j.job_number).then((ma) => { if (!weg) setMasse(ma || []); }, () => { if (!weg) setMasse([]); });
    return () => { weg = true; };
  }, [j.id]);
  const zahl = (masse || []).filter((z) => z.abschnitt === undefined).length;
  let wert;
  if (!masse) wert = <span className="pad-leer">wird geladen …</span>;
  else if (!zahl) wert = <span className="pad-leer">keine Prüfmasse</span>;
  else wert = <>{laeuft ? "wird erstellt …" : "🖨 Protokoll"}</>;
  return (
    <div className="pad-karte2 pad-karte2--zeit pad-karte2--ppqs" data-padfeld="ppqs"
      onClick={async () => {
        if (laeuft || alt.istExtern()) return;
        if (masse && !zahl) { alt.meldung("Für " + j.job_number + " sind noch keine Prüfmasse erfasst. Bitte bei der QS melden.", "warn"); return; }
        setLaeuft(true);
        await ppQsDrucken(j, m);
        setLaeuft(false);
      }}>
      <span className="pad-name">PP QS · antippen</span>
      <span className="pad-wert">{wert}</span>
      <span className="pad-artinfo-laenge">{zahl ? "Erstteilprüfung: " + zahl + " Masse, von Hand ausfüllen" : "Erstteilprüfung"}</span>
    </div>
  );
}

// Leeres Protokoll für ein Teil mit Notizfeld (leerProtokoll.js), öffnet im Betrachter
export async function ppQsDrucken(j, m) {
  try {
    const [masse, stamm] = await Promise.all([masseLaden(j.job_number), stammMitMassen(j.job_number).catch(() => null)]);
    const k = (stamm && stamm.kopf) || {};
    const { leerProtokollDrucken } = await import("../seiten/qs/leerProtokoll.js");
    await leerProtokollDrucken({ titel: "Erstteilprüfung" + (k.index ? " · Index " + k.index : ""), zeilen: masse || [],
      felder: [["HOCO Nr.", j.job_number], ["Artikel", k.bezeichnung], ["FA Nr.", j.fa_nr], ["Maschine", m && m.name], ["Zeichnung", k.zeichnung], ["Allg. Toleranz", k.alltol]],
      datei: "Erstteilprüfung " + j.job_number + ".pdf" });
  } catch (f) { alt.meldung("Drucken ging nicht: " + alt.fehlertext(f), "fehler"); }
}

// ---------- Freigabe durch die QS ----------
// Solange der Auftrag hier auf Rüsten steht, schaut das Pad, ob er auf
// „läuft“ geht (QS schliesst die Erstteilprüfung mit Freigabe ab oder
// stellt ihn von Hand um): sofort über Realtime auf genau diesen Auftrag,
// als Netz darunter jede Minute eine kleine Abfrage. Dann zeichnet sich das
// Pad neu; die Meldung „Freigabe erhalten“ zeigt Maschine.jsx.
export function useFreigabeWache(jobId, ruesten, neuZeichnen) {
  useEffect(() => {
    if (!jobId || !ruesten || alt.istExtern()) return undefined;
    let weg = false, kanal = null, entpreller = null;
    const pruefen = (status) => {
      if (weg || !status || status === "ruesten") return;
      weg = true;
      neuZeichnen();
    };
    const holen = () => alt.db.from("jobs").select("plan_status").eq("id", jobId).maybeSingle()
      .then(({ data }) => pruefen(data && data.plan_status), () => {});
    try {
      if (typeof alt.db.channel === "function") {
        kanal = alt.db.channel("ppqs-" + jobId + "-" + Math.random().toString(36).slice(2))
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "jobs", filter: "id=eq." + jobId }, (e) => {
            const neu = e && e.new && e.new.plan_status;
            clearTimeout(entpreller);
            // kurz gestreut, damit nicht alle Geräte gleichzeitig neu laden
            entpreller = setTimeout(() => (neu ? pruefen(neu) : holen()), 300 + Math.round(Math.random() * 1500));
          });
        kanal.subscribe();
      }
    } catch (f) { kanal = null; }
    const t = setInterval(() => { if (!document.hidden) holen(); }, 60000);
    return () => {
      weg = true; clearInterval(t); clearTimeout(entpreller);
      if (kanal) { try { alt.db.removeChannel(kanal); } catch (f) { /* egal */ } }
    };
  }, [jobId, ruesten]);
}
