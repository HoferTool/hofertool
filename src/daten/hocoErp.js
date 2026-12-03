// =================================================================
//  HOCO NR. UND ERP-ARTIKEL GLEICH HALTEN (seit 1.1050.0, Wunsch Patrick
//  3. Dezember 2026: „ist das seit wir das erp eingeführt haben
//  harmonisiert, oder läuft das komplett separat?“, dann Variante A).
//
//  Vier Angaben stehen auf beiden Seiten: Artikel, Zeichnungs-Nr., Index
//  und Material. Der ERP-Artikel (erp_artikel, art „hofer“) ist führend,
//  hoco_parts wird nachgeführt, weil Einrichtblatt, Prüfbericht, Lager und
//  Pad weiter dort lesen. Alles andere (Länge, Maschinentypen, Stückzeit
//  je Typ, Zeichnung als PDF) gibt es nur in hoco_parts und bleibt dort.
//
//  Die Datenbank hält beide Seiten mit sql/hoco-erp-gleich.sql selbst
//  gleich. Ohne das SQL führt die App die Änderungen aus dem Fenster
//  HOCO Nr. und aus dem ERP-Artikel selbst nach (gleiche Werte werden
//  übersprungen, darum schadet es mit dem SQL nicht).
// =================================================================
import { alt } from "../bruecke.jsx";
import { schreibenPruefen } from "./erpRechte.js";
import { materialTeilGeaendert, massLesen } from "./material.js";

// [Spalte in hoco_parts, Name in der App]
export const GLEICHE_FELDER = [
  ["bezeichnung", "Artikel"],
  ["zeichnungs_nr", "Zeichnung"],
  ["index_nr", "Index"],
  ["material", "Material"],
];
export const feldName = (f) => (GLEICHE_FELDER.find((x) => x[0] === f) || [f, f])[1];

// Leerzeichen am Rand und doppelte zählen nicht als Abweichung
export const gleichText = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

// Wert eines ERP-Artikels für ein Feld von hoco_parts. Beim Material gilt
// das verknüpfte Rohmaterial (seine Nr. ist der Text aus hoco_parts, so
// wurde es übernommen), sonst der freie Text daten.material.
export function erpWert(a, feld, roh) {
  if (!a) return "";
  if (feld === "bezeichnung") return a.bezeichnung || "";
  if (feld === "zeichnungs_nr") return a.zeichnung || "";
  if (feld === "index_nr") return a.idx || "";
  if (feld === "material") return (roh && roh.nr) || ((a.daten || {}).material) || "";
  return "";
}

// Abweichungen zwischen hoco_parts (teile) und den Hofer-Artikeln des ERP.
// art: „beide“ (verschieden), „nur_hoco“ (ERP leer), „nur_erp“ (HoferTool leer)
export function abweichungen(teile, artikel) {
  const jeNr = new Map((teile || []).map((t) => [t.hoco_nr, t]));
  const rohMap = new Map((artikel || []).filter((a) => a.art === "rohmaterial").map((a) => [a.id, a]));
  const liste = [];
  // Steht eine HOCO Nr. im ERP mehrfach (alter Stand: ein Artikel je Index),
  // lässt sie sich nicht abgleichen: ein neuer Index stösst an den anderen
  // Artikel (Patrick 3. Dezember 2026: „du hast die artikel als hoco nr
  // mehrfach geführt“). Die kommen in liste.mehrfach statt in die Liste.
  const anzahl = new Map();
  (artikel || []).filter((a) => a.art === "hofer").forEach((a) => anzahl.set(a.nr, (anzahl.get(a.nr) || 0) + 1));
  liste.mehrfach = [...anzahl].filter(([, n]) => n > 1).map(([nr, n]) => ({ nr, n,
    indexe: (artikel || []).filter((a) => a.art === "hofer" && a.nr === nr).map((a) => a.idx || "–") })).sort((x, y) => x.nr.localeCompare(y.nr));
  (artikel || []).filter((a) => a.art === "hofer").forEach((a) => {
    const t = jeNr.get(a.nr);
    if (!t || anzahl.get(a.nr) > 1) return;
    const roh = rohMap.get((a.daten || {}).rohmaterial_id);
    GLEICHE_FELDER.forEach(([feld]) => {
      const h = gleichText(t[feld]);
      const e = gleichText(erpWert(a, feld, roh));
      if (h === e) return;
      liste.push({ nr: a.nr, feld, hoco: h, erp: e, artikel_id: a.id,
        art: !e ? "nur_hoco" : !h ? "nur_erp" : "beide" });
    });
  });
  const mehrfach = liste.mehrfach;
  const sortiert = liste.sort((x, y) => x.nr.localeCompare(y.nr) || x.feld.localeCompare(y.feld));
  sortiert.mehrfach = mehrfach;
  return sortiert;
}

