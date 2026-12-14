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
const TOP = ["XS", "S", "M", "L", "XL", "XXL", "3XL"];
const SCHUH = ["35", "36", "37", "38", "39", "40", "41", "42", "43", "44", "45", "46", "47", "48"];

// Artikel für Hoodie und Jacke bei BRW
export const ARTIKEL = [
  ["536292", "Sweatjacke STENSO Remo, navy blau"],
  ["536918", "Basic Hoody Full Zip CLIQUE 021034 dark navy"],
  ["598368", "Basic Cardigan CLIQUE 021038 dunkel marine"],
  ["599421", "Fleecejacke PAYPER Norway navy blau"],
];
// Shorts Planam Norrit: Grösse → BRW-Artikelnummer
export const SHORTS_NR = [["XS", "SP439414"], ["S", "SP439925"], ["M", "SP439926"], ["L", "SP440571"]];
export const STICK = ["Texova GmbH", "Fliederweg 17", "4562 Biberist", "info@texova.ch"];

// k = Schlüssel in daten, f = Felder [Schlüssel, Beschriftung, Art]
// (Art: Liste der Grössen, "int" = Anzahl, "date" = bestellt am,
// "art" = Artikel aus ARTIKEL)
export const STUECKE = [
  { k: "bund", grp: "Hosen", t: "Bundhosen Planam Norrit", f: [["g", "Grösse", HOSE], ["n", "Anzahl", "int"]] },
  { k: "shorts", t: "Shorts Planam Norrit", f: [["g", "Grösse", SH], ["n", "Anzahl", "int"]] },
  { k: "latz", t: "Latzhosen Planam", f: [["g", "Grösse", HOSE], ["n", "Anzahl", "int"]] },
  { k: "tshirt", grp: "Oberteile", t: "T-Shirt", f: [["g", "Grösse", TOP], ["n", "Anzahl", "int"]] },
  { k: "pulli", t: "Pullover", f: [["g", "Grösse", TOP], ["n", "Anzahl", "int"]] },
  { k: "hoodie", t: "Hoodie & Jacke", f: [["g", "Grösse", TOP], ["n", "Anzahl", "int"], ["a", "Artikel", "art"]] },
  { k: "schuhe", grp: "Schuhe", t: "Arbeitsschuhe", f: [["g", "Grösse", SCHUH], ["d", "Bestellt", "date"]] },
  { k: "finken", t: "Arbeitsfinken", f: [["g", "Grösse", SCHUH], ["d", "Bestellt", "date"]] },
];
// Spalten der Übersicht (beim Hoodie Artikel vor Anzahl wie in Patricks Excel)
export const SPALTEN = STUECKE.flatMap((s) => (s.k === "hoodie" ? ["g", "a", "n"] : s.f.map((f) => f[0]))
  .map((fk) => [s, fk, s.f.find((f) => f[0] === fk)[1]]));

export const wert = (p, k, fk) => ((p.daten || {})[k] || {})[fk] || "";
export const hat = (p, s) => s.f.some((f) => wert(p, s.k, f[0]) !== "");
export const datumCh = (d) => { if (!d) return ""; const [y, m, t] = d.split("-"); return t + "." + m + "." + y; };

export async function laden() {
  const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, name, daten, erstellt_am")
    .order("name", { ascending: true }), 10000, "Arbeitskleider");
  if (r && r.error) throw r.error;
  return (r && r.data) || [];
}

// Stückzahl je Grösse über alle (ohne Anzahl = 1 Stück); Schuhe und
// Finken zählen je Person ein Paar
export function summen(liste, s) {
  const m = {};
  liste.forEach((p) => {
    const g = wert(p, s.k, "g"); if (!g) return;
    m[g] = (m[g] || 0) + (s.k === "schuhe" || s.k === "finken" ? 1 : (+wert(p, s.k, "n") || 1));
  });
  const reihe = s.f[0][2];
  return Object.keys(m).sort((a, b) => (reihe.indexOf(a) + 1 || 99) - (reihe.indexOf(b) + 1 || 99)).map((g) => [g, m[g]]);
}

// Excel wie Patricks Vorlage: Name, je Stück Grösse/Anzahl/Artikel/Datum
export async function excelHerunterladen(liste) {
  const m = await import("xlsx");
  const X = m.default && m.default.utils ? m.default : m;
  const k1 = ["Name"], k2 = [""];
  STUECKE.forEach((s) => { const n = SPALTEN.filter(([x]) => x === s).length; k1.push(s.t, ...Array(n - 1).fill("")); });
  SPALTEN.forEach(([, , t]) => k2.push(t));
  const zeilen = liste.map((p) => [p.name, ...SPALTEN.map(([s, fk]) => {
    const v = wert(p, s.k, fk);
    if (fk === "d") return datumCh(v);
    return /^\d+$/.test(v) && fk === "n" ? +v : v;
  })]);
  const ws = X.utils.aoa_to_sheet([["Berufskleider Grössen Mitarbeiter"], k1, k2, ...zeilen]);
  const merges = []; let c = 1;
  STUECKE.forEach((s) => { const n = SPALTEN.filter(([x]) => x === s).length; if (n > 1) merges.push({ s: { r: 1, c }, e: { r: 1, c: c + n - 1 } }); c += n; });
  ws["!merges"] = merges;
  ws["!cols"] = [{ wch: 28 }, ...SPALTEN.map(() => ({ wch: 11 }))];
  const wb = X.utils.book_new();
  X.utils.book_append_sheet(wb, ws, "Arbeitskleider");
  const heute = alt.isoDatum(new Date());
  X.writeFile(wb, "Arbeitskleider " + heute + ".xlsx");
}
