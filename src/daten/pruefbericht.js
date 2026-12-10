// =================================================================
//  PRÜFBERICHTE (seit 1.771.0, Wunsch Patrick 24. November 2026:
//  „alle Berichte per Pfad hochladen und daraus ein Prüfprotokoll machen,
//  das per Tool läuft und ähnlich aufgebaut ist“)
//  Die Excel-Prüfberichte (Kopf A1:I7, Tabelle ab der Zeile „Nr. | Soll
//  | Ist ×5 | Bemerkungen / spez. Prüfmittel“, unten „Prüf-Entscheid“)
//  liest die App mit excelRoh und baut daraus die Vorlage einer HOCO Nr.
//  (alle Seiten 1/2, 2/2 … zusammen). In der App ausgefüllt werden die
//  Protokolle (Tabelle pruefprotokolle), Excel bleibt nur Quelle.
//  Aus der Toleranz in „Soll“ prüft die App jeden Ist-Wert, und aus der
//  letzten Spalte, welche Lehren es braucht.
// =================================================================
import { alt } from "../bruecke.jsx";
import { symbolUmwandeln } from "../teile/zeichenListe.js";

// Schalter für die ganze neue QS (Prüfberichte, Reklamationen, Prüfmittel-
// verwaltung, QS-Massnahmen, Sperre vor „läuft“). Seit 1.860.0 aus, Wunsch
// Patrick 26. November 2026: „alles neue QS aus, nur Ausschuss wie früher“.
// Daten bleiben; true schaltet alles wieder ein.
export const QS_NEU = true;
// Seit 1.861.0 sperrt die QS nichts (Wunsch Patrick 26. November 2026: „nicht irgendwo blockieren … davon ausgehen, dass es gemacht wurde“):
// Erstteil und Endkontrolle stehen weiter an, aber läuft und Rüsten gehen ohne Prüfbericht und ohne „Achtung QS“. true = Sperren wieder an.
export const QS_SPERRE = false;

export const fehltTabelle = (e) =>
  /pruefbericht_dateien|pruefprotokolle|pruef_stamm|does not exist|schema cache/i.test(String((e && e.message) || e || ""));

