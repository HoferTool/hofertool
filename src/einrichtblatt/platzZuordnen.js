// =================================================================
//  WERKZEUGE VON EINEM ANDEREN TYP ÜBERNEHMEN: Plätze zuordnen
//  Wunsch Patrick 7. Dezember 2026: „Wz blatt von sb auf sw übernehmen
//  mit liste und kreuzen“. Ein SB-20 hat andere Plätze als eine SW-20,
//  darum schlägt die App je Werkzeug einen Platz gleicher Art vor
//  (Drehwerkzeug auf Drehwerkzeug, quer angetrieben auf quer angetrieben,
//  Front fest auf Front fest, Gegenspindel auf Gegenspindel). Man kreuzt
//  an, was mitkommt, und kann jeden Zielplatz ändern.
//  Die Arten je Platz stammen aus HOFERCAM (SB-20RG, SW-20-Handbuch):
//  SB/SR: T100–T600 Drehen, T700–T1000 weitere, T1100–T1400 Front fest,
//         T2100–T2400 Gegenspindel, T3100–T3400 quer angetrieben,
//         T3421–T3423 front angetrieben.
//  SW-20: T100–T400 und T1100–T1200 Drehen, T500–T700 und T1300–T1500
//         quer angetrieben, T1600–T1900 Front fest, T2100–T2400 und
//         T2700–T2800 Gegenspindel fest, T2500–T2600 Gegenspindel angetrieben.
// =================================================================
import { FRONT34, front34Moeglich, istFreiFeld, platzName } from "./vorlagen.js";

export const ART_TEXT = {
  dreh: "Drehen", quer: "quer angetrieben", front: "Front fest", frontan: "Front angetrieben",
  gegen: "Gegenspindel", gegenan: "Gegenspindel angetrieben", weitere: "weitere",
};

// Art eines Platzes je Vorlage (null = unbekannt, dann nur gleiche T-Nr.)
export function platzArt(vorlage, key) {
  const m = /^T(\d+)$/.exec(key || "");
  if (!m || !vorlage) return null;
  const n = Number(m[1]);
  if (vorlage.art === "sw") {
    if ((n >= 100 && n <= 400) || n === 1100 || n === 1200) return "dreh";
    if ((n >= 500 && n <= 700) || (n >= 1300 && n <= 1500)) return "quer";
    if (n >= 1600 && n <= 1900) return "front";
    if (n === 2500 || n === 2600) return "gegenan";
    if (n >= 2000 && n <= 2900) return "gegen";
    return null;
  }
  if (vorlage.art === "star") {
    if (n >= 3421 && n <= 3429) return "frontan";
    if (n >= 100 && n <= 600) return "dreh";
    if (n >= 700 && n <= 1000) return "weitere";
    if (n >= 1100 && n <= 1400) return "front";
    if (n >= 2000 && n <= 2900) return "gegen";
    if (n >= 3100 && n <= 3400) return "quer";
  }
  return null;
}

// Welche Zielarten zu einer Quellart passen, die erste zuerst
const PASST = {
  dreh: ["dreh"], quer: ["quer"], frontan: ["frontan", "quer"], front: ["front"],
  gegen: ["gegen"], gegenan: ["gegenan", "gegen"], weitere: ["weitere", "dreh"],
};

// Alle Plätze des Zieltyps in der Reihenfolge des Blatts (ohne freie Felder)
export function zielPlaetze(vorlage) {
  const l = [];
  vorlage.reihen.forEach((r) => r.forEach((k) => { if (k && !istFreiFeld(k) && !l.includes(k)) l.push(k); }));
  if (front34Moeglich(vorlage)) FRONT34.forEach((k) => { if (!l.includes(k)) l.push(k); });
  return l.sort((a, b) => Number((/\d+/.exec(a) || [0])[0]) - Number((/\d+/.exec(b) || [0])[0]));
}

// Vorschlag {quelle: ziel oder ""} für die Plätze mit Werkzeug
export function platzVorschlag(quellVorlage, zielVorlage, quellKeys) {
  const ziele = zielPlaetze(zielVorlage);
  const frei = new Set(ziele);
  const aus = {};
  const art = (v, k) => platzArt(v, k);
  // 1. gleiche T-Nr. mit gleicher Art bleibt
  quellKeys.forEach((k) => {
    const a = art(quellVorlage, k);
    if (frei.has(k) && a && a === art(zielVorlage, k)) { aus[k] = k; frei.delete(k); }
  });
  // 2. nächster freier Platz passender Art
  quellKeys.forEach((k) => {
    if (k in aus) return;
    for (const z of PASST[art(quellVorlage, k)] || []) {
      const t = ziele.find((x) => frei.has(x) && art(zielVorlage, x) === z);
      if (t) { aus[k] = t; frei.delete(t); return; }
    }
  });
  // 3. sonst gleiche T-Nr., wenn es sie gibt und sie frei ist
  quellKeys.forEach((k) => {
    if (k in aus) return;
    if (frei.has(k)) { aus[k] = k; frei.delete(k); } else aus[k] = "";
  });
  return aus;
}

// Die gewählten Werkzeuge auf ihre Zielplätze legen. Die T-Nr. kommt vom
// Zielplatz (wie beim Kopieren eines Werkzeugfelds)
export function plaetzeUmlegen(quellPlaetze, zuordnung, bisher) {
  const pl = Object.assign({}, bisher || {});
  Object.keys(zuordnung).forEach((von) => {
    const nach = zuordnung[von];
    if (!nach || !quellPlaetze[von]) return;
    const neu = JSON.parse(JSON.stringify(quellPlaetze[von]));
    if (platzName(von) !== platzName(nach) || !neu.tnr) {
      delete neu.tnr;
      if (neu.fmt) { delete neu.fmt.tnr; if (!Object.keys(neu.fmt).length) delete neu.fmt; }
    }
    pl[nach] = neu;
  });
  return pl;
}

// Reihenfolge in der Liste: nach Nummer, freie Felder am Schluss
export function platzReihe(a, b) {
  const n = (k) => { const m = /^T(\d+)$/.exec(platzName(k) || ""); return m ? Number(m[1]) : 1e9; };
  return n(a) - n(b) || String(a).localeCompare(String(b));
}
