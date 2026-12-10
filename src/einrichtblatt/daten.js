// =================================================================
//  EINRICHTBLATT IN DER APP: Daten
//  Ein Blatt je HOCO Nr. und Maschinentyp in einrichtblatt_app
//  (sql/einrichtblatt-app.sql). Was zur HOCO Nr. gehört (Artikel-
//  Bezeichnung, Zeichnungs-Nr., Index, Material, Waschgebinde) steht in
//  den Stammdaten hoco_parts, Stückzeit und Stück am Abend je Typ in
//  hoco_type_data, der Rest am Blatt (Wunsch Patrick, 12. und
//  23. Oktober 2026: „alles was zu Stammdaten kann, wird zu Stammdaten
//  hinzugefügt, der Rest ist typspezifisch“). Ausgefüllt wird alles
//  direkt im Blatt.
// =================================================================
import { alt } from "../bruecke.jsx";
import { excelRoh, blattAusExcel } from "./excelEinlesen.js";
import { eigeneBilderSetzen } from "./bilder.js";
import { sinnbildFuerBild } from "./sinnbilder.js";
import { platzName } from "./vorlagen.js";
import { besterVorschlag } from "../daten/werkzeugLernen.js";

export const TABELLE = "einrichtblatt_app";

// Die Felder eines Platzes, in dieser Reihenfolge auf dem Blatt
export const PLATZ_FELDER = ["standzeit", "taetigkeit", "mass", "hersteller", "werkzeug"];
// Ein Platz ist in Gebrauch, sobald auf ihm etwas steht (Farbe im Blatt,
// Auswahl beim Werkzeugwechsel)
export const platzInGebrauch = (p) => !!p && ["taetigkeit", "mass", "werkzeug", "hersteller", "standzeit", "hd", "geo"].some((k) => p[k]);
// Die Artikel-Bezeichnung ist wieder dabei (Patrick, 23. Oktober 2026:
// „die Infos bez. Prg. Nr., Art. Bez. und so … normal ausfüllen“)
export const STAMM_FELDER = [
  ["bezeichnung", "Artikel-Bezeichnung"],
  ["zeichnungs_nr", "Zeichnungs-Nr."],
  ["material", "Material"],
  ["material_groesse", "Material-Mass"],
  ["index_nr", "Index"],
  ["waschgebinde", "Waschgebinde"],
];
// Wie in der Auswahl im bisherigen Excel (Tabelle2)
export const WASCHGEBINDE = ["Typ 1 fein", "Typ 1 mittel", "Typ 1 grob", "Typ 2 fein", "Typ 2 mittel",
  "Typ 2 grob", "Typ 3 fein", "Typ 3 mittel", "Typ 3 grob", "Typ 4 fein", "Typ 4 grob", "direkt in Renfer"];

// Fehlt die Tabelle noch (SQL nicht ausgeführt), ist das kein Fehler:
// dann gibt es eben noch keine Blätter in der App.
// Früher passte hier jede Meldung, in der „einrichtblatt_app“ vorkam, also
// auch „keine Berechtigung“ oder doppelte Schlüssel: dann hiess es fälschlich,
// die Tabelle fehle (Patrick, 10. Dezember 2026). Jetzt nur noch, wenn die
// Tabelle wirklich fehlt.
export const tabelleFehlt = (f) => !!f && (f.code === "42P01" || f.code === "PGRST205"
  || /relation .*einrichtblatt_app.* does not exist|could not find the table .*einrichtblatt_app/i.test(String(f.message || f)));

// Verständlicher Text für einen Speicherfehler, mit der echten Meldung dahinter
function speicherFehler(f) {
  const t = String((f && (f.message || f.details)) || f || "");
  if ((f && f.code === "42501") || /row-level security|permission denied/i.test(t))
    return new Error("Keine Berechtigung zum Speichern. Bitte einmal ab- und wieder anmelden. (" + t + ")");
  if (/JWT expired|jwt/i.test(t)) return new Error("Anmeldung abgelaufen. Bitte neu anmelden. (" + t + ")");
  return new Error("Einrichtblatt speichern ging nicht: " + t);
}

// Ein Platz braucht noch eine Hand: Werkzeug ohne Artikel, oder der
// Artikel kommt nur vom Einlesen und ist nicht bestätigt (rot umrandet)
export function werkzeugOffen(p) {
  return !!(p && p.werkzeug && (!p.article_id || p.ungeprueft));
}

// Beenden nur ohne rote Werkzeuge im Einrichtblatt der App (seit 1.400.0,
// Wunsch Patrick 5. November 2026). Gilt für das Blatt von HOCO Nr. und
// Typ der Maschine; ohne Blatt in der App hält nichts auf. Externe dürfen
// das Blatt nicht bearbeiten, darum hält es sie nicht auf.
export async function roteWerkzeugeVorDemBeenden(j) {
  if (!j || !j.job_number || !j.machine_id || alt.istExtern()) return;
  const m = await alt.db.from("machines").select("type_id").eq("id", j.machine_id).limit(1);
  const typId = (((m && m.data) || [])[0] || {}).type_id;
  if (!typId) return;
  const blatt = await blattSuchen(j.job_number, typId);
  if (!blatt) return;
  const rot = Object.entries(blatt.plaetze || {}).filter(([, p]) => werkzeugOffen(p)).map(([nr, p]) => (p && p.tnr) || platzName(nr) || "ein Feld ohne T-Nr.");
  if (!rot.length) return;
  throw new Error(j.job_number + " lässt sich noch nicht beenden: im Einrichtblatt "
    + (rot.length === 1 ? "ist " + rot[0] + " noch rot" : "sind " + rot.join(", ") + " noch rot")
    + ". Zuerst im Einrichtblatt antippen und das Werkzeug auswählen.");
}

