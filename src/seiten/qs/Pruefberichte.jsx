// =================================================================
//  QUALITÄTSSICHERUNG → PRÜFBERICHTE (seit 1.771.0, Wunsch Patrick
//  24. November 2026: „alle Berichte per Pfad hochladen und daraus ein
//  Prüfprotokoll machen, das per Tool läuft und ähnlich aufgebaut ist“,
//  „soll unter QS als weiterer Reiter kommen“).
//  Seit 1.779.0 (Patrick 24. November 2026: „die Excel sollen nie mehr
//  angezeigt werden“, „was wo gemacht werden muss, wird bei Stammdaten
//  definiert“): welche Prüfungen und welche Masse gelten, steht in den
//  Stammdaten der HOCO Nr. (src/hoco/Pruefung.jsx, Tabelle pruef_stamm).
//  Hier oben drei Spalten mit dem, was ansteht (Erstteilprüfung, AQL, LL),
//  darunter die zuletzt bearbeiteten Protokolle als Liste, „+ Protokoll“
//  mit der Wahl der Art. Ein Protokoll sieht aus wie ein A4-Blatt und
//  lässt sich drucken und löschen.
//  Seit 1.799.0 (Patrick 25. November 2026: „die Version aus dem Ordner als
//  letzte Produktion ansehen, sobald eine neuere dazukommt, soll das
//  Original weg … ab dann immer alle speichern“): solange es für eine HOCO
//  Nr. noch kein Protokoll in der App gibt, steht ihr Excel aus dem Ordner
//  unten unter „Letzte Produktion“ zum Ansehen. Mit dem ersten Protokoll
//  fällt es hier weg, und pruefberichte.ps1 nimmt es aus der App und lädt es
//  nie wieder hoch. Die Protokolle der App bleiben alle.
// =================================================================
import { massnahmenFragen, ProzessHinweise } from "../../teile/RkMassnahmen.jsx";
import { teilegewichtFuerHoco } from "../../daten/teilegewicht.js";
import { ProdSelbstHinweis, prodKurz } from "./ProdSelbstHinweis.jsx";
import { prodFuerAuftraege } from "../../daten/prodSelbst.js";
import { teilMerken } from "../../teile/wiederherstellen.js";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { hatPruefmittel, pmSchluessel, pmIstWaehlen, pmIstAusPad } from "./PmIstWahl.jsx";
import { prodLaden } from "../../daten/prodSelbst.js";
import { alt, useDaten } from "../../bruecke.jsx";
import { passtWoerter } from "../../teile/Suchfeld.jsx";
import { useSeitenSuche } from "../../teile/seitenSuche.js";
import { STIL, briefkopf, unterschriftSchrift } from "./achtdBlatt.js";
import { qsSprung } from "./qsSprung.js";
import { agArt } from "../../daten/faStand.js";
import { ZeichnungKnopf, zeichnungImTab } from "./zeichnungKnopf.jsx";
import { MaterialZertKnopf } from "./MaterialZertKnopf.jsx";
import { useFaKontrollen, FaKnopf, FaEintrag, faText, visaLaden, faKontrolleNachProtokoll } from "./FaKontrollen.jsx";
import { istFaellig, einsatzTage } from "../../daten/pruefmittel.js";
import Pruefung, { MasseBlatt, zeilenOrdnen } from "../../hoco/Pruefung.jsx";
import AqlFelder from "../../hoco/AqlFelder.jsx";
import { createPortal } from "react-dom";
import { winmuxAnzeige, istWinmuxRoh } from "../../teile/winmux.js";
import MessboxLeiste from "../../teile/MessboxKnopf.jsx";
import OkNioPad, { usePadSetzen } from "../../teile/OkNioPad.jsx";
import { gdtTeile, gdtHtml } from "../../teile/zeichenListe.js";
import { messberichteNachIds, keyenceHtml, keyenceZuweisen, keyenceZuweisenMehrere } from "../../daten/messberichte.js";
import { KeyenceBerichte } from "../../teile/Messberichte.jsx";
import {
  ARTEN, artVon, artName, istZwischen, teileVon, aqlZahl, niveauNorm, aqlPlan, PRUEFARTEN, pruefartText, aqlAusErp, fehltTabelle, protokolleLaden, dateienLaden, vorlageLaden, stammSpeichern,
  stammLaden, stammMitMassen, toleranz, tolVon, kopfInStammdaten, pmAnzeige, toleranzText, istPruefen, lehrenAus, pruefmittelFuer, pruefmittelAlleLaden, pmOrtText, bildVon, zeilenId, eindeutigeIds,
  bestaetigungVon, stammBestaetigen, bestaetigtFuer, istAktuellerIndex, archivEintrag, archivSchluessel, archivSpeichern, bekannteIndexe, stammIndexVon, idxNorm, aqlLlAusErp, aqlArtikelAusErp, artenAusErp, eigenesVisum, visumHinweisStart, visumFrageEnde,
  materialZeileHtml, matMpl, istWerkstoffZeile, ohneWerkstoff, materialText, materialZeileText,
} from "../../daten/pruefbericht.js";

// Offenes Protokoll und Suche bleiben beim Reiterwechsel
const pbZustand = { suche: "", protokoll: null, frisch: null, vorlage: null, masse: null, aqlVorlage: null };
// Nach dem Neuladen wieder im selben Reiter und Unterreiter (Wunsch Patrick 25. November 2026)
teilMerken("qsPruefberichte", () => ({ suche: pbZustand.suche, protokoll: pbZustand.protokoll, vorlage: pbZustand.vorlage, masse: pbZustand.masse, aqlVorlage: pbZustand.aqlVorlage }),
  (z) => { Object.assign(pbZustand, z); });

const fehlerText = (f) => fehltTabelle(f)
  ? "Die Datenbank kennt die Prüfberichte noch nicht (sql/pruefberichte.sql oder sql/pruef-stamm.sql fehlt)."
  : alt.fehlertext ? alt.fehlertext(f) : String((f && f.message) || f);
const heute = () => alt.isoDatum(new Date());
const datumText = (d) => (d ? String(d).slice(0, 10).split("-").reverse().join(".") : "");
const zeitText = (d) => { if (!d) return ""; const x = new Date(d); return datumText(alt.isoDatum(x)) + " " + String(x.getHours()).padStart(2, "0") + ":" + String(x.getMinutes()).padStart(2, "0"); };
// Ausfüllen, Freigabe und Abschliessen darf jeder ausser Externen und Dienst
// (Wunsch Patrick 25. November 2026: „dafür brauchts keine Rechte, jeder darf das ausfüllen und Freigabe erteilen“)
const darf = () => !alt.istExtern() && alt.meineRolle() !== "dienst";

// Zeichnung: ZeichnungKnopf aus zeichnungKnopf.jsx, in jeder Ansicht eines Berichts oben (Protokoll,
// Checkliste, Vorlage, Masse-Blatt), nicht auf der Startseite der Prüfberichte (seit 1.1079.1,
// Patrick 4. Dezember 2026: „auf der Startseite von Berichte soll es nicht da sein“)


const ENTSCHEIDE = [["freigabe", "Freigabe"], ["nacharbeit", "Nacharbeit / Sortieren"], ["neu", "Neuanfertigung"]];
const entscheidText = (e) => (ENTSCHEIDE.find((x) => x[0] === e) || [])[1] || "";

// Zeilen, die geprüft werden (ohne Abschnitte)
// Die Werkstoff-Zeile der Vorlage ist kein Mass, sie steht in der Material-Zeile (seit 1.1113.0)
const masse = (zeilen) => (zeilen || []).filter((z) => !z.abschnitt && !istWerkstoffZeile(z));

// Gewählte Masse eines AQL- oder LL-Protokolls (seit 1.979.0, Wunsch Patrick
// 30. November 2026: „wählen, welche Masse dort rein müssen, und dann
// automatisch eine Liste zum Arbeiten“). Ältere AQL ohne Wahl: alle Masse.
const gewaehlt = (k) => new Set(Array.isArray((k || {}).auswahl) ? k.auswahl : masse((k || {}).zeilen).map((z) => z.id));
// Arbeitsliste: nur die gewählten Masse, Abschnitte nur mit einem gewählten Mass darunter
function arbeitsliste(zeilen, aus) {
  const raus = [];
  let ab = null;
  for (const z of zeilen || []) {
    if (z.abschnitt) { ab = z; continue; }
    if (!aus.has(z.id)) continue;
    if (ab) { raus.push(ab); ab = null; }
    raus.push(z);
  }
  return raus;
}

// LL: die QS misst je einmal am Morgen und am Nachmittag (seit 1.979.0,
// Wunsch Patrick 30. November 2026), solange der Auftrag läuft
const RUNDEN = [["vm", "Morgen"], ["nm", "Nachmittag"]];
const rundeText = (r) => (RUNDEN.find((x) => x[0] === r) || [])[1] || "";
const rundeJetzt = () => (new Date().getHours() < 12 ? "vm" : "nm");
const rundeVon = (pr) => pr.runde || (parseInt(pr.zeit, 10) >= 12 ? "nm" : "vm");

// Ergebnis eines Protokolls: { gut, schlecht, offen }
export function auswerten(p) {
  const k = p.kopf || {}, w = p.werte || {};
  const zeilen = masse(k.zeilen);
  let gut = 0, schlecht = 0, offen = 0;
  const zaehle = (v, t) => { const e = istPruefen(v, t); if (e === "gut") gut++; else if (e === "schlecht") schlecht++; else if (!String(v ?? "").trim()) offen++; };
  if (k.art === "aql") {
    const aus = gewaehlt(k);
    for (const z of zeilen.filter((x) => aus.has(x.id))) { const v = (w[z.id] || {}).nio; if (v === undefined || v === "") offen++; else if (Number(v) > 0) schlecht += Number(v); else gut++; }
  } else if (k.art === "ll") {
    const aus = new Set(k.auswahl || []);
    for (const pr of w.proben || []) for (const z of zeilen) if (aus.has(z.id)) zaehle((pr.w || {})[z.id], tolVon(z));
  } else {
    const n = teileVon(w);
    for (const z of zeilen) { const t = tolVon(z); for (let i = 0; i < n; i++) zaehle((w[z.id] || [])[i], t); }
  }
  return { gut, schlecht, offen };
}

// AQL nach ISO 2859-1: je gewähltes Merkmal annehmen bis Ac, zurückweisen ab Re.
// Ergebnis für das ganze Los: „an“ (annehmen), „zurueck“ (zurückweisen) oder „offen“.
function aqlStand(k, w) {
  const plan = aqlPlan(k.los, k.aql, k.niveau, k.pruefart);
  if (!plan) return { plan: null, ueber: [], wenig: [], offen: 0, stand: "offen" };
  const aus = gewaehlt(k);
  const liste = masse(k.zeilen).filter((z) => aus.has(z.id));
  const ueber = liste.filter((z) => Number((w[z.id] || {}).nio) >= plan.re);
  const offen = liste.filter((z) => { const v = (w[z.id] || {}).nio; return v === undefined || v === ""; }).length;
  // Weniger Teile geprüft als die Stichprobe verlangt
  const wenig = liste.filter((z) => { const g = (w[z.id] || {}).geprueft; return g !== undefined && g !== "" && Number(g) < plan.n; });
  const stand = ueber.length ? "zurueck" : (offen || !liste.length) ? "offen" : "an";
  return { plan, ueber, wenig, offen, stand };
}

const STAND = { laeuft: "läuft", ruesten: "Rüsten", geplant: "geplant", fertig: "fertig" };

// Stammdaten der HOCO Nr. öffnen, dort stehen die Prüfmasse zum Ändern
// (seit 1.889.0, Wunsch Patrick 27. November 2026: „prüfmasse knopf soll weg,
// und dort stammdaten knopf das man es gleich dort ändert“).
function stammdatenOeffnen(nr) {
  alt.prod.hocoOffen = nr; alt.prod.hocoSuche = nr; alt.hocoFenster();
}

// Visum-Auswahl nur mit den Leuten der QS (seit 1.1007.0, Wunsch Patrick
// 2. Dezember 2026: „Visum soll man auswählen können, es sind folgende Leute“).
// Die Liste steht in app_config „qs_visum“ (Admins ändern sie im Fenster
// beim Abschliessen), sonst diese Vornamen. Gibt es eine Person mit dem
// Vornamen, gilt ihr Kürzel und ihr ganzer Name. Ein altes Visum bleibt wählbar.
const QS_VISUM_STANDARD = ["Ramona Jordi", "Flavia Winistörfer", "Nadja Leibundgut", "Patricia Hirschi", "Rita Stampfli-Bannwart"];
// Visum nur noch als Initialen von Vor- und Nachname, ohne Unterschrift und ohne
// ganzen Namen, am Bildschirm und im Druck (seit 1.1106.0, Patrick 7. Dezember 2026:
// „Visum von Leute QS soll nur Anfangsbuchstabe von Vor- und Nachname dort stehen,
// nicht Unterschrift und auch nicht vollständiger Name“). Je Namensteil ein
// Buchstabe, Doppelnamen also drei (Rita Stampfli-Bannwart = RSB). Steht in der
// Liste nur der Vorname, hilft diese Zuordnung, damit trotzdem RJ statt R steht.
const QS_VOLL = { ramona: "Ramona Jordi", flavia: "Flavia Winistörfer", nadja: "Nadja Leibundgut", nadia: "Nadja Leibundgut",
  patricia: "Patricia Hirschi", rita: "Rita Stampfli-Bannwart" };
export const initialenAus = (t) => {
  const s = String(t || "").trim();
  const kurz = s.toUpperCase().replace(/[.\s]/g, "");
  if (/^[A-ZÄÖÜ]{1,4}$/.test(kurz) && (s === s.toUpperCase() || /\./.test(s))) return kurz;
  const voll = /\s/.test(s) ? s : QS_VOLL[s.toLowerCase()];
  if (!voll) return s; // unbekanntes einzelnes Wort („Skip“) bleibt
  return voll.split(/[\s.\-]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase()).join("");
};
let qsVisaCache = null;
async function qsVisumNamen() {
  try {
    const r = await alt.db.from("app_config").select("wert").eq("schluessel", "qs_visum").maybeSingle();
    const l = r.data && JSON.parse(r.data.wert || "null");
    if (Array.isArray(l) && l.length) return l.map(String);
  } catch (_) { /* dann die Vorgabe */ }
  return QS_VISUM_STANDARD;
}
export async function qsVisa(neu) {
  if (qsVisaCache && !neu) return qsVisaCache;
  // Nur Personen mit eingetragenem Kürzel wie bis 1.1293.0, damit das Visum der QS gleich bleibt
  const [namen, alle] = await Promise.all([qsVisumNamen(), visaLaden().then((l) => l.filter((v) => v.eigen)).catch(() => [])]);
  const klein = (t) => String(t || "").trim().toLowerCase();
  // Einträge dürfen „Vorname Nachname“ sein (seit 1.1092.1, Patrick 6. Dezember 2026:
  // volle Namen für die Unterschrift). Das Visum bleibt der Vorname bzw. das Kürzel
  // des Kontos, damit alte Berichte mit „Ramona“ weiter passen; der volle Name
  // aus der Liste geht vor, sonst der des Kontos.
  qsVisaCache = namen.map((n0) => {
    const n = String(n0).trim(), vor = n.split(/\s+/)[0];
    const u = alle.find((v) => klein(v.name) === klein(n)) || alle.find((v) => klein(v.name).split(/\s+/)[0] === klein(vor));
    const name = n.includes(" ") ? n : (u && u.name) || QS_VOLL[vor.toLowerCase()] || n;
    return { k: u ? u.k : vor, vorname: vor, name, kurz: initialenAus(name) };
  });
  return qsVisaCache;
}
// Unterschrift wie bei der Bestellung: „V.Nachname“ in Schreibschrift
export const sigText = (name) => {
  const t = String(name || "").trim().split(/\s+/);
  return t.length > 1 ? t[0].charAt(0) + "." + t[t.length - 1] : t[0] || "";
};
// Bei End- und Zwischenkontrolle machen auch Leute der Werkstatt die Kontrolle
// (seit 1.1296.0, Patrick 17. Dezember 2026: „bei Zwischen- und Endkontrolle sind auch
// WS-Mitglieder, die es machen“): dort stehen nach der QS alle aktiven Personen zur Wahl.
let wsVisaCache = null;
export async function werkstattVisa(neu) {
  if (wsVisaCache && !neu) return wsVisaCache;
  const [qs, alle] = await Promise.all([qsVisa(neu), visaLaden().catch(() => [])]);
  const k = new Set(qs.map((v) => v.k)), n = new Set(qs.map((v) => String(v.name || "").toLowerCase()));
  wsVisaCache = [...qs, ...alle.filter((v) => !k.has(v.k) && !n.has(String(v.name || "").toLowerCase())).map((v) => ({ ...v, kurz: v.k, ws: true }))];
  return wsVisaCache;
}
const visaFuer = (alle) => (alle ? werkstattVisa() : qsVisa());
function VisumWahl({ wert, aus, setzen, id, alle, lang }) {
  const [visa, setVisa] = useState((alle ? wsVisaCache : qsVisaCache) || []);
  useEffect(() => { let weg = false; visaFuer(alle).then((l) => { if (!weg) setVisa(l); }); return () => { weg = true; }; }, [alle]);
  const da = !wert || visa.some((v) => v.k === wert);
  return (
    <select value={wert} disabled={aus} data-pbvisum="" id={id} onChange={(x) => setzen(x.target.value, visa.find((v) => v.k === x.target.value))}>
      <option value="">– wählen –</option>
      {!da && <option value={wert}>{initialenAus(wert)}</option>}
      {visa.map((v) => <option key={v.k} value={v.k} title={v.name || ""}>{(v.kurz || initialenAus(v.name || v.vorname)) + (lang && v.name ? " · " + v.name : "")}</option>)}
    </select>);
}

// Gehört ein Protokoll zu diesem Auftrag? Über die Kennung, sonst die FA Nr.
const gehoertZu = (p, j) => (p.job_id && p.job_id === j.id)
  || (p.hoco_nr === j.job_number && j.fa_nr && String(p.fa_nr || "").trim() === String(j.fa_nr).trim());

// Was steht an? Nur, was die Stammdaten der HOCO Nr. verlangen (seit 1.826.0,
// Wunsch Patrick 25. November 2026): Erstteil, sobald der Auftrag eine FA Nr.
// hat und auf Rüsten steht; Endkontrolle, sobald er fertig ist; AQL und LL
// während er läuft.
// uebergang: Kennungen der Aufträge, die ohne ETP in der App Zwischen-/Endkontrolle bekommen (seit 1.1293.0)
export function anstehend(jobs, stamm, protokolle, erpVerlangt, uebergang) {
  // AQL / LL, wenn die Vorschriften im ERP-Artikel sie verlangen (seit 1.1083.0)
  const erp = (h) => (erpVerlangt && erpVerlangt.get(h)) || {};
  const t = heute();
  const aus = { erstteil: [], endkontrolle: [], aql: [], ll: [] };
  for (const j of jobs || []) {
    // Welche Prüfungen nötig sind, kommt nur noch aus dem ERP (seit 1.1091.0, Patrick
    // 6. Dezember 2026: „will das es aus erp ausgelesen wird … fals dort was nicht stimmt
    // ist es im erp zu machen“): Erstteil und Endkontrolle immer, AQL und LL, wenn die
    // Vorschriften des ERP-Artikels sie nennen. Die Häkchen in den Stammdaten zählen nicht mehr.
    const arten = artenAusErp(erp(j.job_number));
    const meine = (protokolle || []).filter((p) => gehoertZu(p, j));
    const von = (art) => meine.filter((p) => (p.kopf || {}).art === art);
    const offenes = (art) => von(art).find((p) => !p.abgeschlossen_am) || null;
    // „Im alten System geprüft“ erledigt die Art für diesen Auftrag (seit 1.836.0)
    const altDa = (art) => von(art).some((p) => p.abgeschlossen_am && (p.kopf || {}).alt);
    // Erstteil gilt erst mit Freigabe als erledigt (seit 1.785.0)
    const fertig = (art) => von(art).some((p) => p.abgeschlossen_am && (art !== "erstteil" || p.entscheid === "freigabe"));
    // Jeder Auftrag auf Rüsten, auch ohne FA Nr. (seit 1.869.0, Wunsch Patrick 26. November 2026)
    if (j.plan_status === "ruesten" && arten.includes("erstteil") && !fertig("erstteil")) aus.erstteil.push({ j, art: "erstteil", p: offenes("erstteil") });
    // End- und Zwischenkontrolle erst nach einer Erstteilprüfung in der App (seit 1.1020.0,
    // Patrick 2. Dezember 2026: „bringt nichts wenn man diese nicht ausgefüllt hat, sollen erst
    // dort erscheinen wenn eine Erstteilprüfung gemacht wurde“). Ein „Skip“ zählt nicht, weil
    // dann keine Prüfmasse erfasst sind.
    const etDa = von("erstteil").some((p) => p.abgeschlossen_am && !(p.kopf || {}).alt) || !!(uebergang && uebergang.has(j.id));
    // Eine Zwischenkontrolle erledigt die Endkontrolle nicht
    const endFertig = von("endkontrolle").some((p) => p.abgeschlossen_am && !istZwischen(p.kopf));
    if (etDa && j.plan_status === "fertig" && arten.includes("endkontrolle") && !endFertig) aus.endkontrolle.push({ j, art: "endkontrolle", p: offenes("endkontrolle") });
    // Läuft er, steht er als Zwischenkontrolle an, bis eine abgeschlossen ist (seit 1.869.0)
    const zwDa = von("endkontrolle").some((p) => p.abgeschlossen_am);
    if (etDa && j.plan_status === "laeuft" && arten.includes("endkontrolle") && !zwDa) aus.endkontrolle.push({ j, art: "endkontrolle", zwischen: true, p: offenes("endkontrolle") });
    if (j.plan_status !== "laeuft") continue;
    if (arten.includes("aql") && !fertig("aql")) aus.aql.push({ j, art: "aql", p: offenes("aql") });
    if (arten.includes("ll") && !altDa("ll")) {
      // Steht an, solange die Messung dieses Halbtags fehlt (Morgen bis 12 Uhr, dann Nachmittag)
      const ll = von("ll").find((p) => !p.abgeschlossen_am) || null;
      const r = rundeJetzt();
      const da = ll && ((ll.werte || {}).proben || []).some((pr) => pr.datum === t && rundeVon(pr) === r);
      if (!da) aus.ll.push({ j, art: "ll", p: ll, runde: r });
    }
  }
  return aus;
}

// LL ist erledigt, sobald der Auftrag fertig ist (seit 1.979.0, Wunsch Patrick
// 30. November 2026: „nach dem fertig gemacht wurde ist das LL auch erledigt
// und gut ist, kann dann auch angefügt werden“): offene LL-Protokolle fertiger
// Aufträge schliessen sich von selbst ab und gehen so mit den Beilagen zum
// Lieferschein mit. Gibt die Zahl der abgeschlossenen zurück, ändert die Liste mit.
export async function llFertigeAbschliessen(protokolle) {
  const offen = (protokolle || []).filter((p) => (p.kopf || {}).art === "ll" && !p.abgeschlossen_am && (p.job_id || p.fa_nr));
  if (!offen.length || !darf()) return 0;
  const jobs = [];
  const ids = [...new Set(offen.map((p) => p.job_id).filter(Boolean))];
  const fas = [...new Set(offen.filter((p) => !p.job_id).map((p) => String(p.fa_nr).trim()))];
  const spalten = "id, job_number, fa_nr, plan_status";
  for (let i = 0; i < ids.length; i += 200) { const r = await alt.db.from("jobs").select(spalten).in("id", ids.slice(i, i + 200)); jobs.push(...(r.data || [])); }
  if (fas.length) { const r = await alt.db.from("jobs").select(spalten).in("fa_nr", fas); jobs.push(...(r.data || [])); }
  let n = 0;
  for (const p of offen) {
    const js = jobs.filter((j) => gehoertZu(p, j));
    if (!js.length || !js.every((j) => j.plan_status === "fertig")) continue;
    const e = auswerten(p), jetzt = new Date().toISOString();
    const upd = {
      abgeschlossen_am: jetzt, datum: p.datum || heute(),
      // Mit n.i.O.-Werten entscheidet die QS selbst, sonst gilt es als gut
      entscheid: p.entscheid || (e.schlecht ? null : "freigabe"),
      kopf: { ...(p.kopf || {}), autoZu: jetzt },
      bemerkung: [p.bemerkung, "Automatisch abgeschlossen, Auftrag fertig."].filter(Boolean).join(" "),
    };
    const { error } = await alt.db.from("pruefprotokolle").update(upd).eq("id", p.id);
    if (!error) { Object.assign(p, upd); n++; }
  }
  return n;
}

// „Im alten System geprüft“ (seit 1.836.0, Wunsch Patrick 25. November 2026:
// „gewisse Aufträge laufen schon mit bisherigem System … Button zum einfach
// weitergeben, es wird geprüft, aber nicht im Tool dokumentiert“): legt ein schon
// abgeschlossenes Protokoll ohne Masse an, damit der Punkt wegfällt; bei der
// Erstteilprüfung geht der Auftrag danach auf „läuft“.
async function altGeprueft(t) {
  const name = artName({ art: t.art }).name;
  // Seit 1.940.0 heisst der Knopf „Skip“ (Patrick 27. November 2026: „den dürfen die Leute
  // brauchen, wenn sie es manuell machen ohne System, aber der Prozess soll weitergehen“):
  // Erstteil → Auftrag läuft → Zwischenkontrolle; Zwischenkontrolle → später Endkontrolle.
  const stufe = t.zwischen ? "Zwischenkontrolle" : name;
  const weiter = t.art === "erstteil" ? " Der Auftrag geht danach auf „läuft“, dann kommt die Zwischenkontrolle."
    : t.zwischen ? " Die Endkontrolle kommt später trotzdem." : "";
  if (!(await alt.nachfragen({ titel: stufe + " überspringen?", text: stufe + " für " + t.j.job_number + (t.j.fa_nr ? " (FA " + t.j.fa_nr + ")" : "") + " wird von Hand ohne System gemacht. Im Tool wird nichts dokumentiert, der Ablauf geht weiter." + weiter, bestaetigen: "Skip" }))) return false;
  const jetzt = new Date().toISOString();
  const { data, error } = await alt.db.from("pruefprotokolle").insert({
    hoco_nr: t.j.job_number, fa_nr: t.j.fa_nr || null, job_id: t.j.id || null,
    kopf: { art: t.art, alt: true, zeilen: [], vorlage: {}, bemerkung: "Übersprungen (Skip), von Hand ohne System geprüft",
      ...(t.zwischen ? { kontrolle: "zwischen" } : {}), ...(t.j.maschine ? { maschine: t.j.maschine } : {}) },
    werte: {}, datum: heute(), entscheid: "freigabe", visum: "Skip", abgeschlossen_am: jetzt,
  }).select().single();
  if (error) { alt.meldung("Konnte nicht speichern: " + error.message, "fehler"); return false; }
  alt.merkeSchritt(stufe + " übersprungen " + t.j.job_number, [alt.rueckWeg("pruefprotokolle", { id: data.id })]);
  if (t.art === "erstteil" && t.j.id) {
    try {
      const { data: j } = await alt.db.from("jobs").select("*").eq("id", t.j.id).maybeSingle();
      if (j && j.plan_status !== "laeuft" && j.plan_status !== "fertig" && !j.ended_at) await alt.zustandSetzen(j, "laeuft");
    } catch (e) { alt.meldung("Weitergegeben, aber „läuft“ ging nicht: " + fehlerText(e), "warn"); return true; }
  }
  alt.meldung(stufe + " " + t.j.job_number + " übersprungen, es geht weiter.", "gut");
  return true;
}

// Zurücksetzen nur für Admins (seit 1.1326.0, Patrick 31. Dezember 2026: „als Admin die
// Möglichkeit, die Berichte zu resetten, dass man wieder von vorne beginnt, also Sachen,
// die ausgebucht worden sind, wieder einbuchen und wieder zum ersten Feld schicken
// bezüglich Checkliste“). Seit 1.1327.0 in der Liste neben „Skip“ und ohne Grund (Patrick:
// „kein Grund nötig, ist mehr dafür gedacht, wenn man aus Versehen einfach weitergeklickt
// hat, dass ich ohne KI eingreifen kann … neben Skip, nicht im Protokoll selber“).
// Eine Rückfrage, dann sind Messwerte, Entscheid, Visum, Unterschrift, Checkliste und
// gewählte Prüfmittel leer; bei der Erstteilprüfung kommen die auf den Auftrag ausgebuchten
// Prüfmittel zurück in den Schrank (Einsatztage bis jetzt bleiben gezählt, wie beim
// Quittieren der Rückgabekiste). Der Vermerk in aenderung_grund lässt die Datenbank auch
// einen abgeschlossenen Bericht ändern; nach Produktionsende bleibt er gesperrt.
async function berichtZuruecksetzen(t) {
  const p0 = t.p;
  if (!p0) return false;
  if (await produktionDurch(p0)) { alt.meldung(GESPERRT_TEXT, "warn"); return false; }
  const erst = (p0.kopf || {}).art === "erstteil" || t.art === "erstteil";
  if (!(await alt.nachfragen({ titel: "Bericht zurücksetzen?",
    text: artName(p0.kopf || { art: t.art }).name + " " + p0.hoco_nr + (p0.fa_nr ? " (FA " + p0.fa_nr + ")" : "") + " beginnt wieder von vorne: Messwerte, Entscheid und Visum werden gelöscht"
      + (erst ? ", die Checkliste kommt nochmals und die ausgebuchten Prüfmittel gehen zurück in den Schrank." : "."),
    bestaetigen: "Zurücksetzen", gefahr: true }))) return false;
  // Frisch lesen: die Liste kann älter sein, sonst ginge ein neuer Kopf (Masse) verloren
  const { data: frisch } = await alt.db.from("pruefprotokolle").select("*").eq("id", p0.id).maybeSingle();
  const kopf = { ...((frisch || p0).kopf || {}), aenderung_grund: { text: "Zurückgesetzt", am: new Date().toISOString() } };
  delete kopf.checkliste; delete kopf.abschluss; delete kopf.pm_ist;
  const { error } = await alt.db.from("pruefprotokolle").update({ kopf, werte: {}, entscheid: null, visum: null, datum: null, bemerkung: null, abgeschlossen_am: null }).eq("id", p0.id);
  if (error) { alt.meldung("Zurücksetzen ging nicht: " + fehlerText(error), "fehler"); return false; }
  let n = 0;
  const job = p0.job_id || (t.j && t.j.id);
  if (erst && job) {
    try {
      const { data: pms, error: fl } = await alt.db.from("pruefmittel").select("*").eq("job_id", job).eq("ort_art", "maschine");
      if (fl) throw fl;
      const fehler = (await Promise.all((pms || []).map((p) => alt.db.from("pruefmittel").update({
        ort_art: "schrank", machine_id: null, job_id: null, ort_text: null,
        einsatz_tage: Math.round(einsatzTage(p) * 1000) / 1000, zaehlt_seit: null,
      }).eq("id", p.id)))).find((r) => r.error);
      if (fehler) throw fehler.error;
      n = (pms || []).length;
    } catch (f) { alt.meldung("Bericht zurückgesetzt, aber die Prüfmittel gingen nicht zurück in den Schrank: " + fehlerText(f), "warn"); return true; }
  }
  alt.meldung("Bericht " + p0.hoco_nr + " zurückgesetzt" + (n ? ", " + n + " Prüfmittel wieder eingebucht." : "."), "gut");
  return true;
}

// Material samt Durchmesser aus dem Auftrag (seit 1.786.0, Wunsch Patrick
// 24. November 2026: „bei Material soll auch Durchmesser stehen, ist wichtig“)

