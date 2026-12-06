// Prüft den Abgleich Lehre ↔ Prüfmittelverwaltung ohne Browser (seit 1.1098.1):
// „2 x“, „li + re“ stören nicht, Passung F7 ≠ P7, Zollgewinde „2-56“ ist kein Bereich.
// Aufruf: node --import ./pruefstand/pruefmittel_abgleich_lader.mjs pruefstand/pruefmittel_abgleich.mjs
import { lehrenAus, pruefmittelFuer, toleranz } from "../src/daten/pruefbericht.js";
const pm = [
  { id: 1, nr: "A-F7", typ: "Grenzlehrdorn", nennmass: "0.8 F7 +0.006/+0.016", status: "aktiv" },
  { id: 2, nr: "A-P7", typ: "Grenzlehrdorn", nennmass: "0.8 P7 -0.006/-0.016", status: "aktiv" },
  { id: 3, nr: "A-G7", typ: "Grenzlehrdorn", nennmass: "0.8 G7 +0.012/+0.002", status: "aktiv" },
  { id: 4, nr: "B-UNC", typ: "Gewinde-Grenzdorn", nennmass: "2-56 UNC-2B", status: "aktiv" },
  { id: 5, nr: "C-2", typ: "Grenzlehrdorn", nennmass: "1.996 / 2.000", status: "aktiv" },
  { id: 6, nr: "D-M17", typ: "Gewinde-Grenzdorn", nennmass: "M1.7", status: "aktiv" },
];
const faelle = [
  [{ nr: "1", soll: "Ø 0.8 F7 2 x", pm: "Grenzlehrdorn" }, "A-F7"],
  [{ nr: "2", soll: "Ø 0.8 F7", pm: "Grenzlehrdorn Ø 0.8 F7 2 x" }, "A-F7"],
  [{ nr: "3", soll: "2-56 UNC-2B", pm: "Lehre ausgebucht:" }, "B-UNC"],
  [{ nr: "4", soll: "2-56", pm: "Lehre ausgebucht / Vis:" }, "B-UNC"],
  [{ nr: "5", soll: "M1.7 li + re", pm: "Gewinde-Grenzdorn" }, "D-M17"],
  [{ nr: "6", soll: "Ø 2 +0/-0.004 (2x)", pm: "Grenzlehrdorn" }, "C-2"],
];
let fehler = 0;
for (const [z, soll] of faelle) {
  const l = lehrenAus({ zeilen: [z] }).lehren[0];
  const t = pruefmittelFuer(l, pm, "").map((p) => p.nr).join(",");
  const ok = t === soll && !/\d\s*x\s*$|ausgebucht|li \+ re/i.test(l.name + " " + l.mass);
  if (!ok) fehler++;
  console.log((ok ? "ok    " : "FEHLER ") + z.soll + " → " + l.name + " " + l.mass + " → " + (t || "nichts"));
}
const tz = toleranz("2-56 UNC");
console.log((tz === null ? "ok    " : "FEHLER ") + "2-56 UNC ist keine Toleranz"); if (tz !== null) fehler++;
const tb = toleranz("1.24-1.34");
const bok = tb && tb.min === 1.24 && tb.max === 1.34;
console.log((bok ? "ok    " : "FEHLER ") + "Bereich 1.24-1.34 bleibt"); if (!bok) fehler++;
console.log("Fehler: " + (fehler ? fehler : "keine"));
process.exit(fehler ? 1 : 0);
