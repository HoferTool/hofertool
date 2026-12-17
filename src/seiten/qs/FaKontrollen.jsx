// =================================================================
//  QS → PRÜFBERICHTE → FA-KONTROLLEN (seit 1.987.0, Patrick 30. November
//  2026: „Zwischen- und Endkontrolle sollen in der QS über einen Button
//  gestartet werden, wenn es in einer Liste ansteht“, „Quittierung … mit
//  Visum über den Benutzer als Auswahl, da in der QS ja als QS angemeldet
//  ist“). Zeigt die offenen Fertigungsaufträge des HOFER-ERP, deren
//  aktueller Arbeitsgang eine Zwischen- oder Endkontrolle ist (Stand aus
//  src/daten/faStand.js). „Starten“ merkt begonnen_am am Arbeitsgang,
//  „Quittieren“ erledigt_am und das gewählte Visum; danach rückt der FA in
//  den nächsten Arbeitsgang (ZA extern oder Versand/Einlagern).
// =================================================================
import { zaZuordnung, zaGehoertZu } from "../../daten/za.js";
import { massnahmenFragen } from "../../teile/RkMassnahmen.jsx";
import { teilegewichtFuerHoco } from "../../daten/teilegewicht.js";
import { useEffect, useRef, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { Betrachter } from "../../teile/Betrachter.jsx";
import { aendern } from "../../daten/erp.js";
import { faStandRechnen, faPlanwandLaden, istKontrolle, agArt } from "../../daten/faStand.js";

const datumText = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join(".") : "");

// Kürzel aller aktiven Personen für die Visum-Auswahl.
// Seit 1.1296.0 alle Leute der Werkstatt, nicht nur die mit eingetragenem Kürzel
// (Patrick 17. Dezember 2026: „bei Zwischen- und Endkontrolle sind auch WS-Mitglieder,
// die es machen, nicht Patrick oder Michel wie jetzt im Tool“): fehlt das Kürzel im
// Konto, gilt der erste Buchstabe von Vor- und Nachname (Ramona Jordi = RJ). Gerätekonten,
// Externe und der Dienst stehen nicht in der Auswahl. Gleiche Kürzel bekommen den zweiten
// Buchstaben des Nachnamens dazu, damit jedes Visum eindeutig bleibt.
export const kuerzelAusName = (name) => String(name || "").trim().split(/[\s.\-]+/).filter(Boolean)
  .map((w) => w.charAt(0).toUpperCase()).join("");
let visaCache = null;
export async function visaLaden() {
  if (visaCache) return visaCache;
  try {
    const r = await alt.zeitlimit(alt.db.from("profiles").select("id, full_name, initialen, role").eq("is_active", true).order("full_name"), 10000, "Personen");
    const vergeben = new Set();
    const roh = (r.data || []).filter((u) => !["extern", "dienst", "planwand"].includes(u.role));
    // Eingetragene Kürzel zuerst, damit sie sicher so bleiben
    const geordnet = [...roh.filter((u) => String(u.initialen || "").trim()), ...roh.filter((u) => !String(u.initialen || "").trim())];
    const aus = [];
    for (const u of geordnet) {
      let k = String(u.initialen || "").trim().toUpperCase() || kuerzelAusName(u.full_name);
      if (!k) continue;
      if (vergeben.has(k)) {
        const teile = String(u.full_name || "").trim().split(/\s+/);
        const nach = teile[teile.length - 1] || "";
        k = k + (nach.charAt(1) || "").toUpperCase();
        let i = 2;
        while (vergeben.has(k)) k = k.replace(/\d+$/, "") + i++;
      }
      vergeben.add(k);
      aus.push({ k, name: u.full_name || "", id: u.id, eigen: !!String(u.initialen || "").trim() });
    }
    visaCache = aus.sort((a, b) => a.name.localeCompare(b.name, "de"));
  } catch (_) { visaCache = []; }
  return visaCache;
}