const zahl = (t) => {
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(t ?? "").replace(/'/g, ""));
  return m ? Number(m[0].replace(",", ".")) : null;
};
const ZAHL = "(\\d+(?:[.,]\\d+)?)";
const n = (t) => Number(String(t).replace(",", "."));
const rund = (x) => Math.round(x * 10000) / 10000;

// HOCO Nr. aus Text: 10844-0049 (auch 10844 0049)
export function hocoAus(text) {
  const m = /(\d{5})[\s\-_.]?(\d{4})(?!\d)/.exec(String(text || ""));
  return m ? m[1] + "-" + m[2] : "";
}

// ---------- Excel lesen ----------
const KOPF = [
  [/^fa-?nummer/i, "fa_nr"], [/^artikel-?bez/i, "bezeichnung"], [/^ho\+?co/i, "hoco"],
  [/^zeichn/i, "zeichnung"], [/^bestellte/i, "menge"], [/^automaten/i, "typ"],
  [/^nummer/i, "maschine"], [/^allg/i, "alltol"],
];

// Index wie „B“, „Ind. B“, „– –“: Striche, Punkte und Bezeichnungen sind kein Index
export function indexNorm(t) {
  const s = String(t ?? "").trim().replace(/^ind(ex)?\.?\s*:?\s*/i, "").trim();
  if (!s || /^[\s\-–—_.\/]+$/.test(s) || /:$/.test(s)) return "";
  return s.toUpperCase().slice(0, 12);
}

// Aus den Rohdaten (excelRoh mit formeln) ein Bericht:
// { kopf, zeilen, seite, seiten, teilweise: [Gründe] }
// Seit 1.821.0 (Patrick 25. November 2026: „manche Excel kann man nicht
// lesen“, „Index wichtig“): Index irgendwo im Kopf (rechts, darunter oder
// in derselben Zelle), Ist- und Prüfmittel-Spalten aus der Kopfzeile der
// Tabelle (alte .xls haben das Prüfmittel in I statt H).
export function berichtAusExcel(roh) {
  const z = roh.zellen || {};
  // Zeichen aus Symbolschriften alter Excel (Wingdings, Symbol, GDT-Schriften) gleich umwandeln
  const zelle = (r, s) => symbolUmwandeln((z[r + ":" + s] || {}).text || "");
  const zeilenNr = [...new Set(Object.values(z).map((c) => c.z))].sort((a, b) => a - b);
  const kopf = {};
  const teilweise = [];
  let tabStart = null, ende = null, seite = null, seiten = null, indexGesehen = false;
  // Spalte, in der „Nr.“ steht (bei älteren Blättern nicht immer in der ersten)
  let o = 1;
  for (const r of zeilenNr) {
    const a = zelle(r, o).trim();
    if (tabStart === null) {
      let gefunden = 0;
      for (let s = 1; s <= 4 && !gefunden; s++) if (/^(nr|pos|#)\.?$/i.test(zelle(r, s).trim()) && /soll|mass|merkmal/i.test(zelle(r, s + 1))) gefunden = s;
      if (gefunden) { tabStart = r; o = gefunden; continue; }
    }
    // Ende der Tabelle: „Prüf-Entscheid“, bei älteren Blättern „Freigabe Maschine …“, „Datum / Visum“ oder „Bemerkungen“
    if (tabStart !== null && (/^prüf\s*-?\s*entscheid|^bemerkung/i.test(a) || /^(freigabe\s+maschine|datum\s*\/\s*visum)/i.test(zelle(r, o + 1).trim()))) ende = ende || r;
    else if (/^prüf\s*-?\s*entscheid/i.test(a)) ende = ende || r;
    for (let s = 1; s <= 14; s++) {
      const t = zelle(r, s).trim();
      const sm = /seite\s*(\d+)\s*(?:\/|von)\s*(\d+)/i.exec(t);
      if (sm) { seite = Number(sm[1]); seiten = Number(sm[2]); }
      if (tabStart !== null) continue;
      if (/^ind(ex)?\.?(\s|:|$)/i.test(t) && !kopf.index) {
        indexGesehen = true;
        let v = indexNorm(t);
        if (!v && /^ind(ex)?\.?\s*:?\s*$/i.test(t)) {
          let rechts = "";
          for (let w = s + 1; w <= s + 3; w++) { const x = zelle(r, w).trim(); if (x) { rechts = x; break; } }
          // rechts ein Wert, sonst die Zelle darunter (wenn dort keine Bezeichnung steht)
          if (rechts && !/:$/.test(rechts)) v = indexNorm(rechts);
          else if (!rechts) v = indexNorm(zelle(r + 1, s));
        }
        if (v) kopf.index = v;
        continue;
      }
      const k = KOPF.find(([re]) => re.test(t));
      if (!k || kopf[k[1]]) continue;
      // Der Wert steht in der nächsten belegten Zelle rechts davon
      for (let w = s + 1; w <= s + 3; w++) {
        const v = zelle(r, w).trim();
        if (!v) continue;
        if (!KOPF.some(([re]) => re.test(v)) && !/^ind(ex)?\b/i.test(v) && !/:$/.test(v)) kopf[k[1]] = v;
        break;
      }
    }
  }
  // Ohne Tabelle trotzdem den Kopf behalten, damit die Vorlage so weit wie möglich gefüllt ist
  if (tabStart === null) {
    if (!Object.keys(kopf).length) throw new Error("Kein Prüfbericht: Zeile „Nr. / Soll“ fehlt");
    return { kopf, zeilen: [], seite, seiten, teilweise: ["Tabelle mit „Nr. / Soll“ nicht gefunden, Masse von Hand eintragen"] };
  }
  // Spalten aus der Kopfzeile der Tabelle
  let istSp = [], pmSp = 0;
  for (let s = o + 2; s <= 14 + o - 1; s++) {
    const t = zelle(tabStart, s);
    if (/^ist/i.test(t.trim())) istSp.push(s);
    else if (!pmSp && /bemerk|prüfm|pruefm|mittel/i.test(t)) pmSp = s;
  }
  if (!istSp.length) istSp = [o + 2, o + 3, o + 4, o + 5, o + 6];
  if (!pmSp) pmSp = Math.max(...istSp) + 1;
  // Seit 1.867.0 (Patrick 26. November 2026: „Prüfberichte sind mit einem
  // Tool entstanden, das Masse aus der Zeichnung gesnippt und eingefügt hat“):
  // Bilder in der Tabelle links von den Ist-Spalten gehören zur Zeile mit
  // Nummer, über die sie reichen (sonst der letzten Zeile mit Nummer davor).
  const nrZeilen = zeilenNr.filter((r) => r > tabStart && (!ende || r < ende) && zelle(r, o).trim());
  const bildJe = {};
  const ersteIst = Math.min(...istSp);
  for (const b of roh.bilder || []) {
    if (b.s >= ersteIst || (b.s2 || b.s) < o) continue;
    const z1 = b.z, z2 = Math.max(b.z2 || b.z, b.z);
    if (z2 <= tabStart || (ende && z1 >= ende)) continue;
    let r = nrZeilen.find((x) => x >= z1 && x <= z2);
    if (!r) r = [...nrZeilen].reverse().find((x) => x <= z1);
    if (r && !bildJe[r]) bildJe[r] = { typ: b.typ, endung: b.endung, lesen: b.lesen };
  }
  const zeilen = [];
  let ohneSoll = 0;
  for (const r of zeilenNr) {
    if (r <= tabStart || (ende && r >= ende)) continue;
    const nr = zelle(r, o).trim(), soll = zelle(r, o + 1).trim(), pm = zelle(r, pmSp).trim();
    const ist = istSp.map((s) => zelle(r, s));
    const bild = nr ? bildJe[r] : null;
    if (!nr && !soll && !pm) continue;
    // Zeile „M“ = Material (ältere Blätter mit „#“ statt „Nr.“), steht schon im Kopf
    if (/^M$/i.test(nr)) continue;
    // „übrige Masse auf Seite 2“ war früher der Hinweis auf die zweite Datei;
    // die Seiten kommen jetzt zusammen, darum fällt er weg (Patrick 26. November 2026)
    if (!nr && /(übrig|restlich|weitere)\S*\s+mass\S*.*seite\s*\d/i.test(soll)) continue;
    if (!nr && soll && !pm && ist.every((x) => !x)) { zeilen.push({ abschnitt: soll }); continue; }
    if (!pm && !bild && ist.every((x) => !x) && nachProduktion(soll)) { zeilen.push({ abschnitt: soll, nach: true }); continue; }
    // „Schnitt A-A“, „Ansicht X“ … sind Überschriften, keine Masse (seit 1.1102.0)
    if (!pm && !bild && ist.every((x) => !x) && wieAbschnitt(soll)) { zeilen.push({ abschnitt: soll }); continue; }
    if (nr && !soll && !bild) { ohneSoll++; continue; }   // leere Zeile mit Nummer: nichts zu prüfen
    zeilen.push(bild ? { nr, soll, pm, _bild: bild } : { nr, soll, pm });
  }
  if (!zeilen.some((x) => x.soll || x._bild)) teilweise.push("keine Masse gefunden");
  if (!ende) teilweise.push("Ende der Tabelle (Prüf-Entscheid) fehlt");
  return { kopf, zeilen, seite, seiten, teilweise };
}

// Seit 1.871.0 (Patrick 26. November 2026: „Sachen, die nach der Produktion
// passieren, sollen nach einem Absatz stehen, damit man eine klare Trennung
// sieht“): Zeilen wie „ZA extern“, „Oberfläche, vernickelt“, „Masse nach dem
// Trovalisieren“, „Härterei“ ohne Prüfmittel und Ist sind Absätze, auch mit
// Nummer. Die Masse darunter füllt man erst bei der End- oder Zwischenkontrolle.
const NACH_PROD = /^(ZA\b|zusatz\w*\s*arbeit|oberfl[äa]che\b|(end)?ma(ss|ß)e?\s+nach\b|(detail\s+\w+\s*[-–:]\s*)?ma(ss|ß)e?\s+nach\b|nach\s+(dem|der|den)\b|h[äa]rter\w*|w[äa]rmebehandl\w*|therm\.?\s*behandl\w*|galvani\w*|vernickel\w*|verchrom\w*|trovalis\w*|eloxi\w*|br[üu]nier\w*)/i;
export const nachProduktion = (t) => NACH_PROD.test(String(t || "").trim());
// Schon gespeicherte Masse: solche Zeilen ohne Prüfmittel ebenso als Absatz
// Seit 1.1102.0 (Patrick 7. Dezember 2026: „prüfmasse (angeblich prüfmasse) zu
// abschnitt wechseln, wie Schnitt … oder Ansicht …“): solche Zeilen kamen aus
// dem Excel als Mass, sind aber Überschriften. Erkannt nur ohne Zahl mit
// Komma/Punkt und ohne Ø/±, damit „Detail Ø 3.5“ ein Mass bleibt.
const WIE_ABSCHNITT = /^(schnitt|ansicht|detail|querschnitt|l[äa]ngsschnitt|teilschnitt|draufsicht|seitenansicht|vorderansicht|r[üu]ckansicht)\b/i;
export const wieAbschnitt = (t) => {
  const s = String(t || "").trim();
  return !!s && WIE_ABSCHNITT.test(s) && !/\d[.,]\d|[Ø⌀±]/.test(s) && !toleranz(s);
};
// Zeilen eines Masse-Blatts zu Mass oder Abschnitt machen (Typ ändern im Masse-Blatt).
// Mass → Abschnitt nimmt den Soll-Text (sonst die Nr.) als Überschrift,
// Abschnitt → Mass bekommt die nächste freie Nummer und den Text als Soll.
// merk (Map, nur im Blatt): so kommt ein Mass, das kurz Abschnitt war, mit Nr. und Prüfmittel zurück.
export function zeilenTyp(zeilen, ids, typ, merk) {
  const nrn = (zeilen || []).map((z) => parseInt(z.nr, 10)).filter((n) => !isNaN(n));
  let naechste = (nrn.length ? Math.max(...nrn) : 0) + 1;
  return (zeilen || []).map((z) => {
    if (!ids.has(z.id)) return z;
    const istAb = "abschnitt" in z;
    if (typ === "abschnitt" && !istAb) { if (merk) merk.set(z.id, z); return { id: z.id, abschnitt: String(z.soll || "").trim() || String(z.nr || "").trim() }; }
    if (typ === "mass" && istAb) {
      const vorher = merk && merk.get(z.id);
      if (vorher) return { ...vorher, soll: z.abschnitt || "" };
      return { id: z.id, nr: String(naechste++), soll: z.abschnitt || "", pm: "" };
    }
    return z;
  });
}

export function nachProdAbsaetze(zeilen) {
  return (zeilen || []).map((z) => (!z || z.abschnitt !== undefined || z.pm || bildVon(z) || z.tol || !nachProduktion(z.soll)
    ? z : { abschnitt: z.soll, nach: true, id: z.id }));
}

// Mehrere Seiten einer HOCO Nr. zu einer Vorlage, Seite 1 zuerst
// Masse immer fortlaufend nummeriert (seit 1.1125.0, Patrick 8. Dezember 2026: „solche
// Fehler dürfen nicht passieren, muss fortlaufend nummeriert werden … weil es ein
// zweiseitiges Dok war, wieder von 1 angefangen in der Mitte, darf auch nicht“).
// Eine Nr., die grösser ist als die vorige, bleibt (auch Lücken wie 3, 5); ein Mass
// ohne Nr., eine doppelte oder eine, die wieder vorne anfängt (Seite 2), bekommt die
// nächste Nummer. Abschnitte und die Werkstoff-Zeile zählen nicht. Die Kennung (id)
// bleibt, darum passen eingetragene Werte weiter.
export function fortlaufend(zeilen) {
  let letzte = 0, geaendert = false;
  const aus = (zeilen || []).map((z) => {
    if (!z || "abschnitt" in z || istWerkstoffZeile(z)) return z;
    const t = String(z.nr ?? "").trim();
    const v = /^\d+/.test(t) ? parseInt(t, 10) : NaN;
    if (!isNaN(v) && v > letzte) { letzte = v; return z; }
    letzte += 1;
    geaendert = true;
    return { ...z, nr: String(letzte) };
  });
  return geaendert ? aus : zeilen;
}

export function vorlageAus(berichte) {
  const b = [...berichte].sort((x, y) => (x.seite || 99) - (y.seite || 99));
  const kopf = {};
  for (const x of b) for (const [k, v] of Object.entries(x.kopf || {})) if (v && !kopf[k]) kopf[k] = v;
  const zeilen = [];
  let frei = 0;
  for (const x of b) for (const zl of x.zeilen) zeilen.push({ ...zl, id: zl.nr ? "n" + zl.nr : "x" + (++frei) });
  const eindeutig = eindeutigeIds(zeilen);
  zeilen.splice(0, zeilen.length, ...fortlaufend(eindeutig));
  // Teilweise nicht lesbar: Gründe aller Seiten zusammen, ohne doppelte
  const teilweise = [...new Set(b.flatMap((x) => x.teilweise || []))];
  return { kopf, zeilen, teilweise };
}

// ---------- Toleranz ----------
// Gibt { min, max, einheit } oder null (ohne Mass, nur Gewinde, Material …)
const NUR_MAX = /^(ra|rz|rmax|rundlauf|planlauf|gesamtlauf|position|ebenheit|parallel\w*|rechtwink\w*|koaxial\w*|konzentr\w*|symmetrie|geradheit|rundheit|zylindr\w*|kb)\b/i;
export function toleranz(soll) {
  let s = symbolUmwandeln(soll).trim().replace(/^Ø\s*/, "").replace(/\s*x\s*45°\s*$/i, "")
    .replace(/\s+\d+\s*x\s*$/i, "").trim();
  if (!s || /^M\s*\d/i.test(s) || zollGewinde(s, false)) return null;
  const grad = /°/.test(s) ? "°" : "";
  // Bereich wie „1.24-1.34“, „KB 0.02-0.1“
  let m = new RegExp("^(?:[A-Za-zÄÖÜäöü.]+\\s*)?" + ZAHL + "\\s*-\\s*" + ZAHL + "°?$").exec(s);
  // „5.5 -0.1“ ist kein Bereich, sondern Nennmass mit Abmass
  if (m && n(m[2]) > n(m[1])) return { min: n(m[1]), max: n(m[2]), einheit: grad };
  // Nur obere Grenze: Ra 1.6, Rundlauf 0.03, R0.1 max.
  m = new RegExp("^[A-Za-zÄÖÜäöü.]*\\s*" + ZAHL + "\\s*max\\.?$", "i").exec(s);
  if (m) return { min: null, max: n(m[1]), einheit: grad };
  if (NUR_MAX.test(s)) { const v = zahl(s); return v === null ? null : { min: null, max: v, einheit: "" }; }
  // Nennmass mit Abmassen: „17 -0.03/-0.06“, „23.3 +0.05“, „30° +/-5°“, „R0.4 +/-0.2“
  m = new RegExp("^R?\\s*" + ZAHL + "\\s*°?\\s*(.*)$", "i").exec(s);
  if (!m) return null;
  const nenn = n(m[1]), rest = m[2].trim();
  if (!rest) return null;
  const pm = new RegExp("^(?:\\+\\s*/\\s*-|±)\\s*" + ZAHL).exec(rest);
  if (pm) return { min: rund(nenn - n(pm[1])), max: rund(nenn + n(pm[1])), einheit: grad };
  const ab = [...rest.matchAll(new RegExp("([+-])\\s*" + ZAHL, "g"))].map((x) => (x[1] === "-" ? -1 : 1) * n(x[2]));
  if (!ab.length) return null;
  if (ab.length === 1) ab.push(0);
  return { min: rund(nenn + Math.min(...ab)), max: rund(nenn + Math.max(...ab)), einheit: grad };
}

// Toleranz einer Zeile: Min und Max von Hand überschreibbar (z.tol_min / z.tol_max, seit
// 1.912.0, Patrick 27. November 2026: „Feld, dass man Max und Min eingibt, und du schaust,
// als wär's von dir, und machst rot/grün“). Leeres Feld = Wert aus dem Soll.
// z.tol (Text, nur 1.910.0) gilt weiter, falls vorhanden.
const zahlOder = (v) => { const x = String(v ?? "").trim().replace(",", "."); return x === "" || isNaN(Number(x)) ? undefined : Number(x); };
// Prüfmittel im Bericht kurz und mit Nr. (Patrick 27. November 2026: „soll mit Nr. dort stehen,
// aber Grenzlehrdorn abkürzen, allgemein solche Begriffe abkürzen; Messuhr soll Messuhr digital
// heissen, im Bericht, in der Verwaltung sein lassen“). Gespeichert bleibt der volle Text,
// damit Checkliste und Ausbuchen die Lehren weiter erkennen; gekürzt wird nur beim Anzeigen.
const KURZ = [
  [/gewinde-?\s*lehr-?\s*dorn/gi, "GewLD"], [/gewinde-?\s*lehr-?\s*ring/gi, "GewLR"],
  [/grenz-?\s*lehr-?\s*dorn/gi, "GLD"], [/grenz-?\s*rachen-?\s*lehre/gi, "GRL"],
  [/lehr-?\s*dorn/gi, "LD"], [/lehr-?\s*ring/gi, "LR"], [/kontroll-?\s*ring/gi, "KR"],
  [/bügel-?\s*messschraube/gi, "BMS"], [/innen-?\s*messschraube/gi, "IMS"],
  [/\bmessuhr\b(?!\s*digital)/gi, "Messuhr digital"],
];
export function pmKurz(text) {
  let t = String(text || "");
  for (const [re, k] of KURZ) t = t.replace(re, k);
  return t.replace(/\s+/g, " ").trim();
}
export const pmAnzeige = (z) => [z && z.pm_nr, pmKurz(z && z.pm)].filter(Boolean).join(" ");

export function tolVon(z) {
  const h = String((z && z.tol) || "").trim();
  let auto = null;
  if (h) {
    const k = /^(≤|<=|max\.?)\s*([\d.,]+)$/i.exec(h);
    auto = k ? { min: null, max: Number(k[2].replace(",", ".")), einheit: "" } : toleranz(h);
  } else auto = toleranz(z && z.soll);
  const mi = zahlOder(z && z.tol_min), ma = zahlOder(z && z.tol_max);
  if (mi === undefined && ma === undefined) return auto;
  const min = mi !== undefined ? mi : auto ? auto.min : null;
  const max = ma !== undefined ? ma : auto ? auto.max : null;
  if (min === null && max === null) return null;
  return { min, max: max === null || max === undefined ? Infinity : max, einheit: (auto && auto.einheit) || "" };
}

export function toleranzText(t) {
  if (!t) return "";
  const e = t.einheit || "";
  if (t.min === null) return "≤ " + t.max + e;
  if (t.max === Infinity) return "≥ " + t.min + e;
  return t.min + e + " … " + t.max + e;
}

// Ist-Wert gegen die Toleranz: "gut", "schlecht" oder "" (nicht prüfbar)
export function istPruefen(ist, t) {
  const s = String(ist ?? "").trim();
  if (!s) return "";
  if (/^(n\.?\s*i\.?\s*o\.?|nok|nicht\s*i\.?\s*o|nicht\s*ok|schlecht|ausschuss)\b/i.test(s)) return "schlecht";
  if (/^(ok|i\.?\s*o\.?|gut)\b/i.test(s)) return "gut";
  if (!t) return "";
  const v = zahl(s);
  if (v === null) return "";
  const eps = 1e-9;
  if (/^<|kleiner/i.test(s)) return t.max !== null && v <= t.max + eps ? "gut" : "";
  if (t.min !== null && v < t.min - eps) return "schlecht";
  if (t.max !== null && v > t.max + eps) return "schlecht";
  return "gut";
}

// ---------- Lehren und Messmittel aus der letzten Spalte ----------
const LEHRE_RE = /lehr|kontrollring|grenzdorn|gewinde-?\s*(ring|dorn)/i;
const KEIN_MESSMITTEL = /^(material|kernbohrung|siehe|vgl|ø|visuell|sichtprüfung)/i;
// Seit 1.838.0 (Patrick 25. November 2026): Prüfstifte gibt es einfach, sie
// zählen weder beim Checken noch beim Ausbuchen. Messgeräte, die sowieso an
// ihrem Platz stehen (Isoma, Mikrometer, Messuhr, Fühlhebelmessuhr, Keyence),
// müssen nicht extra zum Checken in der Liste stehen.
const STIFT_RE = /prüfstift|pruefstift|\bstifte?\b/i;
const SELBST_RE = /isoma|mikrometer|messschraube|messuhr|fühlhebel|fuehlhebel|keyence|messmikroskop/i;

// Zusätze, die nur sagen, wie oft ein Mass am Teil vorkommt („2 x“, „2x“, „(3x)“,
// „li + re“, „beidseitig“, „2 Stellen“), gehören nicht zum Mass. Seit 1.1098.1 (Patrick
// 6. Dezember 2026: „Grenzlehrdorn Ø 0.8 F7 2 x“ war „nicht in der Prüfmittelverwaltung“,
// weil die 2 als Zahl mitgesucht wurde).
const ANZAHL_HINTEN = /\s+\(?\s*(\d+\s*[x×]|li\.?\s*(\+|\/|u\.?|und|&)\s*re\.?|re\.?\s*(\+|\/|u\.?|und|&)\s*li\.?|beidseit\w*|\d+\s*-?\s*(stellen|fach|mal))\s*\)?\s*$/i;
const ANZAHL_VORNE = /^\s*\(?\s*\d+\s*[x×]\s*\)?\s+(?=\S)/i;
export function ohneAnzahl(t) {
  let s = String(t || "").trim(), vorher;
  do { vorher = s; s = s.replace(ANZAHL_HINTEN, "").replace(ANZAHL_VORNE, "").trim(); } while (s !== vorher);
  return s;
}
// Zollgewinde wie „2-56 UNC-2B“ oder „#4-40“: Grösse und Gänge je Zoll, ganze Zahlen.
// Ohne „UN…“ zählt „2-56“ nur dann als Gewinde, wenn die zweite Zahl viel grösser ist
// (sonst ist es ein Bereich wie „1-2“), und nur bei Lehren (seit 1.1098.1: „Lehre
// ausgebucht: Ø 2.000 / 56.000“ statt Gewindelehre 2-56).
function zollGewinde(t, auchOhneUn) {
  const s = String(t || "");
  const m = /(?:^|[^\d.,])#?\s*(\d{1,2})\s*-\s*(\d{2,3})(?![\d.,])\s*(UNC|UNF|UNEF|UNS|UN)?/i.exec(s);
  if (!m) return "";
  if (!m[3] && !(auchOhneUn && Number(m[2]) >= 4 * Math.max(1, Number(m[1])))) return "";
  return m[1] + "-" + m[2];
}

export function lehrenAus(vorlage) {
  const lehren = new Map(), mess = new Map();
  for (const zl of vorlage.zeilen || []) {
    const pm = String(zl.pm || "").trim();
    if (!pm || STIFT_RE.test(pm)) continue;
    if (LEHRE_RE.test(pm)) {
      // Vermerke wie „ausgebucht“ oder „/ Vis:“ aus der Excel-Spalte gehören nicht zum Namen
      const roh = ohneAnzahl(pm.replace(/\s*\/?\s*vis\.?\s*:?\s*$/i, "").replace(/\s+ausgebucht\b\s*:?/i, " ").replace(/\s*:\s*$/, "").trim());
      const name = roh.replace(/\s*[ØøD]?\s*\d+(?:[.,]\d+)?\s*(?:[A-Za-z]{1,2}\d{1,2})?\s*(\/\s*\d+(?:[.,]\d+)?)?\s*$/, "").trim() || roh || pm;
      let mass = (/(\d+(?:[.,]\d+)?\s*\/\s*\d+(?:[.,]\d+)?)/.exec(roh) || [])[1] || "";
      const zoll = !mass ? zollGewinde(zl.soll, true) : "";
      const t = zoll ? null : tolVon(zl);
      // Seit 1.872.0 zählt auch ein Soll wie „M 1.6 2 x“ (mit Leerzeichen) als Gewinde,
      // auch wenn in der Spalte nur „Lehre“ steht (Patrick 26. November 2026).
      if (zoll) mass = ohneAnzahl(String(zl.soll || "").replace(/^\s*Ø\s*/, "")) || zoll;
      else if (!mass && (/gewinde/i.test(pm) || /^\s*M\s*\d/i.test(String(zl.soll || "")))) mass = ohneAnzahl(zl.soll).replace(/^M\s+(?=\d)/i, "M");
      else if (!mass && t && t.min !== null) mass = "Ø " + t.min.toFixed(3) + " / " + t.max.toFixed(3);
      else if (!mass && t) mass = "≤ " + t.max;
      if (!mass) mass = ohneAnzahl(zl.soll);
      mass = mass.replace(/\s+/g, " ");
      // Gleiche Lehre für dasselbe Soll nur einmal (Nr. 07 und 41 bei 10844-0049)
      const key = (name + "|" + (t ? toleranzText(t) : mass)).toLowerCase();
      const da = lehren.get(key);
      const vonHand = /\d\s*\/\s*\d/.test(pm);
      if (da) { da.nr.push(zl.nr || "–"); if (vonHand && !da.vonHand) { da.mass = mass; da.vonHand = true; } if (!da.pmId && zl.pm_id) da.pmId = zl.pm_id; }
      else lehren.set(key, { name, mass, soll: zl.soll, nr: [zl.nr || "–"], vonHand, ...(zl.pm_id ? { pmId: zl.pm_id } : {}) });
    } else if (!KEIN_MESSMITTEL.test(pm) && !SELBST_RE.test(pm)) {
      const w = pm.split(/[\/Ø(]/)[0].trim();
      if (!w) continue;
      const k = w.toLowerCase();
      if (mess.has(k)) mess.get(k).nr.push(zl.nr || "–");
      else mess.set(k, { name: w, nr: [zl.nr || "–"] });
    }
  }
  return { lehren: [...lehren.values()], messmittel: [...mess.values()] };
}

// Passt ein Prüfmittel aus der Prüfmittelverwaltung zu einer Lehre?
// Seit 1.838.0 sucht die App selbst in allen Prüfmitteln (Patrick 25.
// November 2026: „es soll das Mittel selber suchen aus allen Mitteln, die wir
// haben“): Grenzlehrdorne über die Grenzen aus dem Nennmass („15 H9 +0.043“
// = 15.000 … 15.043, „10.1 E9 +0.075/+0.032“ = 10.132 … 10.175), Gewinde über
// M-Grösse und Steigung, Ring oder Dorn, sonst gleiche Zahlen (Kontrollring).
// Im Schrank zuerst.
const zahlenIn = (t) => (String(t || "").match(/\d+(?:[.,]\d+)?/g) || []).map((x) => n(x));
function gewindeVon(t) {
  const m = /\bM\s*(\d+(?:[.,]\d+)?)(?:\s*x\s*(\d+(?:[.,]\d+)?))?/i.exec(String(t || ""));
  return m ? "M" + n(m[1]) + (m[2] ? "x" + n(m[2]) : "") : "";
}
function grenzenPm(p) {
  const s = String(p.nennmass || p.mass || "").trim();
  // „5.028 / 5.034“: Gut- und Ausschussmass direkt (Patrick 27. November 2026: Grenzlehrdorne
  // in der Verwaltung stehen oft so und wurden darum nie gefunden)
  const gm = /^Ø?\s*(\d+[.,]\d+)\s*[\/–]\s*(\d+[.,]\d+)\b/.exec(s);
  if (gm && n(gm[2]) > n(gm[1]) && n(gm[2]) - n(gm[1]) < 1) return { min: n(gm[1]), max: n(gm[2]) };
  const m = /^Ø?\s*(\d+(?:[.,]\d+)?)\s*(?:[A-Za-z]{1,2}\d{1,2})?\s*(.*)$/.exec(s);
  if (!m) return null;
  const nenn = n(m[1]);
  const pm = /(?:\+\s*\/\s*-|±)\s*(\d+(?:[.,]\d+)?)/.exec(m[2]);
  if (pm) return { min: rund(nenn - n(pm[1])), max: rund(nenn + n(pm[1])) };
  const ab = [...m[2].matchAll(/([+-])\s*(\d+(?:[.,]\d+)?)/g)].map((x) => (x[1] === "-" ? -1 : 1) * n(x[2]));
  if (!ab.length) return null;
  if (ab.length === 1) ab.push(0);
  return { min: rund(nenn + Math.min(...ab)), max: rund(nenn + Math.max(...ab)) };
}
function grenzenLehre(lehre) {
  const m = /(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/.exec(String(lehre.mass || ""));
  if (m) {
    const stellen = Math.max(...[m[1], m[2]].map((x) => (x.split(/[.,]/)[1] || "").length));
    return { min: n(m[1]), max: n(m[2]), spiel: 0.5 * Math.pow(10, -stellen) + 0.0006 };
  }
  const t = toleranz(lehre.soll);
  // aus dem Soll gerechnet: ähnlich statt genau gleich (Patrick: „ähnlich suchen“)
  return t && t.min !== null ? { min: t.min, max: t.max, spiel: 0.0021 } : null;
}
const istStift = (p) => STIFT_RE.test((p.typ || "") + " " + (p.bezeichnung || ""));

export function pruefmittelFuer(lehre, liste, hoco) {
  // Im Masse-Blatt fest gewähltes Mittel (seit 1.897.0) zuerst, sonst wie bisher suchen
  // Seit 1.1119.0 (Patrick 7. Dezember 2026: „bei GLD und Lehre soll das Mass entscheidend
  // sein; steht eine Nr. dabei, ist es eine Empfehlung, aber wenn nicht möglich, muss man es
  // akzeptieren, weil sie woanders genutzt wird“): das gewählte Mittel steht nur zuerst,
  // jedes andere mit gleichem Mass passt ebenso. Ist es nicht da, gilt einfach das Mass.
  if (lehre && lehre.pmId) {
    const x = (liste || []).find((p) => p.id === lehre.pmId && (!p.status || p.status === "aktiv"));
    const rest = pruefmittelFuer({ ...lehre, pmId: null }, liste, hoco).filter((p) => !x || p.id !== x.id);
    return x ? [x, ...rest] : rest;
  }
  const name = String(lehre.name || "");
  // „2 x“, „li + re“ usw. stören die Suche nicht (seit 1.1098.1)
  lehre = { ...lehre, mass: ohneAnzahl(lehre.mass), soll: ohneAnzahl(lehre.soll) };
  const zoll = zollGewinde(lehre.mass, true) || zollGewinde(lehre.soll, true);
  const gew = zoll ? "" : /gewinde/i.test(name) || /^\s*M\s*\d/i.test(String(lehre.mass || "")) || /^\s*M\s*\d/i.test(String(lehre.soll || ""))
    ? gewindeVon(lehre.mass || lehre.soll) || gewindeVon(lehre.soll) : "";
  const ring = /ring/i.test(name) ? true : /dorn/i.test(name) ? false : null;
  const g = gew || zoll ? null : grenzenLehre(lehre);
  const soll = zahlenIn(lehre.mass);
  // ISO-Passung wie „F7“ muss beim Suchen über die Zahlen gleich sein, wenn das Prüfmittel
  // eine hat, sonst passt „0.8 F7“ auch zu „0.8 P7“ oder „0.8 G7“
  const passung = (/\d\s*([A-Za-z]{1,2}\d{1,2})\b/.exec(String(lehre.mass || "")) || [])[1] || "";
  const treffer = (liste || []).filter((p) => {
    if (p.status && p.status !== "aktiv") return false;
    if (istStift(p)) return false;
    const art = (p.typ || "") + " " + (p.bezeichnung || "");
    if (hoco && p.hoco && String(p.hoco).includes(hoco)) return true;
    if (zoll) {
      if (!/gewinde/i.test(art) && !/\bUN/i.test((p.nennmass || "") + " " + (p.mass || ""))) return false;
      if (ring !== null && /ring/i.test(art) !== ring) return false;
      return zollGewinde(p.nennmass || p.mass || p.bezeichnung, true) === zoll;
    }
    if (gew) {
      if (!/gewinde/i.test(art)) return false;
      if (ring !== null && /ring/i.test(art) !== ring) return false;
      const pg = gewindeVon(p.nennmass || p.mass || p.bezeichnung);
      if (!pg) return false;
      // „M5“ in der Lehre passt zu „M5“ und „M5x0.8“ (Regelgewinde)
      return pg === gew || (!/x/.test(gew) && pg.split("x")[0] === gew);
    }
    if (g && /lehrdorn|grenzdorn|lehrring|grenzring|rachenlehre|kontrollring/i.test(art) && !/gewinde/i.test(art)) {
      const pg = grenzenPm(p);
      if (pg) return Math.abs(pg.min - g.min) <= g.spiel && Math.abs(pg.max - g.max) <= g.spiel;
    }
    if (/gewinde/i.test(art)) return false;
    const ptext = (p.nennmass || "") + " " + (p.mass || "") + " " + (p.bezeichnung || "");
    // steht beim Prüfmittel gar keine Passung, entscheiden wie bisher die Zahlen
    if (passung && /\d\s*[A-Za-z]{1,2}\d{1,2}\b/.test(ptext) && !new RegExp("\\d\\s*" + passung + "\\b").test(ptext)) return false;
    const ist = zahlenIn(ptext);
    return soll.length > 0 && soll.every((v) => ist.some((x) => Math.abs(x - v) < 0.0005));
  });
  const rang = (p) => (p.ort_art === "schrank" ? 0 : p.ort_art ? 1 : 0);
  return treffer.sort((a, b) => rang(a) - rang(b) || String(a.nr || "").localeCompare(String(b.nr || "")));
}

// Wo liegt ein Prüfmittel? Kurzer Text für Checkliste und QS-Fenster
export function pmOrtText(p) {
  return { schrank: "im Schrank", maschine: "an einer Maschine", rueckgabe: "in der Rückgabekiste", extern: "extern" }[p && p.ort_art] || "";
}

// Alle Prüfmittel lesen, für alle ausser Externen und Dienst (Funktion
// pruefmittel_suchen_lesen, nur Nr., Mass und Ort), seitenweise je 1'000.
// Admins notfalls direkt aus der Tabelle.
export async function pruefmittelAlleLaden() {
  const holen = async (q) => {
    const alle = [];
    for (let ab = 0; ab < 20000; ab += 1000) {
      const { data, error } = await alt.zeitlimit(q().range(ab, ab + 999), 15000, "Prüfmittel");
      if (error) throw error;
      alle.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return alle;
  };
  try { return await holen(() => alt.db.rpc("pruefmittel_suchen_lesen")); }
  catch (e) {
    if (!alt.istAdmin()) return [];
    try { return await holen(() => alt.db.from("pruefmittel").select("*").order("id")); }
    catch (_) { return []; }
  }
}

// ---------- Datenbank ----------
// Seitenweise je 1'000, die Datenbank gibt nie mehr auf einmal (25. November 2026)
export async function dateienLaden(hoco) {
  const alle = [];
  for (let ab = 0; ab < 50000; ab += 1000) {
    let q = alt.db.from("pruefbericht_dateien").select("*").order("hoco_nr").order("id").range(ab, ab + 999);
    if (hoco) q = q.eq("hoco_nr", hoco);
    const { data, error } = await alt.zeitlimit(q, 15000, "Prüfberichte");
    if (error) throw error;
    alle.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return alle;
}

export async function protokolleLaden(hoco) {
  let q = alt.db.from("pruefprotokolle").select("*").order("erstellt_am", { ascending: false });
  if (hoco) q = q.eq("hoco_nr", hoco);
  const { data, error } = await alt.zeitlimit(q, 15000, "Prüfprotokolle");
  if (error) throw error;
  return data || [];
}

// Vorlage einer HOCO Nr. aus ihren Dateien, im Speicher gemerkt je Adresse
const gelesen = new Map();
export async function dateiLesen(d) {
  if (gelesen.has(d.url)) return gelesen.get(d.url);
  const p = (async () => {
    const r = await fetch(d.url, { cache: "no-cache" });
    if (!r.ok) throw new Error("Datei nicht ladbar (" + r.status + ")");
    const { excelRoh } = await import("../einrichtblatt/excelEinlesen.js");
    const b = berichtAusExcel(await excelRoh(new Uint8Array(await r.arrayBuffer()), { formeln: true }));
    if (!b.seite && d.seite) b.seite = d.seite;
    return b;
  })();
  gelesen.set(d.url, p);
  p.catch(() => gelesen.delete(d.url));
  return p;
}

// Eine Seite, die sich nicht lesen lässt, verdirbt nicht die anderen: sie steht
// dann nur unter „teilweise“
export async function vorlageLaden(dateien) {
  const r = await Promise.allSettled(dateien.map(dateiLesen));
  const gut = r.filter((x) => x.status === "fulfilled").map((x) => x.value);
  if (!gut.length) throw (r[0] && r[0].reason) || new Error("keine Datei");
  const v = vorlageAus(gut);
  await bilderZeigen(v.zeilen);
  r.forEach((x, i) => { if (x.status === "rejected") v.teilweise.push((dateien[i].name || "Seite") + " nicht lesbar"); });
  return v;
}

// Von Hand hochladen: liest die Datei zuerst, damit HOCO Nr. und Seite stimmen
export async function dateiHochladen(datei) {
  const { excelRoh } = await import("../einrichtblatt/excelEinlesen.js");
  const daten = new Uint8Array(await datei.arrayBuffer());
  const b = berichtAusExcel(await excelRoh(daten, { formeln: true }));
  const hoco = hocoAus(b.kopf.hoco) || hocoAus(datei.name);
  if (!hoco) throw new Error(datei.name + ": keine HOCO Nr. gefunden");
  const endung = (datei.name.split(".").pop() || "xlsx").toLowerCase();
  const ablage = "pruefberichte/" + hoco + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + endung;
  const { error: fu } = await alt.db.storage.from("zeichnungen").upload(ablage, datei, { upsert: false });
  if (fu) throw fu;
  const url = alt.db.storage.from("zeichnungen").getPublicUrl(ablage).data.publicUrl;
  // Gleiche HOCO Nr. und Seite: die neue Datei ersetzt die alte
  const { data: vorher } = await alt.db.from("pruefbericht_dateien").select("*").eq("hoco_nr", hoco);
  const gleich = (vorher || []).filter((v) => (v.seite || null) === (b.seite || null) && v.quelle === "hand");
  const { data, error } = await alt.db.from("pruefbericht_dateien").insert({
    hoco_nr: hoco, name: datei.name, url, ablage, seite: b.seite || null, quelle: "hand",
    geaendert: datei.lastModified ? new Date(datei.lastModified).toISOString() : null,
  }).select().single();
  if (error) throw error;
  if (gleich.length) await alt.db.from("pruefbericht_dateien").delete().in("id", gleich.map((v) => v.id));
  return { zeile: data, ersetzt: gleich, bericht: b };
}

// ---------- Prüfung in den Stammdaten (seit 1.779.0, Wunsch Patrick
// 24. November 2026: „was wo gemacht werden muss, wird bei Stammdaten
// definiert“, „Excel hochladen nur per Stammdaten, neue sollen dort gleich
// ausgefüllt werden“). Tabelle pruef_stamm aus sql/pruef-stamm.sql:
// je HOCO Nr. die nötigen Arten, AQL-Vorgabe, Masse und Kopf. Das Excel
// zeigt die App nie, es füllt nur einmal die Masse. ----------
export async function stammLaden(hoco) {
  if (hoco) {
    const { data, error } = await alt.zeitlimit(alt.db.from("pruef_stamm").select("*").eq("hoco_nr", hoco), 15000, "Prüfung Stammdaten");
    if (error) throw error;
    return (data || [])[0] || null;
  }
  // Alle seitenweise je 1'000 (seit 1.1080.0): der Server gibt höchstens 1'000 Zeilen je
  // Abfrage, darüber fehlten HOCO Nummern und standen fälschlich als „Anlegen“ da
  const alle = [];
  for (let ab = 0; ab < 50000; ab += 1000) {
    const { data, error } = await alt.zeitlimit(alt.db.from("pruef_stamm").select("*").order("hoco_nr").range(ab, ab + 999), 15000, "Prüfung Stammdaten");
    if (error) throw error;
    alle.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return alle;
}

// Kopf des Prüfberichts und Stammdaten der HOCO Nr. hängen zusammen (seit 1.938.0,
// Patrick 27. November 2026: „die Sachen, die oben stehen, sollen so in Stammdaten
// eingebaut werden; wenn dort was geändert wird, soll es mitändern, ausser Index,
// dann soll es fragen, ob ein neuer Index entsteht“). Artikel, Zeichnung und Index
// kommen aus hoco_parts; ein Index, den man im Prüfbericht bewusst anders liess
// (index_eigen), bleibt. Allg. Toleranz steht nur im Prüfbericht-Kopf (pruef_stamm).
async function teilAngaben(hoco) {
  try {
    const { data } = await alt.db.from("hoco_parts").select("bezeichnung, zeichnungs_nr, index_nr").eq("hoco_nr", hoco).maybeSingle();
    return data || null;
  } catch (_) { return null; }
}
export function kopfMitTeil(kopf, tp) {
  const k = { ...(kopf || {}) };
  if (!tp) return k;
  if (tp.bezeichnung) k.bezeichnung = tp.bezeichnung;
  if (tp.zeichnungs_nr) k.zeichnung = tp.zeichnungs_nr;
  if (tp.index_nr && !k.index_eigen) k.index = tp.index_nr;
  return k;
}
// Beim Speichern im Prüfbericht: Artikel und Zeichnung gehen in die Stammdaten,
// ein anderer Index nur nach Rückfrage. Gibt den Kopf zum Speichern zurück.
export async function kopfInStammdaten(hoco, kopf) {
  const k = { ...(kopf || {}) };
  const tp = await teilAngaben(hoco);
  if (!tp || !alt.darfSchreiben() || alt.istExtern()) return k;
  const neu = {};
  const bez = String(k.bezeichnung || "").trim(), zei = String(k.zeichnung || "").trim(), idx = String(k.index || "").trim();
  if (bez && bez !== (tp.bezeichnung || "")) neu.bezeichnung = bez;
  if (zei && zei !== (tp.zeichnungs_nr || "")) neu.zeichnungs_nr = zei;
  if (idx && idx !== (tp.index_nr || "")) {
    const ja = await alt.nachfragen({ titel: "Neuer Index?",
      text: "Im Prüfbericht steht Index " + idx + ", in den Stammdaten von " + hoco + " " + (tp.index_nr ? "Index " + tp.index_nr : "noch keiner") + ". Entsteht damit ein neuer Index?",
      bestaetigen: "Ja, neuer Index " + idx, abbrechen: "Nein, nur im Prüfbericht" });
    if (ja) { neu.index_nr = idx; delete k.index_eigen; } else k.index_eigen = true;
  } else if (idx === (tp.index_nr || "")) delete k.index_eigen;
  if (!Object.keys(neu).length) return k;
  const vorher = {};
  for (const f of Object.keys(neu)) vorher[f] = tp[f] ?? null;
  const { error } = await alt.db.from("hoco_parts").update(neu).eq("hoco_nr", hoco);
  if (error) { alt.meldung("Stammdaten nicht nachgeführt: " + (error.message || error), "warn"); return k; }
  alt.merkeSchritt("Stammdaten " + hoco + " aus dem Prüfbericht", [alt.rueckSetz("hoco_parts", vorher, { hoco_nr: hoco })]);
  return k;
}

// Stamm einer HOCO Nr. mit Masse: gespeicherte, sonst still aus den
// früher abgelegten Excel-Vorlagen (Ordner oder von Hand vor 1.779.0)
export async function stammMitMassen(hoco, idx) {
  const [st0, tp] = await Promise.all([stammLaden(hoco).catch((f) => { if (fehltTabelle(f)) return null; throw f; }), teilAngaben(hoco)]);
  const st = st0 ? { ...st0, kopf: kopfMitTeil(st0.kopf, tp) } : st0;
  // gespeicherte Masse mit Fehlern des alten Tools (Tilden, ú…û) beim Laden bereinigen
  const sauber = (z) => (z && typeof z.soll === "string" && /~|⌀/.test(z.soll) ? { ...z, soll: symbolUmwandeln(z.soll) } : z);
  // Früherer Index (seit 1.1126.0): seine eigenen Masse aus dem Archiv
  const ae = idx && st0 && !istAktuellerIndex(st0, idx) ? archivEintrag(st0, idx) : null;
  if (ae && (ae.zeilen || []).length) {
    const { bestaetigt: _b, ...k } = ae.kopf || {};
    return { ...st, zeilen: fortlaufend(eindeutigeIds(nachProdAbsaetze(ae.zeilen.map(sauber)))),
      kopf: { ...kopfMitTeil(k, tp), index: archivSchluessel(st0, idx) }, aus: "stamm", archivIndex: archivSchluessel(st0, idx) };
  }
  if (st && (st.zeilen || []).length) return { ...st, zeilen: fortlaufend(eindeutigeIds(nachProdAbsaetze(st.zeilen.map(sauber)))), aus: "stamm" };
  const dateien = await dateienLaden(hoco).catch(() => []);
  if (!dateien.length) return st ? { ...st, aus: "stamm" } : tp ? { hoco_nr: hoco, arten: [], aql: null, niveau: null, zeilen: [], kopf: kopfMitTeil({}, tp), aus: "neu" } : null;
  try {
    const v = await vorlageLaden(dateien);
    return { hoco_nr: hoco, arten: (st && st.arten) || [], aql: st && st.aql, niveau: st && st.niveau,
      zeilen: v.zeilen, kopf: kopfMitTeil({ ...(v.kopf || {}), ...((st0 && st0.kopf) || {}) }, tp), aus: "excel" };
  } catch (_) { return st ? { ...st, aus: "stamm" } : null; }
}

// ---------- Prüfmasse bestätigen mit Visum (seit 1.1026.0, wie „EB OK“ beim
// Einrichtblatt; Wunsch Patrick 2. Dezember 2026: „man soll erkennen können,
// dass es bestätigt wurde durch eine Person, soll dann Visum ersichtlich sein;
// wenn es trotzdem nicht stimmt, soll es bearbeitet werden und dann neues Visum
// von neuerer Person“). Steht in pruef_stamm.kopf.bestaetigt als
// { am, von, visum, name, index }, darum braucht es kein neues SQL.
// Ändern sich danach Masse oder Kopf, fällt die Bestätigung weg und es braucht
// ein neues Visum; Arten, AQL und Niveau ändern daran nichts. ----------
export const bestaetigungVon = (st) => (st && st.kopf && st.kopf.bestaetigt && st.kopf.bestaetigt.am ? st.kopf.bestaetigt : null);
// Gleich, ohne Schlüssel mit „_“ (Bilder nur zum Ansehen), leere Werte und Reihenfolge der Schlüssel
// Die AQL-Wahl (Häkchen AQL je Mass, AQL-Vorlage im Kopf) ändert keine Prüfmasse und
// nimmt darum das Visum „Prüfmasse OK“ nicht weg (seit 1.1089.0)
function vergleichText(x) {
  if (Array.isArray(x)) return "[" + x.map(vergleichText).join(",") + "]";
  if (x && typeof x === "object") return "{" + Object.keys(x).filter((k) => k[0] !== "_" && k !== "bestaetigt" && k !== "aql" && k !== "aqlVorlage" && x[k] != null && x[k] !== "" && x[k] !== false)
    .sort().map((k) => JSON.stringify(k) + ":" + vergleichText(x[k])).join(",") + "}";
  return JSON.stringify(x == null ? "" : String(x));
}
function bestaetigungNachfuehren(zeile, alt0) {
  const neuKopf = zeile.kopf;
  const b = bestaetigungVon(alt0);
  // Neu bestätigt (stammBestaetigen): so lassen. Eine mitgeschickte alte Bestätigung
  // (z. B. Kopf aus den Stammdaten mit geänderter Allg. Toleranz) zählt nicht.
  const nb = neuKopf && neuKopf.bestaetigt;
  if (nb && nb.am && (!b || nb.am !== b.am)) return;
  if (!b) { if (nb) zeile.kopf = { ...neuKopf, bestaetigt: null }; return; }
  const geaendert = (zeile.zeilen && vergleichText(zeile.zeilen) !== vergleichText(alt0.zeilen || []))
    || (neuKopf && vergleichText(neuKopf) !== vergleichText(alt0.kopf || {}));
  if (geaendert) { if (neuKopf) zeile.kopf = { ...neuKopf, bestaetigt: null }; else zeile.kopf = { ...(alt0.kopf || {}), bestaetigt: null }; }
  else if (neuKopf) zeile.kopf = { ...neuKopf, bestaetigt: b };
}
// Visum der angemeldeten Person: Initialen aus dem Profil, sonst aus dem Namen (Ramona Jordi = RJ)
export function eigenesVisum() {
  const p = alt.profil || {};
  const i = String(p.initialen || "").toUpperCase().replace(/[.\s]/g, "");
  if (i) return i;
  return String(p.full_name || "").split(/[\s.-]+/).filter(Boolean).map((w) => w[0].toUpperCase()).join("");
}
export async function stammBestaetigen(hoco, visum, name, index) {
  const st = await stammLaden(hoco);
  const b = { am: new Date().toISOString(), von: (alt.profil && alt.profil.id) || null, visum, name: name || "", index: index || "" };
  // Ein früherer Index (seit 1.1126.0) hat seine eigene Bestätigung im Archiv
  const ak = archivSchluessel(st, index);
  if (ak && !istAktuellerIndex(st, index)) {
    const a = { ...indexArchiv(st) };
    a[ak] = { ...a[ak], kopf: { ...(a[ak].kopf || {}), bestaetigt: b } };
    await stammSpeichern(hoco, { kopf: { ...((st && st.kopf) || {}) } }, { archiv: a });
    return b;
  }
  await stammSpeichern(hoco, { kopf: { ...((st && st.kopf) || {}), bestaetigt: b } });
  return b;
}

// ---------- Protokoll mit noch nicht visierten Prüfmassen (seit 1.1030.0,
// Wunsch Patrick 2. Dezember 2026: „man soll PP auch nutzen können für Prüfungen,
// ohne dass es vorher geprüft wurde, aber beim Abschliessen fragt es, ob alle
// Masse okay sind (nur wenn kein Visum für die Vorlage vorhanden ist); es soll
// bevor man es ausfüllt gleich fragen, ob alle Masse stimmen“).
// Gibt null zurück, wenn die Prüfmasse bestätigt sind (dann keine Fragen),
// sonst { hoco, index }. Ohne Leserecht oder Stamm: wie unbestätigt. ----------
export async function masseOhneVisum(hoco, index) {
  let st = null;
  try { st = await stammLaden(hoco); } catch (_) { st = null; }
  if (bestaetigtFuer(st, index)) return null;
  return { hoco, index: index || (st && st.kopf && st.kopf.index) || "" };
}
// Hinweis beim Öffnen, bevor man ausfüllt: einmal je Protokoll und Sitzung.
// true = ausfüllen (oder schon bestätigt), false = „Zurück“ gedrückt.
const visumHinweisGezeigt = new Set();
const visumHinweisLaeuft = new Map();
export function visumHinweisStart(schluessel, hoco, index) {
  if (!schluessel || visumHinweisGezeigt.has(schluessel)) return Promise.resolve(true);
  // React ruft Effekte beim Entwickeln doppelt: nur ein Fenster je Protokoll
  if (visumHinweisLaeuft.has(schluessel)) return visumHinweisLaeuft.get(schluessel);
  const p = (async () => {
    const o = await masseOhneVisum(hoco, index);
    if (!o) return true;
    const ja = await alt.nachfragen({ titel: "Prüfmasse noch nicht bestätigt",
      text: "Die Prüfmasse von " + hoco + (o.index ? " Index " + o.index : "") + " haben noch kein Visum. Bitte zuerst prüfen, ob alle Masse stimmen (Soll, Toleranz, Prüfmittel). Beim Abschliessen wird nochmals gefragt.",
      bestaetigen: "Geprüft, ausfüllen", abbrechen: "Zurück" });
    if (ja) visumHinweisGezeigt.add(schluessel);
    return !!ja;
  })().finally(() => visumHinweisLaeuft.delete(schluessel));
  visumHinweisLaeuft.set(schluessel, p);
  return p;
}
// Frage beim Abschliessen: true = alle Masse stimmen, false = abbrechen, null = hat schon Visum
export async function visumFrageEnde(hoco, index, zusatz) {
  const o = await masseOhneVisum(hoco, index);
  if (!o) return null;
  return !!(await alt.nachfragen({ titel: "Stimmen alle Masse?",
    text: "Die Prüfmasse von " + hoco + (o.index ? " Index " + o.index : "") + " haben noch kein Visum. Sind alle Masse in Ordnung (Soll, Toleranz, Prüfmittel)?" + (zusatz ? " " + zusatz : ""),
    bestaetigen: "Ja, alle Masse stimmen", abbrechen: "Nein, noch nicht" }));
}

// ---------- Prüfmasse je Index (seit 1.1126.0, Wunsch Patrick 8. Dezember 2026:
// „Index soll von Auftrag kommen, falls neuer Index muss eine Prüfung gemacht werden
// durch QS, soll aber alle Berichte in einem anzeigen, aber mit Index wählbar“).
// pruef_stamm hat je HOCO Nr. eine Zeile mit den Massen des aktuellen Index. Kommt ein
// neuer Index dazu, wandern Masse und Kopf des bisherigen in kopf._indexe
// { "<Index>": { zeilen, kopf (mit eigener Bestätigung), am } }; so bleiben sie für
// Aufträge mit dem alten Index, ohne neues SQL. „_“ zählt beim Vergleich fürs Visum nicht.
export const idxNorm = (x) => String(x || "").trim().toUpperCase();
export const indexArchiv = (st) => {
  const a = st && st.kopf && st.kopf._indexe;
  return a && typeof a === "object" && !Array.isArray(a) ? a : {};
};
export const stammIndexVon = (st) => String((st && st.kopf && st.kopf.index) || "").trim();
// Leerer Index auf einer Seite gilt als gleich (wie bisher gleicherIndex)
export function istAktuellerIndex(st, idx) {
  const a = idxNorm(stammIndexVon(st)), b = idxNorm(idx);
  return !a || !b || a === b;
}
export function archivSchluessel(st, idx) {
  const n = idxNorm(idx);
  if (!n) return null;
  return Object.keys(indexArchiv(st)).find((k) => idxNorm(k) === n) || null;
}
export function archivEintrag(st, idx) {
  const k = archivSchluessel(st, idx);
  return k ? indexArchiv(st)[k] : null;
}
// Alle Indexe mit Massen: aktueller zuerst, dann die früheren
export function bekannteIndexe(st) {
  const l = [];
  const cur = stammIndexVon(st);
  if (cur && (st.zeilen || []).length) l.push(cur);
  for (const k of Object.keys(indexArchiv(st))) if (!l.some((x) => idxNorm(x) === idxNorm(k))) l.push(k);
  return l;
}
// Bestätigung „Prüfmasse OK“ für genau diesen Index (aktuell oder früher)
export function bestaetigtFuer(st, idx) {
  if (!istAktuellerIndex(st, idx)) {
    const e = archivEintrag(st, idx);
    const b = e && e.kopf && e.kopf.bestaetigt;
    return b && b.am ? b : null;
  }
  const b = bestaetigungVon(st);
  return b && (!idxNorm(b.index) || !idxNorm(idx) || idxNorm(b.index) === idxNorm(idx)) ? b : null;
}
// Beim Speichern: das Archiv kommt immer aus der Datenbank (nie aus einem alten Kopf im
// Blatt). Wechselt der Index des Stamms, wandern die bisherigen Masse ins Archiv.
function kopfMitArchiv(zeile, alt0, archiv) {
  const { _indexe, ...kopf } = zeile.kopf || {};
  let a = archiv ? { ...archiv } : { ...indexArchiv(alt0) };
  const ai = stammIndexVon(alt0), ni = String(kopf.index || "").trim();
  if (!archiv && alt0 && ai && ni && idxNorm(ai) !== idxNorm(ni) && (alt0.zeilen || []).length) {
    const { _indexe: _x, ...k0 } = alt0.kopf || {};
    for (const k of Object.keys(a)) if (idxNorm(k) === idxNorm(ai)) delete a[k];
    a[ai] = { zeilen: alt0.zeilen, kopf: k0, am: new Date().toISOString() };
  }
  // Der neue aktuelle Index steht nicht mehr im Archiv
  if (!archiv && ni) for (const k of Object.keys(a)) if (idxNorm(k) === idxNorm(ni)) delete a[k];
  if (Object.keys(a).length) kopf._indexe = a;
  return kopf;
}
// Masse eines früheren Index ändern: nur sein Eintrag im Archiv, der aktuelle bleibt.
// Ändert sich etwas, braucht er wieder ein Visum.
export async function archivSpeichern(hoco, idx, zeilen, kopf) {
  const st = await stammLaden(hoco);
  const a = { ...indexArchiv(st) };
  const key = archivSchluessel(st, idx) || String(idx || "").trim();
  const e0 = a[key] || {};
  const z = await zeilenFuerAblage(hoco, fortlaufend(zeilen));
  const { _indexe, bestaetigt, ...k } = kopf || {};
  k.index = key;
  const b0 = (e0.kopf || {}).bestaetigt || null;
  const gleich = vergleichText(z) === vergleichText(e0.zeilen || []) && vergleichText(k) === vergleichText(e0.kopf || {});
  a[key] = { ...e0, zeilen: z, kopf: { ...k, bestaetigt: gleich ? b0 : null }, am: new Date().toISOString() };
  await stammSpeichern(hoco, { kopf: { ...((st && st.kopf) || {}) } }, { archiv: a });
  return a[key];
}

export async function stammSpeichern(hoco, felder, { archiv } = {}) {
  const vorher = await alt.rueckSichern("pruef_stamm", { hoco_nr: hoco });
  const zeile = { hoco_nr: hoco, ...felder };
  // Neue HOCO Nr. (z. B. aus „Art. ohne Bericht“, seit 1.983.0): wie bei allen
  // anderen Erstteil und Endkontrolle, sonst stünde mit dem ersten Speichern nichts mehr an
  if (!(vorher && vorher.length) && !zeile.arten) zeile.arten = ["erstteil", "endkontrolle"];
  if (zeile.zeilen) zeile.zeilen = await zeilenFuerAblage(hoco, fortlaufend(zeile.zeilen));
  if (zeile.kopf) zeile.kopf = kopfMitArchiv(zeile, vorher && vorher[0], archiv);
  bestaetigungNachfuehren(zeile, vorher && vorher[0]);
  const { error } = await alt.db.from("pruef_stamm").upsert(zeile, { onConflict: "hoco_nr" });
  if (error) throw error;
  alt.merkeSchritt("Prüfung " + hoco + " ändern",
    vorher && vorher.length ? alt.rueckRein("pruef_stamm", vorher, "hoco_nr") : alt.rueckWeg("pruef_stamm", { hoco_nr: hoco }));
}

// Excel-Dateien (Seite 1/2, 2/2 …) im Gerät lesen: Masse und Kopf, ohne Ablage
export async function excelMasse(dateien) {
  const { excelRoh } = await import("../einrichtblatt/excelEinlesen.js");
  const berichte = [];
  for (const d of dateien) berichte.push(berichtAusExcel(await excelRoh(new Uint8Array(await d.arrayBuffer()), { formeln: true })));
  const v = vorlageAus(berichte);
  await bilderZeigen(v.zeilen);
  return v;
}

// ---------- Bilder der Masse (seit 1.867.0) ----------
// Aus dem Excel gelesen hat eine Zeile _bild {typ, endung, lesen}; zum
// Ansehen bekommt sie _bildUrl (blob:), gespeichert wird erst beim
// Speichern der Stammdaten (bild = Adresse in der Ablage).
export const bildVon = (z) => (z && (z.bild || z._bildUrl)) || "";
export async function bilderZeigen(zeilen) {
  for (const z of zeilen || []) {
    if (!z._bild || z._bildUrl) continue;
    try { z._bildUrl = URL.createObjectURL(new Blob([await z._bild.lesen()], { type: z._bild.typ })); } catch (_) { /* ohne Bild */ }
  }
}
// Ein Bild (Datei oder Blob) in die Ablage, gibt die Adresse
export async function massBildHochladen(hoco, datei, endung) {
  const e = endung || ((datei.type || "").split("/")[1] || "png").replace("jpeg", "jpg");
  const ablage = "pruefberichte/bilder/" + (hoco || "ohne") + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 7) + "." + e;
  const { error } = await alt.db.storage.from("zeichnungen").upload(ablage, datei, { upsert: false, contentType: datei.type || undefined });
  if (error) throw error;
  return alt.db.storage.from("zeichnungen").getPublicUrl(ablage).data.publicUrl;
}
// Vor dem Speichern: gelesene Bilder hochladen, Hilfsfelder weg
async function zeilenFuerAblage(hoco, zeilen) {
  const aus = [];
  for (const z of zeilen || []) {
    const x = { ...z };
    if (!x.bild && x._bild) {
      try {
        const daten = await x._bild.lesen();
        x.bild = await massBildHochladen(hoco, new Blob([daten], { type: x._bild.typ }), x._bild.endung);
      } catch (f) { alt.fehlerMerken && alt.fehlerMerken("Prüfmass Bild", String((f && f.message) || f)); }
    }
    for (const k of Object.keys(x)) if (k.startsWith("_")) delete x[k];
    aus.push(x);
  }
  return aus;
}

// Neue Kennung für eine von Hand dazugefügte Zeile
// Jede Zeile braucht eine eigene Kennung, sonst teilen sich zwei Zeilen die
// Messwerte (Patrick 30. November 2026: „wenn ich oben die ersten drei Zeilen
// ausfülle, ist unten auch ausgefüllt“). Doppelte Kennungen entstanden, wenn
// zwei Seiten eines alten Excel-Berichts dieselben Nr. hatten (01, 02, 03 …).
// Die erste Zeile behält ihre Kennung, damit gespeicherte Werte dort bleiben.
export function eindeutigeIds(zeilen) {
  const alle = new Set((zeilen || []).map((z) => z && z.id).filter((x) => x != null));
  const vergeben = new Set();
  return (zeilen || []).map((z) => {
    if (!z || z.id == null) return z;
    if (!vergeben.has(z.id)) { vergeben.add(z.id); return z; }
    let i = 2, id;
    do id = z.id + "_" + i++; while (alle.has(id) || vergeben.has(id));
    vergeben.add(id);
    return { ...z, id };
  });
}

export const zeilenId = (zeilen, z) => {
  const ids = new Set((zeilen || []).map((x) => x.id));
  let id = z && z.nr ? "n" + z.nr : "x1";
  let i = 1;
  while (ids.has(id)) id = (z && z.nr ? "n" + z.nr + "_" : "x") + (++i);
  return id;
};

// ---------- Arten von Berichten (seit 1.771.0, Wunsch Patrick 24. November 2026:
// „Teileprüfbericht, wo man 5 Teile für Erstteilprüfung oder Endkontrolle
// braucht … AQL … und LL Langläufer, wichtige Masse auf eine Liste und dann
// täglich stichprobenmässig kontrolliert“) ----------
export const ARTEN = [
  { id: "erstteil", name: "Erstteilprüfung", kurz: "Erstteil", text: "2 Teile, alle Masse" },
  { id: "endkontrolle", name: "Endkontrolle", kurz: "Endkontrolle", text: "2 Teile, alle Masse" },
  { id: "aql", name: "AQL-Stichprobe", kurz: "AQL", text: "Stichprobe nach Losgrösse (ISO 2859-1)" },
  { id: "ll", name: "LL Langläufer", kurz: "LL", text: "Wichtige Masse, Stichproben laufend" },
];
export const artVon = (id) => ARTEN.find((a) => a.id === id) || ARTEN[0];
// Bei der Endkontrolle wählt die QS-Leitung, ob es eine End- oder eine
// Zwischenkontrolle ist (seit 1.826.0, Wunsch Patrick 25. November 2026),
// gespeichert in kopf.kontrolle ("zwischen", sonst End)
export const istZwischen = (kopf) => (kopf || {}).art === "endkontrolle" && (kopf || {}).kontrolle === "zwischen";
export const artName = (kopf) => istZwischen(kopf)
  ? { id: "endkontrolle", name: "Zwischenkontrolle", kurz: "Zwischen", text: "Nur was jetzt zu prüfen ist" }
  : artVon((kopf || {}).art);
// Seit 1.1173.0 nur noch 2 Teile (Patrick 10. Dezember 2026: „es werden nur noch zwei Teile
// gemessen statt fünf“). Ältere Protokolle mit Werten in Teil 3 bis 5 zeigen so viele Spalten,
// wie sie gefüllt haben, damit nichts verschwindet.
export const TEILE = 2;
export function teileVon(werte) {
  // Im Prüfstand lässt sich die Zahl mit TEST.teile setzen (ältere Tests mit 5 Spalten)
  let n = (typeof window !== "undefined" && window.TEST && window.TEST.teile) || TEILE;
  for (const [k, a] of Object.entries(werte || {})) {
    if (k === "proben" || !Array.isArray(a)) continue;
    a.forEach((v, i) => { if (String(v ?? "").trim() && i + 1 > n) n = i + 1; });
  }
  return Math.min(n, 5);
}

// ---------- AQL nach ISO 2859-1, Einfach-Stichprobe, normale Prüfung ----------
// Kennbuchstabe aus der Losgrösse (Prüfniveau I, II, III)
const LOSE = [8, 15, 25, 50, 90, 150, 280, 500, 1200, 3200, 10000, 35000, 150000, 500000, Infinity];
const NIVEAU = {
  I: "AABCCDEFGHJKLMN", II: "ABCDEFGHJKLMNPQ", III: "BCDEFGHJKLMNPQR",
};
const BUCHST = "ABCDEFGHJKLMNPQR";
const UMFANG = [2, 3, 5, 8, 13, 20, 32, 50, 80, 125, 200, 315, 500, 800, 1250, 2000];
export const AQL_WERTE = [0.010, 0.015, 0.025, 0.040, 0.065, 0.10, 0.15, 0.25, 0.40, 0.65, 1.0, 1.5, 2.5, 4.0, 6.5, 10];
const FOLGE = [1, 2, 3, 5, 7, 10, 14, 21];

// Feld der Tabelle II-A: Zahl (Annahmezahl Ac) oder "u" / "d" (Pfeil hinauf / hinunter).
// Das Muster je Reihe: links vom Ac 0 Pfeil hinunter, rechts davon Pfeil
// hinauf, Pfeil hinunter, dann 1, 2, 3, 5, 7, 10, 14, 21, danach hinauf.
function feld(reihe, spalte) {
  const c0 = 14 - reihe; // A: Ac 0 bei AQL 6.5 … R: eine Spalte links von 0.010
  const d = spalte - c0;
  if (d < 0) return "d";
  if (d === 0) return 0;
  if (d === 1) return "u";
  if (d === 2) return "d";
  return d - 3 < FOLGE.length ? FOLGE[d - 3] : "u";
}

// AQL und Niveau eintippen statt wählen (seit 1.981.0, Wunsch Patrick
// 30. November 2026: „man soll es eingeben können statt auswählen“).
// Die Norm kennt nur die Stufen in AQL_WERTE: ein Wert dazwischen gilt als
// die nächst strengere Stufe (z. B. 2 → 1.5), damit nie zu locker geprüft wird.
export function aqlZahl(v) {
  const n = Number(String(v ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
}
export function aqlStufe(v) {
  const n = aqlZahl(v);
  if (n == null) return null;
  let st = AQL_WERTE[0];
  for (const a of AQL_WERTE) if (a <= n + 1e-9) st = a;
  return st;
}
// „1“, „i“, „2“ … → I, II, III; sonst null
export function niveauNorm(v) {
  const t = String(v ?? "").trim().toUpperCase();
  return { "1": "I", I: "I", "2": "II", II: "II", "3": "III", III: "III" }[t] || null;
}

// Prüfart (Stichprobenart) nach ISO 2859-1 (seit 1.1077.0, Wunsch Patrick
// 4. Dezember 2026: „AQL, Stichprobenart und so immer auswählen können“):
// normal (Tabelle 2-A), verschärft (2-B) oder reduziert (2-C).
export const PRUEFARTEN = [["normal", "normal"], ["verschaerft", "verschärft"], ["reduziert", "reduziert"]];
export function pruefartNorm(v) {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t) return null;
  if (/^(n|norm)/.test(t)) return "normal";
  if (/^(v|versch|tight)/.test(t)) return "verschaerft";
  if (/^(r|red)/.test(t)) return "reduziert";
  return null;
}
export const pruefartText = (v) => (PRUEFARTEN.find((x) => x[0] === (pruefartNorm(v) || "normal")) || PRUEFARTEN[0])[1];
// Verschärft: Ac/Re der Tabelle 2-B (0/1, 1/2, 2/3, 3/4, 5/6, 8/9, 12/13, 18/19)
const FOLGE_V = [1, 2, 3, 5, 8, 12, 18, 27];

// { buchstabe, n, ac, re, hundert, art } für Losgrösse, AQL, Niveau und Prüfart.
// Verschärft: gleiche Stichprobe wie normal, aber eine AQL-Stufe strenger
// (Tabelle 2-B ist Tabelle 2-A um eine Spalte verschoben, mit eigener Ac-Folge).
// Reduziert: Stichprobe zwei Kennbuchstaben kleiner (2-C, A/B/C = 2 Stück);
// seit ISO 2859-1:1999 ohne Lücke zwischen Ac und Re, also die Pläne der
// Tabelle 2-A mit dieser kleineren Stichprobe.
export function aqlPlan(los, aql, niveau = "II", art = "normal") {
  los = Math.floor(Number(los) || 0);
  niveau = niveauNorm(niveau) || "II";
  art = pruefartNorm(art) || "normal";
  const spalte = AQL_WERTE.indexOf(aqlStufe(aql));
  if (los < 2 || spalte < 0) return null;
  const nv = NIVEAU[niveau] || NIVEAU.II;
  const start = BUCHST.indexOf(nv[LOSE.findIndex((g) => los <= g)]);
  const vers = art === "verschaerft";
  let r = art === "reduziert" ? Math.max(0, start - 2) : start;
  for (let i = 0; i < 40; i++) {
    let f = feld(r, vers ? spalte - 1 : spalte);
    if (vers && typeof f === "number" && f > 0) f = FOLGE_V[FOLGE.indexOf(f)];
    if (f === "d") {
      if (r < BUCHST.length - 1) { r++; continue; }
      // Verschärft gibt es unter R noch S mit 3'150 Stück
      if (vers) return { buchstabe: BUCHST[start], n: Math.min(3150, los), ac: 1, re: 2, hundert: 3150 >= los, art };
      return null;
    }
    if (f === "u") { if (r > 0) { r--; continue; } return null; }
    const n = UMFANG[r];
    return { buchstabe: BUCHST[start], n: Math.min(n, los), ac: f, re: f + 1, hundert: n >= los, art };
  }
  return null;
}

// AQL-Vorgabe aus einem Text der ERP-Vorschriften lesen (seit 1.1077.0, Patrick
// 4. Dezember 2026: „es soll eins vorschlagen, wenn bei Vorschrift bei ERP was
// steht mit AQL“), z. B. „AQL 0.65 Red.“, „AQL 1,0 Niveau II verschärft“.
// { aql, niveau, art, text } oder null, wenn kein AQL darin steht.
export function aqlAusText(text) {
  for (const zeile of String(text || "").split(/\n/)) {
    const m = /\bAQL\b\s*[:=]?\s*(\d+(?:[.,]\d+)?)/i.exec(zeile);
    if (!m) continue;
    const rest = zeile.slice(m.index);
    const nv = /(?:prüf)?(?:niveau|level|stufe|pn)\s*[:=]?\s*(III|II|I|[123])\b/i.exec(rest)
      || /\bAQL\s*[:=]?\s*[\d.,]+\s*[\/,;]?\s*(III|II|I)\b/i.exec(rest);
    const art = /\b(red(?:\.|uziert|uced)?)(?![a-z])/i.test(rest) ? "reduziert"
      : /\b(versch(?:\.|ärft|aerft)?|tightened)(?![a-z])/i.test(rest) ? "verschaerft" : null;
    return { aql: aqlZahl(m[1]), niveau: nv ? niveauNorm(nv[1]) : null, art, text: zeile.trim() };
  }
  return null;
}
// Verlangen die Vorschriften des ERP-Artikels AQL oder LL? (seit 1.1083.0, Patrick 4. Dezember 2026:
// „AQL, LL wenn verlangt soll schon gelistet werden … nach ERP Vorschriften anzeigen“). Gesucht wird
// in allen Bereichen (zuerst Prüfvorgaben) nach „AQL“ bzw. „LL“ / „Langläufer“.
// → Map HOCO Nr. → { aql, ll }; ohne ERP-Recht oder Tabelle leer.
export function aqlLlAusVorschriften(vs) {
  const t = Object.entries(vs || {}).filter(([k]) => k !== "punkte")
    .map(([, v]) => (typeof v === "string" ? v : Array.isArray(v) ? v.join("\n") : "")).join("\n");
  return { aql: /\bAQL\b/i.test(t), ll: /\bLL\b|langl[äa]ufer/i.test(t) };
}

// Alle Hofer-Artikel, deren ERP-Vorschriften AQL verlangen (seit 1.1089.0, Patrick
// 6. Dezember 2026: „bei Vorlagen sollen auch die AQL-Vorlagen stehen, welche sicher
// existieren müssen, kannst ja im ERP nachschauen“). Der Server sucht grob nach „AQL“
// im Text der Vorschriften, hier wird genau geprüft und die Zeile mit AQL gelesen.
// → Map HOCO Nr. → { text, vorschlag } (vorschlag aus aqlAusText, kann null sein)
export async function aqlArtikelAusErp() {
  const aus = new Map();
  for (let ab = 0; ab < 20000; ab += 1000) {
    const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("nr, vorschriften:daten->vorschriften").eq("art", "hofer")
      .ilike("daten->>vorschriften", "%AQL%").order("nr").range(ab, ab + 999), 15000, "AQL-Artikel");
    if (r.error) throw r.error;
    for (const a of r.data || []) {
      // Der Prüfstand kennt den Pfad im select nicht und gibt die ganze Zeile
      const vs = a.vorschriften || (a.daten || {}).vorschriften || {};
      if (!aqlLlAusVorschriften(vs).aql || aus.has(a.nr)) continue;
      const reihe = ["pruef", ...Object.keys(vs).filter((k) => k !== "pruef" && k !== "punkte")];
      let vorschlag = null, text = "";
      for (const k of reihe) {
        const t = typeof vs[k] === "string" ? vs[k] : Array.isArray(vs[k]) ? vs[k].join("\n") : "";
        const x = aqlAusText(t);
        if (x) { vorschlag = x; break; }
        if (!text) { const z = t.split(/\n/).find((l) => /\bAQL\b/i.test(l)); if (z) text = z.trim(); }
      }
      aus.set(a.nr, { text: vorschlag ? vorschlag.text : text, vorschlag });
    }
    if (!r.data || r.data.length < 1000) break;
  }
  return aus;
}
// Nötige Prüfungen einer HOCO Nr. (seit 1.1091.0): Erstteil und Endkontrolle immer,
// AQL und LL nach den Vorschriften des ERP-Artikels (e = { aql, ll } aus aqlLlAusErp)
export const artenAusErp = (e) => ["erstteil", "endkontrolle", ...(e && e.aql ? ["aql"] : []), ...(e && e.ll ? ["ll"] : [])];
export async function aqlLlAusErp(hocos) {
  const aus = new Map();
  const liste = [...new Set((hocos || []).filter(Boolean))];
  for (let i = 0; i < liste.length; i += 150) {
    try {
      const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("nr, daten").eq("art", "hofer").in("nr", liste.slice(i, i + 150)), 10000, "Vorschriften");
      for (const a of (!r.error && r.data) || []) {
        const v = aqlLlAusVorschriften((a.daten || {}).vorschriften);
        const x = aus.get(a.nr) || { aql: false, ll: false };
        aus.set(a.nr, { aql: x.aql || v.aql, ll: x.ll || v.ll });
      }
    } catch (f) { /* ohne ERP: nur die Stammdaten zählen */ }
  }
  return aus;
}

// Vorschlag aus den Vorschriften des ERP-Artikels: zuerst die Prüfvorgaben, dann die übrigen Bereiche
export async function aqlAusErp(hoco) {
  if (!hoco) return null;
  try {
    const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("daten").eq("art", "hofer").eq("nr", hoco).limit(1), 8000, "Artikel");
    const vs = (!r.error && (r.data || [])[0] && ((r.data[0].daten || {}).vorschriften)) || {};
    const reihe = ["pruef", ...Object.keys(vs).filter((k) => k !== "pruef" && k !== "punkte")];
    for (const k of reihe) {
      const t = typeof vs[k] === "string" ? vs[k] : Array.isArray(vs[k]) ? vs[k].join("\n") : "";
      const a = aqlAusText(t);
      if (a && a.aql != null) return a;
    }
  } catch (f) { /* ohne ERP einfach kein Vorschlag */ }
  return null;
}

// Sperre vor „läuft“ (seit 1.783.0, Wunsch Patrick 24. November 2026:
// „zuerst der Bericht, ist mässig eine Sperre“): verlangen die Stammdaten
// der HOCO Nr. eine Erstteilprüfung, lässt sich der Auftrag erst auf
// „läuft“ stellen, wenn für genau diesen Auftrag (job_id, nicht nur dieselbe
// FA Nr.) eine abgeschlossen ist. Gestellt wird nie von selbst, nur von Hand.
// Fehlen Tabelle oder Leserecht (Externe), hält nichts auf.
export async function erstteilVorLaeuft(j) {
  if (!QS_NEU || !QS_SPERRE) return;
  if (!j || !j.id || !j.job_number || j.plan_status === "laeuft") return;
  // Erstteil verlangt seit 1.1091.0 jede HOCO Nr. (nötige Prüfungen kommen aus dem ERP)
  const r = await alt.db.from("pruefprotokolle").select("id, kopf, abgeschlossen_am").eq("job_id", j.id);
  if (r.error) return;
  const r2 = await alt.db.from("pruefprotokolle").select("id, kopf, abgeschlossen_am, entscheid").eq("job_id", j.id);
  const liste = r2.error ? (r.data || []) : (r2.data || []);
  // Seit 1.785.0 nur mit Freigabe
  const fertig = liste.some((p) => (p.kopf || {}).art === "erstteil" && p.abgeschlossen_am && (r2.error || p.entscheid === "freigabe"));
  if (fertig) return;
  throw new Error(j.job_number + (j.fa_nr ? " (FA " + j.fa_nr + ")" : "") + " lässt sich noch nicht auf „läuft“ stellen: "
    + "zuerst die Erstteilprüfung machen und mit Freigabe abschliessen (Qualitätssicherung → Prüfberichte).");
}

// ---------- Material-Zeile (seit 1.1104.0) ----------
// Wunsch Patrick 7. Dezember 2026: „erste Zeile bei Bericht soll immer Material
// sein und daneben nur eine Box, die schon vorausgefüllt ist mit MPL, daneben
// Mat. Charge und dann ein etwas längeres Feld, um wenn nötig einzutragen,
// welche Schmelze es hat“. Gespeichert in kopf.mat_mpl (leer gelassen = „MPL“)
// und kopf.mat_charge. Gleich im Blatt, im PDF und im leeren Protokoll.
export const MAT_MPL_STANDARD = "MPL";
export const matMpl = (k) => (k && typeof k.mat_mpl === "string" ? k.mat_mpl : MAT_MPL_STANDARD);
const hEsc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// HTML für Druck/PDF: eine Tabellenzeile über die ganze Breite, vor der Masstabelle
export function materialZeileHtml(k, werkstoff) {
  return "<table class='pbp-mat' style='width:100%;border-collapse:collapse;margin-bottom:6px'><tr>"
    + "<td style='border:1px solid #999;padding:2px 6px;font-weight:700;width:12%;background:#e8eef6;height:7mm'>Material</td>"
    + (werkstoff ? "<td class='pbp-mat-werkstoff' style='border:1px solid #999;padding:2px 6px;font-weight:700;width:24%'>" + hEsc(werkstoff) + "</td>" : "")
    + "<td style='border:1px solid #999;padding:2px 6px;width:10%'>" + hEsc(matMpl(k)) + "</td>"
    + "<td style='border:1px solid #999;padding:2px 6px;font-weight:700;width:13%;background:#e8eef6'>Mat. Charge</td>"
    + "<td style='border:1px solid #999;padding:2px 6px'>" + hEsc((k && k.mat_charge) || "") + "</td></tr></table>";
}

// ---------- Werkstoff aus der Vorlage in die Material-Zeile (seit 1.1113.0) ----------
// Patrick 7. Dezember 2026 (Bild mit Mass Nr. 1 „CuNi7Zn39Pb3Mn2“ und Teil 1–5): „das soll
// alles in Zeile eins ohne Teil 1–5“. Eine Vorlagen-Zeile, die nur den Werkstoff nennt, ist
// kein Mass: Sie erscheint im Protokoll nicht mehr mit Teil 1–5, sondern ihr Text steht in
// der Material-Zeile oben. Erkannt am Prüfmittel („Material“, „Werkstoff“, „Zeugnis“) oder
// an einem Soll, das wie eine Werkstoffbezeichnung aussieht (CuZn39Pb3, 1.4305, EN AW-6082,
// CW614N, 11SMnPb30, X5CrNi18-10) und keine Toleranz hat. Die Vorlage selbst bleibt gleich.
const ELEMENT = "(?:Cu|Zn|Ni|Pb|Mn|Al|Mg|Si|Fe|Cr|Mo|Ti|Sn|Bi|Te|Co|Nb|Se|S|P|C|V|W|N|B)";
const WERKSTOFF_MUSTER = [
  new RegExp("^(?=.*\\d)\\d*X?\\d*(?:" + ELEMENT + "[\\d,.\\-]*){2,}$"),
  /^[123]\.\d{4}$/, /^EN\s?AW[\s-]?\d{4}/i, /^C[WC]\d{3}[A-Z]$/,
  /^(werkstoff|material|mat\.)\b/i,
];
export function istWerkstoffZeile(z) {
  if (!z || "abschnitt" in z) return false;
  if (/\b(material|werkstoff|werkstoffzeugnis|zeugnis)\b/i.test(String(z.pm || ""))) return true;
  const soll = String(z.soll || "").trim();
  if (!soll || soll.length > 40 || String(z.tol || "").trim()) return false;
  return WERKSTOFF_MUSTER.some((re) => re.test(soll.replace(/\s*\(.*\)\s*$/, "")));
}
// Zeilen ohne Werkstoff-Zeilen; Abschnitte, unter denen danach nichts mehr steht, fallen weg
export function ohneWerkstoff(zeilen) {
  const raus = [];
  let ab = null;
  for (const z of zeilen || []) {
    if ("abschnitt" in z) { ab = z; continue; }
    if (istWerkstoffZeile(z)) continue;
    if (ab) { raus.push(ab); ab = null; }
    raus.push(z);
  }
  // auch ältere Protokolle zeigen und drucken die Masse fortlaufend (seit 1.1125.0)
  return fortlaufend(raus);
}
// Material des Auftrags mit Durchmesser, z. B. „X10CrNiS18-9 rd 011 mm h8“; fehlt die
// Form im Text, kommt „rd <Ø> mm“ dazu (seit 1.1125.1 „rd“ statt „· Ø“, Patrick
// 8. Dezember 2026: „Material-Bez. soll mit Durchmesser stehen, also rd …“)
export function materialText(j) {
  const bez = String((j && j.material_bez) || "").trim();
  const dm = j && j.material_dm;
  if (!bez) return dm ? "rd " + dm + " mm" : "";
  if (!dm || /\b(rd|sw|vk|ø|rohr)\b|\d+\s*x\s*\d/i.test(bez)) return bez;
  return bez + " rd " + dm + " mm";
}
// Was in der Material-Zeile steht: das Material des Auftrags (mit Durchmesser) geht vor,
// sonst der Text der Werkstoff-Zeile der Vorlage (nur Werkstoff, ohne Durchmesser)
// Ältere Protokolle haben „… · Ø 11 mm“ gespeichert, das wird zu „… rd 11 mm“
export const materialZeileText = (zeilen, auftragMaterial) =>
  String(auftragMaterial || "").trim().replace(/\s*·\s*Ø\s*([\d.,]+)\s*mm$/, " rd $1 mm").replace(/^Ø\s*([\d.,]+)\s*mm$/, "rd $1 mm") || werkstoffAus(zeilen);
// Text der Werkstoff-Zeile(n) für die Material-Zeile, sonst der Werkstoff aus dem Kopf
export function werkstoffAus(zeilen, ersatz) {
  const t = (zeilen || []).filter(istWerkstoffZeile).map((z) => String(z.soll || "").trim()).filter(Boolean);
  return [...new Set(t)].join(" / ") || String(ersatz || "").trim();
}
