// =================================================================
//  DRUCKEN ÜBER DEN POOL-RECHNER
//  iPad und Handy hängen am WLAN Hofer&Co und erreichen den Sharp-
//  Drucker im Firmennetz nicht. Statt das WLAN zu wechseln (das darf
//  eine Web-App nicht) legt die App einen Druckauftrag in die Daten-
//  bank: PDF-Seiten und Fotos als JPG-Bilder in die Ablage „druck“,
//  Excel nur mit der Adresse der Datei. Der Pool-Rechner (drucken.ps1)
//  schaut alle paar Sekunden nach, druckt auf den Drucker aus
//  Einstellungen → Dokumente und meldet „fertig“ oder den Fehler
//  zurück (Wunsch Patrick, 9. Oktober 2026, sql/drucken-pool.sql).
// =================================================================
import { alt } from "../bruecke.jsx";

// Drucker und Stand des Pool-Rechners, eine Minute zwischengespeichert,
// damit der Druckknopf ohne Warten weiss, ob es den Weg gibt.
let konfig = null, konfigZeit = 0, konfigLaedt = null;

function jsonOder(text) {
  try { return text ? (typeof text === "string" ? JSON.parse(text) : text) : null; } catch (f) { return null; }
}

export function poolDruckLaden(frisch) {
  if (!frisch && konfig && Date.now() - konfigZeit < 60000) return Promise.resolve(konfig);
  if (konfigLaedt) return konfigLaedt;
  konfigLaedt = (async () => {
    try {
      const r = await alt.zeitlimit(alt.db.from("app_config").select("schluessel, wert")
        .in("schluessel", ["druck", "druck_status"]), 6000, "Drucker");
      const w = {};
      ((r && r.data) || []).forEach((x) => { w[x.schluessel] = jsonOder(x.wert); });
      konfig = { einst: w.druck || {}, stand: w.druck_status || null };
      konfigZeit = Date.now();
    } catch (f) { konfig = konfig || { einst: {}, stand: null }; }
    konfigLaedt = null;
    return konfig;
  })();
  return konfigLaedt;
}

// Gibt es den Weg? Ein Drucker muss gewählt sein, Externe nie.
export function poolDruckerName(k) {
  k = k || konfig;
  if (!k || alt.istExtern()) return "";
  return (k.einst && k.einst.drucker) || "";
}

// Alle Drucker, die WBGs drucken: der erste und, wenn gewählt, ein
// zweiter (Wunsch Patrick 25. November 2026: „einen weiteren Drucker,
// welcher auch WBG drucken kann“). Der Betrachter zeigt je einen Knopf.
export function poolWbgDrucker(k) {
  const erster = poolDruckerName(k);
  if (!erster) return [];
  const zweiter = (k || konfig).einst.drucker2 || "";
  return zweiter && zweiter !== erster ? [erster, zweiter] : [erster];
}

// Kurzer Name für Knopf und Meldung: was nach dem letzten \ steht
// (\\hof-chso-fs01\WBG → „WBG“)
export function druckerKurz(name) {
  const t = String(name || "").split("\\").filter(Boolean).pop() || "";
  return t.trim();
}

// Drucker für alles andere als WBGs, normal auf A4 (Wunsch Patrick
// 30. Oktober 2026: „der Drucker ist so eingerichtet, dass er das Papier
// für die WBG nimmt, die anderen Sachen sollen normal A4 drucken“).
// Gewählt unter Einstellungen → Dokumente, sonst der Standarddrucker des
// Pool-Rechners. drucken.ps1 gibt dabei weder Papier noch Fach vor, der
// Drucker druckt mit seinen eigenen Einstellungen (Patrick 30. Oktober 2026).
export function poolA4Drucker(k) {
  k = k || konfig;
  if (!k || alt.istExtern()) return "";
  return (k.einst && k.einst.drucker_a4) || (k.stand && k.stand.standard) || "";
}

// Hat sich der Pool-Rechner in den letzten zwei Minuten gemeldet?
export function poolLebt(k) {
  k = k || konfig;
  const z = k && k.stand && k.stand.gesehen;
  // Der Pool-Rechner meldet sich jede Minute, die Datenbank schreibt den
  // Stand aber nur, wenn sich etwas geändert hat, sonst höchstens alle
  // 10 Minuten (sql/status-sparsam.sql). Mit 2 Minuten kam darum oft
  // fälschlich „hat sich länger nicht gemeldet“, obwohl er gleich druckte
  // (Patrick 20. November 2026). 12 Minuten = 10 Minuten plus Spielraum.
  return !!z && Date.now() - new Date(z).getTime() < 12 * 60000;
}

// Kann der Pool-Rechner Excel? (Excel-Dateien druckt er mit Excel)
export function poolKannExcel(k) {
  k = k || konfig;
  return !!(k && k.stand && k.stand.excel);
}

// Ein Bild (Blob) als JPG; Fotos in anderen Formaten (webp) kann
// Windows sonst nicht lesen.
async function alsJpg(blob) {
  if (blob.type === "image/jpeg") return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((ok, nein) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => nein(new Error("Bild nicht lesbar")); i.src = url;
    });
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0);
    return await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.92));
  } finally { URL.revokeObjectURL(url); }
}