export async function blattSuchen(hocoNr, typId) {
  if (!hocoNr || !typId) return null;
  try {
    const r = await alt.db.from(TABELLE).select("*").eq("hoco_nr", hocoNr).eq("type_id", typId).limit(1);
    if (r.error) return null;
    return (r.data || [])[0] || null;
  } catch (f) { return null; }
}

// Alles, was das Blatt zum Zeichnen braucht
export async function blattLaden(hocoNr, typId) {
  const db = alt.db;
  const [blatt, typen, paths, teil, typDaten, artikelBilder] = await Promise.all([
    blattSuchen(hocoNr, typId),
    alt.ladeTypen(),
    alt.ladeTypAufbau(typId),
    db.from("hoco_parts").select("*").eq("hoco_nr", hocoNr).limit(1).then((r) => (r.data || [])[0] || null),
    db.from("hoco_type_data").select("*").eq("hoco_nr", hocoNr).eq("type_id", typId).limit(1)
      .then((r) => (r.data || [])[0] || null),
    artikelBilderLaden(),
    eigeneBilderLaden(),
  ]);
  const typ = (typen || []).find((t) => t.id === typId) || { id: typId, name: "" };
  // blatt_aufbau holt die gemerkte Typenliste nicht unbedingt mit
  if (typ.blatt_aufbau === undefined) {
    try {
      const r = await db.from("machine_types").select("blatt_aufbau").eq("id", typId).limit(1);
      if (!r.error) typ.blatt_aufbau = ((r.data || [])[0] || {}).blatt_aufbau || null;
    } catch (f) { /* ohne Aufbau ordnet die App selbst */ }
  }
  if (blatt) await Promise.all([bezeichnungenNachholen(blatt.plaetze), geoSeiteEinsetzen(blatt, typ)]);
  return { blatt, typ, paths: paths || [], teil: teil || { hoco_nr: hocoNr }, typDaten: typDaten || {}, artikelBilder };
}

// ---------------- GEO-OFFSET aus der NC-Datei ----------------
// Bei SW-Typen kommt das Geometrie-Programm (4234 zur Prg.-Nr. 234) als
// Seite 2 „GEO-OFFSET“ ins Blatt, unformatiert als Text (Wunsch Patrick
// 30. Oktober 2026: „ohne Formatieren, einfach so als Text, weil wir es
// dann auch so machen werden in Zukunft“). Den Text legt nc-geo.ps1 aus
// dem Ordner NC-Programme des Typs in die Tabelle nc_geo. Eingesetzt wird
// beim Laden, gespeichert erst, wenn jemand das Blatt speichert. Die
// Seite trägt `nc`, solange sie von der Datei kommt; eine neuere Datei
// ersetzt sie dann. Wer sie von Hand ändert, nimmt `nc` weg, dann bleibt
// sie, wie sie ist, ebenso eine von Hand angelegte Seite „GEO-OFFSET“.
export const GEO_SEITE = "GEO-OFFSET";
const istSwTyp = (t) => /^\s*sw/i.test((t && t.name) || "");

export function geoNummer(blatt) {
  const m = String((blatt && blatt.geometrie) || "").match(/(^|\D)(4\d{3})(?!\d)/);
  if (m) return m[2];
  const nr = prgNummern(blatt).split(",")[0].trim();
  return /^\d{3}$/.test(nr) ? "4" + nr : null;
}

// Zeile für Zeile, sonst nichts; lange Programme etwas kleiner, damit
// sie auf die A4-Seite passen
export function geoHtml(text) {
  const zeilen = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const pt = zeilen.length > 110 ? 6 : zeilen.length > 85 ? 7 : zeilen.length > 65 ? 8 : zeilen.length > 50 ? 9 : 0;
  return "<h2>" + GEO_SEITE + "</h2><p" + (pt ? ' style="font-size: ' + pt + 'pt"' : "") + ">"
    + zeilen.map((z) => alt.esc(z)).join("<br>") + "</p>";
}

export async function geoSeiteEinsetzen(blatt, typ) {
  if (!blatt || !istSwTyp(typ)) return;
  const nr = geoNummer(blatt);
  if (!nr) return;
  try {
    const r = await alt.db.from("nc_geo").select("nr, datei, inhalt, geaendert").eq("type_id", typ.id).eq("nr", nr).limit(1);
    if (r.error) return;
    const g = (r.data || [])[0];
    const seiten = Array.isArray(blatt.seiten) ? blatt.seiten.slice() : [];
    const i = seiten.findIndex((x) => x && String(x.name || "").replace(/[\s-]/g, "").toUpperCase() === "GEOOFFSET");
    if (!g || !String(g.inhalt || "").trim()) {
      // Von selbst eingesetzt, aber für eine andere Nummer (etwa von einem
      // übernommenen Blatt, Patrick 9. November 2026: 10789-0131 zeigte
      // 4262 statt 4333): weg damit, bis die richtige Datei im Ordner liegt
      if (i !== -1 && seiten[i].nc && seiten[i].nc.nr && seiten[i].nc.nr !== nr) {
        seiten.splice(i, 1);
        blatt.seiten = seiten;
      }
      return;
    }
    const neu = { name: GEO_SEITE, quer: false, html: geoHtml(g.inhalt), nc: { nr, datei: g.datei || null, geaendert: g.geaendert || null } };
    if (i === -1) seiten.unshift(neu);
    else if (seiten[i].nc && seiten[i].html !== neu.html) seiten[i] = Object.assign({}, seiten[i], { html: neu.html, nc: neu.nc });
    else return;
    blatt.seiten = seiten;
  } catch (f) { /* ohne Tabelle oder Netz: Blatt wie gespeichert */ }
}

