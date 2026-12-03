// =================================================================
//  MASSNAHMEN AUS REKLAMATIONEN IN DER PRODUKTION (seit 1.1045.0)
//  Patrick 3. Dezember 2026: „Wenn eine reklamation erstellt wird und aus
//  D5 punkte definiert werden, sollen diese in den artikel einfliessen.
//  wenn dieser artikel das nächste mal hergestellt wird über einen Fa, dann
//  soll beim jeweiligen arbeitsgang z.B. maschine einrichten dieser Punkt
//  als zu beachten erscheinen … so lange penetrant blinken, bis man auf zur
//  kenntnis genommen klickt. bei der erstteilprüfung muss dann die frage
//  kommen, ob der fehler behoben ist. bei der endkontrolle muss nocheinmal
//  gefragt werden, ob die massnahme über die gesamtmenge wirksam war. somit
//  ist der fall in sich abgeschlossen. bei der nächsten produktion wird er
//  nur noch aufgelistet“ und „eine massnahme, welche nur die kontrolle
//  betrifft, kommt erst ab erstteilprüfung zur bearbeitung“.
//
//  Die Punkte selbst stehen in den Vorschriften des Artikels
//  (daten.vorschriften.punkte[bereich], src/seiten/erp/vorschriftenRk.js).
//  Der Stand je Massnahme liegt in rk_massnahmen (sql/rk-massnahmen.sql):
//    offen → kenntnis (Einrichten, nur Fertigung) → behoben (Erstteil)
//          → wirksam (Endkontrolle, abgeschlossen)
//  „Nein“ bei der Endkontrolle setzt die Massnahme wieder auf offen, sie
//  kommt beim nächsten FA wieder zur Bearbeitung.
//  Ohne die Tabelle zeigt die App die Punkte trotzdem; „zur Kenntnis“
//  merkt sich dann nur das Gerät.
// =================================================================
import { alt } from "../bruecke.jsx";

export const BEREICH_NAME = { fertigung: "Fertigung", pruef: "Prüfung", verpackung: "Verpackung", liefer: "Lieferung" };
export const STATUS = {
  offen: { text: "offen", klasse: "rkm-st--offen" },
  kenntnis: { text: "zur Kenntnis genommen", klasse: "rkm-st--kenntnis" },
  behoben: { text: "Fehler behoben", klasse: "rkm-st--behoben" },
  wirksam: { text: "wirksam, abgeschlossen", klasse: "rkm-st--wirksam" },
};
const BEREICHE = ["fertigung", "pruef", "verpackung", "liefer"];
const TABELLE = "rk_massnahmen";

export const tabelleFehlt = (e) =>
  /rk_massnahmen|does not exist|schema cache|PGRST205|PGRST202/i.test(String((e && (e.message || e.code)) || e || ""));

// Mehrere Einträge mit derselben HOCO Nr. (z. B. Index A und B, 1.1050.1): massgebend ist der
// aktuelle Artikel, also aktiv, dann höchster Index, dann zuletzt geändert. Vorher nahm die App
// einfach den ersten Treffer, darum zeigte das Auftragsfenster Hinweise aus einem anderen Eintrag
// als das ERP (1.1053.1, Patrick 3. Dezember 2026: „obwohl ich die reklamation gelöscht habe,
// steht das drinn ???? im artikel ist es weg“).
export function aktuellerArtikel(zeilen) {
  const l = (zeilen || []).filter(Boolean);
  if (l.length < 2) return l[0] || null;
  const rang = (a) => [a.aktiv === false ? 0 : 1, String(a.idx || ""), String(a.geaendert_am || "")];
  return l.slice().sort((x, y) => {
    const a = rang(x), b = rang(y);
    if (a[0] !== b[0]) return b[0] - a[0];
    if (a[1].length !== b[1].length) return b[1].length - a[1].length;
    if (a[1] !== b[1]) return a[1] < b[1] ? 1 : -1;
    return a[2] < b[2] ? 1 : a[2] > b[2] ? -1 : 0;
  })[0];
}

