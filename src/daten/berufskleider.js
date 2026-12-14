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
  // Archiv seit 1.1240.0 (Patrick 14. Dezember 2026: „mach das ins
  // Archiv“): nicht mehr zur Auswahl, nur noch bei Personen, die sie haben
  ["536918", "Basic Hoody Full Zip CLIQUE 021034 dark navy", true],
  ["598368", "Basic Cardigan CLIQUE 021038 dunkel marine", true],
  ["599421", "Fleecejacke PAYPER Norway navy blau", true],
];
// Shorts Planam Norrit: Grösse → BRW-Artikelnummer
export const SHORTS_NR = [["XS", "SP439414"], ["S", "SP439925"], ["M", "SP439926"], ["L", "SP440571"]];
export const STICK = ["Texova GmbH", "Fliederweg 17", "4562 Biberist", "info@texova.ch"];

// k = Schlüssel in daten, gr = Grössenliste. Je Person und Stück:
// x = trägt dieses Stück (Häkchen), g = Grösse, a = Art (beim Hoodie
// Artikel aus ARTIKEL, sonst frei), n = Anzahl, d = zuletzt bezogen.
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
  { k: "hoodie", t: "Hoodie & Jacke", gr: TOP, artikel: true },
  { k: "schuhe", grp: "Schuhe", t: "Arbeitsschuhe", gr: SCHUH },
  { k: "finken", t: "Arbeitsfinken", gr: SCHUH },
];
export const FELDER = [["g", "Grösse"], ["a", "Art"], ["n", "Anzahl"], ["d", "Zuletzt bezogen"]];
// Spalten des Excel: je Stück alle Felder
export const SPALTEN = STUECKE.flatMap((s) => FELDER.map(([fk, t]) => [s, fk, t]));

export const wert = (p, k, fk) => { const v = ((p.daten || {})[k] || {})[fk]; return v == null || v === true || v === false ? "" : String(v); };
export const traegt = (p, s) => ((p.daten || {})[s.k] || {}).x === true;
export const datumCh = (d) => { if (!d) return ""; const [y, m, t] = d.split("-"); return t + "." + m + "." + y; };
export const artText = (s, v) => { if (!v || !s.artikel) return v; const a = ARTIKEL.find((x) => x[0] === v); return a ? a[1] : v; };

export async function laden() {
  const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, name, daten, erstellt_am")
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