// Text, der im Blatt hinter der Artikel-Nr. steht: nur die Beschreibung
// des Artikels, die Bezeichnung braucht es dort nicht (Wunsch Patrick,
// 26. Oktober 2026; 1.206.0 Bezeichnung und Beschreibung)
export const artikelBezeichnung = (a) => String((a && a.description) || "").trim();

// Plätze mit hinterlegtem Artikel holen Artikel-Nr., Lieferant und den
// Text hinter der Artikel-Nr. zum Zeichnen immer frisch aus dem Artikel,
// damit ein umbenannter Artikel in jedem Blatt gleich neu heisst (Wunsch
// Patrick, 30. Oktober 2026: „wenn ein Art. neu heisst, soll es von der
// Datenbank übernehmen“). Gespeichert schreibt das die Datenbank selbst
// beim Ändern des Artikels (sql/einrichtblatt-artikel-nachziehen.sql),
// hier zählt es auch ohne das SQL. Selbst zugeordnete (ungeprüfte) Plätze
// zieht nur die Datenbank nach, und nur, wo genau die Artikel-Nr. steht,
// damit ein anderer Text aus dem Excel für die Suche beim Prüfen bleibt.
async function bezeichnungenNachholen(plaetze) {
  const offen = Object.values(plaetze || {}).filter((p) => p && p.article_id && !p.ungeprueft);
  if (!offen.length) return;
  try {
    const ids = [...new Set(offen.map((p) => p.article_id))];
    // Mit „spezial“: Spezialwerkzeuge bekommen im Blatt einen Stern beim
    // Lieferanten (seit 1.272.0); kennt die Datenbank die Spalte nicht, ohne
    let r = await alt.db.from("articles").select("id, article_number, name, description, supplier_id, spezial").in("id", ids);
    if (r.error) r = await alt.db.from("articles").select("id, article_number, name, description, supplier_id").in("id", ids);
    if (r.error) return;
    const artikel = {};
    (r.data || []).forEach((a) => { artikel[a.id] = a; });
    const liefIds = [...new Set((r.data || []).map((a) => a.supplier_id).filter(Boolean))];
    let lieferant = null;
    if (liefIds.length) {
      try {
        const l = await alt.db.from("suppliers").select("id, name").in("id", liefIds);
        if (!l.error) { lieferant = {}; (l.data || []).forEach((x) => { lieferant[x.id] = x.name || ""; }); }
      } catch (f) { /* dann bleibt der gespeicherte Lieferant */ }
    }
    offen.forEach((p) => {
      const a = artikel[p.article_id];
      if (!a) return;
      // wie beim Wählen im Platz (nehmen in Blatt.jsx)
      const nr = a.article_number || a.name || "";
      if (nr) p.werkzeug = nr;
      const bez = artikelBezeichnung(a);
      if (bez) p.bezeichnung = bez; else delete p.bezeichnung;
      // ohne Lieferant am Artikel bleibt der Hersteller, der im Blatt steht
      if (lieferant && lieferant[a.supplier_id]) p.hersteller = lieferant[a.supplier_id];
      if (a.spezial) p.spezial = true; else delete p.spezial;
    });
  } catch (f) { /* dann nur das Gespeicherte */ }
}

// Programm-Nr.: die letzten drei Ziffern der Programme im Werkzeug-
// protokoll (Patrick, 15. Oktober 2026: SW 1236, 2236, 3236 für die Paths
// und 4236 für die Geometriedaten, andere 0236 und 1236, Prg.-Nr. 236).
// Jeder Typ zählt eigen, mit der HOCO Nr. hat sie nichts zu tun. Selten
// hat eine HOCO Nr. auf demselben Typ zwei, dann stehen beide da.
// Gespeichert unter programme.nr; fehlt sie, kommt sie aus den Programmen.
export function prgNummern(blatt) {
  const pr = (blatt && blatt.programme) || {};
  if (pr.nr) return String(pr.nr);
  const quellen = Object.entries(pr).filter(([k]) => k !== "nr").map(([, v]) => v)
    .concat(blatt && blatt.geometrie ? [blatt.geometrie] : []);
  const nummern = [];
  quellen.forEach((v) => (String(v || "").match(/\d{3,}/g) || []).forEach((z) => {
    const n = z.slice(-3);
    if (nummern.indexOf(n) === -1) nummern.push(n);
  }));
  return nummern.join(", ");
}

// Ein leeres Blatt für die HOCO Nr. auf diesem Typ
export function leeresBlatt(hocoNr, typId) {
  return { hoco_nr: hocoNr, type_id: typId, programme: {}, geometrie: null, maschine_nr: null,
    bemerkung: null, plaetze: {}, kopf: {}, seiten: [], excel_url: null, gut_am: null };
}

// kopf: was nur auf diesem Blatt steht (N1000, Festanschlag …);
// seiten: weitere Seiten wie Geo Offset (sql/einrichtblatt-seiten.sql)
const SPALTEN = ["programme", "geometrie", "maschine_nr", "bemerkung", "plaetze", "kopf", "seiten", "excel_url", "gut_am", "gut_von"];