// ---------- Neues Protokoll ----------
// Masse und Vorgaben kommen aus den Stammdaten der HOCO Nr.
async function protokollAnlegen(hoco, art, j, protokolle, zwischen, ohneFa) {
  // Der Index kommt vom Auftrag (WBG, jobs.wbg_index), sonst aus den Stammdaten
  // (seit 1.1126.0, Patrick 8. Dezember 2026: „Index soll von Auftrag kommen“)
  const aIdx = indexDesAuftrags(j || {});
  const st = await stammMitMassen(hoco, aIdx);
  if (!st || !(st.zeilen || []).length) {
    const ok = await alt.nachfragen({ titel: "Noch keine Masse", text: "Für " + hoco + " sind noch keine Prüfmasse erfasst. Bitte zuerst im Prüfbericht eintragen.", bestaetigen: "Stammdaten öffnen" });
    if (ok) stammdatenOeffnen(hoco);
    return null;
  }
  // Neuer Index: zuerst prüft die QS die Masse („falls neuer Index muss eine Prüfung
  // gemacht werden durch QS“). Bekannt ist der Index der Stammdaten oder der zuletzt
  // bestätigte; frühere Indexe mit eigenen Massen (Archiv) sind nicht neu.
  if (aIdx) {
    const roh = await stammLaden(hoco).catch(() => null);
    const b = bestaetigungVon(roh);
    const bekannt = stammIndexVon(roh) || String((b && b.index) || "").trim();
    const neuerIndex = roh && (roh.zeilen || []).length && bekannt && idxNorm(bekannt) !== idxNorm(aIdx)
      && !archivEintrag(roh, aIdx) && !bestaetigtFuer(roh, aIdx);
    if (neuerIndex) {
      const ok = await alt.nachfragen({ titel: "Neuer Index " + aIdx,
        text: "Der Auftrag " + hoco + (j.fa_nr ? " (FA " + j.fa_nr + ")" : "") + " hat Index " + aIdx + ", die Prüfmasse gelten für Index " + bekannt
          + ". Bei einem neuen Index muss die QS die Prüfmasse zuerst nach der Zeichnung Index " + aIdx + " prüfen und mit „Prüfmasse OK“ bestätigen. Die Berichte von Index " + bekannt + " bleiben.",
        bestaetigen: "Prüfmasse prüfen" });
      return ok ? { neuerIndex: aIdx, hoco } : null;
    }
  }
  // Masse aus dem Excel in die Stammdaten, bevor das Original wegfällt
  if (st.aus === "excel") {
    try { await stammSpeichern(hoco, { arten: st.arten || [], aql: st.aql ?? null, niveau: st.niveau || null, zeilen: st.zeilen, kopf: st.kopf || {} }); }
    catch (f) { if (alt.fehlerMerken) alt.fehlerMerken("Prüfung aus Excel speichern", String((f && f.message) || f)); }
  }
  const kopf = { art, zeilen: st.zeilen, vorlage: { ...(st.kopf || {}), ...(aIdx ? { index: aIdx } : {}) }, menge: j.target_quantity || "" };
  delete kopf.vorlage._indexe; delete kopf.vorlage.bestaetigt;
  if (zwischen) kopf.kontrolle = "zwischen";
  if (ohneFa) kopf.ohne_fa = true;
  if (j.maschine) kopf.maschine = j.maschine;
  const mat = materialText(j);
  if (mat) kopf.material = mat;
  if (art === "aql") {
    kopf.los = j.target_quantity || ""; kopf.aql = st.aql ?? 0.65; kopf.niveau = "II"; kopf.pruefart = "reduziert";
    // Vorgabe AQL 0.65 reduziert, Niveau immer II (seit 1.1093.0, Patrick 6. Dezember 2026:
    // „Prüfniveau brauchts nicht und art soll reduziert sein“, „0.65 auch standard“)
    // Steht in den Vorschriften des ERP-Artikels ein AQL, gilt das als Vorschlag
    // (seit 1.1077.0, Patrick 4. Dezember 2026); gewählt wird beim Start trotzdem jedes Mal.
    const erp = await aqlAusErp(hoco);
    if (erp) {
      kopf.aql = erp.aql; if (erp.art) kopf.pruefart = erp.art;
      kopf.erp = erp.text;
    }
    // Eine eingerichtete AQL-Vorlage (seit 1.1089.0) geht dem Vorschlag aus dem ERP vor
    const av = (st.kopf || {}).aqlVorlage;
    if (av && av.aql != null) { kopf.aql = av.aql; if (av.pruefart) kopf.pruefart = av.pruefart; }
    // Vorgewählt sind die Masse mit Häkchen AQL in den Stammdaten (seit 1.943.0),
    // sonst die Wahl vom letzten AQL, sonst alle. Im Protokoll lässt sich die
    // Wahl ändern (seit 1.979.0); alle Masse bleiben dafür im Kopf.
    const ids = new Set(masse(st.zeilen).map((z) => z.id));
    const aq = masse(st.zeilen).filter((z) => z.aql).map((z) => z.id);
    const vor = (protokolle || []).find((p) => p.hoco_nr === hoco && (p.kopf || {}).art === "aql" && Array.isArray((p.kopf || {}).auswahl));
    const vorWahl = vor ? vor.kopf.auswahl.filter((x) => ids.has(x)) : [];
    kopf.auswahl = aq.length ? aq : vorWahl.length ? vorWahl : [...ids];
  }
  if (art === "ll") {
    // Masse mit Häkchen LL in den Stammdaten, sonst die Wahl vom letzten LL
    const ids = new Set(st.zeilen.map((z) => z.id));
    const ll = st.zeilen.filter((z) => !z.abschnitt && z.ll).map((z) => z.id);
    const vor = (protokolle || []).find((p) => p.hoco_nr === hoco && (p.kopf || {}).art === "ll");
    kopf.auswahl = ll.length ? ll : ((vor && vor.kopf.auswahl) || []).filter((x) => ids.has(x));
  }
  const { data, error } = await alt.db.from("pruefprotokolle").insert({
    hoco_nr: hoco, fa_nr: j.fa_nr || null, job_id: j.id || null, kopf, werte: art === "ll" ? { proben: [] } : {}, datum: heute(),
  }).select().single();
  if (error) throw error;
  alt.merkeSchritt("Neues Prüfprotokoll " + hoco, alt.rueckWeg("pruefprotokolle", { id: data.id }));
  return data;
}

// Frischer Start der QS (Wunsch Patrick 2. Dezember 2026: „das zuletzt bearbeitete
// alle weg, dass die Leute von QS frisch anfangen können … so als hätte man sie noch
// nie geöffnet, falls ausgefüllt wurde, raus“, seit 1.1012.0): ein Admin löscht alle
// Protokolle von vor dem Stichtag auf einmal. Vorher lädt der Browser eine Kopie als
// Datei herunter, falls doch einmal etwas gebraucht wird.
async function alteProtokolleLoeschen(anzahl) {
  const ok = await alt.nachfragen({ titel: "Alle bisherigen Protokolle löschen",
    text: alt.zahlText(anzahl) + " Prüfprotokolle von vor dem 2. Dezember 2026, 23 Uhr, werden gelöscht, auch ausgefüllte. Die QS fängt danach frisch an. Eine Kopie wird vorher als Datei heruntergeladen.",
    bestaetigen: "Löschen", gefahr: true });
  if (!ok) return false;
  const r = await alt.db.from("pruefprotokolle").select("*").lt("erstellt_am", PB_FRISCH_AB + "Z");
  if (r.error) { alt.meldung(fehlerText(r.error), "fehler"); return false; }
  const zeilen = r.data || [];
  if (!zeilen.length) return true;
  try {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(zeilen)], { type: "application/json" }));
    a.download = "Pruefprotokolle-vor-2026-12-02.json";
    document.body.appendChild(a); a.click(); a.remove();
  } catch (_) { /* ohne Kopie weiter: die Server-Sicherung hat sie auch */ }
  const ids = zeilen.map((x) => x.id);
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await alt.db.from("pruefprotokolle").delete().in("id", ids.slice(i, i + 100));
    if (error) { alt.meldung(fehlerText(error), "fehler"); return false; }
  }
  alt.meldung(alt.zahlText(ids.length) + " alte Prüfprotokolle gelöscht.", "gut");
  return true;
}

async function protokollLoeschen(p) {
  const ok = await alt.nachfragen({ titel: "Protokoll löschen", text: artName(p.kopf).name + " " + p.hoco_nr + (p.fa_nr ? " · FA " + p.fa_nr : "") + " vom " + datumText(p.datum || p.erstellt_am) + " wird endgültig gelöscht, auch aus dem Änderungsverlauf.", bestaetigen: "Löschen", gefahr: true });
  if (!ok) return false;
  const vorher = await alt.rueckSichern("pruefprotokolle", { id: p.id });
  // Seit 1.1179.0 löschen nur Admins (Regel in der Datenbank); ohne Recht löscht sie still nichts
  // Seit 1.1188.0 räumt die Datenbank dabei auch den Verlauf des Protokolls weg, es bleibt keine
  // Kopie (Patrick 11. Dezember 2026: „wenn ich als admin prüfberichte lösche, soll es weg“,
  // sql/pruefprotokoll-loeschen-weg.sql); Strg + Z holt es in dieser Sitzung trotzdem zurück.
  const { data, error } = await alt.db.from("pruefprotokolle").delete().eq("id", p.id).select("id");
  if (error) { alt.meldung(fehlerText(error), "fehler"); return false; }
  if (Array.isArray(data) && !data.length) { alt.meldung("Prüfprotokolle löschen nur Admins.", "warn"); return false; }
  alt.merkeSchritt("Löschen des Prüfprotokolls", alt.rueckRein("pruefprotokolle", vorher));
  return true;
}

// =================================================================
// ---------- Änderungsverlauf (seit 1.1179.0) ----------
// Patrick 10. Dezember 2026 (Prüfung „Prüfberichte auf Vollständigkeit“): abgeschlossene
// Protokolle auditfest, also wer, wann, alt → neu, auch Wieder-Öffnen und Löschen, sichtbar
// im Protokoll; Löschen nur noch für Admins. Geschrieben wird nur von der Datenbank
// (Trigger in sql/pruefprotokoll-verlauf.sql), die App liest bloss.
const VERLAUF_WAS = { abgeschlossen: "Abgeschlossen", geoeffnet: "Wieder geöffnet", wieder_abgeschlossen: "Wieder abgeschlossen",
  geaendert: "Nach dem Abschluss geändert", geloescht: "Gelöscht" };
const VERLAUF_FELD = { hoco_nr: "HOCO Nr.", fa_nr: "FA Nr.", job_id: "Auftrag", entscheid: "Prüf-Entscheid", visum: "Visum", datum: "Datum",
  bemerkung: "Bemerkung", abgeschlossen_am: "Abgeschlossen am", "kopf.maschine": "Maschine", "kopf.material": "Material",
  "kopf.kontrolle": "Art der Kontrolle", "kopf.hinweis": "Hinweis", "kopf.zeilen": "Prüfmasse", "kopf.pm_ist": "Prüfmittel",
  "kopf.checkliste": "Checkliste", "kopf.ohne_fa": "Ohne FA", "kopf.keyence": "Keyence-Berichte", "kopf.menge": "Menge" };

export async function verlaufLaden(id) {
  try {
    const r = await alt.zeitlimit(alt.db.from("pruefprotokoll_verlauf").select("*")
      .eq("protokoll_id", id).order("am", { ascending: true }).limit(500), 15000, "Änderungsverlauf");
    return r.error ? [] : r.data || [];
  } catch { return []; }
}

// ---------- Sperre abgeschlossener Berichte (seit 1.1180.0) ----------
// Patrick 11. Dezember 2026: „wenn ein bericht abgeschlossen wird, soll man es nicht ändern
// können, wen trotzdem, dan muess dokumentiert werden warum, dan möglich, bei berichten, bei
// denen die produktion durch ist, soll es gar nicht möglich sein dort was zu ändern“.
// Die Datenbank prüft dasselbe (sql/pruefprotokoll-sperre.sql); die App fragt vorher.
export async function produktionDurch(p) {
  if (!p) return false;
  try {
    if (p.job_id) {
      const r = await alt.db.from("jobs").select("plan_status").eq("id", p.job_id).maybeSingle();
      return !!(r && r.data && r.data.plan_status === "fertig");
    }
    const fa = String(p.fa_nr || "").trim();
    if (!fa) return false;
    const r = await alt.db.from("jobs").select("plan_status").eq("fa_nr", fa);
    const l = (r && r.data) || [];
    return l.length > 0 && l.every((j) => j.plan_status === "fertig");
  } catch { return false; }
}
const GESPERRT_TEXT = "Die Produktion ist abgeschlossen, der Bericht ist endgültig und lässt sich nicht mehr ändern.";
// Fragt nach dem Grund; gibt den Kopf-Zusatz { aenderung_grund } zurück oder null (abgebrochen/gesperrt)
export async function grundFragen(p, was) {
  if (await produktionDurch(p)) { alt.meldung(GESPERRT_TEXT, "warn"); return null; }
  const e = await alt.dialogFelder({ titel: "Abgeschlossenen Bericht ändern",
    text: artName(p.kopf).name + " " + p.hoco_nr + (p.fa_nr ? " · FA " + p.fa_nr : "") + " ist abgeschlossen. " + was + " geht nur mit Grund; er steht im Änderungsverlauf.",
    felder: [{ name: "grund", label: "Warum?", pflicht: true }], bestaetigen: "Mit Grund ändern" });
  const text = e && String(e.grund || "").trim();
  if (!text) return null;
  return { aenderung_grund: { text, am: new Date().toISOString() } };
}

