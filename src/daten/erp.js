// =================================================================
//  TEST ERP: Daten (seit 1.672.0, Wunsch Patrick 20. November 2026,
//  Pflichtenheft im Thread „Test ERP System“). Lohnfertigung von
//  Präzisionsteilen, durchgängig vom Stamm bis zur Rechnung.
//  Tabellen aus sql/erp-test.sql, nur mit Vermerk erpSehen.
//  Für die Testversion lädt die Seite alles auf einmal (wenige Zeilen),
//  Bestand und Rückverfolgung rechnet die App aus erp_bewegungen.
// =================================================================
import { alt } from "../bruecke.jsx";
import { faPlanwandLaden } from "./faStand.js";
import { schreibenPruefen, bereicheFuer, belegeMerken } from "./erpRechte.js";

export const TABELLEN = ["erp_partner", "erp_bedingungen", "erp_lager", "erp_artikel",
  "erp_belege", "erp_positionen", "erp_bewegungen"];

export const BELEGTYP = {
  auftrag: { name: "Auftrag", mehr: "Aufträge", kurz: "AU", partner: "kunde" },
  bestellung: { name: "Bestellung", mehr: "Bestellungen", kurz: "BE", partner: "lieferant" },
  fertigung: { name: "Fertigungsauftrag", mehr: "Fertigungsaufträge", kurz: "FA", partner: "kunde" },
  lieferschein: { name: "Lieferschein", mehr: "Lieferscheine", kurz: "LS", partner: "kunde" },
  rechnung: { name: "Rechnung", mehr: "Rechnungen", kurz: "RE", partner: "kunde" },
  gutschrift: { name: "Gutschrift", mehr: "Gutschriften", kurz: "GS", partner: "kunde" },
  proforma: { name: "Proformarechnung", mehr: "Proformarechnungen", kurz: "PR", partner: "kunde" },
};

export const ARTIKELART = { hofer: "Hofer + Co Artikel", rohmaterial: "Rohmaterial", werkzeug: "Werkzeug" };
// Lagerarten (Wunsch Patrick 25. November 2026): die vier für Hofer + Co
// Artikel, dazu Rohmaterial und Werkzeuge, damit die übrigen Artikel auch
// einen Platz haben. „je“ sagt, für welche Artikelart sie gelten.
export const LAGERARTEN = [
  { code: "FL", text: "Fertigteile", je: "hofer" },
  { code: "HFL", text: "Halbfertigteile", je: "hofer" },
  { code: "EXT", text: "Teile in Zusatzbearbeitung extern", je: "hofer" },
  { code: "SPL", text: "Sperrlager", je: "hofer" },
  // SPT seit 1.1289.0 (Patrick 17. Dezember 2026): Gewatec-Lagerort STR (Strausak) bei Hofer + Co Artikeln
  { code: "SPT", text: "Spezialmaterial", je: "hofer" },
  { code: "RM", text: "Rohmaterial", je: "rohmaterial" },
  { code: "WZ", text: "Werkzeuge", je: "werkzeug" },
];
export const lagerartText = (code) => { const a = LAGERARTEN.find((x) => x.code === code); return a ? a.text : ""; };
// Lagerplatz kurz, etwa „FL Allgemein“
export const lagerName = (l) => (l ? l.lagerart + " " + l.platz : "–");
export const istHoferLager = (code) => LAGERARTEN.some((x) => x.code === code && x.je === "hofer");
export const HOFER_LAGERARTEN = LAGERARTEN.filter((x) => x.je === "hofer");

// Lagerplätze für Hofer + Co Artikel sind keine Stammdaten (Patrick
// 25. November 2026): man wählt die Lagerart und tippt den Platz frei ein.
// Die Zeile in erp_lager legt die App beim Buchen still selbst an, ohne
// eigenen Rückgängig-Schritt, damit Strg + Z die Buchung zurücknimmt.
// ohnePlatz: leerer Platz ist erlaubt (Einlagern über einen FA, Wunsch Patrick 16. Dezember 2026:
// „soll auch ohne lagerplatz eingelagert werden können“). Dann zählt der Bestand auf dem Eintrag
// der Lagerart mit leerem Platz; im Lagerbestand steht kein Lagerplatz.
export async function lagerplatzId(d, lagerart, platz, ohnePlatz) {
  const p = String(platz || "").trim();
  if (!lagerart) throw new Error("Lagerart fehlt.");
  if (!p && !ohnePlatz) throw new Error("Lagerplatz fehlt (" + lagerart + ").");
  const da = d.lager.find((l) => l.lagerart === lagerart && l.platz.toLowerCase() === p.toLowerCase());
  if (da) return da.id;
  await schreibenPruefen(bereicheFuer("erp_lager"));
  const r = await alt.zeitlimit(alt.db.from("erp_lager").insert({ lagerart, platz: p }).select("*").single(), 10000, "erp_lager");
  if (r.error) throw r.error;
  d.lager.push(r.data); d.lagerMap.set(r.data.id, r.data);
  return r.data.id;
}

// Lagerplätze, die zu einer Artikelart passen; ohne Treffer alle
export const lagerFuer = (lager, art) => {
  const codes = LAGERARTEN.filter((x) => x.je === art).map((x) => x.code);
  const r = lager.filter((l) => codes.includes(l.lagerart));
  return (r.length ? r : lager).slice().sort((a, b) => (codes.indexOf(a.lagerart) - codes.indexOf(b.lagerart)) || a.platz.localeCompare(b.platz));
};
export const HOFER_NR = /^\d{5}-\d{4}$/;
export const MWST = 8.1;

const FEHLT = "Das HOFER-ERP ist in der Datenbank noch nicht eingerichtet (sql/erp-test.sql).";

function pruefen(r) {
  if (r.error) {
    if (/erp_/.test(r.error.message || "") && /exist|schema cache|find/i.test(r.error.message || "")) throw new Error(FEHLT);
    throw r.error;
  }
  return r.data;
}

