// =================================================================
//  MASSNAHMEN AUS REKLAMATIONEN: ANZEIGE UND FRAGEN (seit 1.1045.0)
//  Daten und Regeln in src/daten/rkMassnahmen.js.
//   - RkListe: Punkte des Artikels mit Herkunft und Stand
//   - massnahmenFragen: Erstteilprüfung „Fehler behoben?“,
//     Endkontrolle „über die gesamte Menge wirksam?“, alle Punkte in einem Fenster
//   - PadRkFeld / PadRkBlinken: Pad Mode, Hinweise fest in der Auftragskachel; beim Einrichten blinkt ein Kasten,
//     bis „Zur Kenntnis genommen“ (Patrick 3. Dezember 2026: „penetrant
//     blinken, bis man auf zur kenntnis genommen klickt“; ohne Pablo)
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "./Fenster.jsx";
import { massnahmenLaden, faellig, schrittSpeichern, punkteFuerArt, BEREICH_NAME, STATUS, herkunftText } from "../daten/rkMassnahmen.js";

export function RkStatus({ p }) {
  if (!p.rk_id) return null;
  const s = STATUS[p.status] || STATUS.offen;
  return <span className={"rkm-st " + s.klasse} data-rkm-status={p.status}>{s.text}</span>;
}

// Liste der Punkte, nach Bereich gruppiert
export function RkListe({ punkte, leer }) {
  if (!punkte || !punkte.length) return leer ? <p className="klein">{leer}</p> : null;
  const gruppen = {};
  for (const p of punkte) (gruppen[p.bereich] = gruppen[p.bereich] || []).push(p);
  return (
    <div className="rkm-liste">
      {Object.keys(gruppen).map((k) => (
        <div key={k} className="rkm-gruppe">
          <b className="rkm-bereich">{BEREICH_NAME[k] || k}</b>
          <ul>{gruppen[k].map((p, i) => (
            <li key={i} data-rkm-punkt="" data-rkm-neu={p.rk_id && p.status === "offen" ? "" : undefined}
              className={p.rk_id && p.status === "offen" ? "rkm-aktiv rkm-neu" : p.rk_id && p.status !== "wirksam" ? "rkm-aktiv" : ""}>
              {p.rk_id && p.status === "offen" ? <b className="rkm-neu-schild">NEU</b> : null}
              <span className="rkm-text">{p.text}</span>
              {p.rk_id && <small className="rkm-herkunft"> · {herkunftText(p)}</small>}
              {" "}<RkStatus p={p} />
            </li>))}</ul>
        </div>))}
    </div>
  );
}

// Fenster mit allen fälligen Massnahmen; jede braucht Ja oder Nein. „Später“ speichert nichts.
function FrageFenster({ titel, frage, punkte, fertig }) {
  const [antw, setAntw] = useState({});
  const [person, setPerson] = useState("");
  const alle = punkte.every((p, i) => antw[i] !== undefined) && !!String(person).trim();
  return (
    <div className="dialog rkm-frage" role="dialog" aria-modal="true" data-rkm-frage="">
      <h2>{titel}</h2>
      <p>{frage}</p>
      <ul className="rkm-fragen">
        {punkte.map((p, i) => (
          <li key={i} data-rkm-fragepunkt={i}>
            <div><span className="rkm-bereich">{BEREICH_NAME[p.bereich] || ""}</span> {p.text}
              <small className="rkm-herkunft"> · {herkunftText(p)}</small></div>
            <div className="rkm-janein">
              <button type="button" className={"knopf knopf--klein" + (antw[i] === true ? " knopf--haupt" : "")} data-rkm-ja={i}
                onClick={() => setAntw({ ...antw, [i]: true })}>Ja</button>
              <button type="button" className={"knopf knopf--klein" + (antw[i] === false ? " knopf--gefahr" : "")} data-rkm-nein={i}
                onClick={() => setAntw({ ...antw, [i]: false })}>Nein</button>
            </div>
          </li>))}
      </ul>
      <div className="pad-rkm-wer"><span>Wer?</span><PersonWahl wert={person} setzen={setPerson} /></div>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Später</button>
        <button className="knopf knopf--haupt" data-rkm-speichern="" disabled={!alle} onClick={() => fertig({ antw, person })}>Speichern</button>
      </div>
    </div>
  );
}