// Speichern mit Rückgängig. Gibt die gespeicherte Zeile zurück.
export async function blattSpeichern(blatt, text) {
  const db = alt.db;
  const vorher = await alt.rueckSichern(TABELLE, { hoco_nr: blatt.hoco_nr, type_id: blatt.type_id });
  const daten = { hoco_nr: blatt.hoco_nr, type_id: blatt.type_id };
  SPALTEN.forEach((s) => { if (blatt[s] !== undefined) daten[s] = blatt[s]; });
  const r = await db.from(TABELLE).upsert([daten], { onConflict: "hoco_nr,type_id" }).select();
  if (r.error) {
    if (tabelleFehlt(r.error)) throw new Error("Die Datenbank kennt das Einrichtblatt in der App noch nicht (sql/einrichtblatt-app.sql).");
    throw speicherFehler(r.error);
  }
  const neu = (r.data || [])[0] || daten;
  const alt0 = vorher[0];
  if (text) {
    alt.merkeSchritt(text, alt0
      ? alt.rueckSetz(TABELLE, Object.fromEntries(SPALTEN.map((s) => [s, alt0[s] === undefined ? null : alt0[s]])),
          { hoco_nr: blatt.hoco_nr, type_id: blatt.type_id })
      : alt.rueckWeg(TABELLE, { hoco_nr: blatt.hoco_nr, type_id: blatt.type_id }));
  }
  return neu;
}

// Freie Bilder auf dem Blatt (seit 1.280.0, Wunsch Patrick 30. Oktober
// 2026: „Bilder einfügen und frei überall hin schieben, gleich
// abspeichern“). Sie liegen in kopf.bilder als [{ id, url, x, y, w }],
// Lage und Breite in Prozent der Seite, damit sie am Bildschirm, im
// Druck und im PDF an derselben Stelle stehen. Gespeichert wird nur
// kopf, und zwar sofort, mit Rückgängig; der Rest des Blatts bleibt.
export async function freieBilderSpeichern(hocoNr, typId, bilder) {
  const wo = { hoco_nr: hocoNr, type_id: typId };
  const vorher = await alt.rueckSichern(TABELLE, wo);
  if (!vorher.length) throw new Error("Das Blatt ist noch nicht gespeichert.");
  const kopfAlt = vorher[0].kopf || {};
  const kopf = Object.assign({}, kopfAlt, { bilder });
  if (!bilder.length) delete kopf.bilder;
  const r = await alt.db.from(TABELLE).update({ kopf }).eq("hoco_nr", hocoNr).eq("type_id", typId);
  if (r.error) throw r.error;
  alt.merkeSchritt("Bild auf Einrichtblatt " + hocoNr, alt.rueckSetz(TABELLE, { kopf: kopfAlt }, wo));
  return kopf;
}

