// =================================================================
//  TEMP-ORDNER (1.38.0, Wunsch Patrick 12. Oktober 2026)
//  Jede Person hat in der Ablage „temp“ einen eigenen Ordner
//  <Konto-Kennung>/…, um Dateien, Fotos und Videos vom Handy auf den
//  Computer zu bringen. Nur die Person selbst darf ihn lesen und
//  ändern, das prüft die Datenbank (sql/temp-ordner.sql). Nach
//  TEMP_STUNDEN (24, Wunsch Patrick 13. Oktober 2026) löscht die
//  Server-Funktion „temp-aufraeumen“ alles.
//  Nicht in der Sicherung (src/teile/sicherung.js).
// =================================================================
import { alt } from "../bruecke.jsx";

export const ABLAGE = "temp";
export const TEMP_STUNDEN = 24;
// Seit 1.814.0 kein automatisches Löschen mehr (Wunsch Patrick 25. November 2026)
export const TEMP_AUTO_LOESCHEN = false;
export const TEMP_MS = TEMP_STUNDEN * 3600000;
// Wann eine Datei gelöscht wird
export const wegAm = (am) => new Date(new Date(am).getTime() + TEMP_MS);
// Grenze je Datei, gleich wie in der Ablage (sql/temp-ordner.sql). Seit
// 1.1128.0 50 GB statt 500 MB (Wunsch Patrick 8. Dezember 2026: „mach
// 50gb … will nicht beschränkt sein“). Möglich, weil grosse Dateien in
// Stücken hochgehen (tempStueckweise), sonst sperrt Cloudflare über 100 MB.
export const TEMP_MAX_GB = 50;
export const TEMP_MAX = TEMP_MAX_GB * 1024 * 1024 * 1024;
export const TEMP_MAX_TEXT = TEMP_MAX_GB + " GB";
// Ab dieser Grösse in Stücken; Supabase verlangt genau 6 MB je Stück
const STUECK = 6 * 1024 * 1024;
const STUECKWEISE_AB = 20 * 1024 * 1024;

const ordner = () => alt.profil && alt.profil.id;

// Speichername: Zeit vorne, damit gleiche Namen sich nicht überschreiben;
// nur Zeichen, die die Ablage sicher annimmt (Umlaute umgeschrieben)
export function speicherName(name) {
  const sauber = String(name || "Datei")
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue")
    .replace(/Ä/g, "Ae").replace(/Ö/g, "Oe").replace(/Ü/g, "Ue").replace(/ß/g, "ss")
    .replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(-120) || "Datei";
  return Date.now() + "-" + sauber;
}

// Anzeigename ohne die Zeit vorne
export const anzeigeName = (n) => String(n).replace(/^\d{10,}-/, "");

export async function tempListe() {
  const id = ordner();
  if (!id) return [];
  const r = await alt.zeitlimit(alt.db.storage.from(ABLAGE).list(id,
    { limit: 1000, sortBy: { column: "created_at", order: "desc" } }), 15000, "Temp-Ordner");
  if (r.error) throw r.error;
  const liste = (r.data || []).filter((d) => d && d.id && d.name !== ".emptyFolderPlaceholder")
    .map((d) => ({
      pfad: id + "/" + d.name, name: anzeigeName(d.name),
      groesse: (d.metadata && d.metadata.size) || 0,
      typ: (d.metadata && d.metadata.mimetype) || "",
      am: d.created_at,
    }));
  liste.sort((a, b) => String(b.am).localeCompare(String(a.am)));
  // Seit 1.814.0 löscht nichts mehr von selbst (Wunsch Patrick 25. November
  // 2026: „soll ab jetzt nicht automatisch gelöscht werden“), nur von Hand
  return liste;
}

// fortschritt(anteil 0…1) ist freiwillig
export async function tempHochladen(datei, fortschritt) {
  const id = ordner();
  if (!id) throw new Error("Nicht angemeldet.");
  if (datei.size > TEMP_MAX) throw new Error(datei.name + " ist grösser als " + TEMP_MAX_TEXT + ".");
  const pfad = id + "/" + speicherName(datei.name);
  if (datei.size >= STUECKWEISE_AB) return tempStueckweise(datei, pfad, fortschritt);
  const r = await alt.db.storage.from(ABLAGE).upload(pfad, datei,
    { contentType: datei.type || "application/octet-stream", upsert: false });
  if (r.error) throw r.error;
}