// schritt: "erstteil" | "end"; ctx: { fa_nr, job_id }. Gibt die Zahl der gespeicherten Antworten zurück.
export async function massnahmenFragen(hoco, schritt, ctx) {
  if (!hoco) return 0;
  let daten;
  try { daten = await massnahmenLaden(hoco); } catch (f) { return 0; }
  const offen = faellig(daten, schritt, ctx && ctx.fa_nr);
  if (!offen.length) return 0;
  const titel = (schritt === "erstteil" ? "Erstteilprüfung" : "Endkontrolle") + " · Neue Vorgaben";
  const frage = schritt === "erstteil" ? "Ist der Fehler behoben?" : "War die Massnahme über die gesamte Menge wirksam?";
  const antw = await new Promise((ok) => {
    let wert = null, zu = null;
    zu = fensterOeffnen(() => <FrageFenster titel={titel} frage={frage} punkte={offen}
      fertig={(w) => { wert = w; zu(); }} />, () => ok(wert));
  });
  if (!antw) return 0;
  let n = 0, nein = 0;
  for (let i = 0; i < offen.length; i++) {
    const ja = antw.antw[i];
    if (ja === undefined) continue;
    try { await schrittSpeichern(daten, offen[i], schritt, ja, { ...(ctx || {}), wer: antw.person }); n++; if (!ja) nein++; }
    catch (f) { alt.meldung("Antwort nicht gespeichert: " + ((f && f.message) || f), "fehler"); }
  }
  if (n) {
    if (schritt === "end") alt.meldung(nein ? nein + " Massnahme(n) nicht wirksam, sie kommen beim nächsten FA wieder." : "Massnahmen wirksam und abgeschlossen.", nein ? "warn" : "gut");
    else alt.meldung(nein ? nein + " Fehler nicht behoben, bitte korrigieren." : "Massnahmen: Fehler behoben.", nein ? "warn" : "gut");
  }
  return n;
}

// Hinweise eines Artikels laden (für Pad und FA)
export function useMassnahmen(hoco, nochmal) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let weg = false;
    if (!hoco) { setD(null); return undefined; }
    massnahmenLaden(hoco).then((x) => { if (!weg) setD(x); }, () => { if (!weg) setD(null); });
    return () => { weg = true; };
  }, [hoco, nochmal]);
  return [d, setD];
}

// nochmals: im Pad, wenn die bekannten Hinweise dieses Auftrags schon bestätigt sind (Patrick
// 3. Dezember 2026: „was ist mit der liste aus vorhergegangenen punkten?“) – holt den Kasten zurück
export function hinweiseFensterOeffnen(d, hoco, nochmals) {
  fensterOeffnen((zu) => (
    <div className="dialog rkm-fenster" role="dialog" aria-modal="true" data-rkm-fenster="">
      <h2>Hinweise aus dem Artikel {hoco}</h2>
      <p className="klein">Je Bereich. Neue Vorgaben (aus Reklamationen oder im Artikel ergänzt) zeigen ihren Stand.</p>
      <RkListe punkte={d.punkte} leer="Keine Hinweise." />
      <div className="dialog__knoepfe">
        {nochmals ? <button className="knopf" data-rkm-nochmals="" onClick={() => { zu(); nochmals(); }}>Bekannte Hinweise nochmals bestätigen lassen</button> : null}
        <button className="knopf knopf--haupt" data-fokus="" onClick={zu}>Schliessen</button></div>
    </div>
  ));
}

