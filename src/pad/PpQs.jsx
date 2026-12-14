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
import { masseLaden, prodMasse, prodLaden, tabelleFehlt } from "../daten/prodSelbst.js";
import { lehrenWaehlen, lehrenSpeichern, lehrenText } from "./PpQsLehren.jsx";

// Kachel im Dashboard an der Stelle von Art. Info. Seit 1.1039.0 öffnete ein
// Tipp gleich die Druckvorschau des leeren Protokolls (Patrick 3. Dezember 2026).
// seit 1.1105.0 öffnet der Tipp zuerst das Fenster „Lehren“ (PpQsLehren.jsx):
// Vorgabe aus dem Prüfbericht lesen, benutzten GLD / Lehre / Prüfstift angeben,
// von dort „🖨 Protokoll“; auch ohne Prüfmasse (Patrick 7. Dezember 2026).
export function PpQsKachel({ j, m }) {
  const [stamm, setStamm] = useState(null);
  const [prod, setProd] = useState(null);
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => {
    let weg = false;
    stammMitMassen(j.job_number).then((st) => { if (!weg) setStamm(st || { zeilen: [] }); }, () => { if (!weg) setStamm({ zeilen: [] }); });
    prodLaden(j.id).then((p) => { if (!weg) setProd(p || null); }, () => {});
    return () => { weg = true; };
  }, [j.id]);
  const masse = stamm ? prodMasse(stamm.zeilen || []) : null;
  const zahl = (masse || []).filter((z) => z.abschnitt === undefined).length;
  const lehren = (prod && prod.werte && prod.werte._lehren && prod.werte._lehren.liste) || [];
  const fertig = !!(prod && prod.erledigt_am);
  const qs = qsVon(prod);
  let wert;
  if (!masse) wert = <span className="pad-leer">wird geladen …</span>;
  else if (laeuft) wert = <>wird erstellt …</>;
  else if (qs) wert = <>✓ QS geprüft</>;
  else if (fertig) wert = <>✓ Ausgefüllt</>;
  else if (lehren.length) wert = <>✓ Lehren angegeben</>;
  else if (!zahl) wert = <span className="pad-leer">keine Prüfmasse</span>;
  else wert = <>🖨 Protokoll</>;
  return (
    <div className="pad-karte2 pad-karte2--zeit pad-karte2--ppqs" data-padfeld="ppqs"
      onClick={async () => {
        if (laeuft || !stamm || alt.istExtern()) return;
        const r = await lehrenWaehlen({ hoco: j.job_number, zeilen: stamm.zeilen || [], alt0: lehren, mitProtokoll: zahl > 0,
          prodVisum: fertig ? prod.visum || "?" : "", qs });
        if (!r) return;
        setLaeuft(true);
        const geaendert = JSON.stringify(r.liste) !== JSON.stringify(lehren);
        if (geaendert) {
          if (!alt.darfSchreiben()) alt.meldung("Nur mit Schreibrecht lässt sich die Lehre speichern.", "warn");
          else {
            try { setProd(await lehrenSpeichern(j, r.liste, prod)); if (r.was === "speichern") alt.meldung("Lehren gespeichert.", "gut"); }
            catch (f) { alt.meldung((tabelleFehlt(f) ? "Tabelle für PP QS fehlt noch. " : "Speichern ging nicht: ") + alt.fehlertext(f), "fehler"); }
          }
        }
        if (r.was === "drucken") await ppQsDrucken(j, m);
        // „✓ Ausgefüllt“ (seit 1.1172.0, Patrick 10. Dezember 2026: „wie soll man bestätigen,
        // dass man es ausgefüllt hat, weil wir es von Hand ausfüllen“): Visum wählen, gemerkt in
        // prod_selbstpruefung (visum, erledigt_am); die QS sieht es beim Erstteil-Protokoll.
        if (r.was === "fertig") await ausgefuellt(j, setProd);
        if (r.was === "qs") await qsBestaetigen(j, setProd);
        setLaeuft(false);
      }}>
      <span className="pad-name">PP QS</span>
      <span className="pad-wert">{wert}</span>
      {/* Kurz (Patrick 10. Dezember 2026: „der Button hat zu viel Text“); die Lehren im Titel beim Darüberfahren */}
      <span className="pad-artinfo-laenge" title={lehren.length ? lehrenText(lehren) : ""}>{fertig || qs ? [fertig ? "Visum " + (prod.visum || "?") : "", qs ? "QS " + qs.visum : ""].filter(Boolean).join(" · ")
        : [zahl ? zahl + " Masse" : "", lehren.length ? lehren.length + " Prüfmittel" : ""].filter(Boolean).join(" · ") || "Erstteilprüfung"}</span>
    </div>
  );
}

