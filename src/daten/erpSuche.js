// =================================================================
//  SUCHE OBEN AUCH IM HOFER-ERP (seit 1.1082.0, Wunsch Patrick
//  4. Dezember 2026: „wenn man das nutzt soll man wählen können, ob man
//  nicht auch im ERP suchen will, und es dann was dazu aufmacht oder
//  vorschlägt, wenn es mehrere Sachen gibt“).
//  Sucht gezielt beim Server (nicht das ganze ERP laden, das wäre für ein
//  Suchfeld viel zu viel): Artikel, Kunden und Lieferanten, Belege (nach
//  Nummer, „Ihre Nr.“ und nach dem Namen des Kunden bzw. Lieferanten).
//  Nur, wer das ERP sieht (Knopf ERP oben, nie Externe), und nur die
//  Bereiche, die seine ERP-Gruppe sehen darf. Ein Treffer öffnet die
//  ERP-App gleich beim richtigen Fenster.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { erpBereichDarf, gruppenLaden } from "./erpRechte.js";
import { erpArtikelOeffnen, erpBelegOeffnen, erpZielOeffnen } from "../seiten/erp/erpFenster.js";

const EINSTELLUNG = "sucheMitErp";
const BELEGNAME = { auftrag: "Auftrag", proforma: "Proforma", fertigung: "Fertigungsauftrag", bestellung: "Bestellung",
  lieferschein: "Lieferschein", rechnung: "Rechnung", gutschrift: "Gutschrift" };
const BELEG_BEREICH = { auftrag: "auftrag", proforma: "auftrag", fertigung: "fertigung", bestellung: "bestellung",
  lieferschein: "lieferschein", rechnung: "rechnung", gutschrift: "rechnung" };
const ARTNAME = { hofer: "Hofer + Co Artikel", rohmaterial: "Rohmaterial", werkzeug: "Werkzeug" };

// Darf diese Person überhaupt im ERP suchen? Gleich wie der Knopf ERP oben
export function erpSucheMoeglich() {
  try { return !!(alt.erpKnopfSehen && alt.erpKnopfSehen()); } catch (f) { return false; }
}
// Der Haken „auch im HOFER-ERP“ bleibt je Person gemerkt
// (gespeichert als Text, darum mit "ja" vergleichen; "false" wäre sonst wahr)
export const erpSucheAn = () => erpSucheMoeglich() && String(alt.einstellungWert(EINSTELLUNG, "")) === "ja";
export const erpSucheSetzen = (an) => alt.einstellungAblegen(EINSTELLUNG, an ? "ja" : "nein");

