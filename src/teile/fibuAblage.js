// =================================================================
//  FIBU-EXPORT DIREKT IN EINEN ORDNER (seit 1.1259.0, Wunsch Patrick
//  15. Dezember 2026: „ich will das taf file vom fibu export direkt in
//  einen ordner ablegen“). Der Ordner wird einmal gewählt (Chrome/Edge
//  am PC, z. B. der Ordner, aus dem Infoniqa einliest); der Griff bleibt
//  im IndexedDB dieses Geräts, wie bei der Kreditoren-Ablage. Ohne Ordner
//  oder in Safari/Firefox lädt die App die Datei wie bisher herunter.
// =================================================================
import { kannOrdner, ordnerErlaubt, idbTun } from "./sicherung.js";

export { kannOrdner };
// Zwei Ordner mit derselben Datei, jeder für sich gemerkt (Patrick 15. Dezember 2026: „es muss in
// 2 verschiedene ordner“, „1 mal für den import, der verschwindet dann und einmal in meinen
// sicherungsordner zum nachverfolgen“). Ordner 1 = Import Infoniqa, Ordner 2 = Sicherung.
export const FIBU_ORDNER_ANZAHL = 2;
const schluessel = (i) => (i ? "fibu-taf-ordner-" + (i + 1) : "fibu-taf-ordner");

const griffeHier = [];
export async function fibuOrdnerHolen() {
  const aus = [];
  for (let i = 0; i < FIBU_ORDNER_ANZAHL; i++) {
    if (griffeHier[i] === undefined) {
      try { griffeHier[i] = (await idbTun("get", schluessel(i))) || null; } catch (f) { griffeHier[i] = null; }
    }
    aus.push(griffeHier[i]);
  }
  return aus;
}
export async function fibuOrdnerWaehlen(i) {
  const h = await window.showDirectoryPicker({ id: "hofer-fibu-taf-" + (i + 1), mode: "readwrite" });
  griffeHier[i] = h;
  try { await idbTun("put", h, schluessel(i)); } catch (f) { /* dann nur bis zum Neuladen */ }
  return h;
}
export async function fibuOrdnerWeg(i) {
  griffeHier[i] = null;
  try { await idbTun("delete", schluessel(i)); } catch (f) { /* egal */ }
}

// Freier Name: 261215.taf, gibt es den schon (in einem der Ordner), 261215_2.taf, _3 …
// (wie Gewatec 260831_2.taf). Nichts wird überschrieben, eine schon abgelegte Datei hat
// Infoniqa vielleicht noch nicht gelesen. In allen Ordnern derselbe Name.
async function gibts(h, n) {
  try { await h.getFileHandle(n); return true; } catch (f) { if (f && f.name === "NotFoundError") return false; throw f; }
}
async function freierName(griffe, name) {
  const stamm = name.replace(/\.taf$/i, "");
  for (let i = 1; i < 100; i++) {
    const n = i === 1 ? stamm + ".taf" : stamm + "_" + i + ".taf";
    let belegt = false;
    for (const h of griffe) if (await gibts(h, n)) { belegt = true; break; }
    if (!belegt) return n;
  }
  throw new Error("Zu viele TAF-Dateien mit dem Namen " + name + " im Ordner.");
}

// Legt die Datei in alle gewählten Ordner und gibt den Namen zurück. Fragt die Freigabe nach,
// wenn der Browser sie nach dem Neustart wieder wissen will (geht nur direkt nach einem Klick).
export async function fibuAblegen(griffe, name, bytes) {
  for (const h of griffe) {
    const s = await ordnerErlaubt(h, true);
    if (s !== "granted") throw new Error("Der Ordner „" + h.name + "“ für den Fibu-Export ist nicht freigegeben. Bitte den Ordner neu wählen.");
  }
  const n = await freierName(griffe, name);
  for (const h of griffe) {
    const w = await (await h.getFileHandle(n, { create: true })).createWritable();
    try { await w.write(bytes); await w.close(); }
    catch (f) { try { await w.abort(); } catch (f2) { /* egal */ } throw new Error("Ablegen in „" + h.name + "“ ging nicht: " + (f.message || f)); }
  }
  return n;
}