// VON HAND ERGÄNZTE VORGABEN (seit 1.1058.0, Patrick 3. Dezember 2026: „Was machst du wenn punkte
// in den vorschriften dazu kommen, welche nicht aus den reklamationen kommen, sondern direkt im artikel
// zugefügt werden? Behandelst du sie auch als erst zubehandelnde?“ … „Ja, mach das“).
// Ein Punkt, der im ERP-Artikel neu eingetragen wird, bekommt statt einer Reklamation die Herkunft
// rk_id = "hand:<Kennung>" mit hand_von und hand_am. So läuft er durch dieselbe Verfolgung
// (offen → zur Kenntnis → behoben → wirksam). Bestehende Punkte (z. B. aus der Gewatec-Übernahme)
// haben keine Herkunft und bleiben ohne Verfolgung, ebenso Material Infos.
export const HAND = "hand:";
export const istHand = (p) => String((p && p.rk_id) || "").startsWith(HAND);
export const HAND_NR = "von Hand";
export const neueHandKennung = () => HAND + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Herkunft eines Punkts für die Anzeige: „Reklamation RK-…“ oder „von Hand (Name, 3.12.2026)“
export function herkunftText(p) {
  if (!p) return "";
  if (istHand(p)) {
    const zusatz = [p.hand_von || "", p.hand_am ? new Date(p.hand_am).toLocaleDateString("de-CH") : ""].filter(Boolean).join(", ");
    return "im Artikel ergänzt" + (zusatz ? " (" + zusatz + ")" : "");
  }
  return "Reklamation " + (p.rk_nr || "");
}

const schluessel = (rk, text) => String(rk || "") + "|" + String(text || "").trim();

// Punkte der Vorschriften (gleich wie vsPunkteMitHerkunft in faDaten.js, hier ohne ERP-Abhängigkeit)
function punkteAus(vs) {
  const raus = [];
  for (const k of BEREICHE) {
    const l = vs && vs.punkte && Array.isArray(vs.punkte[k]) ? vs.punkte[k] : null;
    const liste = l
      ? l.map((p) => (typeof p === "string" ? { text: p } : { ...p, text: String((p && p.text) || "") }))
      : String((vs && vs[k]) || "").split("\n").map((text) => ({ text }));
    for (const p of liste) {
      const text = String(p.text || "").trim();
      if (text) raus.push({ bereich: k, text, rk_id: p.rk_id || "", rk_nr: p.rk_nr || "", hand_von: p.hand_von || "", hand_am: p.hand_am || "" });
    }
  }
  return raus;
}

// Ohne Tabelle: „zur Kenntnis“ je Gerät
const lokal = (hoco) => { try { return JSON.parse(localStorage.getItem("hofer.rkm." + hoco) || "{}"); } catch (f) { return {}; } };
const lokalMerken = (hoco, x) => { try { localStorage.setItem("hofer.rkm." + hoco, JSON.stringify(x)); } catch (f) { /* egal */ } };

// Vorschriften und Stand einer HOCO Nr.
// Gibt { punkte: [{ bereich, text, rk_id, rk_nr, zeile, status }], ohneTabelle } zurück.
export async function massnahmenLaden(hoco) {
  const nr = String(hoco || "").trim();
  if (!nr) return { punkte: [], ohneTabelle: false };
  let vs = null;
  // Zuerst über die Funktion (Pad und Externe dürfen das ERP nicht lesen) …
  try {
    const r = await alt.zeitlimit(alt.db.rpc("artikel_vorschriften", { p_hoco: nr }), 8000, "Vorschriften");
    if (!r.error && r.data && typeof r.data === "object") vs = r.data;
  } catch (f) { /* dann direkt */ }
  // … sonst direkt (mit ERP-Recht, oder solange das SQL fehlt)
  if (!vs) {
    try {
      const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id, nr, idx, aktiv, geaendert_am, daten").eq("art", "hofer").eq("nr", nr), 8000, "Artikel");
      const a = !r.error && aktuellerArtikel(r.data);
      vs = (a && a.daten && a.daten.vorschriften) || null;
    } catch (f) { /* keine Vorschriften */ }
  }
  const punkte = punkteAus(vs || {});
  let zeilen = [], ohneTabelle = false;
  if (punkte.some((p) => p.rk_id)) {
    try {
      const r = await alt.zeitlimit(alt.db.from(TABELLE).select("*").eq("hoco_nr", nr), 8000, "Massnahmen");
      if (r.error) { if (tabelleFehlt(r.error)) ohneTabelle = true; else throw r.error; }
      else zeilen = r.data || [];
    } catch (f) { if (tabelleFehlt(f)) ohneTabelle = true; }
  }
  const je = new Map(zeilen.map((z) => [schluessel(z.rk_id, z.text), z]));
  const lok = ohneTabelle ? lokal(nr) : {};
  for (const p of punkte) {
    if (!p.rk_id) continue;
    const z = je.get(schluessel(p.rk_id, p.text)) || null;
    p.zeile = z;
    p.status = z ? z.status || "offen" : (lok[schluessel(p.rk_id, p.text)] || "offen");
  }
  // Material Infos (1.1056.0): eigene Liste, nur fürs Auftragsfenster der Planwand
  const material = vs && vs.punkte && Array.isArray(vs.punkte.material)
    ? vs.punkte.material.map((p) => String((typeof p === "string" ? p : p && p.text) || "").trim()).filter(Boolean)
    : String((vs && vs.material) || "").split("\n").map((t) => t.trim()).filter(Boolean);
  return { hoco: nr, punkte, material, ohneTabelle };
}