// Zeichen, die im Filter des Servers etwas bedeuten, fallen weg
const sauber = (w) => String(w || "").replace(/[,()*%\\"']/g, " ").trim();
const woerterVon = (text) => String(text || "").toLowerCase().split(/\s+/).map(sauber).filter(Boolean);
const passt = (woerter, felder) => {
  const t = felder.map((f) => String(f || "")).join(" ").toLowerCase();
  return woerter.every((w) => t.includes(w));
};
const datum = (d) => (d && alt.kurzDatum ? alt.kurzDatum(d) : d || "");

function antwort(r, was) {
  if (r.error) throw new Error("HOFER-ERP (" + was + "): " + (r.error.message || r.error));
  return r.data || [];
}

// Liefert Einträge wie die Seitensuche: { gruppe, zeichen, titel, zeile, erp: { art, … } }
export async function erpSuchen(text) {
  const woerter = woerterVon(text);
  if (!woerter.length || String(text).trim().length < 2) return [];
  await gruppenLaden().catch(() => null);
  // Beim Server mit dem längsten Wort suchen, die übrigen Wörter prüft danach die App
  const w = woerter.slice().sort((a, b) => b.length - a.length)[0];
  const m = "*" + w + "*";
  const db = alt.db;
  const zl = (p, was) => alt.zeitlimit(p, 10000, "ERP-Suche " + was);
  const artikelDarf = ["artikel", "stamm", "kalk"].some((b) => erpBereichDarf(b));
  const stammDarf = erpBereichDarf("stamm");
  const belegArten = Object.keys(BELEG_BEREICH).filter((t) => erpBereichDarf(BELEG_BEREICH[t]));

  const [artikel, partner, belege] = await Promise.all([
    artikelDarf ? zl(db.from("erp_artikel").select("id,art,nr,idx,bezeichnung,zeichnung,aktiv,kunde_id")
      .or(`nr.ilike.${m},bezeichnung.ilike.${m},zeichnung.ilike.${m}`).order("nr").limit(40), "Artikel").then((r) => antwort(r, "Artikel")) : [],
    zl(db.from("erp_partner").select("id,art,nr,name,aktiv").or(`nr.ilike.${m},name.ilike.${m}`).order("nr").limit(40), "Partner")
      .then((r) => antwort(r, "Kunden")),
    belegArten.length ? zl(db.from("erp_belege").select("id,typ,nr,datum,status,partner_id,daten")
      .in("typ", belegArten).or(`nr.ilike.${m},daten->>ihre_nr.ilike.${m}`).order("datum", { ascending: false }).limit(40), "Belege")
      .then((r) => antwort(r, "Belege")) : [],
  ]);
  // Belege der gefundenen Kunden und Lieferanten (z. B. „Medela“ → deren Aufträge)
  const partnerIds = partner.map((p) => p.id).slice(0, 10);
  const belegeVonPartner = belegArten.length && partnerIds.length
    ? await zl(db.from("erp_belege").select("id,typ,nr,datum,status,partner_id,daten").in("typ", belegArten)
      .in("partner_id", partnerIds).order("datum", { ascending: false }).limit(30), "Belege").then((r) => antwort(r, "Belege")).catch(() => [])
    : [];
  // Namen der Kunden zu Artikeln und Belegen, die nicht schon gefunden sind
  const pMap = new Map(partner.map((p) => [p.id, p]));
  const fehlend = [...new Set([...artikel.map((a) => a.kunde_id), ...belege.map((b) => b.partner_id)].filter((id) => id && !pMap.has(id)))];
  if (fehlend.length) {
    const r = await zl(db.from("erp_partner").select("id,art,nr,name,aktiv").in("id", fehlend.slice(0, 100)), "Partner").catch(() => null);
    if (r && !r.error) (r.data || []).forEach((p) => pMap.set(p.id, p));
  }
  const pName = (id) => (pMap.get(id) || {}).name || "";

  const liste = [];
  artikel.filter((a) => passt(woerter, [a.nr, a.idx, a.bezeichnung, a.zeichnung, pName(a.kunde_id)]))
    // aktive zuerst, je Nr. der neuste Index
    .sort((a, b) => String(a.nr).localeCompare(String(b.nr)) || (b.aktiv !== false) - (a.aktiv !== false) || String(b.idx || "").localeCompare(String(a.idx || "")))
    .slice(0, 15).forEach((a) => liste.push({
      gruppe: "HOFER-ERP · Artikel", zeichen: "🔩", titel: a.nr + (a.idx ? " · Index " + a.idx : ""),
      zeile: [ARTNAME[a.art], a.bezeichnung && a.bezeichnung !== a.nr ? a.bezeichnung : "", a.zeichnung ? "Zeichnung " + a.zeichnung : "",
        pName(a.kunde_id), a.aktiv === false ? "inaktiv" : ""].filter(Boolean).join(" · "),
      erp: { art: "artikel", id: a.id, nr: a.nr, hofer: a.art === "hofer" },
    }));
  if (stammDarf) {
    partner.filter((p) => passt(woerter, [p.nr, p.name]))
      .slice(0, 10).forEach((p) => liste.push({
        gruppe: "HOFER-ERP · Kunden und Lieferanten", zeichen: p.art === "kunde" ? "👤" : "🏭", titel: p.name,
        zeile: [(p.art === "kunde" ? "Kunde " : "Lieferant ") + p.nr, p.aktiv === false ? "inaktiv" : ""].filter(Boolean).join(" · "),
        erp: { art: "partner", id: p.id },
      }));
  }
  const gesehen = new Set();
  belege.concat(belegeVonPartner)
    .filter((b) => !gesehen.has(b.id) && gesehen.add(b.id))
    .filter((b) => passt(woerter, [b.nr, (b.daten || {}).ihre_nr, pName(b.partner_id), BELEGNAME[b.typ]]))
    .sort((a, b) => String(b.datum || "").localeCompare(String(a.datum || "")))
    .slice(0, 15).forEach((b) => liste.push({
      gruppe: "HOFER-ERP · Belege", zeichen: "📝", titel: (BELEGNAME[b.typ] || b.typ) + " " + b.nr,
      zeile: [pName(b.partner_id), (b.daten || {}).ihre_nr ? "Ihre Nr. " + b.daten.ihre_nr : "", datum(b.datum), b.status].filter(Boolean).join(" · "),
      erp: { art: "beleg", id: b.id },
    }));
  return liste;
}

// Einen Treffer in der ERP-App öffnen
export function erpTrefferOeffnen(x) {
  const e = x && x.erp;
  if (!e) return;
  if (e.art === "beleg") return erpBelegOeffnen(e.id);
  if (e.art === "partner") return erpZielOeffnen("partner", e.id);
  // Hofer-Artikel wie aus dem Auftragsfenster über die Nummer (holt den aktiven mit dem neusten Index)
  if (e.hofer) return erpArtikelOeffnen(e.nr);
  return erpZielOeffnen("artikelid", e.id);
}

// Für die Suchfenster: sucht kurz nach dem letzten Tastendruck, ältere Antworten fallen weg
export function useErpSuche(text, an) {
  const [stand, setStand] = useState({ text: "", treffer: [], laedt: false });
  useEffect(() => {
    const t = String(text || "").trim();
    if (!an || t.length < 2) { setStand({ text: t, treffer: [], laedt: false }); return undefined; }
    let weg = false;
    setStand((s) => ({ ...s, laedt: true }));
    const uhr = setTimeout(() => {
      erpSuchen(t).then((treffer) => { if (!weg) setStand({ text: t, treffer, laedt: false }); },
        (f) => { if (!weg) { setStand({ text: t, treffer: [], laedt: false, fehler: alt.fehlertext ? alt.fehlertext(f) : String(f.message || f) }); } });
    }, 300);
    return () => { weg = true; clearTimeout(uhr); };
  }, [text, an]);
  return stand;
}