// Pad Mode: Hinweise fest in der Auftragskachel unter „Info an der Maschine“ (seit 1.1059.0,
// Wunsch Patrick 4. Dezember 2026: „nicht als button sondern als permanente anzeige … darunter“).
// Vorher ein Knopf „Hinweise“ oben. Antippen öffnet das Fenster gross, beim Rüsten mit
// „Bekannte Hinweise nochmals bestätigen lassen“.
export function PadRkFeld({ d, hoco, j, neu }) {
  // An der Maschine nur die Fertigungshinweise
  const l = d ? d.punkte.filter((p) => p.bereich === "fertigung") : [];
  if (!j) return null;
  if (!l.length) {
    return <div className="pad-rkm-feld pad-rkm-feld--leer" data-padrkm="" data-padrkm-leer=""
      onClick={() => hinweiseFensterOeffnen({ ...(d || {}), punkte: [] }, hoco)}>
      <span className="pad-name">Hinweise</span> <span className="pad-rkm-feld__leer">{d ? "keine" : "…"}</span></div>;
  }
  const aktiv = l.some((p) => p.rk_id && p.status !== "wirksam");
  const oeffnen = () => hinweiseFensterOeffnen({ ...d, punkte: l }, hoco,
    j.plan_status === "ruesten" && bekanntOk(j) ? () => {
      try { localStorage.removeItem(bekanntKey(j)); } catch (f) { /* egal */ }
      if (neu) neu();
    } : null);
  return (
    <div className={"pad-rkm-feld" + (aktiv ? " pad-rkm-feld--aktiv" : "")} data-padrkm="" onClick={oeffnen}>
      <span className="pad-name">⚠ Hinweise ({l.length}) · antippen</span>
      <ul className="pad-rkm-feld__liste">{l.map((p, i) => {
        const istNeu = p.rk_id && p.status === "offen";
        return (
          <li key={i} data-rkm-punkt="" className={istNeu ? "pad-rkm-feld__neu" : p.rk_id && p.status !== "wirksam" ? "pad-rkm-feld__offen" : ""}>
            {istNeu ? <b className="rkm-neu-schild">NEU</b> : null}{istNeu ? " " : null}
            <span>{p.text}</span>{p.rk_id && p.status !== "wirksam" ? <>{" "}<RkStatus p={p} /></> : null}
          </li>);
      })}</ul>
    </div>
  );
}

// Personen zur Auswahl: alle aktiven, auch die nur in HOFERTIME erfasst sind (Patrick
// 3. Dezember 2026: „es müssen auch benutzer, welche keinen hofertool benutzer haben, aber
// im hofertime erfasst sind, ausgewählt werden können“); ohne Gerätekonten und Dienst.
let personenCache = null;
export async function personenLaden() {
  if (personenCache) return personenCache;
  try {
    const r = await alt.zeitlimit(alt.db.from("profiles").select("id, full_name, email, initialen, is_active, role, andere_nutzer, nur_zeit"), 10000, "Personen");
    personenCache = (r.data || []).filter((u) => u.is_active !== false && !u.andere_nutzer && u.role !== "dienst" && u.role !== "planwand")
      .map((u) => ({ id: u.id, k: String(u.initialen || "").trim().toUpperCase(), name: alt.personName(u, "") }))
      .filter((u) => u.name).sort((x, y) => x.name.localeCompare(y.name));
  } catch (_) { personenCache = []; }
  return personenCache;
}
const personText = (u) => (u.k ? u.k + " · " : "") + u.name;