// Der Server gibt je Abfrage höchstens 1'000 Zeilen zurück, egal welches limit.
// Mit 1'000 Werkzeugen fehlten so die meisten Hofer + Co Artikel (Patrick
// 25. November 2026: „warum sehe ich nur 9 Artikel?“). Darum seitenweise holen.
const SEITE = 1000;
async function alleZeilen(t) {
  const alle = [];
  for (let ab = 0; ab < 200000; ab += SEITE) {
    const teil = pruefen(await alt.zeitlimit(alt.db.from(t).select("*").order("id").range(ab, ab + SEITE - 1), 15000, t)) || [];
    alle.push(...teil);
    if (teil.length < SEITE) break;
  }
  return alle;
}

// Für andere Seiten (Kalkulation): eine Tabelle seitenweise mit eigener
// Spaltenauswahl, weil der Server nie mehr als 1'000 Zeilen auf einmal gibt
export async function seitenweise(t, spalten, filter) {
  const alle = [];
  for (let ab = 0; ab < 200000; ab += SEITE) {
    let q = alt.db.from(t).select(spalten || "*");
    if (filter) q = filter(q);
    const teil = pruefen(await alt.zeitlimit(q.order("id").range(ab, ab + SEITE - 1), 15000, t)) || [];
    alle.push(...teil);
    if (teil.length < SEITE) break;
  }
  return alle;
}

export async function allesLaden() {
  const teile = await Promise.all(TABELLEN.map((t) => alleZeilen(t)));
  const d = {};
  TABELLEN.forEach((t, i) => { d[t.slice(4)] = teile[i] || []; });
  d.partnerMap = new Map(d.partner.map((p) => [p.id, p]));
  d.artikelMap = new Map(d.artikel.map((a) => [a.id, a]));
  d.belegMap = new Map(d.belege.map((b) => [b.id, b]));
  d.lagerMap = new Map(d.lager.map((l) => [l.id, l]));
  d.posJe = new Map();
  d.positionen.sort((a, b) => a.pos - b.pos).forEach((p) => {
    if (!d.posJe.has(p.beleg_id)) d.posJe.set(p.beleg_id, []);
    d.posJe.get(p.beleg_id).push(p);
  });
  d.posMap = new Map(d.positionen.map((p) => [p.id, p]));
  d.belege.sort((a, b) => String(b.nr).localeCompare(String(a.nr)));
  belegeMerken(d.belege);
  d.nummern = await nummernLaden().catch(() => ({}));
  // Stand je Arbeitsgang der offenen FAs (seit 1.987.0): Zustand auf der
  // Planwand und Erstteilprüfung der QS dazu holen
  const offeneFa = d.belege.filter((b) => b.typ === "fertigung" && b.status === "offen").map((b) => b.nr);
  Object.assign(d, await faPlanwandLaden(alt.db, offeneFa));
  // FAs aus dem Knopf „FA erstellen“ führt der Auslöser nicht nach (er würde sie bei „fertig“ auf der
  // Planwand abschliessen, fertig sind sie aber erst eingelagert); ihr Planwand-Stand kommt von hier
  d.belege.forEach((b) => {
    const j = b.typ === "fertigung" && d.jobJeFa.get(String(b.nr));
    if (j && b.daten && b.daten.planwand) b.daten.planwand = { ...b.daten.planwand, stand: j.plan_status };
  });
  return d;
}

// ---------- Schreiben ----------
// Jedes Schreiben prüft zuerst „Lesen oder Schreiben“ der Gruppe (seit 1.969.0)
export async function einfuegen(tabelle, zeile) {
  await schreibenPruefen(bereicheFuer(tabelle, zeile));
  const r = await alt.zeitlimit(alt.db.from(tabelle).insert(zeile).select("*").single(), 10000, tabelle);
  if (r.error) throw r.error;
  alt.merkeSchritt("ERP anlegen", alt.rueckWeg(tabelle, { id: r.data.id }));
  return r.data;
}

export async function aendern(tabelle, id, werte) {
  const vorher = await alt.rueckSichern(tabelle, { id });
  await schreibenPruefen(bereicheFuer(tabelle, { ...(vorher[0] || {}), ...werte }));
  const r = await alt.zeitlimit(alt.db.from(tabelle).update(werte).eq("id", id).select("*").maybeSingle(), 10000, tabelle);
  if (r.error) throw r.error;
  if (vorher.length) alt.merkeSchritt("ERP ändern", alt.rueckSetz(tabelle, vorher[0], { id }));
  return r.data;
}

export async function loeschen(tabelle, id) {
  const vorher = await alt.rueckSichern(tabelle, { id });
  await schreibenPruefen(bereicheFuer(tabelle, vorher[0] || {}));
  const r = await alt.zeitlimit(alt.db.from(tabelle).delete().eq("id", id), 10000, tabelle);
  if (r.error) throw r.error;
  if (vorher.length) alt.merkeSchritt("ERP löschen", alt.rueckRein(tabelle, vorher));
}

// ---------- Nummern ----------
// Partner: 5-stellig, Lieferanten ab 70000, Kunden ab 10000 (wie im Gewatec üblich)
export function naechstePartnerNr(d, art) {
  const start = art === "lieferant" ? 70000 : 10000;
  const nrn = d.partner.filter((p) => p.art === art).map((p) => parseInt(p.nr, 10)).filter((n) => n >= start && n < start + 60000);
  return String(nrn.length ? Math.max(...nrn) + 1 : start + 1);
}

