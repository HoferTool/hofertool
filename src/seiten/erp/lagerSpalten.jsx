// Lagerbestand und Lagerplatz des Artikels in allen Listen, die einen Artikel
// betreffen (Wunsch Patrick 9. Dezember 2026: „ich will auch in allen
// suchreitern, den lagerbestand und den lagerplatz sehen“).
//
// Die Listen geben je Zeile „artikel“ mit (eine Artikel-ID oder mehrere);
// Tabelle/GTabelle hängen dann die zwei Spalten hinten an. Wie jede Spalte
// lassen sie sich über ⋮ ausblenden und verschieben (spalten.jsx).
//
// Schnell: der Bestand aller Artikel wird je Datenstand einmal gerechnet
// (WeakMap am Feld d.bewegungen) und dann je Zeile nur nachgeschlagen.
import { useEffect, useState } from "react";
import { mengeText, seitenweise, lagerartText } from "../../daten/erp.js";

export const LAGER_KOPF = ["Lagerbestand", "Lagerplatz"];

const jeDaten = new WeakMap();

// artikel_id → { summe, plaetze: [[lager_id, menge] …] absteigend nach Menge }
function lagerJe(d) {
  const bew = d && d.bewegungen;
  if (!bew) return new Map();
  let m = jeDaten.get(bew);
  if (m) return m;
  const roh = new Map();
  for (const b of bew) {
    const n = Number(b.menge) || 0;
    if (!n || !b.artikel_id) continue;
    let e = roh.get(b.artikel_id);
    if (!e) { e = { summe: 0, je: new Map() }; roh.set(b.artikel_id, e); }
    e.summe += n;
    const l = b.lager_id || "";
    e.je.set(l, (e.je.get(l) || 0) + n);
  }
  m = new Map();
  roh.forEach((e, id) => m.set(id, {
    summe: Math.round(e.summe * 1000) / 1000,
    plaetze: [...e.je].filter(([, n]) => Math.abs(n) > 1e-9).sort((a, b) => b[1] - a[1]),
  }));
  jeDaten.set(bew, m);
  return m;
}

function platzName(d, lid) {
  if (!lid) return "ohne Platz";
  const l = d.lagerMap && d.lagerMap.get(lid);
  if (!l) return "?";
  return l.platz || l.lagerart || "?";
}

const platzArt = (d, lid) => (lid && d.lagerMap && (d.lagerMap.get(lid) || {}).lagerart) || "";

// Reine Zahlen für Drucklisten (artikelDruck.js): Bestand und alle Plätze mit Menge;
// arten[i] ist die Lagerart zu plaetze[i] (seit 1.1282.0)
export function lagerWerte(d, id) {
  const e = (id && lagerJe(d).get(id)) || { summe: 0, plaetze: [] };
  const mit = e.plaetze.filter(([, n]) => n > 0);
  return { summe: e.summe, plaetze: mit.map(([lid, n]) => [platzName(d, lid), n]), arten: mit.map(([lid]) => platzArt(d, lid)) };
}

// Lagerart(en) eines Artikels als eigene Spalte in der Artikelliste (seit 1.1282.0,
// Patrick 17. Dezember 2026: „die lagerart muss auch noch in die liste vom artikel“).
// Mehrere Arten (Bestand auf FL und SPL) stehen grösste Menge zuerst, der Hinweis nennt Text und Menge.
export function lagerartZelle(d, id) {
  const e = (id && d && lagerJe(d).get(id)) || { plaetze: [] };
  const je = new Map();
  e.plaetze.forEach(([lid, n]) => { if (n > 0) { const a = platzArt(d, lid) || "?"; je.set(a, (je.get(a) || 0) + n); } });
  const reihe = [...je].sort((a, b) => b[1] - a[1]);
  const text = reihe.map(([a]) => a).join(", ");
  const titel = reihe.map(([a, n]) => a + (lagerartText(a) ? " · " + lagerartText(a) : "") + ": " + mengeText(n)).join("\n");
  return { zelle: <span data-erp-lagerart="" title={titel || undefined}>{text}</span>, sort: text };
}