// Auswahl der Person; ohne Liste (z. B. Externe) ein freies Feld für den Namen
export function PersonWahl({ wert, setzen }) {
  const [liste, setListe] = useState(personenCache);
  useEffect(() => { if (!liste) personenLaden().then(setListe); }, []);
  if (liste && !liste.length) {
    return <input className="rkm-person" data-rkm-person="" placeholder="Name" value={wert} onChange={(e) => setzen(e.target.value)} />;
  }
  return (
    <select className="rkm-person" data-rkm-person="" value={wert} onChange={(e) => setzen(e.target.value)}>
      <option value="">– Person wählen –</option>
      {(liste || []).map((u) => <option key={u.id} value={personText(u)}>{personText(u)}</option>)}
    </select>
  );
}

// Bekannte Hinweise je Auftrag „zur Kenntnis“ (ohne Person), gemerkt auf dem Gerät
function bekanntKey(j) { return "hofer.rkm.ok." + j.id; }
function bekanntOk(j) { try { return !!localStorage.getItem(bekanntKey(j)); } catch (f) { return false; } }

// Pad Mode: blinkender Kasten beim Einrichten (Patrick 3. Dezember 2026: „die punkte welche
// zum ersten mal behandelt werden, sollen explizit einzeln abgehakt werden müssen mit auswahl
// des benutzers. die liste vorangegangener punkte oder punkte die jetzt schon stehen … soll
// einfach gesamthaft mit einem klick zur kenntnis bestätigt werden, ohne benutzer auswahl“)
export function PadRkBlinken({ d, j, neu }) {
  const [laeuft, setLaeuft] = useState(false);
  const [haken, setHaken] = useState({});
  const [person, setPerson] = useState("");
  const [bekanntDa, setBekanntDa] = useState(0);
  const ruesten = !!j && j.plan_status === "ruesten";
  // Neue Massnahmen: beim Einrichten, und solange nicht bestätigt auch beim Laufen
  const neue = d && j && (ruesten || j.plan_status === "laeuft") ? faellig(d, "einrichten") : [];
  // Schon bekannte Fertigungshinweise: bei jedem Einrichten als Liste
  // Alle schon bestehenden Vorschriften des Artikels (auch aus dem Gewatec), Prüfpunkte aus
  // Reklamationen aber erst ab Erstteilprüfung (Patrick 3. Dezember 2026: „für alle schon
  // bestehenden artikelinformationen sollen jetzt schon die hinweise kommen, als liste gesamt“)
  // Nur Fertigung: Verpackung, Lieferung und reine Kontrollpunkte gehören nicht an die Maschine
  // (Patrick 3. Dezember 2026: „im padmode an der maschine müssen hinweise zur verpackung und
  // hinweise nur für die kontrolle nicht kommen“)
  const bekannt = d && ruesten && !bekanntOk(j) ? d.punkte.filter((p) => !neue.includes(p) && p.bereich === "fertigung") : [];
  const zeigen = neue.length > 0 || bekannt.length > 0;
  // Penetrant: Escape schliesst weder den Kasten noch das Pad
  useEffect(() => {
    if (!zeigen) return undefined;
    const taste = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); } };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, [zeigen]);
  if (!zeigen) return null;
  const alleHaken = neue.every((p, i) => haken[i]);
  const neueOk = async () => {
    if (laeuft || !alleHaken || !String(person).trim()) return;
    setLaeuft(true);
    try {
      for (const p of neue) await schrittSpeichern(d, p, "kenntnis", true, { fa_nr: j.fa_nr || "", job_id: j.id, wer: person });
      alt.meldung("Neue Massnahmen zur Kenntnis genommen.", "gut");
      setHaken({});
    } catch (f) { alt.meldung("Nicht gespeichert: " + ((f && f.message) || f), "fehler"); }
    setLaeuft(false);
    neu();
  };
  const bekanntBestaetigen = () => {
    try { localStorage.setItem(bekanntKey(j), new Date().toISOString()); } catch (f) { /* dann nochmals */ }
    setBekanntDa((x) => x + 1);
  };
  return (
    <div className="pad-rkm-blinken" role="alertdialog" aria-modal="true" data-padrkm-blinken="" data-n={bekanntDa}>
      <div className="pad-rkm-kasten">
        <h2>⚠ Achtung beim Einrichten · {d.hoco}</h2>
        {neue.length ? <section className="pad-rkm-neu" data-padrkm-neu="">
          <p><b>Neue Vorgaben</b>, jede einzeln abhaken:</p>
          <ul className="pad-rkm-haken">{neue.map((p, i) => (
            <li key={i}><label><input type="checkbox" data-padrkm-haken={i} checked={!!haken[i]}
              onChange={(e) => setHaken({ ...haken, [i]: e.target.checked })} />
              <span>{p.text}<small> · {herkunftText(p)}</small></span></label></li>))}</ul>
          <div className="pad-rkm-wer"><span>Wer hat es gelesen?</span><PersonWahl wert={person} setzen={setPerson} /></div>
          <button className="knopf knopf--haupt pad-rkm-ok" data-padrkm-ok="" disabled={laeuft || !alleHaken || !String(person).trim()} onClick={neueOk}>
            {laeuft ? "Wird gespeichert …" : "Zur Kenntnis genommen"}</button>
        </section> : null}
        {bekannt.length ? <section className="pad-rkm-bekannt" data-padrkm-bekannt="">
          <p><b>Bekannte Hinweise zum Artikel</b></p>
          <RkListe punkte={bekannt} />
          <button className="knopf pad-rkm-ok pad-rkm-ok--alle" data-padrkm-alle="" onClick={bekanntBestaetigen}>Alle zur Kenntnis genommen</button>
        </section> : null}
      </div>
    </div>
  );
}