// Belege: Jahr und laufende Nr., z.B. 20260099 (seit 1.810.0, Wunsch Patrick
// 25. November 2026: alle Belegarten im gleichen Format; vorher AU26-0001).
// Jede Art zählt für sich, eine Bestellung darf dieselbe Nr. haben wie ein
// Auftrag (unique je typ + nr). Fortlaufend je Typ über die Jahre, beim
// Jahreswechsel ändert nur das Jahr vorne (seit 1.820.0).
// Startwerte (Wunsch Patrick 25. November 2026, für den Wechsel vom alten
// ERP): app_config.erp_nummern {typ: {jahr: start}}, die nächste Nummer ist
// nie kleiner als der Startwert und nie kleiner als die höchste + 1.
export const NUMMERN_KONFIG = "erp_nummern";
// Gemeinsame Kreise wie im Gewatec: die Gutschrift zählt im Kreis der Rechnung mit (seit 1.1214.0, Patrick
// 13. Dezember 2026: „gutschriften und rechnungen müssen über den selben nummernkreis laufen. gutschrift ist
// wie eine rechnung“). Vorher bekam die erste ERP-Gutschrift 2026009504, die es als Gewatec-Rechnung schon gab;
// für die Fibu müssen Rechnungs- und Gutschriftnummern zusammen eindeutig sein. Die Datenbank sperrt doppelte
// Nummern über beide Arten (sql/erp-nummernkreis-re-gs.sql). Bestellung/Wareneingang: noch nicht (Abschaltliste).
export const KREIS_VON = { gutschrift: "rechnung" };
export const kreisTyp = (typ) => KREIS_VON[typ] || typ;
// alle Belegarten, die im Kreis dieser Art mitzählen (rechnung → rechnung, gutschrift)
export const kreisTypen = (typ) => [kreisTyp(typ), ...Object.keys(KREIS_VON).filter((t) => KREIS_VON[t] === kreisTyp(typ))];
export const NUMMERNKREISE = [
  // Fertigungsaufträge mit 6 Stellen wie die FA Nr. der WBGs (2026008598): seit 1.907.0
  // stehen die FAs der Planwand im Test ERP, neue zählen dort weiter (Wunsch Patrick 27. November 2026)
  // Seit 1.993.1 alle Formulare mit 6 Stellen (Jahr + 6 = 2026015426) wie im Gewatec (Patrick 1. Dezember 2026:
  // „formularnummern müssen immer neunstellig sein. beim lieferschein … generierst du nicht“); vorher 4 Stellen
  ...Object.entries(BELEGTYP).filter(([typ]) => !KREIS_VON[typ]).map(([typ, t]) => ({ typ,
    name: kreisTypen(typ).map((x) => BELEGTYP[x].mehr).join(" und "), muster: (j) => String(j), stellen: 6 })),
  // Kalkulationen seit 1.1214.0 ebenfalls 10-stellig (Patrick 13. Dezember 2026: „wir stellen bei kalkulationen
  // im neuen erp auch auf 10 stellen um. also 2026007603 anstelle von 20267603“). Die WinKalk-Nummern (8-stellig)
  // bleiben, wie sie sind; die laufende Nr. zählt aus beiden Formen weiter (20267602 → 2026007603).
  { typ: "kalkulation", name: "Kalkulationen", muster: (j) => String(j), stellen: 6 },
];
export const nummerText = (kreis, jahr, n) => kreis.muster(jahr) + String(n).padStart(kreis.stellen, "0");
export const startWert = (nummern, typ, jahr) => {
  const n = parseInt((nummern || {})[typ]?.[jahr], 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
};
// vorhandene: alle vorhandenen Nummern dieses Kreises (Text).
// Seit 1.820.0 (Wunsch Patrick 25. November 2026: „beim Startwert fürs
// nächste Jahr soll nur das Jahr ändern, die fortlaufende Nr. geht weiter,
// wo im letzten Jahr aufgehört wurde“): die laufende Nr. zählt über die
// Jahre weiter, beim Jahreswechsel wechselt nur das Jahr vorne
// (20260145 → 20270146). Startwerte früherer Jahre gelten weiter.
export function naechsteNummer(nummern, typ, vorhandene, jahr = new Date().getFullYear()) {
  const kreis = NUMMERNKREISE.find((k) => k.typ === kreisTyp(typ));
  let hoch = 0;
  vorhandene.forEach((n) => {
    const m = /^(20\d\d)(\d+)$/.exec(String(n || ""));
    if (m && Number(m[1]) <= jahr) hoch = Math.max(hoch, parseInt(m[2], 10) || 0);
  });
  let start = 1;
  // Startwerte aller Arten des Kreises (ein früher gespeicherter Gutschrift-Startwert zählt weiter mit)
  kreisTypen(typ).forEach((t) => Object.keys((nummern || {})[t] || {}).forEach((j) => {
    if (Number(j) <= jahr) start = Math.max(start, startWert(nummern, t, j));
  }));
  return nummerText(kreis, jahr, Math.max(hoch + 1, start));
}
export function naechsteBelegNr(d, typ) {
  const typen = kreisTypen(typ);
  return naechsteNummer(d.nummern, typ, d.belege.filter((b) => typen.includes(b.typ)).map((b) => b.nr));
}
export async function nummernLaden() {
  const r = await alt.zeitlimit(alt.db.from("app_config").select("wert").eq("schluessel", NUMMERN_KONFIG).maybeSingle(), 8000, "Nummernkreise");
  if (r.error) throw r.error;
  try { return r.data?.wert ? (typeof r.data.wert === "string" ? JSON.parse(r.data.wert) : r.data.wert) : {}; } catch { return {}; }
}
export async function nummernSpeichern(nummern) {
  await schreibenPruefen(["stamm"]);
  const vorher = await alt.rueckSichern("app_config", { schluessel: NUMMERN_KONFIG });
  const r = await alt.db.from("app_config").upsert([{ schluessel: NUMMERN_KONFIG, wert: JSON.stringify(nummern) }], { onConflict: "schluessel" });
  if (r.error) throw r.error;
  alt.merkeSchritt("Nummernkreise ändern", vorher.length ? alt.rueckRein("app_config", vorher, "schluessel")
    : alt.rueckWeg("app_config", { schluessel: NUMMERN_KONFIG }));
}

// ---------- Texte ----------
export const zahl = (w) => {
  const n = Number(String(w ?? "").replace(/['’\s]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
// Positionsnummern wie in Gewatec: Aufträge, Lieferscheine und Rechnungen zählen 1, 2, 3,
// Bestellungen und Fertigungsaufträge 10, 20, 30. Ein Beleg, der schon 10er-Nummern hat
// (frühere App-Belege), zählt in 10er-Schritten weiter (Patrick 4.12.2026: „warum pos 10,
// der auftrag hat nur 1 position“).
export const posSchritt = (typ, vorhandene = []) => {
  const n = vorhandene.map(zahl).filter((x) => x > 0);
  if (n.length) return n.every((x) => x % 10 === 0) ? 10 : 1;
  return typ === "bestellung" || typ === "fertigung" ? 10 : 1;
};
export const naechstePos = (typ, vorhandene = []) => {
  const n = vorhandene.map(zahl).filter((x) => x > 0);
  return (n.length ? Math.max(...n) : 0) + posSchritt(typ, n);
};
export const chf = (n) => (Math.round((Number(n) || 0) * 100) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
export const mengeText = (n) => alt.zahlText(Math.round((Number(n) || 0) * 1000) / 1000);

// Ident-Nr. des Kunden wie im Gewatec: von Hand eingetragen (kunden_nr), sonst die Gewatec-Ident-Nr.
// (gewatec.IdentNr), erst dann daten.ident. Bei rund 1'450 übernommenen Artikeln steht in daten.ident die
// Zeichnungsnummer, gedruckt wurde dann „Ident-Nr. 420.4454.00“ statt „420.4454.02“ (Testdurchlauf 13. Dezember 2026)
export function identNr(a) {
  const ad = (a && a.daten) || {};
  return String(ad.kunden_nr || (a && a.art !== "rohmaterial" && (ad.gewatec || {}).IdentNr) || ad.ident || "").trim();
}

export function artikelText(a) {
  if (!a) return "–";
  return a.nr + (a.idx ? " Ind. " + a.idx : "") + (a.bezeichnung ? " · " + a.bezeichnung : "");
}
// Suchtext für Kunden-Artikelnr. und Material eines Artikels (seit 1.1053.0, Patrick 3. Dezember 2026:
// „im artikel muss ich auch nach kunden artikel nr suchen können und auch nach dem material“, „im auftrag auch
// nach dem material“). Material wie im FA-Begleitblatt: Rohmaterial-Artikel, sonst von Hand, dazu Werkstoff-Nr.
export function artikelSuchZusatz(d, a) {
  if (!a) return "";
  const ad = a.daten || {};
  const roh = ad.rohmaterial_id ? d.artikelMap.get(ad.rohmaterial_id) : null;
  const rd = (roh && roh.daten) || {};
  return [ad.kunden_nr, ad.ident, ad.material, ad.wkst_nr, ad.werkstoff, roh && roh.nr, roh && roh.bezeichnung,
    rd.werkstoff, (rd.gewatec || {}).IdentNr].filter(Boolean).join(" ");
}
// Material eines Artikels zum Anzeigen: Rohmaterial (Bezeichnung) bzw. von Hand, dazu die Werkstoff-Nr.
// (Spalte „Material“ in Aufträgen und Artikeln, seit 1.1054.0)
export function artikelMaterial(d, a) {
  if (!a) return "";
  const ad = a.daten || {};
  const roh = ad.rohmaterial_id ? d.artikelMap.get(ad.rohmaterial_id) : null;
  const rd = (roh && roh.daten) || {};
  const teile = [(roh && (roh.bezeichnung || roh.nr)) || ad.material || ad.werkstoff || "",
    ad.wkst_nr || rd.werkstoff || (rd.gewatec || {}).IdentNr || ""].map((x) => String(x).trim()).filter(Boolean);
  return [...new Set(teile)].filter((x, i, l) => !l.some((y, j) => j !== i && y.includes(x) && y !== x)).join(" · ");
}
// Artikel mit einem bestimmten Index (Position, Bestand), nicht dem aktuellen
export function artikelIdxText(a, idx) {
  if (!a) return "–";
  return artikelText({ ...a, idx: idx == null ? a.idx : idx });
}
export function partnerText(p) { return p ? p.nr + " " + p.name : "–"; }
// Lieferdatum eines Lieferscheins (seit 1.1260.0, Patrick 16. Dezember 2026: „im gewatec hatten wir bei der
// lieferscheinerstellung ein erstellungsdatum und ein lieferdatum … lieferscheine zum voraus erstellen“).
// „datum“ bleibt das Erstellungsdatum, das Lieferdatum steht in daten.lieferdatum; ohne eigenes gilt das Datum.
export function lsLieferdatum(b) {
  return String(((b && b.daten) || {}).lieferdatum || (b && b.datum) || "").slice(0, 10);
}
// Datum aus einem Datumsfeld bereinigen: Chrome meldet beim Tippen der Jahreszahl Zwischenstände
// wie „0027-04-15“ (nur „27“ getippt). Zweistellige Jahre werden 20JJ, andere unmögliche Jahre leer.
// Anlass: Lieferplan mit „KW -99122/ 0 Stk“ auf der AB (Patrick 17. Dezember 2026)
export function terminBereinigt(iso) {
  const m = /^(\d{4})(-\d{2}-\d{2})/.exec(String(iso || ""));
  if (!m) return iso || "";
  const j = +m[1];
  if (j >= 1900) return iso;
  return j < 100 ? String(2000 + j) + m[2] : "";
}
export function datumText(iso) {
  if (!iso) return "";
  const [j, m, t] = String(iso).slice(0, 10).split("-");
  return t + "." + m + "." + j;
}
// Kalenderwoche nach ISO wie im Gewatec: „25/27“, im laufenden Jahr nur „25“
// (Wunsch Patrick 25. November 2026: im aktuellen Jahr ohne Zusatz /JJ)
function kwUndJahr(iso) {
  const t = new Date(String(iso).slice(0, 10) + "T12:00:00");
  if (isNaN(t)) return null;
  const tag = (t.getDay() + 6) % 7;
  t.setDate(t.getDate() - tag + 3);
  const jahr = t.getFullYear();
  const erster = new Date(jahr, 0, 4, 12);
  const kw = 1 + Math.round(((t - erster) / 86400000 - 3 + ((erster.getDay() + 6) % 7)) / 7);
  return { kw, jahr };
}
export function kwText(iso, heute = new Date()) {
  if (!iso) return "";
  const k = kwUndJahr(iso);
  // Jahr 0027 o. ä. (halb getipptes Datum) gäbe „KW -99122/“ (Patrick 17. Dezember 2026)
  if (!k || k.jahr < 1900) return "";
  const nr = String(k.kw).padStart(2, "0");
  return k.jahr === heute.getFullYear() ? nr : nr + "/" + String(k.jahr).slice(2);
}
// Umgekehrt: „48“ (dieses Jahr), „KW 48“, „05/27“ oder „05/2027“ → ISO-Datum
// dieser Woche, sonst "". tag: 0 = Montag (Bestellungen), 4 = Freitag (Aufträge),
// Wunsch Patrick 25. November 2026
// Eingetippt „0627“ (WWJJ ohne Schrägstrich) wird zu „06/27“, damit man in
// KW-Feldern den Schrägstrich nicht tippen muss (Wunsch Patrick 17. Dezember 2026).
// Nur genau vier Ziffern mit gültiger Woche 01–53; alles andere bleibt, wie es ist.
export function kwEingabe(text) {
  const m = /^\s*(?:(kw)\s*)?(\d{2})(\d{2})\s*$/i.exec(String(text ?? ""));
  if (!m || +m[2] < 1 || +m[2] > 53) return text;
  return (m[1] ? m[1] + " " : "") + m[2] + "/" + m[3];
}
export function kwZuDatum(text, heute = new Date(), tag = 0) {
  text = kwEingabe(text);
  const m = /^\s*(?:kw\s*)?(\d{1,2})\s*(?:[/.\-\s]\s*(\d{2}|\d{4}))?\s*$/i.exec(String(text || ""));
  if (!m) return "";
  const kw = +m[1];
  let jahr = m[2] ? +m[2] : heute.getFullYear();
  if (jahr < 100) jahr += 2000;
  if (kw < 1 || kw > 53) return "";
  // 4. Januar liegt immer in KW 1
  const vier = new Date(jahr, 0, 4, 12);
  const d = new Date(vier);
  d.setDate(vier.getDate() - ((vier.getDay() + 6) % 7) + (kw - 1) * 7);
  const iso = (x) => x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  // KW 53 gibt es nicht in jedem Jahr
  const k = kwUndJahr(iso(d));
  if (!k || k.kw !== kw || k.jahr !== jahr) return "";
  d.setDate(d.getDate() + tag);
  return iso(d);
}
// Wochentag für eine KW: Aufträge Freitag, Bestellungen Montag
export function kwTag(typ) { return typ === "auftrag" ? 4 : 0; }
export function terminText(p) {
  // Aus dem Datum gerechnet, damit „48“ nächstes Jahr wieder „48/26“ heisst
  if (p.termin_kw) return "KW " + (p.termin ? kwText(p.termin) : p.termin_kw);
  return p.termin ? datumText(p.termin) : "";
}

// Hauptadresse eines Partners für Belege und Druck. Seit 1.1038.0 sind Matchcode (p.name)
// und Name 1 (daten.adresse.name1) getrennt wie im Gewatec (Patrick 3. Dezember 2026);
// ohne Name 1 gilt weiter der Matchcode.
export function hauptAdresse(p) {
  const { name1, ...ad } = (p && p.daten && p.daten.adresse) || {};
  return { name: name1 || (p ? p.name : ""), ...ad };
}
export function adresseText(a) {
  if (!a) return "";
  return [a.name, a.zusatz, a.strasse, [a.plz, a.ort].filter(Boolean).join(" "), a.land && a.land !== "CH" ? a.land : ""]
    .filter(Boolean).join("\n");
}
export function mapsLink(a) {
  const q = [a.strasse, a.plz, a.ort, a.land].filter(Boolean).join(", ");
  return q ? "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q) : "";
}

// ---------- Lager ----------
// Bestand je Artikel (samt Index), Charge und Lagerplatz
// Pro HOCO Nr. gibt es nur einen Artikel (Patrick 25. November 2026). Der Index
// steht darum an der Position (daten.idx) und an jeder Bewegung (idx); so bleibt
// der Bestand je Index getrennt, auch wenn der Artikel einen neuen Index bekommt.
export function posIdx(d, p) {
  if (p && p.daten && p.daten.idx != null) return p.daten.idx;
  const a = p && d.artikelMap.get(p.artikel_id);
  return a ? a.idx || "" : "";
}
export function bewIdx(d, b) {
  if (b.idx != null) return b.idx;
  const a = d.artikelMap.get(b.artikel_id);
  return a ? a.idx || "" : "";
}

export function bestand(d, artikelId) {
  const je = new Map();
  d.bewegungen.forEach((b) => {
    if (artikelId && b.artikel_id !== artikelId) return;
    const idx = bewIdx(d, b);
    const k = b.artikel_id + "|" + idx + "|" + b.charge + "|" + (b.lager_id || "");
    const e = je.get(k) || { artikel_id: b.artikel_id, idx, charge: b.charge, lager_id: b.lager_id, menge: 0 };
    e.menge += Number(b.menge) || 0;
    je.set(k, e);
  });
  return [...je.values()].filter((e) => Math.abs(e.menge) > 1e-9);
}

export async function buchen(zeile) {
  try { return await einfuegen("erp_bewegungen", zeile); }
  catch (e) {
    // Ohne sql/erp-artikel-je-hoco.sql kennt die Datenbank die Spalte idx noch nicht
    if ("idx" in zeile && /idx/.test(String(e && e.message))) { const { idx, ...ohne } = zeile; return einfuegen("erp_bewegungen", ohne); }
    throw e;
  }
}

// Wie viel einer Position schon gebucht ist (Lieferung, Wareneingang, Fertigmeldung)
export function gebucht(d, positionId, art) {
  const erp = d.bewegungen.filter((b) => b.position_id === positionId && (!art || b.art === art))
    .reduce((s, b) => s + Math.abs(Number(b.menge) || 0), 0);
  // Fertigmeldungen aus dem Gewatec zählen mit (Patrick 9. Dezember 2026: „was über die FAs schon gebucht
  // wurde“); sie stehen nur an der Position, am Bestand ändern sie nichts (der kommt über den Lagerabgleich)
  if (art && art !== "fertig") return erp;
  return erp + gwFertig(d, positionId).reduce((s, g) => s + (Number(g.menge) || 0), 0);
}

// Fertigmeldungen einer FA-Position aus dem Gewatec (daten.fertig_gw: gw, am, menge, lager, idx, charge, wer;
// geschrieben von gewatec_fa_buchungen(), sql/gewatec-fa-buchungen.sql)
export function gwFertig(d, positionId) {
  const p = d.posMap ? d.posMap.get(positionId) : (d.positionen || []).find((x) => x.id === positionId);
  const l = p && p.daten && p.daten.fertig_gw;
  return Array.isArray(l) ? l : [];
}

// Positionen, die auf eine andere zeigen (Lieferscheinpositionen eines Auftrags …)
export function folgePositionen(d, positionId, typ) {
  return d.positionen.filter((p) => p.bezug_id === positionId && (!typ || (d.belegMap.get(p.beleg_id) || {}).typ === typ));
}

// Auftragsposition einer Lieferschein-Position: über bezug_id, bei aus dem Gewatec übernommenen
// Lieferscheinen zu einem noch offenen Auftrag über daten.auftrag_offen (dort bewusst ohne bezug_id, damit
// die offene Menge nicht doppelt sinkt). Ohne das fehlten Auftragsbestätigung und „Ihre Bestellung“ auf den
// Gewatec-Lieferscheinen (seit 1.1206.0, Patrick 13. Dezember 2026: „warum haben die lieferscheine aus gewatec
// keine bestellnummer, auftragsnummer etc.?“)
export function auftragsPosVon(d, p) {
  if (!p) return null;
  const pd = p.daten || {};
  return (p.bezug_id && d.posMap.get(p.bezug_id)) || (pd.auftrag_offen && d.posMap.get(pd.auftrag_offen)) || null;
}
// Lieferschein-Positionen zu einer Auftragsposition, auch die über daten.auftrag_offen verknüpften
export function lsPositionenZu(d, apId) {
  return d.positionen.filter((p) => (p.bezug_id === apId || (p.daten || {}).auftrag_offen === apId)
    && (d.belegMap.get(p.beleg_id) || {}).typ === "lieferschein");
}

// Lieferungen einer Gewatec-Auftragsposition aus dem Gewatec (daten.lieferungen_gw: nr, pos, datum, menge,
// seit 1.1070.0; Patrick 4. Dezember 2026: „es müssen alle daten drin sein inkl. lieferungen“), ohne die,
// die schon als verknüpfte Lieferschein-Position im HOFER-ERP stehen (gleiche Lieferschein-Nr. und Position)
export function gwLieferungen(d, p, erp) {
  const gw = ((p && p.daten) || {}).lieferungen_gw || [];
  if (!gw.length) return [];
  const schon = new Set((erp || (p.id ? folgePositionen(d, p.id, "lieferschein") : []))
    .map((x) => ((d.belegMap.get(x.beleg_id) || {}).nr || "") + "/" + Number(x.pos)));
  return gw.filter((g) => !schon.has((g.nr || "") + "/" + Number(g.pos)));
}
export const gwGeliefert = (d, p, erp) => gwLieferungen(d, p, erp).reduce((s, g) => s + zahl(g.menge), 0);
// Eingegangen bei einer Bestellposition: Wareneingänge im HOFER-ERP und dazu die aus dem Gewatec
// (daten.lieferungen_gw: nr = Lieferschein des Lieferanten, datum, menge, gw = Lagerbewegung; seit 1.1220.0,
// Patrick 13. Dezember 2026 zu 2021005184: „warum sind hier keine lieferungen eingetragen?“)
export const eingegangen = (d, p) => (p && p.id ? gebucht(d, p.id, "eingang") : 0) + gwGeliefert(d, p, []) + rmGeliefert(p);
// Rohmaterial-Eingänge ohne Lagerbuchung (daten.eingaenge_rm: k, datum, menge, ls, von, am; seit 1.1221.0,
// Patrick 13. Dezember 2026: Knopf in der Planwand und in der Bestellung, sql/rohmaterial-eingang.sql)
export const rmEingaenge = (p) => { const l = ((p && p.daten) || {}).eingaenge_rm; return Array.isArray(l) ? l : []; };
// Wareneingang ZA extern „Direkt zum nächsten ZA“ (seit 1.1266.0, Patrick 16. Dezember 2026: „es kann aber sein,
// dass zwischen 2 externen arbeitsgängen nicht eingelagert wird … muss kein lagerplatz angewählt werden und es wird
// keine lagerbuchung gemacht“): keine Lagerart im Lager, sondern nur eine Wahl im Wareneingang. Der Eingang hängt
// wie beim Rohmaterial ohne Lagerbuchung an der Bestellposition (daten.eingaenge_rm mit direkt: true) und zählt so
// bei eingegangen/offen und im Lieferplan mit, ohne den Bestand zu ändern.
export const DIREKT_ZA = { code: "DIREKT", text: "Direkt zum nächsten ZA" };
export const rmGeliefert = (p) => rmEingaenge(p).reduce((s, e) => s + zahl(e.menge), 0);
// Bestellposition mit Unterlieferung abgeschlossen (seit 1.1270.0, Patrick 16. Dezember 2026: „wenn die menge
// kleiner ist als die sollmenge, soll gefragt werden was mit dem rest ist … teillieferung … oder abschliessen, dann
// wird mit unterlieferung abgeschlossen“): daten.erledigt_unter = { am, von }. Gilt überall wie erledigt_gewatec:
// nichts mehr offen. Eigener Vermerk, weil der Gewatec-Abgleich erledigt_gewatec neu schreibt.
export const posUnter = (p) => !!(((p && p.daten) || {}).erledigt_unter);
export const posErledigt = (p) => !!(((p && p.daten) || {}).erledigt_gewatec) || posUnter(p);
// Ist die Position eine Bestellposition?
export const istBestellPos = (d, p) => !!(p && p.beleg_id && (d.belegMap.get(p.beleg_id) || {}).typ === "bestellung");

// ---------- Preise mit Preiseinheit und Preisliste ----------
// Ein Preis gilt pro 1, 100 oder 1000 Stk (Wunsch Patrick 21. November 2026).
// Am Artikel steht die Preisliste in daten.preisliste = { pe, waehrung,
// kalkulation_id, kalkulation_nr, uebernommen_am, von_hand, staffeln: [{ab, preis}] },
// an der Position die Preiseinheit in daten.pe (fehlt = 1, wie bisher).
export const PE_AUSWAHL = [["1", "pro Stk"], ["100", "pro 100 Stk"], ["1000", "pro 1'000 Stk"]];
export function peZahl(x) {
  const n = Math.round(Number(x) || 1);
  return n === 100 || n === 1000 ? n : 1;
}
export function peKurz(pe) {
  const n = peZahl(pe);
  return n === 1 ? "/Stk" : n === 100 ? "/100" : "/1'000";
}
export function posPe(p) { return peZahl(p && p.daten && p.daten.pe); }
// Betrag einer Position: Menge × Preis / Preiseinheit, oder pauschal der
// Preis; dazu Teuerungszuschlag TZ %, Rabatt % und Porto wie in der
// Gewatec-Auftragsposition (seit 1.686.0). Fehlt etwas, zählt es nicht.
export function posBetrag(p) {
  const pd = (p && p.daten) || {};
  const grund = pd.pauschal ? zahl(p.preis) : zahl(p.menge) * zahl(p.preis) / posPe(p);
  return grund * (1 + zahl(pd.tz) / 100) * (1 - zahl(pd.rabatt) / 100) + zahl(pd.porto);
}
// ---------- Unterpositionen im Auftrag (seit 1.1130.0) ----------
// Wie im Gewatec hängen an einer Auftragsposition Unterpositionen, z. B. einmalige
// Werkzeugkosten (Wunsch Patrick 9. Dezember 2026: „werden beim beliefern von mehreren
// fälligkeiten pro auftragsposition nur einmal verrechnet“). Sie stehen in
// daten.unterpos [{nr, text, menge, preis, pe, rabatt, art, berechnet, gw}]:
// art „einmalig“ kommt mit der ersten Rechnung, „einheit“ mit jeder Lieferung je Stück.
export const UP_ARTEN = [["einmalig", "einmalig"], ["einheit", "pro gelieferte Einheit"]];
export const unterpos = (p) => ((p && p.daten && p.daten.unterpos) || []).filter((u) => u && typeof u === "object");
export const upSchluessel = (u) => (u.gw ? "gw" + u.gw : "n" + (u.nr ?? ""));
// Betrag einer Unterposition; bei „pro gelieferte Einheit“ für die gegebene Stückzahl
export function upBetrag(u, stueck) {
  const m = u.art === "einheit" ? zahl(stueck) * (zahl(u.menge) || 1) : zahl(u.menge ?? 1);
  return m * zahl(u.preis) / (peZahl(u.pe) || 1) * (1 - zahl(u.rabatt) / 100);
}
// Schon verrechnet? Im Gewatec (berechnet) oder auf einer Rechnung im HOFER-ERP, die nicht storniert ist
export function upVerrechnet(d, auf, u) {
  if (u.berechnet) return "Gewatec";
  const k = upSchluessel(u);
  for (const b of d.belege) {
    if (b.typ !== "rechnung" || b.status === "storniert") continue;
    if ((d.posJe.get(b.id) || []).some((x) => x.daten && x.daten.up && x.daten.up.auf === auf.id && x.daten.up.k === k)) return b.nr;
  }
  return "";
}
// Rechnungspositionen der Unterpositionen zu einer gelieferten Auftragsposition.
// „schon“ (Set) verhindert, dass dieselbe einmalige in einem Durchgang doppelt kommt.
export function upRechnungZeilen(d, auf, stueck, schon) {
  if (!auf) return [];
  const raus = [];
  for (const u of unterpos(auf)) {
    const k = auf.id + ":" + upSchluessel(u);
    if (u.art !== "einheit") {
      if (schon.has(k) || upVerrechnet(d, auf, u)) continue;
      schon.add(k);
    }
    raus.push({ text: (u.text || "Unterposition") + (u.art === "einheit" ? "" : " (einmalig)"),
      menge: u.art === "einheit" ? zahl(stueck) * (zahl(u.menge) || 1) : zahl(u.menge ?? 1),
      einheit: "Stk", preis: u.preis == null || u.preis === "" ? null : zahl(u.preis),
      daten: { pe: peZahl(u.pe) || 1, ...(zahl(u.rabatt) ? { rabatt: zahl(u.rabatt) } : {}), up: { auf: auf.id, k: upSchluessel(u) } } });
  }
  return raus;
}
export function preisliste(a) {
  const pl = a && a.daten && a.daten.preisliste;
  const staffeln = ((pl && pl.staffeln) || []).filter((x) => x && String(x.preis ?? "").trim() !== "")
    .map((x) => ({ ab: zahl(x.ab), preis: zahl(x.preis), ...(zahl(x.werkz) > 0 ? { werkz: zahl(x.werkz) } : {}) })).sort((x, y) => x.ab - y.ab);
  return { ...(pl || {}), pe: peZahl(pl ? pl.pe : 1), staffeln };
}
// Preis für eine Menge: grösste Staffel „ab“ bis zur Menge, darunter die
// kleinste. Ohne Preisliste der Preis am Artikel (pro Stk).
export function preisFuerMenge(a, menge) {
  if (!a) return null;
  const pl = preisliste(a);
  if (pl.staffeln.length) {
    const m = zahl(menge);
    let st = pl.staffeln[0];
    for (const x of pl.staffeln) if (x.ab <= m) st = x;
    // werkz: einmalige Werkzeugkosten aus der Kalkulation (separat im Angebot, seit 1.1144.0)
    return { preis: st.preis, pe: pl.pe, ab: st.ab, werkz: st.werkz || 0 };
  }
  return a.preis != null ? { preis: Number(a.preis), pe: 1, ab: 0 } : null;
}

// Verpackung und Porto der Lieferscheine, aus denen eine Rechnung
// entstand (seit 1.935.0, wie im Gewatec „Summe Porto u. Verpackung“).
// Jeder Lieferschein zählt einmal, auch wenn er mehrere Positionen hat.
export function belegNebenkosten(d, beleg) {
  if (!beleg || (beleg.typ !== "rechnung" && beleg.typ !== "gutschrift" && beleg.typ !== "proforma")) return 0;
  const betrag = (v) => { const m = /-?\d[\d']*(?:[.,]\d+)?/.exec(String(v ?? "")); return m ? Number(m[0].replace(/'/g, "").replace(",", ".")) || 0 : 0; };
  const ls = new Map();
  (d.posJe.get(beleg.id) || []).forEach((p) => {
    const lp = p.bezug_id && d.posMap && d.posMap.get(p.bezug_id);
    const l = lp && d.belegMap.get(lp.beleg_id);
    if (l && l.typ === "lieferschein") ls.set(l.id, l);
  });
  let summe = 0;
  ls.forEach((l) => { summe += betrag((l.daten || {}).verp_kosten) + betrag((l.daten || {}).porto); });
  // Aus dem Gewatec übernommene Rechnungen: Porto und Verpackung stehen im Rechnungskopf
  // (gefunden beim Abgleich der Umsatzentwicklung, 28. November 2026: Januar 1'100 CHF zu wenig)
  const g = (beleg.daten || {}).gewatec;
  if (!summe && g) summe = betrag(g.hausporto) + betrag(g.hausverpackung);
  return Math.round(summe * 100) / 100;
}

export function belegSumme(d, beleg) {
  const pos = d.posJe.get(beleg.id) || [];
  // Im Auftrag zählen die Unterpositionen mit (einmalige ganz, „pro Einheit“ für die Auftragsmenge)
  const waren = pos.reduce((s, p) => s + posBetrag(p)
    + (beleg.typ === "auftrag" ? unterpos(p).reduce((t, u) => t + upBetrag(u, p.menge), 0) : 0), 0);
  const neben = belegNebenkosten(d, beleg);
  const netto = waren + neben;
  const satz = beleg.daten && beleg.daten.mwst != null && beleg.daten.mwst !== "" ? zahl(beleg.daten.mwst) : MWST;
  const steuer = Math.round(netto * satz) / 100;
  return { netto, satz, steuer, brutto: netto + steuer, waren, neben };
}

// ---------- Rückverfolgung ----------
// Zu einer Charge: woher sie kam (Wareneingang mit Lieferant oder
// Fertigungsauftrag mit verbrauchtem Material) und wohin sie ging.
export function chargeVerfolgen(d, charge, artikelId) {
  const bew = d.bewegungen.filter((b) => b.charge === charge && (!artikelId || b.artikel_id === artikelId))
    .sort((a, b) => String(a.am).localeCompare(String(b.am)));
  const herkunft = bew.filter((b) => b.menge > 0 && b.art !== "korrektur" && b.art !== "umbuchung");
  const verwendung = bew.filter((b) => b.menge < 0);
  // Material des Fertigungsauftrags, aus dem die Charge stammt
  const material = [];
  herkunft.forEach((h) => {
    const beleg = d.belegMap.get(h.beleg_id);
    if (beleg && beleg.typ === "fertigung") {
      d.bewegungen.filter((b) => b.beleg_id === beleg.id && b.art === "entnahme").forEach((m) => material.push(m));
    }
  });
  return { bewegungen: bew, herkunft, verwendung, material };
}

// Fibu-Export: siehe src/daten/fibuTaf.js (TAF für Infoniqa, seit 1.1032.0)

// Alle offenen HOFER-ERP bei allen Benutzern Bescheid geben, dass sich Belege geändert haben
// (seit 1.1251.1, Patrick 15. Dezember 2026: „warum sehe ich den fa hier nicht“ und „sobald ein fa
// angelegt wird, muss bei allen benutzern das aktualisieren angestossen werden“). Das ERP lädt seine
// Daten nur beim Öffnen; ein FA aus der Planwand fehlte darum in der Fertigungsliste, bis man das
// ERP neu lud. Über den Realtime-Kanal „hofer-erp“ (Broadcast, braucht kein SQL) erreicht die
// Meldung alle Geräte; BroadcastChannel und ein Fenster-Ereignis decken dasselbe Gerät ab, auch
// wenn die Liveverbindung gerade fehlt.
const ERP_KANAL = "hofer-erp-geaendert";
let rtKanal = null, rtBereit = null;
function rtVerbinden() {
  if (rtBereit) return rtBereit;
  rtBereit = new Promise((fertig) => {
    try {
      if (!alt.db || typeof alt.db.channel !== "function") return fertig(null);
      rtKanal = alt.db.channel("hofer-erp", { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "geaendert" }, () => {
          try { window.dispatchEvent(new CustomEvent(ERP_KANAL, { detail: "fern" })); } catch (_) { /* egal */ }
        })
        .subscribe((st) => { if (st === "SUBSCRIBED") fertig(rtKanal); else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT") fertig(null); });
      setTimeout(() => fertig(null), 8000);
    } catch (_) { fertig(null); }
  });
  return rtBereit;
}
// auchHier = false: das eigene ERP lädt schon selbst nach (Knöpfe im ERP)
export function erpGeaendert(was, auchHier = true) {
  const n = { was: was || "" };
  try { const k = new BroadcastChannel(ERP_KANAL); k.postMessage(n); k.close(); } catch (_) { /* altes Gerät */ }
  // Auch im selben Fenster (BroadcastChannel meldet nicht an sich selbst)
  if (auchHier) { try { window.dispatchEvent(new CustomEvent(ERP_KANAL, { detail: n.was })); } catch (_) { /* egal */ } }
  rtVerbinden().then((k) => { try { if (k) k.send({ type: "broadcast", event: "geaendert", payload: n }); } catch (_) { /* die anderen holen es beim nächsten Laden */ } });
}
export function erpGeaendertHoeren(f) {
  let k = null;
  try { k = new BroadcastChannel(ERP_KANAL); k.onmessage = () => f(); } catch (_) { k = null; }
  window.addEventListener(ERP_KANAL, f);
  rtVerbinden();
  return () => { try { if (k) k.close(); } catch (_) { /* egal */ } window.removeEventListener(ERP_KANAL, f); };
}