// Alles, was es für den Stand braucht, gezielt laden (nicht das ganze ERP)
async function laden() {
  const r = await alt.zeitlimit(alt.db.from("erp_belege").select("id, nr, status, daten").eq("typ", "fertigung").eq("status", "offen"), 15000, "Fertigungsaufträge");
  if (r.error) throw r.error;
  const fas = (r.data || []).filter((b) => ((b.daten || {}).ap || []).some((x) => istKontrolle(agArt(x))));
  if (!fas.length) return [];
  const { jobJeFa } = await faPlanwandLaden(alt.db, fas.map((b) => b.nr));
  // Nur, was an der Maschine fertig ist, kann eine Kontrolle nach dem Waschen haben
  const kandidaten = fas.filter((b) => { const j = jobJeFa.get(String(b.nr)); return j && j.plan_status === "fertig"; });
  if (!kandidaten.length) return [];
  const ids = kandidaten.map((b) => b.id);
  const [posR, bewR, zaR] = await Promise.all([
    alt.db.from("erp_positionen").select("id, beleg_id, menge, artikel_id").in("beleg_id", ids),
    alt.db.from("erp_bewegungen").select("beleg_id, position_id, menge, art").in("beleg_id", ids).eq("art", "fertig"),
    alt.db.from("erp_belege").select("id, nr, status, daten").eq("typ", "bestellung").neq("status", "storniert"),
  ]);
  // Seit 1.1185.0 kann FA und Arbeitsgang auch an der Position stehen: alle Bestellungen ZA extern holen
  const za = (zaR.data || []).filter((b) => (b.daten || {}).fremdleistung);
  const zaPos = za.length ? ((await alt.db.from("erp_positionen").select("id, beleg_id, menge, daten").in("beleg_id", za.map((b) => b.id))).data || []) : [];
  const zaEin = zaPos.length ? ((await alt.db.from("erp_bewegungen").select("position_id, menge").in("position_id", zaPos.map((p) => p.id)).eq("art", "eingang")).data || []) : [];
  const aus = [];
  for (const fa of kandidaten) {
    const pos = (posR.data || []).filter((p) => p.beleg_id === fa.id);
    const menge = pos.reduce((s, p) => s + (Number(p.menge) || 0), 0);
    const eingelagert = (bewR.data || []).filter((x) => x.beleg_id === fa.id).reduce((s, x) => s + (Number(x.menge) || 0), 0);
    const zaListe = [];
    za.forEach((b) => {
      zaPos.filter((p) => p.beleg_id === b.id && zaGehoertZu(b, p, fa)).forEach((p) => zaListe.push({ ag_pos: zaZuordnung(b, p).ag_pos,
        vorab: !!b.daten.vorab, ls: !!b.daten.lieferschein_am, menge: Number(p.menge) || 0,
        eingang: zaEin.filter((x) => x.position_id === p.id).reduce((s, x) => s + (Number(x.menge) || 0), 0) }));
    });
    const job = jobJeFa.get(String(fa.nr));
    const st = faStandRechnen(fa, { job, erstteil: { freigabe: true }, za: zaListe, eingelagert, menge });
    if (st.i < 0) continue;
    // Waschen läuft, bis die Kontrolle danach gestartet wird: sie steht also schon an
    let i = st.i;
    if (st.ap[i].art === "waschen" && st.ap[i + 1] && istKontrolle(st.ap[i + 1].art)) i += 1;
    // Langläufer mit Teileinlagerung: bleibt in Drehen komplett, die Endkontrolle steht an, sobald
    // der Auftrag an der Maschine fertig ist
    if (st.ap[i].art === "drehen" && st.teil) { const e = st.ap.findIndex((x) => x.art === "end"); if (e > i) i = e; }
    if (!istKontrolle(st.ap[i].art)) continue;
    aus.push({ fa, job, i, ag: st.ap[i], menge });
  }
  return aus.sort((a, b) => String(a.fa.nr).localeCompare(String(b.fa.nr)));
}

// Arbeitsgang i frisch lesen und ändern, damit nichts Gleichzeitiges verloren geht
async function agSetzen(fa, i, werte, meldungText, still) {
  const r = await alt.db.from("erp_belege").select("daten").eq("id", fa.id).maybeSingle();
  if (r.error) throw r.error;
  const daten = (r.data && r.data.daten) || fa.daten || {};
  const ap = (daten.ap || []).map((x, j) => (j === i ? { ...x, ...werte } : x));
  await aendern("erp_belege", fa.id, { daten: { ...daten, ap } });
  if (!still) alt.meldung(meldungText, "gut");
}