// hoco_parts ganz lesen (nur die gemeinsamen Spalten), seitenweise
export async function hocoTeileLesen() {
  const alle = [];
  for (let ab = 0; ab < 100000; ab += 1000) {
    const r = await alt.zeitlimit(alt.db.from("hoco_parts").select("hoco_nr, bezeichnung, zeichnungs_nr, index_nr, material, teil_laenge_mm")
      .order("hoco_nr").range(ab, ab + 999), 15000, "HOCO Nr. lesen");
    if (r.error) throw r.error;
    alle.push(...(r.data || []));
    if ((r.data || []).length < 1000) break;
  }
  return alle;
}

// ---------- HoferTool → ERP ----------

// Rohmaterial-Artikel mit genau diesem Text als Nr., sonst null
async function rohmaterialZu(text) {
  const t = gleichText(text);
  if (!t) return null;
  const r = await alt.db.from("erp_artikel").select("id, nr").eq("art", "rohmaterial").eq("nr", t).limit(1);
  return (!r.error && (r.data || [])[0]) || null;
}

// Neue Werte für den ERP-Artikel aus einer Angabe von hoco_parts.
// Gibt null, wenn schon alles gleich ist.
export async function erpAenderung(a, feld, wert) {
  const neu = gleichText(wert);
  const daten = { ...((a && a.daten) || {}) };
  if (feld === "bezeichnung") return gleichText(a.bezeichnung) === neu ? null : { bezeichnung: neu || null };
  if (feld === "zeichnungs_nr") return gleichText(a.zeichnung) === neu ? null : { zeichnung: neu || null };
  if (feld === "index_nr") {
    if (gleichText(a.idx) === neu) return null;
    // Wie „Neuer Index“ im ERP: der alte kommt in den Verlauf
    if (gleichText(a.idx)) daten.indexe = [...(daten.indexe || []),
      { idx: a.idx, bis: new Date().toISOString().slice(0, 10), notiz: "aus HOCO Nr." }];
    return { idx: neu, daten };
  }
  if (feld === "material") {
    const roh = await rohmaterialZu(neu);
    const jetzt = daten.rohmaterial_id ? await alt.db.from("erp_artikel").select("nr").eq("id", daten.rohmaterial_id).maybeSingle() : null;
    const alt0 = gleichText((jetzt && jetzt.data && jetzt.data.nr) || daten.material);
    if (alt0 === neu) return null;
    daten.material = neu;
    daten.rohmaterial_id = roh ? roh.id : null;
    return { daten };
  }
  return null;
}

// Nach einer Änderung im Fenster HOCO Nr.: denselben Wert in den
// ERP-Artikel schreiben. Still, wenn es keinen Artikel gibt oder die
// Person im ERP nicht schreiben darf (dann macht es das SQL).
// Gibt true, wenn der ERP-Artikel geändert wurde.
export async function hocoNachErp(nr, feld, wert) {
  try {
    if (!GLEICHE_FELDER.some((x) => x[0] === feld)) return false;
    const r = await alt.db.from("erp_artikel").select("*").eq("art", "hofer").eq("nr", nr).limit(1);
    const a = !r.error && (r.data || [])[0];
    if (!a) return false;
    const werte = await erpAenderung(a, feld, wert);
    if (!werte) return false;
    await schreibenPruefen(["artikel", "stamm"]);
    const u = await alt.db.from("erp_artikel").update({ ...werte, geaendert_am: new Date().toISOString() }).eq("id", a.id);
    if (u.error) throw u.error;
    return true;
  } catch (f) { return false; }
}

// ---------- ERP → HoferTool ----------

// Nach dem Speichern eines Hofer-Artikels im ERP: die vier Angaben nach
// hoco_parts. Leere ERP-Werte überschreiben nichts (Patrick 3. Dezember
// 2026: im ERP fehlen evtl. Angaben). Nur Angaben, die sich am ERP-Artikel
// gegenüber „vorher“ geändert haben (ohne vorher: alle), sonst schriebe jedes
// Speichern, etwa eines Preises, alte Unterschiede drüber, bevor sie in der
// Abweichungsliste entschieden sind. Gibt die geänderten Felder zurück.
export async function erpNachHoco(a, vorher) {
  if (!a || a.art !== "hofer" || !a.nr) return [];
  try {
    const r = await alt.db.from("hoco_parts").select("hoco_nr, bezeichnung, zeichnungs_nr, index_nr, material").eq("hoco_nr", a.nr).maybeSingle();
    if (r.error) return [];
    const t = r.data;
    const rohVon = async (x) => {
      const id = ((x && x.daten) || {}).rohmaterial_id;
      if (!id) return null;
      const q = await alt.db.from("erp_artikel").select("nr").eq("id", id).maybeSingle();
      return (q && q.data) || null;
    };
    const rohZeile = await rohVon(a);
    const rohVorher = vorher ? await rohVon(vorher) : null;
    const werte = {};
    GLEICHE_FELDER.forEach(([feld]) => {
      const e = gleichText(erpWert(a, feld, rohZeile));
      if (vorher && e === gleichText(erpWert(vorher, feld, rohVorher))) return;
      if (e && e !== gleichText(t && t[feld])) werte[feld] = e;
    });
    const felder = Object.keys(werte);
    if (!felder.length) return [];
    const u = t
      ? await alt.db.from("hoco_parts").update(werte).eq("hoco_nr", a.nr)
      : await alt.db.from("hoco_parts").insert({ hoco_nr: a.nr, ...werte });
    if (u.error) return [];
    if (t) alt.merkeSchritt("HOCO Nr. " + a.nr + " aus ERP",
      [alt.rueckSetz("hoco_parts", Object.fromEntries(felder.map((f) => [f, t[f] ?? null])), { hoco_nr: a.nr })]);
    if (werte.material) materialTeilGeaendert(a.nr, { material: werte.material }).catch(() => null);
    return felder;
  } catch (f) { return []; }
}