// Grosse Dateien nach dem TUS-Verfahren (fortsetzbares Hochladen, das
// Supabase eingebaut hat): erst die Datei anmelden, dann Stück für Stück
// schicken. Jede Anfrage bleibt so klein, dass Cloudflare (höchstens 100 MB
// je Anfrage) sie durchlässt. Ein Stück, das scheitert, wird bis zu fünfmal
// neu geschickt, die schon angekommenen bleiben.
async function tempStueckweise(datei, pfad, fortschritt) {
  const s = await alt.db.auth.getSession();
  const token = s && s.data && s.data.session && s.data.session.access_token;
  if (!token) throw new Error("Nicht angemeldet.");
  const b64 = (t) => btoa(unescape(encodeURIComponent(t)));
  const basis = alt.SUPABASE_URL + "/storage/v1/upload/resumable";
  const kopf = { authorization: "Bearer " + token, apikey: alt.SUPABASE_KEY, "tus-resumable": "1.0.0" };
  const fehlerAus = async (r) => {
    let t = ""; try { t = await r.text(); } catch (f) { /* egal */ }
    try { const j = JSON.parse(t); t = j.message || j.error || t; } catch (f) { /* Text */ }
    return new Error("Hochladen fehlgeschlagen (" + r.status + ")" + (t ? ": " + String(t).slice(0, 200) : ""));
  };
  const anmelden = await fetch(basis, { method: "POST", headers: { ...kopf,
    "upload-length": String(datei.size), "x-upsert": "false",
    "upload-metadata": "bucketName " + b64(ABLAGE) + ",objectName " + b64(pfad)
      + ",contentType " + b64(datei.type || "application/octet-stream") + ",cacheControl " + b64("3600") } });
  if (!anmelden.ok) throw await fehlerAus(anmelden);
  // Nur die Kennung aus „Location“ nehmen und an die eigene Adresse hängen:
  // hinter dem Tunnel meldet der Server sonst eine innere Adresse (http://…)
  const ort = anmelden.headers.get("location") || "";
  const kennung = ort.split("/").filter(Boolean).pop();
  if (!kennung) throw new Error("Hochladen fehlgeschlagen: keine Upload-Adresse vom Server.");
  const ziel = basis + "/" + kennung;
  let stand = 0, versuche = 0;
  while (stand < datei.size) {
    const stueck = datei.slice(stand, Math.min(stand + STUECK, datei.size));
    let r = null;
    try {
      r = await fetch(ziel, { method: "PATCH", headers: { ...kopf,
        "upload-offset": String(stand), "content-type": "application/offset+octet-stream" }, body: stueck });
    } catch (f) { r = null; }
    if (r && r.ok) {
      const neu = +r.headers.get("upload-offset");
      stand = neu > stand ? neu : stand + stueck.size;
      versuche = 0;
      if (fortschritt) fortschritt(stand / datei.size);
      continue;
    }
    if (r && r.status < 500 && r.status !== 409 && r.status !== 423) throw await fehlerAus(r);
    if (++versuche > 5) throw r ? await fehlerAus(r) : new Error("Hochladen fehlgeschlagen: keine Verbindung.");
    await new Promise((ok) => setTimeout(ok, 1000 * versuche));
    // Nachfragen, wie viel schon angekommen ist, und dort weitermachen
    try {
      const h = await fetch(ziel, { method: "HEAD", headers: kopf });
      const da = +h.headers.get("upload-offset");
      if (h.ok && da >= 0) stand = da;
    } catch (f) { /* beim nächsten Versuch */ }
  }
}

export async function tempLoeschen(pfade) {
  const r = await alt.db.storage.from(ABLAGE).remove(pfade);
  if (r.error) throw r.error;
}

// Kurz gültige Adresse zum Ansehen oder (mit name) Herunterladen
export async function tempAdresse(pfad, name) {
  const r = await alt.db.storage.from(ABLAGE).createSignedUrl(pfad, 3600, name ? { download: name } : undefined);
  if (r.error) throw r.error;
  return r.data.signedUrl;
}

// Vorschaubilder in einem Zug
export async function tempVorschauen(pfade) {
  if (!pfade.length) return {};
  const r = await alt.db.storage.from(ABLAGE).createSignedUrls(pfade, 3600);
  const aus = {};
  (r.data || []).forEach((x) => { if (x && x.signedUrl && x.path) aus[x.path] = x.signedUrl; });
  return aus;
}

// Höchstens einmal in der Stunde je Gerät die Server-Funktion anstossen,
// die Abgelaufenes bei allen löscht (bei jedem Start der App, also auch
// beim stündlichen Neuladen). Fehler sind egal: dann eben beim nächsten Mal.
export function tempAufraeumenRegelmaessig() {
  // Seit 1.814.0 abgeschaltet: Temp-Dateien bleiben, bis man sie löscht
  if (TEMP_AUTO_LOESCHEN === false) return;
  let zuletzt = 0;
  try { zuletzt = +localStorage.getItem("hofer.tempAufgeraeumt") || 0; } catch (f) { /* egal */ }
  if (Date.now() - zuletzt < 3600000) return;
  setTimeout(() => {
    alt.db.functions.invoke("temp-aufraeumen", { body: {} }).then((r) => {
      if (r && !r.error) { try { localStorage.setItem("hofer.tempAufgeraeumt", String(Date.now())); } catch (f) { /* egal */ } }
    }).catch(() => {});
  }, 8000);
}