// Seit 1.1171.0 (Patrick 10. Dezember 2026: „diese sollten doch bei End- und
// Zwischenkontrolle aufgelistet werden“) keine eigene Box mehr: die FA-Kontrollen
// stehen in der Spalte End- / Zwischenkontrolle von QS → Prüfberichte. Der Hook
// liefert die Liste und die Handlungen, FaKnopf den Knopf Starten/Quittieren.
export function useFaKontrollen(protokollZeigen) {
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const [n, setN] = useState(0);
  useEffect(() => {
    let weg = false;
    laden().then((l) => { if (!weg) { setListe(l); setFehler(""); } })
      .catch((e) => { if (!weg) { setListe([]); setFehler(String((e && e.message) || e)); } });
    return () => { weg = true; };
  }, [n]);
  const neu = () => setN((x) => x + 1);
  const darf = !alt.istExtern() && alt.meineRolle() !== "dienst";

  const starten = async (t) => {
    // Teilegewicht fehlt im Artikel: zuerst nachfragen (seit 1.1065.0)
    if (t.job && t.job.job_number) await teilegewichtFuerHoco(t.job.job_number, t.ag.art === "end" ? "die Endkontrolle" : "die Zwischenkontrolle");
    const beginn = { begonnen_am: new Date().toISOString(), begonnen_von: alt.meineProfilId ? alt.meineProfilId() : null };
    try {
      await agSetzen(t.fa, t.i, beginn, (t.ag.bez || "Kontrolle") + " für FA " + t.fa.nr + " gestartet.");
      neu();
    } catch (e) { alt.meldung("Nicht gestartet: " + ((e && e.message) || e), "fehler"); return; }
    // Gleich das Kontrollfenster mit Zeichnung öffnen (seit 1.1246.0)
    kontrolleOeffnen({ ...t, ag: { ...t.ag, ...beginn } });
  };
  // Seit 1.1246.0 (Patrick 14. Dezember 2026: „wenn man eine End- oder
  // Zwischenkontrolle macht, soll es ein Feld öffnen mit Zeichnung und links
  // daneben eine Spalte für Bemerkungen (falls nötig), und dann soll es dort
  // wieder quittiert werden“): Quittieren geschieht im Kontrollfenster, nicht
  // mehr in einer kleinen Rückfrage.
  // Seit 1.1296.0 (Patrick 17. Dezember 2026: „bei End- oder Zwischenkontrolle soll man immer
  // das Protokoll sehen und unten dann Visum geben können, dass man es gemacht hat“) öffnet
  // der Eintrag das Prüfprotokoll des Auftrags (Endkontrolle bzw. Zwischenkontrolle); das
  // Abschliessen dort quittiert auch den Arbeitsgang. Nur ohne Prüfmasse bleibt das
  // Fenster mit Zeichnung, Bemerkung und Visum.
  const kontrolleOeffnen = async (t) => {
    if (protokollZeigen) {
      try { if (await protokollZeigen(t)) return; }
      catch (e) { alt.meldung("Protokoll ging nicht auf: " + ((e && e.message) || e), "warn"); }
    }
    fensterZeigen(t);
  };
  const fensterZeigen = (t) => {
    const stand = { text: String(t.ag.bemerkung || ""), fertig: false };
    fensterOeffnen((zu) => <KontrolleFenster t={t} stand={stand} zu={zu} quittieren={(w) => quittieren(t, w, stand, zu)} />,
      () => {
        // Ohne Quittieren geschlossen: die angefangene Bemerkung bleibt am Arbeitsgang
        if (stand.fertig) return;
        const b = stand.text.trim();
        if (b === String(t.ag.bemerkung || "").trim()) return;
        agSetzen(t.fa, t.i, { bemerkung: b || null }, "", true).then(neu)
          .catch((e) => alt.fehlerMerken && alt.fehlerMerken("FA-Kontrolle Bemerkung", String((e && e.message) || e)));
      }, "betrachter-huelle pbk-huelle");
  };
  const quittieren = async (t, w, stand, zu) => {
    const bemerkung = String(w.bemerkung || "").trim();
    try {
      await agSetzen(t.fa, t.i, { erledigt_am: new Date().toISOString(), erledigt_von: alt.meineProfilId ? alt.meineProfilId() : null, visum: w.visum,
        bemerkung: bemerkung || null,
        begonnen_am: t.ag.begonnen_am || new Date().toISOString() }, (t.ag.bez || "Kontrolle") + " für FA " + t.fa.nr + " erledigt.");
      stand.fertig = true;
      zu();
      neu();
      // Endkontrolle: Massnahmen aus Reklamationen „über die gesamte Menge wirksam?“ (seit 1.1045.0)
      if (t.ag.art === "end" && t.job && t.job.job_number) {
        try { await massnahmenFragen(t.job.job_number, "end", { fa_nr: String(t.fa.nr || ""), job_id: t.job.id || null }); } catch (_) { /* Beiwerk */ }
      }
    } catch (e) { alt.meldung("Nicht quittiert: " + ((e && e.message) || e), "fehler"); }
  };
  // Skip auch für FA-Kontrollen (seit 1.1283.0, Patrick 17. Dezember 2026: „skip button
  // soll bei alle berichte möglich sein“): wie bei den Prüfprotokollen von Hand ohne
  // System geprüft, der Arbeitsgang gilt als erledigt mit Visum „Skip“, der FA rückt weiter.
  const skip = async (t) => {
    const was = t.ag.bez || (t.ag.art === "end" ? "Endkontrolle" : "Zwischenkontrolle");
    if (!(await alt.nachfragen({ titel: was + " überspringen?", text: was + " für FA " + t.fa.nr + (t.job && t.job.job_number ? " (" + t.job.job_number + ")" : "")
      + " wird von Hand ohne System gemacht. Im Tool wird nichts dokumentiert, der Ablauf geht weiter.", bestaetigen: "Skip" }))) return;
    try {
      const r = await alt.db.from("erp_belege").select("daten").eq("id", t.fa.id).maybeSingle();
      const vorher = (r.data && r.data.daten) || null;
      const jetzt = new Date().toISOString();
      await agSetzen(t.fa, t.i, { erledigt_am: jetzt, erledigt_von: alt.meineProfilId ? alt.meineProfilId() : null, visum: "Skip",
        bemerkung: "Übersprungen (Skip), von Hand ohne System geprüft", begonnen_am: t.ag.begonnen_am || jetzt }, was + " für FA " + t.fa.nr + " übersprungen, es geht weiter.");
      if (vorher) alt.merkeSchritt(was + " übersprungen FA " + t.fa.nr, alt.rueckSetz("erp_belege", { daten: vorher }, { id: t.fa.id }));
      neu();
    } catch (e) { alt.meldung("Nicht übersprungen: " + ((e && e.message) || e), "fehler"); }
  };
  return { liste: liste || [], fehler, starten, oeffnen: kontrolleOeffnen, skip, darf, neu };
}

