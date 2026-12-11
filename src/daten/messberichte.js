// =================================================================
//  MESSBERICHTE vom Keyence IM (seit 1.443.0, Wunsch Patrick
//  6. November 2026). Das Programm skripte/keyence.ps1 am Pool-Rechner
//  liest jede Minute die Teilberichte (CSV) aus W:\KONTROLLE\Keyence
//  und legt sie in die Tabelle messberichte (sql/messberichte.sql), die
//  HOCO Nr. aus dem Namen der Messeinstellung; seit 1.814.0 bleiben sie
//  dort (vorher nach 30 Tagen gelöscht). Hier nur lesen. Nicht für Externe (Entscheid Patrick).
// =================================================================
import { alt } from "../bruecke.jsx";

export const fehltMessTabelle = (f) => /messberichte/.test(alt.fehlertext(f));

// Alle Berichte, der neueste zuerst (höchstens 2000)
export async function messberichteLaden() {
  const r = await alt.zeitlimit(alt.db.from("messberichte")
    .select("id,datei,hoco_nr,einstellung,gemessen_am,ergebnis,kopf,spalten,zeilen")
    .order("gemessen_am", { ascending: false }).limit(2000), 15000, "Messberichte");
  if (r.error) throw r.error;
  return r.data || [];
}

// Stand, den keyence.ps1 nach jedem Durchlauf meldet (app_config.keyence_status)
export async function keyenceStatusLaden() {
  const r = await alt.zeitlimit(alt.db.from("app_config").select("wert").eq("schluessel", "keyence_status").maybeSingle(),
    15000, "Keyence-Stand");
  if (r.error) throw r.error;
  if (!r.data || !r.data.wert) return null;
  const w = r.data.wert;
  if (typeof w === "object") return w;
  try { return JSON.parse(w); } catch { return null; }
}

// Wie viele Berichte es zu einer HOCO Nr. gibt (Kachel im Pad, 1.444.0)
export async function messberichteZahl(hoco) {
  if (!hoco) return 0;
  const r = await alt.zeitlimit(alt.db.from("messberichte").select("id").eq("hoco_nr", hoco).limit(500),
    15000, "Messberichte");
  if (r.error) throw r.error;
  return (r.data || []).length;
}

// Nach HOCO Nr. zusammen, die mit dem neusten Bericht zuerst
export function nachHoco(liste) {
  const gruppen = new Map();
  for (const m of liste) {
    const k = m.hoco_nr || "";
    if (!gruppen.has(k)) gruppen.set(k, []);
    gruppen.get(k).push(m);
  }
  return [...gruppen.entries()].map(([hoco, berichte]) => ({ hoco, berichte }));
}

// Gut, schlecht oder unklar, aus dem Text des Geräts (OK, NG, Fehler …)
export function urteil(text) {
  const t = String(text || "").trim().toLowerCase();
  if (!t) return "";
  if (/^(ok|i\.?\s*o\.?|gut|pass)$/.test(t)) return "gut";
  if (/(ng|n\.?\s*i\.?\s*o|fehler|nicht|fail|ausser|außer)/.test(t)) return "schlecht";
  return "";
}

// ---------- Sauberer Bericht und Prüfprotokolle (seit 1.978.0) ----------
// Wunsch Patrick 30. November 2026: „draus einen sauberen Bericht machen,
// welchen man zu Prüfberichten zuweisen kann, dass wenn man den Bericht
// aufmacht es angefügt ist und beim Drucken mitkommt“. Die Zuweisung steht
// im Protokoll als kopf.keyence = [ids] (kein neues SQL nötig).

const FELDER = "id,datei,hoco_nr,einstellung,gemessen_am,ergebnis,kopf,spalten,zeilen";

export async function messberichteFuerHoco(hoco) {
  if (!hoco) return [];
  const r = await alt.zeitlimit(alt.db.from("messberichte").select(FELDER).eq("hoco_nr", hoco)
    .order("gemessen_am", { ascending: false }).limit(200), 15000, "Messberichte");
  if (r.error) throw r.error;
  return r.data || [];
}

export async function messberichteNachIds(ids) {
  if (!ids || !ids.length) return [];
  const r = await alt.zeitlimit(alt.db.from("messberichte").select(FELDER).in("id", ids), 15000, "Messberichte");
  if (r.error) throw r.error;
  // In der Reihenfolge der Zuweisung
  return ids.map((id) => (r.data || []).find((m) => m.id === id)).filter(Boolean);
}