// Ein Bild für das Blatt hochladen, verkleinert auf höchstens 1600
// Pixel; Fotos als JPG, PNG bleibt PNG (freigestellt bleibt freigestellt)
export async function freiesBildHochladen(datei, ordner = "einrichtblatt/frei") {
  let blob = datei;
  const png = /png|gif|webp|svg/i.test(datei.type || "");
  try {
    const bild = await createImageBitmap(datei);
    const f = Math.min(1, 1600 / Math.max(bild.width, bild.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
    c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
    const b = await new Promise((ok) => c.toBlob(ok, png ? "image/png" : "image/jpeg", 0.88));
    if (b) blob = b;
  } catch (f) { /* dann das Original */ }
  const ext = /png/.test(blob.type) ? "png" : /jpe?g/.test(blob.type) ? "jpg" : (String(datei.name || "").split(".").pop() || "bild");
  const name = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const pfad = ordner + "/" + name + "." + ext;
  const ablage = alt.db.storage.from("zeichnungen");
  const r = await ablage.upload(pfad, blob, { upsert: true, contentType: blob.type || "image/" + ext });
  if (r.error) throw r.error;
  const url = ablage.getPublicUrl(pfad).data.publicUrl;
  let hoch = 0.75;
  try { const b = await createImageBitmap(blob); hoch = b.height / b.width; } catch (f) { /* Vorgabe */ }
  return { url, hoch };
}

// Stammdaten der HOCO Nr. ändern (nur, was sich geändert hat)
export async function stammSpeichern(hocoNr, alteWerte, neueWerte) {
  const neu = {};
  STAMM_FELDER.forEach(([f]) => {
    if (neueWerte[f] === undefined) return;          // nicht gefragt: bleibt
    const w = (neueWerte[f] || "").trim() || null;
    if (w !== ((alteWerte && alteWerte[f]) || null)) neu[f] = w;
  });
  if (!Object.keys(neu).length) return false;
  const vorher = await alt.rueckSichern("hoco_parts", { hoco_nr: hocoNr });
  let r;
  if (vorher.length) r = await alt.db.from("hoco_parts").update(neu).eq("hoco_nr", hocoNr);
  else r = await alt.db.from("hoco_parts").insert([Object.assign({ hoco_nr: hocoNr }, neu)]);
  if (r.error) throw r.error;
  alt.merkeSchritt("Stammdaten " + hocoNr, vorher.length
    ? alt.rueckSetz("hoco_parts", Object.fromEntries(Object.keys(neu).map((f) => [f, vorher[0][f] === undefined ? null : vorher[0][f]])), { hoco_nr: hocoNr })
    : alt.rueckWeg("hoco_parts", { hoco_nr: hocoNr }));
  try { alt.stammVergessen && alt.stammVergessen(); } catch (f) { /* nur das Gedächtnis */ }
  return true;
}

// Stückzeit und Stück am Abend je HOCO Nr. und Typ (nur Geändertes)
export const TYP_FELDER = ["stueckzeit_s", "abend_stk"];
export async function typSpeichern(hocoNr, typId, alteWerte, neueWerte) {
  const neu = {};
  TYP_FELDER.forEach((f) => {
    if (neueWerte[f] === undefined) return;
    let t = String(neueWerte[f] === null ? "" : neueWerte[f]).replace(/'/g, "").replace(",", ".").trim();
    // „Laufen lassen“ wie im Pad als -1
    if (f === "abend_stk" && /laufen/i.test(t)) t = "-1";
    const w = t === "" || isNaN(Number(t)) ? null : (f === "abend_stk" ? Math.round(Number(t)) : Number(t));
    const vorher = alteWerte && alteWerte[f] !== undefined && alteWerte[f] !== null ? Number(alteWerte[f]) : null;
    if (w !== vorher) neu[f] = w;
  });
  if (!Object.keys(neu).length) return false;
  const vorher = await alt.rueckSichern("hoco_type_data", { hoco_nr: hocoNr, type_id: typId });
  const r = vorher.length
    ? await alt.db.from("hoco_type_data").update(neu).eq("hoco_nr", hocoNr).eq("type_id", typId)
    : await alt.db.from("hoco_type_data").insert([Object.assign({ hoco_nr: hocoNr, type_id: typId }, neu)]);
  if (r.error) throw r.error;
  alt.merkeSchritt("Stückzeit " + hocoNr, vorher.length
    ? alt.rueckSetz("hoco_type_data", Object.fromEntries(Object.keys(neu).map((f) => [f, vorher[0][f] === undefined ? null : vorher[0][f]])),
        { hoco_nr: hocoNr, type_id: typId })
    : alt.rueckWeg("hoco_type_data", { hoco_nr: hocoNr, type_id: typId }));
  return true;
}

// Gemerkte Bilder am Artikel (sql/einrichtblatt-bilder.sql): { article_id:
// Schlüssel }. Spezialwerkzeuge sind seit 1.142.0 auch Artikel (mit
// spezial), darum gilt das für sie genauso. Fehlt die Tabelle, keine.
export async function artikelBilderLaden() {
  const aus = {};
  try {
    const r = await alt.db.from("artikel_bild").select("article_id, bild");
    if (!r.error) (r.data || []).forEach((z) => { aus[z.article_id] = z.bild; });
  } catch (f) { /* keine */ }
  return aus;
}

// Ein Artikel mit Lieferant, für die Anzeige am Platz
export async function artikelHolen(id) {
  if (!id) return null;
  try {
    const r = await alt.db.from("artikel_uebersicht").select("*").eq("id", id).limit(1);
    return r.error ? null : ((r.data || [])[0] || null);
  } catch (f) { return null; }
}

// Eigene Bilder der Bibliothek (Tabelle eb_bilder, Wunsch Patrick
// 13. Oktober 2026: „soll auch die Option haben, weitere Bilder per App
// hochzuladen“). Fehlt die Tabelle, gibt es eben keine.
export async function eigeneBilderLaden() {
  try {
    const r = await alt.db.from("eb_bilder").select("id, name, url").order("erstellt_am");
    if (!r.error) eigeneBilderSetzen(r.data || []);
  } catch (f) { /* dann keine */ }
}

// Verkleinert auf höchstens 480 Pixel, damit das Blatt schnell lädt
async function verkleinern(datei) {
  try {
    const bild = await createImageBitmap(datei);
    const f = Math.min(1, 480 / Math.max(bild.width, bild.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
    c.getContext("2d").drawImage(bild, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png"));
    if (blob) return blob;
  } catch (f) { /* dann das Original */ }
  return datei;
}

// Hochladen, in die Bibliothek eintragen, Schlüssel zurückgeben
export async function eigenesBildHochladen(datei) {
  const blob = await verkleinern(datei);
  const daten = new Uint8Array(await blob.arrayBuffer());
  let name;
  try {
    const h = await crypto.subtle.digest("SHA-256", daten);
    name = [...new Uint8Array(h)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (f) { name = Date.now() + "-" + Math.random().toString(36).slice(2, 8); }
  const pfad = "einrichtblatt/bilder/" + name + ".png";
  const ablage = alt.db.storage.from("zeichnungen");
  const r = await ablage.upload(pfad, blob, { upsert: true, contentType: blob.type || "image/png" });
  if (r.error && !/exist/i.test(String(r.error.message || ""))) throw r.error;
  const url = ablage.getPublicUrl(pfad).data.publicUrl;
  const e = await alt.db.from("eb_bilder").insert([{ name: String(datei.name || "Eigenes Bild").replace(/\.[^.]+$/, ""), url, pfad }]).select();
  if (e.error) {
    if (/eb_bilder|does not exist|schema cache/i.test(String(e.error.message || "")))
      throw new Error("Die Datenbank kennt die eigenen Bilder noch nicht (sql/einrichtblatt-bilder.sql).");
    throw e.error;
  }
  await eigeneBilderLaden();
  return "eigen:" + ((e.data || [])[0] || {}).id;
}

export async function eigenesBildLoeschen(id) {
  const r = await alt.db.from("eb_bilder").select("pfad").eq("id", id).limit(1);
  const pfad = ((r.data || [])[0] || {}).pfad;
  const d = await alt.db.from("eb_bilder").delete().eq("id", id);
  if (d.error) throw d.error;
  if (pfad) { try { await alt.db.storage.from("zeichnungen").remove([pfad]); } catch (f) { /* bleibt eben liegen */ } }
  await eigeneBilderLaden();
}

// Ab jetzt hat dieser Artikel überall dieses Bild (null nimmt es weg)
export async function artikelBildSetzen(articleId, bild) {
  const r = bild
    ? await alt.db.from("artikel_bild").upsert([{ article_id: articleId, bild }], { onConflict: "article_id" })
    : await alt.db.from("artikel_bild").delete().eq("article_id", articleId);
  if (r.error) {
    if (/artikel_bild|does not exist|schema cache/i.test(String(r.error.message || "")))
      throw new Error("Die Datenbank kennt die Bilder am Artikel noch nicht (sql/einrichtblatt-bilder.sql).");
    throw r.error;
  }
}

// ---------------- Einlesen aus Excel ----------------

// Ein Excel-Blatt einlesen. Legt das Blatt in der App an, füllt leere
// Stammdaten und leere Werte je Typ und meldet Abweichungen. Bestehende
// Blätter in der App bleiben, ausser ueberschreiben ist gesetzt.
// Gibt { ok, hoco, hinweise, blatt } zurück.
// Artikelnummer im Werkzeugtext finden („Art.553692 1.50mm“), damit
// der Platz gleich am Artikel hängt und dessen Bild bekommt
const nrKurz = (x) => String(x || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export async function artikelFuerText() {
  const r = await alt.db.from("articles").select("id, article_number, supplier_id");
  const liste = (r.data || []).map((a) => ({ id: a.id, nr: nrKurz(a.article_number) })).filter((a) => a.nr.length >= 4);
  liste.sort((a, b) => b.nr.length - a.nr.length);
  return (text) => {
    const woerter = String(text || "").split(/[\s,;/]+/).map((w) => nrKurz(w.replace(/^art\.?/i, ""))).filter(Boolean);
    const ganz = nrKurz(text);
    const a = liste.find((x) => woerter.includes(x.nr)) || liste.find((x) => x.nr.length >= 8 && ganz.includes(x.nr));
    return a ? a.id : null;
  };
}

// Das Excel nur lesen, nichts speichern: gibt die Felder des Blatts, die
// Stammdaten und die Typ-Daten aus dem Excel zurück. Braucht auch das
// Bearbeiten eines einzelnen Blatts, das zuerst selbst aus dem Excel
// vorliest (Wunsch Patrick, 25. Oktober 2026: „kurz selber versuchen,
// dann passen wir es so an, dass es stimmt“).
export async function excelVorlesen(hocoNr, typ, excelUrl, { artikel } = {}) {
  const hinweise = [];
  const antwort = await fetch(excelUrl);
  if (!antwort.ok) throw new Error("Excel nicht erreichbar (" + antwort.status + ")");
  const roh = await excelRoh(new Uint8Array(await antwort.arrayBuffer()));
  const e = blattAusExcel(roh);
  hinweise.push(...e.hinweise);
  if (e.hoco && e.hoco.replace(/\s/g, "") !== hocoNr) hinweise.push("Im Blatt steht HOCO Nr. " + e.hoco);
  const typKurz = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (e.autom && !typKurz(typ.name).includes(typKurz(e.autom)) && !typKurz(e.autom).includes(typKurz(typ.name))) hinweise.push("Im Blatt steht Typ " + e.autom);

  // Plätze: nur die Felder des Blatts. Die Fotos aus dem Excel kommen
  // bewusst nicht mit (verpixelt); wo eins war, setzt das Einlesen seit
  // 1.184.0 das passende Sinnbild der Norm, wenn das Foto bekannt ist.
  const plaetze = {};
  for (const [nr, p] of Object.entries(e.plaetze)) {
    const z = {};
    PLATZ_FELDER.forEach((f) => { if (p[f] !== undefined && p[f] !== "") z[f] = p[f]; });
    if (p.hd) z.hd = true;
    if (p._bild && p._bild.lesen) {
      try { const k = await sinnbildFuerBild(await p._bild.lesen()); if (k) z.bild = k; } catch (f) { /* ohne Bild */ }
    }
    if (z.werkzeug) {
      try {
        const gemerkt = artikel || {};
        if (!gemerkt.finden) gemerkt.finden = artikelFuerText();
        const id = (await gemerkt.finden)(z.werkzeug);
        // Selbst zugeordnet: bleibt rot, bis jemand bestätigt, dass es
        // dieses Werkzeug ist (Wunsch Patrick, 26. Oktober 2026)
        if (id) { z.article_id = id; z.ungeprueft = true; }
        else {
          // Sonst das, was früher zu diesem Excel-Text gewählt wurde
          // (werkzeug_gelernt), ebenfalls rot bis bestätigt
          const v = await besterVorschlag(z.werkzeug, z.hersteller);
          if (v && v.artikel && v.artikel.id) { z.article_id = v.artikel.id; z.ungeprueft = true; z.gelernt = v.grund; }
        }
      } catch (f) { /* dann ohne Artikel */ }
    }
    if (Object.keys(z).length) plaetze[nr] = z;
  }
  // Die Prg.-Nr. liest prgNummern jedes Mal aus den Programmen, gespeichert
  // wird sie nur, wenn jemand sie bei den Stammdaten ändert
  const blatt = { hoco_nr: hocoNr, type_id: typ.id, programme: Object.assign({}, e.kopf.programme),
    geometrie: e.kopf.geometrie, maschine_nr: e.kopf.maschine_nr, bemerkung: e.kopf.bemerkung,
    kopf: e.kopf.felder || {}, plaetze, excel_url: excelUrl };
  return { blatt, stamm: e.stamm || {}, typDaten: e.typDaten || {}, hinweise };
}

// Ein anderes Blatt als Anfang nehmen (Wunsch Patrick 29. Oktober 2026:
// „wenn kein Einrichtblatt hinterlegt ist, ein anderes nehmen, mit der
// neuen Nr. abspeichern und abändern“). Zuerst das Blatt in der App der
// anderen HOCO Nr. auf demselben Typ, sonst ihr Excel, sonst von einem anderen Typ. Übernommen wird nur
// das Blatt (Werkzeuge, Programme, Kopf, Seiten); HOCO Nr. und Stammdaten
// bleiben die der neuen Nummer, gespeichert wird erst mit Speichern.
function kopfOhneBilder(k) {
  const x = Object.assign({}, k || {});
  delete x.bilder;
  return x;
}

export async function blattVonAnderem(quelle, hocoNr, typ) {
  const nr = String(quelle || "").trim();
  if (!nr) throw new Error("Bitte eine HOCO Nr. eingeben.");
  // Dieselbe HOCO Nr. geht seit 1.1121.0 von einem anderen Typ (Wunsch
  // Patrick 7. Dezember 2026: „Wz blatt von sb auf sw übernehmen“)
  const gleich = nr === hocoNr;
  const kopie = (x) => (x == null ? x : JSON.parse(JSON.stringify(x)));
  // Seit 1.344.0 von jedem Typ (Wunsch Patrick 2. November 2026: „soll man
  // von jedem Typ übernehmen können“): zuerst derselbe Typ, sonst alle
  // Blätter in der App und Excel dieser Nummer auf anderen Typen, bei
  // mehreren zur Wahl
  const db = alt.db;
  const [ra, rx, typen] = await Promise.all([
    db.from(TABELLE).select("*").eq("hoco_nr", nr),
    db.from("hoco_type_data").select("type_id, blatt_url").eq("hoco_nr", nr),
    alt.ladeTypen().catch(() => []),
  ]);
  const name = (id) => ((typen || []).find((t) => t.id === id) || {}).name || "anderer Typ";
  const quellen = [];
  for (const b of (ra.error ? [] : ra.data || [])) quellen.push({ art: "app", typId: b.type_id, blatt: b });
  for (const t of (rx.error ? [] : rx.data || [])) {
    if (!t.blatt_url || /\.pdf(\?|#|$)/i.test(String(t.blatt_url))) continue;
    if (quellen.some((q) => q.typId === t.type_id)) continue;   // Blatt in der App geht vor
    quellen.push({ art: "excel", typId: t.type_id, url: t.blatt_url });
  }
  if (gleich) {
    const andere = quellen.filter((x) => x.typId !== typ.id);
    if (!andere.length) throw new Error(quellen.length ? "Das ist dieselbe HOCO Nr., und auf einem anderen Typ gibt es dafür kein Einrichtblatt." : "Für " + nr + " gibt es kein Einrichtblatt.");
    quellen.splice(0, quellen.length, ...andere);
  }
  if (!quellen.length) throw new Error("Für " + nr + " gibt es kein Einrichtblatt.");
  let q = quellen.find((x) => x.typId === typ.id);
  if (!q && quellen.length === 1) q = quellen[0];
  if (!q) {
    const wert = await alt.auswahlDialog("Von welchem Typ übernehmen?",
      quellen.map((x, i) => ({ wert: i, text: name(x.typId) + (x.art === "excel" ? " (Excel)" : "") })),
      "Für " + nr + " gibt es mehrere Einrichtblätter.");
    if (wert == null) return null;
    q = quellen[Number(wert)];
  }
  const quellTyp = (typen || []).find((t) => t.id === q.typId) || typ;
  const fremd = q.typId !== typ.id
    ? ["Blatt vom Typ " + name(q.typId) + ": Plätze passen nicht immer zu " + (typ.name || "diesem Typ") + ", bitte prüfen."] : [];
  if (q.art === "app") {
    const da = q.blatt;
    // Programm-Nr. (und die Geometrie, die an ihr hängt) kommen nicht mit,
    // die trägt man selbst ein (Wunsch Patrick 2. November 2026)
    return { quelle: "app", hinweise: fremd, quellTyp, blatt: { hoco_nr: hocoNr, type_id: typ.id, programme: {},
      geometrie: null, maschine_nr: da.maschine_nr || null, bemerkung: da.bemerkung || null,
      plaetze: kopie(da.plaetze) || {}, kopf: kopfOhneBilder(kopie(da.kopf)),
      // Nur das Einrichtblatt selbst (Wunsch Patrick 9. November 2026: „vom
      // Kopieren von einem Blatt nicht solche Sachen mitkopieren, nur EB
      // selber“): keine weiteren Seiten (GEO-OFFSET, PDFs, Text) und keine
      // freien Bilder; die GEO-Seite setzt die App nach der Prg.-Nr. selbst ein
      seiten: [] } };
  }
  const v = await excelVorlesen(nr, quellTyp, q.url);
  const b = v.blatt;
  return { quelle: "excel", quellTyp, hinweise: fremd.concat(v.hinweise.filter((h) => !/^Im Blatt steht HOCO/.test(h))),
    blatt: { hoco_nr: hocoNr, type_id: typ.id, programme: {}, geometrie: null,
      maschine_nr: b.maschine_nr || null, bemerkung: b.bemerkung || null, plaetze: b.plaetze || {}, kopf: b.kopf || {} } };
}

// nurMitPlaetzen: ohne ein einziges Werkzeug nichts speichern (im
// Hintergrund; rund die Hälfte der Index-„Einrichtblätter“ sind Kalkulationen)
export async function ausExcelEinlesen(hocoNr, typ, excelUrl, { ueberschreiben, artikel, nurMitPlaetzen } = {}) {
  const db = alt.db;
  if (!ueberschreiben) {
    const da = await blattSuchen(hocoNr, typ.id);
    if (da) return { ok: true, hoco: hocoNr, schon: true, hinweise: ["schon in der App, nicht neu eingelesen"] };
  }
  const v = await excelVorlesen(hocoNr, typ, excelUrl, { artikel });
  const hinweise = v.hinweise;
  const e = { stamm: v.stamm, typDaten: v.typDaten };
  if (nurMitPlaetzen && !Object.keys(v.blatt.plaetze).length) return { ok: false, leer: true, hoco: hocoNr, hinweise: ["keine Werkzeuge im Excel"] };
  const blatt = await blattSpeichern(v.blatt, null);

  // Stammdaten: leere Felder füllen, Abweichungen melden (die Person
  // kontrolliert das Blatt beim Start des Auftrags am PC)
  const teil = await db.from("hoco_parts").select("*").eq("hoco_nr", hocoNr).limit(1).then((r) => (r.data || [])[0] || null);
  const fuellen = {};
  for (const [f, name] of STAMM_FELDER) {
    if (f === "material" || f === "material_groesse") continue;   // eine Zeile im Excel, unten verglichen
    const x = e.stamm[f];
    if (!x) continue;
    const jetzt = teil && teil[f];
    if (!jetzt) fuellen[f] = x;
    else if (String(jetzt).trim() !== x) hinweise.push(name + ": App „" + jetzt + "“, Excel „" + x + "“");
  }
  if (e.stamm.material && !(teil && teil.material)) fuellen.material = e.stamm.material;
  if (Object.keys(fuellen).length) {
    const r = teil ? await db.from("hoco_parts").update(fuellen).eq("hoco_nr", hocoNr)
      : await db.from("hoco_parts").insert([Object.assign({ hoco_nr: hocoNr }, fuellen)]);
    if (r.error) hinweise.push("Stammdaten nicht ergänzt: " + alt.fehlertext(r.error));
  }
  if (e.stamm.material && teil && teil.material) {
    const m = [teil.material, teil.material_groesse].filter(Boolean).join(" ");
    if (m.replace(/\s/g, "") !== e.stamm.material.replace(/\s/g, "")) hinweise.push("Material: App „" + m + "“, Excel „" + e.stamm.material + "“");
  }

  // Stückzeit und Stück am Abend je Typ: nur, wo noch nichts steht
  const td = await db.from("hoco_type_data").select("*").eq("hoco_nr", hocoNr).eq("type_id", typ.id).limit(1)
    .then((r) => (r.data || [])[0] || null);
  const typNeu = {};
  if (e.typDaten.stueckzeit_s && !(td && td.stueckzeit_s)) typNeu.stueckzeit_s = e.typDaten.stueckzeit_s;
  if (e.typDaten.abend_stk && !(td && td.abend_stk)) typNeu.abend_stk = e.typDaten.abend_stk;
  if (Object.keys(typNeu).length && td) {
    const r = await db.from("hoco_type_data").update(typNeu).eq("hoco_nr", hocoNr).eq("type_id", typ.id);
    if (r.error) hinweise.push("Stückzeit nicht ergänzt: " + alt.fehlertext(r.error));
  }
  return { ok: true, hoco: hocoNr, hinweise, blatt };
}

// „EB OK“: das Excel ist ab jetzt überflüssig und kommt weg,
// aus hoco_type_data, den Dokumenten und der Ablage (Wunsch Patrick,
// 13. Oktober 2026: „wenn man sagt, das Einrichtblatt ist gut, soll das
// andere nicht mehr auf der Datenbank sein“). Die Aufgabe „HoferTool“
// lädt danach für diese Nummer und diesen Typ kein Excel mehr hoch.
export async function blattIstGut(blatt) {
  const db = alt.db;
  const td = await alt.rueckSichern("hoco_type_data", { hoco_nr: blatt.hoco_nr, type_id: blatt.type_id });
  const doks = await alt.rueckSichern("dokumente", { art: "einrichtblatt", hoco_nr: blatt.hoco_nr, type_id: blatt.type_id });
  const adressen = [...new Set([(td[0] || {}).blatt_url, blatt.excel_url].concat(doks.map((d) => d.datei_url)).filter(Boolean))];
  const gut = await blattSpeichern(Object.assign({}, blatt, { gut_am: new Date().toISOString(),
    gut_von: (alt.profil && alt.profil.id) || null }), null);
  if (td.length && td[0].blatt_url) {
    const r = await db.from("hoco_type_data").update({ blatt_url: null }).eq("hoco_nr", blatt.hoco_nr).eq("type_id", blatt.type_id);
    if (r.error) throw r.error;
  }
  try { if (doks.length) await db.from("dokumente").delete().in("id", doks.map((d) => d.id)); } catch (f) { /* bleibt eben */ }
  // Die Dateien selbst: nur solche in unserer Ablage
  const pfade = adressen.map((a) => (/\/object\/public\/zeichnungen\/(.+)$/.exec(String(a)) || [])[1])
    .filter(Boolean).map((p) => decodeURIComponent(p.split(/[?#]/)[0]));
  if (pfade.length) { try { await db.storage.from("zeichnungen").remove(pfade); } catch (f) { /* bleibt eben liegen */ } }
  return gut;
}

// Ein PDF als weitere Seite des Blatts hochladen (seit 1.429.0): bleibt
// das PDF selbst, in der Ablage zeichnungen unter einrichtblatt/pdf/
export async function blattPdfHochladen(datei) {
  const name = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  const pfad = "einrichtblatt/pdf/" + name + ".pdf";
  const ablage = alt.db.storage.from("zeichnungen");
  const r = await ablage.upload(pfad, datei, { upsert: true, contentType: "application/pdf" });
  if (r.error) throw r.error;
  return { url: ablage.getPublicUrl(pfad).data.publicUrl, pfad };
}