// Hat der Punkt in diesem FA den Schritt schon beantwortet?
const schonBeantwortet = (p, schritt, fa) => !!fa && ((p.zeile && p.zeile.verlauf) || [])
  .some((v) => v.schritt === schritt && String(v.fa_nr || "") === String(fa));

// Welche Massnahmen sind in diesem Schritt zu bearbeiten?
//  einrichten  Fertigung, noch nicht zur Kenntnis genommen
//  erstteil    Fertigung und Prüfung, noch nicht behoben (Prüfung beginnt erst hier)
//  end         alle noch nicht wirksamen
export function faellig(daten, schritt, fa) {
  const l = ((daten && daten.punkte) || []).filter((p) => p.rk_id && p.status !== "wirksam");
  if (schritt === "einrichten") return l.filter((p) => p.bereich === "fertigung" && p.status === "offen");
  if (schritt === "erstteil") return l.filter((p) => (p.bereich === "fertigung" || p.bereich === "pruef")
    && (p.status === "offen" || p.status === "kenntnis") && !schonBeantwortet(p, "erstteil", fa));
  if (schritt === "end") return l.filter((p) => !schonBeantwortet(p, "end", fa));
  return [];
}

// Welche Punkte des Artikels gehören zu einem Arbeitsgang (Art aus agArt in faStand.js)?
export function punkteFuerArt(daten, art) {
  const l = (daten && daten.punkte) || [];
  if (art === "einrichten" || art === "drehen") return l.filter((p) => p.bereich === "fertigung");
  if (art === "erstteil") return l.filter((p) => p.bereich === "pruef" || (p.bereich === "fertigung" && p.rk_id && p.status !== "wirksam"));
  if (art === "zwischen" || art === "end") return l.filter((p) => p.bereich === "pruef" || (p.rk_id && p.status !== "wirksam"));
  if (art === "versand") return l.filter((p) => p.bereich === "verpackung" || p.bereich === "liefer");
  return [];
}

// Neuer Stand nach einer Antwort
function neuerStatus(alt0, schritt, ja) {
  if (schritt === "kenntnis") return alt0 === "offen" ? "kenntnis" : alt0;
  if (schritt === "drehen") return alt0;
  if (schritt === "erstteil") return ja ? "behoben" : (alt0 === "offen" ? "kenntnis" : alt0);
  if (schritt === "end") return ja ? "wirksam" : "offen";
  return alt0;
}

// Schritt für einen Punkt speichern. ctx: { fa_nr, job_id, bemerkung }
export async function schrittSpeichern(daten, p, schritt, ja, ctx) {
  const c = ctx || {};
  const status = neuerStatus(p.status || "offen", schritt, ja);
  const eintrag = { schritt, ja: ja !== false, fa_nr: c.fa_nr || "", job_id: c.job_id || null,
    wer: c.wer || (alt.meinName && alt.meinName()) || "", am: new Date().toISOString() };
  if (c.bemerkung) eintrag.bemerkung = c.bemerkung;
  if (daten.ohneTabelle) {
    const lok = lokal(daten.hoco);
    lok[schluessel(p.rk_id, p.text)] = status;
    lokalMerken(daten.hoco, lok);
    p.status = status;
    return p;
  }
  const verlauf = [...((p.zeile && p.zeile.verlauf) || []), eintrag];
  let r;
  if (p.zeile && p.zeile.id) {
    r = await alt.zeitlimit(alt.db.from(TABELLE).update({ status, verlauf }).eq("id", p.zeile.id).select(), 8000, "Massnahme");
  } else {
    r = await alt.zeitlimit(alt.db.from(TABELLE).insert({ hoco_nr: daten.hoco, rk_id: p.rk_id, rk_nr: istHand(p) ? HAND_NR : p.rk_nr || null,
      bereich: p.bereich, text: p.text, status, verlauf }).select(), 8000, "Massnahme");
  }
  if (r.error) {
    if (tabelleFehlt(r.error)) { daten.ohneTabelle = true; return schrittSpeichern(daten, p, schritt, ja, ctx); }
    throw r.error;
  }
  p.zeile = (r.data && r.data[0]) || { ...(p.zeile || {}), status, verlauf };
  p.status = status;
  return p;
}