const verlaufWert = (feld, v) => {
  if (v === null || v === undefined || v === "") return "leer";
  if (feld === "entscheid") return entscheidText(v) || String(v);
  if (feld === "abgeschlossen_am") return zeitText(v);
  if (feld === "datum" && /^\d{4}-\d\d-\d\d$/.test(String(v))) return datumText(v);
  if (typeof v === "boolean") return v ? "ja" : "nein";
  if (typeof v === "object") return JSON.stringify(v).replace(/[{}"[\]]/g, "").replace(/,/g, ", ").replace(/:/g, ": ").slice(0, 120) || "leer";
  return String(v);
};

// Eine Änderung als lesbare Zeilen: Messwerte je Teil („Mass 3, Teil 2: 10.02 → 10.03“)
function verlaufZeilen(a, zeilen) {
  const f = String(a.feld || "");
  if (f.startsWith("werte.")) {
    const id = f.slice(6);
    const z = (zeilen || []).find((x) => x && String(x.id) === id);
    const name = "Mass " + (z && z.nr != null && z.nr !== "" ? z.nr : id) + (z && z.soll ? " (" + z.soll + ")" : "");
    if (Array.isArray(a.alt) || Array.isArray(a.neu)) {
      const x = Array.isArray(a.alt) ? a.alt : [], y = Array.isArray(a.neu) ? a.neu : [];
      const aus = [];
      for (let i = 0; i < Math.max(x.length, y.length); i++) {
        if ((x[i] ?? "") !== (y[i] ?? "")) aus.push([name + ", Teil " + (i + 1), verlaufWert("", x[i]), verlaufWert("", y[i])]);
      }
      if (aus.length) return aus;
    }
    return [[name, verlaufWert("", a.alt), verlaufWert("", a.neu)]];
  }
  return [[VERLAUF_FELD[f] || f.replace(/^kopf\./, ""), verlaufWert(f, a.alt), verlaufWert(f, a.neu)]];
}

function ProtokollVerlauf({ w }) {
  const [liste, setListe] = useState(null);
  useEffect(() => {
    let weg = false;
    // Kurz warten, bis die Datenbank den Eintrag geschrieben hat (Abschliessen, Wieder-Öffnen, FA ändern)
    const t = setTimeout(() => verlaufLaden(w.id).then((l) => { if (!weg) setListe(l); }), 300);
    return () => { weg = true; clearTimeout(t); };
  }, [w.id, w.abgeschlossen_am || "", w.fa_nr || ""]);
  if (!liste || !liste.length) return null;
  const zeilen = (w.kopf || {}).zeilen || [];
  return (
    <section className="pb-verlauf" id="pb-verlauf">
      <h3>Änderungsverlauf</h3>
      <table className="pb-verlauf__tabelle">
        <thead><tr><th>Wann</th><th>Wer</th><th>Was</th><th>Grund</th><th>Änderung (alt → neu)</th></tr></thead>
        <tbody>
          {liste.map((v) => {
            const aend = (v.aenderungen || []).flatMap((a) => verlaufZeilen(a, zeilen));
            return <tr key={v.id} data-pbverlauf={v.was}>
              <td className="nowrap">{zeitText(v.am)}</td>
              <td>{v.von_name || "?"}</td>
              <td className="nowrap">{VERLAUF_WAS[v.was] || v.was}</td>
              <td data-pbverlaufgrund="">{v.grund || ""}</td>
              <td>{aend.length ? aend.map(([n, a, b], i) => <div key={i} className="pb-verlauf__aend"><b>{n}:</b> {a} → {b}</div>)
                : v.was === "wieder_abgeschlossen" ? <span className="klein">keine Änderung</span> : null}</td>
            </tr>;
          })}
        </tbody>
      </table>
    </section>
  );
}

// =================================================================
// ---------- Berichte ohne FA (seit 1.1090.0) ----------
// Wunsch Patrick 6. Dezember 2026: „man soll auch ohne FA Berichte ausfüllen können und
// später zu einem FA zuweisen können (möglich, dass auch nie zugewiesen wird, spielt keine
// Rolle, wird man anders dokumentieren oder eine Info bei Bemerkungen dazuschreiben)“.
// Ein solches Protokoll hat weder job_id noch fa_nr und kopf.ohne_fa = true.
const OHNE_FA_ARTEN = [["erstteil", "Erstteilprüfung"], ["zwischen", "Zwischenkontrolle"], ["endkontrolle", "Endkontrolle"], ["aql", "AQL"], ["ll", "LL Langläufer"]];

export const istOhneFa = (p) => !p.job_id && !String(p.fa_nr || "").trim();

// Knopf „Bericht ausfüllen“ oben rechts (Patrick 6. Dezember 2026: „man kann dort die wählen,
// welche man machen muss, oder eben unabhängig davon einen heraussuchen und machen … dort halt
// auch die Art von Bericht“): oben was ansteht, sonst frei HOCO Nr. und Art, dann ohne FA.
const TODO_NAME = { erstteil: "Erstteilprüfung", endkontrolle: "Endkontrolle", aql: "AQL", ll: "LL Langläufer" };
async function berichtWaehlen(liste) {
  const wahl = [["frei", liste.length ? "– Keiner davon: HOCO Nr. und Art unten –" : "– Nichts offen: HOCO Nr. und Art unten –"]];
  liste.forEach((t, i) => wahl.push([String(i), [t.zwischen ? "Zwischenkontrolle" : TODO_NAME[t.art] || t.art, t.j.job_number,
    t.j.fa_nr ? "FA " + t.j.fa_nr : "", t.j.maschine || "", STAND[t.j.plan_status] || "", t.p ? "in Arbeit" : ""].filter(Boolean).join(" · ")]));
  const e = await alt.dialogFelder({ titel: "Bericht ausfüllen",
    text: "Einen anstehenden Bericht wählen oder unabhängig davon HOCO Nr. und Art angeben. Ein freier Bericht hat zuerst keinen FA; zuweisen kann man ihn später (Knopf „FA zuweisen“), muss aber nicht.",
    felder: [{ name: "was", label: "Steht an", auswahl: wahl, wert: "frei" },
      { name: "art", label: "Art", auswahl: OHNE_FA_ARTEN, wert: "erstteil" },
      { name: "hoco", label: "HOCO Nr." }],
    bestaetigen: "Bericht öffnen" });
  if (!e) return null;
  if (e.was && e.was !== "frei") return { todo: liste[Number(e.was)] };
  if (!String(e.hoco || "").trim()) { alt.meldung("Bitte die HOCO Nr. eintippen oder oben einen anstehenden Bericht wählen.", "warn"); return null; }
  return { hoco: String(e.hoco).trim(), art: e.art };
}

async function ohneFaAnlegen(protokolle, hoco, artWahl) {
  const zwischen = artWahl === "zwischen";
  const art = zwischen ? "endkontrolle" : artWahl;
  if (art === "erstteil" || art === "endkontrolle") {
    await teilegewichtFuerHoco(hoco, art === "erstteil" ? "die Erstteilprüfung" : zwischen ? "die Zwischenkontrolle" : "die Endkontrolle");
  }
  return protokollAnlegen(hoco, art, {}, protokolle, zwischen, true);
}

// Protokoll (offen oder abgeschlossen) einem Auftrag zuweisen, die Zuweisung ändern
// oder lösen. Gibt die neuen Felder zurück, null bei Abbruch.
export async function faZuweisen(p) {
  // Abgeschlossen: nur mit Grund, nach Produktionsende gar nicht (seit 1.1180.0)
  let zusatz = {};
  if (p.abgeschlossen_am) { zusatz = await grundFragen(p, "Die FA-Zuweisung ändern"); if (!zusatz) return null; }
  const r = await alt.db.from("jobs").select(JOB_SPALTEN).eq("job_number", p.hoco_nr)
    .order("planned_from", { ascending: false }).limit(60);
  if (r.error) { alt.meldung(fehlerText(r.error), "fehler"); return null; }
  const jobs = r.data || [];
  const ids = [...new Set(jobs.map((j) => j.machine_id).filter(Boolean))];
  const m = ids.length ? (await alt.db.from("machines").select("id, name, machine_number").in("id", ids)).data || [] : [];
  const name = new Map(m.map((x) => [x.id, maschineVoll(x)]));
  const wahl = [["", jobs.length ? "– Auftrag wählen –" : "Keine Aufträge mit " + p.hoco_nr + " auf der Planwand"]];
  for (const j of jobs) {
    wahl.push([j.id, [j.fa_nr ? "FA " + j.fa_nr : "ohne FA Nr.", name.get(j.machine_id) || "", STAND[j.plan_status] || j.plan_status || "",
      datumText(j.ended_at || j.planned_from)].filter(Boolean).join(" · ")]);
  }
  const hat = !istOhneFa(p);
  if (hat) wahl.push(["-", "Keinem FA zuweisen (Zuweisung lösen)"]);
  const e = await alt.dialogFelder({ titel: "FA zuweisen",
    text: artName(p.kopf).name + " " + p.hoco_nr + (hat ? ", jetzt " + (p.fa_nr ? "FA " + p.fa_nr : "einem Auftrag ohne FA Nr.") + " zugewiesen" : "") + ". Auftrag wählen oder die FA Nr. von Hand eintippen.",
    felder: [{ name: "job", label: "Auftrag", auswahl: wahl, wert: p.job_id || "" },
      { name: "fa", label: "oder FA Nr. von Hand", wert: p.job_id ? "" : p.fa_nr || "" }],
    bestaetigen: "Zuweisen" });
  if (!e) return null;
  let neu;
  let j = null;
  if (e.job === "-") neu = { job_id: null, fa_nr: null };
  else if (e.job) { j = jobs.find((x) => x.id === e.job); neu = { job_id: j.id, fa_nr: j.fa_nr || null }; }
  else if (e.fa) {
    // Steht die FA Nr. auf der Planwand, gleich den Auftrag dazu nehmen
    j = jobs.find((x) => String(x.fa_nr || "").trim() === e.fa) || null;
    neu = { job_id: j ? j.id : null, fa_nr: e.fa };
  } else { alt.meldung("Bitte einen Auftrag wählen oder eine FA Nr. eintippen.", "warn"); return null; }
  // Leere Kopffelder aus dem Auftrag füllen, Eingetragenes bleibt
  const kopf = { ...(p.kopf || {}), ...zusatz };
  if (j) {
    if (!kopf.maschine && name.get(j.machine_id)) kopf.maschine = name.get(j.machine_id);
    if (!kopf.material && materialText(j)) kopf.material = materialText(j);
    if (!kopf.menge && j.target_quantity) kopf.menge = j.target_quantity;
    if (kopf.art === "aql" && !kopf.los && j.target_quantity) kopf.los = j.target_quantity;
  }
  const { error } = await alt.db.from("pruefprotokolle").update({ ...neu, kopf }).eq("id", p.id);
  if (error) { alt.meldung(fehlerText(error), "fehler"); return null; }
  alt.merkeSchritt("FA zuweisen " + p.hoco_nr, [alt.rueckSetz("pruefprotokolle", { job_id: p.job_id || null, fa_nr: p.fa_nr || null, kopf: p.kopf || {} }, { id: p.id })]);
  alt.meldung(neu.fa_nr ? "Protokoll FA " + neu.fa_nr + " zugewiesen." : neu.job_id ? "Protokoll dem Auftrag zugewiesen." : "Zuweisung gelöst.", "gut");
  return { ...neu, kopf };
}

const JOB_SPALTEN = "id, fa_nr, job_number, plan_status, target_quantity, machine_id, planned_from, started_at, ended_at, material_bez, material_dm, wbg_index";
// Übergang auf die digitale Erstteilprüfung (seit 1.1293.0, Patrick 17. Dezember 2026: „alle fa's die
// jetz schon laufen und keine etp prüfung hatten, weil wir sie noch nicht übers hofertool gemcht haben,
// müssen in einer zwichen und endkontrolle anstehen … alle aufträge die im drehen komplett stehen oder
// in einem der nachfolgenden arbeitsgängen vor der endkontrolle“). Gilt nur für Aufträge, die vor dem
// 18. Dezember 2026 gestartet sind; alles Spätere braucht wie bisher die ETP in der App.
export const UEBERGANG_BIS = "2026-12-17T23:00:00Z";
export const vorUebergang = (j) => !!(j && j.started_at && new Date(j.started_at) < new Date(UEBERGANG_BIS));
// Maschine als Auswahlliste statt Freitext (Wunsch Patrick 27. November 2026:
// „maschine soll dropdown menu sein“). Die Liste wird einmal je Sitzung geladen;
// ein alter Freitext-Wert bleibt als eigener Eintrag sichtbar, damit nichts verloren geht.
let maschinenVorrat = null;
// Maschine immer mit Nummer, z. B. „Star SB-16 113“ (seit 1.1018.0, Wunsch Patrick
// 2. Dezember 2026: „nicht nur Typ, sondern auch Nr. von Maschine“), gleiches Format
// wie sonst im Tool (`maschineZielText`).
function maschineVoll(m) {
  if (!m) return "";
  return [m.name, m.machine_number && m.machine_number !== m.name ? m.machine_number : ""].filter(Boolean).join(" ");
}
// Ältere Protokolle tragen nur den Typ („Star SB-16“): passt die Maschine des
// Auftrags dazu, gilt sie samt Nummer.
function maschineMitNr(kopfM, jobM) {
  const k = String(kopfM || "").trim(), j = String(jobM || "").trim();
  if (!j) return k;
  return !k || (j.length > k.length && j.startsWith(k)) ? j : k;
}
function MaschineWahl({ wert, schreibt, setzen }) {
  const [liste, setListe] = useState(maschinenVorrat || []);
  useEffect(() => {
    if (maschinenVorrat) return;
    let weg = false;
    // Ohne Maschinen externer Parks (Patrick 27. November 2026: „externe Maschinen müssen
    // nicht mitbedacht werden, sie brauchen von uns nur die Planwand“)
    (async () => {
      await alt.ladeParks(false);
      const m = (await alt.ladeMaschinen(false)).filter((x) => !alt.parkIstExtern(x.park_id));
      const n = [...new Set(m.map(maschineVoll).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b, "de", { numeric: true }));
      maschinenVorrat = n;
      if (!weg) setListe(n);
    })().catch(() => {});
    return () => { weg = true; };
  }, []);
  const namen = wert && !liste.includes(wert) ? [wert, ...liste] : liste;
  return <select data-pbmaschinewahl value={wert} disabled={!schreibt} onChange={(x) => setzen(x.target.value)}>
    <option value="">– wählen –</option>
    {namen.map((n) => <option key={n} value={n}>{n}</option>)}
  </select>;
}

// Welche Aufträge gehören zum Übergang (seit 1.1293.0)? Laufende, die vor dem Stichtag gestartet sind,
// und fertige, deren FA im ERP noch offen ist und die Endkontrolle noch nicht quittiert hat (also
// zwischen Drehen komplett und Endkontrolle stehen). Ohne ERP-Leserecht nur die laufenden.
async function uebergangLaden(jobs, protokolle) {
  const mitEtp = new Set((protokolle || []).filter((p) => (p.kopf || {}).art === "erstteil" && p.abgeschlossen_am && !(p.kopf || {}).alt && p.job_id).map((p) => p.job_id));
  const alte = (jobs || []).filter((j) => vorUebergang(j) && !mitEtp.has(j.id));
  const aus = new Set(alte.filter((j) => j.plan_status === "laeuft").map((j) => j.id));
  const fertige = alte.filter((j) => j.plan_status === "fertig" && j.fa_nr);
  const nrn = [...new Set(fertige.map((j) => String(j.fa_nr).trim()))];
  const offen = new Set();
  for (let i = 0; i < nrn.length; i += 150) {
    try {
      const r = await alt.zeitlimit(alt.db.from("erp_belege").select("nr, status, daten").eq("typ", "fertigung").in("nr", nrn.slice(i, i + 150)), 10000, "FA Übergang");
      for (const b of (!r.error && r.data) || []) {
        if (b.status === "abgeschlossen") continue;
        const ap = ((b.daten || {}).ap) || [];
        const end = ap.filter((ag) => agArt(ag) === "end");
        if (end.length && end.some((ag) => !ag.erledigt_am)) offen.add(String(b.nr).trim());
      }
    } catch (f) { /* ohne ERP nur die laufenden */ }
  }
  for (const j of fertige) if (offen.has(String(j.fa_nr).trim())) aus.add(j.id);
  return aus;
}

export default function Pruefberichte() {
  if (qsSprung.masse) { pbZustand.masse = qsSprung.masse; qsSprung.masse = null; }
  const [, setF] = useState(0);
  const neuZeichnen = () => setF((x) => x + 1);
  const laden = async () => {
    // Artikel mit AQL in den ERP-Vorschriften für die AQL-Vorlagen (seit 1.1089.0)
    const aqlErpP = aqlArtikelAusErp().catch(() => new Map());
    const [protokolle, stamm, jobsR, fertigR, dateien] = await Promise.all([
      protokolleLaden(),
      stammLaden().catch((f) => { if (fehltTabelle(f)) return []; throw f; }),
      alt.db.from("jobs").select(JOB_SPALTEN).in("plan_status", ["ruesten", "laeuft"]),
      // Fertige der letzten 60 Tage für die Endkontrolle
      alt.db.from("jobs").select(JOB_SPALTEN).eq("plan_status", "fertig").gte("ended_at", new Date(Date.now() - 60 * 864e5).toISOString()),
      dateienLaden().catch(() => []),
    ]);
    try { await llFertigeAbschliessen(protokolle); } catch (f) { if (alt.fehlerMerken) alt.fehlerMerken("LL abschliessen", String((f && f.message) || f)); }
    let jobs = (jobsR.data || []).concat(fertigR.data || []);
    const ids = [...new Set(jobs.map((j) => j.machine_id).filter(Boolean))];
    const m = ids.length ? (await alt.db.from("machines").select("id, name, machine_number, park_id").in("id", ids)).data || [] : [];
    // Aufträge auf Maschinen externer Parks prüft die QS nicht (Patrick 27. November 2026)
    try { await alt.ladeParks(false); } catch (_) { /* ohne Parks alle zeigen */ }
    const extern = new Set(m.filter((x) => alt.parkIstExtern(x.park_id)).map((x) => x.id));
    if (extern.size) jobs = jobs.filter((j) => !extern.has(j.machine_id));
    const name = new Map(m.map((x) => [x.id, maschineVoll(x)]));
    for (const j of jobs) j.maschine = name.get(j.machine_id) || "";
    // Index der Stammdaten für Berichte, aus denen die Aufgabe keinen lesen konnte
    // (Patrick 25. November 2026: „es braucht immer einen Index“)
    const ohne = [...new Set(dateien.filter((d) => !d.index_nr).map((d) => d.hoco_nr).filter(Boolean))];
    const stammIndex = new Map();
    for (let i = 0; i < ohne.length; i += 200) {
      const r = await alt.db.from("hoco_parts").select("hoco_nr, index_nr").in("hoco_nr", ohne.slice(i, i + 200));
      for (const x of r.data || []) if (x.index_nr) stammIndex.set(x.hoco_nr, String(x.index_nr));
    }
    const erpVerlangt = await aqlLlAusErp(jobs.filter((j) => j.plan_status === "laeuft").map((j) => j.job_number)).catch(() => new Map());
    const aqlErp = await aqlErpP;
    const uebergang = await uebergangLaden(jobs, protokolle).catch(() => new Set());
    return { protokolle, stamm, jobs, dateien, stammIndex, erpVerlangt, aqlErp, uebergang };
  };
  const { daten, fehler, neu } = useDaten(laden, []);

  useSeitenSuche({
    name: "Prüfberichte", platzhalter: "HOCO Nr., FA Nr. …",
    eintraege: () => ((daten && daten.protokolle) || []).map((p) => ({
      gruppe: "Prüfprotokolle", zeichen: "📏", titel: p.hoco_nr + (p.fa_nr ? " · FA " + p.fa_nr : ""),
      zeile: artName(p.kopf).name + " · " + datumText(p.datum || p.erstellt_am), p })),
    springen: (x) => { zeichnungImTab(x.p.hoco_nr); pbZustand.protokoll = x.p.id; neuZeichnen(); },
  });

  if (!daten) return <p className="klein">{fehler ? fehlerText(fehler) : "Wird geladen …"}</p>;

  // Öffnen zeigt die Zeichnung am PC von selbst im eigenen Tab (zeichnungImTab, seit 1.1295.0)
  const oeffnen = (p) => { zeichnungImTab(p.hoco_nr); pbZustand.protokoll = p.id; pbZustand.frisch = p; neuZeichnen(); };
  if (pbZustand.masse) return <Pruefung key={pbZustand.masse} hoco={pbZustand.masse} modus="qs"
    darf={alt.darfSchreiben() && !alt.istExtern()}
    zurueck={() => { pbZustand.masse = null; neu(); neuZeichnen(); }} />;
  if (pbZustand.protokoll) {
    // Ein eben angelegtes Protokoll ist erst nach dem Neuladen in der Liste
    const f = pbZustand.frisch;
    const p = daten.protokolle.find((x) => x.id === pbZustand.protokoll) || (f && f.id === pbZustand.protokoll ? f : null);
    if (p) return <Protokoll key={p.id} p={p} zurueck={() => { pbZustand.protokoll = null; pbZustand.frisch = null; neu(); neuZeichnen(); }} />;
    pbZustand.protokoll = null;
  }
  if (pbZustand.aqlVorlage) return <AqlVorlage key={pbZustand.aqlVorlage} hoco={pbZustand.aqlVorlage} erp={(daten.aqlErp || new Map()).get(pbZustand.aqlVorlage)}
    protokolle={daten.protokolle} zurueck={() => { pbZustand.aqlVorlage = null; neu(); neuZeichnen(); }}
    masseAnlegen={(h) => { pbZustand.aqlVorlage = null; pbZustand.masse = h; neuZeichnen(); }} />;
  if (pbZustand.vorlage) return <VorlageLeer key={pbZustand.vorlage.hoco + "|" + pbZustand.vorlage.idx} v={pbZustand.vorlage}
    wechseln={(x) => { pbZustand.vorlage = x; neuZeichnen(); }}
    zurueck={() => { pbZustand.vorlage = null; neu(); neuZeichnen(); }} />;
  return <Uebersicht daten={daten} neu={neu} oeffnen={oeffnen} zeichnen={neuZeichnen} />;
}

// Knopf „Prüfmasse bearbeiten“ über den Listen seit 1.1026.0 weg (Patrick 2. Dezember 2026:
// „kann meiner Meinung nach weg“): das Masse-Blatt geht über die Listen und „Zum Prüfbericht“ auf.

// ---------- AQL-Vorlagen (seit 1.1089.0) ----------
// Patrick 6. Dezember 2026: „bei Vorlagen sollen auch die AQL-Vorlagen stehen, welche sicher
// existieren müssen, kannst ja im ERP nachschauen“. Nötig ist eine AQL-Vorlage für jede HOCO Nr.,
// deren ERP-Vorschriften AQL verlangen, und für jede, deren Stammdaten AQL verlangen.
// Stand: „ohne“ = noch keine Prüfmasse, „offen“ = AQL noch nicht eingerichtet, „ok“.
export function aqlVorlagenListe(daten) {
  const erp = daten.aqlErp || new Map();
  const stammJe = new Map((daten.stamm || []).map((x) => [x.hoco_nr, x]));
  // Seit 1.1091.0 nur noch nach dem ERP (Patrick 6. Dezember 2026: „fals dort was nicht stimmt ist es im erp zu machen“)
  const hocos = new Set(erp.keys());
  const prot = new Map();
  for (const p of daten.protokolle || []) if ((p.kopf || {}).art === "aql" && p.abgeschlossen_am) prot.set(p.hoco_nr, (prot.get(p.hoco_nr) || 0) + 1);
  const mitExcel = new Set((daten.dateien || []).map((d) => d.hoco_nr));
  const rang = { ohne: 0, offen: 1, ok: 2 };
  return [...hocos].filter(Boolean).map((hoco) => {
    const st = stammJe.get(hoco);
    const m = masse(st && st.zeilen);
    const aq = m.filter((z) => z.aql).length;
    const av = ((st && st.kopf) || {}).aqlVorlage || null;
    const stand = !m.length && !mitExcel.has(hoco) ? "ohne" : av && av.aql != null && aq ? "ok" : "offen";
    return { hoco, e: erp.get(hoco) || null, av, n: m.length, aq, prot: prot.get(hoco) || 0, stand, idx: String(((st && st.kopf) || {}).index || "") };
  }).sort((a, b) => (rang[a.stand] - rang[b.stand]) || String(a.hoco).localeCompare(String(b.hoco)));
}
const aqlKurz = (x) => (x && x.aql != null ? "AQL " + x.aql + (x.pruefart || x.art ? " · " + pruefartText(x.pruefart || x.art) : "") : "");

// ---------- Übersicht: was ansteht, Artikel ohne Bericht und Vorlagen ----------
function Uebersicht({ daten, neu, oeffnen, zeichnen }) {
  // „Weitere anzeigen“ wie in den anderen Listen: je 30 mehr (Wunsch Patrick 27. November 2026)
  const [letzteAnzahl, setLetzteAnzahl] = useState(30);
  // Eigene Suche für „Vorlagen von den letzten Artikeln“ (früher „aus der letzten Produktion“) (seit 1.1020.0)
  const [vSuche, setVSuche] = useState("");
  // Vorlagen: Prüfberichte oder AQL-Vorlagen (seit 1.1089.0)
  const [vArt, setVArt] = useState("pb");
  const [aqlAnzahl, setAqlAnzahl] = useState(30);
  const aqlListe = useMemo(() => aqlVorlagenListe(daten), [daten]);
  const [legt, setLegt] = useState(false);
  // Gewählter Index je HOCO Nr. in den Vorlagen (seit 1.1126.0)
  const [idxWahl, setIdxWahl] = useState({});
  let vorlageFuer = () => {};
  // Je Spalte ein eigenes Suchfeld (seit 1.839.0, Patrick: „bei allen separat“)
  // Die Suche bleibt seit 1.843.1 nicht über das Neuladen stehen: ein vergessener
  // Suchtext versteckte sonst still Aufträge (Patrick 25. November 2026).
  const [sp, setSp] = useState({});
  const spSetzen = (id, t) => setSp((v) => ({ ...v, [id]: t }));
  // AQL und LL in einer Spalte (seit 1.1081.0, Patrick 4. Dezember 2026: „LL und AQL zusammen nehmen
  // wie End- und Zwischenkontrolle“); jeder Eintrag sagt, ob AQL oder LL
  // FA-Kontrollen öffnen das Prüfprotokoll des Auftrags (seit 1.1296.0)
  const fk = useFaKontrollen((t) => faProtokoll(t));
  const todo = useMemo(() => { const t = anstehend(daten.jobs, daten.stamm, daten.protokolle, daten.erpVerlangt, daten.uebergang); return { ...t, aqlll: [...t.aql, ...t.ll] }; }, [daten]);
  // Stand der PP QS (Prod-Selbstprüfung im Pad) je Auftrag der Spalte Erstteil (seit 1.1025.0)
  const [prod, setProd] = useState(() => new Map());
  useEffect(() => {
    let weg = false;
    prodFuerAuftraege(todo.erstteil.map((t) => t.j.id)).then((k) => { if (!weg) setProd(k); }, () => {});
    return () => { weg = true; };
  }, [todo]);

  const anlegen = async (hoco, art, j, zwischen) => {
    if (!darf() || legt) return;
    setLegt(true);
    try {
      const p = await protokollAnlegen(hoco, art, j, daten.protokolle, zwischen);
      if (p && p.neuerIndex) vorlageFuer(p.hoco, p.neuerIndex);
      else if (p) oeffnen(p);
    } catch (f) { alt.meldung(fehlerText(f), "fehler"); }
    finally { setLegt(false); }
  };

  // Seit 1.784.0 kein „+ Protokoll“ mehr: Protokolle entstehen nur aus dem, was
  // die Stammdaten verlangen und hier ansteht (Wunsch Patrick 24. November 2026).
  // Fehlt im ERP-Artikel das Teilegewicht, zuerst danach fragen (seit 1.1065.0, Wunsch Patrick
  // 4. Dezember 2026); „Später“ lässt die Prüfung trotzdem beginnen.
  const todoTippen = async (t) => {
    if (t.art === "erstteil" || t.art === "endkontrolle") {
      await teilegewichtFuerHoco(t.j.job_number, t.art === "erstteil" ? "die Erstteilprüfung" : t.zwischen ? "die Zwischenkontrolle" : "die Endkontrolle");
    }
    if (t.p) oeffnen(t.p); else anlegen(t.j.job_number, t.art, t.j, t.zwischen);
  };

  // End- oder Zwischenkontrolle eines Fertigungsauftrags (seit 1.1296.0, Patrick
  // 17. Dezember 2026: „soll man immer das Protokoll sehen und unten dann Visum geben
  // können, dass man es gemacht hat“): offenes Protokoll des Auftrags öffnen, sonst ein
  // neues anlegen. false = keine Prüfmasse da, dann bleibt das Fenster mit Zeichnung.
  const faProtokoll = async (t) => {
    if (!t.job || !t.job.id || !t.job.job_number || !darf()) return false;
    const zw = t.ag.art === "zwischen";
    const da = daten.protokolle.find((p) => gehoertZu(p, t.job) && (p.kopf || {}).art === "endkontrolle" && !p.abgeschlossen_am && !!istZwischen(p.kopf) === zw);
    if (da) { oeffnen(da); return true; }
    const { data: j } = await alt.db.from("jobs").select("*").eq("id", t.job.id).maybeSingle();
    const job = j || t.job;
    const st = await stammMitMassen(job.job_number, indexDesAuftrags(job)).catch(() => null);
    if (!st || !(st.zeilen || []).length) return false;
    await anlegen(job.job_number, "endkontrolle", job, zw);
    return true;
  };

  // Berichte ohne FA (seit 1.1090.0): eigene Liste, damit man sie später einem FA zuweisen kann
  const ohneFa = daten.protokolle.filter((p) => istOhneFa(p) && ((p.kopf || {}).ohne_fa || String(p.erstellt_am || "") >= PB_FRISCH_AB));
  const [ofSuche, setOfSuche] = useState("");
  const [ofAnzahl, setOfAnzahl] = useState(20);
  const ofGefiltert = ohneFa.filter((p) => passtWoerter(ofSuche, [p.hoco_nr, artName(p.kopf).name, p.bemerkung || "", p.visum || ""]));
  const ofZeigen = ofSuche ? ofGefiltert.slice(0, 200) : ofGefiltert.slice(0, ofAnzahl);
  const ausfuellen = async () => {
    if (!darf() || legt) return;
    const liste = [...todo.erstteil, ...todo.endkontrolle, ...todo.aql, ...todo.ll];
    const x = await berichtWaehlen(liste);
    if (!x) return;
    if (x.todo) { await todoTippen(x.todo); return; }
    setLegt(true);
    try { const p = await ohneFaAnlegen(daten.protokolle, x.hoco, x.art); if (p) oeffnen(p); }
    catch (f) { alt.meldung(fehlerText(f), "fehler"); }
    finally { setLegt(false); }
  };
  // Der Knopf steht oben rechts neben dem Titel Qualitätssicherung (Platz #qs-titel-rechts in Qs.jsx)
  const [titelPlatz, setTitelPlatz] = useState(null);
  useEffect(() => { setTitelPlatz(document.getElementById("qs-titel-rechts")); }, []);

  // Ältere Protokolle als der frische Start der QS (2. Dezember 2026); Admins können sie löschen
  const alte = daten.protokolle.filter((p) => p.erstellt_am && String(p.erstellt_am) < PB_FRISCH_AB).length;

  // Letzte Produktion: je HOCO Nr. und Index nur der neuste Bericht aus dem Ordner,
  // eine Zeile je Index (Wunsch Patrick 25. November 2026: „nicht so gebündelt“)
  // Eine Vorlage fällt mit dem ersten Protokoll weg, aber nur, wenn die HOCO Nr. auch Masse in
  // den Stammdaten hat; sonst stünde ein Artikel mit Excel nirgends mehr (seit 1.1025.1)
  const mitMasse = new Set((daten.stamm || []).filter((x) => masse(x.zeilen).length).map((x) => x.hoco_nr));
  const mitProtokoll = new Set(daten.protokolle.map((p) => p.hoco_nr).filter((h) => mitMasse.has(h)));
  const jeIndex = new Map();
  // Ohne gelesenen Index: der einzige Index der anderen Berichte dieser HOCO Nr., sonst der
  // Index aus den Stammdaten, sonst rot „fehlt“ (nie mehr „–“)
  const idxJeHoco = new Map();
  for (const d of daten.dateien || []) if (d.index_nr) {
    if (!idxJeHoco.has(d.hoco_nr)) idxJeHoco.set(d.hoco_nr, new Set());
    idxJeHoco.get(d.hoco_nr).add(String(d.index_nr).toUpperCase());
  }
  const indexVon = (d) => {
    if (d.index_nr) return String(d.index_nr);
    const s = idxJeHoco.get(d.hoco_nr);
    if (s && s.size === 1) return [...s][0];
    return (daten.stammIndex && daten.stammIndex.get(d.hoco_nr)) || "";
  };
  for (const d0 of daten.dateien || []) {
    if (mitProtokoll.has(d0.hoco_nr)) continue;
    const d = { ...d0, index_nr: indexVon(d0) };
    const k = d.hoco_nr + "|" + String(d.index_nr || "").toUpperCase();
    const z = d.geaendert || d.erstellt_am || "";
    const v = jeIndex.get(k);
    // Alle Seiten des Berichts gehören zusammen (die Aufgabe behält nur die des neusten)
    if (!v) jeIndex.set(k, { hoco: d.hoco_nr, idx: d.index_nr || "", d, zeit: z, dateien: [d] });
    else { v.dateien.push(d); if (String(z) > String(v.zeit)) { v.zeit = z; v.d = d; } }
  }
  const stammJe = new Map((daten.stamm || []).map((x) => [x.hoco_nr, x]));
  // HOCO Nummern mit Protokoll in der App bleiben in der Liste (seit 1.1072.0, Wunsch Patrick
  // 4. Dezember 2026): ihr Excel nimmt pruefberichte.ps1 weg, die Vorlage kommt dann aus den
  // Stammdaten, und im Bericht stehen links die abgeschlossenen Protokolle.
  const fertigJe = new Map();
  for (const p of daten.protokolle) if (mitProtokoll.has(p.hoco_nr)) {
    const v = fertigJe.get(p.hoco_nr) || { n: 0, zeit: "" };
    if (p.abgeschlossen_am) v.n++;
    const z = p.abgeschlossen_am || p.erstellt_am || "";
    if (String(z) > String(v.zeit)) v.zeit = z;
    fertigJe.set(p.hoco_nr, v);
  }
  for (const [hoco, f] of fertigJe) {
    const st = stammJe.get(hoco);
    const idx = String(((st && st.kopf) || {}).index || "");
    jeIndex.set(hoco + "|" + idx.toUpperCase(), { hoco, idx, d: { id: "p-" + hoco, name: "" }, zeit: f.zeit, dateien: [], fertig: f.n });
  }
  // Frühere Indexe mit eigenen Massen (seit 1.1126.0) stehen auch zur Wahl
  for (const hoco of new Set([...jeIndex.values()].map((x) => x.hoco))) {
    const st = stammJe.get(hoco);
    for (const idx of bekannteIndexe(st)) {
      const k = hoco + "|" + idx.toUpperCase();
      if (!jeIndex.has(k)) jeIndex.set(k, { hoco, idx, d: { id: "a-" + hoco + "-" + idx, name: "" }, zeit: (archivEintrag(st, idx) || {}).am || "", dateien: [] });
    }
  }
  // Eine Zeile je HOCO Nr., der Index ist wählbar (seit 1.1126.0, Patrick 8. Dezember 2026:
  // „alle Berichte in einem anzeigen, aber mit Index wählbar“). Vorgewählt ist der Index der
  // Stammdaten, sonst der neuste.
  const gruppen = new Map();
  for (const x of jeIndex.values()) {
    const g = gruppen.get(x.hoco) || { hoco: x.hoco, eintraege: [], zeit: "" };
    g.eintraege.push(x);
    if (String(x.zeit) > String(g.zeit)) g.zeit = x.zeit;
    gruppen.set(x.hoco, g);
  }
  for (const g of gruppen.values()) {
    g.eintraege.sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)) || String(a.idx).localeCompare(String(b.idx)));
    const cur = stammIndexVon(stammJe.get(g.hoco));
    g.standard = (cur && g.eintraege.find((x) => idxNorm(x.idx) === idxNorm(cur))) || g.eintraege[0];
    // Abgeschlossene Protokolle je Index; ohne Index im Protokoll zählt es zum vorgewählten
    if (g.eintraege.length > 1) for (const x of g.eintraege) {
      x.fertig = daten.protokolle.filter((p) => p.hoco_nr === g.hoco && p.abgeschlossen_am
        && (idxNorm(((p.kopf || {}).vorlage || {}).index) ? idxNorm(((p.kopf || {}).vorlage || {}).index) === idxNorm(x.idx) : x === g.standard)).length;
    }
  }
  const gewaehlt = (g) => (idxWahl[g.hoco] && g.eintraege.find((x) => x.idx === idxWahl[g.hoco])) || g.standard;
  const letzte = [...gruppen.values()]
    .filter((g) => passtWoerter(vSuche, [g.hoco, ...g.eintraege.map((x) => x.idx), ...g.eintraege.map((x) => x.d.name), ...g.eintraege.map((x) => (masseBestaetigt(stammJe.get(x.hoco), x.idx) || {}).visum)]))
    .sort((a, b) => String(b.zeit).localeCompare(String(a.zeit)) || String(a.hoco).localeCompare(String(b.hoco)));
  const letzteZeigen = vSuche ? letzte.slice(0, 200) : letzte.slice(0, letzteAnzahl);
  // Das Excel selbst zeigt die App nie: daraus wird eine leere Vorlage (seit 1.823.0).
  // Die Vorlage kennt alle Indexe der HOCO Nr., damit sie oben wählbar sind.
  const indexeVon = (hoco) => ((gruppen.get(hoco) || {}).eintraege || []).map((y) => ({ idx: y.idx, dateien: y.dateien }));
  const vorlageAnsehen = (x) => { pbZustand.vorlage = { hoco: x.hoco, idx: x.idx, dateien: x.dateien, indexe: indexeVon(x.hoco) }; zeichnen(); };
  // Vorlage für einen bestimmten Index, auch einen neuen ohne Bericht (Auftrag mit neuem Index)
  vorlageFuer = (hoco, idx) => {
    const v = [...jeIndex.values()].find((x) => x.hoco === hoco && idxNorm(x.idx) === idxNorm(idx));
    const indexe = indexeVon(hoco);
    if (idx && !indexe.some((y) => idxNorm(y.idx) === idxNorm(idx))) indexe.unshift({ idx, dateien: [] });
    pbZustand.vorlage = { hoco, idx, dateien: v ? v.dateien : [], indexe };
    zeichnen();
  };
  const aqlGefiltert = aqlListe.filter((x) => passtWoerter(vSuche, [x.hoco, x.idx, "AQL", x.e && x.e.text, aqlKurz(x.av)]));
  const aqlZeigen = vSuche ? aqlGefiltert.slice(0, 200) : aqlGefiltert.slice(0, aqlAnzahl);
  const aqlOffen = aqlListe.filter((x) => x.stand !== "ok").length;
  const aqlOeffnen = (x) => { pbZustand.aqlVorlage = x.hoco; zeichnen(); };
  const zeigtAql = vArt === "aql" || !jeIndex.size;

  const gefiltert = (id) => todo[id].filter((t) => passtWoerter(sp[id], [t.j.job_number]));
  // FA-Kontrollen aus dem HOFER-ERP (seit 1.1171.0 in der Spalte End- / Zwischenkontrolle):
  // steht der Auftrag schon in der Spalte, bekommt sein Eintrag den Knopf dazu, sonst eine eigene Zeile
  const faFuer = (j) => fk.liste.find((x) => x.job && x.job.id === j.id) || null;
  const faAllein = fk.liste.filter((x) => !(x.job && todo.endkontrolle.some((t) => t.j.id === x.job.id)))
    .filter((x) => passtWoerter(sp.endkontrolle, [x.job && x.job.job_number, x.fa.nr]));
  const zahl = (id) => todo[id].length + (id === "endkontrolle" ? faAllein.length : 0);
  const SPALTEN = [
    ["erstteil", "Erstteilprüfung", "Aufträge auf Rüsten ohne freigegebene Erstteilprüfung"],
    ["endkontrolle", "End- / Zwischenkontrolle", "Nur Aufträge mit Erstteilprüfung: laufende als Zwischenkontrolle, fertige (60 Tage) als Endkontrolle"],
    ["aqlll", "AQL / LL Langläufer", "Laufende Aufträge: AQL-Stichprobe, bei LL je eine Messung am Morgen und am Nachmittag, bis der Auftrag fertig ist"],
  ];
  return (
    <div className="pb">
      <div className="pb-todo" id="pb-todo">
        {SPALTEN.map(([id, titel, erkl]) => (
          <section key={id} className="pb-todo__spalte" data-pbtodo={id}>
            <h3>{titel} <span className={"marke" + (zahl(id) ? " pb-todo__zahl" : "")}>{zahl(id)}</span></h3>
            <input type="search" className="pb-suche pb-todo__suche" data-pbtodosuche={id} placeholder="HOCO Nr. suchen …"
              value={sp[id] || ""} onChange={(x) => spSetzen(id, x.target.value)}
              onKeyDown={(x) => { if (x.key === "Escape" && sp[id]) { x.preventDefault(); x.stopPropagation(); spSetzen(id, ""); } }} />
            {/* Seit 1.871.0 wieder alle offenen gleich sichtbar, kompakt je eine Zeile
                (Wunsch Patrick 26. November 2026: „soll wieder Einträge anzeigen, sieht so leer aus,
                aber so, dass viele angezeigt werden können“); 1.869.0 bis 1.870.x erst mit Suche */}
            {!zahl(id) ? <p className="klein">Nichts offen.</p> : !gefiltert(id).length && !(id === "endkontrolle" && faAllein.length) ? <p className="klein">Nichts gefunden.</p> : (
              <ul className="pb-todo__kompakt">
                {id === "endkontrolle" ? faAllein.map((x) => (
                  <li key={"fa" + x.fa.id + "-" + x.i} className="pb-todo__fa" data-pbfa={x.fa.nr} data-pbfa-art={x.ag.art}>
                    <FaEintrag t={x} fk={fk}>
                      <b>{(x.job && x.job.job_number) || "FA " + x.fa.nr}</b>
                      <small>FA {x.fa.nr} · {faText(x)}</small>
                    </FaEintrag>
                    {fk.darf ? <button type="button" className="pb-todo__alt" data-pbfa-skip={x.fa.nr} title="Von Hand ohne System geprüft: überspringen, der Ablauf geht weiter"
                      onClick={() => fk.skip(x)}>Skip</button> : null}
                  </li>)) : null}
                {gefiltert(id).slice(0, 300).map((t) => (
                  <li key={t.art + t.j.id}>
                    <button type="button" className="pb-todo__eintrag" data-pbtodoauftrag={t.j.id} data-pbtodoart={t.art} disabled={!darf() && !t.p} onClick={() => todoTippen(t)}>
                      <b>{t.j.job_number}</b>
                      <small>{id === "aqlll" ? (t.art === "ll" ? "LL" : "AQL") + " · " : ""}{t.j.maschine || "?"} · {t.zwischen ? "Zwischenkontrolle" : (STAND[t.j.plan_status] || "")}{t.runde ? " · " + rundeText(t.runde) + " fehlt" : t.p ? " · in Arbeit" : ""}{id === "erstteil" ? prodKurz(prod.get(t.j.id)) : ""}</small>
                    </button>
                    {darf() ? <button type="button" className="pb-todo__alt" data-pbalt={t.j.id} title="Von Hand ohne System geprüft: überspringen, der Ablauf geht weiter"
                      onClick={async () => { if (await altGeprueft(t)) neu(); }}>Skip</button> : null}
                    {alt.istAdmin() && t.p ? <button type="button" className="pb-todo__alt" data-pbzurueck={t.j.id} title="Bericht von vorne beginnen: Werte leeren, Checkliste nochmals, ausgebuchte Prüfmittel wieder einbuchen"
                      onClick={async () => { if (await berichtZuruecksetzen(t)) neu(); }}>Zurücksetzen</button> : null}
                    {id === "endkontrolle" && faFuer(t.j) ? <span className="pb-todo__fa" data-pbfa={faFuer(t.j).fa.nr} data-pbfa-art={faFuer(t.j).ag.art}
                      title={"FA " + faFuer(t.j).fa.nr + " · " + faText(faFuer(t.j))}><FaKnopf t={faFuer(t.j)} fk={fk} /></span> : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="klein pb-todo__erkl">{erkl}</p>
          </section>
        ))}
      </div>

      {darf() && titelPlatz ? createPortal(<button type="button" className="knopf knopf--haupt" id="pb-ausfuellen" disabled={legt} onClick={ausfuellen}
        title="Anstehenden Bericht wählen oder frei HOCO Nr. und Art angeben">📝 Bericht ausfüllen</button>, titelPlatz) : null}
      {/* Berichte ohne FA (seit 1.1090.0), nur wenn es welche gibt */}
      {ohneFa.length ? <section className="pb-karte pb-ohnefa" id="pb-ohnefa">
        <div className="pb-kopfzeile">
          <h3 className="pb-titel">Berichte ohne FA {ohneFa.length ? <span className="marke">{ohneFa.length}</span> : null}</h3>
          {ohneFa.length > 5 ? <input type="search" className="pb-suche" id="pb-ohnefa-suche" placeholder="HOCO Nr., Art, Bemerkung" value={ofSuche}
            onChange={(e) => setOfSuche(e.target.value)} /> : null}
        </div>
        {!ofZeigen.length ? <p className="klein">Nichts gefunden.</p> : (
          <div className="pb-listen__rollen"><table className="tabelle pb-ohnefa__liste" id="pb-ohnefa-liste">
            <thead><tr><th>HOCO Nr.</th><th>Art</th><th>Datum</th><th>Stand</th><th>Bemerkung</th><th /></tr></thead>
            <tbody>
              {ofZeigen.map((p) => (
                <tr key={p.id} data-pbohnefa={p.id} onClick={() => oeffnen(p)}>
                  <td className="nowrap"><b>{p.hoco_nr}</b></td>
                  <td className="nowrap">{artName(p.kopf).name}</td>
                  <td className="klein nowrap">{datumText(p.datum || p.erstellt_am)}</td>
                  <td className="klein nowrap">{p.abgeschlossen_am ? "abgeschlossen" : "in Arbeit"}</td>
                  <td className="klein pb-ohnefa__bem">{p.bemerkung || ""}</td>
                  <td className="nowrap">{darf() ? <button type="button" className="knopf knopf--klein" data-pbohnefazuweisen={p.id}
                    onClick={async (e) => { e.stopPropagation(); if (await faZuweisen(p)) neu(); }}>FA zuweisen</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
        {!ofSuche && ofGefiltert.length > ofZeigen.length ? <div className="bs-mehr pb-mehr"><span className="klein">Die neusten {ofZeigen.length} von {alt.zahlText(ofGefiltert.length)}.</span>
          <button type="button" className="knopf" onClick={() => setOfAnzahl((n) => n + 20)}>Weitere anzeigen</button></div> : null}
      </section> : null}

      {/* Leiste über den Listen (seit 1.1024.0): für Admins „Alte löschen“;
          „Prüfmasse bearbeiten“ ist seit 1.1026.0 weg */}
      {alt.istAdmin() ? <div className="pb-leiste" id="pb-leiste">
        {alte ? <button type="button" className="knopf knopf--klein knopf--gefahr-leise" id="pb-alte-weg"
          title="Alle Protokolle von vor dem 2. Dezember 2026 löschen, damit die QS frisch anfängt"
          onClick={async () => { if (await alteProtokolleLoeschen(alte)) neu(); }}>🗑 Alte Protokolle löschen ({alte})</button> : null}
        {/* „Gelöschte Protokolle“ ist seit 1.1188.0 weg: Gelöschtes ist ganz weg (Patrick 11. Dezember 2026) */}
      </div> : null}

      {/* Zwei Listen nebeneinander, auf schmalen Geräten untereinander (seit 1.1012.0,
          ohne „Zuletzt bearbeitet“ seit 1.1024.0) */}
      <div className="pb-listen" id="pb-listen">
      {!alt.istExtern() && alt.meineRolle() !== "dienst"
        ? <ArtOhneBericht aqlListe={aqlListe} aqlOeffnen={aqlOeffnen} oeffnen={(hoco, idx, hatMasse) => {
          // Mit Vorlage (Excel oder Stammdaten) gleich die Vorlage mit „Prüfmasse OK“, sonst das leere Masse-Blatt
          const l = [...jeIndex.values()].filter((x) => x.hoco === hoco);
          // Seit 1.1126.0 genau der Index des Auftrags; ein neuer Index öffnet die Prüfung dafür
          const v = l.find((x) => gleicherIndex(x.idx, idx));
          if (v) vorlageAnsehen(v);
          else if (hatMasse) vorlageFuer(hoco, idx || ""); // ohne Index: der der Stammdaten
          else if (l[0]) vorlageAnsehen(l[0]);
          else { pbZustand.masse = hoco; zeichnen(); }
        }} /> : null}
      {jeIndex.size || aqlListe.length ? (
        <section className="pb-karte" id="pb-letzte">
          <div className="pb-kopfzeile">
            <h3 className="pb-titel">Vorlagen von den letzten Artikeln</h3>
            <input type="search" className="pb-suche" id="pb-letzte-suche" placeholder="HOCO Nr., Index suchen" value={vSuche}
              onChange={(e) => setVSuche(e.target.value)} />
          </div>
          {/* Prüfberichte oder AQL-Vorlagen (seit 1.1089.0) */}
          {aqlListe.length ? <div className="pb-vart" id="pb-vart" role="tablist">
            {jeIndex.size ? <button type="button" role="tab" aria-selected={!zeigtAql} className={"pb-vart__knopf" + (!zeigtAql ? " pb-vart__knopf--an" : "")} data-pbvart="pb"
              onClick={() => setVArt("pb")}>Prüfberichte <span className="marke">{gruppen.size}</span></button> : null}
            <button type="button" role="tab" aria-selected={zeigtAql} className={"pb-vart__knopf" + (zeigtAql ? " pb-vart__knopf--an" : "")} data-pbvart="aql"
              title="Jede HOCO Nr., deren ERP-Vorschriften oder Stammdaten AQL verlangen" onClick={() => setVArt("aql")}>
              AQL-Vorlagen <span className={"marke" + (aqlOffen ? " pb-todo__zahl" : "")} data-pbaqloffen={aqlOffen}>{aqlOffen ? aqlOffen + " offen" : aqlListe.length}</span></button>
          </div> : null}
          {zeigtAql ? <>
            <p className="klein">Jede HOCO Nr., deren Vorschriften im ERP (oder Stammdaten) AQL verlangen, braucht eine AQL-Vorlage: AQL, Prüfart und welche Masse gemessen werden. Rot = noch keine Prüfmasse, orange = AQL noch nicht eingerichtet.</p>
            {!aqlZeigen.length ? <p className="klein">Nichts gefunden.</p> : (
              <div className="pb-listen__rollen"><table className="tabelle pb-zuletzt" id="pb-aql-liste">
                <thead><tr><th>HOCO Nr.</th><th>Vorschrift ERP</th><th>AQL-Vorlage</th><th title="Masse mit Häkchen AQL / alle Masse">Masse</th><th title="Abgeschlossene AQL-Protokolle">Prot.</th><th /></tr></thead>
                <tbody>
                  {aqlZeigen.map((x) => (
                    <tr key={x.hoco} data-pbaql={x.hoco} data-pbaqlstand={x.stand} className={"pb-aqlv--" + x.stand} onClick={() => aqlOeffnen(x)}>
                      <td className="nowrap"><b className={x.stand === "ok" ? "pb-hoco-ok" : "pb-hoco-offen"}>{x.hoco}</b></td>
                      <td className="klein">{x.e ? x.e.text || "AQL" : <span title="Nur in den Stammdaten verlangt">Stammdaten</span>}</td>
                      <td className="klein nowrap">{x.av ? aqlKurz(x.av) : x.stand === "ohne" ? <b className="pb-rot">keine Prüfmasse</b> : <b className="pb-aqlv-offen">einrichten</b>}</td>
                      <td className="klein nowrap">{x.n ? x.aq + " / " + x.n : ""}</td>
                      <td className="klein nowrap">{x.prot || ""}</td>
                      <td className="nowrap"><button type="button" className="knopf knopf--klein" data-pbaqlknopf={x.hoco}
                        onClick={(e) => { e.stopPropagation(); aqlOeffnen(x); }}>{x.stand === "ok" ? "Ansehen" : "Einrichten"}</button></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            )}
            {!vSuche && aqlGefiltert.length > aqlZeigen.length ? <div className="bs-mehr pb-mehr"><span className="klein">{aqlZeigen.length} von {alt.zahlText(aqlGefiltert.length)}.</span>
              <button type="button" className="knopf" id="pb-aql-mehr" onClick={() => setAqlAnzahl((n) => n + 30)}>Weitere anzeigen</button></div> : null}
          </> : <>
          <p className="klein">Aus dem Prüfbericht der letzten Produktion wird eine Vorlage (je Index, alle Seiten zusammen). Eine Zeile je HOCO Nr., der Index ist wählbar. „Bericht“ öffnet sie; links stehen die abgeschlossenen Protokolle mit FA Nr. als PDF, die nicht mehr geändert werden.</p>
          {!letzteZeigen.length ? <p className="klein">{letzte.length ? "Nichts gefunden." : "Noch keine Vorlagen."}</p> : (
            <div className="pb-listen__rollen"><table className="tabelle pb-zuletzt" id="pb-letzte-liste">
              <thead><tr><th>HOCO Nr.</th><th>Index</th><th>Visum</th><th>Seiten</th><th title="Abgeschlossene Protokolle in der App">Prot.</th><th>Stand</th><th /></tr></thead>
              <tbody>
                {letzteZeigen.map((g) => { const x = gewaehlt(g); const b = masseBestaetigt(stammJe.get(x.hoco), x.idx); return (
                  <tr key={g.hoco} data-pbletzte={x.hoco} data-pbletzteidx={x.idx} onClick={() => vorlageAnsehen(x)}>
                    <td className="nowrap"><b className={b ? "pb-hoco-ok" : "pb-hoco-offen"} data-pbok={b ? "1" : "0"}
                      title={b ? bestaetigtTitel(b) : "Prüfmasse noch nicht bestätigt"}>{x.hoco}</b></td>
                    <td className="nowrap" onClick={(e) => { if (g.eintraege.length > 1) e.stopPropagation(); }}>
                      {g.eintraege.length > 1
                        ? <select className="pb-idx-wahl" data-pbletzteindex={g.hoco} value={x.idx} title="Index wählen"
                          onChange={(e) => setIdxWahl((w) => ({ ...w, [g.hoco]: e.target.value }))}>
                          {g.eintraege.map((y) => <option key={y.idx} value={y.idx}>{y.idx || "fehlt"}{masseBestaetigt(stammJe.get(y.hoco), y.idx) ? "" : " · offen"}</option>)}
                        </select>
                        : x.idx || <b className="pb-idx-fehlt" title="Weder im Bericht noch in den Stammdaten ein Index">fehlt</b>}</td>
                    <td className="nowrap" data-pbletztevisum="">{b ? <b title={bestaetigtTitel(b)}>{b.visum}</b> : null}</td>
                    {/* Ohne Dateinamen (seit 1.1029.0, Patrick: „Bericht soll weg, die Info ist useless,
                        Anz. Seiten aber gut“); der Name bleibt als Hinweis beim Darüberfahren */}
                    <td className="klein nowrap" data-pbletzteseiten="" title={x.dateien.map((d) => d.name).join(", ")}>{x.dateien.length || ""}</td>
                    <td className="klein nowrap" data-pbletzteprot="">{x.fertig || ""}</td>
                    <td className="klein nowrap">{zeitText(x.zeit)}</td>
                    <td className="nowrap"><button type="button" className="knopf knopf--klein" data-pbletzteansehen={x.d.id}
                      title="Vorlage bearbeiten, links die abgeschlossenen Protokolle als PDF"
                      onClick={(e) => { e.stopPropagation(); vorlageAnsehen(x); }}>Bericht</button></td>
                  </tr>
                ); })}
              </tbody>
            </table></div>
          )}
          {!vSuche && letzte.length > letzteZeigen.length ? <div className="bs-mehr pb-mehr"><span className="klein">Die neusten {letzteZeigen.length} von {alt.zahlText(letzte.length)}.</span>
            <button type="button" className="knopf" id="pb-letzte-mehr" onClick={() => setLetzteAnzahl((n) => n + 30)}>Weitere anzeigen ({Math.min(30, letzte.length - letzteZeigen.length)} weitere)</button></div> : null}
          </>}
        </section>
      ) : null}
      </div>
    </div>
  );
}

// Erste Zeile jedes Berichts: Material (Vorgabe „MPL“) und Mat. Charge (seit 1.1104.0)
// Seit 1.1113.0 steht der Werkstoff aus der Vorlage gleich nach „Material“
function MaterialZeile({ k, werkstoff, schreibt, setzen }) {
  return (
    <div className="pb-mat" id="pb-mat">
      <b>Material</b>
      {werkstoff ? <span className="pb-mat__werkstoff" id="pb-mat-werkstoff">{werkstoff}</span> : null}
      <input className="pb-mat__mpl" id="pb-mat-mpl" value={matMpl(k)} disabled={!schreibt} aria-label="Material"
        onChange={(x) => setzen("mat_mpl", x.target.value)} />
      <b>Mat. Charge</b>
      <input className="pb-mat__charge" id="pb-mat-charge" value={k.mat_charge || ""} disabled={!schreibt} aria-label="Mat. Charge"
        placeholder="z. B. Schmelze-Nr., wenn nötig" onChange={(x) => setzen("mat_charge", x.target.value)} />
    </div>
  );
}

function KopfRaster({ kopf, w, hoco }) {
  const felder = [["HOCO Nr.", hoco], ["Artikel", kopf.bezeichnung], ["Zeichnung", kopf.zeichnung], ["Index", kopf.index], ["Material", w.kopf.material],
    ["Bestellte Menge", w.kopf.menge ? alt.zahlText(Number(w.kopf.menge) || 0) : ""], ["Allg. Toleranz", kopf.alltol]];
  return (
    <div className="pb-kopf">
      {felder.filter(([, v]) => v).map(([n, v]) => <div key={n}><small>{n}</small><b>{v}</b></div>)}
    </div>
  );
}

// Prüfmasse bestätigt (seit 1.1026.0, wie „EB OK“): gilt nur für den Index, für
// den bestätigt wurde. Rot = noch nicht geprüft, schwarz mit Visum = bestätigt.
const gleicherIndex = (a, b) => !a || !b || String(a).trim().toUpperCase() === String(b).trim().toUpperCase();
// Seit 1.1126.0 hat ein früherer Index seine eigene Bestätigung (bestaetigtFuer)
export function masseBestaetigt(stamm, idx) {
  return bestaetigtFuer(stamm, idx);
}
const bestaetigtTitel = (b) => "Prüfmasse bestätigt von " + initialenAus(b.visum || b.name) + " am " + zeitText(b.am);

// ---------- Abgeschlossene Protokolle einer HOCO Nr. (seit 1.1072.0, Wunsch Patrick
// 4. Dezember 2026: „links eine Liste von allen abgeschlossenen Aufträgen mit FA Nr.,
// aber diese darf man nicht mehr abändern, sollen als PDF dort anzusehen sein“).
// Steht links neben der Vorlage im Masse-Blatt; Antippen zeigt nur das PDF. ----------
export function AbgeschlosseneProtokolle({ hoco }) {
  const [liste, setListe] = useState(null);
  const [laeuft, setLaeuft] = useState(null);
  // Alle Berichte der HOCO Nr. in einer Liste, mit Index zum Wählen (seit 1.1126.0)
  const [idxFilter, setIdxFilter] = useState("");
  useEffect(() => {
    let weg = false;
    protokolleLaden(hoco).then((l) => { if (!weg) setListe(l.filter((p) => p.abgeschlossen_am)); }, () => { if (!weg) setListe([]); });
    return () => { weg = true; };
  }, [hoco]);
  const zeigen = async (p) => {
    if (laeuft) return;
    setLaeuft(p.id);
    try {
      const blob = await protokollPdf(p);
      const name = ("Prüfprotokoll " + hoco + " " + artName(p.kopf).kurz + (p.fa_nr ? " FA " + p.fa_nr : "") + " " + (p.datum || "") + ".pdf").replace(/[\\/:*?"<>|]/g, "");
      alt.betrachter(URL.createObjectURL(blob), name, true);
    } catch (f) { alt.meldung("PDF ging nicht: " + fehlerText(f), "fehler"); }
    setLaeuft(null);
  };
  const pIdx = (p) => String(((p.kopf || {}).vorlage || {}).index || "").trim();
  const indexe = [...new Set((liste || []).map(pIdx).filter(Boolean))].sort();
  const sortiert = (liste || []).filter((p) => !idxFilter || idxNorm(pIdx(p)) === idxNorm(idxFilter))
    .sort((a, b) => String(b.abgeschlossen_am).localeCompare(String(a.abgeschlossen_am)));
  return (
    <div className="pb-fertige" id="pb-fertige" data-pbfertige={hoco}>
      <b className="pb-fertige__titel">Abgeschlossene Protokolle</b>
      {indexe.length > 1 ? <div className="pb-fertige__idx" id="pb-fertige-idx">
        {["", ...indexe].map((i) => <button key={i || "alle"} type="button" data-pbfertigeidx={i || "alle"}
          className={"pb-vart__knopf" + (idxFilter === i ? " pb-vart__knopf--an" : "")} onClick={() => setIdxFilter(i)}>{i ? "Index " + i : "Alle"}</button>)}
      </div> : null}
      {liste === null ? <p className="klein">Wird geladen …</p>
        : !sortiert.length ? <p className="klein" id="pb-fertige-leer">Noch keine abgeschlossenen Protokolle.</p> : (
        <ul className="pb-fertige__liste">
          {sortiert.map((p) => (
            <li key={p.id}>
              <button type="button" className="pb-fertige__eintrag" data-pbfertig={p.id} disabled={!!laeuft}
                title="Als PDF ansehen (nicht mehr änderbar)" onClick={() => zeigen(p)}>
                <b>{p.fa_nr ? "FA " + p.fa_nr : "ohne FA Nr."}{pIdx(p) ? " · Index " + pIdx(p) : ""}</b>
                <small>{artName(p.kopf).name} · {datumText(p.abgeschlossen_am)}{p.visum ? " · " + visumPerson(p.visum) : ""}{laeuft === p.id ? " · PDF wird erstellt …" : ""}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Vorlage aus dem Excel der letzten Produktion (seit 1.823.0, seit
// 1.872.0 gleich bearbeitbar, Wunsch Patrick 26. November 2026: „will nicht auf
// prüfmasse drücken müssen, soll alles gleich bearbeitbar sein … soll einfach
// gespeichert werden können … drucken … soll wie beim Excel Prüfbericht heissen“).
// Das Masse-Blatt geht gleich auf, Speichern legt die Masse in die Stammdaten. ----------
// ---------- Eine AQL-Vorlage (seit 1.1089.0) ----------
// Je HOCO Nr. einmal festlegen, wie die AQL-Stichprobe aussieht: AQL, Prüfniveau,
// Prüfart und welche Masse gemessen werden (Häkchen AQL in den Stammdaten). Das
// AQL-Protokoll nimmt diese Werte als Vorschlag, beim Start lässt sich alles wie
// bisher anpassen (Patrick 4. Dezember 2026: „soll jedes Mal fragen“). Vorschlag
// aus der ERP-Vorschrift, solange noch nichts eingerichtet ist.
function AqlVorlage({ hoco, erp, protokolle, zurueck, masseAnlegen }) {
  const [st, setSt] = useState(null);       // Stammdaten mit Massen (auch aus dem Excel)
  const [roh, setRoh] = useState(null);     // Stammdaten, wie sie gespeichert sind
  const [fehler, setFehler] = useState("");
  const [w, setW0] = useState(null);
  const [geaendert, setGeaendert] = useState(false);
  const [laeuft, setLaeuft] = useState(false);
  const setW = (f) => { setW0(f); setGeaendert(true); };
  useEffect(() => {
    let weg = false;
    Promise.all([stammMitMassen(hoco), stammLaden(hoco).catch(() => null)]).then(([s, r]) => {
      if (weg) return;
      const zeilen = (s && s.zeilen) || [];
      const av = ((r && r.kopf) || {}).aqlVorlage || null;
      const v = erp && erp.vorschlag;
      // Masse: gespeicherte Häkchen, sonst die Wahl vom letzten AQL-Protokoll
      let wahl = masse(zeilen).filter((z) => z.aql).map((z) => z.id);
      if (!wahl.length) {
        const ids = new Set(masse(zeilen).map((z) => z.id));
        const vor = (protokolle || []).find((p) => p.hoco_nr === hoco && (p.kopf || {}).art === "aql" && Array.isArray((p.kopf || {}).auswahl));
        wahl = vor ? vor.kopf.auswahl.filter((x) => ids.has(x)) : [];
      }
      setSt(s || { zeilen: [] }); setRoh(r);
      setW0({
        aql: av ? av.aql : v && v.aql != null ? v.aql : (s && s.aql) ?? 0.65,
        niveau: "II",
        pruefart: av ? av.pruefart || "reduziert" : (v && v.art) || "reduziert",
        wahl: new Set(wahl),
      });
      setGeaendert(!av);
    }).catch((f) => { if (!weg) setFehler(fehlerText(f)); });
    return () => { weg = true; };
  }, [hoco]);
  const schreibt = darf();
  const setzen = (n, v) => setW((x) => ({ ...x, [n]: v }));
  const umschalten = (id) => setW((x) => { const n = new Set(x.wahl); if (n.has(id)) n.delete(id); else n.add(id); return { ...x, wahl: n }; });
  const alleM = masse((st && st.zeilen) || []);
  const av = ((roh && roh.kopf) || {}).aqlVorlage || null;

  const speichern = async () => {
    if (!w || laeuft) return false;
    const aql = aqlZahl(w.aql), niveau = "II";
    if (aql == null) { alt.meldung("AQL eintragen.", "warn"); return false; }
    if (!w.wahl.size) { alt.meldung("Mindestens ein Mass für die AQL-Prüfung wählen.", "warn"); return false; }
    setLaeuft(true);
    let gut = false;
    try {
      // Gespeicherte Masse behalten, nur das Häkchen AQL setzen; Masse nur aus dem
      // Excel kommen dabei in die Stammdaten (wie beim ersten Protokoll)
      const quelle = roh && (roh.zeilen || []).length ? roh.zeilen : st.zeilen;
      const zeilen = quelle.map((z) => (z.abschnitt ? z : { ...z, aql: w.wahl.has(z.id) }));
      const arten0 = roh && (roh.arten || []).length ? roh.arten : ["erstteil", "endkontrolle"];
      const kopf = { ...((roh && roh.kopf) || (st && st.kopf) || {}),
        aqlVorlage: { aql, niveau, pruefart: w.pruefart || "normal", am: new Date().toISOString(), von: eigenesVisum() || "" } };
      await stammSpeichern(hoco, { arten: arten0.includes("aql") ? arten0 : [...arten0, "aql"], aql, niveau, zeilen, kopf });
      const r = await stammLaden(hoco).catch(() => null);
      setRoh(r); setGeaendert(false); gut = true;
      alt.meldung("AQL-Vorlage von " + hoco + " gespeichert.", "gut");
    } catch (f) { alt.meldung(fehlerText(f), "fehler"); }
    setLaeuft(false);
    return gut;
  };
  const zu = async () => {
    if (geaendert && schreibt && w && av) {
      const ok = await alt.nachfragen({ titel: "Nicht gespeichert", text: "Die Änderungen an der AQL-Vorlage sind noch nicht gespeichert. Trotzdem zurück?", bestaetigen: "Verwerfen" });
      if (!ok) return;
    }
    zurueck();
  };
  const plan = w ? aqlPlan(1000, w.aql, w.niveau, w.pruefart) : null;

  return (
    <div className="pb pb-aqlv" data-pbaqlvorlage={hoco}>
      <div className="pb-kopfzeile pb-werkzeug">
        <button type="button" className="knopf knopf--klein" data-esc-zurueck onClick={zu}>← Prüfberichte</button>
        <h3 className="pb-titel">AQL-Vorlage · {hoco}</h3>
        <ZeichnungKnopf hoco={hoco} />
        {av ? <span className="klein" id="pb-aqlv-stand">✓ Eingerichtet{av.von ? " von " + av.von : ""}{av.am ? " · " + zeitText(av.am) : ""}</span>
          : <span className="pb-visum-offen" id="pb-aqlv-stand">Noch nicht eingerichtet</span>}
      </div>
      {fehler ? <p className="pb-rot">{fehler}</p> : !w ? <p className="klein">Wird geladen …</p> : <>
        {erp ? <p className="klein pb-aqlstart__erp" id="pb-aqlv-erp">Vorschrift im ERP: <b>{erp.text || "AQL"}</b></p>
          : <p className="klein" id="pb-aqlv-erp">Im ERP steht keine AQL-Vorschrift, die Stammdaten verlangen AQL.</p>}
        <div className="pb-felder pb-aqlstart__felder">
          <AqlFelder aql={w.aql} niveau={w.niveau} schreibt={schreibt} setzen={setzen} />
          <PruefartFeld wert={w.pruefart} schreibt={schreibt} setzen={setzen} />
        </div>
        {plan ? <p className="klein" id="pb-aqlv-plan">Zum Beispiel bei 1'000 Stück: Stichprobe {alt.zahlText(plan.n)}, annehmen bis {plan.ac}, zurückweisen ab {plan.re} n.i.O. je Mass. Die Losgrösse kommt beim Start aus dem Auftrag.</p> : null}
        <h4>Masse für die AQL-Prüfung</h4>
        {!alleM.length ? <div className="pb-aqlv-leer">
          <p className="pb-rot" id="pb-aqlv-ohne">Für {hoco} sind noch keine Prüfmasse erfasst.</p>
          {schreibt ? <button type="button" className="knopf" id="pb-aqlv-masse" onClick={() => masseAnlegen(hoco)}>Prüfmasse anlegen</button> : null}
        </div> : <>
          {schreibt ? <div className="pb-leiste">
            <button type="button" className="knopf knopf--klein" id="pb-aqlv-alle" onClick={() => setW((x) => ({ ...x, wahl: new Set(alleM.map((z) => z.id)) }))}>Alle wählen</button>
            <button type="button" className="knopf knopf--klein" id="pb-aqlv-keine" onClick={() => setW((x) => ({ ...x, wahl: new Set() }))}>Keine</button>
            <span className="klein">{w.wahl.size} von {alleM.length} gewählt</span>
          </div> : null}
          <div className="pb-listen__rollen"><table className="tabelle pb-aqlv-masse" id="pb-aqlv-liste">
            <thead><tr><th>AQL</th><th>Nr.</th><th>Soll</th><th>Prüfmittel/Hinweis</th></tr></thead>
            <tbody>
              {st.zeilen.map((z, i) => (z.abschnitt
                ? <tr key={"a" + i} className="pb-aqlv-abschnitt"><td colSpan={4}><b>{z.abschnitt}</b></td></tr>
                : <tr key={z.id} onClick={() => schreibt && umschalten(z.id)}>
                  <td><input type="checkbox" data-pbaqlvmass={z.id} checked={w.wahl.has(z.id)} disabled={!schreibt}
                    onClick={(e) => e.stopPropagation()} onChange={() => umschalten(z.id)} /></td>
                  <SollZelle z={z} />
                  <td className="klein">{z.pm}</td>
                </tr>))}
            </tbody>
          </table></div>
        </>}
        {schreibt && alleM.length ? <div className="pb-leiste">
          <button type="button" className="knopf knopf--haupt" id="pb-aqlv-speichern" disabled={laeuft || (!geaendert && !!av)} onClick={speichern}>{av ? "Speichern" : "AQL-Vorlage speichern"}</button>
        </div> : null}
      </>}
    </div>
  );
}

function VorlageLeer({ v, zurueck, wechseln }) {
  const [st, setSt] = useState({ laedt: true });
  const [stamm, setStamm] = useState(undefined);
  const [w, setW0] = useState(null);
  const [geaendert, setGeaendert] = useState(true);
  const [laeuft, setLaeuft] = useState(false);
  const neuFokus = useRef(null);
  const setW = (f) => { setW0(f); setGeaendert(true); };
  useEffect(() => {
    let weg = false;
    // Das Excel muss nur lesbar sein, wenn es noch keine gespeicherten Masse gibt
    Promise.all([(v.dateien || []).length ? vorlageLaden(v.dateien).catch((f) => ({ zeilen: [], kopf: {}, fehler: f })) : { zeilen: [], kopf: {}, fehler: new Error("keine Datei") },
      stammLaden(v.hoco).catch(() => null)]).then(([x, s]) => {
      if (weg) return;
      const sMasse = !!(s && (s.zeilen || []).length);
      // Früherer Index mit eigenen Massen (seit 1.1126.0): aus dem Archiv der Stammdaten
      const arch = sMasse && !istAktuellerIndex(s, v.idx) ? archivEintrag(s, v.idx) : null;
      // Neuer Index ohne eigenen Bericht (Auftrag mit neuem Index): die Masse des aktuellen
      // Index als Ausgangslage, die QS prüft sie nach der neuen Zeichnung
      const neuIdx = sMasse && !arch && !istAktuellerIndex(s, v.idx);
      if (x.fehler && !sMasse) throw x.fehler;
      // Stehen für die HOCO Nr. (und diesen Index) schon Masse in den Stammdaten,
      // zeigt das Blatt diese (seit 1.1026.0): sonst wären bestätigte oder
      // nachgebesserte Masse beim nächsten Öffnen wieder die aus dem Excel.
      const ausStamm = sMasse && !arch && !neuIdx;
      const ausExcel = !arch && !ausStamm && !x.fehler && (x.zeilen || []).length;
      const quelle = arch ? eindeutigeIds(arch.zeilen || []) : ausStamm || !ausExcel ? eindeutigeIds(s.zeilen) : eindeutigeIds(x.zeilen || []);
      const zeilen = [];
      for (const z of quelle) zeilen.push({ ...z, id: z.id || zeilenId(zeilen, z) });
      const kopf = arch ? { ...(arch.kopf || {}) } : ausStamm || !ausExcel ? { ...(x.kopf || {}), ...(s.kopf || {}) } : { ...((s && s.kopf) || {}), ...(x.kopf || {}) };
      kopf.index = arch ? archivSchluessel(s, v.idx) : ausStamm ? (kopf.index || v.idx || "") : neuIdx ? v.idx : (x.kopf || {}).index || v.idx || kopf.index || "";
      delete kopf.bestaetigt; delete kopf._indexe;
      if (ausStamm || arch) s.__bestaetigt = true;
      setStamm(s); setSt({ v: x, ausStamm, arch: !!arch, neuIdx, alterIdx: neuIdx ? stammIndexVon(s) : "" });
      setW0({ zeilen, kopf }); setGeaendert(!ausStamm && !arch);
    }).catch((f) => { if (!weg) setSt({ fehler: fehlerText(f) }); });
    return () => { weg = true; };
  }, [v]);
  const vor = st.v;
  const teilweise = (vor && vor.teilweise) || [];
  const hatMasse = !!(stamm && (stamm.zeilen || []).length);
  const idx = (w && w.kopf && w.kopf.index) || v.idx || "";
  const titel = "Prüfbericht" + (idx ? " · Index " + idx : "");

  const zeileSetzen = (id, n, val) => setW((x) => ({ ...x, zeilen: x.zeilen.map((z) => (z.id === id ? { ...z, [n]: val } : z)) }));
  const zeileWeg = (id) => setW((x) => ({ ...x, zeilen: x.zeilen.filter((z) => z.id !== id) }));
  const zeilenLeeren = (ids) => setW((x) => ({ ...x, zeilen: x.zeilen.map((z) => (!ids.has(z.id) ? z : "abschnitt" in z ? { ...z, abschnitt: "" } : { ...z, nr: "", soll: "", pm: "", ll: false, aql: false, pm_nr: null, pm_id: null, pm_ids: null, pm_art: null, tol_min: undefined, tol_max: undefined })) }));
  const zeilenWeg = (ids) => setW((x) => ({ ...x, zeilen: x.zeilen.filter((z) => !ids.has(z.id)) }));
  const zeileDazu = (abschnitt, bei) => setW((x) => {
    const nrn = x.zeilen.map((z) => parseInt(z.nr, 10)).filter((n) => !isNaN(n));
    const z = abschnitt ? { abschnitt: "Neuer Abschnitt" } : { nr: String((nrn.length ? Math.max(...nrn) : 0) + 1), soll: "", pm: "" };
    const neu = { ...z, id: zeilenId(x.zeilen, z) };
    const l = [...x.zeilen]; l.splice(bei == null ? l.length : bei, 0, neu);
    neuFokus.current = neu.id;
    return { ...x, zeilen: l };
  });
  const schieben = (i, d) => setW((x) => { const z = [...x.zeilen]; const j = i + d; if (j < 0 || j >= z.length) return x; [z[i], z[j]] = [z[j], z[i]]; return { ...x, zeilen: z }; });

  // Speichern: die Masse kommen in die Stammdaten der HOCO Nr.; danach nehmen
  // Erstteilprüfung und Endkontrolle sie von dort.
  const speichern = async (still) => {
    if (!w || laeuft) return false;
    if (hatMasse && !stamm.__bestaetigt && !st.neuIdx) {
      const ok = await alt.nachfragen({ titel: "Masse ersetzen?", text: "Für " + v.hoco + " stehen schon " + stamm.zeilen.length + " Masse in den Stammdaten. Speichern ersetzt sie durch dieses Blatt.", bestaetigen: "Ersetzen" });
      if (!ok) return false;
    }
    let gut = false;
    setLaeuft(true);
    try {
      // Früherer Index: nur sein Eintrag im Archiv, der aktuelle Index bleibt (seit 1.1126.0)
      if (st.arch) {
        await archivSpeichern(v.hoco, idx, w.zeilen.map((z) => ({ ...z })), w.kopf);
        const s = await stammLaden(v.hoco).catch(() => null);
        if (s) s.__bestaetigt = true;
        setStamm(s); setGeaendert(false); setLaeuft(false);
        if (still !== true) alt.meldung("Gespeichert: Prüfmasse von " + v.hoco + " Index " + idx + "." + (masseBestaetigt(s, idx) ? "" : " Sie brauchen wieder ein Visum („Prüfmasse OK“)."), "gut");
        return true;
      }
      const arten = stamm && (stamm.arten || []).length ? stamm.arten : ["erstteil", "endkontrolle"];
      const kopf = await kopfInStammdaten(v.hoco, w.kopf);
      await stammSpeichern(v.hoco, { arten, aql: stamm ? stamm.aql ?? null : null, niveau: stamm ? stamm.niveau || null : null,
        zeilen: w.zeilen.map((z) => ({ ...z })), kopf });
      const s = await stammLaden(v.hoco).catch(() => null);
      if (s) s.__bestaetigt = true;
      setStamm(s); setGeaendert(false); gut = true;
      setSt((x) => ({ ...x, neuIdx: false, ausStamm: true }));
      if (still !== true) alt.meldung("Gespeichert: " + w.zeilen.filter((z) => z.soll).length + " Masse in den Stammdaten von " + v.hoco + "."
        + (bestaetigungVon(s) ? "" : " Die Prüfmasse brauchen wieder ein Visum („Prüfmasse OK“)."), "gut");
    } catch (f) { alt.meldung(fehlerText(f), "fehler"); }
    setLaeuft(false);
    return gut;
  };

  // „Prüfmasse OK“ wie „EB OK“ beim Einrichtblatt: speichert, was noch offen ist,
  // und hält fest, wer bestätigt hat (Visum = Initialen, z. B. Ramona Jordi = RJ)
  const bestaetigt = !geaendert ? masseBestaetigt(stamm, idx) : null;
  // Bestätigte Prüfmasse sind gesperrt (seit 1.1079.0, Patrick 4. Dezember 2026: „die Vorlage auch
  // nicht [bearbeiten], ausser man drückt oben den Knopf Bearbeiten, dann soll stehen: wurde von …
  // am … geprüft und freigegeben, und dann trotzdem anpassen oder abbrechen“). Unbestätigte (rot)
  // bleiben gleich bearbeitbar, damit man sie bereinigen und bestätigen kann.
  const [frei, setFrei] = useState(false);
  const gesperrt = !!bestaetigt && !frei;
  const schreibtHier = darf() && !gesperrt;
  const bearbeitenFragen = async () => {
    const ok = await alt.nachfragen({ titel: "Prüfmasse bearbeiten?",
      text: "Die Prüfmasse von " + v.hoco + (idx ? " Index " + idx : "") + " wurden von " + initialenAus(bestaetigt.visum || bestaetigt.name) + " am "
        + zeitText(bestaetigt.am) + " geprüft und freigegeben. Nach einer Änderung braucht es wieder ein Visum.",
      bestaetigen: "Trotzdem anpassen", abbrechen: "Abbrechen" });
    if (ok) setFrei(true);
  };
  const okDruecken = async () => {
    if (!w || laeuft) return;
    // Visum ohne Punkte („R.J“ → „RJ“, Wunsch Patrick: „Ramona Jordi RJ“)
    const ohnePunkt = (t) => String(t || "").toUpperCase().replace(/[.\s]/g, "");
    const ich = eigenesVisum();
    const visa = await qsVisa().catch(() => []);
    const wahl = [];
    if (ich) wahl.push([ich, ich + " · " + ((alt.profil && alt.profil.full_name) || "ich")]);
    for (const x of visa) if (x.k && !wahl.some(([k]) => k === ohnePunkt(x.k))) wahl.push([ohnePunkt(x.k), ohnePunkt(x.k) + " · " + x.name]);
    const e = await alt.dialogFelder({ titel: "Prüfmasse OK",
      text: "Stimmen die Prüfmasse von " + v.hoco + (idx ? " Index " + idx : "") + "? Mit dem Visum ist bestätigt, dass sie geprüft sind. Wird danach etwas geändert, braucht es wieder ein Visum.",
      felder: wahl.length ? [{ name: "visum", label: "Visum", auswahl: wahl, wert: ich || wahl[0][0] }] : [{ name: "visum", label: "Visum (Initialen)", pflicht: true }],
      bestaetigen: "Prüfmasse OK" });
    const visum = ohnePunkt(e && e.visum);
    if (!visum) return;
    if ((geaendert || !hatMasse) && !(await speichern(true))) return;
    setLaeuft(true);
    try {
      const p = visa.find((x) => ohnePunkt(x.k) === visum);
      const name = visum === ohnePunkt(ich) ? (alt.profil && alt.profil.full_name) || "" : (p && p.name) || "";
      await stammBestaetigen(v.hoco, visum, name, idx);
      const s = await stammLaden(v.hoco).catch(() => null);
      if (s) s.__bestaetigt = true;
      setStamm(s); setGeaendert(false);
      alt.meldung("Prüfmasse von " + v.hoco + " bestätigt, Visum " + visum + ".", "gut");
    } catch (f) { alt.meldung(fehlerText(f), "fehler"); }
    setLaeuft(false);
  };

  // Leeres Protokoll für ein Teil zum Ausfüllen von Hand (leerProtokoll.js)
  const drucken = async () => {
    if (!w) return;
    const k = w.kopf || {};
    try {
      const { leerProtokollDrucken } = await import("./leerProtokoll.js");
      // Index steht in den Feldern, nicht im Titel (seit 1.1171.0, Patrick 10. Dezember 2026)
      await leerProtokollDrucken({ titel: "Prüfbericht", zeilen: w.zeilen,
        felder: [["HOCO Nr.", v.hoco], ["Artikel", k.bezeichnung], ["Zeichnung", k.zeichnung], ["Index", k.index || idx], ["Allg. Toleranz", k.alltol]],
        datei: "Prüfbericht " + v.hoco + (idx ? " Index " + idx : "") + ".pdf" });
    } catch (f) { alt.meldung("Drucken ging nicht: " + fehlerText(f), "fehler"); }
  };

  if (!w) return (
    <div className="pb pb-blattseite" data-pbvorlage={v.hoco}>
      <div className="pb-kopfzeile pb-werkzeug">
        <button type="button" className="knopf knopf--klein" data-esc-zurueck onClick={zurueck}>← Prüfberichte</button>
      </div>
      {st.laedt ? <p className="klein">Vorlage wird gelesen …</p> : null}
      {st.fehler ? <p className="pb-rot" id="pb-vorlage-fehler">⚠ Datei konnte nicht gelesen werden: {st.fehler}</p> : null}
    </div>
  );
  // Index wählen (seit 1.1126.0): alle Indexe der HOCO Nr. aus der Liste und den Stammdaten
  const idxListe = [];
  for (const i of [...(v.indexe || []).map((y) => y.idx), ...bekannteIndexe(stamm), idx]) {
    if (i && !idxListe.some((y) => idxNorm(y) === idxNorm(i))) idxListe.push(i);
  }
  const indexWechseln = async (neuI) => {
    if (!wechseln || idxNorm(neuI) === idxNorm(idx)) return;
    if (geaendert && (st.ausStamm || st.arch) && !(await alt.nachfragen({ titel: "Index wechseln?",
      text: "Die Änderungen an Index " + idx + " sind noch nicht gespeichert und gehen verloren.", bestaetigen: "Wechseln" }))) return;
    const y = (v.indexe || []).find((z) => idxNorm(z.idx) === idxNorm(neuI));
    wechseln({ ...v, idx: neuI, dateien: y ? y.dateien : [] });
  };
  const extra = (
    <>
      {idxListe.length > 1 && wechseln ? <label className="klein pb-vorlage-idx">Index{" "}
        <select id="pb-vorlage-index" value={idx} onChange={(e) => indexWechseln(e.target.value)}>
          {idxListe.map((i) => <option key={i} value={i}>{i}{masseBestaetigt(stamm, i) ? "" : " · offen"}</option>)}
        </select></label> : null}
      {st.neuIdx ? <span className="pb-visum-offen" id="pb-vorlage-neuidx">Neuer Index {idx}: Masse von Index {st.alterIdx} übernommen, bitte nach der Zeichnung prüfen. Index {st.alterIdx} bleibt gespeichert.</span> : null}
      {st.arch ? <span className="klein" id="pb-vorlage-frueher">Früherer Index (aktuell: {stammIndexVon(stamm)})</span> : null}
      <ZeichnungKnopf hoco={v.hoco} />
      <button type="button" className="knopf knopf--klein" id="pb-vorlage-drucken" onClick={drucken}>Drucken</button>
      {teilweise.length ? <span className="pb-rot klein" id="pb-vorlage-teilweise">⚠ Zum Teil nicht lesbar: {teilweise.join("; ")}. Fehlende Masse direkt im Blatt ergänzen.</span> : null}
      <span className="klein" id="pb-vorlage-stand">{hatMasse && !geaendert ? "✓ In den Stammdaten gespeichert" : hatMasse ? "In den Stammdaten stehen " + stamm.zeilen.length + " Zeilen" : "Noch nicht in den Stammdaten"}</span>
      {bestaetigt
        ? <span className="pb-visum-ok" id="pb-vorlage-visum" title={bestaetigtTitel(bestaetigt)}>✓ Prüfmasse OK · Visum <b>{bestaetigt.visum}</b> · {zeitText(bestaetigt.am)}</span>
        : <span className="pb-visum-offen" id="pb-vorlage-visum">Prüfmasse noch nicht bestätigt</span>}
      {darf() && gesperrt ? <button type="button" className="knopf knopf--klein" id="pb-vorlage-bearbeiten" onClick={bearbeitenFragen}>✎ Bearbeiten</button> : null}
      {darf() && !bestaetigt ? <button type="button" className="knopf knopf--klein" id="pb-vorlage-ok" disabled={laeuft} onClick={okDruecken}>Prüfmasse OK</button> : null}
    </>
  );
  return (
    <div className="pb" data-pbvorlage={v.hoco}>
      {createPortal(<MasseBlatt w={w} hoco={v.hoco} schreibt={schreibtHier} kopfSetzen={(k, x) => setW((y) => ({ ...y, kopf: { ...y.kopf, [k]: x } }))} zeileSetzen={zeileSetzen} zeileWeg={zeileWeg} zeilenLeeren={zeilenLeeren}
        zeilenWeg={zeilenWeg} zeileDazu={zeileDazu} schieben={schieben} ordnen={(ids, vor) => setW((x) => ({ ...x, zeilen: zeilenOrdnen(x.zeilen, ids, vor) }))} neuFokus={neuFokus} geaendert={geaendert} laeuft={laeuft}
        speichern={speichern} zu={zurueck} titel={titel} label={"Prüfbericht " + v.hoco} weiterText={"Prüfbericht " + v.hoco + " · Fortsetzung"}
        standSetzen={setW} extra={extra} zusatz={<AbgeschlosseneProtokolle hoco={v.hoco} />} zuText="Die Änderungen an der Vorlage sind noch nicht in den Stammdaten gespeichert." />, document.body)}
    </div>
  );
}

// ---------- Ein Protokoll, als A4-Blatt ----------
function Protokoll({ p, zurueck }) {
  const hoco = p.hoco_nr;
  // Doppelte Zeilen-Kennungen trennen (seit 1.967.7), sonst füllt eine Eingabe zwei Zeilen
  const [w, setW] = useState(() => ({ ...p, kopf: { ...(p.kopf || {}), ...((p.kopf || {}).zeilen ? { zeilen: eindeutigeIds(p.kopf.zeilen) } : {}) }, werte: { ...(p.werte || {}) } }));
  const [stand, setStand] = useState("");
  const zu = !!w.abgeschlossen_am;
  const schreibt = darf() && !zu;
  // Produktion durch: abgeschlossener Bericht endgültig (seit 1.1180.0)
  const [durch, setDurch] = useState(false);
  useEffect(() => { let weg = false; produktionDurch(w).then((x) => { if (!weg) setDurch(x); }); return () => { weg = true; }; }, [w.job_id || "", w.fa_nr || "", w.abgeschlossen_am || ""]);
  const endgueltig = zu && durch;
  const art = w.kopf.art || "erstteil";
  // Ohne die Werkstoff-Zeile; deren Text steht oben in der Material-Zeile (seit 1.1113.0)
  const zeilen = mitPmIst(ohneWerkstoff(w.kopf.zeilen), w.kopf);
  const timer = useRef(null);
  // „Vorlage öffnen“ zeigt die Prüfvorlage (Masse der HOCO Nr.) gleich hier statt
  // des HOCO-Fensters (seit 1.1099.1, Patrick 6. Dezember 2026: „Stammdaten weg,
  // soll wenn schon Vorlage öffnen heissen“).
  const [vorlageOffen, setVorlageOffen] = useState(false);
  const [geschw, setGeschw] = useState([]);
  const [sig, setSig] = useState(null);   // offenes Unterschrift-Fenster: resolve
  useEffect(() => { let weg = false; unterschriftSchrift(); geschwisterLaden(p).then((l) => { if (!weg) setGeschw(l); }); return () => { weg = true; }; }, [p.id]);
  // Nach Rückgängig (z. B. „abgeschlossen“ zurückgenommen) den Stand aus der Datenbank holen (seit 1.1079.0)
  useEffect(() => {
    const frisch = async () => {
      // Auch die FA-Zuweisung (seit 1.1090.0), sonst schriebe das nächste Speichern die alte zurück
      const r = await alt.db.from("pruefprotokolle").select("abgeschlossen_am, job_id, fa_nr").eq("id", p.id).maybeSingle();
      if (r && r.data && !r.error) setW((x) => ((x.abgeschlossen_am || null) === (r.data.abgeschlossen_am || null) && (x.job_id || null) === (r.data.job_id || null) && (x.fa_nr || null) === (r.data.fa_nr || null) ? x
        : { ...x, abgeschlossen_am: r.data.abgeschlossen_am || null, job_id: r.data.job_id || null, fa_nr: r.data.fa_nr || null }));
    };
    const h = () => { frisch().catch(() => {}); };
    window.addEventListener("hofer-rueckgaengig", h);
    return () => window.removeEventListener("hofer-rueckgaengig", h);
  }, [p.id]);
  // Prüfmasse ohne Visum (seit 1.1030.0): gleich beim Öffnen, bevor man
  // ausfüllt, bitten, die Masse zu prüfen; „Zurück“ schliesst das Protokoll
  const vorlageIndex = ((w.kopf || {}).vorlage || {}).index || "";
  const [masseAnpassen, setMasseAnpassen] = useState(false);
  useEffect(() => {
    if (zu || !schreibt || (w.kopf || {}).alt) return;
    let weg = false;
    visumHinweisStart(w.id, hoco, vorlageIndex).then((ja) => { if (!ja && !weg) zurueck(); }, () => {});
    return () => { weg = true; };
  }, [p.id]);
  const letzt = useRef(w);
  letzt.current = w;
  // Ältere Protokolle ohne Material holen es einmal aus dem Auftrag
  useEffect(() => {
    if (w.kopf.material || !w.job_id) return;
    let weg = false;
    alt.db.from("jobs").select("material_bez, material_dm").eq("id", w.job_id).maybeSingle().then(({ data }) => {
      const mat = materialText(data);
      if (!weg && mat) setW((x) => ({ ...x, kopf: { ...x.kopf, material: mat } }));
    }, () => {});
    return () => { weg = true; };
  }, [w.job_id]);
  // Ältere Protokolle ohne Maschinennummer holen sie einmal aus dem Auftrag (seit 1.1018.0)
  useEffect(() => {
    if (!w.job_id) return;
    let weg = false;
    maschineDesAuftrags(w.job_id).then((jm) => {
      const voll = maschineMitNr(letzt.current.kopf.maschine, jm);
      if (!weg && voll && voll !== letzt.current.kopf.maschine) setW((x) => ({ ...x, kopf: { ...x.kopf, maschine: voll } }));
    });
    return () => { weg = true; };
  }, [w.job_id]);

  const speichern = async (x) => {
    setStand("Speichert …");
    const { error } = await alt.db.from("pruefprotokolle").update({
      fa_nr: x.fa_nr || null, kopf: x.kopf, werte: x.werte, datum: x.datum || null, visum: x.visum || null,
      bemerkung: x.bemerkung || null, entscheid: x.entscheid || null, abgeschlossen_am: x.abgeschlossen_am || null,
    }).eq("id", x.id);
    setStand(error ? "Nicht gespeichert: " + fehlerText(error) : "Gespeichert");
    return !error;
  };
  // Speichert von selbst 0.8 s nach der letzten Eingabe, immer den neusten
  // Stand (seit 1.978.0, sonst ginge ein eben angefügter Keyence-Bericht verloren)
  const aendern = (f) => {
    setW((x) => { const n = f(x); clearTimeout(timer.current); timer.current = setTimeout(() => speichern(letzt.current), 800); return n; });
  };
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); speichern(letzt.current); } }, []);
  const kopfSetzen = (n, v) => aendern((x) => ({ ...x, kopf: { ...x.kopf, [n]: v } }));
  const setzen = (n, v) => aendern((x) => ({ ...x, [n]: v }));
  // Prüfmittel-Zelle antippen: das Stück wählen, das man wirklich hat (seit 1.1125.0,
  // Patrick 8. Dezember 2026). Gilt für alle Masse mit derselben Lehre in diesem Protokoll.
  const pmIstWahl = async (z) => {
    const r = await pmIstWaehlen(z, hoco, z._pmIst || null);
    if (!r) return;
    const key = pmSchluessel(z);
    aendern((x) => {
      const ist = { ...(x.kopf.pm_ist || {}) };
      for (const y of x.kopf.zeilen || []) {
        if (!y || "abschnitt" in y || pmSchluessel(y) !== key) continue;
        if (r.leer) delete ist[y.id]; else ist[y.id] = { pm_id: r.pm_id, nr: r.nr, text: r.text };
      }
      return { ...x, kopf: { ...x.kopf, pm_ist: ist } };
    });
  };
  // Hat die Produktion im Pad Mode (PP QS) schon angegeben, welche Lehre sie benutzt,
  // steht diese Nr. gleich im Protokoll (einmal beim Öffnen, nur leere Zeilen)
  useEffect(() => {
    if (!schreibt || !w.job_id || art !== "erstteil") return;
    let weg = false;
    (async () => {
      const prod = await prodLaden(w.job_id).catch(() => null);
      const pad = prod && prod.werte && prod.werte._lehren && prod.werte._lehren.liste;
      if (!pad || !pad.length) return;
      const vor = await pmIstAusPad(ohneWerkstoff(letzt.current.kopf.zeilen), pad, hoco);
      if (weg) return;
      const da = letzt.current.kopf.pm_ist || {};
      const neu = Object.fromEntries(Object.entries(vor).filter(([id]) => !da[id]));
      if (Object.keys(neu).length) aendern((x) => ({ ...x, kopf: { ...x.kopf, pm_ist: { ...(x.kopf.pm_ist || {}), ...neu } } }));
    })().catch(() => {});
    return () => { weg = true; };
  }, [p.id]);

  const abschliessen = async () => {
    const e = auswerten(w);
    // AQL hat keinen Prüf-Entscheid zum Wählen: das AQL-Ergebnis entscheidet (seit 1.1109.0,
    // Patrick 7. Dezember 2026: „AQL braucht kein Prüfentscheid“)
    if (art !== "aql" && !w.entscheid) { alt.meldung("Bitte zuerst den Prüf-Entscheid wählen.", "warn"); return; }
    // Nicht jedes Mass ist bei jeder Prüfung dran (z. B. nach Eloxieren oder
    // Schleifen erst bei Zwischen- oder Endkontrolle): leere Felder sind
    // nur bei AQL und der echten Endkontrolle eine Frage wert, nie bei der
    // Zwischenkontrolle (seit 1.887.2, Wunsch Patrick: „erst bei end“)
    if (e.offen && (art === "aql" || (art === "endkontrolle" && !istZwischen(w.kopf)))) {
      const ok = await alt.nachfragen({ titel: "Noch leere Felder", text: e.offen + " Felder sind noch leer. Trotzdem abschliessen?", bestaetigen: "Abschliessen" });
      if (!ok) return;
    }
    // Prüfmasse ohne Visum: nochmals fragen, ob alle Masse stimmen (seit 1.1030.0);
    // „Ja“ setzt mit dem Visum dieses Protokolls auch das Visum der Prüfmasse
    const masseOk = await visumFrageEnde(hoco, vorlageIndex, "Mit „Ja“ gilt das Visum beim Abschliessen auch als Visum für die Prüfmasse.");
    if (masseOk === false) {
      // Nicht alles stimmt: gleich die Prüfmasse öffnen; zurück im Protokoll gelten die korrigierten Masse
      alt.meldung("Bitte die Prüfmasse korrigieren, danach das Protokoll abschliessen.", "warn");
      setMasseAnpassen(true);
      return;
    }
    // Datum, Name und Unterschrift (seit 1.982.0)
    const a = await new Promise((ok) => setSig(() => ok));
    setSig(null);
    if (!a) return;
    clearTimeout(timer.current); timer.current = null;
    const x0 = letzt.current;
    const n = { ...x0, datum: a.datum || x0.datum, visum: a.visum || x0.visum, kopf: { ...x0.kopf, abschluss: a }, abgeschlossen_am: new Date().toISOString() };
    // AQL: Entscheid still aus dem Ergebnis (zurückgewiesen = Nacharbeit / Sortieren), für Listen und Beilagen
    if (art === "aql") n.entscheid = aqlStand(x0.kopf, x0.werte).stand === "zurueck" ? "nacharbeit" : "freigabe";
    if (!(await speichern(n))) return;
    setW(n);
    // Rückgängig / Strg + Z öffnet das Protokoll wieder, alle Einträge bleiben (seit 1.1079.0,
    // Patrick 4. Dezember 2026: „wenn man noch was vergessen hat … per Rückgängig oder Ctrl Z
    // wieder öffnen, aber nicht alles löschen, die Einträge behalten“)
    // Als letzter Schritt gemerkt (nach Ausbuchen und „läuft“), damit das erste Strg + Z genau das tut.
    // Nach Produktionsende ist der Bericht sofort endgültig, darum dann kein Rückgängig (seit 1.1180.0)
    const fertigDurch = await produktionDurch(n);
    const offenMerken = () => { if (!fertigDurch && alt.merkeSchritt && alt.rueckSetz) alt.merkeSchritt("Prüfprotokoll " + hoco + " abgeschlossen",
      [alt.rueckSetz("pruefprotokolle", { abgeschlossen_am: null }, { id: n.id })]); };
    if (masseOk) {
      try {
        // Visum als Initialen wie bei „Prüfmasse OK“ (Ramona Jordi = RJ); ist nur ein Vorname bekannt, dieser
        const visum = initialenAus(a.name || a.visum);
        await stammBestaetigen(hoco, visum, a.name || "", vorlageIndex);
        alt.meldung("Prüfmasse von " + hoco + " bestätigt, Visum " + visum + ".", "gut");
      } catch (f) { alt.meldung("Visum der Prüfmasse ging nicht: " + fehlerText(f), "warn"); }
    }
    // End- oder Zwischenkontrolle quittiert den offenen Arbeitsgang des FA gleich mit (seit 1.1296.0)
    if (art === "endkontrolle" && n.job_id) {
      try {
        const fa = await faKontrolleNachProtokoll(n.job_id, istZwischen(n.kopf), n.visum, n.bemerkung);
        if (fa) alt.meldung((istZwischen(n.kopf) ? "Zwischenkontrolle" : "Endkontrolle") + " für FA " + fa + " quittiert, Visum " + initialenAus(n.visum) + ".", "gut");
      } catch (f) { alt.meldung("Protokoll abgeschlossen, aber der Arbeitsgang im FA ging nicht: " + fehlerText(f), "warn"); }
    }
    // Massnahmen aus Reklamationen (seit 1.1045.0, Patrick 3. Dezember 2026): bei der
    // Erstteilprüfung „Fehler behoben?“, bei der Endkontrolle „über die gesamte Menge wirksam?“
    // AQL zählt dabei wie eine Endkontrolle (seit 1.1292.0, Patrick 17. Dezember 2026: bei 10844-0001
    // steht „Endkontrolle nach AQL“, die Prüfvorgabe „Ø 13 auf Grate“ kam aber im AQL-Bericht nirgends).
    // Pro FA wird nur einmal gefragt, eine spätere Endkontrolle fragt dasselbe nicht nochmals.
    if (art === "erstteil" || art === "aql" || (art === "endkontrolle" && !istZwischen(w.kopf))) {
      try { await massnahmenFragen(hoco, art === "erstteil" ? "erstteil" : "end", { fa_nr: n.fa_nr || "", job_id: n.job_id || null }); }
      catch (f) { /* Fragen sind Beiwerk, Abschluss steht */ }
    }
    // Erstteil mit Freigabe stellt den Auftrag auf „läuft“ (seit 1.785.0,
    // Wunsch Patrick 24. November 2026), nur den Auftrag dieses Protokolls
    if (art === "erstteil" && n.entscheid === "freigabe" && n.job_id) {
      // Erst nach erledigter Erstteilprüfung ist geprüft, dass die richtigen
      // Lehren da sind: dann ausbuchen, vor „läuft“, damit die Tage gleich zählen
      // (seit 1.828.0, Wunsch Patrick 25. November 2026)
      await ausbuchen(n, hoco);
      try {
        const { data: j } = await alt.db.from("jobs").select("*").eq("id", n.job_id).maybeSingle();
        if (j && j.plan_status !== "laeuft" && j.plan_status !== "fertig" && !j.ended_at) {
          const r = await alt.zustandSetzen(j, "laeuft");
          alt.meldung("Erstteil freigegeben, " + j.job_number + " läuft." + (r && r.hinweis ? " " + r.hinweis : ""), "gut");
          offenMerken();
          return;
        }
      } catch (f) { alt.meldung("Protokoll abgeschlossen, aber „läuft“ ging nicht: " + fehlerText(f), "warn"); offenMerken(); return; }
    }
    offenMerken();
    alt.meldung("Protokoll abgeschlossen", "gut");
  };
  // Wieder bearbeiten nur mit Grund (seit 1.1180.0)
  const wiederOeffnen = async () => {
    const z = await grundFragen(w, "Wieder bearbeiten");
    if (!z) return;
    const n = { ...w, abgeschlossen_am: null, kopf: { ...w.kopf, ...z } };
    if (await speichern(n)) { setW(n); alt.meldung("Bericht wieder offen, Grund steht im Verlauf.", "gut"); }
  };
  const loeschen = async () => {
    clearTimeout(timer.current); timer.current = null;
    if (await protokollLoeschen(w)) zurueck();
  };
  // Einem FA zuweisen, auch abgeschlossen (seit 1.1090.0); vorher Ungespeichertes sichern
  const zuweisen = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; await speichern(letzt.current); }
    const n = await faZuweisen(letzt.current);
    if (n) setW((x) => ({ ...x, ...n }));
  };
  const dateiName = () => ("Prüfprotokoll " + hoco + " " + artName(w.kopf).kurz + (w.fa_nr ? " FA " + w.fa_nr : "") + " " + (w.datum || "") + ".pdf").replace(/[\\/:*?"<>|]/g, "");
  const pdfMachen = async (kunde) => {
    return protokollBlob(w, hoco, kunde);
  };
  // Drucken: PDF im Betrachter der App, dort mit seinem Knopf Drucken.
  // Ein Knopf „Drucken“ für alles (seit 1.1122.0, Patrick: „soll zu einem Button, nicht intern und Kunde“);
  // bei AQL mit Tabelle 2 auf eigener Seite. Die Lieferschein-Beilage bleibt nur Tabelle 1.
  const drucken = async (kunde = false) => {
    try {
      setStand("Wird zum Drucken vorbereitet …");
      const blob = await pdfMachen(kunde === true);
      setStand("");
      alt.betrachter(URL.createObjectURL(blob), (kunde === true ? "Kunde " : "") + dateiName(), true);
    } catch (f) { setStand(""); alt.meldung("Drucken ging nicht: " + fehlerText(f), "fehler"); }
  };

  const e = auswerten(w);
  // Erstteil: zuerst die Checkliste quittieren, dann das Protokoll (seit 1.785.0).
  // Ältere Protokolle mit schon eingetragenen Werten brauchen sie nicht.
  const braucheCheck = art === "erstteil" && !zu && !(w.kopf.checkliste || {}).am && !(e.gut + e.schlecht);
  if (masseAnpassen) return <Pruefung hoco={hoco} modus="qs" darf={schreibt} zurueckText="← Zurück zum Protokoll" zurueck={async () => {
    setMasseAnpassen(false);
    try {
      const st = await stammMitMassen(hoco);
      if (st && (st.zeilen || []).length) aendern((x) => ({ ...x, kopf: { ...x.kopf, zeilen: eindeutigeIds(st.zeilen), vorlage: st.kopf || {} } }));
    } catch (f) { alt.meldung("Masse konnten nicht neu gelesen werden: " + fehlerText(f), "warn"); }
  }} />;
  if (braucheCheck) return <Checkliste w={w} hoco={hoco} schreibt={schreibt} zurueck={zurueck}
    quittieren={(c) => { const n = { ...w, kopf: { ...w.kopf, checkliste: c } }; setW(n); speichern(n); }}
    kopfNeu={(k) => { const n = { ...w, kopf: { ...w.kopf, ...k } }; setW(n); speichern(n); }} />;
  if (vorlageOffen) return <Pruefung hoco={hoco} modus="qs" darf={darf()} zurueck={() => setVorlageOffen(false)} zurueckText="← Zurück zum Protokoll" />;
  return (
    <div className="pb pb-blattseite" data-pbprotokolloffen={w.id} data-pbart={art}>
      <div className="pb-kopfzeile pb-werkzeug">
        <button type="button" className="knopf knopf--klein" data-esc-zurueck onClick={zurueck}>← Prüfberichte</button>
        <span className="klein" id="pb-stand">{stand}</span>
        <span className="pst-platz" />
        <button type="button" className="knopf knopf--klein" id="pb-vorlage-oeffnen" title="Prüfvorlage dieser HOCO Nr. öffnen (Masse, Prüfmittel)" onClick={() => setVorlageOffen(true)}>Vorlage öffnen</button>
        <ZeichnungKnopf hoco={hoco} />
        {/* Materialzertifikat der Rohmaterial-Bestellung (seit 1.1286.0); die Charge geht in „Mat. Charge“,
            das gibt es nur bei der Erstteilprüfung */}
        <MaterialZertKnopf jobId={w.job_id} fa={w.fa_nr} chargeJetzt={w.kopf.mat_charge || ""}
          eintragen={art === "erstteil" && schreibt ? (c) => kopfSetzen("mat_charge", c) : null} />
        <button type="button" className="knopf knopf--klein" id="pb-drucken" onClick={() => drucken(false)}>🖨 Drucken</button>
        {darf() && !endgueltig ? <button type="button" className="knopf knopf--klein" id="pb-fa-zuweisen" title="Protokoll einem Fertigungsauftrag zuweisen oder die Zuweisung ändern" onClick={zuweisen}>{istOhneFa(w) ? "FA zuweisen" : "FA ändern"}</button> : null}
        {/* Löschen nur noch Admins (seit 1.1179.0, auditfest) */}
        {alt.istAdmin() ? <button type="button" className="knopf knopf--klein knopf--gefahr-leise" id="pb-loeschen" onClick={loeschen}>Löschen</button> : null}
      </div>

      {art === "erstteil" ? <ProdSelbstHinweis jobId={w.job_id} hoco={hoco} /> : null}
      {/* Messmittel-Leiste links neben dem Blatt (seit 1.1099.0) */}
      <div className="pb-blatt-reihe">
      {darf() && !w.abgeschlossen_am ? <MessboxLeiste art={art} /> : null}
      {/* OK/n.i.O.-Pad seit 1.1114.0, schwebt (verschiebbar) */}
      {darf() && !w.abgeschlossen_am ? <OkNioPad /> : null}
      {/* Hinweise aus dem Artikel seit 1.1100.0 rechts neben dem Blatt (Patrick 6. Dezember 2026:
          „Rechts von Blatt anzeigen“); reicht der Platz nicht, stehen sie wie vorher darüber */}
      {/* Seit 1.1292.0 auch bei AQL (wie Endkontrolle) und LL (wie Zwischenkontrolle) */}
      {art === "erstteil" || art === "endkontrolle" || art === "aql" || art === "ll" ? <HinweisSeite>
        <ProzessHinweise hoco={hoco} art={art === "erstteil" ? "erstteil" : art === "aql" ? "end" : art === "ll" || istZwischen(w.kopf) ? "zwischen" : "end"} /></HinweisSeite> : null}
      <div className="pb-blatt hell-bleibt" id="pb-blatt">
        <div className="rkpdf pb-briefkopf" dangerouslySetInnerHTML={{ __html: "<style>" + STIL + "</style>" + briefkopf() }} />
        <h2 className="pb-blatt__titel">Prüfprotokoll</h2>
        {art === "endkontrolle" ? (
          <div className="pb-kontrolle" id="pb-kontrolle">
            <b>Art der Kontrolle</b>
            {[["end", "Endkontrolle"], ["zwischen", "Zwischenkontrolle"]].map(([id, n]) => {
              const an = (w.kopf.kontrolle || "end") === id;
              return <label key={id} className={"pb-wahl" + (an ? " pb-wahl--an" : "")} data-pbkontrolle={id}>
                <input type="radio" name="pb-kontrolle" checked={an} disabled={!schreibt} onChange={() => kopfSetzen("kontrolle", id === "end" ? null : id)} /> {n}
              </label>;
            })}
          </div>) : null}
        <KopfRaster kopf={w.kopf.vorlage || {}} w={w} hoco={hoco} />
        <div className="pb-felder">
          <label className={!String(w.fa_nr || "").trim() && !w.kopf.ohne_fa ? "pb-pflicht" : ""}>FA Nr.<input value={w.fa_nr || ""} placeholder={w.kopf.ohne_fa ? "ohne FA" : ""} disabled={!schreibt} onChange={(x) => setzen("fa_nr", x.target.value)} /></label>
          {art === "aql" ? <AqlKopf hoco={hoco} k={w.kopf} schreibt={schreibt} setzen={kopfSetzen} werte={w.werte} /> : null}
          <label className="pb-felder__rechts">Maschine<MaschineWahl wert={w.kopf.maschine || ""} schreibt={schreibt} setzen={(v) => kopfSetzen("maschine", v)} /></label>
        </div>

        {/* Material-Zeile nur bei der Erstteilprüfung (Patrick 7. Dezember 2026: „brauchts hier nicht, nur bei Prüfbericht von Erstteil“) */}
        {art === "erstteil" ? <MaterialZeile k={w.kopf} werkstoff={materialZeileText(w.kopf.zeilen, w.kopf.material)} schreibt={schreibt} setzen={kopfSetzen} /> : null}
        <PmIstCtx.Provider value={schreibt ? pmIstWahl : null}>
        {art === "aql" ? <AqlTabelle zeilen={zeilen} w={w} schreibt={schreibt} aendern={aendern} />
          : art === "ll" ? <LlTabelle zeilen={zeilen} w={w} schreibt={schreibt} aendern={aendern} />
          : <TeileTabelle zeilen={zeilen} w={w} schreibt={schreibt} aendern={aendern} />}
        </PmIstCtx.Provider>

        <div className="pb-ende">
          {/* Prüf-Entscheid nur bei Erstteil, Zwischen-, Endkontrolle und LL; AQL zeigt sein
              Ergebnis oben (seit 1.1109.0, Patrick 7. Dezember 2026: „AQL braucht kein Prüfentscheid“) */}
          {art !== "aql" ? <div className="pb-entscheid">
            <b>Prüf-Entscheid</b>
            {ENTSCHEIDE.map(([id, n]) => (
              <label key={id} className={"pb-wahl" + (w.entscheid === id ? " pb-wahl--an" : "")}>
                <input type="radio" name="pb-entscheid" checked={w.entscheid === id} disabled={!schreibt} onChange={() => setzen("entscheid", id)} /> {n}
              </label>
            ))}
          </div> : null}
          <label className="pb-bemerkung">Bemerkung
            <textarea rows={2} value={w.bemerkung || ""} disabled={!schreibt} onChange={(x) => setzen("bemerkung", x.target.value)} />
          </label>
          <div className="pb-unterschrift">
            <label>Datum<input type="date" value={w.datum || ""} disabled={!schreibt} onChange={(x) => setzen("datum", x.target.value)} /></label>
            {/* Visum als Auswahl der Personen (seit 1.987.0, Patrick 30. November 2026: „mit Visum über
                den Benutzer als Auswahl, da in der QS ja als QS angemeldet ist“) */}
            <label>Visum<VisumWahl wert={w.visum || ""} aus={!schreibt} alle={art === "endkontrolle"} setzen={(v) => setzen("visum", v)} /></label>
          </div>
          {darf() ? (zu
            ? (endgueltig ? <span className="pb-endgueltig" id="pb-endgueltig">🔒 {GESPERRT_TEXT}</span>
              : <button type="button" className="knopf" id="pb-wieder" onClick={wiederOeffnen}>Wieder bearbeiten (mit Grund)</button>)
            : <button type="button" className="knopf knopf--haupt" id="pb-abschliessen" onClick={abschliessen}>Abschliessen</button>) : null}
          {zu ? <span className="klein">Abgeschlossen {zeitText(w.abgeschlossen_am)}</span> : null}
        </div>
        <AbschlussBlock w={w} geschw={geschw} hinweisSetzen={schreibt ? (v) => kopfSetzen("hinweis", v) : null} />
        <KeyenceAnhang w={w} hoco={hoco} schreibt={darf() && !endgueltig} setW={setW} />
        <ProtokollVerlauf w={w} />
        {sig ? <UnterschriftFenster visum0={w.visum || ""} alle={art === "endkontrolle"} fertig={sig} /> : null}
      </div>
      </div>
    </div>
  );
}

// ---------- Abschluss mit Datum, Name und Unterschrift (seit 1.982.0) ----------
// Wunsch Patrick 30. November 2026: „bei allen Berichten, die man abschliesst …
// mit Datum, Name und Unterschrift dokumentiert … einmal Erstteilprüfung und
// darunter Endkontrolle, ganz unten beim Bericht, Endkontrolle ist logischerweise
// leer bei Erstteilprüfung“. Gespeichert in kopf.abschluss = { name, datum, bild, am }.
const gleicherAuftrag = (a, b) => (a.job_id && a.job_id === b.job_id)
  || (!a.job_id || !b.job_id) && a.hoco_nr === b.hoco_nr && String(a.fa_nr || "").trim() && String(a.fa_nr || "").trim() === String(b.fa_nr || "").trim();
// Alle Protokolle desselben Auftrags (ohne gelöschte), für den Block unten
async function geschwisterLaden(w) {
  try {
    const r = await alt.db.from("pruefprotokolle").select("id, hoco_nr, fa_nr, job_id, kopf, abgeschlossen_am, datum, visum, erstellt_am").eq("hoco_nr", w.hoco_nr);
    return (r.data || []).filter((p) => p.id !== w.id && gleicherAuftrag(p, w));
  } catch (f) { return []; }
}
// Zeilen des Blocks: Erstteil, jede Zwischenkontrolle, Endkontrolle; AQL/LL nur das eigene
function abschlussZeilen(w, geschw) {
  const alle = [w, ...(geschw || [])];
  // Der eigene Bericht zählt auch als erledigt, wenn Entscheid, Datum und Visum
  // schon stehen (seit 1.1092.0, Patrick 6. Dezember 2026: „wieso ist das leer
  // ohne Visum, Name, Datum“): sonst blieb die Tabelle im Druck leer, obwohl
  // oben Freigabe, Datum und Visum standen.
  const zu = (p) => p.abgeschlossen_am || (p === w && (p.entscheid || (p.kopf || {}).art === "aql") && p.visum && p.datum) ? p : null;
  const von = (f) => alle.filter((p) => f(p.kopf || {})).sort((a, b) => String(a.abgeschlossen_am || a.erstellt_am || "").localeCompare(String(b.abgeschlossen_am || b.erstellt_am || "")));
  const zeilen = [];
  const eigen = (w.kopf || {}).art;
  if (eigen === "aql") zeilen.push({ titel: artName(w.kopf).name, p: zu(w) });
  // Der AQL-Bericht zeigt nur seinen eigenen Abschluss, die anderen (auch LL) nur Erstteil
  // und Endkontrolle (seit 1.1109.0, Patrick 7. Dezember 2026: „das nur AQL stehen muss und
  // beim andern nur Erst- und Endkontrolle“)
  if (eigen === "aql") return zeilen;
  // q = Bericht, dessen Hinweis in der Zeile steht (seit 1.1112.0, Spalte „Hinweis“)
  const erst = von((k) => k.art === "erstteil");
  const e1 = erst.map(zu).filter(Boolean).pop() || null;
  zeilen.push({ titel: "Erstteilprüfung", p: e1, q: erst.includes(w) ? w : e1 });
  // Alle Zwischenkontrollen untereinander, die eigene auch noch offen (für ihren Hinweis)
  for (const p of von((k) => istZwischen(k)).filter((p) => p.abgeschlossen_am || p === w)) zeilen.push({ titel: "Zwischenkontrolle", p: zu(p), q: p });
  // So viele Zwischenkontrollen wie im Arbeitsplan, die noch fehlenden leer mit dem
  // vorgeschriebenen Hinweis (seit 1.1171.0)
  const plan = planVon(w);
  if (plan) for (let n = zeilen.filter((z) => z.titel === "Zwischenkontrolle").length; n < plan.zwischen.length; n++)
    zeilen.push({ titel: "Zwischenkontrolle", p: null, q: null, plan: plan.zwischen[n] });
  const end = von((k) => k.art === "endkontrolle" && !istZwischen(k));
  const e2 = end.map(zu).filter(Boolean).pop() || null;
  zeilen.push({ titel: "Endkontrolle", p: e2, q: end.includes(w) ? w : e2, plan: plan ? plan.end : "" });
  return zeilen;
}
// Ohne gespeicherten Abschluss (älter, ohne Fenster abgeschlossen oder noch offen
// mit Visum) kommen Name und Unterschrift aus dem Visum: ganzer Name aus der
// QS-Liste, Unterschrift „V.Nachname“ wie im Fenster (seit 1.1092.0)
const visumPerson = (visum) => {
  const v = String(visum || "").trim(), k = v.toLowerCase();
  const u = (qsVisaCache || []).find((x) => String(x.k).toLowerCase() === k || String(x.vorname).toLowerCase() === k || String(x.name).toLowerCase() === k);
  return v ? initialenAus((u && u.name) || v) : "";
};
const abschlussVon = (p) => {
  const a = (p && (p.kopf || {}).abschluss) || {};
  // Automatisch zu, „Skip“ oder „altes System“: keine erfundene Unterschrift
  const auto = p && ((p.kopf || {}).autoZu || (p.kopf || {}).alt) && !a.name;
  // Nur Initialen, keine Unterschrift (seit 1.1106.0), auch bei früher gespeichertem ganzem Namen
  const name = (p && (p.kopf || {}).autoZu && !a.name) ? "automatisch" : visumPerson(a.visum || a.name || (p && p.visum));
  return { name, datum: a.datum || (p && p.datum) || "" };
};
// Spalte „Hinweis“ (seit 1.1112.0, Patrick 7. Dezember 2026: „bei Zwischen- und Endkontrolle soll
// noch eine Spalte Hinweis, geschrieben, wenn nötig, von welchem Arbeitsschritt … kann ja was
// vorschlagen, da es vom ERP weiss, dass das jetzt Zwischenkontrolle von Schleifen ist“).
// Nicht im AQL-Bericht. Der eigene Bericht ist im Blatt eintragbar (kopf.hinweis).
const hinweisVon = (p) => String(((p && p.kopf) || {}).hinweis || "");
const mitHinweis = (w) => (w.kopf || {}).art !== "aql";
// Plan aus dem Arbeitsplan des FA im ERP (seit 1.1171.0, Patrick 10. Dezember 2026: „es soll
// Anz. Zwischenkontrollen aus Arbeitsplan lesen und auch soviele bei Bericht rein tun, und bei
// Bemerkung das hineinschreiben was die letzten Arbeitsschritte waren (also was zwischen Kontrolle
// und Kontrolle passiert ist), einfach vorgeschrieben zum Anpassen falls nötig“).
// Gibt { zwischen: ["nach Drehen, Schleifen", …], end: "nach …" }: je Kontrolle alle
// Bearbeitungsschritte seit der vorigen Kontrolle (ohne Material, Einrichten, Waschen, Versand).
// Gemerkt je FA, damit auch der Druck (synchron) die geplanten Zeilen kennt.
const planCache = new Map();
const NICHT_SCHRITT = new Set(["material", "einrichten", "waschen", "versand"]);
const KONTROLLE = new Set(["erstteil", "zwischen", "end"]);
async function kontrollPlan(faNr) {
  const k = String(faNr || "").trim();
  if (!k) return null;
  if (planCache.has(k)) return planCache.get(k);
  try {
    const r = await alt.db.from("erp_belege").select("nr, daten").eq("typ", "fertigung").eq("nr", k).limit(1);
    const ap = (((r.data || [])[0] || {}).daten || {}).ap || [];
    const plan = { zwischen: [], end: "" };
    let schritte = [];
    for (const ag of ap) {
      const a = agArt(ag);
      if (KONTROLLE.has(a)) {
        const text = schritte.length ? "nach " + [...new Set(schritte)].join(", ") : "";
        if (a === "zwischen") plan.zwischen.push(text);
        if (a === "end") plan.end = text;
        schritte = [];
        continue;
      }
      if (!NICHT_SCHRITT.has(a) && String(ag.bez || "").trim()) schritte.push(String(ag.bez).trim());
    }
    planCache.set(k, plan);
    return plan;
  } catch (_) { return null; }
}
const planVon = (w) => planCache.get(String(w.fa_nr || "").trim()) || null;
function AbschlussBlock({ w, geschw, hinweisSetzen }) {
  const hin = mitHinweis(w);
  const [plan, setPlan] = useState(() => planVon(w));
  useEffect(() => { let weg = false; if (hin) kontrollPlan(w.fa_nr).then((l) => { if (!weg) setPlan(l); }); return () => { weg = true; }; }, [w.fa_nr, hin]);
  const zeilen = abschlussZeilen(w, geschw);
  // Vorschlag für den eigenen Bericht: die n-te Zwischenkontrolle bekommt die Schritte vor
  // der n-ten im Arbeitsplan, die Endkontrolle die Schritte seit der letzten Kontrolle
  const nr = zeilen.filter((z) => z.titel === "Zwischenkontrolle").findIndex((z) => z.q === w);
  const vorschlag = !plan ? "" : istZwischen(w.kopf) ? (plan.zwischen[nr] || plan.zwischen[plan.zwischen.length - 1] || "") : plan.end || "";
  const vor = plan ? [...new Set([...plan.zwischen, plan.end].filter(Boolean))] : [];
  // Leerer Hinweis des eigenen Berichts: Vorschlag einmal eintragen, bleibt änderbar
  const gesetzt = useRef(false);
  useEffect(() => {
    if (gesetzt.current || !hinweisSetzen || (w.kopf || {}).art !== "endkontrolle" || !vorschlag || hinweisVon(w) || w.abgeschlossen_am) return;
    gesetzt.current = true; hinweisSetzen(vorschlag);
  }, [vorschlag]);
  return (
    <table className="pb-abschluss" id="pb-abschluss">
      <thead><tr><th>Prüfung</th>{hin ? <th>Hinweis</th> : null}<th>Datum</th><th>Visum</th></tr></thead>
      <tbody>
        {zeilen.map((z, i) => {
          const a = abschlussVon(z.p);
          const eigen = z.q === w;
          return <tr key={i} data-pbabschluss={z.titel}>
            <td><b>{z.titel}</b></td>
            {hin ? <td className="pb-abschluss__hinweis" data-pbhinweis={z.titel}>{eigen && hinweisSetzen && (w.kopf || {}).art === "endkontrolle"
              ? <><input value={hinweisVon(w)} list="pb-hinweis-vorschlaege" placeholder={z.titel === "Endkontrolle" ? "" : vorschlag || "z. B. nach Schleifen"}
                  onChange={(x) => hinweisSetzen(x.target.value)} data-ohne-leiste="" />
                  <datalist id="pb-hinweis-vorschlaege">{vor.map((v) => <option key={v} value={v} />)}</datalist></>
              : z.q ? hinweisVon(z.q) : <span className="pb-abschluss__plan">{z.plan || ""}</span>}</td> : null}
            <td>{z.p ? datumText(a.datum) : ""}</td><td data-pbvisumkurz="">{z.p ? a.name : ""}</td>
          </tr>;
        })}
      </tbody>
    </table>
  );
}
function abschlussHtml(w, geschw) {
  const hin = mitHinweis(w);
  return "<table class='pbp-abschluss' style='margin-top:10px'><thead><tr><th>Prüfung</th>" + (hin ? "<th>Hinweis</th>" : "") + "<th>Datum</th><th>Visum</th></tr></thead><tbody>"
    + abschlussZeilen(w, geschw).map((z) => {
      const a = abschlussVon(z.p);
      return "<tr><td style='height:9mm'><b>" + h(z.titel) + "</b></td>" + (hin ? "<td>" + h(z.q ? hinweisVon(z.q) : z.plan || "") + "</td>" : "") + "<td>" + (z.p ? h(datumText(a.datum)) : "") + "</td><td>" + (z.p ? h(a.name) : "") + "</td></tr>";
    }).join("") + "</tbody></table>";
}

// Fenster beim Abschliessen: Datum und Visum wählen, die Unterschrift
// entsteht wie bei der Bestellung aus dem Namen in Schreibschrift
// (seit 1.1007.0, Wunsch Patrick 2. Dezember 2026: „Unterschrift wie bei Bestellung“)
function UnterschriftFenster({ visum0, fertig, alle }) {
  const [visum, setVisum] = useState(visum0 || "");
  const [person, setPerson] = useState(null);
  const [datum, setDatum] = useState(heute());
  const [, neu] = useState(0);
  useEffect(() => { unterschriftSchrift().then(() => neu((x) => x + 1)); visaFuer(alle).then((l) => setPerson(l.find((v) => v.k === visum0) || null)); }, []);
  const name = (person && person.name) || visum;
  const ok = () => {
    if (!visum) { alt.meldung("Bitte das Visum wählen.", "warn"); return; }
    fertig({ name: initialenAus(name), visum, datum, am: new Date().toISOString() });
  };
  const listeAendern = async () => {
    const l = await qsVisa();
    const r = await alt.dialogFelder({ titel: "Personen für das Visum", bestaetigen: "Speichern",
      felder: [{ name: "liste", label: "Vorname Nachname, mit Komma getrennt", wert: l.map((v) => v.name || v.vorname).join(", "), pflicht: true }] });
    if (!r) return;
    const namen = String(r.liste).split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
    const { error } = await alt.db.from("app_config").upsert([{ schluessel: "qs_visum", wert: JSON.stringify(namen) }]);
    if (error) { alt.meldung("Nicht gespeichert: " + fehlerText(error), "fehler"); return; }
    await qsVisa(true); if (alle) await werkstattVisa(true); setVisum(""); setPerson(null); neu((x) => x + 1);
    alt.meldung("Liste gespeichert", "gut");
  };
  return createPortal(
    <div className="dialog-huelle pb-sig-huelle" onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fertig(null); } }}>
      <div className="dialog pb-sig" id="pb-sig" role="dialog" aria-label="Abschliessen">
        <h3>Abschliessen</h3>
        <div className="pb-sig__felder">
          <label>Datum<input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} /></label>
          <label>Visum<VisumWahl id="pb-sig-visum" wert={visum} alle={alle} lang={alle} setzen={(v, p) => { setVisum(v); setPerson(p || null); }} /></label>
        </div>
        <div className="pb-sig__vorschau hell-bleibt" id="pb-sig-vorschau">
          {visum ? <b className="pb-sig__kurz">{initialenAus(name)}</b> : <span className="pb-sig__hinweis">Visum wählen</span>}
        </div>
        <div className="pst-knoepfe">
          {alt.istAdmin() ? <button type="button" className="knopf knopf--klein" id="pb-sig-liste" onClick={listeAendern}>Personen ändern</button> : null}
          <span className="pst-platz" />
          <button type="button" className="knopf" onClick={() => fertig(null)}>Abbrechen</button>
          <button type="button" className="knopf knopf--haupt" id="pb-sig-ok" onClick={ok}>Abschliessen</button>
        </div>
      </div>
    </div>, document.body);
}

// ---------- Angefügte Keyence-Berichte (seit 1.978.0) ----------
// Wunsch Patrick 30. November 2026: Keyence-Bericht einem Prüfbericht
// zuweisen, beim Öffnen angefügt, beim Drucken dabei. Anfügen geht auch
// beim abgeschlossenen Protokoll (gemessen wird oft erst danach).
function KeyenceAnhang({ w, hoco, schreibt, setW }) {
  const ids = (w.kopf || {}).keyence || [];
  const [berichte, setBerichte] = useState([]);
  const [wahl, setWahl] = useState(false);
  const [seite, setSeite] = useState(0);
  const reihe = useRef(null);
  const schluessel = ids.join(",");
  // Welche Seite gerade zu sehen ist, aus der Rollstellung (Wischen, Trackpad, Knöpfe)
  const gerollt = () => {
    const r = reihe.current; if (!r || !r.clientWidth) return;
    setSeite(Math.round(r.scrollLeft / r.clientWidth));
  };
  const zuSeite = (i) => {
    const r = reihe.current; if (!r) return;
    r.scrollTo({ left: i * r.clientWidth, behavior: "smooth" });
  };
  useEffect(() => {
    let weg = false;
    messberichteNachIds(ids).then((l) => { if (!weg) setBerichte(l); }, () => { if (!weg) setBerichte([]); });
    return () => { weg = true; };
  }, [schluessel]);
  const zuweisen = async (mid, an) => {
    try {
      const z = w.abgeschlossen_am ? await grundFragen(w, an ? "Einen Keyence-Bericht anfügen" : "Einen Keyence-Bericht entfernen") : {};
      if (!z) return;
      const kopf = await keyenceZuweisen(w, mid, an, z);
      setW((x) => ({ ...x, kopf: { ...x.kopf, keyence: kopf.keyence, ...(kopf.aenderung_grund ? { aenderung_grund: kopf.aenderung_grund } : {}) } }));
    } catch (f) { alt.meldung("Ging nicht: " + fehlerText(f), "fehler"); }
  };
  // Seit 1.1095.0 dieselbe Liste wie im Reiter QS → Keyence Berichte (alle
  // Berichte, nach HOCO Nr., mit Suche); angehakte werden zusammen angefügt
  const anfuegen = async (haken) => {
    try {
      const z = w.abgeschlossen_am ? await grundFragen(w, "Keyence-Berichte anfügen") : {};
      if (!z) return;
      const kopf = await keyenceZuweisenMehrere(w, haken, z);
      setW((x) => ({ ...x, kopf: { ...x.kopf, keyence: kopf.keyence, ...(kopf.aenderung_grund ? { aenderung_grund: kopf.aenderung_grund } : {}) } }));
      alt.meldung(haken.length === 1 ? "Keyence-Bericht angefügt" : haken.length + " Keyence-Berichte angefügt", "gut");
      setWahl(false);
    } catch (f) { alt.meldung("Ging nicht: " + fehlerText(f), "fehler"); throw f; }
  };
  // Escape schliesst die Seitenleiste, aber nur, wenn kein Fenster darüber liegt
  useEffect(() => {
    if (!wahl) return undefined;
    // Platz rechts freihalten, damit die Leiste neben dem Blatt steht statt darüber
    document.body.classList.add("pb-keyence-offen");
    const taste = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector(".dialog-huelle")) return;
      e.preventDefault(); setWahl(false);
    };
    document.addEventListener("keydown", taste);
    return () => { document.removeEventListener("keydown", taste); document.body.classList.remove("pb-keyence-offen"); };
  }, [wahl]);
  if (!ids.length && !schreibt) return null;
  return (
    <div className="pb-keyence" id="pb-keyence">
      <div className="pb-keyence__kopf">
        <b>Keyence Berichte</b>
        <span className="klein">{ids.length ? ids.length + " angefügt, kommen beim Drucken mit" : "keine angefügt"}</span>
        {schreibt ? <button type="button" className="knopf knopf--klein" id="pb-keyence-anfuegen" onClick={() => setWahl((x) => !x)}>{wahl ? "Schliessen" : "+ Keyence-Bericht anfügen"}</button> : null}
      </div>
      {/* Seit 1.1097.0 als Seitenleiste rechts neben dem Blatt (Patrick 6. Dezember 2026:
          „soll links oder rechts neben dem Blatt eingeblendet werden“), damit das Protokoll sichtbar bleibt */}
      {wahl ? createPortal(<aside className="pb-keyence-seite" id="pb-keyence-seite" aria-label="Keyence-Bericht anfügen">
        <div className="pb-keyence-seite__kopf">
          <b>Keyence-Bericht anfügen</b>
          <button type="button" className="knopf knopf--klein knopf--still" id="pb-keyence-seite-zu" onClick={() => setWahl(false)}>Schliessen</button>
        </div>
        <div className="pb-keyence__waehler"><KeyenceBerichte anfuegen={anfuegen} ohne={ids} offen={hoco} /></div>
      </aside>, document.body) : null}
      {/* Seit 1.1189.0 nebeneinander zum Wischen (Patrick 11. Dezember 2026: „bei Keyence sollen
          die Berichte nebeneinander sein, dass man so mässig swipen kann“): je Bericht eine Seite
          in voller Breite, einrasten mit scroll-snap; am PC ‹ › und Zähler */}
      {berichte.length ? <div className="pb-keyence__leiste">
        {berichte.length > 1 ? <>
          <button type="button" className="knopf knopf--klein knopf--still" id="pb-keyence-zurueck" aria-label="Vorheriger Bericht"
            disabled={seite <= 0} onClick={() => zuSeite(seite - 1)}>‹</button>
          <span className="klein" id="pb-keyence-zaehler">Bericht {Math.min(seite, berichte.length - 1) + 1} von {berichte.length}</span>
          <button type="button" className="knopf knopf--klein knopf--still" id="pb-keyence-vor" aria-label="Nächster Bericht"
            disabled={seite >= berichte.length - 1} onClick={() => zuSeite(seite + 1)}>›</button>
          <span className="pb-keyence__punkte" aria-hidden="true">{berichte.map((m, i) => <i key={m.id} className={i === seite ? "an" : ""} onClick={() => zuSeite(i)} />)}</span>
        </> : null}
      </div> : null}
      <div className="pb-keyence__reihe" id="pb-keyence-reihe" ref={reihe} onScroll={gerollt}>
        {berichte.map((m) => (
          <div key={m.id} className="pb-keyence__bericht" data-pbkeyence={m.id}>
            {schreibt ? <button type="button" className="knopf knopf--klein knopf--gefahr-leise pb-keyence__weg" title="Nicht mehr anfügen" data-pbkeyence-weg={m.id}
              onClick={() => zuweisen(m.id, false)}>✕</button> : null}
            <div dangerouslySetInnerHTML={{ __html: keyenceHtml(m) }} />
          </div>
        ))}
      </div>
    </div>
  );
}

// Hinweise aus dem Artikel rechts neben dem Blatt (seit 1.1100.0). Beim Rollen wandern sie mit,
// damit sie beim Ausfüllen sichtbar bleiben. „position: sticky“ greift hier nicht, weil body
// overflow-x: hidden hat; darum rückt ein Rollen-Horcher sie nach. Steht der Kasten über dem
// Blatt (zu wenig Platz, siehe stil.css), bleibt er wo er ist.
function HinweisSeite({ children }) {
  const aussen = useRef(null), innen = useRef(null);
  useEffect(() => {
    let rahmen = 0;
    const setzen = () => {
      rahmen = 0;
      const a = aussen.current, i = innen.current;
      if (!a || !i) return;
      if (getComputedStyle(a).getPropertyValue("--mitwandern").trim() !== "1") { i.style.transform = ""; return; }
      // Unterkante des festen Kopfs (die CSS-Variable enthält calc(), darum messen)
      const k = document.querySelector(".kopf");
      const kopf = k && getComputedStyle(k).position === "fixed" ? Math.max(0, k.getBoundingClientRect().bottom) : 0;
      const r = a.getBoundingClientRect();
      const weg = Math.max(0, Math.min(kopf + 10 - r.top, r.height - i.offsetHeight));
      i.style.transform = weg ? "translateY(" + Math.round(weg) + "px)" : "";
    };
    const bald = () => { if (!rahmen) rahmen = requestAnimationFrame(setzen); };
    window.addEventListener("scroll", bald, true);
    window.addEventListener("resize", bald);
    bald();
    return () => { window.removeEventListener("scroll", bald, true); window.removeEventListener("resize", bald); if (rahmen) cancelAnimationFrame(rahmen); };
  }, []);
  return <div className="pb-hinweis-seite" ref={aussen}><div className="pb-hinweis-seite__innen" ref={innen}>{children}</div></div>;
}

// Ein Ist-Feld mit Farbe gut/schlecht
// ---------- Checkliste vor der Erstteilprüfung ----------
// Sind die richtigen Sachen hervorgenommen? Punkte aus den Stammdaten
// (Zeichnung mit Index, Lehren und Messmittel der Masse), unten quittieren.
function checkPunkte(kopf) {
  const v = kopf.vorlage || {};
  // Seit 1.839.0 nur echte Prüfmittel (Lehren, Grenzlehrdorne, Gewinde), immer mit der
  // Nr. aus der Prüfmittelverwaltung; Messschieber und Beschriftungen der Masse wie
  // L2 oder Planfläche zählen nicht (Patrick 25. November 2026: „das sind alles keine
  // Prüfmittel … also immer mit Nr.“)
  const { lehren } = lehrenAus({ zeilen: masse(kopf.zeilen) });
  return [["zeichnung", "Zeichnung" + (v.zeichnung ? " " + v.zeichnung : "") + (v.index ? ", Index " + v.index : ""), "richtige Fassung bereit"]]
    .concat(lehren.map((l, i) => ["l" + i, l.name + (l.mass ? " " + l.mass : ""), "", l]))
    .concat([["sauber", "Prüfmittel sauber, Prüfdatum gültig", ""]]);
}

// Schrank seitenweise, die Datenbank gibt höchstens 1'000 auf einmal
async function schrankLaden() {
  const alle = [];
  for (let ab = 0; ab < 50000; ab += 1000) {
    const { data, error } = await alt.db.from("pruefmittel").select("*").eq("ort_art", "schrank").order("id").range(ab, ab + 999);
    if (error) break;
    alle.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: alle };
}

// Nach erledigter Erstteilprüfung (Freigabe) die Lehren aus dem Schrank auf den Auftrag ausbuchen
// (Wunsch Patrick 24. November 2026): sie zählen ab „läuft“ Einsatztage und
// kommen bei „fertig“ in die Rückgabekiste (Auslöser in sql/pruefmittel-rueckgabe.sql).
// Gebucht über die Funktionen aus sql/pruefmittel-ausbuchen-alle.sql, damit es für alle
// geht, die das Protokoll abschliessen dürfen; ohne sie (alter Stand) nur Admins direkt.
async function ausbuchen(w, hoco) {
  try {
    if (!w.job_id) return;
    // Das im Protokoll gewählte Stück (kopf.pm_ist, seit 1.1125.0) geht vor der Empfehlung
    const ist = w.kopf.pm_ist || {};
    const { lehren } = lehrenAus({ zeilen: masse(w.kopf.zeilen).map((z) => (ist[z.id] && ist[z.id].pm_id ? { ...z, pm_id: ist[z.id].pm_id } : z)) });
    if (!lehren.length) return;
    // seit 1.838.0 aus allen Prüfmitteln der Verwaltung, nur was im Schrank und aktiv ist
    const { error: fs } = await alt.db.rpc("pruefmittel_schrank_lesen");
    const ohneRpc = !!fs;
    if (ohneRpc && !alt.istAdmin()) return;
    // Seit 1.891.0 auch gesperrte (Wunsch Patrick 27. November 2026: „wird jetzt ausgebucht,
    // muss aber bald zur Kontrolle“). Zuerst wird ein gutes Mittel gesucht; nur wenn keines
    // passt, ein gesperrtes oder fälliges, und dann kommt die Meldung.
    let pm = (await pruefmittelAlleLaden()).filter((p) => (!p.ort_art || p.ort_art === "schrank") && ["aktiv", "gesperrt"].includes(p.status || "aktiv"));
    if (!pm.length && ohneRpc) pm = (await schrankLaden()).data.filter((p) => (p.status || "aktiv") !== "weg");
    if (!pm || !pm.length) return;
    // Prüfdaten (Intervall, letzte Prüfung) für alle lesbar über sql/pruefmittel-ausbuchen-gesperrt.sql
    const { data: stand } = await alt.db.rpc("pruefmittel_pruefstand_lesen");
    const standVon = new Map((stand || []).map((x) => [x.id, x]));
    pm = pm.map((p) => ({ ...p, ...(standVon.get(p.id) || {}), id: p.id }));
    const schlecht = (p) => (p.status || "aktiv") === "gesperrt" || istFaellig({ ...p, status: "aktiv" });
    const gut = pm.filter((p) => !schlecht(p));
    // für die Suche gelten gesperrte als aktiv, sonst übergeht pruefmittelFuer sie
    const rest = pm.filter(schlecht).map((p) => ({ ...p, status: "aktiv", _vorher: p.status || "aktiv" }));
    const ids = new Set();
    const kritisch = [];
    lehren.forEach((l) => {
      let x = pruefmittelFuer(l, gut.filter((p) => !ids.has(p.id)), hoco)[0];
      if (!x) { x = pruefmittelFuer(l, rest.filter((p) => !ids.has(p.id)), hoco)[0]; if (x) kritisch.push(x); }
      if (x) ids.add(x.id);
    });
    if (!ids.size) return;
    const liste = [...ids];
    const vorher = [];
    if (alt.istAdmin()) for (const id of liste) vorher.push(...await alt.rueckSichern("pruefmittel", { id }));
    let n = 0;
    if (!ohneRpc) {
      const { data, error } = await alt.db.rpc("pruefmittel_ausbuchen", { p_job: w.job_id, p_ids: liste });
      if (error) return;
      n = Number(data) || 0;
    } else {
      const { data: job } = await alt.db.from("jobs").select("id, machine_id, plan_status").eq("id", w.job_id).maybeSingle();
      if (!job || !job.machine_id) return;
      const neu = { ort_art: "maschine", machine_id: job.machine_id, job_id: job.id };
      if (job.plan_status === "laeuft") neu.zaehlt_seit = new Date().toISOString();
      const { error } = await alt.db.from("pruefmittel").update(neu).in("id", liste);
      if (error) return;
      n = liste.length;
    }
    if (!n) return;
    if (vorher.length) alt.merkeSchritt(n + " Prüfmittel ausgebucht", alt.rueckRein("pruefmittel", vorher));
    alt.meldung(n + " Prüfmittel auf den Auftrag ausgebucht.", "gut");
    if (kritisch.length) {
      const namen = kritisch.map((p) => (p.nr ? p.nr + " " : "") + (p.bezeichnung || "") + (p._vorher === "gesperrt" ? " (gesperrt)" : " (fällig)")).join(", ");
      alt.meldung("Wird jetzt ausgebucht, muss aber bald zur Kontrolle: " + namen, "warn");
    }
  } catch (e) { /* still: ohne Prüfmittel geht es weiter */ }
}

function Checkliste({ w, hoco, schreibt, zurueck, quittieren, kopfNeu }) {
  const punkte = useMemo(() => checkPunkte(w.kopf), [w.kopf]);
  const [haken, setHaken] = useState({});
  // Anpassen (Wunsch Patrick 27. November 2026: „wenn die Liste mit Prüfmittel nicht stimmt,
  // soll Anpassen kommen, dann der Bericht, man fügt was hinzu und checkt nochmals die Liste“):
  // öffnet die Masse der Stammdaten; beim Zurückkommen werden Masse und Kopf neu übernommen
  // und alle Haken zurückgesetzt, damit die Liste nochmals geprüft wird.
  const [anpassen, setAnpassen] = useState(false);
  const fertigAngepasst = async () => {
    setAnpassen(false);
    try {
      const st = await stammMitMassen(hoco);
      if (st && (st.zeilen || []).length) kopfNeu({ zeilen: st.zeilen, vorlage: st.kopf || {} });
    } catch (f) { alt.meldung("Masse konnten nicht neu gelesen werden: " + fehlerText(f), "warn"); }
    setHaken({});
  };
  const alle = punkte.every(([id]) => haken[id]);
  // Welches Prüfmittel der Verwaltung passt zu jeder Lehre? (seit 1.838.0, Wunsch Patrick:
  // „das nr vom prüfmittel dort auch steht … es soll das mittel selber suchen“)
  const [pm, setPm] = useState(null);
  useEffect(() => { let weg = false; pruefmittelAlleLaden().then((l) => { if (!weg) setPm(l); }); return () => { weg = true; }; }, []);
  // Seit 1.1171.0 (Patrick 10. Dezember 2026: „Anpassen weg und man soll auf Prüfmittel
  // klicken können und anpassen können, wenn es falsch ist“): die Prüfmittel-Zeile antippen
  // öffnet die Wahl wie im Protokoll (gleiches Mass, Suche nach Nr.); gemerkt in kopf.pm_ist
  // für alle Masse dieser Lehre, das Protokoll übernimmt es danach.
  const zeilenVon = (l) => masse(w.kopf.zeilen).filter((z) => hatPruefmittel(z) && l.nr.includes(z.nr || "–"));
  const istVon = (l) => { const z = zeilenVon(l)[0]; return (z && (w.kopf.pm_ist || {})[z.id]) || null; };
  const pmAendern = async (l) => {
    const zs = zeilenVon(l);
    if (!zs.length || !schreibt) return;
    const r = await pmIstWaehlen(zs[0], hoco, istVon(l));
    if (!r) return;
    const keys = new Set(zs.map(pmSchluessel));
    const ist = { ...(w.kopf.pm_ist || {}) };
    for (const y of masse(w.kopf.zeilen)) {
      if (!keys.has(pmSchluessel(y))) continue;
      if (r.leer) delete ist[y.id]; else ist[y.id] = { pm_id: r.pm_id, nr: r.nr, text: r.text };
    }
    kopfNeu({ pm_ist: ist });
  };
  const pmText = (l) => {
    if (!l || !pm || !pm.length) return null;
    const ist = istVon(l);
    const t = ist ? [] : pruefmittelFuer(l, pm, hoco);
    const p0 = ist ? pm.find((p) => p.id === ist.pm_id) : t[0];
    const klickbar = schreibt && zeilenVon(l).length > 0;
    const inhalt = ist ? <>Prüfmittel {ist.nr || ist.text}{p0 ? " · " + pmOrtText(p0) : ""} <i>(gewählt)</i></>
      : t.length ? <>Prüfmittel {t[0].nr || t[0].bezeichnung} · {pmOrtText(t[0])}{t.length > 1 ? " · " + (t.length - 1) + " weitere mit gleichem Mass" : ""}</>
      : "nicht in der Prüfmittelverwaltung";
    const cls = (ist || t.length ? "pb-pm-ok" : "pb-pm-fehlt") + (klickbar ? " pb-pm-klick" : "");
    return klickbar
      ? <button type="button" className={cls} data-pbpm={(ist ? ist.nr : t[0] && t[0].nr) || ""} title="Antippen, um ein anderes Prüfmittel zu wählen"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); pmAendern(l); }}>{inhalt} <span className="pb-pm-klick__stift">✎ ändern</span></button>
      : <small className={cls} data-pbpm={(ist ? ist.nr : t[0] && t[0].nr) || ""}>{inhalt}</small>;
  };
  if (anpassen) return <Pruefung hoco={hoco} modus="qs" darf={schreibt} zurueck={fertigAngepasst} zurueckText="← Zurück zur Checkliste" />;
  return (
    <div className="pb pb-blattseite" data-pbcheckliste={w.id}>
      <div className="pb-kopfzeile pb-werkzeug">
        <button type="button" className="knopf knopf--klein" data-esc-zurueck onClick={zurueck}>← Prüfberichte</button>
        <span className="pst-platz" />
        <ZeichnungKnopf hoco={hoco} />
        <button type="button" className="knopf knopf--klein" id="pb-check-vorlage" title="Prüfvorlage dieser HOCO Nr. öffnen (Masse, Prüfmittel)" onClick={() => setAnpassen(true)}>Vorlage öffnen</button>
      </div>
      <div className="pb-check karte">
        <h2>Erstteilprüfung {hoco}{w.fa_nr ? " · FA " + w.fa_nr : ""}</h2>
        <p className="klein">Zuerst prüfen, ob alles Richtige hervorgenommen ist. Danach kommt das Protokoll.</p>
        <ProdSelbstHinweis jobId={w.job_id} hoco={hoco} />
        <ul className="pb-check__liste">
          {punkte.map(([id, text, unter, lehre]) => (
            <li key={id}>
              <label className={haken[id] ? "pb-check--an" : ""}>
                <input type="checkbox" data-pbcheck={id} checked={!!haken[id]} disabled={!schreibt}
                  onChange={(x) => setHaken((h) => ({ ...h, [id]: x.target.checked }))} />
                <span><b>{text}</b>{unter ? <small>{unter}</small> : null}{pmText(lehre)}</span>
              </label>
            </li>
          ))}
        </ul>
        {schreibt ? (
          <div className="pb-check__fuss">
            <button type="button" className="knopf" onClick={() => setHaken(Object.fromEntries(punkte.map(([id]) => [id, true])))}>Alle abhaken</button>
            <button type="button" className="knopf knopf--haupt" id="pb-check-quittieren" disabled={!alle}
              onClick={() => quittieren({ am: new Date().toISOString(), punkte: punkte.map(([id, t]) => t) })}>✓ Quittieren, weiter zum Protokoll</button>
          </div>
        ) : <p className="klein">Nur mit Schreibrecht.</p>}
      </div>
    </div>
  );
}

// Schon gespeicherte rohe Winmux-Werte („+00009.002000“) still aufräumen,
// aber nie, während Winmux gerade ins Feld tippt (Feld hat den Fokus)
function useWinmuxRoh(ref, wert, an, setzen) {
  useEffect(() => {
    if (an && istWinmuxRoh(wert) && document.activeElement !== ref.current) setzen(winmuxAnzeige(wert));
  }, [wert, an]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Masse zum Abhaken (seit 1.1102.0, in der Vorlage rechts neben dem Blatt
// umgeschaltet, `art: "io"`): statt Zahl ein Knopf i.O. → n.i.O. → leer
const ioWeiter = (v) => (istPruefen(v, null) === "schlecht" ? "" : istPruefen(v, null) === "gut" ? "n.i.O." : "i.O.");
function IstFeld({ wert, t, an, setzen, name, io }) {
  const e = istPruefen(wert, io ? null : t);
  const ref = useRef(null);
  useWinmuxRoh(ref, wert, an, setzen);
  usePadSetzen(ref, setzen);
  if (io) return <button ref={ref} type="button" className={"pb-io pb-io--feld" + (e ? " pb-ist--" + e : "")} data-pbist={name} data-wert={wert || ""} disabled={!an}
    title="Antippen: i.O. → n.i.O. → leer" onClick={() => setzen(ioWeiter(wert))}>{wert || "☐"}</button>;
  return <input ref={ref} className={"pb-ist" + (e ? " pb-ist--" + e : "")} value={wert || ""} disabled={!an} data-pbist={name}
    inputMode="decimal" onChange={(x) => setzen(x.target.value)} />;
}

function SollZelle({ z }) {
  const t = tolVon(z);
  return <><td className="pb-nr">{z.nr}</td><td className="pb-soll" title={t ? "Toleranz " + toleranzText(t) : ""}>{bildVon(z) ? <img className="pb-massbild" src={bildVon(z)} alt="" data-pbbild /> : null}<Gdt t={z.soll} /></td></>;
}

// Form- und Lagetoleranzen in eigener Symbolschrift, damit alle gleich gross und lesbar sind
function Gdt({ t }) {
  const p = gdtTeile(t);
  return typeof p === "string" ? p : p.map((x) => (typeof x === "string" ? x : <span className="gdt" key={x.k}>{x.gdt}</span>));
}

// ---------- Welches Prüfmittel wirklich benutzt wurde (seit 1.1125.0) ----------
// Die Nr. der Vorlage ist nur eine Empfehlung (Patrick 8. Dezember 2026). Die im
// Protokoll gewählte Nr. ersetzt sie in Anzeige und PDF; _pmKey bleibt die der Vorlage,
// _pmIst sagt, dass gewählt wurde.
function mitPmIst(zeilen, kopf) {
  const ist = (kopf && kopf.pm_ist) || {};
  return (zeilen || []).map((z) => {
    if (!z || "abschnitt" in z) return z;
    const x = ist[z.id];
    return x ? { ...z, pm_nr: x.nr || z.pm_nr, _pmIst: x, _pmEmpf: z.pm_nr || "" } : z;
  });
}
const PmIstCtx = createContext(null);
function PmZelle({ z }) {
  const waehlen = useContext(PmIstCtx);
  const text = pmAnzeige(z);
  if (!waehlen || !hatPruefmittel(z)) return <td className="pb-pm">{text}</td>;
  return (
    <td className="pb-pm">
      <button type="button" className={"pb-pm-knopf" + (z._pmIst ? " pb-pm-knopf--ist" : "")} data-pbpmist={z.id}
        title="Antippen: welches Prüfmittel du wirklich benutzt" onClick={() => waehlen(z)}>
        {text || "Prüfmittel wählen"}{z._pmIst ? null : z.pm_nr ? <small className="pb-pm-empf"> empfohlen ▾</small> : <small className="pb-pm-empf"> ▾</small>}
      </button>
    </td>
  );
}

// Erstteilprüfung / Endkontrolle: 2 Teile (seit 1.1173.0), alle Masse
function TeileTabelle({ zeilen, w, schreibt, aendern }) {
  const TEILE = teileVon(w.werte);
  const setze = (id, i, v) => aendern((x) => {
    const a = [...(x.werte[id] || [])]; a[i] = v;
    return { ...x, werte: { ...x.werte, [id]: a } };
  });
  return (
    <div className="pb-tabelle-huelle">
      <table className="pb-tabelle pb-tabelle--fest" id="pb-tabelle">
        <colgroup><col className="pb-c-nr" /><col className="pb-c-soll" />{[...Array(TEILE)].map((_, i) => <col key={i} />)}<col className="pb-c-pm" /></colgroup>
        <thead><tr><th>Nr.</th><th>Soll</th>{[...Array(TEILE)].map((_, i) => <th key={i}>Teil {i + 1}</th>)}<th>Prüfmittel</th></tr></thead>
        <tbody>
          {zeilen.map((z) => z.abschnitt
            ? <tr key={z.id} className="pb-abschnitt"><td colSpan={TEILE + 3}>{z.abschnitt}</td></tr>
            : (
              <tr key={z.id}>
                <SollZelle z={z} />
                {[...Array(TEILE)].map((_, i) => <td key={i}><IstFeld wert={(w.werte[z.id] || [])[i]} t={tolVon(z)} io={z.art === "io"} an={schreibt} name={z.id + "-" + i} setzen={(v) => setze(z.id, i, v)} /></td>)}
                <PmZelle z={z} />
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

// AQL: Losgrösse, AQL und Prüfniveau ergeben Stichprobe und Annahmezahl
function AqlKopf({ hoco, k, schreibt, setzen, werte }) {
  const { plan, ueber, wenig, offen, stand } = aqlStand(k, werte);
  // Geänderte Werte gelten auch für die nächsten AQL dieser HOCO Nr.
  // (Patrick 30. November 2026: „gleich dort anpassen, dass es übernimmt“)
  const gespeichert = useRef({ aql: aqlZahl(k.aql), niveau: niveauNorm(k.niveau) });
  const inStamm = async () => {
    const neu0 = { aql: aqlZahl(k.aql), niveau: niveauNorm(k.niveau) || "II" };
    if (!schreibt || !hoco || neu0.aql == null || !neu0.niveau) return;
    if (neu0.aql === gespeichert.current.aql && neu0.niveau === gespeichert.current.niveau) return;
    try {
      await stammSpeichern(hoco, neu0);
      gespeichert.current = neu0;
      alt.meldung("AQL " + neu0.aql + " in die Stammdaten von " + hoco + " übernommen", "gut");
    } catch (f) { alt.meldung("Stammdaten nicht geändert: " + fehlerText(f), "warn"); }
  };
  return (
    <>
      <label>Losgrösse<input inputMode="numeric" value={k.los || ""} disabled={!schreibt} onChange={(x) => setzen("los", x.target.value.replace(/\D/g, ""))} /></label>
      {/* Eintippen; beim Verlassen des Feldes auch in die Stammdaten (seit 1.981.0) */}
      <AqlFelder aql={k.aql} niveau={k.niveau} schreibt={schreibt} setzen={setzen} onBlur={inStamm} />
      <PruefartFeld wert={k.pruefart} schreibt={schreibt} setzen={setzen} />
      <div className="pb-aql" id="pb-aql" data-pbaqlstand={stand}>
        {plan ? <>
          <b>Stichprobe {alt.zahlText(plan.n)} Stück</b>{plan.hundert ? " (ganzes Los)" : ""} · Kennbuchstabe {plan.buchstabe} · Prüfung {pruefartText(k.pruefart)} ·
          annehmen bis {plan.ac}, zurückweisen ab {plan.re} n.i.O. je Merkmal
          <div className={"pb-aql__ergebnis pb-aql__ergebnis--" + stand} id="pb-aql-ergebnis">
            {stand === "an" ? "✓ Los annehmen" : stand === "zurueck" ? "✗ Los zurückweisen: Nr. " + ueber.map((z) => z.nr).join(", ")
              : "Noch " + offen + (offen === 1 ? " Mass" : " Masse") + " offen"}
          </div>
          {wenig.length ? <div className="pb-rot">Weniger als {plan.n} Teile geprüft: Nr. {wenig.map((z) => z.nr).join(", ")}</div> : null}
        </> : <span className="klein">Losgrösse eintragen</span>}
      </div>
    </>
  );
}

// Masse für die Arbeitsliste wählen (AQL und LL, seit 1.979.0)
function MasseWahl({ art, zeilen, w, schreibt, aendern, fertig }) {
  const aus = gewaehlt(w.kopf);
  const setzen = (f) => aendern((x) => {
    const s = gewaehlt(x.kopf); f(s);
    return { ...x, kopf: { ...x.kopf, auswahl: masse(zeilen).filter((z) => s.has(z.id)).map((z) => z.id) } };
  });
  const ll = art === "ll";
  return (
    <section className="pb-karte" id={"pb-" + art + "-wahl"}>
      <h3>{ll ? "Masse für die Langläufer-Liste wählen" : "AQL-Stichprobe einrichten"}</h3>
      {!ll ? <AqlStart w={w} schreibt={schreibt} aendern={aendern} /> : null}
      <p className="klein">{ll
        ? "Nur die angehakten Masse kommen auf die Liste. Die QS misst sie jeden Morgen und Nachmittag, bis der Auftrag fertig ist."
        : "Nur die angehakten Masse kommen auf die Liste. An jedem Teil der Stichprobe werden diese Masse geprüft."}</p>
      {schreibt ? <div className="pb-kopfzeile">
        <button type="button" className="knopf knopf--klein" data-pbwahlalle onClick={() => setzen((s) => masse(zeilen).forEach((z) => s.add(z.id)))}>Alle</button>
        <button type="button" className="knopf knopf--klein" data-pbwahlkeine onClick={() => setzen((s) => s.clear())}>Keine</button>
      </div> : null}
      <div className="pb-ll-masse">
        {masse(zeilen).map((z) => (
          <label key={z.id} className={"pb-wahl" + (aus.has(z.id) ? " pb-wahl--an" : "")} data-pbll={ll ? z.id : undefined} data-pbwahl={z.id}>
            <input type="checkbox" checked={aus.has(z.id)} disabled={!schreibt}
              onChange={() => setzen((s) => { if (s.has(z.id)) s.delete(z.id); else s.add(z.id); })} />
            <b>{z.nr}</b> <Gdt t={z.soll} /> <small>{pmAnzeige(z)}</small>
          </label>
        ))}
      </div>
      <button type="button" className="knopf knopf--haupt" id={"pb-" + art + "-fertig"} disabled={!aus.size} onClick={fertig}>
        Arbeitsliste machen ({aus.size} {aus.size === 1 ? "Mass" : "Masse"})</button>
    </section>
  );
}

// Prüfart (Stichprobenart) als Auswahl: normal, verschärft, reduziert (seit 1.1077.0)
function PruefartFeld({ wert, schreibt, setzen }) {
  return <label>Prüfart
    <select data-pbpruefart value={wert || "normal"} disabled={!schreibt} onChange={(x) => setzen("pruefart", x.target.value)}>
      {PRUEFARTEN.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>;
}

// Beim Start jedes AQL wählen: Losgrösse, AQL, Prüfniveau, Prüfart und Masse,
// vorgeschlagen aus ERP-Vorschrift bzw. Stammdaten (seit 1.1077.0, Patrick
// 4. Dezember 2026: „soll jedes mal fragen welche man will und die die
// angewählt sind sind angewählt und man kann es noch anpassen bei bedarf“)
function AqlStart({ w, schreibt, aendern }) {
  const k = w.kopf;
  const setzen = (n, v) => aendern((x) => ({ ...x, kopf: { ...x.kopf, [n]: v } }));
  const plan = aqlPlan(k.los, k.aql, k.niveau, k.pruefart);
  return (
    <div className="pb-aqlstart" id="pb-aql-start">
      {k.erp ? <p className="klein pb-aqlstart__erp" id="pb-aql-erp">Vorschlag aus der ERP-Vorschrift: <b>{k.erp}</b></p>
        : <p className="klein">Vorschlag aus den Stammdaten. Bei Bedarf hier anpassen.</p>}
      <div className="pb-felder pb-aqlstart__felder">
        <label>Losgrösse<input inputMode="numeric" data-pblos value={k.los || ""} disabled={!schreibt} onChange={(x) => setzen("los", x.target.value.replace(/\D/g, ""))} /></label>
        <AqlFelder aql={k.aql} niveau={k.niveau} schreibt={schreibt} setzen={setzen} />
        <PruefartFeld wert={k.pruefart} schreibt={schreibt} setzen={setzen} />
      </div>
      <p className="pb-aqlstart__plan" id="pb-aql-startplan">{plan
        ? <><b>Stichprobe {alt.zahlText(plan.n)} Stück</b>{plan.hundert ? " (ganzes Los)" : ""}, annehmen bis {plan.ac}, zurückweisen ab {plan.re} n.i.O. je Mass</>
        : "Losgrösse und AQL eintragen"}</p>
      <h4>Masse</h4>
    </div>
  );
}

// ---------- AQL Tabelle 2: alle Einzelmessungen (seit 1.1077.0) ----------
// Patrick 4. Dezember 2026: „man soll jede mass dort haben (also alle
// stichproben messungen), aber effektiv wird nur tabelle 1 dem kunde gegeben,
// tabelle 2 ist dokumentation für uns“. Die Werte stehen in werte[id].m,
// Tabelle 1 (geprüft, n.i.O., Min, Max, Mittelwert) rechnet sich daraus.
const messZahl = (v) => { const m = /-?\d+(?:[.,]\d+)?/.exec(String(v ?? "")); return m ? Number(m[0].replace(",", ".")) : null; };
const stellen = (v) => { const m = /[.,](\d+)/.exec(String(v ?? "")); return m ? m[1].length : 0; };
export function aqlZusammen(m, t) {
  // Rohe Winmux-Werte zählen wie aufgeräumte („+00009.002000“ → „9.002“)
  const voll = (m || []).map((v) => winmuxAnzeige(v)).filter((v) => String(v ?? "").trim() !== "");
  if (!voll.length) return { geprueft: "", nio: "", min: "", max: "", mw: "" };
  const nio = voll.filter((v) => istPruefen(v, t) === "schlecht").length;
  const z = voll.map((v) => ({ v: String(v).trim(), x: messZahl(v) })).filter((e) => e.x !== null && !/^(n\.?\s*i|i\.?\s*o|ok|nok)/i.test(e.v));
  let min = "", max = "", mw = "";
  if (z.length) {
    const lo = z.reduce((a, b) => (b.x < a.x ? b : a)), hi = z.reduce((a, b) => (b.x > a.x ? b : a));
    min = lo.v; max = hi.v;
    // höchstens 3 Stellen nach dem Komma (Patrick 20. Dezember 2026: „3 Stellen nach Komma reichen“)
    const st = Math.min(3, Math.max(...z.map((e) => stellen(e.v))) + 1);
    mw = (z.reduce((a, e) => a + e.x, 0) / z.length).toFixed(st);
  }
  return { geprueft: String(voll.length), nio: String(nio), min, max, mw };
}
// Schon gespeicherte Mittelwerte mit 4 Stellen („12.0487“) auf 3 Stellen zeigen (seit 1.1317.0)
const mw3 = (x) => { const s = String(x ?? ""); return /^-?\d+\.\d{4,}$/.test(s) ? Number(s).toFixed(3) : s; };
const hatMess = (v) => Array.isArray(v && v.m) && v.m.some((x) => String(x ?? "").trim() !== "");

function MessFeld({ klasse, name, wert, an, setzen }) {
  const ref = useRef(null);
  useWinmuxRoh(ref, wert, an, setzen);
  usePadSetzen(ref, setzen);
  return <input ref={ref} className={klasse} data-pbm={name} value={wert} disabled={!an} inputMode="decimal" onChange={(x) => setzen(x.target.value)} />;
}

// Abhak-Knopf der AQL-Messdaten, nimmt auch Werte vom OK/n.i.O.-Pad an
function IoKnopf({ klasse, name, wert, an, weiter, setzen }) {
  const ref = useRef(null);
  usePadSetzen(ref, setzen);
  return <button ref={ref} type="button" className={klasse} data-pbm={name} data-wert={wert || ""} disabled={!an} onClick={weiter}>{wert || "–"}</button>;
}

function MessdatenTabelle({ liste, plan, w, schreibt, aendern }) {
  const masseL = liste.filter((z) => !z.abschnitt);
  const n = plan ? plan.n : 0;
  const setze = (z, i, v) => aendern((x) => {
    const alt0 = x.werte[z.id] || {};
    const m = [...(alt0.m || [])]; m[i] = v;
    while (m.length && String(m[m.length - 1] ?? "") === "") m.pop();
    return { ...x, werte: { ...x.werte, [z.id]: { ...alt0, m, ...aqlZusammen(m, tolVon(z)) } } };
  });
  // Lehren-Masse (ohne Toleranz): das erste OK in einer leeren Spalte füllt alle Teile
  // dieser Spalte mit i.O. (seit 1.1299.0, Patrick 17. Dezember 2026: „wenn man eins OK
  // macht, dass alle auch“); ein n.i.O. tippt man danach einzeln um
  const setzeIo = (z, i, v) => aendern((x) => {
    const alt0 = x.werte[z.id] || {};
    const leer = !(alt0.m || []).some((e) => String(e ?? "").trim() !== "");
    const ok = istPruefen(v, null) === "gut";
    const m = leer && ok ? [...Array(n)].map(() => "i.O.") : [...(alt0.m || [])];
    m[i] = v;
    while (m.length && String(m[m.length - 1] ?? "") === "") m.pop();
    return { ...x, werte: { ...x.werte, [z.id]: { ...alt0, m, ...aqlZusammen(m, tolVon(z)) } } };
  });
  const alleIo = (z) => aendern((x) => {
    const alt0 = x.werte[z.id] || {};
    const m = [...Array(n)].map((_, i) => ((alt0.m || [])[i] ?? "") !== "" ? alt0.m[i] : "i.O.");
    return { ...x, werte: { ...x.werte, [z.id]: { ...alt0, m, ...aqlZusammen(m, tolVon(z)) } } };
  });
  // Enter/Tab springt seit 1.1096.0 über src/teile/winmux.js; seit 1.1294.0 im AQL
  // vorgewählt runter (gleiches Mass, nächstes Teil), wählbar in der Messmittel-Leiste
  const knopf = (v) => (istPruefen(v, null) === "schlecht" ? "" : istPruefen(v, null) === "gut" ? "n.i.O." : "i.O.");
  if (!masseL.length) return null;
  return (
    <section className="pb-messdaten" id="pb-aql-messdaten">
      <h3>Tabelle 2 · Messdaten <small className="klein">(nur intern, geht nicht an den Kunden)</small></h3>
      {!plan ? <p className="klein">Losgrösse und AQL eintragen, dann stehen hier die {"Teile"} der Stichprobe.</p> : (
        <div className="pb-messdaten__rollen">
          <table className="pb-tabelle pb-messdaten__tabelle">
            <thead>
              <tr><th className="pb-messdaten__teil">Teil</th>{masseL.map((z, zi) => {
                const ohneTol = z.art === "io" || (z.art !== "zahl" && !tolVon(z));
                return <th key={z.id} title={pmAnzeige(z)}><b>{z.nr}</b><br /><small><Gdt t={z.soll} /></small>
                  {ohneTol && schreibt ? <><br /><button type="button" className="knopf knopf--klein" data-pballeio={z.id} onClick={() => alleIo(z)}>alle i.O.</button></> : null}</th>;
              })}</tr>
            </thead>
            <tbody>
              {[...Array(n)].map((_, i) => (
                <tr key={i}>
                  <td className="pb-messdaten__teil">{i + 1}</td>
                  {masseL.map((z, zi) => {
                    const v = ((w.werte[z.id] || {}).m || [])[i] ?? "", t = tolVon(z), e = istPruefen(v, t);
                    if (z.art === "io" || (z.art !== "zahl" && !t)) return <td key={z.id}><IoKnopf klasse={"pb-io" + (e ? " pb-ist--" + e : "")} name={zi + "-" + i} wert={v} an={schreibt}
                      weiter={() => setzeIo(z, i, knopf(v))} setzen={(x) => setzeIo(z, i, x)} /></td>;
                    return <td key={z.id}><MessFeld klasse={"pb-ist" + (e ? " pb-ist--" + e : "")} name={zi + "-" + i} wert={v} an={schreibt}
                      setzen={(x) => setze(z, i, x)} /></td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="klein">Zahlen eintippen oder mit Winmux senden (Enter und Pedal springen in der Richtung, die links bei „Sprung“ gewählt ist, vorgewählt ↓ nächstes Teil). Masse ohne Toleranz (Lehre, visuell) antippen: i.O. → n.i.O. → leer.</p>
    </section>
  );
}

// Zuerst wählen, solange noch keine Liste steht und nichts eingetragen ist
function useWahl(w, hatWerte, aendern) {
  const [waehlt, setWaehlt] = useState(() => !w.kopf.liste && !hatWerte);
  const fertig = () => { aendern((x) => ({ ...x, kopf: { ...x.kopf, liste: true } })); setWaehlt(false); };
  return [waehlt, setWaehlt, fertig];
}

function AqlTabelle({ zeilen, w, schreibt, aendern }) {
  const plan = aqlPlan(w.kopf.los, w.kopf.aql, w.kopf.niveau, w.kopf.pruefart);
  const hatWerte = masse(zeilen).some((z) => Object.values(w.werte[z.id] || {}).some((v) => String(v ?? "") !== ""));
  const [waehlt, setWaehlt, fertig] = useWahl(w, hatWerte, aendern);
  if (waehlt) return <MasseWahl art="aql" zeilen={zeilen} w={w} schreibt={schreibt} aendern={aendern} fertig={fertig} />;
  // Mit n.i.O. ist auch „Geprüft“ gleich die Stichprobe, wenn noch leer
  const setze = (id, n, v) => aendern((x) => {
    const alt0 = x.werte[id] || {};
    const neu0 = { ...alt0, [n]: v };
    if (n === "nio" && v !== "" && (alt0.geprueft === undefined || alt0.geprueft === "") && plan) neu0.geprueft = String(plan.n);
    return { ...x, werte: { ...x.werte, [id]: neu0 } };
  });
  const aus = gewaehlt(w.kopf);
  const liste = arbeitsliste(zeilen, aus);
  // Der Bericht (Tabelle 1) zeigt alle Masse der Vorlage, nur die gewählten haben
  // Werte; gearbeitet wird nur an den gewählten (Tabelle 2). Seit 1.1107.0, Patrick
  // 7. Dezember 2026: „nur eine Arbeitsfläche für die angewählten Masse, aber der
  // Bericht soll alle Masse enthalten“.
  return (
    <div className="pb-tabelle-huelle">
      <div className="pb-kopfzeile">
        <span className="pb-arbeit" id="pb-aql-arbeit">{plan
          ? <>Arbeitsliste: <b>{alt.zahlText(plan.n)} Teile</b> zufällig aus dem Los nehmen, an jedem Teil die <b>{aus.size} Masse</b> prüfen, n.i.O. zählen.</>
          : "Losgrösse eintragen, dann steht die Stichprobe da."}</span>
        <span className="pst-platz" />
        {schreibt ? <button type="button" className="knopf knopf--klein" id="pb-aql-masse" onClick={() => setWaehlt(true)}>Masse wählen ({aus.size})</button> : null}
      </div>
      <h3 className="pb-tabtitel">Tabelle 1 · Ergebnis <small className="klein">(geht an den Kunden)</small></h3>
      <table className="pb-tabelle pb-tabelle--fest" id="pb-tabelle">
        <colgroup><col className="pb-c-nr" /><col className="pb-c-soll" /><col /><col /><col /><col /><col /><col className="pb-c-pm" /><col className="pb-c-bem" /></colgroup>
        <thead><tr><th>Nr.</th><th>Soll</th><th>Stk. geprüft</th><th>Min.</th><th>Max.</th><th>x̄</th><th>Ergebnis</th><th>Prüfmittel</th><th>Bemerkung</th></tr></thead>
        <tbody>
          {zeilen.map((z) => {
            if (z.abschnitt) return <tr key={z.id} className="pb-abschnitt"><td colSpan={9}>{z.abschnitt}</td></tr>;
            if (!aus.has(z.id)) return (
              <tr key={z.id} className="pb-zeile--ohne" data-pbt1={z.id} data-pbohnewahl="">
                <SollZelle z={z} /><td /><td /><td /><td /><td /><PmZelle z={z} /><td />
              </tr>
            );
            const v = w.werte[z.id] || {}, t = tolVon(z);
            const nio = Number(v.nio) || 0;
            const erg = v.nio === undefined || v.nio === "" ? "" : (plan ? nio >= plan.re : nio > 0) ? "n.i.O." : "OK"; // Patrick 6. Dezember 2026: immer „OK“ oder „n.i.O.“
            // Mit Messdaten (Tabelle 2) rechnet sich die Zeile, sonst wie früher von Hand
            const auto = hatMess(v);
            return (
              <tr key={z.id} className={plan && nio >= plan.re ? "pb-zeile--rot" : ""} data-pbt1={z.id}>
                <SollZelle z={z} />
                {auto ? <>
                  <td className="pb-auto" data-pbgeprueft={z.id}>{v.geprueft}{plan && Number(v.geprueft) < plan.n ? <small className="pb-rot"> / {plan.n}</small> : null}</td>
                  <td className={"pb-auto" + (istPruefen(v.min, t) === "schlecht" ? " pb-ist--schlecht" : "")}>{winmuxAnzeige(v.min)}</td>
                  <td className={"pb-auto" + (istPruefen(v.max, t) === "schlecht" ? " pb-ist--schlecht" : "")}>{winmuxAnzeige(v.max)}</td>
                  <td className="pb-auto" data-pbmw={z.id}>{mw3(winmuxAnzeige(v.mw))}</td>
                </> : <>
                  <td><input className="pb-ist" inputMode="numeric" disabled={!schreibt} value={v.geprueft ?? ""} placeholder={plan ? String(plan.n) : ""} onChange={(x) => setze(z.id, "geprueft", x.target.value.replace(/\D/g, ""))} /></td>
                  <td><IstFeld wert={v.min} t={t} an={schreibt} name={z.id + "-min"} setzen={(x) => setze(z.id, "min", x)} /></td>
                  <td><IstFeld wert={v.max} t={t} an={schreibt} name={z.id + "-max"} setzen={(x) => setze(z.id, "max", x)} /></td>
                  <td className="pb-auto">{v.mw || ""}</td>
                </>}
                {/* Spalte „davon n.i.O.“ entfernt (Patrick 7. Dezember 2026: „brauchts nicht“).
                    Die n.i.O.-Zahl bleibt intern für das AQL-Ergebnis; ohne Messdaten wählt man
                    das Ergebnis direkt, „n.i.O.“ setzt die Zahl auf die Rückweisezahl. */}
                {auto || !schreibt
                  ? <td className={"pb-auto pb-erg" + (erg === "n.i.O." ? " pb-ist--schlecht" : erg ? " pb-ist--gut" : "")} data-pberg={z.id}>{erg}</td>
                  : <td><select className={"pb-ist pb-erg" + (erg === "n.i.O." ? " pb-ist--schlecht" : erg ? " pb-ist--gut" : "")} data-pberg={z.id} data-pbergwahl={z.id} value={erg}
                      onChange={(x) => setze(z.id, "nio", x.target.value === "" ? "" : x.target.value === "OK" ? "0" : String(plan ? plan.re : 1))}>
                      <option value="" /><option value="OK">OK</option><option value="n.i.O.">n.i.O.</option>
                    </select></td>}
                <PmZelle z={z} />
                {/* Bemerkung je Mass (seit 1.1109.0, Patrick 7. Dezember 2026) */}
                <td><input className="pb-ist pb-bem" data-pbbem={z.id} disabled={!schreibt} value={v.bem ?? ""} onChange={(x) => setze(z.id, "bem", x.target.value)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <MessdatenTabelle liste={liste} plan={plan} w={w} schreibt={schreibt} aendern={aendern} />
    </div>
  );
}

// LL Langläufer: gewählte Masse, eine Spalte je Messung (Morgen und Nachmittag)
function LlTabelle({ zeilen, w, schreibt, aendern }) {
  const proben = w.werte.proben || [];
  const [waehlt, setWaehlt, fertig] = useWahl(w, proben.length > 0, aendern);
  const auswahl = gewaehlt(w.kopf);
  const t = heute();
  const probeNeu = () => {
    const r = rundeJetzt();
    if (proben.some((p) => p.datum === t && rundeVon(p) === r)) { alt.meldung("Die Messung von heute " + rundeText(r) + " ist schon da.", "warn"); return; }
    aendern((x) => {
      const jetzt = new Date();
      const pr = { id: Math.random().toString(36).slice(2, 9), datum: alt.isoDatum(jetzt), runde: r, zeit: String(jetzt.getHours()).padStart(2, "0") + ":" + String(jetzt.getMinutes()).padStart(2, "0"), visum: x.visum || "", w: {} };
      return { ...x, werte: { ...x.werte, proben: [...(x.werte.proben || []), pr] } };
    });
  };
  const probeSetzen = (pid, f) => aendern((x) => ({ ...x, werte: { ...x.werte, proben: (x.werte.proben || []).map((p) => (p.id === pid ? f(p) : p)) } }));
  const probeWeg = async (pid) => {
    const ok = await alt.nachfragen({ titel: "Messung löschen", text: "Diese Messung wird gelöscht.", bestaetigen: "Löschen", gefahr: true });
    if (ok) aendern((x) => ({ ...x, werte: { ...x.werte, proben: (x.werte.proben || []).filter((p) => p.id !== pid) } }));
  };

  if (waehlt) return <MasseWahl art="ll" zeilen={zeilen} w={w} schreibt={schreibt} aendern={aendern} fertig={fertig} />;
  const liste = zeilen.filter((z) => !z.abschnitt && auswahl.has(z.id));
  const heuteDa = (r) => proben.some((p) => p.datum === t && rundeVon(p) === r);
  return (
    <div className="pb-tabelle-huelle">
      <div className="pb-kopfzeile">
        {schreibt ? <button type="button" className="knopf knopf--haupt" id="pb-ll-probe" onClick={probeNeu}>+ Messung heute {rundeText(rundeJetzt())}</button> : null}
        {schreibt ? <button type="button" className="knopf knopf--klein" id="pb-ll-masse" onClick={() => setWaehlt(true)}>Masse wählen ({liste.length})</button> : null}
        <span className="pb-arbeit" id="pb-ll-heute">Heute: {RUNDEN.map(([r, n]) => <span key={r} className={heuteDa(r) ? "pb-gruen" : "pb-rot"}>{n} {heuteDa(r) ? "✓" : "offen"} </span>)}</span>
        <span className="klein">{proben.length} Messungen · läuft, bis der Auftrag fertig ist</span>
      </div>
      <table className="pb-tabelle" id="pb-tabelle">
        <thead>
          <tr><th>Nr.</th><th>Soll</th>
            {proben.map((pr) => (
              <th key={pr.id} className="pb-probe" data-pbprobe={pr.id}>
                <input type="date" value={pr.datum} disabled={!schreibt} onChange={(x) => probeSetzen(pr.id, (p) => ({ ...p, datum: x.target.value }))} />
                <select value={rundeVon(pr)} disabled={!schreibt} onChange={(x) => probeSetzen(pr.id, (p) => ({ ...p, runde: x.target.value }))}>
                  {RUNDEN.map(([r, n]) => <option key={r} value={r}>{n}</option>)}</select>
                <input value={pr.zeit || ""} disabled={!schreibt} placeholder="Zeit" onChange={(x) => probeSetzen(pr.id, (p) => ({ ...p, zeit: x.target.value }))} />
                {schreibt ? <button type="button" className="pb-weg" title="Messung löschen" onClick={() => probeWeg(pr.id)}>✕</button> : null}
              </th>
            ))}
            <th>Prüfmittel</th></tr>
        </thead>
        <tbody>
          {liste.map((z) => (
            <tr key={z.id}>
              <SollZelle z={z} />
              {proben.map((pr) => <td key={pr.id}><IstFeld wert={(pr.w || {})[z.id]} t={tolVon(z)} io={z.art === "io"} an={schreibt} name={z.id + "-" + pr.id}
                setzen={(v) => probeSetzen(pr.id, (p) => ({ ...p, w: { ...(p.w || {}), [z.id]: v } }))} /></td>)}
              <PmZelle z={z} />
            </tr>
          ))}
          <tr className="pb-visum"><td colSpan={2}>Visum</td>
            {proben.map((pr) => <td key={pr.id}><input className="pb-ist" value={pr.visum || ""} maxLength={6} disabled={!schreibt}
              onChange={(x) => probeSetzen(pr.id, (p) => ({ ...p, visum: x.target.value.toUpperCase() }))} /></td>)}<td /></tr>
        </tbody>
      </table>
    </div>
  );
}

// ---------- PDF mit dem Briefkopf ----------
// Soll im PDF, mit dem Bild des Masses aus dem alten Bericht oder von Hand
const sollHtml = (z) => (bildVon(z) ? '<img class="pb-massbild" style="max-height:12mm;max-width:45mm;display:block" src="' + h(bildVon(z)) + '" alt="">' : "") + gdtHtml(h(z.soll));
const h = (t) => String(winmuxAnzeige(t) ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// PDF eines Protokolls ohne das Fenster, für die Beilagen zum Lieferschein (seit 1.974.0)
// Maschine des Auftrags samt Nummer, für Protokolle, die nur den Typ tragen
async function maschineDesAuftrags(jobId) {
  if (!jobId) return "";
  try {
    const { data } = await alt.db.from("jobs").select("machine_id").eq("id", jobId).maybeSingle();
    if (!data || !data.machine_id) return "";
    const { data: m } = await alt.db.from("machines").select("id, name, machine_number").eq("id", data.machine_id).maybeSingle();
    return maschineVoll(m);
  } catch (_) { return ""; }
}
export async function protokollPdf(w, { kunde = false } = {}) {
  const { blattPdf } = await import("./achtdPdf.js");
  const k0 = w.kopf || {};
  const voll = maschineMitNr(k0.maschine, await maschineDesAuftrags(w.job_id));
  if (voll && voll !== k0.maschine) w = { ...w, kopf: { ...k0, maschine: voll } };
  return protokollBlob(w, w.hoco_nr, kunde);
}
// Seit 1.1122.0 alles im Hochformat, nur die Arbeitstabelle (AQL Tabelle 2
// Messdaten) quer (Patrick 7. Dezember 2026: „mach alles wider hochformat“,
// „Arbeitstabelle soll querwegs“). Darum drei Teile, zu einem PDF gefügt.
async function protokollBlob(w, hoco, kunde) {
  const { blattPdf, pdfTeileZusammen } = await import("./achtdPdf.js");
  await unterschriftSchrift(); await qsVisa().catch(() => null);
  const keyence = await keyenceFuer(w), geschw = await geschwisterLaden(w);
  const fuss = "Prüfprotokoll " + hoco + " · " + artName(w.kopf).name;
  const mess = (w.kopf || {}).art === "aql" && !kunde ? (() => { const k = w.kopf || {}; return messdatenHtml(w, aqlPlan(k.los, k.aql, k.niveau, k.pruefart)); })() : "";
  if (!mess) return blattPdf("<style>" + STIL + "</style>" + protokollHtml(w, hoco, keyence, geschw, kunde), fuss);
  const teil = (html, quer) => blattPdf("<style>" + STIL + "</style>" + html, fuss, { quer, ohneNummer: true });
  const blobs = [await teil(protokollHtml(w, hoco, [], geschw, true), false), await teil(PBP_STIL + mess.replace("<div class='pdf-neue-seite'></div>", ""), true)];
  if (keyence.length) blobs.push(await teil(keyence.map((m, i) => (i ? "<div class='pdf-neue-seite'></div>" : "") + keyenceHtml(m)).join(""), false));
  return pdfTeileZusammen(blobs, fuss);
}
// Angefügte Keyence-Berichte (seit 1.978.0); fehlt etwas, druckt das Protokoll trotzdem
async function keyenceFuer(w) {
  try { return await messberichteNachIds((w.kopf || {}).keyence || []); } catch (f) { return []; }
}
// Stil des Protokoll-Blatts (seit 1.1122.0 eigene Konstante, auch für die Messdaten quer)
const PBP_STIL = "<style>"
    + ".pbp{font-family:Arial,sans-serif;color:#111;font-size:10pt}"
    + ".pbp h1{font-size:15pt;margin:0 0 6px;color:#003884}.pbp .pbp-kf{display:grid;grid-template-columns:repeat(4,1fr);gap:3px 12px;margin-bottom:8px}.pbp .pbp-kf small{color:#666;display:block;font-size:8pt}"
    + ".pbp table{width:100%;border-collapse:collapse}.pbp th,.pbp td{border:1px solid #999;padding:2px 4px;text-align:left;font-size:9pt}.pbp th{background:#e8eef6}.pbp tr.ab td{background:#f3f3f3;font-weight:700}"
    // Messdaten (Tabelle 2) enger, damit 20 Teile samt Min/Max/x̄ auf eine Seite passen (seit 1.1317.0)
    + ".pbp table.pbp-eng td,.pbp table.pbp-eng th{padding:1px 4px;line-height:1.15}"
    + ".pbp .pbp-fuss{display:flex;gap:24px;margin-top:10px}.pbp .pbp-fuss div{flex:1}</style>";
// kunde: nur Tabelle 1 (AQL), ohne Tabelle 2 Messdaten (seit 1.1077.0)
function protokollHtml(w, hoco, keyence = [], geschw = [], kunde = false) {
  const k = w.kopf || {}, art = k.art || "erstteil", v = k.vorlage || {};
  const zeilen = mitPmIst(ohneWerkstoff(k.zeilen), k);
  const farbe = (wert, t) => { const e = istPruefen(wert, t); return e === "schlecht" ? " style='color:#c00;font-weight:700'" : ""; };
  let kopfZ, koerper;
  if (art === "aql") {
    const plan = aqlPlan(k.los, k.aql, k.niveau, k.pruefart);
    // „Stk. geprüft“ = wie viele Teile an diesem Mass gemessen wurden (Stichprobe),
    // „Ergebnis“ = OK oder n.i.O. für das Mass; klarer beschriftet und x̄ gleich
    // breit wie Min./Max. (Patrick 7. Dezember 2026: „x braucht mehr Platz“)
    kopfZ = "<th>Stk. geprüft</th><th>Min.</th><th>Max.</th><th>x̄</th><th>Ergebnis</th>";
    // Alle Masse der Vorlage, nur die gewählten mit Werten (seit 1.1107.0)
    const aus = gewaehlt(k);
    koerper = zeilen.map((z) => {
      if (z.abschnitt) return "<tr class='ab'><td colspan='9'>" + h(z.abschnitt) + "</td></tr>";
      if (!aus.has(z.id)) return "<tr><td>" + h(z.nr) + "</td><td>" + sollHtml(z) + "</td><td></td><td></td><td></td><td></td><td></td><td>" + h(pmAnzeige(z)) + "</td><td></td></tr>";
      const x = w.werte[z.id] || {}, t = tolVon(z);
      const erg = x.nio === undefined || x.nio === "" ? "" : (plan ? Number(x.nio) >= plan.re : Number(x.nio) > 0) ? "n.i.O." : "OK"; // Patrick 6. Dezember 2026: immer „OK“ oder „n.i.O.“
      return "<tr><td>" + h(z.nr) + "</td><td>" + sollHtml(z) + "</td><td>" + h(x.geprueft || (plan ? plan.n : "")) + "</td><td" + farbe(x.min, t) + ">" + h(x.min) + "</td><td" + farbe(x.max, t) + ">" + h(x.max) + "</td><td>" + h(mw3(x.mw)) + "</td><td"
        + (erg === "n.i.O." ? " style='color:#c00;font-weight:700'" : "") + ">" + erg + "</td><td>" + h(pmAnzeige(z)) + "</td><td>" + h(x.bem) + "</td></tr>";
    }).join("");
  } else if (art === "ll") {
    const aus = gewaehlt(k), proben = (w.werte || {}).proben || [];
    kopfZ = proben.map((p) => "<th>" + h(datumText(p.datum)) + "<br>" + h(rundeText(rundeVon(p))) + " " + h(p.zeit) + "</th>").join("");
    koerper = zeilen.filter((z) => !z.abschnitt && aus.has(z.id)).map((z) => {
      const t = tolVon(z);
      return "<tr><td>" + h(z.nr) + "</td><td>" + sollHtml(z) + "</td>"
        + proben.map((p) => "<td" + farbe((p.w || {})[z.id], t) + ">" + h((p.w || {})[z.id]) + "</td>").join("") + "<td>" + h(pmAnzeige(z)) + "</td></tr>";
    }).join("") + "<tr><td colspan='2'>Visum</td>" + proben.map((p) => "<td>" + h(p.visum) + "</td>").join("") + "<td></td></tr>";
  } else {
    const TEILE = teileVon(w.werte);
    kopfZ = [...Array(TEILE)].map((_, i) => "<th>Teil " + (i + 1) + "</th>").join("");
    koerper = zeilen.map((z) => {
      if (z.abschnitt) return "<tr class='ab'><td colspan='" + (TEILE + 3) + "'>" + h(z.abschnitt) + "</td></tr>";
      const t = tolVon(z), a = w.werte[z.id] || [];
      return "<tr><td>" + h(z.nr) + "</td><td>" + sollHtml(z) + "</td>"
        + [...Array(TEILE)].map((_, i) => "<td" + farbe(a[i], t) + ">" + h(a[i]) + "</td>").join("") + "<td>" + h(pmAnzeige(z)) + "</td></tr>";
    }).join("");
  }
  const plan = art === "aql" ? aqlPlan(k.los, k.aql, k.niveau, k.pruefart) : null;
  const felder = [["HOCO Nr.", hoco], ["FA Nr.", w.fa_nr], ["Artikel", v.bezeichnung], ["Zeichnung", v.zeichnung], ["Index", v.index], ["Material", k.material],
    ["Allg. Toleranz", v.alltol], ["Automat", v.typ], ["Maschine", k.maschine || v.maschine]]
    .concat(plan ? [["Losgrösse", alt.zahlText(Number(k.los))], ["AQL", String(k.aql)], ["Prüfart", pruefartText(k.pruefart)], ["Stichprobe", plan.n + " Stk, Ac " + plan.ac + " / Re " + plan.re]] : []);
  return PBP_STIL
    + briefkopf() + "<div class='inhalt pbp'>"
    + "<h1>Prüfprotokoll</h1>"
    + "<div class='pbp-kf'>" + felder.filter(([, x]) => x).map(([n, x]) => "<div><small>" + h(n) + "</small>" + h(x) + "</div>").join("") + "</div>"
    // Material-Zeile nur bei der Erstteilprüfung (seit 1.1114.1)
    + (art === "erstteil" ? materialZeileHtml(k, materialZeileText(k.zeilen, k.material)) : "")
    + "<table" + (art === "aql" ? " style='table-layout:fixed'" : "") + ">"
    + (art === "aql" ? "<colgroup><col style='width:4%'><col><col style='width:7%'><col style='width:8%'><col style='width:8%'><col style='width:8%'><col style='width:9%'><col style='width:16%'><col style='width:19%'></colgroup>" : "")
    + "<thead><tr><th>Nr.</th><th>Soll</th>" + kopfZ + "<th>Prüfmittel</th>" + (art === "aql" ? "<th>Bemerkung</th>" : "") + "</tr></thead><tbody>" + koerper + "</tbody></table>"
    // AQL: statt Prüf-Entscheid das AQL-Ergebnis; die anderen Arten ohne AQL-Ergebnis (seit 1.1109.0)
    + "<div class='pbp-fuss'><div>" + (art === "aql"
      ? "<b>AQL-Ergebnis:</b> " + (() => { if (!plan) return ""; const a = aqlStand(k, w.werte || {}); return a.stand === "an" ? "Los annehmen" : a.stand === "zurueck" ? "Los zurückweisen (Nr. " + h(a.ueber.map((z) => z.nr).join(", ")) + ")" : "noch offen"; })()
      : "<b>Prüf-Entscheid:</b> " + h(entscheidText(w.entscheid))) + "</div><div><b>Datum:</b> " + h(datumText(w.datum)) + "</div><div><b>Visum:</b> " + h(visumPerson(w.visum)) + "</div></div>"
    + (w.bemerkung ? "<p><b>Bemerkung:</b> " + h(w.bemerkung) + "</p>" : "") + abschlussHtml(w, geschw) + "</div>"
    // AQL Tabelle 2: alle Einzelmessungen, nur für uns (nicht im PDF für den Kunden)
    + (art === "aql" && !kunde ? messdatenHtml(w, plan) : "")
    // Jeder angefügte Keyence-Bericht auf einer eigenen Seite (seit 1.978.0)
    + keyence.map((m) => "<div class='pdf-neue-seite'></div>" + keyenceHtml(m)).join("");
}

// Tabelle 2 im PDF (seit 1.1122.0 quer): je Block höchstens 14 Masse nebeneinander, eine Zeile je Teil
function messdatenHtml(w, plan) {
  const k = w.kopf || {};
  const liste = arbeitsliste(ohneWerkstoff(k.zeilen), gewaehlt(k)).filter((z) => !z.abschnitt && Array.isArray((w.werte[z.id] || {}).m) && w.werte[z.id].m.some((x) => String(x ?? "").trim()));
  if (!liste.length) return "";
  const n = Math.max(plan ? plan.n : 0, ...liste.map((z) => w.werte[z.id].m.length));
  const bloecke = [];
  for (let i = 0; i < liste.length; i += 14) bloecke.push(liste.slice(i, i + 14));
  const rot = (v, t) => (istPruefen(v, t) === "schlecht" ? " style='color:#c00;font-weight:700'" : "");
  return "<div class='pdf-neue-seite'></div>" + briefkopf() + "<div class='inhalt pbp'><h1>Messdaten (Tabelle 2, intern)</h1>"
    + "<div class='pbp-kf'><div><small>HOCO Nr.</small>" + h(w.hoco_nr) + "</div><div><small>FA Nr.</small>" + h(w.fa_nr) + "</div><div><small>Datum</small>" + h(datumText(w.datum)) + "</div><div><small>Visum</small>" + h(visumPerson(w.visum)) + "</div></div>"
    + bloecke.map((b) => "<table class='pbp-eng' style='margin-bottom:8px'><thead><tr><th>Teil</th>" + b.map((z) => "<th>" + h(z.nr) + "<br><small>" + gdtHtml(h(z.soll)) + "</small></th>").join("") + "</tr></thead><tbody>"
      + [...Array(n)].map((_, i) => "<tr><td>" + (i + 1) + "</td>" + b.map((z) => { const v = w.werte[z.id].m[i]; return "<td" + rot(v, tolVon(z)) + ">" + h(v) + "</td>"; }).join("") + "</tr>").join("")
      + "<tr><td><b>Min.</b></td>" + b.map((z) => "<td>" + h(w.werte[z.id].min) + "</td>").join("") + "</tr>"
      + "<tr><td><b>Max.</b></td>" + b.map((z) => "<td>" + h(w.werte[z.id].max) + "</td>").join("") + "</tr>"
      + "<tr><td><b>x̄</b></td>" + b.map((z) => "<td>" + h(mw3(w.werte[z.id].mw)) + "</td>").join("") + "</tr>"
      + "</tbody></table>").join("") + "</div>";
}

// Frischer Start der QS (2. Dezember 2026, 23:00 Schweizer Zeit): ältere Protokolle löscht „Alte löschen“
const PB_FRISCH_AB = "2026-12-02T22:00:00";

// ---------- Liste „Nächste Berichte“ (seit 1.1075.0, vorher „Artikel ohne Bericht“) ----------
// Wunsch Patrick 4. Dezember 2026: „soll so sein, dass man dort die nächsten Protokolle sieht,
// welche noch rot sind und bestätigt werden müssen, da es ja benötigt wird, bevor man fertig ist
// mit Rüsten … für alle Maschinen ausser extern … wenn sie rot sind, sonst ist es ja nicht nötig“.
// Zeigt je HOCO Nr. den nächsten geplanten, rüstenden oder laufenden Auftrag auf einer eigenen
// Maschine, solange die Prüfmasse (für den Index des Auftrags) kein Visum haben; ob schon Masse
// oder ein Excel da sind, spielt keine Rolle. Tippen öffnet die Vorlage bzw. das Masse-Blatt.
// Vorher (1.983.0 bis 1.1074.x) nur Aufträge ganz ohne Masse und ohne Excel.
const indexDesAuftrags = (j) => { const x = String(j.wbg_index || "").trim(); return x && x !== "-" && x !== "?" ? x : ""; };
// Seit 1.1094.0 auch AQL-Vorlagen (Patrick 6. Dezember 2026: „bei nächste Berichte sollen natürlich
// auch AQL stehen, falls sie nächstens gebraucht werden und nicht ready sind“): je HOCO Nr. mit AQL in
// den ERP-Vorschriften, deren AQL-Vorlage rot oder orange ist (aqlVorlagenListe), eine eigene Zeile
// mit dem frühesten geplanten, rüstenden oder laufenden Auftrag auf einer eigenen Maschine.
export function ArtOhneBericht({ oeffnen, aqlListe = [], aqlOeffnen }) {
  const [liste, setListe] = useState(null);
  const [frueh, setFrueh] = useState(() => new Map());
  const [suche, setSuche] = useState("");
  const laden = async () => {
    setListe(null);
    const [jr, stamm, dateien] = await Promise.all([
      alt.db.from("jobs").select("id, job_number, fa_nr, plan_status, planned_from, machine_id, wbg_index").in("plan_status", ["geplant", "ruesten", "laeuft"]),
      stammLaden().catch(() => []),
      dateienLaden().catch(() => []),
    ]);
    const stammJe = new Map((stamm || []).map((s) => [s.hoco_nr, s]));
    const mitExcel = new Set((dateien || []).map((d) => d.hoco_nr));
    // Laufende Aufträge nicht mehr (seit 1.1080.0, Patrick 4. Dezember 2026: „die schon laufen, müssen
    // nicht jetzt gleich erledigt werden … erst wieder nötig, wenn man sie wieder einrichtet“);
    // hat dieselbe HOCO Nr. später wieder einen geplanten Auftrag, steht sie mit diesem da.
    // HOCO Nr. aus dem Feld des Auftrags: auf der Planwand steht dort manchmal mehr, z. B.
    // „10317-0010 NEUTEIL TESTSERIE ?“ (seit 1.1080.0); sonst passen Stammdaten und Excel nicht
    const jobs = (jr.data || []).filter((j) => j.job_number).map((j) => {
      const h = String(j.job_number).match(/\d{5}-\d{4}/);
      return h && h[0] !== j.job_number ? { ...j, job_number: h[0], text: j.job_number } : j;
    });
    const ids = [...new Set(jobs.map((j) => j.machine_id).filter(Boolean))];
    const m = ids.length ? (await alt.db.from("machines").select("id, name, machine_number, park_id").in("id", ids)).data || [] : [];
    const erpJe = await aqlLlAusErp(jobs.filter((j) => j.plan_status === "laeuft").map((j) => j.job_number)).catch(() => new Map());
    try { await alt.ladeParks(false); } catch (_) { /* ohne Parks alle */ }
    const extern = new Set(m.filter((x) => alt.parkIstExtern(x.park_id)).map((x) => x.id));
    const name = new Map(m.map((x) => [x.id, maschineVoll(x)]));
    // Je HOCO Nr. der früheste Auftrag zählt, aber nur, wenn seine Prüfmasse noch rot sind
    const je = new Map();
    const fr = new Map();
    for (const j of jobs) {
      if (extern.has(j.machine_id)) continue;
      const st = stammJe.get(j.job_number);
      // Frühester Auftrag je HOCO Nr. für die AQL-Zeilen (laufende zählen: AQL wird im Lauf gemessen)
      const f = fr.get(j.job_number);
      if (!f || String(j.planned_from || "9") < String(f.planned_from || "9")) fr.set(j.job_number, { ...j, idx: indexDesAuftrags(j) || String(((st && st.kopf) || {}).index || ""), maschine: name.get(j.machine_id) || "" });
      // Laufende nur, wenn die Stammdaten AQL oder LL verlangen (seit 1.1082.0, Patrick 4. Dezember
      // 2026: „AQL, LL wenn verlangt soll schon gelistet werden“): dort wird während des Laufens gemessen
      const ev = erpJe.get(j.job_number) || {};
      // seit 1.1091.0 nur noch nach dem ERP (Häkchen in den Stammdaten gibt es nicht mehr)
      const imLauf = ["aql", "ll"].filter((a) => ev[a]);
      if (j.plan_status === "laeuft" && !imLauf.length) continue;
      const idx = indexDesAuftrags(j) || String(((st && st.kopf) || {}).index || "");
      if (masseBestaetigt(st, idx)) continue;
      const v = je.get(j.job_number);
      if (!v || String(j.planned_from || "9") < String(v.planned_from || "9")) je.set(j.job_number, { ...j, idx, maschine: name.get(j.machine_id) || "", imLauf: j.plan_status === "laeuft" ? imLauf : [],
        hatMasse: !!(st && masse(st.zeilen).length), excel: mitExcel.has(j.job_number) });
    }
    // Was zuerst gerüstet wird, steht oben
    // Seit 1.1078.0 (Patrick 4. Dezember 2026: „die zum Anlegen ganz oben, und es soll nach Planwand
    // gehen, die jetzt gleich dran sind oben, die noch Zeit haben weiter unten“): zuerst alle ohne
    // Masse und Excel, dann je nach Termin auf der Planwand; Laufende und Rüstende sind schon dran.
    const rang = { laeuft: 0, ruesten: 1, geplant: 2 };
    const termin = (x) => (x.plan_status === "geplant" ? String(x.planned_from || "9") : "0");
    const ohne = (x) => (x.hatMasse || x.excel ? 1 : 0);
    setFrueh(fr);
    setListe([...je.values()].map((x) => ({ ...x, schl: x.job_number })).sort((a, b) => (ohne(a) - ohne(b)) || termin(a).localeCompare(termin(b))
      || (rang[a.plan_status] - rang[b.plan_status]) || String(a.planned_from || "9").localeCompare(String(b.planned_from || "9"))));
  };
  useEffect(() => { laden().catch((f) => { alt.meldung("Liste „Nächste Berichte“ nicht ladbar: " + fehlerText(f), "fehler"); setListe([]); }); }, []);
  // „Nicht dringend“ (seit 1.1080.0, Patrick 4. Dezember 2026: „oben rechts von einer Zeile so ein X,
  // welches dafür sorgt, dass es ganz nach unten geht zu nicht dringend, welche dann gemacht werden,
  // wenn man sie machen muss“). Je Person gemerkt (Einstellung qsNichtDringend), ↩ holt sie zurück.
  const [nd, setNd] = useState(() => new Set(String((alt.einstellungWert && alt.einstellungWert("qsNichtDringend", "")) || "").split(",").filter(Boolean)));
  const ndSetzen = (hoco, an) => setNd((alt0) => {
    const n = new Set(alt0); if (an) n.add(hoco); else n.delete(hoco);
    if (alt.einstellungAblegen) alt.einstellungAblegen("qsNichtDringend", [...n].join(","));
    return n;
  });
  // AQL-Zeilen: nur HOCO Nr. mit einem nächsten Auftrag und nicht fertiger AQL-Vorlage
  const aqlZeilen = useMemo(() => (aqlListe || []).filter((a) => a.stand !== "ok" && frueh.has(a.hoco)).map((a) => {
    const j = frueh.get(a.hoco);
    return { ...j, schl: "aql:" + a.hoco, aql: a, idx: j.idx || a.idx, hatMasse: a.stand !== "ohne", excel: false, imLauf: [] };
  }), [aqlListe, frueh]);
  const rang = { laeuft: 0, ruesten: 1, geplant: 2 };
  const termin = (x) => (x.plan_status === "geplant" ? String(x.planned_from || "9") : "0");
  const ohne = (x) => (x.hatMasse || x.excel ? 1 : 0);
  const alle0 = liste ? [...liste, ...aqlZeilen].sort((a, b) => (ohne(a) - ohne(b)) || termin(a).localeCompare(termin(b))
    || (rang[a.plan_status] - rang[b.plan_status]) || String(a.planned_from || "9").localeCompare(String(b.planned_from || "9"))
    || (a.aql ? 1 : 0) - (b.aql ? 1 : 0)) : [];
  const alle = [...alle0.filter((x) => !nd.has(x.schl)), ...alle0.filter((x) => nd.has(x.schl))];
  const zeigen = alle.filter((x) => passtWoerter(suche, [x.job_number, x.fa_nr || "", x.maschine, x.idx, x.text || "", x.aql ? "AQL" : ""]));
  const erstesNd = zeigen.findIndex((x) => nd.has(x.schl));
  const was = (x) => (x.aql ? "Einrichten" : x.hatMasse || x.excel ? "Bestätigen" : "Anlegen");
  const auf = (x) => (x.aql ? aqlOeffnen && aqlOeffnen(x.aql) : oeffnen(x.job_number, x.idx, x.hatMasse));
  // Farbe je Zeile (seit 1.1078.0, Patrick: „orange wenn bald dran ist, noch eine Woche Zeit; die in
  // weniger als einer Woche rot; die Farben nur leicht, nicht knallig“): rot = läuft, rüstet oder
  // Termin in weniger als 7 Tagen (auch vorbei), orange = 7 bis 13 Tage
  const tageBis = (x) => (x.planned_from ? Math.floor((new Date(String(x.planned_from).slice(0, 10) + "T00:00:00") - new Date(alt.isoDatum(new Date()) + "T00:00:00")) / 864e5) : null);
  const eile = (x) => { if (x.plan_status !== "geplant") return "rot"; const t = tageBis(x); return t == null ? "" : t < 7 ? "rot" : t < 14 ? "orange" : ""; };
  return (
    <section className="pb-karte pb-ohne" id="pb-ohne">
      <div className="pb-kopfzeile">
        <h3 className="pb-titel">Nächste Berichte {liste ? <span className={"marke" + (alle.length ? " pb-todo__zahl" : "")}>{alle.length}</span> : null}</h3>
        <input type="search" className="pb-suche" id="pb-ohne-suche" placeholder="HOCO Nr., FA Nr., Maschine" value={suche}
          onChange={(e) => setSuche(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Escape" && suche) { e.preventDefault(); e.stopPropagation(); setSuche(""); } }} />
      </div>
      <p className="klein">Geplante und rüstende Aufträge (ohne externe Maschinen), dazu laufende mit AQL oder LL, deren Prüfmasse noch nicht bestätigt sind, und nötige AQL-Vorlagen, die noch nicht eingerichtet sind. Vor dem Ende des Rüstens mit „Prüfmasse OK“ bestätigen.</p>
      {!liste ? <p className="klein">Wird geladen …</p> : !zeigen.length ? <p className="klein">{alle.length ? "Nichts gefunden." : "Alle nächsten Berichte sind bestätigt."}</p> : (
        // Gleiche Tabelle wie die Vorlagen rechts (seit 1.1029.0)
        <div className="pb-listen__rollen"><table className="tabelle pb-zuletzt" id="pb-ohne-liste">
          <thead><tr><th>HOCO Nr.</th><th>Index</th><th>Maschine</th><th>Stand</th><th /></tr></thead>
          <tbody>
            {zeigen.slice(0, 300).map((x, i) => { const weg = nd.has(x.schl); return [
              i === erstesNd ? <tr key="nd-titel" className="pb-nd-titel"><td colSpan={5}>Nicht dringend</td></tr> : null,
              <tr key={x.schl} data-pbohne={x.job_number} data-pbohneaql={x.aql ? x.aql.stand : undefined} data-pbeile={weg ? "" : eile(x)} data-pbnd={weg ? "1" : undefined}
                className={(weg ? "pb-nd" : eile(x) ? "pb-eile-" + eile(x) : "") || undefined} onClick={() => auf(x)}>
                <td className="nowrap"><b className="pb-hoco-offen" title={x.aql ? (x.aql.stand === "ohne" ? "AQL-Vorlage: noch keine Prüfmasse" : "AQL-Vorlage noch nicht eingerichtet") : x.text ? "Auf der Planwand: " + x.text : "Prüfmasse noch nicht bestätigt"}>{x.job_number}</b>
                  {x.aql ? <span className="pb-ohne-aql" title="AQL-Vorlage (laut ERP-Vorschriften nötig)"> AQL</span> : null}</td>
                <td className="klein nowrap">{x.idx}</td>
                <td className="klein">{x.maschine || "?"}{x.imLauf && x.imLauf.length ? <span className="pb-imlauf" data-pbimlauf="" title="Läuft schon, die Stammdaten verlangen Messungen während des Laufens"> · läuft, {x.imLauf.map((a) => a.toUpperCase()).join(" / ")}</span> : null}</td>
                <td className="klein nowrap" title={STAND[x.plan_status] || x.plan_status}>{x.planned_from ? datumText(x.planned_from) : STAND[x.plan_status] || x.plan_status}</td>
                <td className="nowrap"><button type="button" className="knopf knopf--klein" data-pbohneknopf={was(x)}
                  onClick={(e) => { e.stopPropagation(); auf(x); }}>{was(x)}</button>
                  <button type="button" className="pb-nd-knopf" data-pbndknopf={x.schl}
                    title={weg ? "Wieder nach oben (dringend)" : "Nach unten zu „Nicht dringend“"} aria-label={weg ? "Wieder dringend" : "Nicht dringend"}
                    onClick={(e) => { e.stopPropagation(); ndSetzen(x.schl, !weg); }}>{weg ? "↩" : "✕"}</button></td>
              </tr>]; })}
          </tbody>
        </table></div>
      )}
    </section>
  );
}