// Hinweise zu einem Prozessschritt (Art aus agArt in faStand.js), z. B. im Prüfprotokoll
// (Patrick 3. Dezember 2026: „es müssen bei jeder produktion alle punkte als übersicht oder
// hinweis angezeigt werden, welche im artikel zum jeweiligen prozesschritt gehören“)
export function ProzessHinweise({ hoco, art, titel }) {
  const [d] = useMassnahmen(hoco, art);
  const l = d ? punkteFuerArt(d, art) : [];
  if (!l.length) return null;
  const aktiv = l.some((p) => p.rk_id && p.status !== "wirksam");
  return (
    <div className={"rkm-hinweis hell-bleibt" + (aktiv ? " rkm-hinweis--aktiv" : "")} data-rkm-hinweis={art}>
      <b>{titel || "Zu beachten: Hinweise aus dem Artikel"}</b>
      <RkListe punkte={l} />
    </div>
  );
}

// Abmelden von „Drehen komplett“ (Auftrag an der Maschine beenden): wurde beim Einrichten dieses
// Auftrags eine neue Massnahme abgehakt, kommt die Frage nochmals, wieder einzeln mit Person
// (Patrick 3. Dezember 2026: „wenn beim einrichten der maschine ein erst zubehandelnder punkt
// abgehakt wurde, soll die frage beim abmelden vom drehen komplett nocheinmal kommen“).
// Gibt false zurück, wenn abgebrochen wurde (dann wird nicht beendet).
function DrehenFenster({ hoco, punkte, fertig }) {
  const [haken, setHaken] = useState({});
  const [person, setPerson] = useState("");
  const ok = punkte.every((p, i) => haken[i]) && !!String(person).trim();
  return (
    <div className="dialog rkm-frage" role="dialog" aria-modal="true" data-rkm-drehen="">
      <h2>Drehen komplett abmelden · {hoco}</h2>
      <p>Beim Einrichten wurden diese neuen Vorgaben zur Kenntnis genommen. Wurden sie während der ganzen Produktion beachtet? Jede einzeln abhaken.</p>
      <ul className="pad-rkm-haken">{punkte.map((p, i) => (
        <li key={i}><label><input type="checkbox" data-rkm-drehen-haken={i} checked={!!haken[i]}
          onChange={(e) => setHaken({ ...haken, [i]: e.target.checked })} />
          <span>{p.text}<small className="rkm-herkunft"> · {herkunftText(p)}</small></span></label></li>))}</ul>
      <div className="pad-rkm-wer"><span>Wer?</span><PersonWahl wert={person} setzen={setPerson} /></div>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={() => fertig(null)}>Abbrechen</button>
        <button className="knopf knopf--haupt" data-rkm-drehen-ok="" disabled={!ok} onClick={() => fertig(person)}>Bestätigen</button>
      </div>
    </div>
  );
}