// Neue Massnahmen einer Reklamation anlegen (beim Speichern mit HOCO Nr.).
// Bestehende behalten ihren Stand; noch offene, die es nicht mehr gibt, fallen weg.
export async function massnahmenAbgleichen(hoco, rk, neu) {
  if (!hoco || !rk || !rk.id) return;
  try {
    const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, text, status").eq("hoco_nr", hoco).eq("rk_id", String(rk.id)), 8000, "Massnahmen");
    if (r.error) { if (tabelleFehlt(r.error)) return; throw r.error; }
    const da = new Map((r.data || []).map((z) => [String(z.text).trim(), z]));
    const texte = new Set(neu.map((p) => String(p.text).trim()));
    const dazu = neu.filter((p) => !da.has(String(p.text).trim()))
      .map((p) => ({ hoco_nr: hoco, rk_id: String(rk.id), rk_nr: rk.nr || null, bereich: p.bereich, text: String(p.text).trim(), status: "offen", verlauf: [] }));
    if (dazu.length) {
      const i = await alt.zeitlimit(alt.db.from(TABELLE).insert(dazu), 8000, "Massnahmen");
      if (i.error) throw i.error;
    }
    for (const z of r.data || []) {
      if (!texte.has(String(z.text).trim()) && z.status === "offen") await alt.db.from(TABELLE).delete().eq("id", z.id);
    }
  } catch (f) { alt.fehlerMerken && alt.fehlerMerken("Massnahmen abgleichen", String((f && f.message) || f)); }
}

// Von Hand ergänzte Punkte eines Artikels abgleichen (beim Speichern im ERP-Artikel):
// neue offen anlegen, damit sie auch im QMS (KVP) stehen; gelöschte oder geänderte fallen weg,
// ausser sie sind schon abgeschlossen (wirksam bleibt als Nachweis).
// punkte: [{ bereich, text, rk_id }] nur mit Herkunft „hand:“; vorher: Kennungen, die der Artikel vor
// dem Speichern hatte. Nur diese dürfen wegfallen, damit ein älterer Index derselben HOCO Nr. nicht
// die Vorgaben des aktuellen löscht.
export async function handAbgleichen(hoco, punkte, vorher) {
  const darfWeg = new Set(vorher || []);
  const nr = String(hoco || "").trim();
  if (!nr) return;
  try {
    const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, rk_id, text, status").eq("hoco_nr", nr).like("rk_id", HAND + "%"), 8000, "Massnahmen");
    if (r.error) { if (tabelleFehlt(r.error)) return; throw r.error; }
    const da = new Map((r.data || []).filter((z) => istHand(z)).map((z) => [schluessel(z.rk_id, z.text), z]));
    const soll = new Set(punkte.map((p) => schluessel(p.rk_id, p.text)));
    const dazu = punkte.filter((p) => !da.has(schluessel(p.rk_id, p.text)))
      .map((p) => ({ hoco_nr: nr, rk_id: p.rk_id, rk_nr: HAND_NR, bereich: p.bereich, text: String(p.text).trim(), status: "offen", verlauf: [] }));
    if (dazu.length) {
      const i = await alt.zeitlimit(alt.db.from(TABELLE).insert(dazu), 8000, "Massnahmen");
      if (i.error) throw i.error;
    }
    for (const [k, z] of da) {
      if (!soll.has(k) && darfWeg.has(z.rk_id) && z.status !== "wirksam") await alt.db.from(TABELLE).delete().eq("id", z.id);
    }
  } catch (f) { alt.fehlerMerken && alt.fehlerMerken("Massnahmen abgleichen (von Hand)", String((f && f.message) || f)); }
}

// Alle Massnahmen fürs QMS (KVP)
export async function alleMassnahmen() {
  const r = await alt.zeitlimit(alt.db.from(TABELLE).select("*").order("erstellt_am", { ascending: false }).limit(1000), 10000, "Massnahmen");
  if (r.error) throw r.error;
  return r.data || [];
}