// Starten oder Quittieren je nach Stand des Arbeitsgangs
export function FaKnopf({ t, fk }) {
  if (!fk.darf) return null;
  return t.ag.begonnen_am
    ? <button type="button" className="knopf knopf--klein knopf--haupt" data-pbfa-quittieren={t.fa.nr} onClick={() => fk.oeffnen(t)}>Quittieren</button>
    : <button type="button" className="knopf knopf--klein" data-pbfa-starten={t.fa.nr} onClick={() => fk.starten(t)}>Starten</button>;
}

// Seit 1.1263.0 (Patrick 16. Dezember 2026: „soll keine button dort sein,
// einfach auf balken klicken und los gehts“): der ganze Balken eines
// FA-Eintrags ist der Knopf. Noch nicht begonnen = Starten, sonst öffnet er
// das Kontrollfenster zum Quittieren. Ohne Recht bleibt er ein stiller Balken.
export function FaEintrag({ t, fk, children }) {
  if (!fk.darf) return <span className="pb-todo__eintrag pb-todo__eintrag--fa">{children}</span>;
  const gestartet = !!t.ag.begonnen_am;
  const merkmal = gestartet ? { "data-pbfa-quittieren": t.fa.nr } : { "data-pbfa-starten": t.fa.nr };
  return (
    <button type="button" className={"pb-todo__eintrag pb-todo__eintrag--fa pb-todo__eintrag--los" + (gestartet ? " pb-todo__eintrag--gestartet" : "")} {...merkmal}
      title={gestartet ? "Antippen: Kontrolle öffnen und quittieren" : "Antippen: Kontrolle starten"}
      onClick={() => (gestartet ? fk.oeffnen(t) : fk.starten(t))}>{children}</button>
  );
}

// Kurzer Text eines FA-Eintrags für die Spalte
export const faText = (t) => (t.ag.bez || "Kontrolle") + (t.menge ? " · " + alt.zahlText(t.menge) + " Stk" : "")
  + (t.ag.begonnen_am ? " · gestartet " + datumText(t.ag.begonnen_am) : " · steht an");