// → { zellen: [Bestand, Platz], sort: [Zahl, Text] } für eine oder mehrere Artikel-IDs
export function lagerZellen(d, artikel) {
  const ids = [...new Set((Array.isArray(artikel) ? artikel : [artikel]).filter(Boolean))];
  if (!ids.length || !d) return { zellen: ["", ""], sort: ["", ""] };
  const je = lagerJe(d);
  const einh = (id) => ((d.artikelMap && d.artikelMap.get(id)) || {}).einheit || "";
  const nr = (id) => ((d.artikelMap && d.artikelMap.get(id)) || {}).nr || "";
  const leer = { summe: 0, plaetze: [] };
  // Bestand: ein Artikel = seine Menge; mehrere (z. B. ein Beleg mit mehreren Artikeln) = je Artikel kurz
  const best = ids.map((id) => [id, je.get(id) || leer]);
  const summe = best.reduce((s, [, e]) => s + e.summe, 0);
  const minus = best.some(([, e]) => e.summe < 0);
  const bestText = ids.length === 1 ? mengeText(best[0][1].summe) + (einh(ids[0]) && einh(ids[0]) !== "Stk" ? " " + einh(ids[0]) : "")
    // bei mehreren nur die Artikel mit Bestand, sonst wird die Zelle lang
    : best.filter(([, e]) => e.summe).map(([id, e]) => (nr(id) ? nr(id) + ": " : "") + mengeText(e.summe)).join(" · ") || "0";
  // Plätze mit Bestand, grösster zuerst; mehr als zwei → „+ n“, alle im Hinweis
  const plaetze = new Map();
  best.forEach(([, e]) => e.plaetze.forEach(([lid, n]) => { if (n > 0) plaetze.set(lid, (plaetze.get(lid) || 0) + n); }));
  const reihe = [...plaetze].sort((a, b) => b[1] - a[1]);
  const namen = reihe.map(([lid]) => platzName(d, lid));
  const platzText = namen.slice(0, 2).join(", ") + (namen.length > 2 ? " +" + (namen.length - 2) : "");
  const titel = reihe.map(([lid, n]) => platzName(d, lid) + ": " + mengeText(n)).join("\n");
  return {
    zellen: [<span data-erp-lagerbestand="" className={minus ? "erp-minus-text" : ""}>{bestText}</span>,
      <span data-erp-lagerplatz="" title={titel || undefined}>{platzText}</span>],
    sort: [String(summe), namen.join(", ")],
  };
}

// Für Tabelle/GTabelle: hängt die zwei Spalten an, wenn die Liste Lagerdaten mitgibt.
// nurPlatz: Listen mit eigener Bestandsspalte (Lieferschein anlegen: „Am Lager“ je Index)
// bekommen nur den Lagerplatz, sonst stehen zwei Bestände nebeneinander
// (Patrick 10. Dezember 2026: „ich brauche dort auch nur eine der beiden spalten“).
export function mitLager(d, kopf, zeilen, nurPlatz) {
  if (!d) return [kopf, zeilen];
  const n = kopf.length;
  return [kopf.concat(nurPlatz ? LAGER_KOPF.slice(1) : LAGER_KOPF), zeilen.map((z) => {
    const l = lagerZellen(d, z.artikel);
    const sort = (z.sort || []).slice();
    if (nurPlatz) { sort[n] = l.sort[1]; return { ...z, zellen: z.zellen.concat(l.zellen.slice(1)), sort }; }
    sort[n] = l.sort[0]; sort[n + 1] = l.sort[1];
    return { ...z, zellen: z.zellen.concat(l.zellen), sort };
  })];
}

// Seiten ohne geladenes ERP (Kalkulation): Bestand schlank nachladen, erst wenn
// gebraucht, und einmal je Seitenaufruf (Bewegungen, Lagerplätze, Artikel-Nr.)
let schlank = null;
export function lagerSchlankLaden() {
  if (!schlank) {
    schlank = Promise.all([
      seitenweise("erp_bewegungen", "artikel_id, menge, lager_id"),
      seitenweise("erp_lager", "id, lagerart, platz"),
      seitenweise("erp_artikel", "id, nr, einheit"),
    ]).then(([bewegungen, lager, artikel]) => {
      const nachNr = new Map();
      artikel.forEach((a) => { if (!nachNr.has(a.nr)) nachNr.set(a.nr, []); nachNr.get(a.nr).push(a.id); });
      return { bewegungen, lagerMap: new Map(lager.map((l) => [l.id, l])), artikelMap: new Map(artikel.map((a) => [a.id, a])), nachNr };
    }).catch((e) => { schlank = null; throw e; });
  }
  return schlank;
}

export function useLagerSchlank(an) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!an || d) return;
    let weg = false;
    lagerSchlankLaden().then((x) => { if (!weg) setD(x); }).catch(() => {});
    return () => { weg = true; };
  }, [an, d]);
  return d;
}