// Eine Abweichung auflösen: welche Seite gilt („erp“ oder „hoco“).
// Für die Abweichungsliste, mit Rückgängig-Schritt.
export async function abweichungLoesen(x, gilt, schritte) {
  if (gilt === "erp") {
    const r = await alt.db.from("hoco_parts").update({ [x.feld]: x.erp || null }).eq("hoco_nr", x.nr);
    if (r.error) throw r.error;
    schritte.push(alt.rueckSetz("hoco_parts", { [x.feld]: x.hoco || null }, { hoco_nr: x.nr }));
    if (x.feld === "material") materialTeilGeaendert(x.nr, { material: x.erp || null }).catch(() => null);
    return;
  }
  const r0 = await alt.db.from("erp_artikel").select("*").eq("id", x.artikel_id).maybeSingle();
  if (r0.error) throw r0.error;
  const a = r0.data;
  if (!a) throw new Error("ERP-Artikel " + x.nr + " nicht gefunden.");
  const werte = await erpAenderung(a, x.feld, x.hoco);
  if (!werte) return;
  const u = await alt.db.from("erp_artikel").update({ ...werte, geaendert_am: new Date().toISOString() }).eq("id", a.id);
  if (u.error) throw u.error;
  schritte.push(alt.rueckSetz("erp_artikel", Object.fromEntries(Object.keys(werte).map((k) => [k, a[k] ?? null])), { id: a.id }));
}

// ERP-Artikel aus einer HOCO Nr. anlegen (Knopf „Im ERP anlegen“)
export async function erpArtikelAnlegen(t) {
  await schreibenPruefen(["artikel", "stamm"]);
  const roh = await rohmaterialZu(t.material);
  const zeile = { art: "hofer", nr: t.hoco_nr, idx: gleichText(t.index_nr), bezeichnung: gleichText(t.bezeichnung) || null,
    zeichnung: gleichText(t.zeichnungs_nr) || null, einheit: "Stk", aktiv: true,
    daten: { material: gleichText(t.material), rohmaterial_id: roh ? roh.id : null } };
  const r = await alt.zeitlimit(alt.db.from("erp_artikel").insert(zeile).select("*").single(), 10000, "ERP-Artikel anlegen");
  if (r.error) throw r.error;
  alt.merkeSchritt("ERP-Artikel " + t.hoco_nr + " anlegen", alt.rueckWeg("erp_artikel", { id: r.data.id }));
  return r.data;
}

// ---------- Länge aus dem Text des ERP-Artikels ----------
// Patrick 3. Dezember 2026: „dann müsste ich ja alles von hand nachpflegen.
// kannst du sie nicht aus dem artikelbeschrieb holen?“ Gelesen wie im
// Einrichtblatt („Ø19.5 x 8.83“, „L=8.83“) aus Bezeichnung und Text.
export function laengeAusErp(a) {
  if (!a) return null;
  for (const t of [a.bezeichnung, (a.daten || {}).text]) {
    const m = massLesen(t);
    if (m && m.laenge) return m;
  }
  return null;
}

// HOCO Nr. ohne Länge, deren ERP-Artikel eine im Text hat
export function laengenAusErp(teile, artikel) {
  const jeNr = new Map((artikel || []).filter((a) => a.art === "hofer").map((a) => [a.nr, a]));
  const liste = [];
  (teile || []).forEach((t) => {
    if (Number(t.teil_laenge_mm) > 0) return;
    const m = laengeAusErp(jeNr.get(t.hoco_nr));
    if (m) liste.push({ nr: t.hoco_nr, d: m.d, laenge: m.laenge, text: m.text });
  });
  return liste;
}

// Länge eintragen, nie eine vorhandene überschreiben; steht danach auf „prüfen“
export async function laengeAusErpSetzen(x) {
  const r = await alt.db.from("hoco_parts").update({ teil_d_mm: x.d, teil_laenge_mm: x.laenge, teil_mass_bestaetigt: false,
    teil_mass_quelle: ("ERP-Artikel: " + x.text).slice(0, 160) }).eq("hoco_nr", x.nr).is("teil_laenge_mm", null).select("hoco_nr");
  if (r.error) throw r.error;
  if ((r.data || []).length) materialTeilGeaendert(x.nr).catch(() => null);
  return (r.data || []).length > 0;
}