// Kopfangaben ohne „Datum und Uhrzeit der Messung“: steht schon als
// „Gemessen“ da (Wunsch Patrick 2. Dezember 2026: „Datum Zeit reicht gemessen“),
// ebenso „Name der Messeinstellungsdaten“ = „Messeinstellung“
export function messKopf(m) {
  return m.kopf && typeof m.kopf === "object"
    ? Object.entries(m.kopf).filter(([k, w]) => w && !/datum.*uhrzeit|uhrzeit.*datum|name der messeinstellung/i.test(k)) : [];
}

// Spalten und Zeilen so, dass das Urteil immer in der letzten Spalte steht
export function messTabelle(m) {
  const spalten = Array.isArray(m.spalten) ? m.spalten : [];
  const roh = Array.isArray(m.zeilen) ? m.zeilen.map((z) => Array.isArray(z) ? z : []) : [];
  const breite = Math.max(spalten.length, ...roh.map((z) => z.length), 0);
  // Ohne Messwert fehlt dem Gerät eine Spalte: das Urteil (Fehler, NG …)
  // kommt dann trotzdem in die letzte Spalte, nicht unter „Auflsg.“
  const zeilen = roh.map((z) => z.length < breite && urteil(z[z.length - 1])
    ? [...z.slice(0, -1), ...Array(breite - z.length).fill(""), z[z.length - 1]] : z);
  // Das Gerät schreibt das Urteil je Element in eine Spalte ohne Namen
  const namen = Array.from({ length: breite }, (_, i) => spalten[i] || (i === breite - 1 ? "Ergebnis" : ""));
  // Einheit immer „mm“ (Wunsch Patrick 2. Dezember 2026: „ist immer so“);
  // das Gerät lässt die Spalte oft leer
  const ei = namen.findIndex((n) => /^einheit$/i.test(String(n).trim()));
  const mitMm = ei < 0 ? zeilen : zeilen.map((z) => { const k = [...z]; while (k.length <= ei) k.push(""); k[ei] = "mm"; return k; });
  return { namen, zeilen: mitMm, breite };
}

export const messZeit = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("de-CH") + " " + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
};

const h = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// Der Bericht als Blatt (ohne Briefkopf): Kopfangaben und Messwerte
export function keyenceHtml(m) {
  const { namen, zeilen, breite } = messTabelle(m);
  const u = urteil(m.ergebnis);
  const kopf = messKopf(m);
  const felder = [["HOCO Nr.", m.hoco_nr], ["Messeinstellung", m.einstellung], ["Gemessen", messZeit(m.gemessen_am)], ...kopf];
  const farbe = (x) => x === "schlecht" ? "#c00" : x === "gut" ? "#0a7a2f" : "#111";
  return "<style>.kyb{font-family:Arial,sans-serif;color:#111;font-size:10pt}"
    + ".kyb h1{font-size:15pt;margin:0 0 6px;color:#003884;display:flex;justify-content:space-between;gap:12px}"
    + ".kyb .kyb-urteil{font-size:11pt;font-weight:700}"
    + ".kyb .kyb-kf{display:grid;grid-template-columns:repeat(3,1fr);gap:3px 12px;margin-bottom:8px}.kyb .kyb-kf small{color:#666;display:block;font-size:8pt}"
    + ".kyb table{width:100%;border-collapse:collapse}.kyb th,.kyb td{border:1px solid #999;padding:2px 4px;text-align:left;font-size:9pt}.kyb th{background:#e8eef6}"
    + ".kyb tr.kyb-schlecht td{background:#fbe3e3}</style>"
    + "<div class='inhalt kyb'>"
    + "<h1><span>Messbericht Keyence</span>" + (m.ergebnis ? "<span class='kyb-urteil' style='color:" + farbe(u) + "'>" + h(m.ergebnis) + "</span>" : "") + "</h1>"
    + "<div class='kyb-kf'>" + felder.filter(([, x]) => x).map(([n, x]) => "<div><small>" + h(n) + "</small>" + h(x) + "</div>").join("") + "</div>"
    + (zeilen.length
      ? "<table><thead><tr>" + namen.map((n) => "<th>" + h(n) + "</th>").join("") + "</tr></thead><tbody>"
        + zeilen.map((z) => {
          const zu = urteil(z[breite - 1]);
          return "<tr" + (zu === "schlecht" ? " class='kyb-schlecht'" : "") + ">" + namen.map((_, i) => "<td"
            + (i === breite - 1 && zu ? " style='color:" + farbe(zu) + ";font-weight:700'" : "") + ">" + h(z[i]) + "</td>").join("") + "</tr>";
        }).join("") + "</tbody></table>"
      : "<p>Keine Messwerte im Bericht.</p>")
    + "</div>";
}