export async function drehenAbmeldenFragen(j) {
  if (!j || !j.job_number) return true;
  let daten;
  try { daten = await massnahmenLaden(j.job_number); } catch (f) { return true; }
  const verlaufVon = (p) => (p.zeile && p.zeile.verlauf) || [];
  const diesesMal = (v) => (j.id && v.job_id === j.id) || (j.fa_nr && String(v.fa_nr || "") === String(j.fa_nr));
  const punkte = daten.punkte.filter((p) => p.rk_id && verlaufVon(p).some((v) => v.schritt === "kenntnis" && diesesMal(v))
    && !verlaufVon(p).some((v) => v.schritt === "drehen" && diesesMal(v)));
  if (!punkte.length) return true;
  const person = await new Promise((ok) => {
    let wert = null, zu = null;
    zu = fensterOeffnen(() => <DrehenFenster hoco={j.job_number} punkte={punkte} fertig={(w) => { wert = w; zu(); }} />, () => ok(wert));
  });
  if (!person) return false;
  for (const p of punkte) {
    try { await schrittSpeichern(daten, p, "drehen", true, { fa_nr: j.fa_nr || "", job_id: j.id, wer: person }); }
    catch (f) { alt.meldung("Nicht gespeichert: " + ((f && f.message) || f), "fehler"); }
  }
  return true;
}

// Auftragsfenster der Planwand: alle Punkte des Artikels als Liste, neu zu behandelnde markiert
// (Patrick 3. Dezember 2026: „notiz zur maschine kleiner bauen, und dafür die punkte aus den
// artikeln anzeigen, als liste. die erst zu behandelnden punkte sollen hervorgehoben sein“)
export function AuftragHinweise({ hoco }) {
  const [d] = useMassnahmen(hoco, "");
  // Material Infos nur hier, auch für Externe (Patrick 3. Dezember 2026: „Zurbrügg, ja“)
  const material = d ? d.material || [] : [];
  if (!d || (!d.punkte.length && !material.length)) return null;
  // Patrick 3. Dezember 2026: „kategorisiere die angaben in neue vorgaben und schon bekannte
  // vorgaben. nenne es nicht vorschriften, sondern hinweise aus dem artikel“
  const neu = d.punkte.filter((p) => p.rk_id && p.status !== "wirksam");
  const bekannt = d.punkte.filter((p) => !neu.includes(p));
  return (
    <div className={"rkm-hinweis auf-rkm" + (neu.length ? " rkm-hinweis--aktiv" : "")} data-auf-rkm="">
      <b>Hinweise aus dem Artikel</b>
      {neu.length ? <div className="auf-rkm__teil" data-auf-rkm-neu=""><b className="auf-rkm__titel auf-rkm__titel--neu">Neue Vorgaben</b>
        <RkListe punkte={neu} /></div> : null}
      {bekannt.length ? <div className="auf-rkm__teil" data-auf-rkm-bekannt=""><b className="auf-rkm__titel">Schon bekannte Vorgaben</b>
        <RkListe punkte={bekannt} /></div> : null}
      {material.length ? <div className="auf-rkm__teil" data-auf-rkm-material=""><b className="auf-rkm__titel">Material Infos</b>
        <ul className="auf-rkm__material">{material.map((t, i) => <li key={i}>{t}</li>)}</ul></div> : null}
    </div>
  );
}