// Seiten einer PDF als JPG-Blobs, 200 Punkte je Zoll: feine Linien
// einer Zeichnung bleiben scharf, eine A4-Seite ist rund ein halbes MB.
export async function pdfSeitenAlsJpg(lib, daten) {
  const aufgabe = lib.getDocument({ data: daten.slice(), isEvalSupported: false });
  const doc = await aufgabe.promise;
  const seiten = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const seite = await doc.getPage(i);
      const v = seite.getViewport({ scale: 200 / 72 });
      const c = document.createElement("canvas");
      c.width = Math.floor(v.width); c.height = Math.floor(v.height);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await seite.render({ canvasContext: g, viewport: v, canvas: c }).promise;
      seiten.push({ blob: await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9)), quer: v.width > v.height });
      c.width = c.height = 0; // Speicher auf dem iPad gleich wieder frei
    }
  } finally { aufgabe.destroy(); }
  return seiten;
}

// Druckauftrag ablegen und verfolgen.
//  art "bilder": bilder = [Blob, …] (je Seite eines)
//  art "excel":  quelle = Adresse der Datei, blatt = Name des Blatts
//  a4: nicht der WBG-Drucker, sondern normal auf A4 (poolA4Drucker)
//  drucker: einer der WBG-Drucker (poolWbgDrucker), sonst der erste
//  fest: { drucker, fach } fest vorgegeben (ERP-Formulare, seit 1.973.0): A4 auf genau diesem
//    Drucker; das Fach steht in „blatt“ (bei Bildern sonst leer), drucken.ps1 nimmt es von dort
export async function poolDrucken({ art, bilder, quelle, blatt, titel, kopien, a4, drucker: gewaehlt, fest }) {
  const k = await poolDruckLaden();
  const wbgListe = poolWbgDrucker(k);
  if (fest && fest.drucker) { a4 = true; blatt = fest.fach || null; }
  const drucker = fest && fest.drucker ? fest.drucker : a4 ? poolA4Drucker(k)
    : (gewaehlt && wbgListe.includes(gewaehlt) ? gewaehlt : poolDruckerName(k));
  if (!drucker) throw new Error(a4 ? "Der Pool-Rechner meldet keinen Drucker für A4."
    : "Unter Einstellungen → Dokumente ist kein Drucker gewählt.");
  const id = (crypto.randomUUID && crypto.randomUUID())
    || "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (c) =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  let seiten = 0;
  if (art === "bilder") {
    for (const b of bilder) {
      const jpg = await alsJpg(b);
      seiten++;
      const r = await alt.zeitlimit(alt.db.storage.from("druck").upload(id + "/" + seiten + ".jpg", jpg,
        { contentType: "image/jpeg", upsert: true }), 60000, "Seite hochladen");
      if (r && r.error) throw r.error;
    }
  }
  const profil = alt.profil || {};
  const zeile = {
    id, erstellt_von: profil.id || null, wer: profil.full_name || profil.email || null,
    titel: titel || null, art, quelle: quelle || null, blatt: blatt || null, seiten,
    kopien: Math.max(1, Math.min(20, kopien || 1)), drucker,
  };
  if (a4) zeile.a4 = true;
  let r = await alt.zeitlimit(alt.db.from("druckauftraege").insert([zeile]), 10000, "Druckauftrag");
  // Ohne sql/drucken-a4.sql kennt die Datenbank die Spalte noch nicht:
  // dann ohne, gedruckt wird trotzdem auf dem A4-Drucker
  if (r && r.error && a4 && /a4/.test(String(r.error.message || ""))) {
    delete zeile.a4;
    r = await alt.zeitlimit(alt.db.from("druckauftraege").insert([zeile]), 10000, "Druckauftrag");
  }
  if (r && r.error) throw r.error;
  // Mit zwei WBG-Druckern sagt die Meldung, auf welchem
  const ort = fest && fest.drucker ? "Büro (" + druckerKurz(drucker) + ")"
    : a4 ? "Büro" : (wbgListe.length > 1 && drucker === wbgListe[1] ? "Spedition" : "Planbüro");
  verfolgen(id, ort, poolLebt(k));
  return id;
}

// Nachschauen, bis der Pool-Rechner fertig ist; die Meldung unten
// rechts sagt, wie es steht. Nach drei Minuten ohne Antwort aufgeben.
// „ort“ ist der Name für die Meldungen: „Planbüro“ statt des langen
// Druckernamens mit Server davor (Wunsch Patrick, 9. Oktober 2026).
function verfolgen(id, ort, lebt) {
  alt.meldung(lebt ? "Geht ans " + ort + " …"
    : "Druckauftrag liegt bereit. Der Pool-Rechner hat sich länger nicht gemeldet; er druckt, sobald er läuft.",
    lebt ? undefined : "warn");
  const start = Date.now();
  let gemeldet = "offen", gewarnt = false;
  const schritt = async () => {
    let a = null;
    try {
      const r = await alt.db.from("druckauftraege").select("zustand, meldung").eq("id", id).maybeSingle();
      a = r && r.data;
    } catch (f) { /* beim nächsten Mal */ }
    if (a && a.zustand === "fertig") { alt.meldung("Gedruckt im " + ort + ".", "gut"); return; }
    if (a && a.zustand === "fehler") { alt.meldung("Drucken ging nicht: " + (a.meldung || "unbekannter Fehler"), "fehler"); return; }
    if (a && a.zustand === "druckt" && gemeldet !== "druckt") { gemeldet = "druckt"; alt.meldung("Druckt im " + ort + " …"); }
    const vergangen = Date.now() - start;
    if (lebt && !gewarnt && a && a.zustand === "offen" && vergangen > 45000) {
      gewarnt = true;
      alt.meldung("Der Pool-Rechner hat den Auftrag noch nicht geholt. Er druckt, sobald er läuft.", "warn");
    }
    if (vergangen < 180000) setTimeout(schritt, vergangen < 30000 ? 2000 : 5000);
  };
  setTimeout(schritt, 2000);
}
