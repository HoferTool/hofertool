// =================================================================
//  ARBEITSKLEIDER (seit 1.1238.0, Wunsch Patrick 14. Dezember 2026:
//  „mach bei Einstellungen einen weiteren Reiter mit Arbeitskleidern,
//  welchen jeder sieht und anpassen kann von jedem“). Vorlage war
//  Patricks Seite „Berufskleider Grössen“ (Erfassen, Übersicht, Summen,
//  Bestellnummern). Die Grössen je Person stehen nur in der Datenbank
//  (Tabelle berufskleider, sql/berufskleider.sql), nie hier.
// =================================================================
import { alt } from "../bruecke.jsx";

export const TABELLE = "berufskleider";

const HOSE = ["40", "42", "44", "46", "48", "50", "52", "54", "56", "58", "60", "62", "64"];
const SH = ["XS", "S", "M", "L", "XL", "XXL"];
const TOP = ["XS", "S", "M", "L", "XL", "XXL", "3XL", "4XL"];
const SCHUH = ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46", "47", "48"];

// Die Artikel (Nummer, Bezeichnung, Kleidungsstück, Grösse, Lieferant,
// Archiv) stehen seit 1.1242.0 in der Tabelle berufskleider_artikel
// (sql/berufskleider-artikel.sql) und werden im Unterreiter „Artikel“
// erfasst wie bei den Bestellungen (Wunsch Patrick 14. Dezember 2026:
// „Bestellnummern ersetzen mit Artikel, Erfassung wie bei Bestellungen“).
export const ARTIKEL_TABELLE = "berufskleider_artikel";

// k = Schlüssel in daten, gr = Grössenliste. Je Person und Stück:
// x = trägt dieses Stück (Häkchen), g = Grösse, a = Art (Artikelnummer
// aus berufskleider_artikel, ohne Artikel für das Stück freier Text), n = Anzahl, d = zuletzt bezogen.
// Seit 1.1239.0 nur angekreuzte Stücke (Wunsch Patrick 14. Dezember 2026:
// „nicht alle Mitarbeiter brauchen alle Kleider, ich will pro Person
// ankreuzen, wer was hat, und nur diese erscheinen dann mit Grösse, Art
// und wann zuletzt bezogen“).
export const STUECKE = [
  { k: "bund", grp: "Hosen", t: "Bundhosen Planam Norrit", gr: HOSE },
  { k: "shorts", t: "Shorts Planam Norrit", gr: SH },
  { k: "latz", t: "Latzhosen Planam", gr: HOSE },
  { k: "tshirt", grp: "Oberteile", t: "T-Shirt", gr: TOP },
  { k: "pulli", t: "Pullover", gr: TOP },
  { k: "hoodie", t: "Hoodie & Jacke", gr: TOP },
  { k: "schuhe", grp: "Schuhe", t: "Arbeitsschuhe", gr: SCHUH },
  { k: "finken", t: "Arbeitsfinken", gr: SCHUH },
];
// Kategorien der Personen (seit 1.1242.0, Wunsch Patrick 14. Dezember
// 2026: „mach mal Kategorien für die Leute: QS, Mechaniker (seit 1.1243.0 Produktion), Logistik,
// Pädu und Mischu bei Büro“); Spalte kategorie, leer = ohne
export const KATEGORIEN = [["qs", "QS"], ["produktion", "Produktion"], ["logistik", "Logistik"], ["buero", "Büro"], ["", "Ohne Kategorie"]];
export const kategorieRang = (p) => { const i = KATEGORIEN.findIndex(([k]) => k === (p.kategorie || "")); return i < 0 ? KATEGORIEN.length : i; };
export const nachKategorie = (liste) => [...liste].sort((a, b) => kategorieRang(a) - kategorieRang(b) || (a.name || "").localeCompare(b.name || "", "de"));

export const FELDER = [["g", "Grösse"], ["a", "Art"], ["n", "Anzahl"], ["d", "Zuletzt bezogen"]];
// Spalten des Excel: je Stück alle Felder
export const SPALTEN = STUECKE.flatMap((s) => FELDER.map(([fk, t]) => [s, fk, t]));

export const wert = (p, k, fk) => { const v = ((p.daten || {})[k] || {})[fk]; return v == null || v === true || v === false ? "" : String(v); };
export const traegt = (p, s) => ((p.daten || {})[s.k] || {}).x === true;
export const datumCh = (d) => { if (!d) return ""; const [y, m, t] = d.split("-"); return t + "." + m + "." + y; };
// Schlüssel, unter dem eine Person einen Artikel trägt: die Nummer, ohne
// Nummer die Bezeichnung (so passen auch die alten Hoodie-Einträge)
export const artikelSchluessel = (a) => a.nummer || a.bezeichnung;
export const artText = (artikel, s, v) => {
  if (!v) return v;
  const a = (artikel || []).find((x) => x.stueck === s.k && artikelSchluessel(x) === v)
    || (artikel || []).find((x) => artikelSchluessel(x) === v);
  return a ? a.bezeichnung + (a.groesse ? " " + a.groesse : "") : v;
};

export async function artikelLaden() {
  const r = await alt.zeitlimit(alt.db.from(ARTIKEL_TABELLE).select("*")
    .order("erstellt_am", { ascending: true }), 10000, "Arbeitskleider-Artikel");
  if (r && r.error) throw r.error;
  return (r && r.data) || [];
}

export async function laden() {
  const r = await alt.zeitlimit(alt.db.from(TABELLE).select("*")
    .order("name", { ascending: true }), 10000, "Arbeitskleider");
  if (r && r.error) throw r.error;
  return (r && r.data) || [];
}

// Excel wie Patricks Vorlage: Name, je Stück Grösse/Anzahl/Artikel/Datum
export async function excelHerunterladen(liste) {
  const m = await import("xlsx");
  const X = m.default && m.default.utils ? m.default : m;
  const k1 = ["Name"], k2 = [""];
  STUECKE.forEach((s) => k1.push(s.t, ...Array(FELDER.length - 1).fill("")));
  SPALTEN.forEach(([, , t]) => k2.push(t));
  const zeilen = liste.map((p) => [p.name, ...SPALTEN.map(([s, fk]) => {
    if (!traegt(p, s)) return "";
    const v = wert(p, s.k, fk);
    if (fk === "d") return datumCh(v);
    return /^\d+$/.test(v) && fk === "n" ? +v : v;
  })]);
  const ws = X.utils.aoa_to_sheet([["Berufskleider Grössen Mitarbeiter"], k1, k2, ...zeilen]);
  const merges = []; let c = 1;
  STUECKE.forEach(() => { merges.push({ s: { r: 1, c }, e: { r: 1, c: c + FELDER.length - 1 } }); c += FELDER.length; });
  ws["!merges"] = merges;
  ws["!cols"] = [{ wch: 28 }, ...SPALTEN.map(() => ({ wch: 11 }))];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, "Arbeitskleider");
  const heute = alt.isoDatum(new Date());
  X.writeFile(wb, "Arbeitskleider " + heute + ".xlsx");
}

// Musterbild eines Stücks (seit 1.1253.0, Patrick: „hier die musterbilder
// noch einfügen bei der übersicht“): das Bild des ersten nicht archivierten
// Artikels dieses Stücks, sonst irgendeines mit Bild
export const musterBild = (artikel, k) => {
  const mit = (artikel || []).filter((x) => x.stueck === k && x.bild);
  const a = mit.find((x) => !x.archiv) || mit[0];
  return a ? { bild: a.bild, titel: a.bezeichnung } : null;
};