// Ein Bericht als PDF mit dem Briefkopf (Knopf „Bericht“)
export async function keyencePdf(m) {
  const [{ blattPdf }, { STIL, briefkopf }] = await Promise.all([import("../seiten/qs/achtdPdf.js"), import("../seiten/qs/achtdBlatt.js")]);
  return blattPdf("<style>" + STIL + "</style>" + briefkopf() + keyenceHtml(m), "Messbericht Keyence " + (m.hoco_nr || "") + " · " + messZeit(m.gemessen_am));
}

// Prüfprotokolle einer HOCO Nr. zum Zuweisen, das neuste zuerst
export async function protokolleFuerHoco(hoco) {
  if (!hoco) return [];
  const r = await alt.zeitlimit(alt.db.from("pruefprotokolle").select("id,hoco_nr,fa_nr,kopf,datum,abgeschlossen_am")
    .eq("hoco_nr", hoco).order("datum", { ascending: false }).limit(40), 15000, "Prüfprotokolle");
  if (r.error) throw r.error;
  return r.data || [];
}

// Bericht einem Protokoll anfügen oder wegnehmen; mit Rückgängig
// zusatz: Kopf-Zusatz, z. B. { aenderung_grund } bei abgeschlossenen Protokollen (seit 1.1180.0)
export async function keyenceZuweisen(p, mid, an, zusatz = {}) {
  const alt_ = Array.isArray((p.kopf || {}).keyence) ? p.kopf.keyence : [];
  const neu = an ? (alt_.includes(mid) ? alt_ : [...alt_, mid]) : alt_.filter((x) => x !== mid);
  const kopf = { ...(p.kopf || {}), ...zusatz, keyence: neu };
  const { error } = await alt.db.from("pruefprotokolle").update({ kopf }).eq("id", p.id);
  if (error) throw error;
  alt.merkeSchritt(an ? "Keyence-Bericht angefügt" : "Keyence-Bericht entfernt",
    alt.rueckSetz("pruefprotokolle", { kopf: p.kopf || {} }, { id: p.id }));
  return kopf;
}

// Mehrere Berichte auf einmal (seit 1.1014.0, Wunsch Patrick 2. Dezember 2026:
// „zuerst mehrere anwählen können, dann hinzufügen, drucken, dass sie kommen“).
// Ein PDF mit allen gewählten Berichten, jeder auf eigener Seite, älteste zuerst.
export async function keyencePdfMehrere(liste) {
  if (liste.length === 1) return keyencePdf(liste[0]);
  const [{ blattPdf }, { STIL, briefkopf }] = await Promise.all([import("../seiten/qs/achtdPdf.js"), import("../seiten/qs/achtdBlatt.js")]);
  const sortiert = [...liste].sort((a, b) => String(a.gemessen_am || "").localeCompare(String(b.gemessen_am || "")));
  const hocos = [...new Set(sortiert.map((m) => m.hoco_nr).filter(Boolean))];
  return blattPdf("<style>" + STIL + "</style>" + briefkopf()
    + sortiert.map((m, i) => (i ? "<div class='pdf-neue-seite'></div>" : "") + keyenceHtml(m)).join(""),
    "Messberichte Keyence " + hocos.join(", ") + " · " + sortiert.length + " Berichte");
}

// Mehrere Berichte in einem Schritt einem Protokoll anfügen (ein Speichern,
// ein Rückgängig). Gibt den neuen Kopf zurück.
export async function keyenceZuweisenMehrere(p, mids, zusatz = {}) {
  const alt_ = Array.isArray((p.kopf || {}).keyence) ? p.kopf.keyence : [];
  const neu = [...alt_, ...mids.filter((x) => !alt_.includes(x))];
  const kopf = { ...(p.kopf || {}), ...zusatz, keyence: neu };
  const { error } = await alt.db.from("pruefprotokolle").update({ kopf }).eq("id", p.id);
  if (error) throw error;
  alt.merkeSchritt(mids.length === 1 ? "Keyence-Bericht angefügt" : mids.length + " Keyence-Berichte angefügt",
    alt.rueckSetz("pruefprotokolle", { kopf: p.kopf || {} }, { id: p.id }));
  return kopf;
}