// QS-Bestätigung (seit 1.1237.0, Patrick 14. Dezember 2026: „PP QS soll auch QS
// bestätigen können, dass es gemacht wurde“): zusätzlich zum Visum der Produktion
// bestätigt eine Person der QS mit ihrem Kürzel (Liste wie beim Prüfbericht,
// app_config „qs_visum“), dass die Prüfung gemacht wurde. Gemerkt in
// prod_selbstpruefung.werte._qs ({ visum, name, am, von }), darum kein neues SQL.
export const qsVon = (p) => (p && p.werte && p.werte._qs && p.werte._qs.visum ? p.werte._qs : null);

async function qsBestaetigen(j, setProd) {
  if (!alt.darfSchreiben()) { alt.meldung("Nur mit Schreibrecht.", "warn"); return; }
  const { qsVisa } = await import("../seiten/qs/Pruefberichte.jsx");
  const visa = await qsVisa().catch(() => []);
  const ich = String((alt.meineInitialen && alt.meineInitialen()) || "").trim().toUpperCase();
  const vor = visa.find((v) => v.kurz === ich || v.k === ich);
  const e = await alt.dialogFelder({ titel: "QS geprüft · " + j.job_number, bestaetigen: "✓ Bestätigen",
    felder: [{ name: "visum", label: "Visum QS", pflicht: true, wert: vor ? vor.kurz : "",
      auswahl: [["", "– wählen –"], ...visa.map((v) => [v.kurz, v.kurz + (v.name ? " · " + v.name : "")])] }] });
  if (!e || !e.visum) return;
  try {
    // frisch lesen, damit Lehren und Visum der Produktion sicher bleiben
    const vorher = await prodLaden(j.id).catch(() => null);
    const v = visa.find((x) => x.kurz === e.visum);
    const p = alt.profil || {};
    const werte = { ...((vorher && vorher.werte) || {}), _qs: { visum: e.visum, name: (v && v.name) || "", am: new Date().toISOString(), von: p.full_name || p.initialen || "" } };
    const { prodSpeichern } = await import("../daten/prodSelbst.js");
    const neu = await prodSpeichern(j, { werte });
    setProd({ ...(vorher || {}), ...neu });
    alt.meldung("PP QS von der QS bestätigt, Visum " + e.visum + ".", "gut");
  } catch (f) { alt.meldung((tabelleFehlt(f) ? "Tabelle für PP QS fehlt noch. " : "Speichern ging nicht: ") + alt.fehlertext(f), "fehler"); }
}

// Bestätigt das von Hand ausgefüllte Protokoll mit Visum (eigenes Kürzel vorgewählt)
async function ausgefuellt(j, setProd) {
  if (!alt.darfSchreiben()) { alt.meldung("Nur mit Schreibrecht.", "warn"); return; }
  const { visaLaden } = await import("../seiten/qs/FaKontrollen.jsx");
  const visa = await visaLaden();
  const ich = String((alt.meineInitialen && alt.meineInitialen()) || "").trim().toUpperCase();
  const e = await alt.dialogFelder({ titel: "Protokoll ausgefüllt · " + j.job_number, bestaetigen: "✓ Bestätigen",
    felder: [{ name: "visum", label: "Visum", pflicht: true, wert: visa.some((v) => v.k === ich) ? ich : "",
      auswahl: [["", "– wählen –"], ...visa.map((v) => [v.k, v.k + (v.name ? " · " + v.name : "")])] }] });
  if (!e || !e.visum) return;
  try {
    const { prodSpeichern } = await import("../daten/prodSelbst.js");
    setProd(await prodSpeichern(j, { visum: e.visum, erledigt_am: new Date().toISOString() }));
    alt.meldung("PP QS ausgefüllt, Visum " + e.visum + ".", "gut");
  } catch (f) { alt.meldung((tabelleFehlt(f) ? "Tabelle für PP QS fehlt noch. " : "Speichern ging nicht: ") + alt.fehlertext(f), "fehler"); }
}

// Leeres Protokoll für ein Teil mit Notizfeld (leerProtokoll.js), öffnet im Betrachter
export async function ppQsDrucken(j, m) {
  try {
    const [masse, stamm] = await Promise.all([masseLaden(j.job_number), stammMitMassen(j.job_number).catch(() => null)]);
    const k = (stamm && stamm.kopf) || {};
    const [{ leerProtokollDrucken }, { materialText }] = await Promise.all([import("../seiten/qs/leerProtokoll.js"), import("../daten/pruefbericht.js")]);
    // Material des Auftrags mit Durchmesser (rd …) in die Material-Zeile (seit 1.1125.1).
    // Index als eigenes Feld, nicht im Titel (seit 1.1171.0, Patrick 10. Dezember 2026)
    await leerProtokollDrucken({ titel: "Erstteilprüfung", zeilen: masse || [], material: materialText(j),
      felder: [["HOCO Nr.", j.job_number], ["Artikel", k.bezeichnung], ["FA Nr.", j.fa_nr], ["Maschine", m && m.name], ["Zeichnung", k.zeichnung], ["Index", k.index], ["Allg. Toleranz", k.alltol]],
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