// Kontrollfenster: links Bemerkung, Visum und Quittieren, rechts die Zeichnung
// der HOCO Nr. im gewohnten Betrachter (Zoom, Drucken, Suche). Am Handy und
// am iPad hoch steht die Spalte oben, die Zeichnung darunter.
function KontrolleFenster({ t, stand, zu, quittieren }) {
  const hoco = (t.job && t.job.job_number) || "";
  const [adresse, setAdresse] = useState(undefined); // undefined = lädt, null = keine
  const [visa, setVisa] = useState([]);
  const [visum, setVisum] = useState("");
  const [text, setText] = useState(stand.text);
  const [laeuft, setLaeuft] = useState(false);
  const feld = useRef(null);
  useEffect(() => {
    let weg = false;
    if (!hoco) { setAdresse(null); return undefined; }
    alt.db.from("hoco_parts").select("zeichnung_url").eq("hoco_nr", hoco).maybeSingle()
      .then(({ data }) => { if (!weg) setAdresse((data && data.zeichnung_url) || null); }, () => { if (!weg) setAdresse(null); });
    return () => { weg = true; };
  }, [hoco]);
  useEffect(() => {
    visaLaden().then((v) => {
      setVisa(v);
      const ich = String((alt.meineInitialen && alt.meineInitialen()) || "").trim().toUpperCase();
      const id = alt.meineProfilId ? alt.meineProfilId() : null;
      const meins = v.find((x) => x.k === ich) || (id ? v.find((x) => x.id === id) : null);
      if (meins) setVisum((alt2) => alt2 || meins.k);
    });
  }, []);
  const tippen = (w) => { setText(w); stand.text = w; };
  const art = t.ag.art === "end" ? "Endkontrolle" : "Zwischenkontrolle";
  const titel = (t.ag.bez || art) + " · " + (hoco || "FA " + t.fa.nr);
  const los = async () => {
    if (!visum) { alt.meldung("Bitte zuerst das Visum wählen.", "warn"); return; }
    setLaeuft(true);
    try { await quittieren({ visum, bemerkung: text }); } finally { setLaeuft(false); }
  };
  const istBild = /\.(png|jpe?g|gif|webp)(\?|$)/i.test(adresse || "");
  return (
    <div className="pbk" data-pbk={t.fa.nr}>
      <aside className="pbk__seite">
        <h2 className="pbk__titel">{titel}</h2>
        <p className="pbk__info">FA {t.fa.nr}{t.menge ? " · " + alt.zahlText(t.menge) + " Stk" : ""}{t.job && t.job.maschine ? " · " + t.job.maschine : ""}</p>
        <label className="pbk__label" htmlFor="pbk-bemerkung">Bemerkungen (falls nötig)</label>
        <textarea id="pbk-bemerkung" ref={feld} className="pbk__text" data-pbk-bemerkung="" value={text}
          placeholder="z. B. was geprüft wurde, Auffälligkeiten …" onChange={(e) => tippen(e.target.value)} />
        <label className="pbk__label" htmlFor="pbk-visum">Visum</label>
        <select id="pbk-visum" className="pbk__visum" data-pbk-visum="" value={visum} onChange={(e) => setVisum(e.target.value)}>
          <option value="">– wählen –</option>
          {visa.map((v) => <option key={v.k} value={v.k}>{v.k + (v.name ? " · " + v.name : "")}</option>)}
        </select>
        <div className="pbk__knoepfe">
          <button type="button" className="knopf knopf--haupt pbk__quittieren" data-pbk-quittieren="" disabled={laeuft || !visum} onClick={los}>
            {laeuft ? "Speichert …" : "✓ Quittieren"}</button>
          <button type="button" className="knopf" data-pbk-spaeter="" onClick={zu}>Später</button>
        </div>
        <p className="klein pbk__hinweis">„Später“ schliesst das Fenster, die Bemerkung bleibt gespeichert.</p>
      </aside>
      <div className="pbk__zeichnung">
        {adresse === undefined ? <div className="pdfansicht__laden">Zeichnung wird geladen …</div>
          : adresse ? <Betrachter adresse={adresse} titel={"Zeichnung " + hoco} art={istBild ? "bild" : "pdf"} zu={zu} />
          : <div className="betrachter"><div className="betrachter__buehne"><div className="abruf-leer" data-pbk-keine=""><b>Keine Zeichnung vorhanden</b></div></div></div>}
      </div>
    </div>
  );
}

// Abschluss eines Prüfprotokolls (End- oder Zwischenkontrolle) quittiert den passenden
// offenen Arbeitsgang des Fertigungsauftrags gleich mit (seit 1.1296.0), mit dem Visum
// des Protokolls. Gibt die FA Nr. zurück oder "".
export async function faKontrolleNachProtokoll(jobId, zwischen, visum, bemerkung) {
  if (!jobId) return "";
  const l = await laden();
  const t = l.find((x) => x.job && x.job.id === jobId && x.ag.art === (zwischen ? "zwischen" : "end") && !x.ag.erledigt_am);
  if (!t) return "";
  const jetzt = new Date().toISOString();
  await agSetzen(t.fa, t.i, { erledigt_am: jetzt, erledigt_von: alt.meineProfilId ? alt.meineProfilId() : null, visum: visum || null,
    bemerkung: String(bemerkung || "").trim() || t.ag.bemerkung || null, begonnen_am: t.ag.begonnen_am || jetzt }, "", true);
  return String(t.fa.nr);
}
