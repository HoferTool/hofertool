// =================================================================
//  PLANUNGSHINWEISE IM ARTIKEL  (seit 1.1248.0)
//  Wunsch Patrick 15. Dezember 2026: „im artikel aus dem bereich notizen auch, dass ich punkt für
//  punkt dazufügen kann, wie in den vorschriften. notizen soll nach Planungshinweise umbennt werden.
//  sobald eine kalkulation oder ein auftrag für diesen artikel erfasst wird, soll auch das fenster
//  aufgehen, wie bei den arbeitsgängen für vorschriften. zu erstbehandelnde sollen zuoberst und
//  herrvorgehoben sein. bestehende sollen in der Liste angezeigt werden.“
//
//  Gespeichert im Artikel unter daten.planungshinweise.punkte = [{ text, erst, hand_von, hand_am,
//  kenntnis_von, kenntnis_am }], dazu wie bisher daten.notiz als Text (ein Punkt je Zeile) für
//  alle bisherigen Leser. Ohne Punkte gilt die alte Notiz Zeile für Zeile (bestehende Notizen).
//  „Zuerst zu behandeln“ (erst) ist ein neu eingetragener Punkt, bis ihn jemand im Fenster bei einer
//  Kalkulation oder einem Auftrag einzeln abgehakt hat (wie die neuen Vorgaben im Pad beim Einrichten).
// =================================================================
import { useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "./Fenster.jsx";

// Punkte eines Artikels (daten), bestehende Notiz Zeile für Zeile
export function hinweisPunkte(daten) {
  const d = daten || {};
  const ph = d.planungshinweise;
  if (ph && Array.isArray(ph.punkte)) return ph.punkte.filter((p) => p && String(p.text || "").trim());
  return String(d.notiz || "").split(/\r?\n/).map((t) => t.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean).map((text) => ({ text }));
}

// Noch nicht zur Kenntnis genommen
export const istErst = (p) => !!(p && p.erst && !p.kenntnis_am);

// Dateien und Bilder je Punkt (seit 1.1249.0, Patrick 15. Dezember 2026: „zu jedem punkt auch dateien
// oder bilder anfügen können. diese sollen dann auch angezeigt werden“), gespeichert im Punkt unter
// dateien [{ url, pfad, name, typ }]. Bilder als kleines Vorschaubild, andere Dateien als Knopf.
const istBild = (f) => /^image\//.test(f.typ || "") || /\.(png|jpe?g|gif|webp|bmp)$/i.test(f.name || f.pfad || "");
const istPdf = (f) => /pdf/i.test(f.typ || "") || /\.pdf$/i.test(f.name || f.pfad || "");
export function dateiZeigen(f) {
  if (istBild(f) || istPdf(f)) alt.betrachter(f.url, f.name || "Datei", istPdf(f));
  else window.open(f.url, "_blank", "noopener");
}
export function PunktDateien({ dateien, weg }) {
  if (!dateien || !dateien.length) return null;
  return (
    <div className="ph-dateien" data-ph-dateien="">
      {dateien.map((f, i) => <div key={f.pfad || f.url || i} className={"ph-datei" + (istBild(f) ? " ph-datei--bild" : "")} data-ph-datei={i}>
        {istBild(f) ? <img src={f.url} alt={f.name || "Bild"} title={f.name || "Bild"} onClick={() => dateiZeigen(f)} />
          : <button type="button" className="ph-datei__knopf" title={f.name || "Datei"} onClick={() => dateiZeigen(f)}>
            {istPdf(f) ? "📄 " : "📎 "}{f.name || "Datei"}</button>}
        {weg && <button type="button" className="ph-datei__weg" title="Datei entfernen" aria-label="Datei entfernen" data-ph-datei-weg={i}
          onClick={() => weg(i)}>×</button>}
      </div>)}
    </div>
  );
}

// Für das Speichern im Artikelfenster: neu eingetragene Punkte bekommen „zuerst behandeln“
export function hinweiseSpeichern(liste, wer) {
  const jetzt = new Date().toISOString();
  const punkte = (liste || []).map(({ neu, ...p }) => {
    const q = { ...p, text: String(p.text || "").replace(/\s*\n\s*/g, " ").trim() };
    return neu && q.text ? { ...q, erst: true, hand_von: wer || "", hand_am: jetzt } : q;
  }).filter((p) => p.text || (p.dateien || []).length);
  return { punkte, notiz: punkte.map((p) => p.text).join("\n") };
}

const datumKurz = (iso) => { const s = String(iso || "").slice(0, 10).split("-"); return s.length === 3 ? s[2] + "." + s[1] + "." + s[0] : ""; };
export const erstText = (p) => "neu" + (p.hand_von ? " von " + p.hand_von : "") + (p.hand_am ? ", " + datumKurz(p.hand_am) : "");

function HinweisFenster({ a, punkte, bilder, anlass, zu }) {
  const erst = punkte.filter(istErst);
  const bekannt = punkte.filter((p) => !istErst(p));
  const [haken, setHaken] = useState({});
  const [laeuft, setLaeuft] = useState(false);
  const [erledigt, setErledigt] = useState(false);
  const alleHaken = erst.every((_, i) => haken[i]);
  const quittieren = async () => {
    if (laeuft || !alleHaken) return;
    setLaeuft(true);
    try {
      // Frisch lesen und nur die abgehakten Punkte markieren, damit nichts anderes überschrieben wird
      const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("daten").eq("id", a.id).limit(1), 8000, "Artikel");
      if (r.error) throw r.error;
      const daten = { ...(((r.data || [])[0] || {}).daten || {}) };
      const wer = (alt.meinName && alt.meinName()) || "", jetzt = new Date().toISOString();
      const texte = new Set(erst.map((p) => p.text));
      const neuePunkte = hinweisPunkte(daten).map((p) => (istErst(p) && texte.has(p.text) ? { ...p, kenntnis_von: wer, kenntnis_am: jetzt } : p));
      daten.planungshinweise = { ...(daten.planungshinweise || {}), punkte: neuePunkte };
      const w = await alt.zeitlimit(alt.db.from("erp_artikel").update({ daten }).eq("id", a.id), 8000, "Artikel");
      if (w.error) throw w.error;
      alt.meldung("Planungshinweise zur Kenntnis genommen.", "gut");
      setErledigt(true);
      if (!bekannt.length) zu();
    } catch (f) { alt.meldung("Nicht gespeichert: " + ((f && f.message) || f), "fehler"); }
    setLaeuft(false);
  };
  return (
    <div className="dialog ph-fenster" role="dialog" aria-modal="true" data-ph-fenster={a.nr || ""}>
      <h2>Planungshinweise · {a.nr}{a.bezeichnung ? " " + a.bezeichnung : ""}</h2>
      <p className="klein">{anlass === "kalkulation" ? "Für diese Kalkulation beachten." : "Für diesen Auftrag beachten."}</p>
      {erst.length > 0 && !erledigt && <section className="ph-erst" data-ph-erst="">
        <p><b>Zuerst behandeln</b>, jeden Punkt einzeln abhaken:</p>
        <ul className="ph-haken">{erst.map((p, i) => (
          <li key={i}><label><input type="checkbox" data-ph-haken={i} checked={!!haken[i]}
            onChange={(e) => setHaken({ ...haken, [i]: e.target.checked })} />
            <span>{p.text}<small> · {erstText(p)}</small></span></label><PunktDateien dateien={p.dateien} /></li>))}</ul>
        <button className="knopf knopf--haupt" data-ph-ok="" disabled={laeuft || !alleHaken} onClick={quittieren}>
          {laeuft ? "Wird gespeichert …" : "Zur Kenntnis genommen"}</button>
      </section>}
      {bekannt.length > 0 && <section className="ph-bekannt" data-ph-bekannt="">
        {erst.length > 0 && <p><b>Bekannte Hinweise</b></p>}
        <ul className="ph-liste">{bekannt.map((p, i) => <li key={i} data-ph-punkt="">{p.text}<PunktDateien dateien={p.dateien} /></li>)}</ul>
      </section>}
      {bilder.length > 0 && <div className="erp-notiz__bilder ph-bilder">
        {bilder.map((b) => <div key={b.pfad || b.url} className="erp-notiz__bild">
          <img src={b.url} alt={b.name || "Bild"} onClick={() => alt.betrachter(b.url, b.name || "Bild", false)} /></div>)}
      </div>}
      <div className="dialog__knoepfe">
        {/* „Später“ lässt die neuen Punkte offen: sie kommen bei der nächsten Kalkulation oder beim nächsten Auftrag wieder */}
        <button className={"knopf" + (erst.length > 0 && !erledigt ? " knopf--still" : " knopf--haupt")} data-ph-zu="" data-fokus="" onClick={zu}>
          {erst.length > 0 && !erledigt ? "Später" : "Alle zur Kenntnis genommen"}</button>
      </div>
    </div>
  );
}

// Fenster öffnen, wenn der Artikel Planungshinweise hat. anlass: "kalkulation" | "auftrag".
// Liest den Artikel frisch, weil Kalkulation und ERP oft lange offen sind.
let offenFuer = null;
export async function planungshinweiseZeigen(artikelId, anlass) {
  if (!artikelId || offenFuer === artikelId) return;
  offenFuer = artikelId;
  try {
    const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id,nr,bezeichnung,daten").eq("id", artikelId).limit(1), 8000, "Artikel");
    const a = !r.error && (r.data || [])[0];
    if (!a) { offenFuer = null; return; }
    const punkte = hinweisPunkte(a.daten);
    const bilder = ((a.daten || {}).notiz_bilder) || [];
    if (!punkte.length && !bilder.length) { offenFuer = null; return; }
    // Zuerst zu behandelnde zuoberst
    const sortiert = punkte.filter(istErst).concat(punkte.filter((p) => !istErst(p)));
    fensterOeffnen((zu) => <HinweisFenster a={a} punkte={sortiert} bilder={bilder} anlass={anlass} zu={zu} />, () => { offenFuer = null; });
  } catch (f) { offenFuer = null; }
}
