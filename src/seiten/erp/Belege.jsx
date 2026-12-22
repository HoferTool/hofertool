// Test ERP: Belege. Aufträge (Einzel und Rahmen mit Lieferplan), daraus
// Fertigungsaufträge, Lieferscheine und Proforma; Bestellungen mit
// Wareneingang; Rechnungen aus Lieferscheinen, Gutschriften, Fibu-Export
// und Rückverfolgung über die Chargen.
// Warum alles über Bewegungen: Bestand, Liefermengen und Herkunft rechnet
// die App aus erp_bewegungen. So gibt es keinen zweiten Stand, der
// auseinanderlaufen kann, und jede Charge lässt sich zurückverfolgen.
import { planungshinweiseZeigen } from "../../teile/Planungshinweise.jsx";
import { useMassnahmen, RkListe } from "../../teile/RkMassnahmen.jsx";
import { punkteFuerArt } from "../../daten/rkMassnahmen.js";
import { fibuTaf, ansi, tafName } from "../../daten/fibuTaf.js";
import { kannOrdner, FIBU_ORDNER_ANZAHL, fibuOrdnerHolen, fibuOrdnerWaehlen, fibuOrdnerWeg, fibuAblegen } from "../../teile/fibuAblage.js";
import { useState, useRef, useEffect, useMemo, lazy, Suspense } from "react";
import { faStandAus, agArt } from "../../daten/faStand.js";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { unterlieferungFragen } from "../../teile/Dialoge.jsx";
import { rohmaterialEingangOeffnen } from "../../teile/RohmaterialEingang.jsx";
import { planwandAuftragZeigen, planwandAuftragWaehlen, planwandNeuOeffnen } from "../../teile/planwandZeigen.js";
import { erpApp } from "./erpFenster.js";
import { BESTELLARTEN, lpDrucken, stuecklisteHoco } from "./formulare.js";
import { beilagenFragen } from "./Beilagen.jsx";
import { faAusCharge, useEndkontrolleJeFa, endkontrolleProbleme } from "../../daten/endkontrolleStand.js";
import { Feld, Tabelle, Suche, passt, tun, formular, belegDrucken, abDrucken, lsDrucken, reDrucken, beDrucken, LagerEingabe, lagerStart, lagerAus, ohneSuche, sucheLeer, useListeAnzeigen } from "./teile.jsx";
import {
  allesLaden, einfuegen, aendern, loeschen, erpGeaendert, naechsteBelegNr, BELEGTYP, MWST, zahl, chf, mengeText, artikelText,
  partnerText, datumText, terminText, bestand, buchen, gebucht, gwFertig, folgePositionen, auftragsPosVon, gwLieferungen, gwGeliefert, belegSumme, chargeVerfolgen, hauptAdresse,
  posPe, posBetrag, peKurz, peZahl, preisFuerMenge, preisliste, PE_AUSWAHL, kwText, terminBereinigt, kwZuDatum, kwEingabe, kwTag, lagerName, posIdx, artikelIdxText,
  artikelSuchZusatz, artikelMaterial, naechstePos, posSchritt, unterpos, upBetrag, upVerrechnet, upRechnungZeilen, UP_ARTEN, identNr,
  belegNebenkosten, eingegangen, istBestellPos, rmEingaenge, rmGeliefert, posErledigt, posUnter, lsLieferdatum, DIREKT_ZA,
} from "../../daten/erp.js";
import { GFenster, KF, GTabelle, schliessenFragen, standText } from "./Stamm.jsx";
import { partnerFensterOeffnen } from "./PartnerFenster.jsx";
import { artikelFensterOeffnen, agFelder } from "./ArtikelFenster.jsx";
import { cockpitOeffnen } from "./Cockpit.jsx";
import { useNamen } from "./Bewegungen.jsx";

// Tabelle der beim Auftrag abgelegten Bestellungen fehlt noch (sql/erp-beleg-dateien.sql)
const fehltBelegDateien = (e) => /erp_beleg_dateien|schema cache|does not exist|42P01|PGRST205/i.test(String((e && (e.message || e.code)) || e));
import { ProtokolleGruppe } from "./ZaProtokolle.jsx";
import { BestellZertifikate, FaZertifikate, useZertifikateJeBestellung, useZertifikateJeFa, ZertLinks, ZertZelle } from "./Zertifikate.jsx";
import { useGewatecBelege, useGwAn, gwBelege, gwArtikel, gwListenZeilen, gwBestellArt, GwHaken, GwHinweis, GW_TYPEN,
  gwPartner, gwBetrag, gwStand, gwBelegOeffnen } from "./GewatecBelege.jsx";
import { vsZeile } from "./faDaten.js";
import { teilegewichtFragen } from "../../daten/teilegewicht.js";
import { PreisFeld } from "./PreisVorschlag.jsx";
import { BelegVerlauf, useErsteller } from "./BelegVerlauf.jsx";
import { AbrufAblage } from "./AbrufPdf.jsx";
import { abrufEinfuegen, indexGleich } from "../../daten/abrufPdf.js";

const heute = () => new Date().toISOString().slice(0, 10);
// Heute nach Ortszeit (Lieferdatum-Vorschlag: kurz nach Mitternacht nicht noch der Vortag wie in UTC)
const heuteOrt = () => { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
const mitPreis = (typ) => typ !== "lieferschein" && typ !== "fertigung";
const lagerText = (d, id) => lagerName(d.lagerMap.get(id));

// ---------- Stand eines Belegs ----------
// Gerechnet aus den Folgebelegen und Bewegungen, nicht gespeichert
// Termin und KW einer Position ziehen einander nach (Wunsch Patrick 25. November
// 2026). Bei Kunden mit Termin als KW wird termin_kw gespeichert, sonst steht
// die KW nur zum Ansehen und Eintippen da (_kw, wird nicht gespeichert), damit
// Drucke dort weiter das Datum zeigen.
// Eine eingetippte KW setzt bei Aufträgen den Freitag, bei Bestellungen den Montag.
function terminNachziehen(n, name, w, kw, typ) {
  if (name === "termin") { if (kw) n.termin_kw = w ? kwText(w) : ""; else delete n._kw; }
  if (name === "termin_kw" || name === "_kw") { const t = kwZuDatum(w, new Date(), kwTag(typ)); if (t) n.termin = t; }
  return n;
}
// feld(props) zeichnet ein Feld; als Funktion, nicht als Komponente, sonst
// verlöre das Feld beim Tippen den Fokus
function terminFelder(p, kw, setzen, feld) {
  const kwWert = kw ? p.termin_kw : (p._kw ?? (p.termin ? kwText(p.termin) : ""));
  const kwFeld = feld({ key: "kw", name: kw ? "termin_kw" : "_kw", label: kw ? "Termin KW" : "KW", wert: kwWert || "", platzhalter: "48", setzen: (w) => setzen(kw ? "termin_kw" : "_kw", kwEingabe(w)) });
  const datum = feld({ key: "d", name: "termin", label: "Termin", typ: "datum", wert: p.termin, setzen: (w) => setzen("termin", w) });
  return kw ? [kwFeld, datum] : [datum, kwFeld];
}

export function belegStand(d, b) {
  const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id || zahl(p.menge));
  const anteil = (fn) => {
    const soll = pos.reduce((s, p) => s + zahl(p.menge), 0);
    const ist = pos.reduce((s, p) => s + Math.min(zahl(p.menge), fn(p)), 0);
    if (!soll || !ist) return 0;
    return ist >= soll - 1e-9 ? 2 : 1;
  };
  if (b.status === "storniert") return ["storniert", "erp-blass"];
  // Aus dem alten ERP übernommener Verlauf: erledigt, zählt nirgends als offen
  if (b.status === "abgeschlossen") return ["abgeschlossen", "erp-gut"];
  if (b.typ === "auftrag") {
    const a = anteil((p) => folgePositionen(d, p.id, "lieferschein").reduce((s, x) => s + zahl(x.menge), 0));
    return [["offen", "teilgeliefert", "geliefert"][a], a === 2 ? "erp-gut" : ""];
  }
  if (b.typ === "bestellung") {
    // Im Gewatec ausgelieferte Positionen (erledigt_gewatec, seit 1.1220.0) gelten als ganz eingegangen
    const a = anteil((p) => (posErledigt(p) ? zahl(p.menge) : eingegangen(d, p)));
    return [["bestellt", "teilweise eingegangen", "eingegangen"][a], a === 2 ? "erp-gut" : ""];
  }
  if (b.typ === "fertigung") {
    const a = anteil((p) => gebucht(d, p.id, "fertig"));
    // Läuft oder rüstet der Auftrag auf der Planwand, ist der FA auch „in Arbeit“ (seit 1.911.1, Patrick:
    // „warum gibt es keine in Arbeit?“; vorher nur mit abgehaktem Arbeitsgang oder Buchung)
    const pw = ((b.daten || {}).planwand || {}).stand;
    const begonnen = pw === "laeuft" || pw === "ruesten" || d.bewegungen.some((x) => x.beleg_id === b.id) || ((b.daten || {}).ap || []).some((x) => x.erledigt_am);
    // Kein eigener Stand „fertig“ mehr (Patrick 1. Dezember 2026: „fertig kannst du vergessen, das interessiert
    // niemanden“): auch mit voller Menge eingelagert bleibt ein FA „teilweise fertig“, bis er abgeschlossen ist
    return [a >= 1 ? "teilweise fertig" : begonnen ? "in Arbeit" : "offen", ""];
  }
  if (b.typ === "lieferschein") {
    const a = anteil((p) => folgePositionen(d, p.id, "rechnung").reduce((s, x) => s + zahl(x.menge), 0));
    return [["nicht verrechnet", "teilweise verrechnet", "verrechnet"][a], a === 2 ? "erp-gut" : ""];
  }
  if (b.typ === "rechnung" || b.typ === "gutschrift") {
    return (b.daten || {}).fibu_am ? ["in Fibu", "erp-gut"] : ["offen", ""];
  }
  return [b.status || "offen", ""];
}

// Stände eines Fertigungsauftrags (belegStand); die Wahl der Häkchen bleibt, solange die Seite offen ist
const FA_STAENDE = ["offen", "in Arbeit", "teilweise fertig", "abgeschlossen", "storniert"];
let faStaende = FA_STAENDE.filter((w) => w !== "storniert");
// Zusatzfilter der FA-Übersicht (Patrick 1. Dezember 2026: „über checkbox za extern vorhanden und mit Spez.
// Verpackung filtern … alles mit Geb. Hoco und stulpsch. zählt nicht“)
let faFilter = { za: false, verp: false };
export const faMitZa = (b) => ((b.daten || {}).ap || []).some((ag) => ag.extern);
// Standard-Verpackung erkennen, auch geschrieben als „Gebinde HoCo“, „Geb.HoCo Nr.3“, „Einreihen HoCo blau“,
// „Stulpsch.“, „Stulpschachteln gross“ oder vertippt „Stupl. Schachteln“. Seit 1.988.1 auch Minigrip
// (auch „Minigripp“) und Schüttgut (Patrick: „minigripp und schüttgut zählen auch nicht für das filtern“)
const STANDARD_VERP = /h\s*o\s*-?\s*c\s*o|stu(lp|pl)|mini\s*-?\s*grip|sch[uü]e?ttgut/i;
// Steht eine fremde Verpackung drin (Renfer, Gebinde Kunde, Glutz, Gysin, Brieger), zählt sie immer, auch wenn
// daneben HoCo oder Stulpschachtel steht (Patrick 1. Dezember 2026: „sobald etwas mit renfer oder so steht, muss es kommen“)
const SPEZ_VERP = /renfer|kunde|glutz|gysin|brieger/i;
export const spezVerpackung = (text) => {
  const t = String(text || "").trim();
  return !!t && (SPEZ_VERP.test(t) || !STANDARD_VERP.test(t));
};
// Verpackungs- und Liefervorschrift des Artikels in der FA-Übersicht (Patrick 1. Dezember 2026:
// „zeige mir … die Texte von Verpackungsanweisung und Lieferanweisung an“)
function vsTexte(d, pos, k) {
  return [...new Set(pos.map((p) => vsZeile((((d.artikelMap.get(p.artikel_id) || {}).daten || {}).vorschriften || {})[k], " · ")).filter(Boolean))].join(" · ");
}
function vsZelle(d, pos, k) {
  const t = vsTexte(d, pos, k);
  return t ? <span className="erp-vs-zelle" data-erp-vs={k} title={t}>{t}</span> : "";
}
// Arbeitsgänge ZA extern in der Reihenfolge des Arbeitsplans, der nächste offene ist markiert
// (Patrick 1. Dezember 2026: „zeig mir hier in der liste auch die za extern arbeitsgänge an …
// markiere den der als nächstes kommt“). Erledigt rechnet faStandAus (Wareneingang über die volle Menge).
function zaTexte(b) {
  return ((b.daten || {}).ap || []).filter((ag) => agArt(ag) === "za").map((ag) => zaName(ag)).join(" · ");
}
const zaName = (ag) => String(ag.bez || ag.text || ag.code || "Arbeitsgang " + (ag.pos || "")).split("\n")[0].trim() + (ag.maschine ? " (" + ag.maschine + ")" : "");
function zaZelle(d, b) {
  if (!((b.daten || {}).ap || []).some((ag) => agArt(ag) === "za")) return "";
  const za = faStandAus(d, b).ap.filter((x) => x.art === "za");
  if (!za.length) return "";
  const n = b.status === "abgeschlossen" || b.status === "storniert" ? -1 : za.findIndex((x) => !x.fertig);
  return <span className="erp-za-zelle" data-erp-za="">{za.map((x, k) => (
    <span key={k} className={"erp-za" + (x.fertig ? " erp-za--fertig" : "") + (k === n ? " erp-za--naechst" : "")}
      data-erp-za-ag={x.pos || k} data-erp-za-naechst={k === n ? "" : undefined} title={(x.bez || "") + (x.fertig ? " (erledigt)" : k === n ? " (kommt als Nächstes)" : "")}>
      {x.fertig ? "✓ " : k === n ? "▶ " : ""}{zaName(x)}</span>))}</span>;
}
function faMitSpezVerp(d, b) {
  return (d.posJe.get(b.id) || []).some((p) => {
    const a = d.artikelMap.get(p.artikel_id);
    return a && spezVerpackung((((a.daten || {}).vorschriften) || {}).verpackung);
  });
}

// Zustand des Auftrags auf der Planwand mit demselben Zeichen wie auf dem Balken
// (○ Geplant, 🔧 Rüsten, ▶ Läuft, ✔ Fertig) und Maschine (seit 1.914.0, Wunsch Patrick
// 27. November 2026: „in der Liste der FAs den Status und auch das Symbol“)
export function planwandZelle(b) {
  const pw = (b.daten || {}).planwand;
  if (!pw || !pw.stand) return "";
  const z = (alt.PLANSTATUS || {})[pw.stand] || { name: pw.stand, zeichen: "" };
  const masch = pw.maschine || pw.maschine_nr;
  return <span className={"erp-pw erp-pw--" + pw.stand} data-erp-pw={pw.stand}>{z.zeichen} {z.name}{masch ? " · " + masch : ""}</span>;
}

// Art einer Bestellung (seit 1.913.0, Wunsch Patrick 27. November 2026: „in Bestellungen filtern nach
// Rohmaterial und ZA extern“): ZA extern = Zusatzarbeit extern (Fremdleistung), d. h. ein Hofer-Artikel
// geht zum Lieferanten, oder aus dem Gewatec als Fremdleistung übernommen
const BE_ARTEN = [["roh", "Rohmaterial"], ["za", "ZA extern"], ["andere", "Andere"]];
let beArten = BE_ARTEN.map(([w]) => w);
export function bestellArt(d, b) {
  const pos = d.posJe.get(b.id) || [];
  const arten = pos.map((p) => (d.artikelMap.get(p.artikel_id) || {}).art);
  if ((b.daten || {}).fremdleistung || arten.includes("hofer")) return "za";
  if (arten.includes("rohmaterial")) return "roh";
  return "andere";
}

// Aktuelle Stückzahl je Planwand-Auftrag: letzter Zählerstand (production_records.quantity ist der
// Gesamtzähler seit Auftragsbeginn), wie in „Fertigung einlagern / abschliessen“. null = lädt noch.
export function useStueckzahlen(jobIds, an = true) {
  const [stk, setStk] = useState(null);
  const schluessel = an ? jobIds.join(",") : "";
  useEffect(() => {
    if (!an) return undefined;
    let weg = false;
    (async () => {
      const m = new Map();
      for (let i = 0; i < jobIds.length; i += 100) {
        const r = await alt.db.from("production_records").select("job_id, quantity, record_date")
          .in("job_id", jobIds.slice(i, i + 100)).order("record_date", { ascending: false });
        ((r && r.data) || []).forEach((x) => { if (!m.has(x.job_id)) m.set(x.job_id, Number(x.quantity) || 0); });
      }
      if (!weg) setStk(m);
    })().catch(() => { if (!weg) setStk(new Map()); });
    return () => { weg = true; };
  }, [schluessel]);
  return stk;
}

// ---------- Liste je Belegart ----------
// mitStk (FA Übersicht in der Logistik, seit 1.995.3, Patrick 1. Dezember 2026: „zeige mir die aktuelle
// Stückzahl direkt vor der FA-Menge an“): Spalte „Stückzahl“ vor „Menge“
// Seit 1.999.2 auch im Reiter Fertigung („zeig die aktuelle Stückzahl in der Liste der FAs im Reiter Fertigung auch an“)
// Kunden-Artikelnr. (Ident-Nr. Kunde) und Zeichnungsnr. der Artikel einer Liste von Positionen
// (seit 1.1053.0, Patrick 3. Dezember 2026: „im reiter auftrag auch nach kunden artikel nr und
// zeichnungsnummer suchen können, diese sollen in der liste auch stehen“, „auch die teilebezeichnung“).
// Der ERP-Artikel ist führend.
function kundenNummern(d, pos) {
  const ka = new Set(), zn = new Set(), bz = new Set(), mt = [], mat = new Set();
  pos.forEach((x) => {
    const a = d.artikelMap.get(x.artikel_id);
    if (!a) return;
    const ad = a.daten || {};
    const k = identNr(a);
    if (k) ka.add(k);
    if (a.zeichnung) zn.add(String(a.zeichnung).trim());
    if (a.bezeichnung) bz.add(String(a.bezeichnung).trim());
    mt.push(artikelSuchZusatz(d, a));
    const m = artikelMaterial(d, a);
    if (m) mat.add(m);
  });
  return { ka: [...ka], zn: [...zn], bz: [...bz], mt: mt.join(" "), mat: [...mat] };
}
// Auftrag nach Nummer, je Datenstand einmal als Map aufgebaut
const auNrCache = new WeakMap();
function auftragNachNr(d, nr) {
  let m = auNrCache.get(d.belege);
  if (!m) { m = new Map(d.belege.filter((b) => b.typ === "auftrag").map((b) => [String(b.nr), b])); auNrCache.set(d.belege, m); }
  return m.get(nr);
}
// Lieferschein-, Auftrags- und Bestellnummern (Kunde) einer Rechnung: aus den Positionen (daten.ls), über die
// Bezüge zurück und aus dem Gewatec (daten.gw_ls)
function reBezug(d, b) {
  const ls = new Set(((b.daten || {}).gw_ls || []).map(String)), au = new Set(), best = new Set();
  const dazu = (vb, q) => {
    if (vb.typ === "lieferschein") ls.add(String(vb.nr));
    else if (vb.typ === "auftrag") au.add(String(vb.nr));
    if ((vb.daten || {}).ihre_nr) best.add(String(vb.daten.ihre_nr));
    if (q && (q.daten || {}).ihre_nr) best.add(String(q.daten.ihre_nr));
  };
  if ((b.daten || {}).ihre_nr) best.add(String(b.daten.ihre_nr));
  (d.posJe.get(b.id) || []).forEach((x) => {
    const xd = x.daten || {};
    if (xd.ls) ls.add(String(xd.ls));
    if (xd.gw_ls) ls.add(String(xd.gw_ls));
    // Kette Rechnung → Lieferschein → Auftrag: auch Auftragsnr. und Bestellnr. des Kunden
    // („und in rechnungen auch auftragsnummer und bestellnummer kunde“, Patrick 3. Dezember 2026)
    let q = x, tiefe = 0;
    while (q && tiefe++ < 4) {
      q = auftragsPosVon(d, q);
      const vb = q && d.belegMap.get(q.beleg_id);
      if (!vb) break;
      dazu(vb, q);
    }
    // Aus dem Gewatec übernommene Rechnungen: deren Lieferscheine hängen oft nicht am Auftrag, die
    // Auftragsnr. steht aber in der Rechnungsposition (gewatec.ABID). Damit fehlt die Spalte „Auftrag“
    // nicht mehr (seit 1.1190.2, Patrick 12. Dezember 2026: „warum steht hier nicht bei jeder zeile ein auftrag?“)
    const g = xd.gewatec || {};
    if (g.ABID) {
      const ab = auftragNachNr(d, String(g.ABID));
      if (ab) {
        const abPos = (d.posJe.get(ab.id) || []).find((y) => String(y.pos) === String(g.ABPosNr || ""));
        dazu(ab, abPos);
      } else au.add(String(g.ABID));
    }
  });
  for (let bz = b.bezug_id && d.belegMap.get(b.bezug_id), t = 0; bz && t < 4; bz = bz.bezug_id && d.belegMap.get(bz.bezug_id), t++) dazu(bz);
  return { ls: [...ls], au: [...au], best: [...best] };
}
// Auftrags-, FA- und Bestellnummern eines Lieferscheins (seit 1.1206.0, Patrick 13. Dezember 2026: „in der
// suchleiste lieferscheine soll auch die auftragsnummer und die fa nr stehen“). Auftrag über die Positionen
// (auch daten.auftrag_offen der Gewatec-Lieferscheine); FA: Charge = FA-Nr., sonst FAs zur Auftragsposition,
// sonst FAs zum Auftrag mit demselben Artikel. Die Zuordnungen je Datenstand einmal aufgebaut.
const faCache = new WeakMap();
function faZuordnung(d) {
  let c = faCache.get(d.belege);
  if (c) return c;
  c = { nr: new Set(), jeAp: new Map(), jeAb: new Map() };
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  for (const f of d.belege) {
    if (f.typ !== "fertigung") continue;
    c.nr.add(String(f.nr));
    for (const q of d.posJe.get(f.id) || []) {
      if (q.bezug_id) add(c.jeAp, q.bezug_id, String(f.nr));
      if (f.bezug_id) add(c.jeAb, f.bezug_id + "/" + q.artikel_id, String(f.nr));
    }
  }
  faCache.set(d.belege, c);
  return c;
}
// Je Lieferschein-Position (seit 1.1207.0 eine Zeile je Position in der Liste)
function lsPosBezug(d, x) {
  const au = new Set(), fa = new Set(), best = new Set();
  const fz = faZuordnung(d);
  const ap = auftragsPosVon(d, x);
  const ab = ap && d.belegMap.get(ap.beleg_id);
  if (ab && ab.typ === "auftrag") {
    au.add(String(ab.nr));
    if ((ab.daten || {}).ihre_nr) best.add(String(ab.daten.ihre_nr).trim());
  }
  const ch = String((x.daten || {}).charge || "").trim();
  if (ch && fz.nr.has(ch)) fa.add(ch);
  else {
    const f = (ap && fz.jeAp.get(ap.id)) || (ab && fz.jeAb.get(ab.id + "/" + x.artikel_id));
    if (f) f.forEach((n) => fa.add(n));
  }
  return { au: [...au], fa: [...fa], best: [...best] };
}
function lsBezug(d, b) {
  const au = new Set(), fa = new Set(), best = new Set();
  for (const x of d.posJe.get(b.id) || []) {
    const l = lsPosBezug(d, x);
    l.au.forEach((v) => au.add(v)); l.fa.forEach((v) => fa.add(v)); l.best.forEach((v) => best.add(v));
  }
  return { au: [...au], fa: [...fa], best: [...best] };
}
// Bestellnr. des Kunden (bzw. AB des Lieferanten): Kopf, dazu bei Aufträgen die Bemerkungen der Abrufe im Lieferplan
function bestellNummern(b, pos) {
  const n = new Set();
  if ((b.daten || {}).ihre_nr) n.add(String(b.daten.ihre_nr).trim());
  pos.forEach((x) => ((x.daten || {}).abrufe || []).forEach((a) => { if (a.bemerkung && String(a.bemerkung).trim()) n.add(String(a.bemerkung).trim()); }));
  return [...n];
}
const kurzListe = (l) => l.slice(0, 3).join(", ") + (l.length > 3 ? " …" : "");

export function BelegListe({ d, neu, typ, ohneNeu, hinweis, mitStk }) {
  const [suche, setSuche] = useState("");
  const [nurOffen, setNurOffen] = useState(false);
  // Fertigung zeigt gleich alle FAs, Häkchen je Stand wählen, was man sieht
  // (seit 1.909.0, Wunsch Patrick 27. November 2026: „nicht nur die Suchtreffer, sondern alle, mit Checkboxen“)
  const mitStand = typ === "fertigung";
  const [staende, setStaende] = useState(() => new Set(faStaende));
  const [zf, setZf] = useState(() => ({ ...faFilter }));
  const zfUm = (k, an) => setZf((v) => { const n = { ...v, [k]: an }; faFilter = n; return n; });
  const standUm = (w, an) => setStaende((v) => { const n = new Set(v); if (an) n.add(w); else n.delete(w); faStaende = [...n]; return n; });
  const mitArt = typ === "bestellung";
  const zertJe = useZertifikateJeBestellung(mitArt);
  // Zertifikat-Spalte vor „Stand“ (letzte Spalte), auch bei den Gewatec-Zeilen
  // Bei den FAs (auch FA Übersicht in der Logistik) seit 1.1167.0 über die Bestellnummern der Planwand
  const mitFaZert = typ === "fertigung";
  const mitZert = (zeile, nr) => (mitArt || mitFaZert ? { ...zeile, zellen: zeile.zellen.slice(0, -1).concat([mitArt ? <ZertLinks liste={zertJe.get(String(nr))} /> : <ZertZelle liste={zertFa(nr)} />], zeile.zellen.slice(-1)) } : zeile);
  const [arten, setArten] = useState(() => new Set(beArten));
  const artUm = (w, an) => setArten((v) => { const n = new Set(v); if (an) n.add(w); else n.delete(w); beArten = [...n]; return n; });
  const t = BELEGTYP[typ];
  // Bestellungen sind wenige: wie Fertigung gleich alle zeigen, gefiltert mit den Häkchen
  const [listeAn, listeHaken] = useListeAnzeigen("belege-" + typ);
  const warten = !mitStand && !mitArt && ohneSuche(suche) && !nurOffen && !listeAn;
  // Alte Belege aus dem Gewatec (seit 1.958.0, Wunsch Patrick 28. November 2026: „ich sehe nur sehr
  // wenige bestellungen im hofertool für rohmaterial. es wäre jetzt zeit zum alle bewegungsdaten holen“).
  // Nur zum Ansehen, nie bei „Nur offene“; bei Bestellungen von Anfang an an.
  const mitGw = !!GW_TYPEN[typ];
  const [gwAn, setGwAn] = useGwAn(typ, typ === "bestellung");
  const [gwAnzahl, setGwAnzahl] = useState(400);
  const mitKunde = typ === "auftrag";
  const mitLs = typ === "rechnung" || typ === "gutschrift";
  const mitAuFa = typ === "lieferschein";
  // Gewatec-Zeilen sucht der Server: Artikel, deren Kunden-Artikel- oder Zeichnungsnr. passt, mitschicken
  const kundenTreffer = useMemo(() => {
    const w = String(suche || "").trim().replace(/[,()*%]/g, " ").split(/\s+/)[0];
    // Bestellungen auch nach der Werkstoff-Nr. des Rohmaterials (seit 1.1201.0, Patrick 12. Dezember 2026)
    if (!(mitKunde || mitArt || mitAuFa) || !w) return [];
    const kl = w.toLowerCase();
    return [...d.artikelMap.values()].filter((a) => {
      const ad = a.daten || {};
      return [ad.kunden_nr, ad.ident, a.zeichnung, a.bezeichnung, artikelSuchZusatz(d, a)].some((v) => v && String(v).toLowerCase().includes(kl));
    }).map((a) => a.id);
  }, [d, suche, mitKunde, mitArt, mitAuFa]);
  const gw = useGewatecBelege({ an: mitGw && gwAn && !warten && !nurOffen, typen: [typ], suche, anzahl: gwAnzahl, artikelIds: kundenTreffer });
  // Alles, wonach die Suche findet, steht auch als Spalte in der Liste (seit 1.1054.0, Patrick 3. Dezember 2026:
  // „zeig mir in der liste alles an wonach auch gesucht werden kann … so wie du in den aufträgen 3 spalten hinzugefügt hast“)
  const bestName = t.partner === "lieferant" ? "AB Lieferant" : "Bestellnr. Kunde";
  const mitBest = typ !== "fertigung";
  const zusatzKopf = (mitKunde ? ["Bezeichnung", "Kunden-Art.-Nr.", "Zeichnungsnr.", "Material"] : [])
    .concat(mitLs ? ["Lieferschein", "Auftrag"] : []).concat(mitAuFa ? ["Auftrag", "FA Nr."] : []).concat(mitBest ? [bestName] : []);
  const zusatzZellen = (b, pos) => {
    const z = [];
    if (mitKunde) {
      const k = kundenNummern(d, pos);
      z.push(<span data-erp-bezeichnung="">{kurzListe(k.bz)}</span>, <span data-erp-kunden-art="">{kurzListe(k.ka)}</span>,
        <span data-erp-zeichnung="">{kurzListe(k.zn)}</span>, <span data-erp-material="">{kurzListe(k.mat)}</span>);
    }
    const r = mitLs ? reBezug(d, b) : null;
    if (r) z.push(<span data-erp-re-ls="">{kurzListe(r.ls)}</span>, <span data-erp-re-auftrag="">{kurzListe(r.au)}</span>);
    const l = mitAuFa ? lsBezug(d, b) : null;
    if (l) z.push(<span data-erp-ls-auftrag="">{kurzListe(l.au)}</span>, <span data-erp-ls-fa="">{kurzListe(l.fa)}</span>);
    const mehr = r ? r.best : l ? l.best : [];
    if (mitBest) z.push(<span data-erp-bestellnr="">{kurzListe([...new Set(mehr.concat(bestellNummern(b, pos)))])}</span>);
    return z;
  };
  // Gewatec-Zeilen: dieselben Spalten aus den Gewatec-Angaben
  const gwZusatz = (pos) => {
    const z = [];
    if (mitKunde) { const k = kundenNummern(d, pos); z.push(kurzListe(k.bz), kurzListe(k.ka), kurzListe(k.zn), kurzListe(k.mat)); }
    const u = (f) => [...new Set(pos.map(f).filter(Boolean).map(String))];
    if (mitLs) z.push(kurzListe(u((x) => x.bezug)), "");
    if (mitAuFa) z.push(kurzListe(u((x) => x.bezug)), "");
    if (mitBest) z.push(kurzListe(u((x) => x.ihre_nr)));
    return z;
  };
  const kundenText = (pos) => { const k = kundenNummern(d, pos); return [k.ka.join(" "), k.zn.join(" "), k.bz.join(" "), k.mt].join(" "); };
  const gwListe = gwBelege(d, gw.zeilen).filter((b) => !mitArt || arten.has(gwBestellArt(d, b)))
    .filter((b) => passt(suche, [b.nr, b.partner, b.pos.map((z) => (z.artikelcode || "") + " " + (z.text || "") + " " + (z.charge || "") + " " + (mitLs || mitAuFa ? z.bezug || "" : "")).join(" "),
      mitKunde || mitArt || mitAuFa ? kundenText(b.pos) : "", datumText(b.datum)].join(" ")));
  const liste = warten ? [] : d.belege.filter((b) => b.typ === typ).filter((b) => {
    const p = d.partnerMap.get(b.partner_id) || {};
    // Auch die Bemerkungen im Lieferplan, dort stehen z. B. bei 10007 die Bestellnummern der Abrufe (Patrick 30. November 2026)
    const pos = (d.posJe.get(b.id) || []).map((x) => artikelText(d.artikelMap.get(x.artikel_id)) + " " + (x.text || "") + " "
      + ((x.daten || {}).abrufe || []).map((a) => a.bemerkung || "").join(" ")).join(" ");
    const vs = mitStand ? vsTexte(d, d.posJe.get(b.id) || [], "verpackung") + " " + vsTexte(d, d.posJe.get(b.id) || [], "liefer") + " " + zaTexte(b) : "";
    const kn = mitKunde || mitArt || mitAuFa ? kundenText(d.posJe.get(b.id) || []) : "";
    // Rechnungen auch nach der Lieferscheinnummer (seit 1.1053.0, Patrick 3. Dezember 2026)
    const lsNr = mitLs ? (() => { const r = reBezug(d, b); return r.ls.concat(r.au, r.best).join(" ") + " " + ((b.daten || {}).text || ""); })()
      : mitAuFa ? (() => { const l = lsBezug(d, b); return l.au.concat(l.fa, l.best).join(" "); })() : "";
    return passt(suche, [b.nr, p.nr, p.name, (b.daten || {}).ihre_nr, pos, vs, kn, lsNr, datumText(b.datum)].join(" "));
  }).map((b) => ({ b, stand: belegStand(d, b) }))
    .filter((x) => !nurOffen || !/^(geliefert|eingegangen|fertig|verrechnet|in Fibu|storniert|abgeschlossen)$/.test(x.stand[0]))
    .filter((x) => !mitStand || staende.has(x.stand[0]))
    .filter((x) => !mitStand || ((!zf.za || faMitZa(x.b)) && (!zf.verp || faMitSpezVerp(d, x.b))))
    .filter((x) => !mitArt || arten.has(bestellArt(d, x.b)))
    // Neuste Nr. oben (Fertigung, Bestellungen)
    .sort((x, y) => (mitStand || mitArt || listeAn ? String(y.b.nr).localeCompare(String(x.b.nr)) : 0));
  const zertFa = useZertifikateJeFa(d, mitFaZert ? liste.map((x) => x.b.nr).concat(gwListe.map((g) => g.nr)) : [],
    mitFaZert ? gwListe.flatMap((g) => g.pos.map((z) => [g.nr, gwArtikel(d, z)])) : []);
  const stkAn = !!mitStk && typ === "fertigung";
  const stk = useStueckzahlen([...new Set(liste.map((x) => ((x.b.daten || {}).planwand || {}).job_id).filter(Boolean))].sort(), stkAn);
  const stkZelle = (b) => {
    const j = ((b.daten || {}).planwand || {}).job_id;
    return stk == null ? "…" : j && stk.has(j) ? <span data-erp-fa-stk="">{mengeText(stk.get(j))}</span> : "–";
  };
  // Aufträge: eine Zeile je Position statt alles in einer Zeile (seit 1.1055.0, Patrick 3. Dezember 2026:
  // „unterteile in der suchliste für aufträge in auftragspositionen. sonst ist zu viel in einer zeile“).
  // Nr., Datum und Kunde stehen in jeder Zeile (Sortieren bleibt richtig), ab der zweiten Position grau.
  // Bei einer Suche nur die Positionen, auf die sie passt; passt sie nur zum Kopf (Nr., Kunde), alle.
  const posKopf = ["Nr.", "Pos.", "Datum", "Kunde", "Artikel", "Bezeichnung", "Kunden-Art.-Nr.", "Zeichnungsnr.", "Material", bestName, "Menge", "Offene Menge", "Preis CHF", "Netto CHF", "Stand"];
  // Preis pro Einheit je Position (seit 1.1318.0, Patrick 22. Dezember 2026: „in der suchliste bei aufträge muss auch
  // der preis pro einheit angezeigt werden“): wie im Positionsfenster mit der Preiseinheit dahinter („54.00 /100“).
  // Preise mit mehr als 2 Stellen (z. B. 0.355) zeigen bis 4 Stellen, sonst stünde ein falscher Preis da.
  const preisZelle = (preis, pe, pauschal) => {
    if (preis == null || preis === "") return "";
    const n = Number(preis) || 0;
    const zwei = Math.abs(n * 100 - Math.round(n * 100)) < 1e-6;
    const [g, k] = n.toFixed(4).replace(/0+$/, "").split(".");
    const t = zwei ? chf(n) : g.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + "." + k;
    return <span data-erp-preis="">{t + (pauschal ? " pauschal" : peZahl(pe) > 1 ? " " + peKurz(pe) : "")}</span>;
  };

  // Offene Menge je Position (seit 1.1197.0, Patrick 12. Dezember 2026: „in der auftragsliste soll auch eine spalte
  // mit der offenen menge angezeigt werden“): wie im Positionsfenster `auftragOffen`, also bei Rahmen mit Lieferplan
  // die noch offenen Fälligkeiten plus nicht Eingeplantes; storniert und abgeschlossen sind nicht mehr offen.
  const offenZelle = (b, x) => (!x ? "" : <span data-erp-offen="">{mengeText(/^(storniert|abgeschlossen)$/.test(b.status) ? 0 : auftragOffen(d, x))}</span>);
  const posBest = (b, x) => [...new Set([(b.daten || {}).ihre_nr, (x.daten || {}).ihre_nr, x.ihre_nr]
    .concat(((x.daten || {}).abrufe || []).map((a) => a.bemerkung)).filter((v) => v && String(v).trim()).map((v) => String(v).trim()))];
  const posPassend = (kopfText, pos, text) => {
    if (ohneSuche(suche) || pos.length < 2) return pos;
    const treffer = pos.filter((x) => passt(suche, kopfText + " " + text(x)));
    return treffer.length ? treffer : pos;
  };
  const posTextHt = (x) => [artikelText(d.artikelMap.get(x.artikel_id)), x.text || "", ((x.daten || {}).abrufe || []).map((a) => a.bemerkung || "").join(" "),
    (x.daten || {}).ihre_nr || "", kundenText([x])].join(" ");
  const posZeilenHt = (b, stand) => {
    const p = d.partnerMap.get(b.partner_id) || {};
    const alle = d.posJe.get(b.id) || [];
    const pos = posPassend([b.nr, p.nr, p.name, (b.daten || {}).ihre_nr, datumText(b.datum)].join(" "), alle, posTextHt);
    return (pos.length ? pos : [null]).map((x, i) => {
      const a = x && d.artikelMap.get(x.artikel_id);
      const ix = x && posIdx(d, x);
      const k = x ? kundenNummern(d, [x]) : { bz: [], ka: [], zn: [], mat: [] };
      return {
        key: b.id + ":" + (x ? x.id : ""), artikel: x ? x.artikel_id : null, klasse: stand[1] + (i ? " erp-pos-folge" : ""), klick: () => belegOeffnen(d, neu, b),
        zellen: [<b>{b.nr}</b>, x ? x.pos ?? "" : "", datumText(b.datum), partnerText(d.partnerMap.get(b.partner_id)) + (b.art === "rahmen" ? " · Rahmen" : ""),
          x ? (a ? a.nr + (ix ? " " + ix : "") : x.text || "") : "",
          <span data-erp-bezeichnung="">{k.bz.join(", ")}</span>, <span data-erp-kunden-art="">{k.ka.join(", ")}</span>,
          <span data-erp-zeichnung="">{k.zn.join(", ")}</span>, <span data-erp-material="">{k.mat.join(", ")}</span>,
          <span data-erp-bestellnr="">{kurzListe(x ? posBest(b, x) : posBest(b, {}))}</span>,
          x ? mengeText(zahl(x.menge)) : "", offenZelle(b, x), x ? preisZelle(x.preis, posPe(x), x.daten && x.daten.pauschal) : "", x ? chf(posBetrag(x)) : "", stand[0]],
      };
    });
  };
  // Lieferscheine: eine Zeile je Position wie bei den Aufträgen, mit Kunden-Art.-Nr. und Zeichnungsnr.
  // (seit 1.1207.0, Patrick 13. Dezember 2026: „die suchleiste der lieferscheine soll in lieferschein positionen
  // gesplittet sein, es soll auch die zeichnungsnummer und die kunden artikel nr angezeigt werden“).
  // Auftrag, FA Nr. und Bestellnr. stehen je Position. Die erste Zeile behält die Beleg-Id als Schlüssel.
  // Bezeichnung (Teilebezeichnung) seit 1.1278.0 (Patrick 17. Dezember 2026: „ich brauche in der suchleiste bei
  // lieferscheine noch die teilebezeichnung“): als Spalte und in der Suche, wie bei den Aufträgen
  const lsKopf = ["Nr.", "Pos.", "Datum", "Kunde", "Artikel", "Bezeichnung", "Kunden-Art.-Nr.", "Zeichnungsnr.", "Auftrag", "FA Nr.", bestName, "Menge", "Stand"];
  const posTextLs = (x) => { const l = lsPosBezug(d, x); return [artikelText(d.artikelMap.get(x.artikel_id)), x.text || "", (x.daten || {}).charge || "",
    kundenText([x]), l.au.join(" "), l.fa.join(" "), l.best.join(" ")].join(" "); };
  const posZeilenLs = (b, stand) => {
    const p = d.partnerMap.get(b.partner_id) || {};
    const alle = d.posJe.get(b.id) || [];
    const pos = posPassend([b.nr, p.nr, p.name, (b.daten || {}).ihre_nr, datumText(b.datum)].join(" "), alle, posTextLs);
    return (pos.length ? pos : [null]).map((x, i) => {
      const a = x && d.artikelMap.get(x.artikel_id);
      const ix = x && posIdx(d, x);
      const k = x ? kundenNummern(d, [x]) : { bz: [], ka: [], zn: [] };
      const l = x ? lsPosBezug(d, x) : { au: [], fa: [], best: [] };
      return {
        key: i ? b.id + ":" + x.id : b.id, artikel: x ? x.artikel_id : null, klasse: stand[1] + (i ? " erp-pos-folge" : ""), klick: () => belegOeffnen(d, neu, b),
        zellen: [<b>{b.nr}</b>, x ? x.pos ?? "" : "", datumText(b.datum), partnerText(d.partnerMap.get(b.partner_id)),
          x ? (a ? a.nr + (ix ? " " + ix : "") : x.text || "") : "",
          <span data-erp-bezeichnung="">{k.bz.length ? k.bz.join(", ") : x && !a ? "" : (x && x.text) || ""}</span>,
          <span data-erp-kunden-art="">{k.ka.join(", ")}</span>, <span data-erp-zeichnung="">{k.zn.join(", ")}</span>,
          <span data-erp-ls-auftrag="">{kurzListe(l.au)}</span>, <span data-erp-ls-fa="">{kurzListe(l.fa)}</span>,
          <span data-erp-bestellnr="">{kurzListe([...new Set(l.best.concat(bestellNummern(b, x ? [x] : [])))])}</span>,
          x ? mengeText(zahl(x.menge)) + (x.einheit && x.einheit !== "Stk" ? " " + x.einheit : "") : "", stand[0]],
      };
    });
  };
  const posZeilenGwLs = (b) => {
    const pos = posPassend([b.nr, b.partner, datumText(b.datum)].join(" "), b.pos,
      (z) => [z.artikelcode, z.text, z.charge, z.bezug, z.ihre_nr, kundenText([z])].filter(Boolean).join(" "));
    const stand = gwStand(b);
    return pos.map((z, i) => {
      const k = kundenNummern(d, [z]);
      return {
        key: b.key + ":" + i, artikel: z.artikel_id, klasse: "erp-gewatec" + (i ? " erp-pos-folge" : ""), klick: () => gwBelegOeffnen(d, b.typ, b.nr),
        zellen: [<b>{b.nr}</b>, (z.daten && z.daten.pos) || z.pos || "", datumText(b.datum), gwPartner(d, b), gwArtikel(d, z) || "",
          k.bz.length ? k.bz.join(", ") : z.text || "", k.ka.join(", "), k.zn.join(", "), z.bezug || "", "", z.ihre_nr || "",
          mengeText(Number(z.menge) || 0) + (z.einheit && z.einheit !== "Stk" ? " " + z.einheit : ""), stand],
      };
    });
  };
  const posZeilenGw = (b) => {
    const pos = posPassend([b.nr, b.partner, datumText(b.datum)].join(" "), b.pos,
      (z) => [z.artikelcode, z.text, z.charge, z.ihre_nr, kundenText([z])].filter(Boolean).join(" "));
    const stand = gwStand(b);
    return pos.map((z, i) => {
      const k = kundenNummern(d, [z]);
      return {
        key: b.key + ":" + i, artikel: z.artikel_id, klasse: "erp-gewatec" + (i ? " erp-pos-folge" : ""), klick: () => gwBelegOeffnen(d, b.typ, b.nr),
        zellen: [<b>{b.nr}</b>, (z.daten && z.daten.pos) || "", datumText(b.datum), gwPartner(d, b), gwArtikel(d, z) || "",
          k.bz.join(", "), k.ka.join(", "), k.zn.join(", "), k.mat.join(", "), kurzListe(posBest({}, z)),
          mengeText(Number(z.menge) || 0) + (z.einheit ? " " + z.einheit : ""), z.erledigt ? "0" : "", preisZelle(z.preis, z.preis_pro), chf(gwBetrag(z) || 0), stand],
      };
    });
  };
  return (
    <>
      <div className="mat-kopf">
        {!ohneNeu && <button className="knopf knopf--haupt" data-erp-neu={typ}
          onClick={() => belegOeffnen(d, neu, null, { typ })}>+ {t.name}</button>}
        {typ === "auftrag" && !(alt.istExtern && alt.istExtern()) && <AbrufAblage d={d} aussen={neu} />}
        <Suche wert={suche} setzen={setSuche} platzhalter={mitKunde ? "Nr., Kunde, Artikel, Bezeichnung, Kunden-Art.-Nr., Zeichnung, Material …"
          : mitLs ? "Nr., Kunde, Artikel, Lieferschein, Auftrag, Bestell-Nr. Kunde …"
          : mitAuFa ? "Nr., Kunde, Artikel, Bezeichnung, Kunden-Art.-Nr., Zeichnung, Auftrag, FA, Bestell-Nr. …" : "Nr., Kunde, Artikel …"} fokus />
        {!mitStand && <label className="feld-haken"><input type="checkbox" checked={nurOffen} onChange={(e) => setNurOffen(e.target.checked)} />
          <span>Nur offene</span></label>}
        {!mitStand && !mitArt && listeHaken}
        {mitGw && <GwHaken an={gwAn} setAn={setGwAn} st={gw} name={typ} />}
        {mitArt && BE_ARTEN.map(([w, text]) => <label key={w} className="feld-haken" data-erp-be-art={w}>
          <input type="checkbox" checked={arten.has(w)} onChange={(e) => artUm(w, e.target.checked)} /><span>{text}</span></label>)}
        {mitStand && FA_STAENDE.map((w) => <label key={w} className="feld-haken" data-erp-fa-stand={w}>
          <input type="checkbox" checked={staende.has(w)} onChange={(e) => standUm(w, e.target.checked)} /><span>{w}</span></label>)}
        {mitStand && <span className="erp-fa-zusatz">
          <label className="feld-haken" data-erp-fa-filter="za"><input type="checkbox" checked={zf.za} onChange={(e) => zfUm("za", e.target.checked)} /><span>ZA extern vorhanden</span></label>
          <label className="feld-haken" data-erp-fa-filter="verp" title="Ohne Gebinde HoCo und Stulpschachtel"><input type="checkbox" checked={zf.verp} onChange={(e) => zfUm("verp", e.target.checked)} /><span>Mit Spez. Verpackung</span></label></span>}
      </div>
      {hinweis && <p className="klein">{hinweis}</p>}
      {mitKunde ? <Tabelle name={"belege.pos." + typ} kopf={posKopf} lager={d}
        leer={warten ? sucheLeer(t.mehr) + " Oder „Nur offene“ anhaken." : "Keine " + t.mehr + " gefunden."}
        zeilen={liste.flatMap(({ b, stand }) => posZeilenHt(b, stand)).concat(gwListe.flatMap(posZeilenGw))} /> :
      mitAuFa ? <Tabelle name={"belege.pos." + typ} kopf={lsKopf} lager={d}
        leer={warten ? sucheLeer(t.mehr) + " Oder „Nur offene“ anhaken." : "Keine " + t.mehr + " gefunden."}
        zeilen={liste.flatMap(({ b, stand }) => posZeilenLs(b, stand)).concat(gwListe.flatMap(posZeilenGwLs))} /> :
      <Tabelle name={"belege." + typ} lager={d} kopf={["Nr.", "Datum", t.partner === "lieferant" ? "Lieferant" : "Kunde", "Artikel"].concat(zusatzKopf).concat(stkAn ? ["Stückzahl"] : []).concat([mitPreis(typ) ? "Netto CHF" : "Menge"])
          .concat(mitStand ? ["Verpackung", "Lieferanweisung", "ZA extern", "Planwand"] : []).concat(mitArt ? ["Zertifikat"] : mitFaZert ? ["Zertifikat / Prüfbericht"] : []).concat(["Stand"])}
        leer={warten ? sucheLeer(t.mehr) + " Oder „Nur offene“ anhaken." : "Keine " + t.mehr + " gefunden."}
        zeilen={liste.map(({ b, stand }) => {
          const pos = d.posJe.get(b.id) || [];
          const art = pos.map((x) => { const a = d.artikelMap.get(x.artikel_id); const ix = posIdx(d, x); return a ? a.nr + (ix ? " " + ix : "") : x.text; })
            .filter(Boolean);
          return mitZert({
            key: b.id, artikel: pos.map((x) => x.artikel_id), klasse: stand[1], klick: () => belegOeffnen(d, neu, b),
            zellen: [<b>{b.nr}</b>, datumText(b.datum), partnerText(d.partnerMap.get(b.partner_id)) + (b.art === "rahmen" ? " · Rahmen" : ""),
              art.slice(0, 3).join(", ") + (art.length > 3 ? " …" : ""),
              ...zusatzZellen(b, pos),
              ...(stkAn ? [stkZelle(b)] : []),
              mitPreis(typ) ? chf(belegSumme(d, b).netto) : mengeText(pos.reduce((s, x) => s + zahl(x.menge), 0))]
              .concat(mitStand ? [vsZelle(d, pos, "verpackung"), vsZelle(d, pos, "liefer"), zaZelle(d, b), planwandZelle(b)] : []).concat([typ === "fertigung" ? faStandZelle(d, b, stand[0]) : stand[0]]),
          }, b.nr);
        }).concat(gwListenZeilen(d, gwListe, typ, zusatzKopf.length ? gwZusatz : null).map((z, i) => mitZert(z, gwListe[i].nr)))} />}
      {mitGw && gwAn && !warten && !nurOffen && <GwHinweis st={gw} mehr={() => setGwAnzahl((n) => n + 1000)} />}
    </>
  );
}

// ---------- Fenster eines Belegs ----------
// vorlage: { typ, art, partner_id, bezug_id, daten, positionen } für neue Belege
// fokusPos: gleich bei dieser Position aufgehen wie nach einem Tipp darauf (seit 1.1002.0, aus der Planwand)
// abruf: aus einem Abruf-PDF (AbrufPdf.jsx, seit 1.1301.0) { datei, zeilen: [{ posId, neu, rot, gelb, … }] }:
// geht im Bearbeiten auf, die Fälligkeiten stehen schon drin, gespeichert wird erst mit Speichern
export function belegOeffnen(d, neu, b, vorlage, fokusPos, abruf) {
  fensterOeffnen((zu) => <BelegFenster start={d} id={b ? b.id : null} vorlage={vorlage || {}} aussen={neu} zu={zu} fokusPos={fokusPos || null} abruf={abruf || null} />);
}

function kopfAus(b) {
  return { typ: b.typ, nr: b.nr || "", partner_id: b.partner_id || "", art: b.art || "einzel", status: b.status || "offen",
    datum: b.datum || heute(), bezug_id: b.bezug_id || null, daten: { ...(b.daten || {}) } };
}
function posAus(liste, typ) {
  return liste.map((p) => {
    const n = { id: p.id, artikel_id: p.artikel_id || "", text: p.text || "", menge: p.menge ?? "", einheit: p.einheit || "Stk",
      preis: p.preis ?? "", termin: p.termin || "", termin_kw: p.termin_kw || "", bezug_id: p.bezug_id || null, daten: { ...(p.daten || {}) } };
    // Aufträge und Bestellungen starten direkt im Lieferplan (seit 1.1191.0): eine Position ohne
    // Lieferplan bekommt zum Bearbeiten eine Fälligkeit aus Termin und Menge (_lpNeu)
    if (mitLp(typ) && !(n.daten.abrufe || []).length) { n.daten.abrufe = lpStart(n); n._lpNeu = true; }
    else if (mitLp(typ)) n.daten.abrufe = lpSortieren(n.daten.abrufe);
    return n;
  });
}

function BelegFenster({ start, id, vorlage, aussen, zu, fokusPos, abruf }) {
  const [d, setD] = useState(start);
  const [belegId, setBelegId] = useState(id);
  const b = belegId ? d.belegMap.get(belegId) : null;
  const [kopf, setKopf] = useState(() => kopfAus(b || vorlage));
  // Neuer Beleg ohne Vorlage-Positionen: die erste Position ist gleich offen, statt zuerst
  // „+ Position“ tippen (Wunsch Patrick 12. Dezember 2026). Leer bleibt sie beim Speichern weg.
  // Nicht im Lieferschein: dort kommen Positionen nur mit Lagerbuchung dazu.
  const [pos, setPos] = useState(() => {
    const typ0 = (b || vorlage).typ;
    const liste = b ? d.posJe.get(b.id) || [] : vorlage.positionen || [];
    const erste = !b && !liste.length && typ0 !== "lieferschein"
      ? [{ artikel_id: "", text: "", menge: "", einheit: "Stk", preis: "", termin: "", termin_kw: "", daten: {} }] : liste;
    return posAus(erste, typ0);
  });
  const [bearbeiten, setBearbeiten] = useState(!b);
  const [laeuft, setLaeuft] = useState(false);
  // Kundenbestellung zur AB (seit 1.1217.0, abMail.js): hineingezogene PDFs kommen beim Drucken und bei
  // „PDF + Mail“ ins selbe Dokument unter die AB; nur solange das Fenster offen ist
  const [abBest, setAbBest] = useState(() => (abruf && abruf.datei ? [abruf.datei] : []));
  // Abruf-PDF (seit 1.1301.0): Hinweis oben und die Datei, die beim Speichern beim Auftrag abgelegt wird
  const [abrufHinweis, setAbrufHinweis] = useState(abruf);
  const abrufDatei = useRef(abruf && abruf.datei);
  useEffect(() => { if (b && b.typ === "auftrag") import("./abMail.js").catch(() => {}); }, []);
  // Seit 1.1219.0 (Patrick 13. Dezember 2026: „die angefügten bestellungen irgendwo im auftrag bleiben und
  // geöffnet werden können“): jede angehängte Bestellung wird zusätzlich dauerhaft beim Auftrag abgelegt
  // (Tabelle erp_beleg_dateien, Datei in der Ablage „zeichnungen“ unter erp/bestellungen/). Gespeicherte
  // kommen beim nächsten Druck NICHT von selbst mit, nur die gerade hineingezogenen (abBest).
  const [abGesp, setAbGesp] = useState({ liste: [], fehlt: false });
  const [abGespOffen, setAbGespOffen] = useState(false);
  // beleg: beim neuen Auftrag aus einer Einzelbestellung (seit 1.1305.0) gibt es b erst nach dem Speichern
  const abGespLaden = async (beleg = b) => {
    if (!beleg || beleg.typ !== "auftrag" || (alt.istExtern && alt.istExtern())) return;
    try {
      const r = await alt.zeitlimit(alt.db.from("erp_beleg_dateien").select("*").eq("beleg_id", beleg.id).order("erstellt_am"), 15000, "Bestellungen laden");
      if (r.error) throw r.error;
      setAbGesp({ liste: r.data || [], fehlt: false });
    } catch (f) { setAbGesp({ liste: [], fehlt: fehltBelegDateien(f) }); }
  };
  useEffect(() => { abGespLaden(); }, [b && b.id]);
  const abBestAblegen = async (dateien, beleg = b) => {
    let gut = 0;
    for (const f of dateien) {
      const pfad = "erp/bestellungen/" + String(beleg.nr || beleg.id).replace(/[^\w-]/g, "") + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ".pdf";
      try {
        const r = await alt.zeitlimit(alt.db.storage.from("zeichnungen").upload(pfad, f, { contentType: "application/pdf", upsert: false }), 120000, "Bestellung ablegen");
        if (r.error) throw r.error;
        const url = alt.db.storage.from("zeichnungen").getPublicUrl(pfad).data.publicUrl;
        const ein = await alt.zeitlimit(alt.db.from("erp_beleg_dateien").insert({ beleg_id: beleg.id, art: "bestellung", name: f.name || "Bestellung.pdf", url, pfad,
          erstellt_von: (alt.meinName && alt.meinName()) || null }).select("*").single(), 15000, "Bestellung speichern");
        if (ein.error) {
          // Ohne Zeile bliebe die Datei verwaist in der Ablage
          try { await alt.db.storage.from("zeichnungen").remove([pfad]); } catch { /* bleibt eben */ }
          throw ein.error;
        }
        alt.merkeSchritt("Bestellung anhängen", alt.rueckWeg("erp_beleg_dateien", { id: ein.data.id }));
        gut++;
      } catch (f2) {
        alt.meldung(fehltBelegDateien(f2) ? "Bestellung nur fürs Drucken angehängt: das Ablegen beim Auftrag ist auf dem Server noch nicht eingerichtet."
          : "Bestellung " + (f.name || "") + " nicht beim Auftrag abgelegt: " + alt.fehlertext(f2), "warn");
        break;
      }
    }
    if (gut) abGespLaden(beleg);
  };
  const abGespWeg = async (x) => {
    if (!(await alt.nachfragen({ titel: "Löschen", gefahr: true, bestaetigen: "Löschen", text: "Bestellung „" + (x.name || "") + "“ beim Auftrag löschen?" }))) return;
    const vorher = await alt.rueckSichern("erp_beleg_dateien", { id: x.id });
    const r = await alt.zeitlimit(alt.db.from("erp_beleg_dateien").delete().eq("id", x.id), 10000, "Bestellung löschen");
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    // Die Datei bleibt in der Ablage, damit Strg + Z die Zeile samt Datei zurückholt („Nichts wird mehr von selbst gelöscht“)
    if (vorher.length) alt.merkeSchritt("Bestellung löschen", alt.rueckRein("erp_beleg_dateien", vorher));
    alt.meldung("Bestellung gelöscht.", "gut");
    abGespLaden();
  };
  const abBestDazu = (liste) => {
    const neu = [...(liste || [])].filter((f) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name));
    if (neu.length) { setAbBest((v) => v.concat(neu)); alt.meldung("Bestellung angehängt: " + neu.map((f) => f.name).join(", "), "gut"); abBestAblegen(neu); }
    else alt.meldung("Bitte eine PDF-Datei nehmen.", "warn");
  };
  const typ = kopf.typ;
  const t = BELEGTYP[typ];

  // Nach jeder Buchung frisch laden, damit Bestand und Stand stimmen
  // posBehalten: Positionen im Bearbeiten nicht neu setzen (Wareneingang löschen), sonst wären Änderungen weg
  const frisch = async (neueId, posBehalten) => {
    const n = await allesLaden();
    setD(n); aussen();
    const nid = neueId || belegId;
    if (posBehalten) { if (nid && n.belegMap.get(nid)) setKopf((k) => ({ ...k, status: n.belegMap.get(nid).status })); return n; }
    if (nid && n.belegMap.get(nid)) {
      setBelegId(nid);
      setKopf(kopfAus(n.belegMap.get(nid)));
      setPos(posAus(n.posJe.get(nid) || [], n.belegMap.get(nid).typ));
    }
    return n;
  };

  const partner = d.partnerMap.get(kopf.partner_id);
  const setDaten = (name, w) => setKopf((k) => ({ ...k, daten: { ...k.daten, [name]: w } }));

  const speichern = async () => {
    if (typ !== "fertigung" && !kopf.partner_id) throw new Error((t.partner === "lieferant" ? "Lieferant" : "Kunde") + " fehlt.");
    const echte = pos.filter((p) => p.artikel_id || p.text.trim());
    if (!echte.length) throw new Error("Mindestens eine Position.");
    echte.forEach((p, i) => { if (!(zahl(p.menge) > 0) && typ !== "proforma") throw new Error("Position " + (i + 1) + (mitLp(typ) ? ": Menge im Lieferplan fehlt." : ": Menge fehlt.")); });
    // Aufträge immer mit Preis, Lieferscheine nur aus einem Auftrag (Patrick 12. Dezember 2026: „der preis muss
    // immer aus dem auftrag genommen werden. es darf kein lieferschein ohne auftrag gemacht werden können.
    // und die aufträge müssen immer preise haben“)
    if (typ === "auftrag") echte.forEach((p, i) => { if (!(zahl(p.preis) > 0)) throw new Error("Position " + (i + 1) + ": Preis fehlt. Ein Auftrag braucht immer einen Preis."); });
    if (typ === "lieferschein" && echte.some((p) => !p.id && !p.bezug_id)) throw new Error("Lieferschein-Positionen nur aus einem Auftrag: im Auftrag „Lieferschein erstellen“ wählen.");
    // Neue Bestellung ZA extern von Hand (Hofer-Artikel zum Lieferanten): fehlendes Teilegewicht nachfragen
    // (seit 1.1065.0); aus „ZA extern anlegen“ (daten.fremdleistung) wurde schon vor dem Öffnen gefragt
    if (!b && typ === "bestellung" && !(kopf.daten || {}).fremdleistung) {
      await teilegewichtFragen(echte.map((p) => d.artikelMap.get(p.artikel_id)).filter((a) => a && a.art === "hofer"), "die Bestellung ZA extern");
    }
    const alte = b ? d.posJe.get(b.id) || [] : [];
    // Index durchgängig: eine Position mit Buchungen behält ihren Artikel
    for (const p of echte.filter((x) => x.id)) {
      const vorher = alte.find((x) => x.id === p.id);
      if (vorher && vorher.artikel_id !== (p.artikel_id || null) && (d.bewegungen.some((x) => x.position_id === p.id) || folgePositionen(d, p.id).length)) {
        throw new Error("Position " + vorher.pos + " hat schon Buchungen oder Folgebelege, der Artikel (samt Index) lässt sich nicht mehr ändern.");
      }
    }
    for (const p of alte.filter((x) => !echte.some((y) => y.id === x.id))) {
      if (d.bewegungen.some((x) => x.position_id === p.id) || folgePositionen(d, p.id).length) {
        throw new Error("Position " + p.pos + " hat schon Buchungen oder Folgebelege und bleibt.");
      }
    }
    // Rahmen oder Einzel ergibt sich aus dem Lieferplan (seit 1.1191.0, Patrick 12. Dezember 2026:
    // „sobald ich zuerst eine lieferfälligkeit als abruf erstelle, ist es ein rahmen. sonst nicht“)
    const zeile = { typ, partner_id: kopf.partner_id || null, art: mitLp(typ) ? artAusPos(echte) : kopf.art, status: kopf.status, datum: kopf.datum || heute(),
      bezug_id: kopf.bezug_id || null, daten: kopf.daten, geaendert_am: new Date().toISOString() };
    const bel = b ? (await aendern("erp_belege", b.id, zeile)) || { ...b, ...zeile }
      : await einfuegen("erp_belege", { ...zeile, nr: naechsteBelegNr(d, typ) });
    for (const p of alte.filter((x) => !echte.some((y) => y.id === x.id))) await loeschen("erp_positionen", p.id);
    // Bestehende Positionen behalten ihre Nummer (früher 10, 20 … neu vergeben, das machte aus
    // Gewatec-Pos. 1 eine Pos. 10); Gewatec-Aufträge bekommen ihre Gewatec-Nummer zurück.
    const nummer = new Map(echte.map((p) => {
      const vorher = p.id ? alte.find((x) => x.id === p.id) : null;
      const gw = vorher && typ === "auftrag" ? zahl(((vorher.daten || {}).gewatec || {}).AuftragsPosNr) : 0;
      return [p, gw > 0 ? gw : vorher ? zahl(vorher.pos) : 0];
    }));
    for (const p of echte) if (!(nummer.get(p) > 0)) nummer.set(p, naechstePos(typ, [...nummer.values()]));
    for (let i = 0; i < echte.length; i++) {
      const p = echte[i];
      // Index der Position festhalten: bekommt der Artikel später einen neuen Index,
      // bleibt dieser Auftrag beim Index, mit dem er angelegt wurde
      const vorher = p.id ? alte.find((x) => x.id === p.id) : null;
      const art = p.artikel_id && d.artikelMap.get(p.artikel_id);
      if (art && (!vorher || vorher.artikel_id !== p.artikel_id || !p.daten || p.daten.idx == null)) {
        p.daten = { ...(p.daten || {}), idx: art.idx || "" };
      }
      const w = { beleg_id: bel.id, pos: nummer.get(p), artikel_id: p.artikel_id || null, text: p.text || null,
        menge: zahl(p.menge), einheit: p.einheit || "Stk", preis: p.preis === "" || p.preis == null ? null : zahl(p.preis),
        termin: p.termin || null, termin_kw: p.termin_kw || null, bezug_id: p.bezug_id || null, daten: (p.daten || {}).abrufe ? { ...p.daten, abrufe: lpAbrufe(p.daten.abrufe) } : (p.daten || {}) };
      if (mitLp(typ)) Object.assign(w, lpFelder(p, p.daten.abrufe || [], kwKunde(d, kopf.partner_id)));
      if (p.id) await aendern("erp_positionen", p.id, w); else await einfuegen("erp_positionen", w);
    }
    alt.meldung(t.name + " " + bel.nr + " gespeichert.", "gut");
    // Das Abruf-PDF erst jetzt dauerhaft als Bestellung beim Auftrag ablegen (beim Abbrechen nicht)
    // Beim neuen Auftrag aus einer Einzelbestellung (seit 1.1305.0) mit dem eben angelegten Beleg
    if (abrufDatei.current && typ === "auftrag") { const f = abrufDatei.current; abrufDatei.current = null; setAbrufHinweis(null); abBestAblegen([f], bel); }
    // Erst frisch laden, dann Ansicht: sonst zeigt die Ansicht einen neuen Beleg, den sie noch nicht kennt.
    // Gespeichert ist aber schon: klappt das Nachladen nicht, geht ein bestehender Beleg trotzdem
    // in die Ansicht zurück (sonst blieb er im Bearbeiten stehen, Patrick 9. Dezember 2026)
    try { await frisch(bel.id); setBearbeiten(false); }
    catch (e) { if (b) { setBearbeiten(false); alt.meldung("Gespeichert, aber neu laden ging nicht: " + alt.fehlertext(e), "warn"); } else throw e; }
  };

  const belegLoeschen = async () => {
    if (!b) return zu();
    const meine = d.posJe.get(b.id) || [];
    if (meine.some((p) => folgePositionen(d, p.id).length) || d.belege.some((x) => x.bezug_id === b.id)) {
      alt.meldung("Es gibt schon Folgebelege. Zuerst diese löschen.", "warn"); return;
    }
    const buch = d.bewegungen.filter((x) => x.beleg_id === b.id);
    // FA löschen geht durchgängig (seit 1.1251.1, Patrick 15. Dezember 2026: „das muss durchgängig
    // überall passieren“): der Planwand-Auftrag verliert FA Nr. und die WBG dazu. Sonst legte der
    // Auslöser jobs_erp_fa den FA beim nächsten Verschieben des Auftrags als Lager-FA wieder an.
    let jobs = [];
    if (b.typ === "fertigung") {
      try { const r = await alt.zeitlimit(alt.db.from("jobs").select("id, job_number, fa_nr, fa_erstellt, wbg_url").eq("fa_nr", b.nr), 10000, "Aufträge");
        jobs = r.data || []; } catch (_) { jobs = []; }
    }
    if (!(await alt.nachfragen({ titel: "Löschen", gefahr: true, bestaetigen: "Löschen",
      text: t.name + " " + b.nr + " löschen?" + (buch.length ? " Die " + buch.length + " Lagerbuchungen dazu werden auch gelöscht." : "")
        + (jobs.length ? " Der Auftrag " + jobs.map((j) => j.job_number).join(", ") + " auf der Planwand verliert die FA Nr."
          + (jobs.some((j) => j.wbg_url) ? " und die WBG" : "") + "." : "") }))) return;
    await tun(async () => {
      for (const j of jobs) {
        const doks = j.wbg_url ? await alt.rueckSichern("dokumente", { art: "wbg", datei_url: j.wbg_url }) : [];
        const u = await alt.zeitlimit(alt.db.from("jobs").update({ fa_nr: null, fa_erstellt: false, wbg_url: null }).eq("id", j.id), 10000, "Auftrag");
        if (u.error) throw u.error;
        try { if (doks.length) await alt.db.from("dokumente").delete().in("id", doks.map((x) => x.id)); } catch (_) { /* dann bleibt der Eintrag */ }
        alt.merkeSchritt("FA " + b.nr + " vom Auftrag gelöst", [alt.rueckSetz("jobs", { fa_nr: j.fa_nr, fa_erstellt: j.fa_erstellt, wbg_url: j.wbg_url }, { id: j.id })]
          .concat(doks.length ? [alt.rueckRein("dokumente", doks)] : []));
      }
      // Reihenfolge so, dass Rückgängig zuerst den Beleg, dann Positionen und Buchungen zurückholt
      for (const x of buch) await loeschen("erp_bewegungen", x.id);
      for (const p of meine) await loeschen("erp_positionen", p.id);
      await loeschen("erp_belege", b.id);
    }, t.name + " gelöscht.");
    erpGeaendert(b.typ, false);
    aussen(); zu();
  };

  // Wie im Gewatec (Wunsch Patrick 21. November 2026): oben der Kopf mit den
  // Schlüsselfeldern, darunter Reiter Positionen und Kopfdaten, unten die
  // Knöpfe. Bearbeiten bleibt ein eigener Schritt, damit niemand aus
  // Versehen einen gebuchten Beleg ändert.
  const [reiter, setReiter] = useState("positionen");
  // Ersteller im Kopf, Verlauf im eigenen Reiter (seit 1.1215.0, Patrick 13. Dezember 2026:
  // „ich will irgendwo in den formularen sehen, wer der ersteller ist und wer was bearbeitet hat“)
  const ersteller = useErsteller(b);
  const basis = useRef(bearbeiten ? standText([kopf, pos]) : "");
  // Bearbeiten über einen Tipp auf eine Position (oder auf Versand und Verpackung): ✕ schliesst
  // dann nur diese Ebene und gehen zurück zur Ansicht des Belegs, statt das ganze Fenster zu schliessen
  // (Patrick 16. Dezember 2026: „ich kann dann nicht nur die position schliessen … schliesst der ganze lieferschein“).
  const [ausPos, setAusPos] = useState(false);
  const bearbeitenStarten = () => { basis.current = standText([kopf, pos]); setAusPos(false); setBearbeiten(true); };
  const posStarten = () => { basis.current = standText([kopf, pos]); setAusPos(true); setBearbeiten(true); };
  // Abruf-PDF: Bearbeiten mit dem Stand vor dem Abruf starten (so gilt er als ungespeicherte Änderung),
  // dann die neuen Fälligkeiten anfügen und die Menge von „auf Abruf“ abziehen
  useEffect(() => {
    if (!abruf || !b) return;
    posStarten();
    setPos((l) => l.map((p) => {
      const zz = abruf.zeilen.filter((z) => z.posId === p.id);
      if (!zz.length) return p;
      let abrufe = (p.daten || {}).abrufe || [];
      zz.forEach((z) => { abrufe = abrufEinfuegen(abrufe, z.neu).abrufe; });
      return { ...p, daten: { ...p.daten, abrufe: lpSortieren(abrufe) } };
    }));
  }, []);
  const geaendert = bearbeiten && standText([kopf, pos]) !== basis.current;
  const abbrechen = async () => {
    const r = await schliessenFragen(geaendert, alt, speichern); if (!r || r === "gespeichert") return;
    if (b) { setBearbeiten(false); setKopf(kopfAus(b)); setPos(posAus(d.posJe.get(b.id) || [], b.typ)); abrufDatei.current = null; setAbrufHinweis(null); } else zu();
  };
  const schliessen = async () => {
    if (bearbeiten && b && ausPos) { await abbrechen(); return; }
    if (await schliessenFragen(geaendert, alt, speichern)) zu();
  };
  const stand = b ? belegStand(d, b) : null;
  const summe = b && mitPreis(typ) ? belegSumme(d, b) : null;
  const artJetzt = bearbeiten && mitLp(typ) ? artAusPos(pos) : kopf.art;
  const titel = t.name + " " + (b ? b.nr : "neu") + (artJetzt === "rahmen" ? (typ === "bestellung" ? " · Rahmenbestellung" : " · Rahmenauftrag") : "")
    + (summe ? " (Gesamtwert " + chf(summe.netto) + " CHF)" : "");
  const bezug = d.belegMap.get(kopf.bezug_id);
  const partnerMenue = partner && [[(t.partner === "lieferant" ? "Lieferant" : "Kunde") + " öffnen", () => partnerFensterOeffnen(d, aussen, partner)],
    ["Belege von " + partner.name, () => partnerFensterOeffnen(d, aussen, partner, null, "belege")]];
  const kopfTeil = bearbeiten
    ? <KopfFelder d={d} kopf={kopf} setKopf={setKopf} setDaten={setDaten} teil="oben" art={artJetzt} />
    : <>
      <KF label="Nummer" nurLesen wert={<b>{b.nr}</b>} />
      <KF label={typ === "lieferschein" ? "Erstellt am" : "Datum"} nurLesen wert={datumText(b.datum)} />
      {typ === "lieferschein" && <KF label="Lieferdatum" nurLesen wert={<b data-erp-wert-lieferdatum="">{datumText(lsLieferdatum(b))}</b>} />}
      {typ !== "fertigung" && <KF label={t.partner === "lieferant" ? "Lieferant" : "Kunde"} nurLesen wert={partnerText(partner)} menue={partnerMenue} />}
      {(typ === "auftrag" || typ === "bestellung") && <KF label="Art" nurLesen wert={(kopf.art === "rahmen" ? "Rahmen" : "Einzel") + (typ === "bestellung" ? "bestellung" : "auftrag")} />}
      <KF label="Stand" nurLesen wert={<span className={"erp-schild " + stand[1]}>{stand[0]}</span>} />
      {kopf.daten.ihre_nr && <KF label={typ === "bestellung" ? "AB Lieferant" : "Ihre Bestellung"} nurLesen wert={kopf.daten.ihre_nr} />}
      {/* FA aus der Planwand (seit 1.907.0, sql/erp-fa-aus-planwand.sql): Maschine und Stand beim Übernehmen */}
      {typ === "fertigung" && kopf.daten.planwand && <KF label="Planwand" nurLesen wert={"Maschine " + (kopf.daten.planwand.maschine || kopf.daten.planwand.maschine_nr || "–")
        + " · " + ({ geplant: "geplant", ruesten: "rüsten", laeuft: "läuft", fertig: "fertig" }[kopf.daten.planwand.stand] || kopf.daten.planwand.stand || "")} />}
      <KF label="Erstellt von" nurLesen wert={ersteller} menue={[["Verlauf ansehen", () => setReiter("verlauf")]]} />
      {bezug && <KF label="Aus" nurLesen wert={BELEGTYP[bezug.typ].name + " " + bezug.nr}
        menue={[[BELEGTYP[bezug.typ].name + " " + bezug.nr + " öffnen", () => belegOeffnen(d, aussen, bezug)]]} />}
    </>;
  const fuss = <>
    {b && !bearbeiten && <button className="knopf knopf--gefahr" onClick={belegLoeschen}>Löschen</button>}
    {b && !bearbeiten && <button className="knopf" data-erp-drucken="" data-erp-ab-drucken={b.typ === "auftrag" ? "" : undefined} onClick={() => (b.typ === "lieferschein" ? beilagenFragen(d, b)
      : b.typ === "rechnung" || b.typ === "gutschrift" || b.typ === "proforma" ? reDrucken(d, b)
        : b.typ === "bestellung" ? beDrucken(d, b)
          // Beim Auftrag druckt „Drucken“ die Auftragsbestätigung wie im Gewatec (1.935.3)
          : b.typ === "auftrag" ? (abBest.length ? abMitBest(d, b, abBest) : abDrucken(d, b)) : belegDrucken(d, b))}>Drucken</button>}
    {/* Vorschau neben Drucken (seit 1.1227.0): zeigt das Formular, ohne zu drucken; drucken lässt
        es sich danach aus der Vorschau. Beim Lieferschein nur das Formular, ohne Beilagen-Abfrage. */}
    {b && !bearbeiten && ["auftrag", "lieferschein", "rechnung", "gutschrift", "proforma", "bestellung"].includes(b.typ) && <button type="button" className="knopf knopf--still" data-erp-vorschau-knopf=""
      title="Formular am Bildschirm ansehen, ohne zu drucken" onClick={async () => {
        const { nurVorschau } = await import("./DruckVorschau.jsx");
        nurVorschau(() => (b.typ === "lieferschein" ? lsDrucken(d, b)
          : b.typ === "bestellung" ? beDrucken(d, b)
            : b.typ === "auftrag" ? (abBest.length ? abMitBest(d, b, abBest) : abDrucken(d, b)) : reDrucken(d, b)));
      }}>Vorschau</button>}
    {/* AB wie die Rechnung (seit 1.1217.0, Patrick 13. Dezember 2026): Bestellung hineinziehen, dann
        Drucken oder „PDF + Mail“ (Ordner G:\Auftrag, Outlook) mit der Bestellung unter der AB */}
    {b && !bearbeiten && b.typ === "auftrag" && !(alt.istExtern && alt.istExtern()) && <>
      {/* Eigenes Ablegen: das Auftragsfenster kann im eigenen Browserfenster stehen, dort greift dateiAblegen.js nicht */}
      <label className={"knopf knopf--still erp-ab-bestellung" + (abBest.length ? " erp-ab-bestellung--da" : "")} data-erp-ab-best="" title="Kundenbestellung (PDF) hierher ziehen oder wählen: sie kommt beim Drucken und Mailen unter die AB"
        onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("datei-ablegen-ziel"); }}
        onDragLeave={(e) => e.currentTarget.classList.remove("datei-ablegen-ziel")}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.classList.remove("datei-ablegen-ziel"); abBestDazu(e.dataTransfer && e.dataTransfer.files); }}>
        📎 {abBest.length ? abBest.map((f) => f.name).join(", ") : "Bestellung anhängen"}
        <input type="file" accept=".pdf,application/pdf" multiple hidden data-erp-ab-best-feld=""
          onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ""; abBestDazu(l); }} />
      </label>
      {abBest.length > 0 && <button type="button" className="knopf knopf--klein knopf--still" data-erp-ab-best-weg="" title="Angehängte Bestellung wieder entfernen" onClick={() => setAbBest([])}>✕</button>}
      {/* Gespeicherte Kundenbestellungen (seit 1.1219.0): ein Knopf mit aufklappbarer, rollbarer Liste statt
          im Kopf (Patrick 13. Dezember 2026: „bei vielen abrufbestellungen wird das zu gross … kann auch eine
          scroll down leiste sein“). Klick öffnet die PDF, ✕ löscht. */}
      {abGesp.liste.length > 0 && <span className="erp-ab-gesp" data-erp-ab-gesp="">
        <button type="button" className="knopf knopf--still" data-erp-ab-gesp-knopf="" aria-expanded={abGespOffen}
          title="Beim Auftrag gespeicherte Bestellungen" onClick={() => setAbGespOffen((v) => !v)}>📄 Bestellungen ({abGesp.liste.length}) {abGespOffen ? "▴" : "▾"}</button>
        {abGespOffen && <div className="erp-ab-gesp-liste" role="menu">
          {abGesp.liste.slice().reverse().map((x) => <div key={x.id} className="erp-ab-gesp-eintrag">
            <button type="button" className="knopf knopf--klein knopf--still" data-erp-ab-gesp-oeffnen={x.id} title={(x.name || "Bestellung") + (x.erstellt_von ? " (angehängt von " + x.erstellt_von + ")" : "")}
              onClick={() => { setAbGespOffen(false); alt.betrachter(x.url, x.name || "Bestellung", true); }}>📄 {x.name || "Bestellung"}<small> · {datumText(String(x.erstellt_am || "").slice(0, 10))}</small></button>
            <button type="button" className="knopf knopf--klein knopf--still" data-erp-ab-gesp-weg={x.id} title="Diese Bestellung beim Auftrag löschen" onClick={() => abGespWeg(x)}>✕</button>
          </div>)}
        </div>}
      </span>}
      {typeof window.showDirectoryPicker === "function" && <button type="button" className="knopf knopf--still" data-erp-ab-ordner="" title="Ordner für die PDFs der Auftragsbestätigungen wählen (z.B. G:\Auftrag)"
        onClick={async (e) => { const win = e.currentTarget.ownerDocument.defaultView; try { const [{ rechnungOrdnerWaehlen }, { AB_ORDNER }] = await Promise.all([import("./rechnungMail.js"), import("./abMail.js")]); const h = await rechnungOrdnerWaehlen(win, AB_ORDNER); alt.meldung("Ordner für AB: " + h.name, "gut"); } catch (f) { if (f && f.name !== "AbortError") alt.meldung("Ordner wählen ging nicht: " + (f.message || f), "fehler"); } }}>📁 Ordner</button>}
      <button type="button" className="knopf" data-erp-ab-mail="" title="PDF (mit angehängter Bestellung) im Auftragsordner ablegen und als Mail in Outlook öffnen"
        onClick={async (e) => { const win = e.currentTarget.ownerDocument.defaultView; try { await (await import("./abMail.js")).abMailen(d, b, abBest, win); } catch (f) { alt.meldung("Mail ging nicht: " + ((f && f.message) || f), "fehler"); } }}>PDF + Mail</button>
    </>}
    {/* Bestellung per Mail, ohne Ablage (seit 1.1226.0, bestellMail.js) */}
    {b && !bearbeiten && b.typ === "bestellung" && !(alt.istExtern && alt.istExtern()) && <button type="button" className="knopf" data-erp-be-mail=""
      title="Bestellung als PDF an eine Mail in Outlook hängen" onClick={async (e) => { const win = e.currentTarget.ownerDocument.defaultView; try { await (await import("./bestellMail.js")).bestellungMailen(d, b, win); } catch (f) { alt.meldung("Mail ging nicht: " + ((f && f.message) || f), "fehler"); } }}>PDF + Mail</button>}
    {/* Rechnung per Mail wie im Gewatec (seit 1.1212.0, rechnungMail.js) */}
    {b && !bearbeiten && (b.typ === "rechnung" || b.typ === "gutschrift") && !(alt.istExtern && alt.istExtern()) && <button type="button" className="knopf" data-erp-re-mail=""
      title="PDF im Rechnungsordner ablegen und als Mail in Outlook öffnen" onClick={async (e) => { const win = e.currentTarget.ownerDocument.defaultView; try { await (await import("./rechnungMail.js")).rechnungenMailen(d, [b], win); } catch (e) { alt.meldung("Mail ging nicht: " + ((e && e.message) || e), "fehler"); } }}>PDF + Mail</button>}
    {/* Druckeinstellungen gleich neben Drucken (seit 1.1209.0, Patrick 13. Dezember 2026: „wenn etwas
        direkt druckt, komme ich gar nicht ins feld druckeinstellungen … müsste schon im formular neben
        drucken stehen“, „das müssen alle sehen“). Ohne Vorschau gab es den Weg nur über die Vorschau. */}
    {b && !bearbeiten && !(alt.istExtern && alt.istExtern()) && <button type="button" className="knopf knopf--still" data-erp-beleg-druckeinst=""
      title="Druckeinstellungen" onClick={async () => (await import("./DruckEinstellungen.jsx")).druckEinstellungenOeffnen()}>⚙ Druckeinstellungen</button>}
    {/* FA: Begleitblatt für die Weiterbearbeitung und WBG direkt aus dem FA (seit 1.994.0, Patrick 1. Dezember 2026) */}
    {b && !bearbeiten && b.typ === "fertigung" && <button className="knopf" data-erp-fa-begleitblatt="" onClick={async () => {
      const [{ begleitblattDrucken }, { faDaten }] = await Promise.all([import("./formulare.js"), import("./faDaten.js")]);
      begleitblattDrucken(d, b, faDaten(d, b));
    }}>Begleitblatt</button>}
    {/* Ganzer FA im Aufbau des Gewatec-FA mit Signaturen (seit 1.1164.0), gleich wie in Planwand und Pad */}
    {b && !bearbeiten && b.typ === "fertigung" && <button className="knopf" data-erp-fa-blatt="" onClick={async () => {
      (await import("../../planwand/faDrucken.js")).faDruckenAusPlanwand(b.nr);
    }}>FA</button>}
    {b && !bearbeiten && b.typ === "fertigung" && <button className="knopf" data-erp-fa-wbg="" onClick={async () => {
      (await import("./wbg.jsx")).wbgZeigen(d, b);
    }}>WBG</button>}
    <span className="gf-fuss__luecke" />
    {geaendert && <span className="klein gf-geaendert">nicht gespeichert</span>}
    <button className="knopf knopf--still" data-nein="" onClick={bearbeiten ? abbrechen : zu}>{bearbeiten && b ? "Abbrechen" : "Beenden"}</button>
    {bearbeiten
      ? <button className="knopf knopf--haupt" disabled={laeuft} data-erp-speichern="" onClick={async () => {
        setLaeuft(true); try { await tun(speichern); } finally { setLaeuft(false); }
      }}>Speichern</button>
      : <button className="knopf knopf--haupt" data-erp-bearbeiten="" onClick={bearbeitenStarten}>Bearbeiten</button>}
  </>;
  return (
    <GFenster titel={titel} kopf={kopfTeil} reiter={[["positionen", "Positionen"], ["kopf", "Kopfdaten"], ...(b && typ === "fertigung" ? [["buchungen", "Einbuchungen und Verbrauch"]] : []), ...(b ? [["verlauf", "Verlauf"]] : [])]} aktiv={reiter} setAktiv={setReiter}
      fuss={fuss} zu={schliessen} attr={{ "data-erp-beleg": b ? b.nr : "neu", "data-erp-typ": b ? b.typ : "" }}>
      {reiter === "positionen" && <>
        {abrufHinweis && <AbrufHinweis a={abrufHinweis} />}
        <Positionen d={d} kopf={kopf} pos={pos} setPos={setPos} bearbeiten={bearbeiten} b={b} aussen={aussen} frisch={frisch} starten={posStarten} startFokus={fokusPos} />
        {typ === "lieferschein" && <LsVersand d={d} kopf={kopf} setDaten={setDaten} bearbeiten={bearbeiten} pos={pos} starten={b ? posStarten : null} />}
        {b && !bearbeiten && typ === "fertigung" && <Arbeitsgaenge d={d} b={b} frisch={frisch} />}
        {b && !bearbeiten && <Aktionen d={d} b={b} aussen={aussen} frisch={frisch} />}
        {b && !bearbeiten && <Buchungen d={d} b={b} />}
        {/* Materialzertifikate (seit 1.970.0): an der Bestellung anfügen, beim FA ansehen */}
        {b && !bearbeiten && typ === "bestellung" && <BestellZertifikate d={d} beNr={b.nr} belegId={b.id} positionen={d.posJe.get(b.id) || []} />}
        {b && !bearbeiten && typ === "fertigung" && <FaZertifikate d={d} b={b} />}
        {/* Lieferantenprotokolle ZA extern (seit 1.1186.0): eingescannt in der Spedition, von selbst zugewiesen */}
        {b && !bearbeiten && (typ === "fertigung" || typ === "bestellung") && <ProtokolleGruppe d={d} b={b} />}
      </>}
      {reiter === "kopf" && (bearbeiten
        ? <KopfFelder d={d} kopf={kopf} setKopf={setKopf} setDaten={setDaten} teil="rest" />
        : <KopfAnsicht d={d} b={b} />)}
      {/* Eigener Reiter im FA (seit 1.1288.0, Patrick 17. Dezember 2026: „ich will auch im fa den verlauf der
          einbuchungen sehen“, „einen reiter für verbrauchsübersicht oder so“): Einbuchungen mit ✕ und Materialentnahmen */}
      {reiter === "buchungen" && b && typ === "fertigung" && <div data-erp-fa-buchungen="">
        <h3 className="erp-fm-titel">Einbuchungen</h3>
        <Einbuchungen d={d} b={d.belegMap.get(b.id) || b} geloescht={() => frisch(null, true)} />
        <h3 className="erp-fm-titel">Materialverbrauch</h3>
        <Tabelle kopf={["Am", "Material", "Charge", "Lagerart", "Lagerplatz", "Menge"]} leer="Noch kein Material entnommen."
          zeilen={d.bewegungen.filter((x) => x.beleg_id === b.id && x.art === "entnahme").map((x) => ({ key: x.id,
            zellen: [datumText(x.am), artikelText(d.artikelMap.get(x.artikel_id)), x.charge, (d.lagerMap.get(x.lager_id) || {}).lagerart || "–",
              (d.lagerMap.get(x.lager_id) || {}).platz || "–", mengeText(Math.abs(Number(x.menge) || 0))] }))} />
      </div>}
      {reiter === "verlauf" && b && <BelegVerlauf d={d} b={b} />}
      {partner && partner.daten && partner.daten.hinweis && <p className="klein">Hinweis Partner: {partner.daten.hinweis}</p>}
    </GFenster>
  );
}

// Versandbedingung als Auswahl aus der Liste aus WinKalk/Gewatec (Patrick 9. Dezember 2026). Gespeichert
// wird der Text wie bisher; ein Text, der nicht in der Liste steht (ältere Belege), bleibt als Wahl stehen.
// Ohne Liste in der Datenbank ein freies Textfeld.
function versandFeld(d, wert) {
  const liste = d.bedingungen.filter((x) => x.art === "versand").sort((a, b) => a.text.localeCompare(b.text, "de"));
  if (!liste.length) return { name: "versand", label: "Versandbedingung" };
  const w = String(wert || "");
  const wahl = [["", "—"]].concat(liste.map((x) => [x.text, x.text]));
  if (w && !wahl.some((x) => x[0] === w)) wahl.push([w, w]);
  return { name: "versand", label: "Versandbedingung", auswahl: wahl };
}

function bedAuswahl(d, art) {
  return [["", "—"]].concat(d.bedingungen.filter((x) => x.art === art).map((x) => [x.id, x.code + " · " + x.text]));
}

function anschriften(p, typ) {
  const pd = (p && p.daten) || {};
  const haupt = hauptAdresse(p);
  return [["haupt", haupt]].concat((pd.anschriften || []).filter((a) => !typ || a.typ === typ).map((a, i) => ["a" + i, a]));
}

// Partner (Kunde/Lieferant) im Belegkopf mit Textsuche: Nr., Name oder Ort tippen,
// Treffer erscheinen darunter (Patrick, 14. Dezember 2026: beim Lieferanten kam nur die Auswahlliste).
// Eigene Liste statt <datalist>, damit es auf PC, iPad und im eigenen Browserfenster gleich läuft.
function PartnerSuche({ label, liste, wert, setzen }) {
  const text = (p) => p.nr + " " + p.name;
  const gewaehlt = liste.find((p) => p.id === wert);
  const [t, setT] = useState(gewaehlt ? text(gewaehlt) : "");
  const [offen, setOffen] = useState(false);
  const [mark, setMark] = useState(0);
  const [lage, setLage] = useState(null);
  const feld = useRef(null);
  // Wechselt der Partner von aussen (Vorlage, Laden), Text nachziehen
  useEffect(() => { if (!offen) setT(gewaehlt ? text(gewaehlt) : ""); }, [wert, gewaehlt && gewaehlt.name]);
  const q = t.trim().toLowerCase();
  const alleZeigen = !q || (gewaehlt && t === text(gewaehlt));
  const treffer = (alleZeigen ? liste : liste.filter((p) => {
    const s = (text(p) + " " + (hauptAdresse(p).ort || "")).toLowerCase();
    return q.split(/\s+/).every((w) => s.includes(w));
  })).slice(0, 60);
  const lageMessen = () => {
    const r = feld.current && feld.current.getBoundingClientRect();
    if (!r) return;
    const win = feld.current.ownerDocument.defaultView;
    const unten = win.innerHeight - r.bottom - 8, oben = r.top - 8;
    const nachOben = unten < 180 && oben > unten;
    setLage({ left: r.left, minWidth: r.width, maxWidth: Math.max(r.width, Math.min(520, win.innerWidth - r.left - 8)), ...(nachOben ? { bottom: win.innerHeight - r.top + 2, maxHeight: Math.min(320, oben) } : { top: r.bottom + 2, maxHeight: Math.min(320, unten) }) });
  };
  const auf = () => { lageMessen(); setOffen(true); };
  const waehlen = (p) => { setzen(p ? p.id : ""); setT(p ? text(p) : ""); setOffen(false); };
  const taste = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!offen) auf(); setMark((m) => Math.min(m + 1, treffer.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setMark((m) => Math.max(m - 1, 0)); }
    else if (e.key === "Enter" && offen && treffer[mark]) { e.preventDefault(); waehlen(treffer[mark]); }
  };
  // Escape schliesst nur die Trefferliste, nicht das Fenster. Die zentrale Escape-Behandlung
  // (app.js) hört schon in der Fangphase am document, darum hier noch früher am window abfangen.
  useEffect(() => {
    if (!offen || !feld.current) return;
    const win = feld.current.ownerDocument.defaultView;
    const esc = (e) => {
      if (e.key !== "Escape" || e.target !== feld.current) return;
      e.preventDefault(); e.stopPropagation();
      setOffen(false); setT(gewaehlt ? text(gewaehlt) : "");
    };
    win.addEventListener("keydown", esc, true);
    return () => win.removeEventListener("keydown", esc, true);
  }, [offen, wert]);
  return (
    <label className="gf-f erp-partner-suche">
      <span className="gf-l">{label}</span>
      <span className="erp-partner-suche__huelle">
        <input ref={feld} type="text" value={t} data-erp-feld="partner_id" placeholder="Nr. oder Name tippen …" autoComplete="off"
          role="combobox" aria-expanded={offen} data-ohne-leiste=""
          onChange={(e) => { setT(e.target.value); setMark(0); if (!offen) auf(); if (!e.target.value.trim()) setzen(""); }}
          onFocus={(e) => { e.target.select(); auf(); }} onClick={() => { if (!offen) auf(); }}
          onBlur={() => setTimeout(() => { setOffen(false); setT((x) => {
            // Ein eindeutiger Treffer gilt als gewählt, sonst bleibt der bisherige Partner
            const qq = x.trim().toLowerCase();
            const einer = qq && liste.filter((p) => text(p).toLowerCase().includes(qq));
            if (einer && einer.length === 1 && einer[0].id !== wert) { setzen(einer[0].id); return text(einer[0]); }
            return gewaehlt ? text(gewaehlt) : (qq ? x : "");
          }); }, 150)}
          onKeyDown={taste} />
        {offen && lage && <ul className="erp-partner-suche__liste" style={lage} role="listbox">
          {!treffer.length && <li className="erp-partner-suche__leer">Kein Treffer</li>}
          {treffer.map((p, i) => <li key={p.id} role="option" data-partner-id={p.id} aria-selected={p.id === wert}
            className={(i === mark ? "markiert " : "") + (p.id === wert ? "gewaehlt" : "")}
            onMouseDown={(e) => { e.preventDefault(); waehlen(p); }} onMouseEnter={() => setMark(i)}>
            <b>{p.nr}</b> {p.name}{hauptAdresse(p).ort ? <span className="klein"> · {hauptAdresse(p).ort}</span> : null}</li>)}
        </ul>}
      </span>
    </label>
  );
}


function KopfFelder({ d, kopf, setKopf, setDaten, teil, art }) {
  const typ = kopf.typ;
  const t = BELEGTYP[typ];
  const partner = d.partnerMap.get(kopf.partner_id);
  const anschriftTyp = typ === "rechnung" || typ === "gutschrift" || typ === "proforma" ? "rechnung" : "liefer";
  const wahl = anschriften(partner, anschriftTyp);
  const partnerWahl = (id) => {
    const p = d.partnerMap.get(id);
    const pd = (p && p.daten) || {};
    // Bedingungen und Anschrift kommen vom Partner, lassen sich ändern
    setKopf((k) => ({ ...k, partner_id: id, daten: { ...k.daten, liefer: pd.liefer || k.daten.liefer || "", zahlung: pd.zahlung || k.daten.zahlung || "",
      mwst: pd.mwst ?? k.daten.mwst, anschrift: anschriften(p, anschriftTyp)[anschriften(p, anschriftTyp).length > 1 ? 1 : 0][1] } }));
  };
  const pListe = useMemo(() => d.partner.filter((p) => p.art === t.partner && p.aktiv)
    .sort((a, b) => String(a.nr).localeCompare(String(b.nr))), [d.partner, t.partner]);
  const setK = (name) => (w) => setKopf((k) => ({ ...k, [name]: w }));
  if (teil === "oben") return <>
    {typ !== "fertigung" && <PartnerSuche label={t.partner === "lieferant" ? "Lieferant" : "Kunde"} liste={pListe} wert={kopf.partner_id} setzen={partnerWahl} />}
    {/* Beim Auftrag steht das Bestelldatum vorne und „Datum“ hinten vor „Ihre Bestellung“ (Patrick, 12. Dezember 2026) */}
    {typ === "auftrag"
      ? <KF label="Bestelldatum" name="ihre_datum" typ="datum" wert={kopf.daten.ihre_datum} setzen={(w) => setDaten("ihre_datum", w)} />
      : <KF label={typ === "lieferschein" ? "Erstellt am" : "Datum"} typ="datum" name="datum" wert={kopf.datum} setzen={setK("datum")} />}
    {typ === "lieferschein" && <KF label="Lieferdatum" typ="datum" name="lieferdatum" wert={kopf.daten.lieferdatum || kopf.datum}
      setzen={(w) => setDaten("lieferdatum", w)} />}
    {/* Keine Wahl mehr: eine Fälligkeit „auf Abruf“ im Lieferplan macht Rahmen (seit 1.1191.0) */}
    {mitLp(typ) && <KF label="Art" nurLesen wert={(art === "rahmen" ? "Rahmen" : "Einzel") + (typ === "bestellung" ? "bestellung" : "auftrag")} />}
    {typ === "bestellung" && <KF label="Bestellart" name="bestellart" wert={kopf.daten.bestellart || ""} setzen={(w) => setDaten("bestellart", w)}
      auswahl={[["", "— von selbst —"]].concat(BESTELLARTEN)} />}
    <KF label="Status" name="status" wert={kopf.status} setzen={setK("status")} auswahl={[["offen", "offen"], ["abgeschlossen", "abgeschlossen"], ["storniert", "storniert"]]} />
    {typ === "auftrag" && <KF label="Datum" typ="datum" name="datum" wert={kopf.datum} setzen={setK("datum")} />}
    {/* „Ihre Bestellung“ steht direkt vor „Ihr Zeichen“ (Patrick, 12. Dezember 2026) */}
    <KF label={typ === "bestellung" ? "AB Lieferant" : "Ihre Bestellung"} name="ihre_nr" wert={kopf.daten.ihre_nr} setzen={(w) => setDaten("ihre_nr", w)} />
    {typ === "auftrag" && <KF label="Ihr Zeichen" name="zeichen" wert={kopf.daten.zeichen} setzen={(w) => setDaten("zeichen", w)} />}
  </>;
  return (
    <div className="erp-formular">
      {typ !== "fertigung" && <>
        <Feld f={{ name: "liefer", label: "Lieferbedingung", auswahl: bedAuswahl(d, "liefer") }} wert={kopf.daten.liefer} setzen={(w) => setDaten("liefer", w)} />
        <Feld f={{ name: "zahlung", label: "Zahlungsbedingung", auswahl: bedAuswahl(d, "zahlung") }} wert={kopf.daten.zahlung} setzen={(w) => setDaten("zahlung", w)} />
        {partner && <AnschriftFeld titel={anschriftTyp === "rechnung" ? "Rechnungsanschrift" : "Lieferanschrift"} name="anschrift"
          wahl={wahl} wert={kopf.daten.anschrift} setzen={(a) => setDaten("anschrift", a)} />}
        {partner && (typ === "auftrag" || typ === "lieferschein") && <AnschriftFeld titel="Rechnungsanschrift" name="rechnung_an"
          wahl={anschriften(partner, "rechnung")} wert={kopf.daten.rechnung_an} setzen={(a) => setDaten("rechnung_an", a)} />}
      </>}
      {/* Versand und Verpackung des Lieferscheins stehen seit 1.1264.0 im Reiter Positionen (LsVersand) */}
      {typ === "lieferschein" && <p className="klein erp-feld--breit">Verpackung, Porto, Versand und Gewicht: im Reiter Positionen.</p>}
      {mitPreis(typ) && <Feld f={{ name: "mwst", label: "MWST %", typ: "zahl", platzhalter: String(MWST) }}
        wert={kopf.daten.mwst} setzen={(w) => setDaten("mwst", w)} />}
      {typ !== "fertigung" && <Feld f={{ name: "vortext", label: "Vortext (vor den Positionen gedruckt)", typ: "textarea", breit: true }}
        wert={kopf.daten.vortext} setzen={(w) => setDaten("vortext", w)} />}
      <Feld f={{ name: "text", label: typ === "fertigung" ? "Text auf dem Beleg" : "Nachtext (nach den Positionen gedruckt)", typ: "textarea", breit: true }}
        wert={kopf.daten.text} setzen={(w) => setDaten("text", w)} />
    </div>
  );
}

// Anschrift im Beleg: aus den Anschriften des Partners wählen und danach
// frei ändern (Wunsch Patrick 25. November 2026: „im Auftrag die Kopfdaten
// noch ändern können, z. B. Lieferanschrift“). Geändert gilt nur für diesen Beleg.
const ANSCHRIFT_TEILE = [["name", "Name"], ["zusatz", "Zusatz"], ["strasse", "Strasse"], ["plz", "PLZ"], ["ort", "Ort"], ["land", "Land"]];
function anschriftKurz(a) {
  if (!a) return "";
  return [a.name, a.zusatz || a.name2, a.strasse, [a.plz, a.ort].filter(Boolean).join(" "), a.land && a.land !== "CH" ? a.land : ""].filter(Boolean).join(", ");
}
function AnschriftFeld({ titel, name, wahl, wert, setzen }) {
  const jetzt = wert || wahl[0][1];
  const gleich = wahl.find(([, a]) => JSON.stringify(a) === JSON.stringify(jetzt));
  const auswahl = wahl.map(([k, a], i) => [k, (i === 0 ? "Hauptadresse: " : "") + [a.werk, a.name, a.ort].filter(Boolean).join(", ")])
    .concat(gleich ? [] : [["_eigen", "Von Hand geändert"]]);
  return (
    <fieldset className="erp-anschrift feld--breit" data-erp-anschrift={name}>
      <legend>{titel}</legend>
      <Feld f={{ name: name + "_wahl", label: "Aus Stammdaten", auswahl }} wert={gleich ? gleich[0] : "_eigen"}
        setzen={(w) => { const g = wahl.find(([k]) => k === w); if (g) setzen({ ...g[1] }); }} />
      {ANSCHRIFT_TEILE.map(([k, l]) => (
        <Feld key={k} f={{ name: name + "_" + k, label: l }} wert={(k === "zusatz" ? jetzt.zusatz ?? jetzt.name2 : jetzt[k]) || ""}
          setzen={(w) => setzen({ ...jetzt, [k]: w })} />
      ))}
    </fieldset>
  );
}

function KopfAnsicht({ d, b }) {
  const p = d.partnerMap.get(b.partner_id);
  // Gewatec-Lieferscheine hängen nur über die Positionen am Auftrag (seit 1.1206.0)
  const bez = d.belegMap.get(b.bezug_id) || (b.typ === "lieferschein"
    && (d.posJe.get(b.id) || []).map((x) => auftragsPosVon(d, x)).filter(Boolean).map((ap) => d.belegMap.get(ap.beleg_id)).find(Boolean)) || null;
  const bd = { ...((bez && bez.typ === "auftrag" && bez.daten) ? { ihre_nr: bez.daten.ihre_nr, ihre_datum: bez.daten.ihre_datum, zeichen: bez.daten.zeichen } : {}),
    ...Object.fromEntries(Object.entries(b.daten || {}).filter(([, v]) => v !== "" && v != null)) };
  const bed = (id) => (d.bedingungen.find((x) => x.id === id) || {}).text;
  const zeilen = [
    [BELEGTYP[b.typ].partner === "lieferant" ? "Lieferant" : "Kunde", partnerText(p)],
    ["Datum", datumText(b.datum)],
    bez && ["Aus", BELEGTYP[bez.typ].name + " " + bez.nr],
    b.typ === "bestellung" && bd.bestellart && ["Bestellart", (BESTELLARTEN.find((x) => x[0] === bd.bestellart) || [])[1] || bd.bestellart],
    bd.ihre_nr && [b.typ === "bestellung" ? "AB Lieferant" : "Ihre Bestellung", bd.ihre_nr],
    bd.ihre_datum && ["Bestelldatum", datumText(bd.ihre_datum)],
    bd.zeichen && ["Ihr Zeichen", bd.zeichen],
    bd.versand && ["Versandbedingung", bd.versand],
    bd.verpackung && ["Verpackung", bd.verpackung],
    bd.endverpackung && ["Endverpackung", bd.endverpackung],
    bd.gewicht_brutto && ["Gesamtgewicht brutto", bd.gewicht_brutto + " kg"],
    bd.anschrift && [b.typ === "rechnung" || b.typ === "gutschrift" || b.typ === "proforma" ? "Rechnungsanschrift" : "Lieferanschrift", anschriftKurz(bd.anschrift)],
    bd.rechnung_an && ["Rechnungsanschrift", anschriftKurz(bd.rechnung_an)],
    bed(bd.liefer) && ["Lieferung", bed(bd.liefer)],
    bed(bd.zahlung) && ["Zahlung", bed(bd.zahlung)],
    p && p.art === "kunde" && b.typ === "rechnung" && [ "Rechnung", (p.daten || {}).sammel ? "Sammelrechnung" : "Einzelrechnung"],
    p && (p.daten || {}).rechnung_mail && (b.typ === "rechnung" || b.typ === "gutschrift") && ["Rechnung an", p.daten.rechnung_mail],
    bd.fibu_am && ["Fibu", "exportiert am " + datumText(bd.fibu_am)],
    bd.vortext && ["Vortext", bd.vortext],
    bd.text && [b.typ === "fertigung" ? "Text" : "Nachtext", bd.text],
  ].filter(Boolean);
  return <>
    <dl className="erp-kopf">{zeilen.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <p className="klein">Ändern: unten auf „Bearbeiten“ drücken, dann hier im Reiter Kopfdaten.</p>
  </>;
}

// Rohmaterial-Lieferanten: bisher nur Rohmaterial bestellt (mindestens eine Position, kein anderer Artikel).
// Die Daten sind sauber getrennt (Notz, Steeltec, Wieland … nur Rohmaterial; Galvaniker nur Hofer-Artikel).
const rohLiefCache = new WeakMap();
function rohLieferanten(d) {
  let m = rohLiefCache.get(d.belege);
  if (m) return m;
  const je = new Map();
  for (const b of d.belege) {
    if (b.typ !== "bestellung" || !b.partner_id) continue;
    const arten = je.get(b.partner_id) || new Set();
    for (const p of d.posJe.get(b.id) || []) { const a = d.artikelMap.get(p.artikel_id); if (a) arten.add(a.art); }
    je.set(b.partner_id, arten);
  }
  m = new Set([...je].filter(([, arten]) => arten.size === 1 && arten.has("rohmaterial")).map(([id]) => id));
  rohLiefCache.set(d.belege, m);
  return m;
}
// Artikelsuche in der Bestellung nur mit Rohmaterial (seit 1.1231.0, Patrick 14. Dezember 2026: „bei der
// artikelsuche für die bestellung rohmaterial, möchte ich das nur rohmaterial artikel angezeigt werden“):
// bei Bestellart Rohmaterial, oder ohne Bestellart, wenn beim Lieferanten bisher nur Rohmaterial bestellt wurde
export function nurRohmaterial(d, typ, kopfDaten, partnerId) {
  if (typ !== "bestellung") return false;
  const art = (kopfDaten || {}).bestellart;
  if (art) return art === "rohmaterial";
  return !!partnerId && rohLieferanten(d).has(partnerId);
}

// Artikel per Eingabe mit Vorschlägen: bei tausenden Artikeln ist eine Auswahl zu lang
let listenNr = 0;
function ArtikelWahl({ d, wert, setzen, gesperrt, aussen, nurRoh }) {
  const [nr] = useState(() => "erp-art-" + (++listenNr));
  const a = d.artikelMap.get(wert);
  // Im Feld steht nur die Artikel-Nr., die übrigen Angaben in eigenen Feldern daneben
  // (Wunsch Patrick 25. November 2026); die Vorschläge zeigen weiter Nr. und Bezeichnung
  const [text, setText] = useState(a ? a.nr : "");
  // „alle zeigen“ hebt den Rohmaterial-Filter für dieses Feld auf
  const [alle, setAlle] = useState(false);
  const filter = nurRoh && !alle;
  const liste = d.artikel.filter((x) => x.aktiv && (!filter || x.art === "rohmaterial" || x.id === wert)).slice(0, 5000);
  // Rohmaterial mit Werkstoff-Nr. im Vorschlag, damit man auch nach „1.0737“ suchen kann
  // (seit 1.1201.0, Patrick 12. Dezember 2026: „ich will in der bestellung auch nach der werkst nr suchen können“)
  const vorschlag = (x) => {
    const xd = x.daten || {};
    const w = x.art === "rohmaterial" ? String(xd.werkstoff || xd.wkst_nr || (xd.gewatec || {}).IdentNr || "").trim() : "";
    const t = artikelText(x);
    return w && !t.includes(w) ? t + " · " + w : t;
  };
  return (
    <label className="feld erp-feld erp-feld--artnr">
      {/* Mit gewähltem Artikel öffnet „Artikel-Nr.“ das Artikelfenster (Wunsch Patrick 25. November 2026) */}
      {a ? <span className="erp-artnr-link" data-erp-artnr-link role="link" tabIndex={0} title="Artikel öffnen"
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); artikelFensterOeffnen(d, aussen, a); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); artikelFensterOeffnen(d, aussen, a); } }}>Artikel-Nr.</span>
        : <span>Artikel-Nr.</span>}
      {nurRoh && !gesperrt && <button type="button" className="erp-roh-filter" data-erp-roh-filter={filter ? "an" : "aus"}
        title={filter ? "Es werden nur Rohmaterial-Artikel vorgeschlagen. Tippen zeigt alle Artikel." : "Tippen zeigt wieder nur Rohmaterial."}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setAlle(!alle); }}>{filter ? "nur Rohmaterial ✕" : "alle Artikel · nur Rohmaterial?"}</button>}
      <input list={nr} value={text} disabled={gesperrt} data-erp-feld="artikel" placeholder="Nr. tippen …"
        onChange={(e) => {
          const v = e.target.value;
          const f = liste.find((x) => vorschlag(x) === v) || liste.find((x) => artikelText(x) === v) || liste.find((x) => x.nr === v.trim());
          setText(f ? f.nr : v);
          setzen(f ? f.id : "");
        }} />
      <datalist id={nr}>{liste.map((x) => <option key={x.id} value={vorschlag(x)} />)}</datalist>
    </label>
  );
}

// Angaben zum gewählten Artikel als eigene Felder nur zum Lesen
function ArtikelAngaben({ a, idx }) {
  const ad = (a && a.daten) || {};
  const f = (k, label, wert, klasse) => (
    <label key={k} className={"feld erp-feld " + (klasse || "")}><span>{label}</span>
      <input value={wert || ""} readOnly tabIndex={-1} data-erp-artfeld={k} /></label>
  );
  return <>
    {f("idx", "Index", a ? idx : "", "erp-feld--schmal")}
    {f("bez", "Bezeichnung", a ? a.bezeichnung : "", "erp-feld--bez")}
    {f("zeichnung", "Zeichnung", a ? a.zeichnung : "")}
    {f("ident", "Ident-Nr. Kunde", a ? identNr(a) : "")}
  </>;
}


function Positionen({ d, kopf, pos, setPos, bearbeiten, b, aussen, frisch, starten, startFokus }) {
  // Tipp auf eine Position in der Ansicht startet gleich das Bearbeiten und
  // rollt zu dieser Position (Wunsch Patrick 25. November 2026: „die Übersicht,
  // welche jetzt kommt, bringt mir nichts“).
  const fokusId = useRef(null);
  const listeRef = useRef(null);
  useEffect(() => {
    if (!bearbeiten || !fokusId.current || !listeRef.current) return;
    const el = listeRef.current.querySelector('[data-erp-pos-id="' + fokusId.current + '"]');
    fokusId.current = null;
    if (!el) return;
    el.scrollIntoView({ block: "start", behavior: "smooth" });
    el.classList.add("erp-pos--fokus");
    setTimeout(() => el.classList.remove("erp-pos--fokus"), 1600);
  }, [bearbeiten]);
  // Aus der Planwand („Lieferpositionen“ antippen, seit 1.1002.0): gleich wie ein Tipp auf die Position
  useEffect(() => {
    if (!startFokus || !starten || bearbeiten) return;
    if (!(d.posJe.get(b && b.id) || []).some((p) => p.id === startFokus)) return;
    fokusId.current = startFokus;
    starten();
  }, []);
  const typ = kopf.typ;
  const preis = mitPreis(typ);
  const nurRoh = nurRohmaterial(d, typ, kopf.daten, kopf.partner_id);
  // Aufträge und Bestellungen: Menge und Termin kommen aus dem Lieferplan (seit 1.1191.0)
  const lpModus = mitLp(typ);
  const kw = kwKunde(d, kopf.partner_id);
  const setzen = (i, name, w) => setPos((l) => l.map((p, j) => {
    if (j !== i) return p;
    const n = terminNachziehen({ ...p, [name]: w }, name, w, kw, typ);
    if (name === "artikel_id") {
      const a = d.artikelMap.get(w);
      if (a) n.einheit = a.einheit || n.einheit;
    }
    // Preis aus der Preisliste des Artikels nach Menge, solange er nicht
    // von Hand geändert wurde (daten.preisAuto); mit der Preiseinheit
    if (name === "preis" || name === "pe") n.daten = { ...n.daten, preisAuto: false };
    if (name === "pe") n.daten = { ...n.daten, pe: peZahl(w) };
    if ((name === "artikel_id" || name === "menge") && preis) {
      const a = d.artikelMap.get(n.artikel_id);
      const leer = n.preis === "" || n.preis == null;
      const vp = a ? preisFuerMenge(a, n.menge) : null;
      if (vp && (leer || (n.daten && n.daten.preisAuto))) {
        n.preis = vp.preis;
        n.daten = { ...n.daten, pe: vp.pe, preisAuto: true,
          preisHerkunft: preisliste(a).staffeln.length ? "Preisliste ab " + mengeText(vp.ab) + " Stk" : "Artikelpreis" };
        // Einmalige Werkzeugkosten aus der Kalkulation („separat im Angebot“) kommen als
        // einmalige Unterposition dazu (seit 1.1144.0); die so angelegte (auto) folgt
        // Artikel und Menge, eine von Hand geänderte bleibt stehen
        if (typ === "auftrag") {
          const l = unterpos(n);
          const auto = l.findIndex((u) => u.auto);
          if (vp.werkz > 0) {
            const u = { text: "Werkzeugkosten", menge: 1, preis: vp.werkz, pe: 1, art: "einmalig", auto: true };
            n.daten = { ...n.daten, unterpos: auto >= 0 ? l.map((x, j) => (j === auto ? { ...x, preis: vp.werkz } : x))
              : l.concat([{ nr: l.reduce((m, x) => Math.max(m, zahl(x.nr)), 0) + 1, ...u }]) };
          } else if (auto >= 0) n.daten = { ...n.daten, unterpos: l.filter((_, j) => j !== auto) };
        }
      }
    }
    return n;
  }));
  if (!bearbeiten) {
    const s = b ? belegSumme(d, b) : null;
    return (
      <>
        <Tabelle name="beleg.positionen" kopf={["Pos", "Artikel", "Menge", "Termin"].concat(preis ? ["Preis", "Betrag"] : []).concat(["Stand"])}
          zeilen={(d.posJe.get(b.id) || []).map((p) => {
            const a = d.artikelMap.get(p.artikel_id);
            return {
              key: p.id, klasse: "erp-posreihe", klick: () => { if (starten) { fokusId.current = p.id; starten(); } else positionOeffnen(d, aussen, b, p, frisch); },
              zellen: [p.pos, <>{a ? <b>{artikelIdxText(a, posIdx(d, p))}</b> : p.text}{a && a.zeichnung && <small> · Zeichnung {a.zeichnung}{posIdx(d, p) ? " Ind. " + posIdx(d, p) : ""}</small>}
                {a && p.text && <><br /><small>{p.text}</small></>}{p.daten && p.daten.charge && <><br /><small>Charge {p.daten.charge}</small></>}{p.daten && p.daten.schmelze && <><br /><small>Schmelze {p.daten.schmelze}</small></>}{p.daten && p.daten.verpackungsinfo && <><br /><small>Verpackungsinfo {p.daten.verpackungsinfo}</small></>}
                {(p.daten.abrufe || []).length > 0 && <Lieferplan d={d} p={p} />}
                {typ === "auftrag" && <UnterposAnsicht d={d} p={p} preis={preis} />}</>,
              mengeText(p.menge) + " " + (p.einheit || ""), terminText(p)]
                .concat(preis ? [p.preis != null ? chf(p.preis) + (posPe(p) > 1 ? " " + peKurz(posPe(p)) : "") : "", chf(posBetrag(p))] : [])
                .concat([posStand(d, b, p)]),
            };
          })} />
        {preis && s && <div className="erp-summe"><span>Netto {chf(s.netto)}</span><span>MWST {s.satz} % {chf(s.steuer)}</span><b>Total CHF {chf(s.brutto)}</b></div>}
        {/* Neue Position direkt in der Ansicht, ohne zuerst „Bearbeiten“ (Wunsch Patrick 25. November 2026) */}
        {/* Im Lieferschein nicht: dort nur „Positionen hinzufügen“ mit Lagerbuchung (Patrick 9. Dezember 2026:
            „nimm den knopf beim lieferschein weg“) */}
        {/* Auch nicht in der Bestellung ZA extern: dort reicht „Positionen hinzufügen“ (Patrick 12. Dezember 2026:
            „den button + position braucht es nicht in der bestellung. position hinzufügen reicht“) */}
        {typ !== "lieferschein" && !(typ === "bestellung" && (b.daten || {}).fremdleistung && !(b.daten || {}).gewatec)
          && <div><button type="button" className="knopf knopf--klein" data-erp-ansicht-neupos=""
          onClick={() => {
            const alle = d.posJe.get(b.id) || [];
            const naechste = naechstePos(b.typ, alle.map((x) => x.pos));
            positionOeffnen(d, aussen, b, { neu: true, pos: naechste, artikel_id: "", menge: "", einheit: "Stk", preis: null, text: "", daten: {} }, frisch);
          }}>+ Position</button></div>}
      </>
    );
  }
  return (
    <fieldset ref={listeRef} className="erp-liste erp-feld--breit"><legend>Positionen</legend>
      {pos.map((p, i) => {
        // Artikel änderbar, solange auf der Position nichts gebucht ist und kein Folgebeleg darauf zeigt
        const gesperrt = p.id && (d.bewegungen.some((x) => x.position_id === p.id) || folgePositionen(d, p.id).length > 0);
        return (
          <div key={p.id || "n" + i} className="erp-pos" data-erp-pos-id={p.id || ""}>
            {/* Jede Position als eigene Karte mit Kopf (Wunsch Patrick 12. Dezember 2026:
                „trenne hier die positionen klarer, es ist nicht übersichtlich“) */}
            <div className="erp-pos__kopf">
              <span className="erp-pos__nr">{(() => { const n = p.id && (d.posMap.get(p.id) || {}).pos; return n ? "Position " + n : "Neue Position"; })()}</span>
              <span className="erp-pos__titel">{(() => { const a = d.artikelMap.get(p.artikel_id); return a ? artikelIdxText(a, a.idx) : p.text || ""; })()}</span>
              <button type="button" className="knopf knopf--klein knopf--gefahr" title="Position entfernen" data-erp-pos-weg=""
                onClick={() => setPos((l) => l.filter((_, j) => j !== i))}>✕</button>
            </div>
            <div className="erp-liste__zeile">
              <ArtikelWahl d={d} wert={p.artikel_id} setzen={(w) => { if (typ === "auftrag" && w && w !== p.artikel_id) planungshinweiseZeigen(w, "auftrag"); setzen(i, "artikel_id", w); }} gesperrt={gesperrt} aussen={aussen} nurRoh={nurRoh} />
              <ArtikelAngaben a={d.artikelMap.get(p.artikel_id)} idx={p.id && p.artikel_id === (d.posMap.get(p.id) || {}).artikel_id ? posIdx(d, p) : (d.artikelMap.get(p.artikel_id) || {}).idx} />
            </div>
            <div className="erp-liste__zeile">
              {lpModus ? <Feld f={{ name: "menge", label: (p.daten.abrufe || []).some((x) => x.abruf) ? "Rahmenmenge" : "Menge", nurLesen: true }}
                wert={mengeText(zahl(p.menge))} setzen={() => {}} />
                : <Feld f={{ name: "menge", label: "Menge", typ: "zahl" }} wert={p.menge} setzen={(w) => setzen(i, "menge", w)} />}
              <Feld f={{ name: "einheit", label: "Einheit" }} wert={p.einheit} setzen={(w) => setzen(i, "einheit", w)} />
              {/* Im Auftrag und in der Bestellung (seit 1.1199.0): Liste der bekannten Preise beim Antippen, Vorschlag nach Menge (seit 1.1197.0) */}
              {preis && (typ === "auftrag" || typ === "bestellung") ? <PreisFeld d={d} typ={typ} artikelId={p.artikel_id} menge={p.menge} preis={p.preis} pe={posPe(p)}
                auto={!!p.daten.preisAuto} herkunft={p.daten.preisHerkunft || ""}
                feld={<Feld f={{ name: "preis", label: "Preis CHF", typ: "zahl" }} wert={p.preis} setzen={(w) => setzen(i, "preis", w)} />}
                waehlen={(x) => setPos((l) => l.map((q, j) => (j === i ? { ...q, preis: x.preis, daten: { ...q.daten, pe: x.pe, preisAuto: false, preisHerkunft: "" } } : q)))} />
                : preis && <Feld f={{ name: "preis", label: "Preis CHF", typ: "zahl" }} wert={p.preis} setzen={(w) => setzen(i, "preis", w)} />}
              {preis && <Feld f={{ name: "pe", label: "pro", auswahl: PE_AUSWAHL }} wert={String(posPe(p))} setzen={(w) => setzen(i, "pe", w)} />}
              {!lpModus && terminFelder(p, kw, (name, w) => setzen(i, name, w),
                ({ key, name, label, typ, platzhalter, wert, setzen: s2 }) => <Feld key={key} f={{ name, label, typ, platzhalter }} wert={wert} setzen={s2} />)}
              {typ === "auftrag" && b && p.id && p.artikel_id && b.status !== "storniert" && <button type="button" className="knopf knopf--klein" data-erp-pos-ls=""
                title="Lieferschein nur für diese Position"
                onClick={async () => { const n = await frisch(); fensterOeffnen((zu2) => <LieferscheinFenster d={n} b={b} nurPos={p.id} zu={zu2} fertig={frisch} aussen={aussen} />); }}>Liefern</button>}
              {typ === "auftrag" && b && p.id && p.artikel_id && <button type="button" className="knopf knopf--klein" data-erp-planwand-zeigen=""
                title="Den Auftrag dieses Artikels auf der Planwand markieren (ohne ihn zu öffnen)"
                onClick={() => tun(() => inPlanwandZeigen(d, b, p))}>In der Planwand anzeigen</button>}
              {/* Text in derselben Zeile wie Menge und Preis (1.1223.0, Patrick 13. Dezember 2026:
                  „positionen in der höhe kompakter“); auf schmalen Geräten bricht er um */}
              <Feld f={{ name: "text", label: "Text (ohne Artikel: freie Position)" }} wert={p.text} setzen={(w) => setzen(i, "text", w)} />
            </div>
            {/* Schmelze-Nr. und Verpackungsinfo aus der Maske „Lieferschein erstellen“ auch hier änderbar
                (Patrick 16. Dezember 2026: „alles was ich dort eingegeben habe, muss ich im erstellten lieferschein
                noch anpassen können“). Leer gespeichert fällt der Eintrag weg wie im Positionsfenster. */}
            {typ === "lieferschein" && <div className="erp-liste__zeile" data-erp-ls-posdaten="">
              {[["schmelze", "Schmelze-Nr."], ["verpackungsinfo", "Verpackungsinfo"]].map(([k, l]) => (
                <Feld key={k} f={{ name: k, label: l }} wert={p.daten[k] || ""} setzen={(w) => {
                  const n = { ...p.daten, [k]: w }; if (!String(w).trim()) delete n[k]; setzen(i, "daten", n);
                }} />))}
            </div>}
            {typ === "bestellung" && <Feld f={{ name: "vorschrift", label: "Bearbeitungsvorschrift", typ: "textarea", breit: true }}
              wert={p.daten.vorschrift || ""} setzen={(w) => setzen(i, "daten", { ...p.daten, vorschrift: w })} />}
            {typ === "auftrag" && <UnterposEdit d={d} p={p} setzen={(liste) => setzen(i, "daten", { ...p.daten, unterpos: liste })} />}
            {(lpModus || (p.daten.abrufe || []).length > 0) && <div className="erp-feld--breit erp-pos__lp">
              <LieferplanAnsicht d={d} aussen={aussen} b={b} p={p} typ={typ} ohneMenge={lpModus}
                weg={typ === "bestellung" && p.id && b ? async (z) => {
                  const rest = await wareneingangLoeschen(d, b, p, z);
                  if (rest === false) return;
                  // Den Eingang auch im offenen Bearbeiten weglassen, sonst schriebe Speichern ihn wieder hinein
                  // Der Abschluss mit Unterlieferung fällt beim Löschen weg, auch im offenen Bearbeiten (sonst zeigte
                  // der Lieferplan weiter 0 offen und Speichern schriebe ihn zurück)
                  setPos((l) => l.map((x) => {
                    if (x.id !== p.id) return x;
                    const { erledigt_unter, ...dt } = x.daten || {};
                    return { ...x, daten: rest ? { ...dt, eingaenge_rm: rest } : dt };
                  }));
                  await frisch(null, true);
                } : undefined}
                zeilen={(p.daten.abrufe || []).map((x) => ({ ...x, kw: x.kw || (x.termin ? kwText(x.termin) : ""), menge: x.menge ?? "" }))}
                setZeilen={(z) => {
                  setzen(i, "daten", { ...p.daten, abrufe: z.map((x) => ({ ...x, menge: x.menge === "" ? "" : x.menge })) });
                  // Menge der Position = Summe der Fälligkeiten; über setzen, damit der Preis nach Menge mitgeht
                  if (lpModus) setzen(i, "menge", lpSumme(z));
                }} /></div>}
          </div>
        );
      })}
      {typ !== "lieferschein" && <button type="button" className="knopf knopf--klein" data-erp-neupos=""
        onClick={() => setPos((l) => l.concat(posAus([{ artikel_id: "", text: "", menge: "", einheit: "Stk", preis: "", termin: "", termin_kw: "", daten: {} }], typ)))}>
        + Position</button>}
    </fieldset>
  );
}

// Unterpositionen einer Auftragsposition (seit 1.1130.0, wie im Gewatec, z. B. einmalige
// Werkzeugkosten): in der Ansicht unter der Position, mit „verrechnet“ bzw. „offen“
function UnterposAnsicht({ d, p, preis }) {
  const l = unterpos(p);
  if (!l.length) return null;
  return <div className="erp-up" data-erp-up="">{l.map((u, i) => {
    const v = p.id ? upVerrechnet(d, p, u) : "";
    return <div key={i} className="erp-up__zeile" data-erp-up-zeile={u.art || "einmalig"}>
      <span>↳ {u.text || "Unterposition"}</span>
      <small>{u.art === "einheit" ? "pro gelieferte Einheit" : "einmalig"}
        {preis && u.preis != null && u.preis !== "" ? " · " + (u.art === "einheit" ? "" : mengeText(u.menge ?? 1) + " × ") + chf(u.preis) + (peZahl(u.pe) > 1 ? " " + peKurz(u.pe) : "")
          + (u.art === "einheit" ? " je Stk" : " = " + chf(upBetrag(u, p.menge))) : ""}
        {u.art !== "einheit" && <> · {v ? <b className="erp-up--gut">verrechnet{v !== "Gewatec" ? " (RE " + v + ")" : " (Gewatec)"}</b> : <b className="erp-up--offen">noch nicht verrechnet</b>}</>}
      </small>
    </div>;
  })}</div>;
}
function UnterposEdit({ d, p, setzen }) {
  const l = unterpos(p);
  const aendern2 = (i, name, w) => setzen(l.map((u, j) => (j === i ? { ...u, [name]: w, auto: false } : u)));
  const nr = () => l.reduce((m, u) => Math.max(m, zahl(u.nr)), 0) + 1;
  return <div className="erp-feld--breit erp-up erp-up--edit" data-erp-up-edit="">
    {l.length > 0 && <div className="lp-legende">Unterpositionen</div>}
    {l.map((u, i) => {
      const v = p.id ? upVerrechnet(d, p, u) : "";
      return <div key={i} className="erp-liste__zeile" data-erp-up-edit-zeile={i}>
        <Feld f={{ name: "up_text", label: "Unterposition" }} wert={u.text || ""} setzen={(w) => aendern2(i, "text", w)} />
        <Feld f={{ name: "up_art", label: "Verrechnen", auswahl: UP_ARTEN }} wert={u.art || "einmalig"} setzen={(w) => aendern2(i, "art", w)} />
        <Feld f={{ name: "up_menge", label: u.art === "einheit" ? "Menge je Stk" : "Menge", typ: "zahl" }} wert={u.menge ?? 1} setzen={(w) => aendern2(i, "menge", w)} />
        <Feld f={{ name: "up_preis", label: "Preis CHF", typ: "zahl" }} wert={u.preis ?? ""} setzen={(w) => aendern2(i, "preis", w)} />
        {u.art !== "einheit" && <span className="klein erp-up__stand">{v ? "verrechnet" + (v !== "Gewatec" ? " (RE " + v + ")" : " (Gewatec)") : "noch nicht verrechnet"}</span>}
        <button type="button" className="knopf knopf--klein knopf--gefahr" title="Unterposition entfernen" data-erp-up-weg=""
          onClick={() => setzen(l.filter((_, j) => j !== i))}>✕</button>
      </div>;
    })}
    <button type="button" className="knopf knopf--klein" data-erp-up-neu="" title="z. B. einmalige Werkzeugkosten, kommen nur mit der ersten Rechnung"
      onClick={() => setzen(l.concat([{ nr: nr(), text: "Werkzeugkosten", menge: 1, preis: "", pe: 1, art: "einmalig" }]))}>+ Unterposition</button>
  </div>;
}

export function geliefert(d, p) {
  // Bei einer Bestellung: eingegangen (ERP-Wareneingänge und Gewatec-Lieferungen, seit 1.1220.0)
  if (istBestellPos(d, p)) return eingegangen(d, p);
  const erp = p.id ? folgePositionen(d, p.id, "lieferschein") : [];
  return erp.reduce((s, x) => s + zahl(x.menge), 0) + gwGeliefert(d, p, erp);
}

// Offene Menge einer Auftragsposition: mit Lieferplan die Summe der noch offenen Fälligkeiten wie im
// Gewatec (dort zählt eine erledigte Fälligkeit nicht mehr, Mehrlieferung bleibt Überlieferung: 2026006819
// mit 2 × 260 auf 2 × 250 erledigt hat offen 500, nicht 480), dazu was noch nicht eingeplant ist
export function auftragOffen(d, p) {
  const abr = (p.daten || {}).abrufe || [];
  if (posErledigt(p)) return 0;
  if (!abr.length) return Math.max(0, zahl(p.menge) - geliefert(d, p));
  const da = abrufVerteilung(d, p);
  const offen = abr.reduce((s, z, i) => s + Math.max(0, zahl(z.menge) - da[i]), 0);
  const ungeplant = zahl(p.menge) - abr.reduce((s, z) => s + zahl(z.menge), 0);
  return offen + Math.max(0, ungeplant - da.frei);
}

// Abrufe eines Rahmenauftrags, abgehakt nach der gelieferten Menge
function Lieferplan({ d, p }) {
  const ver = abrufVerteilung(d, p);
  return (
    <ul className="erp-abrufe">{(p.daten.abrufe || []).map((x, i) => {
      const m = zahl(x.menge);
      const da = ver[i];
      // Bemerkung mit anzeigen: dort stehen z. B. die Bestellnummern der Abrufe (Patrick 30. November 2026)
      return <li key={i} className={da >= m ? "erp-gut" : ""}>{lpText(x)}: {mengeText(m)}
        {da > 0 && da < m ? " (" + mengeText(da) + " geliefert)" : da >= m ? " ✓" + (x.erledigt ? " erledigt" : "")
          + (ver.unter[i] != null ? " erledigt mit Unterlieferung (" + mengeText(ver.unter[i]) + " geliefert)" : "") : ""}
        {x.bemerkung ? <span className="erp-abrufe__bem" data-erp-abruf-bem=""> · {x.bemerkung}</span> : null}</li>;
    })}</ul>
  );
}

// ---------- Position und Lieferplan als eigene Fenster ----------
// Wie die Auftrags-Position im Gewatec, aber nur das Nötige (Patrick
// 21. November 2026: „es geht nur um die Grundfunktionalität“): Menge,
// Preis, Termin, Text, was schon geliefert ist und die Folgebelege.
export function positionOeffnen(d, aussen, b, p, frisch) {
  fensterOeffnen((zu) => <PositionFenster d={d} aussen={aussen} b={b} p={p} frisch={frisch} zu={zu} />);
}

function PositionFenster({ d, aussen, b, p, frisch, zu }) {
  const t = BELEGTYP[b.typ];
  const preis = mitPreis(b.typ);
  const a = d.artikelMap.get(p.artikel_id);
  const start = { artikel_id: p.artikel_id || "", menge: String(p.menge ?? ""), einheit: p.einheit || "Stk", preis: p.preis == null ? "" : String(p.preis),
    pe: String(posPe(p)), termin: p.termin || "", termin_kw: p.termin_kw || "", text: p.text || "",
    // Schmelze-Nr. vom Rohmaterialzertifikat (Wunsch Patrick 1. Dezember 2026), nur im Lieferschein
    ...(b.typ === "lieferschein" ? { schmelze: (p.daten || {}).schmelze || "", verpackungsinfo: (p.daten || {}).verpackungsinfo || "" } : {}) };
  // Auftrag und Bestellung: Menge und Termin im Lieferplan (seit 1.1191.0)
  const lpModus = mitLp(b.typ);
  const lpStartZeilen = useMemo(() => (lpModus ? posAus([p], b.typ)[0].daten.abrufe.map((x) => ({ ...x, kw: x.kw || (x.termin ? kwText(x.termin) : ""), menge: String(x.menge ?? "") })) : []), []);
  const [lp, setLp] = useState(lpStartZeilen);
  const [w, setW] = useState(start);
  const [laeuft, setLaeuft] = useState(false);
  // Preisvorschlag nach Menge (seit 1.1197.0): gilt, bis der Preis eingetippt oder gewählt ist
  const [pv, setPv] = useState({ auto: !!p.neu && start.preis === "", herkunft: "" });
  const geaendert = standText(w) !== standText(start) || standText(lp) !== standText(lpStartZeilen);
  const set = (name) => (x) => setW((v) => {
    const n = terminNachziehen({ ...v, [name]: x }, name, x, kw, b.typ);
    // Neuer Artikel: Einheit und Preis aus seiner Preisliste mitnehmen
    if (name === "artikel_id") {
      const na = d.artikelMap.get(x);
      if (na) {
        n.einheit = na.einheit || n.einheit;
        const vp = preis ? preisFuerMenge(na, zahl(n.menge)) : null;
        if (vp) { n.preis = String(vp.preis); n.pe = String(vp.pe || 1); }
      }
    }
    return n;
  });
  const artGesperrt = !p.neu && (d.bewegungen.some((x) => x.position_id === p.id) || d.positionen.some((x) => x.bezug_id === p.id));
  const ist = b.typ === "auftrag" ? geliefert(d, p) : b.typ === "bestellung" ? eingegangen(d, p)
    : b.typ === "fertigung" ? gebucht(d, p.id, "fertig") : 0;
  const istText = { auftrag: "Geliefert", bestellung: "Eingegangen", fertigung: "Fertig gemeldet" }[b.typ];
  const folge = d.positionen.filter((x) => x.bezug_id === p.id).map((x) => ({ x, f: d.belegMap.get(x.beleg_id) })).filter((z) => z.f);
  const wert = posBetrag({ ...p, menge: zahl(w.menge), preis: w.preis === "" ? null : zahl(w.preis), daten: { ...(p.daten || {}), pe: peZahl(w.pe) } });
  const kw = ((d.partnerMap.get(b.partner_id) || {}).daten || {}).termin_art === "kw";

  const speichern = async () => {
    // Im Lieferplan-Modus: Menge, Termin und Lieferplan aus den Fälligkeiten
    const lpw = lpModus ? lpFelder({ ...p, _lpNeu: !((p.daten || {}).abrufe || []).length }, lp, kw) : null;
    if (!(zahl(lpw ? lpw.menge : w.menge) > 0) && b.typ !== "proforma") throw new Error(lpw ? "Menge im Lieferplan fehlt." : "Menge fehlt.");
    const daten = { ...(lpw ? lpw.daten : p.daten || {}), pe: peZahl(w.pe) };
    const mt = lpw ? { menge: lpw.menge, termin: lpw.termin, termin_kw: lpw.termin_kw }
      : { menge: zahl(w.menge), termin: w.termin || null, termin_kw: w.termin_kw || null };
    if (b.typ === "lieferschein") {
      if (w.schmelze.trim()) daten.schmelze = w.schmelze.trim(); else delete daten.schmelze;
      // Verpackungsinfo wie die Schmelze je Position (Wunsch Patrick 9. Dezember 2026)
      if (w.verpackungsinfo.trim()) daten.verpackungsinfo = w.verpackungsinfo.trim(); else delete daten.verpackungsinfo;
    }
    if (w.preis !== start.preis || w.pe !== start.pe) daten.preisAuto = false;
    // Aufträge immer mit Preis, Lieferscheine nur aus einem Auftrag (Patrick 12. Dezember 2026)
    if (b.typ === "auftrag" && !(zahl(w.preis) > 0)) throw new Error("Preis fehlt. Ein Auftrag braucht immer einen Preis.");
    if (b.typ === "lieferschein" && p.neu) throw new Error("Lieferschein-Positionen nur aus einem Auftrag: im Auftrag „Lieferschein erstellen“ wählen.");
    const neuArt = w.artikel_id !== start.artikel_id;
    if (neuArt) {
      if (artGesperrt) throw new Error("Die Position hat schon Buchungen oder Folgebelege, der Artikel lässt sich nicht mehr ändern.");
      if (!w.artikel_id && !w.text.trim()) throw new Error("Artikel fehlt.");
      const na = d.artikelMap.get(w.artikel_id);
      daten.idx = na ? na.idx || "" : "";
    }
    if (p.neu) {
      if (!w.artikel_id && !w.text.trim()) throw new Error("Artikel oder Text fehlt.");
      const na = d.artikelMap.get(w.artikel_id);
      await einfuegen("erp_positionen", { beleg_id: b.id, pos: p.pos, artikel_id: w.artikel_id || null, menge: mt.menge, einheit: w.einheit || "Stk",
        preis: w.preis === "" ? null : zahl(w.preis), termin: mt.termin, termin_kw: mt.termin_kw, text: w.text || null,
        daten: { ...daten, idx: na ? na.idx || "" : "" } });
      await artNachziehen(d, b, null, daten);
      alt.meldung("Position " + p.pos + " hinzugefügt.", "gut");
      await frisch(); zu();
      return;
    }
    await aendern("erp_positionen", p.id, { ...(neuArt ? { artikel_id: w.artikel_id || null } : {}), menge: mt.menge, einheit: w.einheit, preis: w.preis === "" ? null : zahl(w.preis),
      termin: mt.termin, termin_kw: mt.termin_kw, text: w.text || null, daten });
    await artNachziehen(d, b, p.id, daten);
    alt.meldung("Position " + p.pos + " gespeichert.", "gut");
    await frisch(); zu();
  };
  // Einzelne Position löschen, der Kopf bleibt (Wunsch Patrick 25. November 2026)
  const posLoeschen = async () => {
    if (artGesperrt) { alt.meldung("Position " + p.pos + " hat schon Buchungen oder Folgebelege und bleibt.", "warn"); return; }
    if (!(await alt.nachfragen({ titel: "Position löschen", gefahr: true, bestaetigen: "Löschen",
      text: "Position " + p.pos + " aus " + t.name + " " + b.nr + " löschen? Der Beleg bleibt." }))) return;
    await loeschen("erp_positionen", p.id);
    alt.meldung("Position " + p.pos + " gelöscht.", "gut");
    await frisch(); zu();
  };
  const schliessen = async () => { if ((await schliessenFragen(geaendert, alt, speichern)) === true) zu(); };
  const artMenue = a && [["Artikel öffnen", () => artikelFensterOeffnen(d, aussen, a)], ["Artikel-Cockpit", () => cockpitOeffnen(d, aussen, a)]];

  const kopf = <>
    <KF label={t.name} nurLesen wert={<b>{b.nr}</b>} />
    <KF label="Position" nurLesen wert={p.pos} />
    {artGesperrt
      ? <KF label="Artikel" nurLesen wert={a ? artikelIdxText(a, posIdx(d, p)) : p.text || "freie Position"} menue={artMenue} />
      : <ArtikelWahl d={d} wert={w.artikel_id} setzen={(x) => { if (b.typ === "auftrag" && x && x !== w.artikel_id) planungshinweiseZeigen(x, "auftrag"); set("artikel_id")(x); }} aussen={aussen} nurRoh={nurRohmaterial(d, b.typ, b.daten, b.partner_id)} />}
    <KF label="Matchcode" nurLesen wert={(d.artikelMap.get(w.artikel_id) || {}).bezeichnung || ""} />
    {(() => {
      const na = d.artikelMap.get(w.artikel_id);
      if (!na) return null;
      const nd = na.daten || {};
      return <>
        <KF label="Index" nurLesen wert={w.artikel_id === p.artikel_id ? posIdx(d, p) : na.idx || ""} />
        <KF label="Zeichnung" nurLesen wert={na.zeichnung || ""} />
        <KF label="Ident-Nr. Kunde" nurLesen wert={identNr(na)} />
      </>;
    })()}
  </>;
  const fuss = <>
    {!p.neu && <button className="knopf knopf--gefahr" data-erp-pos-loeschen="" disabled={artGesperrt}
      title={artGesperrt ? "Hat schon Buchungen oder Folgebelege" : "Nur diese Position löschen"} onClick={() => tun(posLoeschen)}>Position löschen</button>}
    {b.typ === "auftrag" && !p.neu && lpModus && p.artikel_id && <button className="knopf" data-erp-planwand-zeigen="" onClick={() => tun(() => inPlanwandZeigen(d, b, p))}>In der Planwand anzeigen</button>}
    {b.typ === "auftrag" && !p.neu && !lpModus && <button className="knopf" data-erp-pos-lieferplan="" onClick={() => lieferplanOeffnen(d, aussen, b, p, frisch)}>Lieferplan</button>}
    <span className="gf-fuss__luecke" />
    {geaendert && <span className="klein gf-geaendert">nicht gespeichert</span>}
    <button className="knopf knopf--still" data-nein="" onClick={schliessen}>Beenden</button>
    <button className="knopf knopf--haupt" disabled={laeuft || !geaendert} data-erp-speichern="" onClick={async () => {
      setLaeuft(true); await tun(speichern); setLaeuft(false);
    }}>Speichern</button>
  </>;
  return (
    <GFenster titel={t.name + "-Position " + b.nr + " / " + p.pos + (p.neu ? " (neu)" : "")} kopf={kopf} fuss={fuss} zu={schliessen} attr={{ "data-erp-posfenster": p.pos }}>
      <div className="gf-spalten">
        <div>
          {lpModus ? <KF label={lp.some((x) => x.abruf) ? "Rahmenmenge" : "Menge"} nurLesen rechts wert={mengeText(lpSumme(lp))} />
            : <KF label="Menge" name="menge" typ="zahl" rechts wert={w.menge} setzen={set("menge")} />}
          <KF label="ME" name="einheit" wert={w.einheit} setzen={set("einheit")} />
          {preis && (b.typ === "auftrag" || b.typ === "bestellung") ? <PreisFeld d={d} typ={b.typ} artikelId={w.artikel_id} menge={lpModus ? lpSumme(lp) : w.menge} preis={w.preis} pe={w.pe}
            auto={pv.auto} herkunft={pv.herkunft}
            feld={<KF label="Preis CHF" name="preis" typ="zahl" rechts wert={w.preis} setzen={(x) => { setPv({ auto: false, herkunft: "" }); set("preis")(x); }} />}
            waehlen={(x) => { setPv({ auto: false, herkunft: "" }); setW((v) => ({ ...v, preis: String(x.preis), pe: String(x.pe || 1) })); }} />
            : preis && <KF label="Preis CHF" name="preis" typ="zahl" rechts wert={w.preis} setzen={set("preis")} />}
          {preis && <KF label="pro" name="pe" wert={w.pe} setzen={set("pe")} auswahl={PE_AUSWAHL} />}
          {preis && <KF label="Wert CHF" nurLesen rechts wert={chf(wert)} />}
          {!lpModus && terminFelder(w, kw, (name, x) => set(name)(x), ({ key, ...r }) => <KF key={key} {...r} />)}
          {b.typ === "lieferschein" && <KF label="Schmelze-Nr." name="schmelze" wert={w.schmelze} setzen={set("schmelze")} />}
          {b.typ === "lieferschein" && <KF label="Verpackungsinfo" name="verpackungsinfo" wert={w.verpackungsinfo} setzen={set("verpackungsinfo")} />}
        </div>
        <div>
          {istText && <KF label={istText} nurLesen rechts wert={mengeText(ist) + " " + (p.einheit || "")} />}
          {istText && <KF label="Offene Menge" nurLesen rechts wert={mengeText(b.typ === "auftrag" || b.typ === "bestellung" ? auftragOffen(d, p) : Math.max(0, zahl(p.menge) - ist)) + " " + (p.einheit || "")} />}
          {b.typ === "bestellung" && posUnter(p) && <KF label="Abgeschlossen" nurLesen wert={<span data-erp-pos-unter="">mit Unterlieferung
            {(p.daten.erledigt_unter || {}).am ? " am " + datumText(String(p.daten.erledigt_unter.am).slice(0, 10)) : ""}{(p.daten.erledigt_unter || {}).von ? ", " + p.daten.erledigt_unter.von : ""}</span>}
            menue={[["Wieder öffnen (Rest offen)", () => tun(async () => {
              const { erledigt_unter, ...rest } = p.daten || {};
              await aendern("erp_positionen", p.id, { daten: rest });
              // Bestellung wieder offen, sonst zählt der Rest nirgends
              if (b.status === "abgeschlossen") await aendern("erp_belege", b.id, { status: "offen" });
              alt.meldung("Position " + p.pos + " ist wieder offen.", "gut");
              await frisch(); zu();
            })]]} />}
          {!lpModus && (p.daten.abrufe || []).length > 0 && <KF label="Lieferplan" nurLesen wert={(p.daten.abrufe || []).length + " Fälligkeiten"}
            menue={[["Lieferplan öffnen", () => lieferplanOeffnen(d, aussen, b, p, frisch)]]} />}
          <KF label="Text" name="text" typ="textarea" zeilen={4} wert={w.text} setzen={set("text")} breit />
        </div>
      </div>
      {lpModus && <><h3 className="gf-zwischentitel">Lieferplan</h3>
        <LieferplanAnsicht d={d} aussen={aussen} b={b} p={p} zeilen={lp} setZeilen={setLp} typ={b.typ} ohneMenge stlArtikel={w.artikel_id} /></>}
      <h3 className="gf-zwischentitel">Folgebelege</h3>
      <GTabelle kopf={["Beleg", "Nr.", "Datum", "Pos", "Menge"]} rechts={[4]} leer="Noch keine."
        zeilen={folge.map(({ x, f }) => ({ key: x.id, klick: () => belegOeffnen(d, aussen, f),
          zellen: [BELEGTYP[f.typ].name, <b>{f.nr}</b>, datumText(f.datum), x.pos, mengeText(x.menge) + " " + (x.einheit || "")] }))} />
    </GFenster>
  );
}

// „In der Planwand anzeigen“ im Lieferplan eines Auftrags (seit 1.1297.0, Patrick 17. Dezember 2026:
// „dann soll in der planwand der artikel markiert werden, aber noch nicht geöffnet“). Zuerst der
// Planwand-Auftrag der FAs zu dieser Position, sonst einer mit derselben Artikelnummer.
async function inPlanwandZeigen(d, b, p) {
  const a = d.artikelMap.get(p.artikel_id);
  const fas = d.belege.filter((x) => x.typ === "fertigung" && (((x.daten || {}).kunde_auftrag || {}).position_id === p.id
    || x.bezug_id === b.id && (x.daten || {}).kunde_auftrag && String(x.daten.kunde_auftrag.pos) === String(p.pos)));
  folgePositionen(d, p.id, "fertigung").forEach((fp) => { const f = d.belegMap.get(fp.beleg_id); if (f && !fas.includes(f)) fas.push(f); });
  const jobIds = [...new Set(fas.map((f) => ((f.daten || {}).planwand || {}).job_id).filter(Boolean))];
  const faNrs = [...new Set(fas.map((f) => String(f.nr)).filter(Boolean))];
  const felder = "id, job_number, fa_nr, planned_from, ended_at, laeuft, maschine";
  const lesen = async (q) => { const r = await alt.zeitlimit(q, 10000, "Planwand"); if (r.error) throw r.error; return r.data || []; };
  const verkn = [], art = [];
  if (jobIds.length) verkn.push(...await lesen(alt.db.from("planwand").select(felder).in("id", jobIds)));
  if (faNrs.length) verkn.push(...await lesen(alt.db.from("planwand").select(felder).in("fa_nr", faNrs)));
  if (a && a.nr) art.push(...await lesen(alt.db.from("planwand").select(felder).eq("job_number", a.nr)));
  const j = planwandAuftragWaehlen(verkn, art);
  if (!j) { alt.meldung("Für " + (a ? "Artikel " + a.nr : "diese Position") + " steht kein Auftrag auf der Planwand.", "warn"); return; }
  const wo = await planwandAuftragZeigen(j.id, erpApp ? null : alt.balkenZeigen);
  const was = "Auftrag " + j.job_number + (j.maschine ? " (" + j.maschine + ")" : "");
  if (wo === "keiner") {
    // Kein HoferTool-Fenster offen (oder noch die alte Fassung ohne Empfang): erst nach einem Klick
    // öffnen, sonst sperrt der Browser das neue Fenster als Pop-up
    const ok = await alt.nachfragen({ titel: "Planwand öffnen?", text: "Es ist kein HoferTool-Fenster offen. Die Planwand neu öffnen und " + was + " markieren?",
      bestaetigen: "Planwand öffnen" });
    if (ok && !planwandNeuOeffnen(j.id)) alt.meldung("Der Browser hat das Fenster gesperrt.", "warn");
  } else if (wo !== "hier") alt.meldung(was + " ist auf der Planwand markiert.", "gut");
}

// Lieferplan: Fälligkeiten der Position, die Lieferungen werden der Reihe
// nach darauf verteilt. So sieht man Rückstand und was offen ist.
export function lieferplanOeffnen(d, aussen, b, p, frisch) {
  fensterOeffnen((zu) => <LieferplanFenster d={d} aussen={aussen} b={b} p={p} frisch={frisch} zu={zu} />);
}

// Fälligkeiten und Lieferungen nebeneinander wie im Gewatec (Wunsch Patrick
// 25. November 2026, Bild „Auftrag: Lieferplan“): links Fälligkeiten mit
// Zeichen erledigt / offen / im Rückstand und Offen aufgelaufen, rechts die
// Lieferungen, unten die Summen. Gebraucht im Lieferplan-Fenster und beim
// Bearbeiten des Auftrags.
// „Auf Abruf“ (seit 1.934.0, Patrick 27. November 2026: Termine am 31.12. aus dem Gewatec sind
// Rahmenaufträge, die offenen Mengen „müssen auf Abruf gesetzt werden“): Fälligkeit ohne Datum,
// zählt nie als fällig oder Rückstand; das frühere Datum bleibt als „bis“ (Ende des Rahmens)
export const lpText = (x) => (x.abruf ? "auf Abruf" : x.kw ? "KW " + x.kw : datumText(x.termin));
function lpZeileSetzen(z, name, x, typ) {
  if (name === "abruf") return x ? { ...z, abruf: true, bis: z.bis || z.termin || "", termin: "", kw: "" }
    // Häkchen weg: Datum bleibt leer zum Eintragen; „bis“ wird nirgends angezeigt
    // (Patrick 27. November 2026: „lass den text generell weg. wir stellen einfach auf abruf“)
    : { ...z, abruf: false };
  if (name === "termin") return { ...z, termin: x, kw: x ? kwText(x) : "" }; // kwText: halbes Jahr → leer
  if (name === "kw") { x = kwEingabe(x); const t = kwZuDatum(x, new Date(), typ ? kwTag(typ) : 4); return t ? { ...z, kw: x, termin: t } : { ...z, kw: x }; }
  return { ...z, [name]: x };
}

// ohneMenge: die Menge der Position ist die Summe der Fälligkeiten (seit 1.1191.0), dann kein „von …“
// weg: Wareneingang löschen (nur Bestellungen im Bearbeiten, seit 1.1268.0); ohne weg kein Löschknopf
function LieferplanAnsicht({ d, aussen, b, p, zeilen, setZeilen, typ, ohneMenge, weg, stlArtikel }) {
  // Menge einer festen Fälligkeit geht von der Menge „auf Abruf“ weg, die Gesamtmenge bleibt (seit 1.1194.1,
  // Patrick 12. Dezember 2026: „20000 auf abruf … fälligkeit von 2000 … muss sich auf 18000 reduzieren“).
  // Nur wo die Menge der Position die Summe ist (ohneMenge); reicht der Abruf nicht, wächst die Gesamtmenge.
  const vomAbruf = (liste, i, delta) => {
    if (!ohneMenge || !delta) return liste;
    const kand = liste.map((z, j) => j).filter((j) => j !== i && liste[j].abruf);
    const j = [...kand].reverse().find((k) => zahl(liste[k].menge) > 0) ?? kand[kand.length - 1];
    if (j == null) return liste;
    const neu = Math.max(0, zahl(liste[j].menge) - delta);
    return liste.map((z, k) => (k === j ? { ...z, menge: String(neu) } : z));
  };
  // Immer nach Datum, älteste zuoberst, „auf Abruf“ zuunterst (Patrick 12. Dezember 2026). Sortiert wird
  // beim Verlassen des Datums bzw. der KW und beim Häkchen, nicht bei jedem Tastendruck, sonst springt die Zeile
  const setZ = (i, name, x) => {
    let l = zeilen.map((z, j) => (j === i ? lpZeileSetzen(z, name, x, typ) : z));
    if (name === "menge" && !zeilen[i].abruf) l = vomAbruf(l, i, zahl(x) - zahl(zeilen[i].menge));
    if (name === "abruf" && x && ohneMenge && zahl(zeilen[i].menge) > 0 && !zeilen.some((z, j) => j !== i && z.abruf)) {
      l = l.map((z, j) => (j === i ? { ...z, menge: String(Math.max(0, zahl(z.menge) - festSumme(zeilen, i))) } : z));
    }
    setZeilen(name === "abruf" ? lpSortieren(l) : l);
  };
  // Wird die Menge „auf Abruf“ neu eingetragen (vorher leer), ist sie die Gesamtmenge: die festen
  // Fälligkeiten gehen davon weg (Patrick 12. Dezember 2026: „mit zwei fälligkeiten anfangen … neue
  // fälligkeit auf abruf … die 2 schon gesetzten von der menge auf abruf abziehen“)
  const mengeVorher = useRef(0);
  const festSumme = (l, i) => l.reduce((s, z, j) => s + (j !== i && !z.abruf ? zahl(z.menge) : 0), 0);
  const abrufGesamt = (i) => {
    const z = zeilen[i];
    if (!ohneMenge || !z || !z.abruf || mengeVorher.current > 0 || !(zahl(z.menge) > 0)) return;
    mengeVorher.current = zahl(z.menge);
    setZeilen(zeilen.map((x, j) => (j === i ? { ...x, menge: String(Math.max(0, zahl(z.menge) - festSumme(zeilen, i))) } : x)));
  };
  const sortieren = () => { const l = lpSortieren(zeilen); if (l.some((z, i) => z !== zeilen[i])) setZeilen(l); };
  const zeileWeg = (i) => setZeilen(vomAbruf(zeilen, i, zeilen[i].abruf ? 0 : -zahl(zeilen[i].menge)).filter((_, j) => j !== i));
  // Verknüpfte Lieferscheine im HOFER-ERP und dazu die Lieferungen aus dem Gewatec (seit 1.1070.0); ein
  // Gewatec-Lieferschein, den es im HOFER-ERP gibt, lässt sich auch öffnen
  const erp = p.id ? folgePositionen(d, p.id, "lieferschein") : [];
  const lsNr = new Map();
  const gwL = gwLieferungen(d, p, typ === "bestellung" ? [] : erp);
  // Bei Bestellungen: Wareneingänge im HOFER-ERP (Bewegung „eingang“) und aus dem Gewatec (seit 1.1220.0)
  const we = typ === "bestellung" && p.id ? d.bewegungen.filter((x) => x.position_id === p.id && x.art === "eingang") : [];
  if (gwL.length) d.belege.forEach((x) => { if (x.typ === "lieferschein") lsNr.set(x.nr, x); });
  const lieferungen = erp.map((x) => ({ key: x.id, menge: zahl(x.menge), ls: d.belegMap.get(x.beleg_id), f: (x.daten || {}).faelligkeit })).filter((z) => z.ls)
    .map((z) => ({ ...z, nr: z.ls.nr, datum: z.ls.datum || "" }))
    .concat(we.map((x) => ({ key: x.id, menge: Math.abs(zahl(x.menge)), nr: x.charge || "", datum: String(x.created_at || x.am || x.datum || "").slice(0, 10), ls: null, bew: x })))
    .concat(typ === "bestellung" ? rmEingaenge(p).map((e, i) => ({ key: "rm" + (e.k || i), menge: zahl(e.menge), nr: e.ls || "", datum: e.datum || "", ls: null, rm: true, direkt: !!e.direkt, rmE: e })) : [])
    .concat(gwL.map((g, i) => ({ key: "gw" + i, menge: zahl(g.menge), nr: g.nr || "", datum: g.datum || "", ls: typ === "bestellung" ? null : lsNr.get(g.nr) || null, gw: true })))
    .sort((u, v) => u.datum.localeCompare(v.datum) || String(u.nr).localeCompare(String(v.nr)));
  const gesamt = lieferungen.reduce((s, z) => s + z.menge, 0);
  const heute0 = heute();
  let rueck = 0, kum = 0, faelligBis = 0;
  const ver = abrufVerteilung(d, p, zeilen);
  // Mit Unterlieferung (oder im Gewatec) erledigt: der Rest ist nicht mehr offen und kein Rückstand
  // (Patrick 16. Dezember 2026: „im lieferplan steht sie noch auf offen, ist das ok so?“)
  const zuGemacht = typ === "bestellung" && posErledigt(p);
  const verteilt = zeilen.map((z, i) => {
    const m = zahl(z.menge), da = zuGemacht ? zahl(z.menge) : ver[i];
    const faellig = z.termin ? z.termin <= heute0 : false;
    if (faellig) faelligBis += m;
    if (faellig && da < m) rueck += m - da;
    // Überlieferung zählt nicht auf die nächste Fälligkeit (Patrick 17. Dezember 2026)
    kum += Math.max(0, m - da);
    return { m, da, faellig, offen: kum, unter: (ver.unter || {})[i] };
  });
  const summe = zeilen.reduce((s, z) => s + zahl(z.menge), 0);
  const menge = zahl(p.menge);
  // Offen wie im Gewatec: Summe der offenen Fälligkeiten (erledigte zählen nicht mehr)
  const offenSumme = verteilt.reduce((s, v) => s + Math.max(0, v.m - v.da), 0);
  // Jede Lieferung steht rechts auf der Höhe ihrer Fälligkeit, Darüberfahren hebt das Paar hervor (seit 1.1262.0,
  // Patrick 16. Dezember 2026: „lieferungen auf höhe der lieferplanposition“). Hat eine Fälligkeit mehrere
  // Lieferungen, bekommt sie links leere Füllzeilen; Lieferungen ohne Fälligkeit (Überlieferung) kommen zuletzt.
  const zu = lieferZuordnung(zeilen, lieferungen);
  const [hell, setHell] = useState(null);
  const plaetze = [];
  zeilen.forEach((z, i) => {
    const ls = lieferungen.map((l, k) => k).filter((k) => zu[k] === i);
    (ls.length ? ls : [null]).forEach((k, n) => plaetze.push({ i: n ? null : i, f: i, k }));
  });
  lieferungen.forEach((l, k) => { if (zu[k] < 0) plaetze.push({ i: null, f: -1, k }); });
  const istHell = (f) => hell != null && f >= 0 && f === hell && zu.includes(f);
  const zeichen = (v) => (v.m && v.da >= v.m ? <span className="lp-z lp-z--gut" data-erp-lp-unter={v.unter != null ? v.unter : undefined}
      title={zuGemacht ? "abgeschlossen" : v.unter != null ? "erledigt mit Unterlieferung, " + mengeText(v.unter) + " geliefert" : v.da > v.m ? "erledigt mit Überlieferung" : "geliefert"}>✓</span>
    : v.faellig ? <span className="lp-z lp-z--rot" title="im Rückstand">●</span> : <span className="lp-z lp-z--offen" title="offen">●</span>);
  return (
    <div className="lp" data-erp-lp="">
      <div className="lp-seiten">
        <div className="lp-teil">
          <div className="lp-titel">Fälligkeiten</div>
          <div className="gf-tab-huelle"><table className="gf-tab lp-tab">
            <thead><tr><th /><th className="rechts">Pos.</th><th>Abruf</th><th>Datum</th><th>KW</th><th className="rechts">Menge</th><th className="rechts">Offen</th><th>Bemerkung</th><th /></tr></thead>
            <tbody>
              {!zeilen.length && <tr><td colSpan={9} className="gf-tab__leer">Noch keine Fälligkeit.</td></tr>}
              {plaetze.map((pl, n) => {
                const i = pl.i;
                if (i == null) return <tr key={"f" + n} className={"lp-fuell" + (istHell(pl.f) ? " lp-hell" : "")} data-erp-lp-fuell=""
                  onMouseEnter={() => setHell(pl.f)} onMouseLeave={() => setHell(null)}><td colSpan={9} /></tr>;
                const z = zeilen[i], v = verteilt[i];
                return <tr key={i} data-erp-lp-zeile={i} className={(v.m && v.da >= v.m ? "lp-gut" : v.faellig ? "lp-rot" : "lp-offen") + (istHell(i) ? " lp-hell" : "")}
                  onMouseEnter={() => setHell(i)} onMouseLeave={() => setHell(null)}>
                  <td>{zeichen(v)}</td>
                  <td className="rechts">{i + 1}</td>
                  <td><input type="checkbox" checked={!!z.abruf} title="Auf Abruf (ohne festen Termin)" data-erp-feld="abruf" onChange={(e) => setZ(i, "abruf", e.target.checked)} /></td>
                  {z.abruf ? <td colSpan={2} className="lp-abruf" data-erp-lp-abruf="">auf Abruf</td> : <>
                  <td><input type="date" value={z.termin || ""} data-erp-feld="termin" onChange={(e) => setZ(i, "termin", e.target.value)} onBlur={sortieren} /></td>
                  <td><input className="lp-kw" value={z.kw ?? (z.termin ? kwText(z.termin) : "")} placeholder="KW" data-erp-feld="kw" onChange={(e) => setZ(i, "kw", e.target.value)} onBlur={sortieren} /></td></>}
                  <td><input className="gf-rechts lp-menge" inputMode="decimal" value={z.menge ?? ""} data-erp-feld="menge" onChange={(e) => setZ(i, "menge", e.target.value)}
                    onFocus={() => { mengeVorher.current = zahl(z.menge); }} onBlur={() => abrufGesamt(i)} /></td>
                  <td className="rechts">{v.offen > 0 ? mengeText(v.offen) : ""}</td>
                  <td className="lp-bem-zelle"><input className="lp-bem" value={z.bemerkung || ""} data-erp-feld="bemerkung" onChange={(e) => setZ(i, "bemerkung", e.target.value)} /></td>
                  <td><button type="button" className="knopf knopf--klein knopf--gefahr" title="Entfernen" onClick={() => zeileWeg(i)}>✕</button></td>
                </tr>;
              })}
            </tbody>
          </table></div>
          <div className="gf-zeile gf-knoepfe">
            <button type="button" className="knopf knopf--klein" data-erp-lp-neu="" onClick={() => setZeilen(lpSortieren(zeilen.concat([{ termin: "", kw: "", menge: "", bemerkung: "" }])))}>+ Fälligkeit</button>
            {/* Lieferplan wie im Gewatec drucken (seit 1.1305.0, Patrick 18. Dezember 2026), nur bei Aufträgen; steht nach «+ Fälligkeit» und ist gleich gross (1.1305.2) */}
            {typ !== "bestellung" && <button type="button" className="knopf knopf--klein" data-erp-lp-drucken="" title="Lieferplan wie im Gewatec drucken"
              onClick={() => lpDrucken(d, p, { b, zeilen, verteilt, lieferungen, plaetze, lager: lpLagerTotal(d, p),
                summen: { rueck, geliefert: gesamt, offen: offenSumme, bestellt: summe, ueber: gesamt - faelligBis } })}>🖨 Lieferplan drucken</button>}
            {ohneMenge ? <span className="klein" data-erp-lp-summe="">Menge {mengeText(summe)}
              {zeilen.some((z) => z.abruf) ? " · auf Abruf = Rahmen" : " · Fälligkeit auf Abruf macht einen Rahmen"}</span>
            : <span className={"klein" + (Math.abs(summe - menge) > 1e-9 ? " gf-warn" : "")} data-erp-lp-summe="">
              Summe Fälligkeiten {mengeText(summe)} von {mengeText(menge)}
              {summe > menge + 1e-9 ? " · Überlieferung " + mengeText(summe - menge) : summe < menge - 1e-9 ? " · noch nicht eingeplant " + mengeText(menge - summe) : ""}</span>}
          </div>
        </div>
        <div className="lp-teil">
          <div className="lp-titel">Lieferungen</div>
          <div className="gf-tab-huelle"><table className="gf-tab lp-tab">
            <thead><tr><th /><th className="rechts">Pos.</th><th>Datum</th><th>KW</th><th className="rechts">Menge</th><th>Lieferschein</th>{weg && <th />}</tr></thead>
            <tbody>
              {!lieferungen.length && <tr><td colSpan={weg ? 7 : 6} className="gf-tab__leer">Noch nichts geliefert.</td></tr>}
              {lieferungen.length > 0 && plaetze.map((pl, n) => {
                if (pl.k == null) return <tr key={"l" + n} className={"lp-fuell" + (istHell(pl.f) ? " lp-hell" : "")} data-erp-lp-fuell=""><td colSpan={weg ? 7 : 6} /></tr>;
                const i = pl.k, z = lieferungen[i];
                return <tr key={z.key} className={"lp-gut" + (z.ls ? " lp-klick" : "") + (istHell(zu[i]) ? " lp-hell" : "")} data-erp-lp-lief={z.gw ? "gewatec" : z.direkt ? "direkt-za" : z.rm ? "rohmaterial" : "erp"}
                data-erp-lp-zu={zu[i]} onMouseEnter={() => setHell(zu[i] >= 0 ? zu[i] : null)} onMouseLeave={() => setHell(null)}
                onClick={z.ls ? () => belegOeffnen(d, aussen, z.ls) : undefined}>
                <td><span className="lp-z lp-z--gut">●</span></td>
                <td className="rechts">{i + 1}</td><td>{datumText(z.datum)}</td><td>{z.datum ? kwText(z.datum) : ""}</td>
                <td className="rechts">{mengeText(z.menge)}</td><td>{z.ls ? <button type="button" className="gf-verweis lp-ls-link" data-erp-lp-ls={z.nr}
                  title="Lieferschein öffnen" onClick={(e) => { e.stopPropagation(); belegOeffnen(d, aussen, z.ls); }}>{z.nr} öffnen</button>
                  : <span data-erp-lp-ls={z.nr} title={z.direkt ? "Wareneingang direkt zum nächsten ZA, ohne Lagerbuchung" : z.rm ? "Rohmaterial-Eingang ohne Lagerbuchung" : "Lieferschein im Gewatec"}>{z.nr}</span>}</td>
                {/* Wareneingänge aus dem HOFER-ERP lassen sich löschen, die aus dem Gewatec nicht (die kommen beim Abgleich wieder) */}
                {weg && <td>{(z.bew || z.rmE) && <button type="button" className="knopf knopf--klein knopf--gefahr" title="Wareneingang löschen" data-erp-we-weg={z.nr}
                  onClick={(e) => { e.stopPropagation(); weg(z); }}>✕</button>}</td>}
              </tr>;
              })}
            </tbody>
          </table></div>
        </div>
      </div>
      <div className="lp-summen">
        <div><span>Rückstände</span><b className={rueck > 0 ? "erp-rot" : ""} data-erp-lp-rueck="">{mengeText(rueck)}</b></div>
        <div><span>Lieferungen</span><b data-erp-lp-lieferungen="">{mengeText(gesamt)}</b></div>
        <div><span>Offen</span><b data-erp-lp-offen="">{mengeText(offenSumme)}</b></div>
        <div><span>Unter-/Überlieferung</span><b title="Geliefert minus fällig bis heute" data-erp-lp-ueber="">{mengeText(gesamt - faelligBis)}</b></div>
        <div><span>Fälligkeiten</span><b>{mengeText(summe)}</b></div>
      </div>
      <LpLagerbestand d={d} p={p} />
      {typ === "auftrag" && <LpStuecklisteLager d={d} artikelId={stlArtikel || p.artikel_id} offen={offenSumme} />}
    </div>
  );
}

// Lagerbestand der HOCO-Einzelteile im Auftrag (seit 1.1316.0, Patrick 20. Dezember 2026: „im auftrag, falls es
// eine bestellung mit stückliste ist, auch irgendwo den lagerbestand der hoco einzelteile angeben, sobald der
// artikel in der position erfasst ist“). Dieselben Teile wie im Lieferplan-Druck (nur Art „hofer“); Bestand über
// alle Indexe und Lagerplätze. „Für offen“ = offene Menge × Menge je Stück; reicht der Bestand nicht, steht er rot.
function LpStuecklisteLager({ d, artikelId, offen }) {
  const a = artikelId && d.artikelMap.get(artikelId);
  const teile = a ? stuecklisteHoco(d, a) : [];
  if (!teile.length) return null;
  return (
    <div className="lp-lager lp-stl" data-erp-lp-stl="">
      <div className="lp-lager__kopf"><span className="lp-titel">Lagerbestand Einzelteile (HOCO Nr.)</span></div>
      <div className="lp-stl__rahmen"><table className="lp-stl__tab"><thead><tr><th>HOCO Nr.</th><th>Bezeichnung</th>
        <th className="r">je {a.einheit || "Stk"}</th><th className="r">für offen</th><th className="r">am Lager</th><th>Lagerplatz</th></tr></thead>
        <tbody>{teile.map(({ x, t }, i) => {
          const je = (zahl(x.menge) || 1) / (zahl(x.pro) || 1);
          const liste = chargenWahl(d, t.id, null).map((c) => c[2]).sort((u, v) => v.menge - u.menge);
          const total = liste.reduce((s, e) => s + e.menge, 0);
          const bedarf = je * (offen || 0);
          const plaetze = [...new Set(liste.map((e) => lagerText(d, e.lager_id).trim()).filter(Boolean))];
          return <tr key={t.id + "|" + i} data-erp-lp-stl-zeile={t.nr}>
            <td><b>{t.nr}</b>{t.idx ? " / " + t.idx : ""}</td><td>{t.bezeichnung || ""}</td>
            <td className="r">{mengeText(je)}</td><td className="r">{bedarf > 0 ? mengeText(bedarf) : ""}</td>
            <td className={"r" + (bedarf > total ? " erp-rot" : "")} data-erp-lp-stl-bestand=""><b>{mengeText(total)}</b> {t.einheit || "Stk"}</td>
            <td className="klein">{plaetze.join(", ")}</td></tr>;
        })}</tbody></table></div>
    </div>
  );
}

// Lagerbestand des Artikels unten im Lieferplan (seit 1.1272.0, Patrick 16. Dezember 2026: „im lieferplan soll
// generell unten der lagerbestand mit lagerplatz angezeigt werden“). Wie die Auswahl in „Lieferschein erstellen“:
// Bestand · Lagerplatz · FA, nur dieser Artikel samt Index; ohne Lagerplatz steht nur die Lagerart.
function lpLagerTotal(d, p) {
  if (!p.artikel_id) return 0;
  return chargenWahl(d, p.artikel_id, posIdx(d, p)).reduce((s, c) => s + c[2].menge, 0);
}
function LpLagerbestand({ d, p }) {
  if (!p.artikel_id) return null;
  const liste = chargenWahl(d, p.artikel_id, posIdx(d, p)).map((c) => c[2])
    .sort((u, v) => v.menge - u.menge || String(u.charge).localeCompare(String(v.charge)));
  const total = liste.reduce((s, e) => s + e.menge, 0);
  const ein = p.einheit || "Stk";
  return (
    <div className="lp-lager" data-erp-lp-lager="">
      <div className="lp-lager__kopf"><span className="lp-titel">Lagerbestand</span>
        <b data-erp-lp-lager-total="">{mengeText(total)} {ein}</b></div>
      {liste.length ? <div className="lp-lager__liste">
        {liste.map((e) => <span key={e.charge + "|" + (e.lager_id || "")} className="lp-lager__eintrag" data-erp-lp-lager-zeile="">
          <b>{mengeText(e.menge)}</b> · {lagerText(d, e.lager_id).trim()}{e.charge ? " · " + e.charge : ""}</span>)}
      </div> : <div className="klein" data-erp-lp-lager-leer="">Kein Bestand am Lager.</div>}
    </div>
  );
}

// Wareneingang wieder löschen (seit 1.1268.0, Patrick 16. Dezember 2026: „ich muss einen wareneingang auch wieder
// löschen können“). Ein gebuchter Eingang (Bewegung „eingang“) wird samt Lagerbuchung gelöscht, ein Eingang ohne
// Lagerbuchung (Rohmaterial, „Direkt zum nächsten ZA“) fällt aus daten.eingaenge_rm weg. Eingegangen/Offen rechnen
// danach von selbst neu. War die Bestellung abgeschlossen und fehlt jetzt Menge, geht sie wieder auf offen.
// Gibt false bei Abbruch, sonst die neue Liste eingaenge_rm (oder null, wenn eine Bewegung gelöscht wurde).
async function wareneingangLoeschen(d, b, p, z) {
  const ein = (p.einheit || "Stk");
  let text = "Wareneingang " + (z.nr || "") + " über " + mengeText(z.menge) + " " + ein + " löschen?";
  if (z.bew) {
    const x = z.bew;
    const amLager = bestand(d, x.artikel_id).filter((e) => e.charge === x.charge && (e.lager_id || "") === (x.lager_id || ""))
      .reduce((s, e) => s + e.menge, 0);
    text += " Die Lagerbuchung (Charge " + (x.charge || "–") + ", " + lagerText(d, x.lager_id) + ") wird auch gelöscht.";
    if (amLager < z.menge - 1e-9) text += " Achtung: Von dieser Charge sind dort nur noch " + mengeText(Math.max(0, amLager)) + " " + ein
      + " am Lager, der Bestand wird danach negativ.";
  } else text += " Es gab dazu keine Lagerbuchung.";
  const offenWieder = b.status === "abgeschlossen";
  if (offenWieder) text += " Die Bestellung ist abgeschlossen und geht wieder auf offen.";
  // Abschluss mit Unterlieferung (1.1270.0) gilt für den gelöschten Eingang nicht mehr: Rest wieder offen
  const unterWeg = posUnter(d.posMap.get(p.id) || p);
  if (unterWeg) text += " Der Abschluss mit Unterlieferung wird aufgehoben, der Rest ist wieder offen.";
  if (!(await alt.nachfragen({ titel: "Wareneingang löschen", gefahr: true, bestaetigen: "Löschen", text }))) return false;
  let rest = null;
  await tun(async () => {
    const ohneUnter = (daten) => { const { erledigt_unter, ...x } = daten || {}; return x; };
    if (z.bew) {
      await loeschen("erp_bewegungen", z.bew.id);
      if (unterWeg) { const fp = d.posMap.get(p.id) || p; await aendern("erp_positionen", p.id, { daten: ohneUnter(fp.daten) }); }
    } else {
      const frischP = d.posMap.get(p.id) || p;
      // Gleicher Eingang über den Schlüssel k, ältere ohne k über Zeitpunkt, Menge und Lieferschein
      const gleich = (e) => (z.rmE.k ? e.k === z.rmE.k : !e.k && e.am === z.rmE.am && zahl(e.menge) === zahl(z.rmE.menge) && (e.ls || "") === (z.rmE.ls || ""));
      const alle = rmEingaenge(frischP);
      const k = alle.findIndex(gleich);
      if (k < 0) throw new Error("Dieser Wareneingang ist schon weg.");
      rest = alle.filter((_, j) => j !== k);
      await aendern("erp_positionen", p.id, { daten: { ...(unterWeg ? ohneUnter(frischP.daten) : frischP.daten || {}), eingaenge_rm: rest } });
    }
    if (offenWieder) await aendern("erp_belege", b.id, { status: "offen" });
  }, "Wareneingang gelöscht.");
  erpGeaendert("bestellung", false);
  return rest;
}

// ---------- Lieferplan statt Einzel/Rahmen (seit 1.1191.0) ----------
// Patrick 12. Dezember 2026: „wir können ja generell alles über lieferplan abhandeln. sobald ich
// zuerst eine lieferfälligkeit als abruf erstelle, ist es ein rahmen. sonst nicht“ und „direkt im
// lieferplan starten“. Positionen von Aufträgen und Bestellungen haben darum keine eigenen Felder
// Menge und Termin mehr: die Menge ist die Summe der Fälligkeiten, der Termin die erste
// Fälligkeit mit Datum. Eine einzige gewöhnliche Fälligkeit wird wie bisher als Termin und Menge
// der Position gespeichert (ohne Lieferplan), so bleiben Drucke, Planwand und Gewatec gleich.
export const mitLp = (typ) => typ === "auftrag" || typ === "bestellung";
export const kwKunde = (d, partnerId) => ((d.partnerMap.get(partnerId) || {}).daten || {}).termin_art === "kw";
const lpSumme = (zeilen) => zeilen.reduce((s, z) => s + zahl(z.menge), 0);
// Rahmen, sobald eine Position eine Fälligkeit „auf Abruf“ hat
export const artAusPos = (liste) => (liste.some((p) => (((p.daten || {}).abrufe) || []).some((x) => x.abruf)) ? "rahmen" : "einzel");
// Erste Fälligkeit aus Termin und Menge einer Position ohne Lieferplan
function lpStart(p) {
  const kw = p.termin_kw || (p.termin ? kwText(p.termin) : "");
  // Ältere ZA-extern-Bestellungen hatten die Bemerkung nur in daten.lp_bemerkung (bis 1.1233.0)
  return [{ termin: p.termin || "", kw, menge: p.menge ?? "", bemerkung: (p.daten && p.daten.lp_bemerkung) || "" }];
}
// Felder der Position zum Speichern aus den Fälligkeiten. _lpNeu: die Position hatte vorher keinen Lieferplan
export function lpFelder(p, zeilen, kw) {
  const l = lpAbrufe(zeilen);
  const daten = { ...(p.daten || {}) };
  // Die Bemerkung steht jetzt im Lieferplan; die alte Ablage fällt weg, sonst käme sie nach Leeren wieder
  delete daten.lp_bemerkung;
  const menge = lpSumme(l);
  const hatte = !p._lpNeu && (((p.daten || {}).abrufe) || []).length > 0;
  if (!hatte && l.length <= 1 && !(l[0] && (l[0].abruf || l[0].bemerkung))) {
    delete daten.abrufe;
    const z = l[0] || {};
    const termin = z.termin || null;
    return { menge, termin, termin_kw: kw ? (z.kw || (termin ? kwText(termin) : "")) || null : null, daten };
  }
  daten.abrufe = l;
  const erste = l.find((x) => x.termin);
  const termin = erste ? erste.termin : p.termin || null;
  return { menge, termin, termin_kw: kw && termin ? kwText(termin) : kw ? p.termin_kw || null : null, daten };
}

// Nach dem Speichern einer einzelnen Position: Rahmen oder Einzel des Belegs nachführen
export async function artNachziehen(d, b, posId, daten) {
  if (!mitLp(b.typ)) return;
  const liste = (d.posJe.get(b.id) || []).filter((x) => x.id !== posId).concat(daten ? [{ daten }] : []);
  const art = artAusPos(liste);
  if ((b.art || "einzel") !== art) await aendern("erp_belege", b.id, { art, geaendert_am: new Date().toISOString() });
}

// Reihenfolge der Fälligkeiten: mit Datum nach Datum, neue ohne Datum danach, „auf Abruf“ zuunterst (stabil)
function lpSortieren(zeilen) {
  // Ein halb getipptes Jahr („0027-…“) sortierte die Zeile ganz nach oben zu den erledigten Fälligkeiten,
  // dort sah man sie nicht mehr (Patrick 17. Dezember 2026); sie bleibt darum unten wie eine Zeile ohne Datum
  const rang = (z) => (z.abruf ? 2 : z.termin && String(z.termin) >= "1900" ? 0 : 1);
  return zeilen.map((z, i) => [z, i]).sort(([a, i], [b, j]) => rang(a) - rang(b)
    || (rang(a) === 0 ? String(a.termin).localeCompare(String(b.termin)) : 0) || i - j).map(([z]) => z);
}

// Eine feste Fälligkeit zum Speichern; halb getippte Jahre („0027-…“) werden 2027, eine KW mit
// Minus (aus solchen Daten, „-99122/“) wird neu gerechnet
function lpFaelligkeit(z) {
  const termin = terminBereinigt(z.termin || "");
  const kwOk = z.kw && !/^\s*-/.test(String(z.kw)) && termin === (z.termin || "");
  return { termin, kw: kwOk ? z.kw : (termin ? kwText(termin) : ""), menge: zahl(z.menge), bemerkung: z.bemerkung || "", ...lpHaken(z) };
}
// „erledigt“ und „geliefert“ aus dem Gewatec bleiben beim Speichern des Lieferplans erhalten; vorher fielen
// sie weg (Auftrag 2026006827, 17. Dezember 2026: Abrufe KW 34/26 und 37/26 verloren ihren Haken)
function lpHaken(z) {
  return { ...(z.erledigt ? { erledigt: true } : {}), ...(z.geliefert != null && z.geliefert !== "" ? { geliefert: z.geliefert } : {}) };
}
function lpAbrufe(zeilen) {
  return zeilen.filter((z) => zahl(z.menge) > 0 || z.termin || z.kw || z.abruf)
    .map((z) => (z.abruf ? { termin: "", kw: "", abruf: true, bis: z.bis || "", menge: zahl(z.menge), bemerkung: z.bemerkung || "", ...lpHaken(z) }
      : lpFaelligkeit(z)))
    .sort((u, v) => (u.termin || "9").localeCompare(v.termin || "9"));
}

function LieferplanFenster({ d, aussen, b, p, frisch, zu }) {
  const start = (p.daten.abrufe || []).map((x) => ({ termin: x.termin || "", kw: x.termin ? kwText(x.termin) : (x.kw || ""), menge: String(x.menge ?? ""), bemerkung: x.bemerkung || "",
    ...(x.abruf ? { abruf: true, bis: x.bis || "" } : {}), ...lpHaken(x) }));
  const [zeilen, setZeilen] = useState(() => lpSortieren(start));
  const [laeuft, setLaeuft] = useState(false);
  const geaendert = standText(zeilen) !== standText(start);
  const a = d.artikelMap.get(p.artikel_id);
  const kunde = d.partnerMap.get(b.partner_id);
  const bd = b.daten || {};
  const speichern = async () => {
    if (!(lpSumme(zeilen) > 0)) throw new Error("Menge fehlt.");
    const felder = lpFelder({ ...p, _lpNeu: false, daten: { ...(p.daten || {}), abrufe: zeilen } }, zeilen, kwKunde(d, b.partner_id));
    await aendern("erp_positionen", p.id, felder);
    await artNachziehen(d, b, p.id, felder.daten);
    alt.meldung("Lieferplan gespeichert.", "gut");
    await frisch(); zu();
  };
  const schliessen = async () => { if ((await schliessenFragen(geaendert, alt, speichern)) === true) zu(); };
  const kopf = <>
    <KF label={BELEGTYP[b.typ].name} nurLesen wert={<b>{b.nr}</b>} />
    <KF label="Position" nurLesen wert={p.pos} />
    <KF label="Artikel" nurLesen wert={a ? artikelIdxText(a, posIdx(d, p)) : p.text || ""}
      menue={a && [["Artikel öffnen", () => artikelFensterOeffnen(d, aussen, a)], ["Artikel-Cockpit", () => cockpitOeffnen(d, aussen, a)]]} />
    <KF label="Kunde" nurLesen wert={kunde ? partnerText(kunde) : ""} />
    <KF label="Bestellnummer" nurLesen wert={bd.ihre_nr || ""} />
    <KF label="Bestelldatum" nurLesen wert={bd.ihre_datum ? datumText(bd.ihre_datum) : datumText(b.datum)} />
    {bd.zeichen && <KF label="Bestellzeichen" nurLesen wert={bd.zeichen} />}
    <KF label="Menge Position" nurLesen rechts wert={mengeText(zahl(p.menge)) + " " + (p.einheit || "")} />
  </>;
  const fuss = <>
    {b.typ === "auftrag" && p.artikel_id && <button className="knopf" data-erp-planwand-zeigen="" onClick={() => tun(() => inPlanwandZeigen(d, b, p))}>In der Planwand anzeigen</button>}
    <span className="gf-fuss__luecke" />
    {geaendert && <span className="klein gf-geaendert">nicht gespeichert</span>}
    <button className="knopf knopf--still" data-nein="" onClick={schliessen}>Schliessen</button>
    <button className="knopf knopf--haupt" disabled={laeuft || !geaendert} data-erp-speichern="" onClick={async () => {
      setLaeuft(true); await tun(speichern); setLaeuft(false);
    }}>Speichern</button>
  </>;
  return (
    <GFenster titel={BELEGTYP[b.typ].name + ": Lieferplan " + b.nr + " / " + p.pos} kopf={kopf} fuss={fuss} zu={schliessen} attr={{ "data-erp-lieferplan": p.pos }}>
      <LieferplanAnsicht d={d} aussen={aussen} b={b} p={p} zeilen={zeilen} setZeilen={setZeilen} typ={b.typ} ohneMenge />
    </GFenster>
  );
}

export function naechsterAbruf(d, p) {
  const abr = p.daten.abrufe || [], da = abrufVerteilung(d, p);
  for (let i = 0; i < abr.length; i++) if (zahl(abr[i].menge) - da[i] > 1e-9) return zahl(abr[i].menge) - da[i];
  return 0;
}

function posStand(d, b, p) {
  if (b.typ === "auftrag") {
    const fa = folgePositionen(d, p.id, "fertigung").reduce((s, x) => s + zahl(x.menge), 0);
    return mengeText(geliefert(d, p)) + " geliefert" + (fa ? " · " + mengeText(fa) + " in FA" : "");
  }
  if (b.typ === "bestellung") return mengeText(eingegangen(d, p)) + " eingegangen" + (posUnter(p) ? " · abgeschlossen mit Unterlieferung" : (p.daten || {}).erledigt_gewatec ? " · erledigt" : "");
  if (b.typ === "fertigung") return mengeText(gebucht(d, p.id, "fertig")) + " fertig";
  if (b.typ === "lieferschein") return folgePositionen(d, p.id, "rechnung").length ? "verrechnet" : "";
  return "";
}

// Stand eines offenen FA mit dem aktuellen Arbeitsgang (seit 1.987.0, Patrick
// 30. November 2026: „der FA steht im Status Maschine einrichten … Erstteilprüfung …“)
function faStandZelle(d, b, text) {
  if (b.status !== "offen" || !((b.daten || {}).ap || []).length) return text;
  const s = faStandAus(d, b);
  if (!s.started || s.fertig || s.i < 0) return text;
  return <span data-erp-fa-ag={s.ap[s.i].art}>{text} · <b>{s.text}</b>
    {s.teil ? <small data-erp-fa-teil=""> · {mengeText(s.teil)} von {mengeText(s.menge)} eingelagert</small> : null}</span>;
}

// Arbeitsgänge des Fertigungsauftrags zum Abhaken
function Arbeitsgaenge({ d, b, frisch }) {
  const ap = (b.daten || {}).ap || [];
  // Was von selbst erledigt ist (Planwand, QS, Lager), zeigt der Haken mit „automatisch“
  const st = b.status === "offen" ? faStandAus(d, b) : null;
  // Vorschriften des Artikels je Arbeitsgang, mit dem Stand der Massnahmen aus Reklamationen (seit 1.1045.0)
  const faPos = (d.posJe.get(b.id) || []).find((x) => x.artikel_id);
  const faArt = faPos ? d.artikelMap.get(faPos.artikel_id) : null;
  const [rkm] = useMassnahmen(faArt && faArt.art === "hofer" ? faArt.nr : "", b.id);
  if (!ap.length) return <p className="klein">Kein Arbeitsplan beim Artikel hinterlegt.</p>;
  const haken = async (i, an) => {
    const neu = ap.map((x, j) => (j === i ? { ...x, erledigt_am: an ? new Date().toISOString() : null, erledigt_von: an ? alt.meineProfilId() : null } : x));
    const r = await tun(() => aendern("erp_belege", b.id, { daten: { ...b.daten, ap: neu } }));
    if (r !== null) frisch();
  };
  // Position öffnen wie im Artikelfenster (seit 1.921.0, Patrick 27. November 2026: „ich kann die
  // Arbeitsplan-Positionen nicht öffnen“); Änderungen gelten nur für diesen FA
  const oeffnen = (i) => {
    const x = ap[i];
    formular({ titel: "Arbeitsgang " + (x.pos || (i + 1) * 10) + " · FA " + b.nr, felder: agFelder(x), breit: true,
      wert: { ...x, code: x.code || x.ag_code || "" },
      speichern: async (w) => {
        const neu = ap.map((y, j) => (j === i ? { ...y, ...w } : y));
        await aendern("erp_belege", b.id, { daten: { ...b.daten, ap: neu } });
        frisch();
      } });
  };
  return (
    <fieldset className="erp-liste erp-feld--breit"><legend>Arbeitsplan</legend>
      {ap.map((x, i) => (
        <div key={i} className="erp-ag-zeile">
          <label className="feld-haken erp-ag" data-erp-ag={i}>
            <input type="checkbox" checked={!!x.erledigt_am || !!(st && st.ap[i] && st.ap[i].fertig)} onChange={(e) => haken(i, e.target.checked)} />
            <span><b>{x.pos || (i + 1) * 10}</b> {x.bez}{x.maschine ? " · " + x.maschine : ""}{x.te ? " · Stückzeit " + x.te + " s" : ""}
              {x.ruest ? " · Rüsten " + x.ruest + " h" : ""}{x.extern ? " · extern" : ""}{x.pauschal ? " · Pauschal " + x.pauschal + " " + (x.pauschal_einheit || "") : ""}{x.pruef ? " · " + x.pruef : ""}{x.cnc ? " · Programm " + x.cnc : ""}
              {x.erledigt_am && <small> · erledigt {datumText(x.erledigt_am)}{x.visum ? " · Visum " + x.visum : ""}{x.bemerkung ? <span className="erp-ag-bemerkung" data-erp-ag-bemerkung={i}> · {x.bemerkung}</span> : null}</small>}
              {!x.erledigt_am && st && st.ap[i] && st.ap[i].fertig && <small> · automatisch</small>}
              {!x.erledigt_am && x.begonnen_am && <small> · gestartet {datumText(x.begonnen_am)}</small>}
              {st && st.i === i && <b className="erp-ag-jetzt" data-erp-ag-jetzt=""> ◀ aktuell</b>}</span>
          </label>
          <button type="button" className="knopf knopf--klein" data-erp-ag-oeffnen={i} onClick={() => oeffnen(i)}>Öffnen</button>
          {rkm && punkteFuerArt(rkm, agArt(x)).length ? <div className="rkm-hinweis rkm-hinweis--ag" data-erp-ag-hinweise={i}>
            <RkListe punkte={punkteFuerArt(rkm, agArt(x))} /></div> : null}
        </div>))}
    </fieldset>
  );
}

function Buchungen({ d, b }) {
  const liste = d.bewegungen.filter((x) => x.beleg_id === b.id);
  if (!liste.length) return null;
  return (
    <details className="erp-buchungen" open={b.typ === "fertigung"}>
      <summary>Lagerbuchungen ({liste.length})</summary>
      <Tabelle kopf={["Art", "Artikel", "Charge", "Lagerart", "Lagerplatz", "Menge", "Am"]}
        zeilen={liste.map((x) => ({ key: x.id, klasse: x.menge < 0 ? "erp-minus" : "",
          zellen: [x.art, artikelText(d.artikelMap.get(x.artikel_id)), x.charge, (d.lagerMap.get(x.lager_id) || {}).lagerart || "–", (d.lagerMap.get(x.lager_id) || {}).platz || "–", mengeText(x.menge), datumText(x.am)] }))} />
    </details>
  );
}

// ---------- Aktionen je Belegart ----------
function Aktionen({ d, b, aussen, frisch }) {
  // Jede Aktion holt zuerst den frischen Stand: in einem anderen Fenster
  // kann inzwischen gebucht worden sein (Fertigmeldung, Wareneingang)
  // Das frische Laden aller ERP-Daten dauert mit dem ganzen Gewatec-Bestand ein paar Sekunden. Ohne
  // Rückmeldung sah das wie „passiert nichts“ aus, und ein Fehler verschwand still
  // (Patrick 30. November 2026: „wenn ich … einen fertigungsauftrag erstellen will, passiert nichts“).
  const [laeuft, setLaeuft] = useState("");
  const los = (name, fn) => async () => {
    if (laeuft) return;
    setLaeuft(name);
    try { await fn(); }
    catch (err) {
      const t = String((err && err.message) || err);
      alt.meldung("Hat nicht geklappt: " + t, "fehler");
      try { alt.fehlerMerken && alt.fehlerMerken("ERP-Aktion " + name, t); } catch (_) { /* nur Protokoll */ }
    } finally { setLaeuft(""); }
  };
  const text = (name, t) => (laeuft === name ? "Lädt …" : t);
  const k = [];
  const offen = b.status !== "storniert" && b.status !== "abgeschlossen";
  if (b.typ === "auftrag" && offen) {
    k.push(<button key="fa" className="knopf" data-erp-aktion="fa" disabled={!!laeuft} onClick={los("fa", async () => faErstellen(await frisch(), b, aussen))}>{text("fa", "Fertigungsauftrag erstellen")}</button>);
    k.push(<button key="ls" className="knopf" data-erp-aktion="ls" disabled={!!laeuft} onClick={los("ls", async () => { const n = await frisch(); fensterOeffnen((zu) =>
      <LieferscheinFenster d={n} b={b} zu={zu} fertig={frisch} aussen={aussen} />); })}>{text("ls", "Lieferschein erstellen")}</button>);
    k.push(<button key="pr" className="knopf" data-erp-aktion="pr" onClick={() => belegOeffnen(d, aussen, null, kopieVorlage(d, b, "proforma"))}>
      Proformarechnung</button>);
  }
  // Positionen zum Lieferschein hinzufügen, aus offenen Aufträgen desselben Kunden (seit 1.991.0)
  if (b.typ === "lieferschein" && offen && !(b.daten || {}).gewatec) {
    k.push(<button key="lspos" className="knopf" data-erp-aktion="lspos" disabled={!!laeuft} onClick={los("lspos", async () => { const n = await frisch(); fensterOeffnen((zu) =>
      <LieferscheinFenster d={n} zuLs={n.belegMap.get(b.id) || b} zu={zu} fertig={frisch} />); })}>{text("lspos", "Positionen hinzufügen")}</button>);
  }
  // Positionen zur Bestellung ZA extern hinzufügen wie beim Lieferschein (seit 1.1185.0): offene externe
  // Arbeitsgänge beim selben Lieferanten anhaken. ZaFenster erst beim Tippen laden (sonst Kreis-Import)
  if (b.typ === "bestellung" && offen && (b.daten || {}).fremdleistung && !(b.daten || {}).gewatec) {
    k.push(<button key="zapos" className="knopf" data-erp-aktion="zapos" disabled={!!laeuft} onClick={los("zapos", async () => {
      const n = await frisch(); const { ZaFenster } = await import("./ZaFenster.jsx");
      fensterOeffnen((zu) => <ZaFenster d={n} zuBe={n.belegMap.get(b.id) || b} zu={zu} fertig={frisch} aussen={aussen} />); })}>{text("zapos", "Positionen hinzufügen")}</button>);
  }
  // Rohmaterial läuft ohne Lagerbuchung (Patrick 13. Dezember 2026: „im erp bei wareneingang buchen ist immer
  // noch der knopf fürs lager“): bei Rohmaterial-Bestellungen nur „Rohmaterial-Eingang“, sonst wie bisher
  const rohBestellung = b.typ === "bestellung" && (() => {
    const arten = (d.posJe.get(b.id) || []).map((p) => (d.artikelMap.get(p.artikel_id) || {}).art).filter(Boolean);
    return arten.includes("rohmaterial") && !arten.includes("hofer");
  })();
  if (b.typ === "bestellung" && offen && !rohBestellung) {
    k.push(<button key="we" className="knopf" data-erp-aktion="we" disabled={!!laeuft} onClick={los("we", async () => { const n = await frisch(); fensterOeffnen((zu) =>
      <EingangFenster d={n} b={b} zu={zu} fertig={frisch} />); })}>{text("we", "Wareneingang buchen")}</button>);
  }
  // Rohmaterial-Eingang ohne Lagerbuchung (seit 1.1221.0, Patrick 13. Dezember 2026: „den button soll es auch
  // im erp geben in der bestellung“), dasselbe Fenster wie in der Planwand; auch bei Gewatec-Bestellungen
  if (rohBestellung && b.status !== "storniert") {
    k.push(<button key="rm" className="knopf" data-erp-aktion="rm-eingang" onClick={() =>
      rohmaterialEingangOeffnen({ nr: b.nr, materialBez: "", nachher: () => frisch() })}>Rohmaterial-Eingang</button>);
  }
  if (b.typ === "fertigung" && offen) {
    k.push(<button key="mat" className="knopf" data-erp-aktion="material" disabled={!!laeuft} onClick={los("material", async () => { const n = await frisch(); fensterOeffnen((zu) =>
      <MaterialFenster d={n} b={b} zu={zu} fertig={frisch} />); })}>{text("material", "Material entnehmen")}</button>);
    k.push(<button key="fm" className="knopf" data-erp-aktion="fertig" disabled={!!laeuft} onClick={los("fertig", async () => { const n = await frisch(); fensterOeffnen((zu) =>
      <FertigFenster d={n} b={b} zu={zu} fertig={frisch} />); })}>{text("fertig", "Fertig melden")}</button>);
  }
  if (b.typ === "rechnung") {
    k.push(<button key="gs" className="knopf" data-erp-aktion="gs" onClick={() => gutschriftAusRechnung(d, aussen, b)}>
      Gutschrift aus Rechnung</button>);
  }
  const folge = d.belege.filter((x) => x.bezug_id === b.id || (d.posJe.get(x.id) || [])
    .some((p) => (d.posJe.get(b.id) || []).some((q) => q.id === p.bezug_id)));
  return (
    <>
      {k.length > 0 && <div className="erp-aktionen">{k}</div>}
      {folge.length > 0 && <p className="erp-folge">Folgebelege: {folge.map((x) => (
        <button key={x.id} className="knopf knopf--klein knopf--still" onClick={() => belegOeffnen(d, aussen, x)}>
          {BELEGTYP[x.typ].kurz} {x.nr}</button>))}</p>}
    </>
  );
}

// Gutschrift aus Rechnung, Proforma aus Auftrag: Positionen mit Verweis
// Gutschrift aus Rechnung (seit 1.1216.0, Patrick 13. Dezember 2026 zu Porto und Verpackung:
// „es soll fragen“). Porto und Verpackung der Rechnung kommen nicht still mit; hat die Rechnung
// welche, fragt es, und mit „Ja“ steht der Betrag als eigene Pauschal-Zeile in der Gutschrift
// (dort noch änderbar oder löschbar). Die Gewatec-Kopfwerte (hausporto) werden nicht mehr
// mitkopiert, sonst zählten sie in der Gutschrift still mit.
async function gutschriftAusRechnung(d, aussen, b) {
  const v = kopieVorlage(d, b, "gutschrift");
  if (v.daten.gewatec) v.daten = { ...v.daten, gewatec: { ...v.daten.gewatec, hausporto: null, hausverpackung: null } };
  const neben = belegNebenkosten(d, b);
  if (neben > 0) {
    const ja = await alt.nachfragen({ titel: "Porto und Verpackung", bestaetigen: "Ja, gutschreiben", abbrechen: "Nein",
      text: "Die Rechnung " + b.nr + " enthält Porto und Verpackung von CHF " + chf(neben) + ". Sollen diese auch gutgeschrieben werden?" });
    if (ja) v.positionen = [...v.positionen, { id: null, artikel_id: null, text: "Porto u. Verpackung zu Rechnung " + b.nr, menge: 1, einheit: "Pausch.",
      preis: neben, bezug_id: null, termin: null, daten: { pauschal: true } }];
  }
  belegOeffnen(d, aussen, null, v);
}
function kopieVorlage(d, b, typ) {
  const p = d.partnerMap.get(b.partner_id);
  const pd = (p && p.daten) || {};
  const rechnungAn = anschriften(p, "rechnung");
  return {
    typ, partner_id: b.partner_id, bezug_id: b.id,
    daten: { ...b.daten, fibu_am: null, anschrift: typ === "lieferschein" ? b.daten.anschrift : b.daten.rechnung_an || (rechnungAn[1] || rechnungAn[0])[1],
      mwst: b.daten.mwst ?? pd.mwst, text: typ === "gutschrift" ? "Gutschrift zu Rechnung " + b.nr : b.daten.text },
    positionen: (d.posJe.get(b.id) || []).map((x) => ({ ...x, id: null, bezug_id: x.id, termin: null })),
  };
}

async function faErstellen(d, b, aussen) {
  const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id);
  if (!pos.length) { alt.meldung("Keine Position mit Artikel.", "warn"); return; }
  const offen = (p) => Math.max(0, zahl(p.menge) - folgePositionen(d, p.id, "fertigung").reduce((s, x) => s + zahl(x.menge), 0));
  const w = await alt.dialogFelder({
    titel: "Fertigungsauftrag erstellen", bestaetigen: "Erstellen",
    text: "Der Fertigungsauftrag übernimmt den Arbeitsplan des Artikels (mit Index).",
    felder: [
      { name: "pos", label: "Position", auswahl: pos.map((p) => [p.id, p.pos + " · " + artikelText(d.artikelMap.get(p.artikel_id)) + " · offen " + mengeText(offen(p))]), wert: pos[0].id },
      { name: "menge", label: "Menge", wert: String(offen(pos[0]) || pos[0].menge), dezimal: true, pflicht: true },
      { name: "termin", label: "Fertig bis", typ: "date", wert: pos[0].termin || "" },
    ],
  });
  if (!w) return;
  const p = pos.find((x) => x.id === w.pos);
  const a = d.artikelMap.get(p.artikel_id);
  if (!a) { alt.meldung("Den Artikel dieser Position gibt es nicht mehr im HOFER-ERP.", "warn"); return; }
  // Arbeitsplan vor dem Anlegen anpassen (seit 1.1250.0, Patrick 15. Dezember 2026: „egal wo“)
  const { arbeitsplanAnpassen, apGeaendert, apInsArtikel } = await import("../../planwand/FaArbeitsplan.jsx");
  const apArt = a.arbeitsplan || [];
  const apWahl = await arbeitsplanAnpassen({ titel: "Arbeitsplan für den FA · " + (a.nr || ""), ap: apArt, bestaetigen: "Erstellen",
    text: mengeText(zahl(w.menge)) + ". Arbeitsgänge prüfen und bei Bedarf anpassen, dann „Erstellen“." });
  if (!apWahl) return;
  const apFa = apWahl.ap;
  const apEigen = apGeaendert(apArt, apFa) && !(apWahl.imArtikel && await apInsArtikel(a, apFa));
  const fa = await tun(async () => {
    const kopf = await einfuegen("erp_belege", { typ: "fertigung", nr: naechsteBelegNr(d, "fertigung"), partner_id: b.partner_id,
      datum: heute(), bezug_id: b.id, daten: { ap: apFa.map((x) => ({ ...x, erledigt_am: null })),
        ...(apEigen ? { ap_angepasst: true } : {}) } });
    await einfuegen("erp_positionen", { beleg_id: kopf.id, pos: 10, artikel_id: a.id, menge: zahl(w.menge), einheit: p.einheit,
      termin: w.termin || null, bezug_id: p.id, daten: {} });
    return kopf;
  }, "Fertigungsauftrag erstellt.");
  if (fa) {
    erpGeaendert("fertigung", false);
    const n = await allesLaden(); aussen(); belegOeffnen(n, aussen, n.belegMap.get(fa.id));
    // Gleich die WBG dazu (seit 1.1250.0, Patrick 15. Dezember 2026)
    try { await (await import("../../planwand/faDrucken.js")).wbgZumFa(fa.nr); } catch (_) { /* Meldung kommt von dort */ }
  }
}

// Bestand eines Artikels als Auswahl. Nur genau dieser Artikel samt Index:
// Bestand mit Index A kann einen Auftrag mit Index B nie beliefern.
export function chargenWahl(d, artikelId, idx) {
  return bestand(d, artikelId).filter((e) => e.menge > 0 && (idx == null || e.idx === idx))
    // Zuerst der Bestand, dann der Lagerplatz, dann die Charge (FA) ohne das Wort „Charge“
    // (Patrick 16. Dezember 2026, Maske „Lieferschein erstellen“)
    .map((e) => [e.charge + "|" + (e.lager_id || ""), mengeText(e.menge) + " · " + lagerText(d, e.lager_id) + " · " + e.charge, e]);
}

// Zu welcher Fälligkeit gehört eine Lieferung (Index oder -1)? Gespeichert ist das nur bei Lieferscheinen
// im HOFER-ERP mit gewählter Fälligkeit; sonst werden die Lieferungen nach Datum der Reihe nach auf die
// Fälligkeiten verteilt und gehören zu der, auf die ihr grösster Teil fällt. So bleibt eine kleine
// Überlieferung (5'010 auf 5'000) bei ihrer Fälligkeit und eine Restlieferung (651) bei der angefangenen.
export function lieferZuordnung(abr, lief) {
  const rest = abr.map((z) => zahl(z.menge));
  const zu = lief.map(() => -1);
  lief.forEach((l, k) => {
    const f = l.f;
    if (!f) return;
    const i = abr[f.i] && String(abr[f.i].termin || "") === String(f.termin || "") ? f.i
      : f.termin ? abr.findIndex((z) => String(z.termin || "") === String(f.termin)) : -1;
    if (i >= 0) { zu[k] = i; rest[i] -= l.menge; }
  });
  lief.forEach((l, k) => {
    if (zu[k] >= 0) return;
    let m = l.menge, best = -1, bestN = 0;
    for (let j = 0; j < abr.length && m > 1e-9; j++) {
      const n = Math.min(m, Math.max(0, rest[j]));
      if (n > bestN + 1e-9) { bestN = n; best = j; }
      rest[j] -= n; m -= n;
    }
    zu[k] = best;
  });
  return zu;
}

// Lieferungen auf die Fälligkeiten verteilen (seit 1.976.0, Patrick 30. November 2026:
// „will auswählen welche fälligkeit ich beliefern will“). Seit 1.1285.0 ohne Übertrag (Patrick 17. Dezember 2026:
// „lass auch die berechnung von unter und überlieferungen auf die nächsten fälligkeiten weg … wenn überliefert
// wird, soll die fälligkeit erledigt sein, aber nicht auf die nächste fälligkeit angerechnet werden“): Eine
// Lieferschein-Position mit gewählter Fälligkeit (daten.faelligkeit = { i, termin }) zählt ganz zu dieser, auch
// eine Mehrmenge. Weniger als fällig bleibt Teillieferung, ausser beim Erstellen wurde „Fälligkeit erledigen“
// gewählt (faelligkeit.erledigt): dann gilt sie als ganz geliefert, die echte Menge steht in da.unter[i].
// Nur Lieferungen ohne gewählte Fälligkeit (ältere Lieferscheine, Gewatec) werden noch der Reihe nach angerechnet.
// Gibt je Fälligkeit die gelieferte Menge.
export function abrufVerteilung(d, p, liste) {
  const abr = liste || ((p.daten || {}).abrufe || []);
  const da = abr.map(() => 0);
  const zuGemacht = new Set();
  let frei = 0;
  for (const x of p.id ? folgePositionen(d, p.id, "lieferschein") : []) {
    const m = zahl(x.menge);
    const f = (x.daten || {}).faelligkeit;
    // Index zuerst, falls der Lieferplan seither umgestellt wurde über den Termin
    const i = !f ? -1 : abr[f.i] && String(abr[f.i].termin || "") === String(f.termin || "") ? f.i
      : f.termin ? abr.findIndex((z) => String(z.termin || "") === String(f.termin)) : -1;
    if (i >= 0) { da[i] += m; if (f.erledigt) zuGemacht.add(i); } else frei += m;
  }
  // Lieferungen aus dem Gewatec ohne Gegenstück im HOFER-ERP (seit 1.1070.0); bei Bestellungen dazu
  // die Wareneingänge im HOFER-ERP (seit 1.1220.0)
  // Rohmaterial-Eingänge ohne Lagerbuchung (seit 1.1221.0) gibt es nur an Bestellpositionen
  // Im Bearbeiten fehlt der Position beleg_id, dann über die gespeicherte Position (sonst fehlten dort die
  // gebuchten Wareneingänge in Offen, gefunden 1.1268.0)
  const bp = istBestellPos(d, p.beleg_id ? p : (p.id && d.posMap.get(p.id)) || p);
  if (bp) frei += p.id ? gebucht(d, p.id, "eingang") : 0;
  frei += rmGeliefert(p);
  frei += gwGeliefert(d, p, bp ? [] : undefined);
  // Im Gewatec erledigte Fälligkeiten (erledigt, seit 1.1070.0) zuerst: sie gelten als ganz geliefert und
  // nehmen, was im Gewatec darauf geliefert wurde (geliefert); Mehrlieferung bleibt Überlieferung wie im
  // Gewatec und deckt keine offene Fälligkeit (2026006819: 2 × 260 auf 2 × 250, die 500 bleiben offen)
  abr.forEach((z, i) => {
    if (!z.erledigt) return;
    const n = Math.min(frei, Math.max(0, zahl(z.geliefert ?? z.menge) - da[i]));
    frei -= n; da[i] = Math.max(zahl(z.menge), da[i]);
  });
  abr.forEach((z, i) => { if (z.erledigt || zuGemacht.has(i)) return; const n = Math.min(frei, Math.max(0, zahl(z.menge) - da[i])); da[i] += n; frei -= n; });
  // Mit Unterlieferung erledigt: zählt als ganz geliefert, die echte Menge bleibt zum Anzeigen
  da.unter = {};
  zuGemacht.forEach((i) => { if (da[i] < zahl(abr[i].menge)) { da.unter[i] = da[i]; da[i] = zahl(abr[i].menge); } });
  da.frei = frei;
  return da;
}

// Vorschlag aus dem Lager: der Reihe nach aus den Chargen bis zur gewünschten Menge
function chargenVorschlag(ch, menge) {
  let rest = menge;
  const t = [];
  for (const c of ch) {
    if (!(rest > 1e-9)) break;
    const n = Math.min(rest, c[2].menge);
    t.push({ charge: c[0], menge: String(n) }); rest -= n;
  }
  return t.length ? t : [{ charge: ch.length ? ch[0][0] : "", menge: "0" }];
}

// Bruttogewicht-Feld mit Nettogewicht als Hilfe. Beim Hinzufügen weiterer Positionen (bisher = schon erstellte
// Positionen des Lieferscheins) zählt das Netto alles zusammen, damit bei der letzten Position das ganze Brutto
// eingegeben werden kann (Patrick 9. Dezember 2026).
function BruttoNetto({ d, pos, w, summe, vs, vsSetzen, bisher }) {
  // Nettogewicht = Teilegewicht des Artikels × Menge (Patrick 1. Dezember 2026)
  let kg = 0, fehlt = 0;
  const gew = (id) => Number((((d.artikelMap.get(id) || {}).daten) || {}).gewicht) || 0;
  (bisher || []).filter((p) => p.artikel_id).forEach((p) => { const g = gew(p.artikel_id); if (!g) fehlt++; kg += g * zahl(p.menge); });
  pos.forEach((p, i) => { if (!w[i].an) return; const g = gew(p.artikel_id); if (!g) fehlt++; kg += g * summe(w[i]); });
  return <>
    <Feld f={{ name: "gewicht_brutto", label: "Gesamtgewicht brutto kg", typ: "zahl" }} wert={vs.gewicht_brutto} setzen={(v) => vsSetzen("gewicht_brutto", v)} />
    <p className="klein erp-feld--breit" data-erp-ls-netto="">{bisher ? "Nettogewicht gesamt (bisherige und neue Positionen)" : "Nettogewicht"}: <b>{kg ? (Math.round(kg * 10) / 10).toFixed(1) + " kg" : "–"}</b>
      {fehlt ? " (bei " + fehlt + " Position" + (fehlt > 1 ? "en" : "") + " fehlt das Teilegewicht im Artikel)" : ""}</p>
  </>;
}

// Versand und Verpackung im Lieferschein (seit 1.1264.0, Patrick 16. Dezember 2026: „alles was ich dort
// [in der Maske Lieferschein erstellen] eingegeben habe, muss ich im erstellten lieferschein noch anpassen
// können. das heisst, ich will im lieferschein die felder auch sehen“). Dieselben Felder wie in der Maske,
// gleich unter den Positionen; in der Ansicht zum Lesen (Tipp darauf startet Bearbeiten), im Bearbeiten änderbar.
// Die Verpackungsvorschrift ist intern und wird nicht gedruckt (Patrick 16. Dezember 2026).
function LsVersand({ d, kopf, setDaten, bearbeiten, pos, starten }) {
  const k = kopf.daten || {};
  let kg = 0, fehlt = 0;
  pos.filter((p) => p.artikel_id).forEach((p) => {
    const g = Number((((d.artikelMap.get(p.artikel_id) || {}).daten) || {}).gewicht) || 0;
    if (!g) fehlt++; kg += g * zahl(p.menge);
  });
  const netto = <p className="klein erp-feld--breit" data-erp-ls-netto="">Nettogewicht: <b>{kg ? (Math.round(kg * 10) / 10).toFixed(1) + " kg" : "–"}</b>
    {fehlt ? " (bei " + fehlt + " Position" + (fehlt > 1 ? "en" : "") + " fehlt das Teilegewicht im Artikel)" : ""}</p>;
  // Die Verpackungsvorschrift nur noch bei älteren Lieferscheinen, die eine haben (seit 1.1265.1 nicht mehr in der Maske)
  const felder = [
    ...(k.verpackung ? [[{ name: "verpackung", label: "Verpackung (Vorschrift, intern, nicht gedruckt)" }, k.verpackung]] : []),
    [{ name: "endverpackung", label: "Endverpackung (gedruckt)", platzhalter: "z.B. 1 EW Palette 80x60x50cm" }, k.endverpackung],
    [{ name: "verp_kosten", label: "Verpackungskosten CHF" }, k.verp_kosten],
    [{ name: "porto", label: "Porto CHF" }, k.porto],
    [versandFeld(d, k.versand), k.versand],
    [{ name: "gewicht_brutto", label: "Gesamtgewicht brutto kg", typ: "zahl" }, k.gewicht_brutto],
  ];
  if (bearbeiten) return (
    <fieldset className="erp-formular erp-ls-versand erp-feld--breit" data-erp-ls-versand-beleg="bearbeiten"><legend>Versand und Verpackung</legend>
      {felder.map(([f, w]) => <Feld key={f.name} f={f} wert={w || ""} setzen={(v) => setDaten(f.name, v)} />)}
      {netto}
    </fieldset>);
  return (
    <fieldset className={"erp-ls-versand erp-feld--breit" + (starten ? " erp-ls-versand--tipp" : "")} data-erp-ls-versand-beleg="ansicht"
      title={starten ? "Antippen zum Ändern" : undefined} onClick={starten || undefined}><legend>Versand und Verpackung</legend>
      <dl className="erp-kopf">{felder.map(([f, w]) => <div key={f.name} data-erp-ls-wert={f.name}><dt>{f.label}</dt><dd>{w ? (f.name === "gewicht_brutto" ? w + " kg" : w) : "–"}</dd></div>)}</dl>
      {netto}
    </fieldset>);
}

export function LieferscheinFenster({ d, b, zu, fertig, nurPos, zuLs, aussen }) {
  // Aus einer Position: nur diese; aus dem Kopf: alle zur Auswahl. Mit zuLs (seit 1.991.0, Patrick 1. Dezember
  // 2026: „ich will in einem lieferschein auch lieferscheinpositionen hinzufügen können“): alle offenen
  // Positionen der offenen Aufträge desselben Kunden, angehängt an den bestehenden Lieferschein.
  const auftragJe = new Map();
  const pos = zuLs
    ? d.belege.filter((x) => x.typ === "auftrag" && x.partner_id === zuLs.partner_id && x.status !== "storniert" && x.status !== "abgeschlossen")
      .flatMap((x) => (d.posJe.get(x.id) || []).filter((p) => p.artikel_id && !(p.daten || {}).erledigt_gewatec
        && auftragOffen(d, p) > 1e-9).map((p) => { auftragJe.set(p.id, x); return p; }))
    : (d.posJe.get(b.id) || []).filter((p) => p.artikel_id && (!nurPos || p.id === nurPos));
  // Vorschlag zuoberst (seit 1.1290.0, Patrick 17. Dezember 2026: „zeige mir zuoberst dort als vorschlag den auftrag
  // an, für welchen ich die position davor erstellt habe“): die letzte Position des Lieferscheins zeigt über bezug_id
  // auf ihre Auftragsposition. Deren Auftrag kommt nach oben, die Position selbst zuerst (z. B. die nächste
  // Fälligkeit desselben Lieferplans). Sortiert wird stabil, damit die Reihenfolge zu w passt.
  const vorschlag = (() => {
    if (!zuLs) return null;
    const lsp = (d.posJe.get(zuLs.id) || []).filter((x) => x.bezug_id && auftragJe.has(x.bezug_id));
    if (!lsp.length) return null;
    const letzte = lsp.reduce((a, x) => (zahl(x.pos) >= zahl(a.pos) ? x : a));
    return { posId: letzte.bezug_id, auftragId: auftragJe.get(letzte.bezug_id).id };
  })();
  const rang = (p) => (!vorschlag ? 2 : p.id === vorschlag.posId ? 0 : (auftragJe.get(p.id) || {}).id === vorschlag.auftragId ? 1 : 2);
  if (vorschlag) pos.sort((x, y) => rang(x) - rang(y));
  // Fälligkeiten je Position als Auswahl [index, Text, Vorschlag, noch nicht beliefert]. Vorgeschlagen wird die Menge
  // der Lieferplanposition, nicht die rechnerisch offene (Patrick 16. Dezember 2026: „es soll die menge in der
  // lieferplanposition vorschlagen. egal ob bei der vorgegangenen lieferposition überliefert oder unterliefert
  // wurde“): Eine Fälligkeit ohne eigenen Lieferschein zählt mit ihrer vollen Menge, auch wenn eine Überlieferung
  // davor sie rechnerisch schon deckt; eine teilweise belieferte bleibt mit ihrem Rest wählbar, ist aber nicht
  // mehr die vorgewählte (die nächste unbelieferte kommt zuerst).
  const faelligWahl = (p) => {
    const abr = (p.daten || {}).abrufe || [];
    const da = abrufVerteilung(d, p);
    const direkt = new Set();
    for (const x of p.id ? folgePositionen(d, p.id, "lieferschein") : []) {
      const f = (x.daten || {}).faelligkeit;
      if (!f) continue;
      const i = abr[f.i] && String(abr[f.i].termin || "") === String(f.termin || "") ? f.i
        : f.termin ? abr.findIndex((z) => String(z.termin || "") === String(f.termin)) : -1;
      if (i >= 0) direkt.add(i);
    }
    return abr.map((x, i) => {
      const unbeliefert = !x.erledigt && !direkt.has(i);
      const m = unbeliefert ? zahl(x.menge) : Math.max(0, zahl(x.menge) - da[i]);
      return [String(i), lpText(x) + (unbeliefert ? " · " + mengeText(m) : " · offen " + mengeText(m)), m, unbeliefert];
    }).filter((x) => x[2] > 1e-9);
  };
  const faelligStart = (fw) => (fw.find((x) => x[3]) || fw[0]);
  const [w, setW] = useState(() => pos.map((p) => {
    const offen = auftragOffen(d, p);
    const ch = chargenWahl(d, p.artikel_id, posIdx(d, p));
    const fw = faelligWahl(p);
    const f0 = fw.length ? faelligStart(fw) : null;
    const vor = f0 ? f0[2] : offen;
    const lager = ch.reduce((s2, c) => s2 + c[2].menge, 0);
    return { id: p.id, an: !zuLs && (offen > 0 || !!f0) && ch.length > 0, faellig: f0 ? f0[0] : "", teile: chargenVorschlag(ch, Math.min(vor, lager)) };
  }));
  const [laeuft, setLaeuft] = useState(false);
  // Suche in der Liste (seit 1.1147.0, Patrick 9. Dezember 2026: „beim lieferschein position hinzufügen, will ich in
  // der liste suchen können. wenn es viele aufträge hat, ist es unübersichtlich“). Die Auswahl hängt an w, nicht an
  // der Anzeige: Gefilterte Zeilen behalten ihren Haken, angehakte bleiben immer sichtbar.
  const [suche, setSuche] = useState("");
  const posSuchText = (p) => {
    const au = auftragJe.get(p.id) || b || {};
    const k = kundenNummern(d, [p]);
    return [au.nr, (au.daten || {}).ihre_nr, p.pos, artikelText(d.artikelMap.get(p.artikel_id)), artikelIdxText(d.artikelMap.get(p.artikel_id), posIdx(d, p)),
      p.text, k.ka.join(" "), k.zn.join(" "), k.bz.join(" "), k.mt,
      ((p.daten || {}).abrufe || []).map((x) => (x.bemerkung || "") + " " + lpText(x)).join(" ")].join(" ");
  };
  const ohneS = !suche.trim();
  const zeigen = pos.map((p, i) => ohneS || (w[i] && w[i].an) || passt(suche, posSuchText(p)));
  const angehakt = w.filter((x) => x.an).length;
  // Teilegewicht fehlt im Artikel (seit 1.1065.0, Wunsch Patrick 4. Dezember 2026): beim Öffnen für die
  // angehakten Positionen nachfragen, damit das Nettogewicht gleich stimmt; beim Erstellen für später
  // angehakte. Jeder Artikel wird in diesem Fenster nur einmal gefragt („Später“ hält nichts auf).
  const gewichtGefragt = useRef(new Set());
  const gewichtFragen = async (liste) => {
    const neu = liste.map((p) => d.artikelMap.get(p.artikel_id)).filter((a) => a && !gewichtGefragt.current.has(a.id));
    neu.forEach((a) => gewichtGefragt.current.add(a.id));
    if (neu.length && await teilegewichtFragen(neu, "den Lieferschein")) setW((l) => l.slice());
  };
  // Kurz warten: das Lieferschein-Fenster kommt erst nach dem ersten Zeichnen in die Seite, sonst läge
  // die Frage darunter
  useEffect(() => {
    const t = setTimeout(() => gewichtFragen(pos.filter((p, i) => w[i] && w[i].an)), 60);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Versanddaten gleich beim Erstellen, vor dem Drucken (Patrick 1. Dezember 2026: „ich muss diese informationen
  // im lieferschein anlegen können, vor dem drucken“). Verpackung vorgeschlagen aus den Vorschriften der Artikel.
  const [vs, setVs] = useState(() => ({
    // Keine Verpackungsvorschrift mehr in der Maske (Patrick 16. Dezember 2026: „nimm das feld
    // verpackungsvorschrift gleich raus in der eingabemaske“); sie steht weiter beim Artikel
    // Endverpackung (gedruckt bei „Verpackung :“) und Versandbedingung (Patrick 9. Dezember 2026); beim
    // Hinzufügen aus dem bestehenden Lieferschein vorgeschlagen, Kosten und Porto dort leer: sie werden addiert
    endverpackung: zuLs ? String(((zuLs.daten || {}).endverpackung) || "") : "",
    versand: String(((zuLs || b).daten || {}).versand || (!zuLs && ((d.partnerMap.get(b.partner_id) || {}).daten || {}).versand) || ""),
    verp_kosten: "", porto: "", gewicht_brutto: zuLs ? String(((zuLs.daten || {}).gewicht_brutto) || "") : "",
    // Lieferdatum (seit 1.1260.0): Lieferscheine werden teils im Voraus erstellt; vorgeschlagen ist heute
    lieferdatum: heuteOrt() }));
  const vsSetzen = (k, v) => setVs((x) => ({ ...x, [k]: v }));
  const setzen = (i, name, v) => setW((l) => l.map((x, j) => (j === i ? { ...x, [name]: v } : x)));
  const teilSetzen = (i, k, name, v) => setW((l) => l.map((x, j) => (j === i ? { ...x, teile: x.teile.map((t, m) => (m === k ? { ...t, [name]: v } : t)) } : x)));
  // Andere Fälligkeit gewählt: Menge der Lieferplanposition vorschlagen (bei einer teilweise belieferten deren
  // Rest), so weit das Lager reicht
  const faelligSetzen = (i, v) => {
    const p = pos[i];
    const f = faelligWahl(p).find((x) => x[0] === v);
    const ch = chargenWahl(d, p.artikel_id, posIdx(d, p));
    const lager = ch.reduce((s2, c) => s2 + c[2].menge, 0);
    const offen = auftragOffen(d, p);
    setW((l) => l.map((x, j) => (j === i ? { ...x, faellig: v, teile: chargenVorschlag(ch, Math.min(f ? f[2] : offen, lager)) } : x)));
  };
  const summe = (x) => x.teile.reduce((s2, t) => s2 + zahl(t.menge), 0);
  // Hinweis QS (seit 1.1179.0): FAs der gewählten Chargen ohne freigegebene Endkontrolle; sperrt nicht
  const ekFas = [...new Set(w.flatMap((x, i) => (x.an && pos[i] ? x.teile.filter((t) => zahl(t.menge) > 0).map((t) => faAusCharge(d, pos[i].artikel_id, t.charge)) : [])).filter(Boolean))];
  const ekProbleme = endkontrolleProbleme(useEndkontrolleJeFa(ekFas), ekFas);
  const los = async () => {
    const wahl = w.map((x, i) => ({ ...x, p: pos[i] })).filter((x) => x.an && summe(x) > 0);
    if (!wahl.length) { alt.meldung("Keine Menge gewählt.", "warn"); return; }
    // Ohne Preis im Auftrag keinen Lieferschein, sonst kommt die Rechnung ohne Preis (Patrick 12. Dezember 2026)
    const ohnePreis = wahl.filter((x) => !(zahl(x.p.preis) > 0));
    if (ohnePreis.length) throw new Error("Im Auftrag fehlt der Preis bei Position " + ohnePreis.map((x) => x.p.pos).join(", ") + ". Zuerst den Preis eintragen.");
    for (const x of wahl) {
      const ch = chargenWahl(d, x.p.artikel_id, posIdx(d, x.p));
      const je = new Map();
      for (const t of x.teile.filter((t) => zahl(t.menge) > 0)) {
        const e = ch.find((c) => c[0] === t.charge);
        if (!e) throw new Error("Position " + x.p.pos + ": Charge wählen (nur Bestand mit gleichem Index).");
        je.set(t.charge, (je.get(t.charge) || 0) + zahl(t.menge));
        if (je.get(t.charge) > e[2].menge + 1e-9) throw new Error("Position " + x.p.pos + ": nur " + mengeText(e[2].menge) + " an Lager in Charge " + e[2].charge + ".");
      }
    }
    if (!zuLs && !/^\d{4}-\d{2}-\d{2}$/.test(String(vs.lieferdatum || ""))) throw new Error("Lieferdatum eingeben.");
    // Weniger als die Fälligkeit (seit 1.1285.0, Patrick 17. Dezember 2026: „wenn eine fälligkeit unterliefert wird,
    // soll gefragt werden, ob diese fälligkeit erledigt werden soll, oder offen bleiben als teillieferung“).
    // Mehr als fällig braucht keine Frage: die Fälligkeit ist erledigt, der Rest zählt nicht auf die nächste.
    for (const x of wahl) {
      const abr = (x.p.daten || {}).abrufe || [];
      const fi = x.faellig !== "" ? Number(x.faellig) : -1;
      if (!abr[fi]) continue;
      const soll = zahl(abr[fi].menge), bisher = abrufVerteilung(d, x.p)[fi] || 0, neu = summe(x);
      if (bisher + neu >= soll - 1e-9) continue;
      const a = await unterlieferungFragen({ titel: "Weniger als fällig",
        text: "Position " + x.p.pos + ", Fälligkeit " + lpText(abr[fi]) + ": fällig " + mengeText(soll) + ", geliefert "
          + (bisher > 0 ? mengeText(bisher) + " + " : "") + mengeText(neu) + ". Es fehlen " + mengeText(soll - bisher - neu) + ".",
        hinweis: "Teillieferung: die Fälligkeit bleibt mit dem Rest offen. Fälligkeit erledigen: sie gilt als geliefert, der Rest wird nicht mehr geliefert.",
        ab: "Fälligkeit erledigen" });
      if (!a) return;
      x.erledigen = a === "ab";
    }
    setLaeuft(true);
    await gewichtFragen(wahl.map((x) => x.p));
    const ls = zuLs || await einfuegen("erp_belege", { typ: "lieferschein", nr: naechsteBelegNr(d, "lieferschein"), partner_id: b.partner_id,
      datum: heute(), bezug_id: b.id, daten: { anschrift: b.daten.anschrift, rechnung_an: b.daten.rechnung_an, ihre_nr: b.daten.ihre_nr,
        ihre_datum: b.daten.ihre_datum, zeichen: b.daten.zeichen, liefer: b.daten.liefer, versand: b.daten.versand,
        ...Object.fromEntries(Object.entries(vs).map(([k, v]) => [k, String(v || "").trim()]).filter(([, v]) => v)) } });
    const lsPos = zuLs ? (d.posJe.get(zuLs.id) || []).map((x) => x.pos) : [];
    const lsSchritt = posSchritt("lieferschein", lsPos);
    let n = naechstePos("lieferschein", lsPos);
    for (const x of wahl) {
      const abr = (x.p.daten || {}).abrufe || [];
      const fi = x.faellig !== "" ? Number(x.faellig) : -1;
      const faelligkeit = abr[fi] ? { i: fi, termin: abr[fi].termin || "", ...(x.erledigen ? { erledigt: true } : {}) } : undefined;
      // Je Charge eine Lieferschein-Position, damit Rückverfolgung und Lagerbuchung stimmen
      for (const t of x.teile.filter((t) => zahl(t.menge) > 0)) {
        const [charge, lager] = t.charge.split("|");
        const lp = await einfuegen("erp_positionen", { beleg_id: ls.id, pos: n, artikel_id: x.p.artikel_id, text: x.p.text, menge: zahl(t.menge),
          einheit: x.p.einheit, bezug_id: x.p.id, daten: { charge, idx: posIdx(d, x.p), ...(faelligkeit ? { faelligkeit } : {}), ...((t.schmelze || "").trim() ? { schmelze: t.schmelze.trim() } : {}), ...((t.verpackungsinfo || "").trim() ? { verpackungsinfo: t.verpackungsinfo.trim() } : {}) } });
        await buchen({ artikel_id: x.p.artikel_id, idx: posIdx(d, x.p), lager_id: lager || null, charge, menge: -zahl(t.menge), art: "lieferung",
          beleg_id: ls.id, position_id: lp.id, herkunft: "LS " + ls.nr });
        n += lsSchritt;
      }
    }
    // Bruttogewicht beim Hinzufügen gleich in den Kopf (Patrick 9. Dezember 2026: „das bruttogewicht bei der
    // letzten position eingeben, ohne dass ich danach im kopf noch separat das bruttogewicht eingeben muss“).
    // Ebenso Endverpackung und Versandbedingung; Verpackungskosten und Porto werden zu den bisherigen addiert
    // (Patrick 9. Dezember 2026: „wenn bei mehreren positionen verpackung und porto eingegeben wird, soll es summieren“)
    if (zuLs) {
      const alt0 = zuLs.daten || {};
      const daten = { ...alt0 };
      for (const k of ["gewicht_brutto", "endverpackung", "versand"]) {
        const v = String(vs[k] || "").trim();
        if (v) daten[k] = v; else delete daten[k];
      }
      for (const k of ["verp_kosten", "porto"]) {
        if (!String(vs[k] || "").trim()) continue;
        daten[k] = (Math.round((zahl(alt0[k]) + zahl(vs[k])) * 100) / 100).toFixed(2);
      }
      if (JSON.stringify(daten) !== JSON.stringify(alt0)) await aendern("erp_belege", zuLs.id, { daten });
    }
    alt.meldung(zuLs ? "Positionen zu Lieferschein " + ls.nr + " hinzugefügt." : "Lieferschein " + ls.nr + " erstellt.", "gut");
    zu(); await fertig(ls);
    // Neuer Lieferschein gleich im Vordergrund (Patrick 1. Dezember 2026: „wenn ich den lieferschein erstellt
    // habe, muss er sofort im vordergrund aufgehen“)
    if (!zuLs) { const m = await allesLaden(); const neuLs = m.belegMap.get(ls.id); if (neuLs) belegOeffnen(m, aussen || (() => {}), neuLs); }
  };
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog">
      <h2>{zuLs ? "Positionen zu Lieferschein " + zuLs.nr : <>Lieferschein aus {b.nr}{nurPos && pos[0] ? ", Position " + pos[0].pos : ""}</>}</h2>
      {zuLs && !pos.length && <p data-erp-ls-keine="">Keine offenen Auftragspositionen bei diesem Kunden.</p>}
      <p className="klein">Geliefert wird nur aus Bestand desselben Artikels mit demselben Index. Ohne Bestand zuerst einen Fertigungsauftrag fertig melden.</p>
      {pos.length > 1 && <div className="erp-ls-suche" data-erp-ls-suche="">
        <Suche wert={suche} setzen={setSuche} fokus={!!zuLs} platzhalter="Auftrag, Artikel, Bezeichnung, Bestellnr. Kunde, Zeichnung …" />
        <small> {ohneS ? pos.length + " Positionen" : zeigen.filter(Boolean).length + " von " + pos.length + " angezeigt"}{angehakt ? ", " + angehakt + " angehakt" : ""}</small>
      </div>}
      {pos.length > 1 && !ohneS && !zeigen.some(Boolean) && <p className="klein" data-erp-ls-nichts="">Keine Position passt zur Suche.</p>}
      {pos.map((p, i) => {
        if (!zeigen[i]) return null;
        const a = d.artikelMap.get(p.artikel_id);
        const ch = chargenWahl(d, p.artikel_id, posIdx(d, p));
        const lager = ch.reduce((s2, c) => s2 + c[2].menge, 0);
        const fw = faelligWahl(p);
        return (
          <div key={p.id} className={"erp-liste__zeile erp-wahlzeile erp-lswahl" + (rang(p) < 2 ? " erp-lswahl--vorschlag" : "")} data-erp-lspos={p.pos}
            data-erp-ls-vorschlag={rang(p) < 2 ? String(rang(p)) : undefined}>
            <label className="feld-haken"><input type="checkbox" checked={w[i].an} onChange={(e) => setzen(i, "an", e.target.checked)} />
              <span>{rang(p) < 2 && <span className="erp-lswahl__vorschlag" title="Auftrag der letzten Position dieses Lieferscheins">Vorschlag </span>}{zuLs && <>{(auftragJe.get(p.id) || {}).nr} · </>}<b>{p.pos}</b> {artikelIdxText(a, posIdx(d, p))}<br /><small>bestellt {mengeText(p.menge)}, geliefert {mengeText(geliefert(d, p))}, an Lager {mengeText(lager)}</small></span></label>
            {fw.length > 0 && <div data-erp-lsfaellig="">
              <Feld f={{ name: "faellig", label: "Fälligkeit beliefern", auswahl: fw.map(([k, t]) => [k, t]) }} wert={w[i].faellig} setzen={(v) => faelligSetzen(i, v)} /></div>}
            <div className="erp-lsteile">
              {w[i].teile.map((t, k) => (
                <div key={k} className="erp-lsteil" data-erp-lsteil={k}>
                  <Feld f={{ name: "menge", label: k ? "Menge" : "Menge vom Lager", typ: "zahl" }} wert={t.menge} setzen={(v) => teilSetzen(i, k, "menge", v)} />
                  <Feld f={{ name: "charge", label: "Charge / Lagerplatz", auswahl: ch.length ? ch.map(([kk, tt]) => [kk, tt]) : [["", "kein Bestand mit Index " + (posIdx(d, p) || "–")]] }}
                    wert={t.charge} setzen={(v) => teilSetzen(i, k, "charge", v)} />
                  <Feld f={{ name: "schmelze", label: "Schmelze-Nr." }} wert={t.schmelze || ""} setzen={(v) => teilSetzen(i, k, "schmelze", v)} />
                  <Feld f={{ name: "verpackungsinfo", label: "Verpackungsinfo" }} wert={t.verpackungsinfo || ""} setzen={(v) => teilSetzen(i, k, "verpackungsinfo", v)} />
                  {w[i].teile.length > 1 && <button type="button" className="knopf knopf--klein knopf--still" title="Diese Charge weglassen"
                    onClick={() => setzen(i, "teile", w[i].teile.filter((_, m) => m !== k))}>✕</button>}
                </div>))}
              {ch.length > 1 && <button type="button" className="knopf knopf--klein" data-erp-lsteil-neu=""
                onClick={() => setzen(i, "teile", w[i].teile.concat([{ charge: (ch.find((c) => !w[i].teile.some((t) => t.charge === c[0])) || ch[0])[0], menge: "0" }]))}>+ weitere Charge</button>}
              {w[i].teile.length > 1 && <small> Total {mengeText(summe(w[i]))}</small>}
            </div>
          </div>);
      })}
      {!zuLs && <div className="erp-formular erp-ls-versand" data-erp-ls-versand="">
        <Feld f={{ name: "lieferdatum", label: "Lieferdatum", typ: "datum" }} wert={vs.lieferdatum} setzen={(v) => vsSetzen("lieferdatum", v)} />
        {vs.lieferdatum && vs.lieferdatum !== heuteOrt() && <p className="klein" data-erp-ls-lieferdatum-hinweis="">Erstellt heute, geliefert am {datumText(vs.lieferdatum)}.</p>}
        <Feld f={{ name: "endverpackung", label: "Endverpackung (gedruckt)", platzhalter: "z.B. 1 EW Palette 80x60x50cm" }} wert={vs.endverpackung} setzen={(v) => vsSetzen("endverpackung", v)} />
        <Feld f={{ name: "verp_kosten", label: "Verpackungskosten CHF" }} wert={vs.verp_kosten} setzen={(v) => vsSetzen("verp_kosten", v)} />
        <Feld f={{ name: "porto", label: "Porto CHF" }} wert={vs.porto} setzen={(v) => vsSetzen("porto", v)} />
        <Feld f={versandFeld(d, vs.versand)} wert={vs.versand} setzen={(v) => vsSetzen("versand", v)} />
        <BruttoNetto d={d} pos={pos} w={w} summe={summe} vs={vs} vsSetzen={vsSetzen} />
      </div>}
      {zuLs && pos.length > 0 && <div className="erp-formular erp-ls-versand" data-erp-ls-versand="">
        <Feld f={{ name: "endverpackung", label: "Endverpackung (gedruckt)", platzhalter: "z.B. 1 EW Palette 80x60x50cm" }} wert={vs.endverpackung} setzen={(v) => vsSetzen("endverpackung", v)} />
        <Feld f={{ name: "verp_kosten", label: "Verpackungskosten CHF (dazu)", platzhalter: (zuLs.daten || {}).verp_kosten ? "bisher " + (zuLs.daten || {}).verp_kosten : "" }} wert={vs.verp_kosten} setzen={(v) => vsSetzen("verp_kosten", v)} />
        <Feld f={{ name: "porto", label: "Porto CHF (dazu)", platzhalter: (zuLs.daten || {}).porto ? "bisher " + (zuLs.daten || {}).porto : "" }} wert={vs.porto} setzen={(v) => vsSetzen("porto", v)} />
        <Feld f={versandFeld(d, vs.versand)} wert={vs.versand} setzen={(v) => vsSetzen("versand", v)} />
        {((zuLs.daten || {}).verp_kosten || (zuLs.daten || {}).porto) && <p className="klein erp-feld--breit" data-erp-ls-bisher="">Bisher auf dem Lieferschein:
          {(zuLs.daten || {}).verp_kosten ? " Verpackungskosten CHF " + (zuLs.daten || {}).verp_kosten : ""}{(zuLs.daten || {}).porto ? " · Porto CHF " + (zuLs.daten || {}).porto : ""}. Eingegebene Beträge werden dazugezählt.</p>}
        <BruttoNetto d={d} pos={pos} w={w} summe={summe} vs={vs} vsSetzen={vsSetzen} bisher={d.posJe.get(zuLs.id) || []} />
      </div>}
      {ekProbleme.length > 0 && <p className="erp-vorschau__warn" data-erp-ls-endkontrolle="">⚠ Hinweis QS: {ekProbleme.map(([f, x]) => "FA " + f + ": " + x.text).join(" · ")}. Der Lieferschein lässt sich trotzdem erstellen.</p>}
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" disabled={laeuft} data-erp-ja="" onClick={async () => { await tun(los); setLaeuft(false); }}>
          {zuLs ? "Positionen hinzufügen" : "Lieferschein erstellen"}</button>
      </div>
    </div>
  );
}

// Positionen mit Unterlieferung abschliessen (daten.erledigt_unter, seit 1.1270.0). Ist danach keine Position der
// Bestellung mehr offen, wird die ganze Bestellung abgeschlossen. dazu = eben gebuchte Menge (d ist noch der Stand
// vor dem Buchen). Gibt true zurück, wenn die Bestellung abgeschlossen wurde.
export async function unterlieferungAbschliessen(d, b, ab, alleDazu) {
  const von = (alt.meinName && alt.meinName()) || "";
  for (const { p } of ab) {
    // daten frisch aus der Datenbank: kurz vorher kann der Wareneingang (eingaenge_rm, „Direkt zum nächsten ZA“)
    // hineingeschrieben worden sein. Mit dem alten Stand überschrieb der Abschluss den eben gebuchten Eingang
    // wieder (16. Dezember 2026, Bestellung 2026008771: Eingang 12'680 Stk verschwunden).
    let daten = p.daten || {};
    try {
      const r = await alt.zeitlimit(alt.db.from("erp_positionen").select("daten").eq("id", p.id), 10000, "Position lesen");
      if (!r.error && r.data && r.data[0]) daten = r.data[0].daten || {};
    } catch (e) { /* mit dem Stand im Fenster weiter */ }
    await aendern("erp_positionen", p.id, { daten: { ...daten, erledigt_unter: { am: new Date().toISOString(), von } } });
  }
  const zuIds = new Set(ab.map((x) => x.p.id));
  const dazu = new Map((alleDazu || []).map((x) => [x.p.id, x.dazu]));
  const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id || zahl(p.menge));
  const allesZu = pos.every((p) => zuIds.has(p.id) || posErledigt(p) || eingegangen(d, p) + (dazu.get(p.id) || 0) >= zahl(p.menge) - 1e-9);
  if (allesZu && b.status !== "abgeschlossen" && b.status !== "storniert") {
    await aendern("erp_belege", b.id, { status: "abgeschlossen" });
    return true;
  }
  return false;
}

export function EingangFenster({ d, b, zu, fertig }) {
  const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id);
  const [w, setW] = useState(() => pos.map((p) => {
    const offen = auftragOffen(d, p);
    return { an: offen > 0, menge: String(offen), charge: "WE-" + b.nr + "-" + p.pos, lief: "", ...lagerStart(d, d.artikelMap.get(p.artikel_id)) };
  }));
  const setzen = (i, name, v) => setW((l) => l.map((x, j) => (j === i ? { ...x, [name]: v } : x)));
  const lief = d.partnerMap.get(b.partner_id) || {};
  const za = b.typ === "bestellung" && bestellArt(d, b) === "za";
  const los = async () => {
    const wahl = w.map((x, i) => ({ ...x, p: pos[i] })).filter((x) => x.an && zahl(x.menge) > 0);
    if (!wahl.length) throw new Error("Keine Menge gewählt.");
    for (const x of wahl) {
      if (!x.charge.trim()) throw new Error("Position " + x.p.pos + ": Charge fehlt.");
    }
    // Weniger als offen: fragen, ob der Rest offen bleibt oder die Position mit Unterlieferung abgeschlossen wird
    // (seit 1.1270.0, Patrick 16. Dezember 2026). Gefragt wird vor dem Buchen, damit Abbrechen nichts bucht.
    for (const x of wahl) {
      const offen = auftragOffen(d, x.p);
      x.abschliessen = false;
      if (!(offen > 0) || zahl(x.menge) >= offen - 1e-9) continue;
      const wahlU = await unterlieferungFragen({ titel: "Position " + x.p.pos + ": weniger als bestellt",
        text: "Eingang " + mengeText(zahl(x.menge)) + " " + (x.p.einheit || "") + ", offen waren " + mengeText(offen) + " " + (x.p.einheit || "")
          + ". Was ist mit dem Rest von " + mengeText(offen - zahl(x.menge)) + " " + (x.p.einheit || "") + "?" });
      if (!wahlU) return;
      x.abschliessen = wahlU === "ab";
    }
    // „Direkt zum nächsten ZA“: kein Lagerplatz, keine Lagerbuchung (seit 1.1266.0); der Eingang kommt an die Position
    const direkt = (x) => za && x.lart === DIREKT_ZA.code;
    for (const x of wahl) if (!direkt(x)) x.lagerId = await lagerAus(d, d.artikelMap.get(x.p.artikel_id), x);
    for (const x of wahl) {
      if (direkt(x)) {
        const pd = x.p.daten || {};
        const e = { k: (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()), datum: heuteOrt(), menge: zahl(x.menge),
          ls: x.charge.trim(), von: (alt.meinName && alt.meinName()) || "", am: new Date().toISOString(), direkt: true,
          ...(x.lief.trim() ? { lief: x.lief.trim() } : {}) };
        const neu = { ...pd, eingaenge_rm: rmEingaenge(x.p).concat([e]) };
        await aendern("erp_positionen", x.p.id, { daten: neu });
        // Den neuen Stand mitführen, damit ein Abschluss mit Unterlieferung ihn nicht überschreibt
        x.p = { ...x.p, daten: neu };
        continue;
      }
      await buchen({ artikel_id: x.p.artikel_id, idx: posIdx(d, x.p), lager_id: x.lagerId, charge: x.charge.trim(), menge: zahl(x.menge), art: "eingang",
        beleg_id: b.id, position_id: x.p.id, herkunft: "Lieferant " + (lief.nr || "") + " " + (lief.name || ""),
        notiz: x.lief ? "Charge Lieferant " + x.lief : null });
    }
    const ab = wahl.filter((x) => x.abschliessen);
    const zuB = ab.length ? await unterlieferungAbschliessen(d, b, ab.map((x) => ({ p: x.p, dazu: zahl(x.menge) })), wahl.map((x) => ({ p: x.p, dazu: zahl(x.menge) }))) : false;
    alt.meldung("Wareneingang gebucht." + (ab.length ? " Position " + ab.map((x) => x.p.pos).join(", ") + " mit Unterlieferung abgeschlossen"
      + (zuB ? ", Bestellung " + b.nr + " abgeschlossen." : ".") : ""), "gut");
    zu(); await fertig();
  };
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog">
      <h2>Wareneingang {b.nr}</h2>
      {pos.map((p, i) => (
        <div key={p.id} className="erp-liste__zeile erp-wahlzeile" data-erp-wepos={p.pos}>
          <label className="feld-haken"><input type="checkbox" checked={w[i].an} onChange={(e) => setzen(i, "an", e.target.checked)} />
            <span><b>{p.pos}</b> {artikelText(d.artikelMap.get(p.artikel_id))}<br />
              <small>bestellt {mengeText(p.menge)}, eingegangen {mengeText(eingegangen(d, p))}</small></span></label>
          <Feld f={{ name: "menge", label: "Menge", typ: "zahl" }} wert={w[i].menge} setzen={(v) => setzen(i, "menge", v)} />
          <Feld f={{ name: "charge", label: "Charge" }} wert={w[i].charge} setzen={(v) => setzen(i, "charge", v)} />
          <Feld f={{ name: "lief", label: "Charge / Zeugnis Lieferant" }} wert={w[i].lief} setzen={(v) => setzen(i, "lief", v)} />
          <LagerEingabe d={d} artikel={d.artikelMap.get(p.artikel_id)} w={w[i]} id={p.id} direkt={za} setzen={(n, v) => setzen(i, n, v)} />
        </div>))}
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" data-erp-ja="" onClick={() => tun(los)}>Buchen</button>
      </div>
    </div>
  );
}

function MaterialFenster({ d, b, zu, fertig }) {
  const p = (d.posJe.get(b.id) || [])[0];
  // Alles an Lager ausser dem Teil selbst: Rohmaterial, Werkzeug, Halbfabrikate
  // Dasselbe Teil mit anderem Index ist kein Material; Rohmaterial steht zuoberst
  const teil = p && d.artikelMap.get(p.artikel_id);
  const rang = (e) => ({ rohmaterial: 0, werkzeug: 2 }[(d.artikelMap.get(e.artikel_id) || {}).art] ?? 1);
  const wahl = bestand(d).filter((e) => e.menge > 0 && !(teil && (d.artikelMap.get(e.artikel_id) || {}).nr === teil.nr))
    .map((e) => [e.artikel_id + "|" + e.idx + "|" + e.charge + "|" + (e.lager_id || ""),
      artikelIdxText(d.artikelMap.get(e.artikel_id), e.idx) + " · Charge " + e.charge + " · " + lagerText(d, e.lager_id) + " · " + mengeText(e.menge), e])
    .sort((x, y) => rang(x[2]) - rang(y[2]) || x[1].localeCompare(y[1]));
  const [w, setW] = useState({ wahl: wahl.length ? wahl[0][0] : "", menge: "" });
  const los = async () => {
    const e = wahl.find((x) => x[0] === w.wahl);
    if (!e) throw new Error("Material wählen.");
    if (!(zahl(w.menge) > 0)) throw new Error("Menge fehlt.");
    if (zahl(w.menge) > e[2].menge + 1e-9) throw new Error("Nur " + mengeText(e[2].menge) + " an Lager.");
    await buchen({ artikel_id: e[2].artikel_id, idx: e[2].idx, lager_id: e[2].lager_id || null, charge: e[2].charge, menge: -zahl(w.menge), art: "entnahme",
      beleg_id: b.id, position_id: p ? p.id : null, herkunft: "FA " + b.nr });
    alt.meldung("Material entnommen.", "gut");
    zu(); await fertig();
  };
  return (
    <div className="dialog erp-fenster" role="dialog">
      <h2>Material für {b.nr}</h2>
      <p className="klein">Die Charge des Materials wird mit dem Fertigungsauftrag verknüpft. So lässt sich jedes Teil bis zum Rohmaterial zurückverfolgen.</p>
      <Feld f={{ name: "wahl", label: "Material und Charge", auswahl: wahl.length ? wahl.map(([k, t]) => [k, t]) : [["", "nichts an Lager"]], breit: true }}
        wert={w.wahl} setzen={(v) => setW((x) => ({ ...x, wahl: v }))} />
      <Feld f={{ name: "menge", label: "Menge", typ: "zahl" }} wert={w.menge} setzen={(v) => setW((x) => ({ ...x, menge: v }))} />
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" data-erp-ja="" onClick={() => tun(los)}>Entnehmen</button>
      </div>
    </div>
  );
}

// Lagerplatz einer Gewatec-Fertigmeldung (1.1136.0, Patrick 9. Dezember 2026: „zeig mir … unter bisher
// eingebucht auch die lagerplätze der buchungen an“). Die Gewatec-Lagerbewegung kennt nur den Lagerort (FL …),
// keinen Platz. Der Gewatec-Bestand steht aber seit 1.1133.2 je FA als Charge an seinem Platz; darum die Plätze,
// an denen von diesem FA noch etwas liegt. Ist davon nichts mehr da, die Plätze des Artikels in diesem Lagerort.
function gwPlatz(d, a, x, pos) {
  if (!a) return "–";
  const lart = x.gw.lager || "";
  const plaetze = (nurCharge) => {
    const je = new Map();
    d.bewegungen.forEach((m) => {
      if (m.artikel_id !== a.id || (nurCharge && m.charge !== x.charge)) return;
      // eigene Fertigmeldungen im HOFER-ERP haben ihre eigene Zeile mit ihrem Platz
      if (m.art === "fertig" && pos && m.position_id === pos.id) return;
      const l = d.lagerMap.get(m.lager_id);
      if (!l || !l.platz || (lart && l.lagerart !== lart)) return;
      je.set(l.platz, (je.get(l.platz) || 0) + (Number(m.menge) || 0));
    });
    return [...je].filter(([, n]) => n > 1e-9).map(([pl]) => pl).sort();
  };
  const fa = plaetze(true);
  return (fa.length ? fa : plaetze(false)).join(", ") || "–";
}

// Fertigmeldung eines FA (umgebaut 1.1130.0, Patrick 9. Dezember 2026): zwei Knöpfe.
// „Teilfertigmeldung“ bucht ein und lässt den FA offen, „Fertig melden“ bucht ein und
// schliesst ihn ab. Solange die Gesamtmenge mit dieser Buchung nicht erreicht ist, ist die
// Teilfertigmeldung der Hauptknopf; ab der Gesamtmenge das Fertigmelden (Teilfertigmeldung
// bleibt, damit überproduziert werden kann). Darunter die bisherigen Einbuchungen.
export function FertigFenster({ d, b, zu, fertig }) {
  const p = (d.posJe.get(b.id) || [])[0];
  const a = p && d.artikelMap.get(p.artikel_id);
  // Gelöschte Einbuchungen (1.1288.0) fallen sofort aus der Liste, ohne dass das Fenster neu aufgehen muss
  const [weg, setWeg] = useState(() => new Set());
  const [status, setStatus] = useState(b.status);
  const schon = p ? gebucht(d, p.id, "fertig") - d.bewegungen.filter((x) => weg.has(x.id)).reduce((s, x) => s + (Number(x.menge) || 0), 0) : 0;
  const offen = p ? Math.max(0, zahl(p.menge) - schon) : 0;
  const [w, setW] = useState({ menge: String(offen), charge: b.nr, ...lagerStart(d, a) });
  const erreicht = p && schon + (zahl(w.menge) || 0) >= zahl(p.menge) - 1e-9;
  const los = (abschliessen) => async () => {
    if (!p || !a) throw new Error("Der Fertigungsauftrag hat keinen Artikel.");
    if (!(zahl(w.menge) > 0)) throw new Error("Menge fehlt.");
    if (!d.bewegungen.some((x) => x.beleg_id === b.id && x.art === "entnahme")
      && !(await alt.nachfragen({ titel: "Ohne Material?", text: "Für diesen Fertigungsauftrag ist noch kein Material entnommen. Die Charge hat dann keine Herkunft. Trotzdem einbuchen?", bestaetigen: "Trotzdem" }))) return;
    const lagerId = await lagerAus(d, a, w, true); // Lagerplatz freiwillig (Patrick 16. Dezember 2026)
    await buchen({ artikel_id: a.id, idx: posIdx(d, p), lager_id: lagerId, charge: w.charge.trim() || b.nr, menge: zahl(w.menge), art: "fertig",
      beleg_id: b.id, position_id: p.id, herkunft: "FA " + b.nr });
    const total = schon + zahl(w.menge);
    zu();
    if (abschliessen && status === "offen") {
      await aendern("erp_belege", b.id, { status: "abgeschlossen" });
      alt.meldung("Fertig gemeldet, " + mengeText(w.menge) + " " + (p.einheit || "") + " an Lager. FA " + b.nr + " abgeschlossen.", "gut");
    } else {
      alt.meldung("Teilfertigmeldung, " + mengeText(w.menge) + " " + (p.einheit || "") + " an Lager (total " + mengeText(total) + " von " + mengeText(p.menge) + ").", "gut");
    }
    await fertig();
  };
  // FA abschliessen ohne Lagerbuchung (Patrick 9. Dezember 2026), z. B. wenn die Teile direkt
  // geliefert wurden oder der Rest nicht mehr gefertigt wird
  const ohneBuchung = async () => {
    await aendern("erp_belege", b.id, { status: "abgeschlossen" });
    zu(); alt.meldung("FA " + b.nr + " abgeschlossen, ohne Lagerbuchung.", "gut");
    await fertig();
  };
  const teilKnopf = <button key="teil" className={"knopf " + (erreicht ? "" : "knopf--haupt")} data-erp-ja={erreicht ? undefined : ""} data-erp-fm="teil" onClick={() => tun(los(false))}>Teilfertigmeldung</button>;
  const fertigKnopf = <button key="fertig" className={"knopf " + (erreicht ? "knopf--haupt" : "")} data-erp-ja={erreicht ? "" : undefined} data-erp-fm="fertig" onClick={() => tun(los(true))}>Fertig melden</button>;
  return (
    <div className="dialog erp-fenster" role="dialog" data-erp-fenster="fertig">
      <h2>{erreicht ? "Fertig melden" : "Teilfertigmeldung"} {b.nr}</h2>
      <p>{artikelIdxText(a, posIdx(d, p))} · Gesamtmenge {mengeText(p ? p.menge : 0)} · eingebucht {mengeText(schon)} · offen {mengeText(offen)}</p>
      <Feld f={{ name: "menge", label: "Menge gut", typ: "zahl" }} wert={w.menge} setzen={(v) => setW((x) => ({ ...x, menge: v }))} />
      <Feld f={{ name: "charge", label: "Charge" }} wert={w.charge} setzen={(v) => setW((x) => ({ ...x, charge: v }))} />
      <LagerEingabe d={d} artikel={a} w={w} id="fertig" ohnePlatz setzen={(n, v) => setW((x) => ({ ...x, [n]: v }))} />
      {/* Reihenfolge nach Patrick (9. Dezember 2026): Hauptknopf vorne und grösser, dann der
          andere Buchungsknopf, dann „Fertig ohne Lagerbuchung“, Abbrechen immer zuletzt; seit 1.1132.1 über der
          Liste „Bisher eingebucht“ (Patrick: „nimm die buttons über die bisherigen meldungen“) */}
      <div className="dialog__knoepfe erp-fm-knoepfe">
        {erreicht ? [fertigKnopf, teilKnopf] : [teilKnopf, fertigKnopf]}
        <button className="knopf" data-erp-fm="ohne" onClick={() => tun(ohneBuchung)}>Fertig ohne Lagerbuchung</button>
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
      </div>
      <h3 className="erp-fm-titel">Bisher eingebucht</h3>
      <Einbuchungen d={d} b={b} weg={weg} status={status} geloescht={async (x, wiederOffen, nachher) => {
        setWeg((s) => new Set(s).add(x.id));
        if (wiederOffen) setStatus("offen");
        setW((v) => ({ ...v, menge: String(Math.max(0, zahl(p.menge) - nachher)) }));
        await fertig();
      }} />
    </div>
  );
}

// Verlauf der Einbuchungen eines FA (seit 1.1288.0): im Fenster Fertig melden und im FA selbst (Patrick
// 17. Dezember 2026: „ich will auch im fa den verlauf der einbuchungen sehen. evtl. könnte man da ja einen
// löschbutton machen“). Eigene Einbuchungen haben ✕ zum Löschen, Gewatec-Meldungen nicht.
export function Einbuchungen({ d, b, weg = LEER_SET, status = b.status, geloescht }) {
  const p = (d.posJe.get(b.id) || [])[0];
  const a = p && d.artikelMap.get(p.artikel_id);
  const namen = useNamen();
  const schon = p ? gebucht(d, p.id, "fertig") - d.bewegungen.filter((x) => weg.has(x.id)).reduce((s, x) => s + (Number(x.menge) || 0), 0) : 0;
  // Das Gewatec führt bei Fertigmeldungen fast nie eine Charge; wie im HOFER-ERP gilt dann die FA Nr. als Charge
  // (Patrick 9. Dezember 2026: „warum steht die charge nicht?“).
  // Dazu die Fertigmeldungen aus dem Gewatec (daten.fertig_gw), Wer = „Gewatec (Kürzel)“, Lager = Lagerort im Gewatec
  const bisher = p ? [...d.bewegungen.filter((x) => x.position_id === p.id && x.art === "fertig" && !weg.has(x.id)),
    ...gwFertig(d, p.id).map((g) => ({ id: "gw" + g.gw, am: g.am, menge: g.menge, charge: g.charge || b.nr, gw: g }))]
    .sort((x, y) => String(x.am || "").localeCompare(String(y.am || ""))) : [];
  let lauf = 0;
  const summen = bisher.map((x) => (lauf += Math.abs(Number(x.menge) || 0)));
  const zeit = (iso) => (iso ? datumText(String(iso).slice(0, 10)) + " " + String(new Date(iso).toTimeString()).slice(0, 5) : "");
  // Einbuchung wieder löschen (seit 1.1288.0, Patrick 17. Dezember 2026: „ich will eine einbuchung welche über den
  // fa gemacht worden ist, rückgängig machen können“). Wie beim Wareneingang: eine Rückfrage, die Lagerbuchung
  // fällt weg, eingebucht/offen rechnen neu. Ist der FA abgeschlossen und fehlt danach Menge, geht er wieder auf
  // offen. Fertigmeldungen aus dem Gewatec lassen sich hier nicht löschen (die gehören dem Gewatec).
  const einbuchungLoeschen = async (x) => {
    if (!p) return;
    const ein = p.einheit || "Stk";
    const amLager = bestand(d, x.artikel_id).filter((e) => e.charge === x.charge && (e.lager_id || "") === (x.lager_id || ""))
      .reduce((s, e) => s + e.menge, 0);
    let text = "Einbuchung vom " + zeit(x.am) + " über " + mengeText(x.menge) + " " + ein + " löschen? Die Lagerbuchung (Charge "
      + (x.charge || "–") + ", " + lagerText(d, x.lager_id) + ") wird gelöscht.";
    if (amLager < zahl(x.menge) - 1e-9) text += " Achtung: Von dieser Charge sind dort nur noch " + mengeText(Math.max(0, amLager)) + " " + ein
      + " am Lager (schon geliefert oder umgebucht), der Bestand wird danach negativ.";
    const nachher = schon - zahl(x.menge);
    const wiederOffen = status === "abgeschlossen" && nachher < zahl(p.menge) - 1e-9;
    if (wiederOffen) text += " Der FA ist abgeschlossen und geht wieder auf offen.";
    if (!(await alt.nachfragen({ titel: "Einbuchung löschen", gefahr: true, bestaetigen: "Löschen", text }))) return;
    const ok = await tun(async () => {
      await loeschen("erp_bewegungen", x.id);
      if (wiederOffen) await aendern("erp_belege", b.id, { status: "offen" });
      return true;
    }, "Einbuchung gelöscht" + (wiederOffen ? ", FA " + b.nr + " wieder offen." : "."));
    if (!ok) return;
    erpGeaendert("fertigung", false);
    if (geloescht) await geloescht(x, wiederOffen, nachher);
  };
  if (!p) return null;
  return (
    <div data-erp-einbuchungen="">
        {/* Aufsummierung zuoberst (Patrick 9. Dezember 2026: „zuoberst die aufsummierte summe und was noch fehlt
            bis voll“), dazu je Zeile die laufende Summe */}
        {p && (
          <div className="erp-fm-summe" data-erp-fm-summe="">
            <span>Total eingebucht <b>{mengeText(schon)} {p.einheit || ""}</b> von {mengeText(p.menge)}</span>
            {zahl(p.menge) - schon > 1e-9
              ? <span className="erp-fm-fehlt">Fehlt noch <b>{mengeText(zahl(p.menge) - schon)} {p.einheit || ""}</b></span>
              : <span className="erp-fm-voll">Voll{schon - zahl(p.menge) > 1e-9 ? " (+" + mengeText(schon - zahl(p.menge)) + " mehr)" : ""}</span>}
          </div>
        )}
        <div data-erp-fm-liste="">
          <Tabelle kopf={["Wann", "Menge", "Total", "Charge", "Lager", "Lagerplatz", "Wer", ""]} leer="Noch nichts eingebucht."
            zeilen={bisher.map((x, i) => ({ key: x.id, sort: { 0: x.am || "", 2: summen[i] },
              zellen: [zeit(x.am), mengeText(x.menge) + " " + (p.einheit || ""), mengeText(summen[i]), x.charge,
                x.gw ? (x.gw.lager || "") : ((d.lagerMap.get(x.lager_id) || {}).lagerart || "–"),
                x.gw ? gwPlatz(d, a, x, p) : ((d.lagerMap.get(x.lager_id) || {}).platz || "–"),
                x.gw ? "Gewatec" + (x.gw.wer ? " (" + x.gw.wer + ")" : "") : namen.get(x.von) || "",
                x.gw ? "" : <button className="knopf knopf--klein knopf--still" title="Einbuchung löschen" data-erp-fm-weg={x.id}
                  onClick={(e) => { e.stopPropagation(); einbuchungLoeschen(x); }}>✕</button>] }))} />
        </div>
    </div>
  );
}
const LEER_SET = new Set();

// ---------- Rechnungen ----------
// Fibu steht seit 1.959.0 hier statt als eigener Hauptreiter (Wunsch Patrick 28. November 2026:
// „den bereich fibu kannst du aus dem hauptreiter nehmen und bei rechnungen integrieren“)
const RE_ARTEN = [["rechnung", "Rechnungen"], ["gutschrift", "Gutschriften"], ["proforma", "Proforma"], ["fibu", "Fibu"]];
const gemerkt = { re: "rechnung" };

export function Rechnungen({ d, neu }) {
  const [typ, setTyp] = useState(gemerkt.re);
  gemerkt.re = typ;
  const offeneLs = lsOffen(d);
  return (
    <>
      <div className="mat-kopf">
        {RE_ARTEN.map(([w, t]) => <button key={w} className={"knopf" + (typ === w ? " knopf--haupt" : "")} data-erp-reart={w}
          onClick={() => setTyp(w)}>{t}</button>)}
      </div>
      {typ === "fibu" ? <FibuBereich d={d} neu={neu} /> : <><div className="mat-kopf">
        <button className="knopf knopf--haupt" data-erp-aktion="re-ls" onClick={() => fensterOeffnen((zu) => <AusLsFenster d={d} zu={zu} neu={neu} />)}>
          Rechnungen aus Lieferscheinen{offeneLs.length ? " (" + offeneLs.length + ")" : ""}</button>
        <button className="knopf" onClick={() => belegOeffnen(d, neu, null, { typ: "rechnung" })}>+ Freie Rechnung</button>
        <button className="knopf" onClick={() => belegOeffnen(d, neu, null, { typ: "gutschrift" })}>+ Freie Gutschrift</button>
        <button className="knopf" onClick={() => belegOeffnen(d, neu, null, { typ: "proforma" })}>+ Proformarechnung</button>
      </div>
      <BelegListe d={d} neu={neu} typ={typ} ohneNeu /></>}
    </>
  );
}

// Lieferscheine mit Positionen, die noch nicht verrechnet sind
function lsOffen(d) {
  return d.belege.filter((b) => b.typ === "lieferschein" && b.status !== "storniert" && b.status !== "abgeschlossen"
    && (d.posJe.get(b.id) || []).some((p) => !folgePositionen(d, p.id, "rechnung").length));
}

// Seit 1.998.0 auch die Lieferscheine aus dem Gewatec, die dort noch nicht verrechnet sind (Patrick
// 1. Dezember 2026: „heisst es alle lieferscheine verrechnet. das stimmt nicht, aus dem gewatec haben wir
// aktuell viele zum verrechnen“). Sie sind nicht vorgewählt; einmal verrechnet merkt sich die Rechnung
// ihre Nummer (daten.gw_ls), damit sie nicht wieder angeboten werden.
function gwVerrechnet(d) {
  const s = new Set();
  d.belege.forEach((b) => { if (b.typ === "rechnung" && b.status !== "storniert") ((b.daten || {}).gw_ls || []).forEach((n) => s.add(String(n))); });
  return s;
}
// Auftragsposition im HOFER-ERP zu einer Lieferschein-Zeile aus dem Gewatec (Bezug = Auftragsnummer,
// dort die Position mit derselben Nummer und demselben Artikel), für die Unterpositionen
function gwAuftragsPos(d, z) {
  if (!z.bezug) return null;
  const au = d.belege.find((b) => b.typ === "auftrag" && String(b.nr) === String(z.bezug));
  if (!au) return null;
  const l = (d.posJe.get(au.id) || []).filter((p) => unterpos(p).length);
  const pnr = z.daten && z.daten.pos;
  return l.find((p) => (!z.artikel_id || p.artikel_id === z.artikel_id) && (pnr == null || Number(p.pos) === Number(pnr)))
    || l.find((p) => z.artikel_id && p.artikel_id === z.artikel_id) || null;
}
// Auftragsposition zu einer Lieferschein-Position: über bezug_id, bei aus dem Gewatec übernommenen
// Lieferscheinen über daten.auftrag_offen (seit 1.1202.1)
function lsAuftragsPos(d, lp) {
  const auf = auftragsPosVon(d, lp);
  return auf && (d.belegMap.get(auf.beleg_id) || {}).typ === "auftrag" ? auf : null;
}
function AusLsFenster({ d, zu, neu }) {
  // nach Datum, am selben Tag nach Nummer: die Positionen der Sammelrechnung kommen in Lieferschein-Reihenfolge
  // wie im Gewatec (vorher am selben Tag rückwärts, Testdurchlauf 13. Dezember 2026)
  // Seit 1.1260.0 nach Lieferdatum (Patrick 16. Dezember 2026: „in der liste für die rechnungserstellung muss ich
  // das lieferdatum sehen, damit ich entscheiden kann, was ich verrechne“). Noch nicht gelieferte (Lieferdatum
  // nach heute) sind nicht vorgewählt.
  const heuteT = heuteOrt();
  const liste = lsOffen(d).sort((a, b) => lsLieferdatum(a).localeCompare(lsLieferdatum(b)) || String(a.nr).localeCompare(String(b.nr)));
  const [an, setAn] = useState(() => new Set(liste.filter((b) => !(lsLieferdatum(b) > heuteT)).map((b) => b.id)));
  // Sammelrechnung für diesen Lauf, auch wenn der Kunde im Stamm keine hat: im Gewatec hat man je Faktura-Lauf
  // gewählt; Faulhaber, USM, Glutz u. a. bekamen dort Sammelrechnungen, im Stamm ist aber bei keinem Kunden
  // „Sammelrechnung“ gesetzt (Testdurchlauf 13. Dezember 2026)
  const [sammelLauf, setSammelLauf] = useState(false);
  const gwSt = useGewatecBelege({ an: true, typen: ["lieferschein"], offen: true, anzahl: 5000 });
  const schon = gwVerrechnet(d);
  const gwListe = gwBelege(d, gwSt.zeilen).filter((g) => !schon.has(String(g.nr))).sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
  const [anGw, setAnGw] = useState(() => new Set());
  const [gwSuche, setGwSuche] = useState("");
  const gwSicht = gwListe.filter((g) => passt(gwSuche, [g.nr, gwPartnerText(d, g), g.pos.map((z) => gwArtikel(d, z) + " " + (z.ihre_nr || "")).join(" ")].join(" ")));
  const umschalten = (setter, id, ja) => setter((s) => { const n = new Set(s); if (ja) n.add(id); else n.delete(id); return n; });
  const los = async () => {
    const wahl = liste.filter((b) => an.has(b.id)).map((ls) => ({ ls, partner_id: ls.partner_id }))
      .concat(gwListe.filter((g) => anGw.has(g.key)).map((g) => ({ g, partner_id: g.partner_id })));
    if (!wahl.length) throw new Error("Keinen Lieferschein gewählt.");
    const ohne = wahl.filter((x) => x.g && !d.partnerMap.get(x.partner_id));
    if (ohne.length) throw new Error("Kunde nicht im ERP: Lieferschein " + ohne.map((x) => x.g.nr + " (" + (x.g.partner || "?") + ")").join(", ") + ".");
    // Der Preis kommt immer aus dem Auftrag (Patrick 12. Dezember 2026: „der preis muss immer aus dem auftrag
    // genommen werden“). Fehlt der Auftrag oder sein Preis, wird keine Rechnung erstellt.
    const ohnePreis = [];
    for (const x of wahl) {
      if (x.ls) {
        for (const lp of (d.posJe.get(x.ls.id) || []).filter((y) => !folgePositionen(d, y.id, "rechnung").length)) {
          const auf = lsAuftragsPos(d, lp);
          if (!auf) ohnePreis.push(x.ls.nr + " Pos. " + lp.pos + " (kein Auftrag)");
          else if (!(zahl(auf.preis) > 0)) ohnePreis.push(x.ls.nr + " Pos. " + lp.pos + " (Auftrag " + ((d.belegMap.get(auf.beleg_id) || {}).nr || "?") + " ohne Preis)");
        }
      } else {
        for (const z of x.g.pos) if (!(Number(z.preis) > 0)) ohnePreis.push(x.g.nr + " (Gewatec-Auftrag ohne Preis)");
      }
    }
    if (ohnePreis.length) throw new Error("Keine Rechnung erstellt, Preis aus dem Auftrag fehlt: " + ohnePreis.join(", ") + ".");
    // Sammelrechnung: ein Beleg je Kunde, sonst einer je Lieferschein
    const gruppen = new Map();
    wahl.forEach((x) => {
      const p = d.partnerMap.get(x.partner_id) || {};
      const k = sammelLauf || (p.daten || {}).sammel ? "k" + x.partner_id : "l" + (x.ls ? x.ls.id : x.g.key);
      if (!gruppen.has(k)) gruppen.set(k, []);
      gruppen.get(k).push(x);
    });
    let d2 = d, n = 0;
    const upSchon = new Set();
    const neueIds = [];
    for (const teil of gruppen.values()) {
      const x0 = teil[0];
      const p = d.partnerMap.get(x0.partner_id);
      const pd = (p && p.daten) || {};
      const an2 = anschriften(p, "rechnung");
      const hof = teil.filter((x) => x.ls).map((x) => x.ls);
      const gws = teil.filter((x) => x.g).map((x) => x.g);
      const ls0 = hof[0];
      const ihre = [...new Set(hof.map((x) => x.daten.ihre_nr).concat(gws.flatMap((g) => g.pos.map((z) => z.ihre_nr))).filter(Boolean))].join(", ");
      const re = await einfuegen("erp_belege", { typ: "rechnung", nr: naechsteBelegNr(d2, "rechnung"), partner_id: x0.partner_id, datum: heute(),
        bezug_id: teil.length === 1 && ls0 ? ls0.id : null,
        daten: { liefer: pd.liefer || (ls0 && ls0.daten.liefer), zahlung: pd.zahlung, mwst: pd.mwst,
          anschrift: (ls0 && ls0.daten.rechnung_an) || (an2[1] || an2[0] || [])[1],
          ihre_nr: ihre,
          ...(gws.length ? { gw_ls: gws.map((g) => g.nr) } : {}),
          // Liste der Lieferscheine nur zum Anzeigen, nicht als Nachtext: jede Position nennt ihren Lieferschein
          // schon („Unsere AB … / Lieferschein … vom …“), die Gewatec-Rechnung hat keine solche Zeile
          ls_liste: "Lieferschein " + teil.map((x) => (x.ls || x.g).nr + " vom " + datumText(x.ls ? lsLieferdatum(x.ls) : x.g.datum)).join(", ") } });
      // Damit die nächste Nummer weiterzählt, ohne neu zu laden
      d2 = { ...d2, belege: d2.belege.concat([re]) };
      neueIds.push(re.id);
      let i = 1;
      for (const ls of hof) {
        for (const lp of (d.posJe.get(ls.id) || []).filter((x) => !folgePositionen(d, x.id, "rechnung").length)) {
          const lpd = lp.daten || {};
          const auf = lsAuftragsPos(d, lp);
          // Preis samt Preiseinheit immer aus dem Auftrag (vorher geprüft)
          await einfuegen("erp_positionen", { beleg_id: re.id, pos: i, artikel_id: lp.artikel_id, text: lp.text, menge: lp.menge, einheit: lp.einheit,
            preis: auf.preis, daten: { charge: lpd.charge, ls: ls.nr, pe: posPe(auf) },
            bezug_id: lp.id });
          i += 1;
          // Unterpositionen der Auftragsposition: einmalige nur mit der ersten Rechnung
          for (const z of upRechnungZeilen(d, auf, lp.menge, upSchon)) {
            await einfuegen("erp_positionen", { beleg_id: re.id, pos: i, artikel_id: null, ...z, daten: { ...z.daten, ls: ls.nr } });
            i += 1;
          }
        }
      }
      // Gewatec-Lieferscheine: Preis aus dem Gewatec-Auftrag (steht im Gewatec-Lieferschein, vorher geprüft)
      for (const g of gws) {
        for (const z of g.pos) {
          const a = z.artikel_id && d.artikelMap.get(z.artikel_id);
          await einfuegen("erp_positionen", { beleg_id: re.id, pos: i, artikel_id: a ? a.id : null, text: a ? null : (z.text || z.artikelcode || null),
            menge: Number(z.menge) || 0, einheit: z.einheit || "Stk",
            preis: Number(z.preis),
            daten: { charge: z.charge || "", ls: g.nr, gw_ls: g.nr, pe: Number(z.preis_pro) || 1, ...(a ? { idx: a.idx || "" } : {}) } });
          i += 1;
          for (const u of upRechnungZeilen(d, gwAuftragsPos(d, z), Number(z.menge) || 0, upSchon)) {
            await einfuegen("erp_positionen", { beleg_id: re.id, pos: i, artikel_id: null, ...u, daten: { ...u.daten, ls: g.nr } });
            i += 1;
          }
        }
      }
      n++;
    }
    alt.meldung(n + (n === 1 ? " Rechnung" : " Rechnungen") + " erstellt.", "gut");
    neu(); zu();
    // Mehrere auf einmal: Liste zum Ansehen, Anpassen und Drucken (seit 1.1203.0)
    if (neueIds.length > 1) {
      const frischD = await allesLaden();
      fensterOeffnen((zu2) => <NeueRechnungenFenster start={frischD} ids={neueIds} aussen={neu} zu={zu2} />);
    } else if (neueIds.length === 1) {
      // Eine einzige: gleich die Rechnung öffnen, zum Drucken oder Mailen (seit 1.1212.0, Patrick
      // 13. Dezember 2026: „wenn ich eine rechnung erstelle und drucke, muss die rechnung direkt
      // aufgehen, damit ich sie drucken kann“, „aktuell wird sie nicht geöffnet“)
      const frischD = await allesLaden();
      const b1 = frischD.belegMap.get(neueIds[0]);
      if (b1) belegOeffnen(frischD, neu, b1);
    }
  };
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog">
      <h2>Rechnungen aus Lieferscheinen</h2>
      <p className="klein">Kunden mit Sammelrechnung bekommen eine Rechnung für alle gewählten Lieferscheine, alle anderen eine je Lieferschein. Der Preis kommt immer aus dem Auftrag; fehlt er, wird keine Rechnung erstellt.</p>
      <label className="feld-haken" data-erp-sammel-lauf=""><input type="checkbox" checked={sammelLauf} onChange={(e) => setSammelLauf(e.target.checked)} />
        <span>Sammelrechnung: alle gewählten Lieferscheine eines Kunden auf eine Rechnung</span></label>
      {liste.length ? liste.map((ls) => {
        const p = d.partnerMap.get(ls.partner_id) || {};
        return (
          <label key={ls.id} className="feld-haken erp-wahlzeile" data-erp-lswahl={ls.nr}>
            <input type="checkbox" checked={an.has(ls.id)} onChange={(e) => umschalten(setAn, ls.id, e.target.checked)} />
            <span><b>{ls.nr}</b> · Lieferdatum <b data-erp-lswahl-lieferdatum="">{datumText(lsLieferdatum(ls))}</b>
              {lsLieferdatum(ls) > heuteT && <span className="erp-ls-zukunft" data-erp-ls-zukunft=""> noch nicht geliefert</span>}
              {lsLieferdatum(ls) !== String(ls.datum || "").slice(0, 10) && <small> (erstellt {datumText(ls.datum)})</small>}
              {" · "}{partnerText(p)} {(p.daten || {}).sammel ? "(Sammelrechnung)" : ""}<br />
              <small>{(d.posJe.get(ls.id) || []).map((x) => mengeText(x.menge) + " × " + artikelText(d.artikelMap.get(x.artikel_id))).join(", ")}</small></span>
          </label>);
      }) : <p data-erp-ls-alle="">Alle Lieferscheine aus dem Hofer ERP sind verrechnet.</p>}
      <h3 className="gf-zwischentitel">Aus dem Gewatec, dort noch nicht verrechnet{gwSt.laedt ? " …" : " (" + gwListe.length + ")"}</h3>
      {gwSt.fehlt ? <p className="klein">Der Gewatec-Verlauf ist auf dem Server nicht erreichbar.</p>
        : !gwSt.laedt && !gwListe.length ? <p className="klein">Keine offenen Gewatec-Lieferscheine.</p>
          : <>
            {gwListe.length > 8 && <div className="erp-ls-gw-kopf">
              <Suche wert={gwSuche} setzen={setGwSuche} platzhalter="Nr., Kunde, Artikel …" />
              <button type="button" className="knopf knopf--klein" data-erp-gw-alle="" onClick={() => setAnGw((s) => { const n = new Set(s); gwSicht.forEach((g) => n.add(g.key)); return n; })}>Alle gezeigten wählen</button>
              <button type="button" className="knopf knopf--klein knopf--still" onClick={() => setAnGw(new Set())}>Keine</button>
            </div>}
            {gwSicht.map((g) => (
              <label key={g.key} className="feld-haken erp-wahlzeile erp-gewatec" data-erp-gwlswahl={g.nr}>
                <input type="checkbox" checked={anGw.has(g.key)} onChange={(e) => umschalten(setAnGw, g.key, e.target.checked)} />
                <span><b>{g.nr}</b> {datumText(g.datum)} · {gwPartnerText(d, g)} {((d.partnerMap.get(g.partner_id) || {}).daten || {}).sammel ? "(Sammelrechnung)" : ""}<br />
                  <small>{g.pos.map((z) => mengeText(z.menge) + " × " + gwArtikel(d, z)).join(", ")}</small></span>
              </label>))}
          </>}
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" data-erp-ja="" onClick={() => tun(los)}>Rechnungen erstellen{an.size + anGw.size ? " (" + (an.size + anGw.size) + ")" : ""}</button>
      </div>
    </div>
  );
}
// Liste der eben erstellten Rechnungen (seit 1.1203.0, Patrick 12. Dezember 2026: „soll nach dem
// erstellen ein fenster mit der liste der erstellten rechnungen aufgehen. aus diesem fenster will ich
// die rechnungen noch öffnen und anpassen können … ohne sie zu öffnen drucken können. entweder alle
// oder einzelne anwählen“). Öffnen legt den Beleg über die Liste; nach dem Schliessen ist man wieder
// hier, mit frisch geladenen Zahlen. Drucken geht über das Druckfenster des Browsers.
// AB mit angehängter Bestellung drucken (abMail.js)
async function abMitBest(d, b, dateien) {
  try { await (await import("./abMail.js")).abMitBestellungDrucken(d, b, dateien); }
  catch (e) { alt.meldung("Drucken ging nicht: " + ((e && e.message) || e), "fehler"); }
}
function NeueRechnungenFenster({ start, ids, aussen, zu }) {
  const [d, setD] = useState(start);
  const liste = ids.map((id) => d.belegMap.get(id)).filter(Boolean);
  const [an, setAn] = useState(() => new Set(ids));
  const [laeuft, setLaeuft] = useState(false);
  const gewaehlt = liste.filter((b) => an.has(b.id));
  // Mail-Teil vorladen: die Ordnerwahl braucht den Klick noch „frisch“
  useEffect(() => { import("./rechnungMail.js").catch(() => {}); }, []);
  const nachladen = async () => { aussen(); try { setD(await allesLaden()); } catch (e) { /* Liste bleibt wie sie war */ } };
  const umschalten = (id, ja) => setAn((s) => { const n = new Set(s); if (ja) n.add(id); else n.delete(id); return n; });
  const drucken = async () => {
    if (!gewaehlt.length) { alt.meldung("Keine Rechnung gewählt.", "warn"); return; }
    setLaeuft(true);
    try {
      // Je Rechnung ein eigener Druckauftrag mit „Rechnung <Nr.>“ als Name (seit 1.1212.0)
      const [{ rechnungenHtml }, { einzelnDrucken }] = await Promise.all([import("./formulare.js"), import("./DruckVorschau.jsx")]);
      let blaetter = await rechnungenHtml(d, gewaehlt);
      // Briefkopf nach den Druckeinstellungen der Rechnung (seit 1.1225.0)
      const [{ druckEinstLaden, druckFuer }, { ohneBriefkopf }] = await Promise.all([import("./druckEinst.js"), import("../../teile/briefkopf.js")]);
      const reDruck = druckFuer(await druckEinstLaden(), "re");
      if (reDruck.briefkopf === false) blaetter = blaetter.map((b) => ({ ...b, html: ohneBriefkopf(b.html) }));
      if (blaetter.length > 1) alt.meldung(blaetter.length + " Rechnungen: das Druckfenster kommt für jede einzeln.");
      // Exemplare aus den Druckeinstellungen der Rechnung (seit 1.1273.0)
      await einzelnDrucken(blaetter, reDruck.kopien);
    } catch (e) { alt.meldung("Drucken ging nicht: " + ((e && e.message) || e), "fehler"); }
    setLaeuft(false);
  };
  // Mail wie aus dem Gewatec (seit 1.1212.0): je Rechnung eine Outlook-Nachricht mit PDF
  const mailen = async (e) => {
    const win = e && e.currentTarget ? e.currentTarget.ownerDocument.defaultView : window;
    if (!gewaehlt.length) { alt.meldung("Keine Rechnung gewählt.", "warn"); return; }
    setLaeuft(true);
    try { await (await import("./rechnungMail.js")).rechnungenMailen(d, gewaehlt, win); }
    catch (e) { alt.meldung("Mail ging nicht: " + ((e && e.message) || e), "fehler"); }
    setLaeuft(false);
  };
  const alleAn = liste.length > 0 && gewaehlt.length === liste.length;
  return (
    <GFenster titel={"Erstellte Rechnungen (" + liste.length + ")"} zu={zu} attr={{ "data-erp-neue-re": "" }}
      fuss={<>
        <span className="gf-fuss__luecke" />
        <button type="button" className="knopf knopf--still" onClick={zu}>Schliessen</button>
        {typeof window.showDirectoryPicker === "function" && <button type="button" className="knopf knopf--still" data-erp-re-ordner="" title="Ordner für die PDFs der Rechnungen wählen"
          onClick={async (e) => { const win = e.currentTarget.ownerDocument.defaultView; try { const h = await (await import("./rechnungMail.js")).rechnungOrdnerWaehlen(win); alt.meldung("Rechnungsordner: " + h.name, "gut"); } catch (f) { if (f && f.name !== "AbortError") alt.meldung("Ordner wählen ging nicht: " + (f.message || f), "fehler"); } }}>📁 Ordner</button>}
        <button type="button" className="knopf" data-erp-neue-re-mail="" disabled={!gewaehlt.length || laeuft} onClick={mailen}
          title="PDF im Rechnungsordner ablegen und als Mail in Outlook öffnen">PDF + Mail ({gewaehlt.length})</button>
        <button type="button" className="knopf knopf--haupt" data-erp-neue-re-drucken="" disabled={!gewaehlt.length || laeuft} onClick={drucken}>
          {laeuft ? "Wird vorbereitet …" : "Drucken (" + gewaehlt.length + ")"}</button>
      </>}>
      <p className="klein">Öffnen zum Ansehen oder Anpassen; nach dem Schliessen geht es hier weiter. Drucken öffnet das Druckfenster für jede gewählte Rechnung einzeln (Dateiname „Rechnung Nr.“). Wähle dort den Drucker „Rechnungen“. „PDF + Mail“ geht ohne diesen Drucker: legt je Rechnung das PDF im Rechnungsordner ab (einmal wählen, z.B. G:\Rechnungen) und öffnet die Mail in Outlook.</p>
      <label className="feld-haken erp-wahlzeile">
        <input type="checkbox" checked={alleAn} data-erp-neue-re-alle="" onChange={(e) => setAn(e.target.checked ? new Set(liste.map((b) => b.id)) : new Set())} />
        <span><b>Alle</b></span>
      </label>
      {liste.map((b) => {
        const p = d.partnerMap.get(b.partner_id) || {};
        const s = belegSumme(d, b);
        const ohnePreis = (d.posJe.get(b.id) || []).some((x) => x.preis == null || x.preis === "");
        return (
          <div key={b.id} className="erp-neue-re" data-erp-neue-re-zeile={b.nr}>
            <label className="feld-haken erp-wahlzeile">
              <input type="checkbox" checked={an.has(b.id)} onChange={(e) => umschalten(b.id, e.target.checked)} />
              <span><b>{b.nr}</b> {datumText(b.datum)} · {partnerText(p)}<br />
                <small>CHF {chf(s.brutto)}{ohnePreis ? " · Position ohne Preis" : ""}{(b.daten || {}).ls_liste || (b.daten || {}).text ? " · " + ((b.daten || {}).ls_liste || b.daten.text) : ""}</small></span>
            </label>
            <button type="button" className="knopf knopf--klein" data-erp-neue-re-oeffnen={b.nr} onClick={() => belegOeffnen(d, nachladen, b)}>Öffnen</button>
          </div>);
      })}
      {!liste.length && <p>Keine der Rechnungen ist mehr vorhanden.</p>}
    </GFenster>
  );
}
const gwPartnerText = (d, g) => { const p = g.partner_id && d.partnerMap.get(g.partner_id); return p ? partnerText(p) : g.partner || "–"; };

// ---------- Fibu ----------
// Unter Fibu stehen seit 1.999.0 auch die Kreditorenrechnungen (Ablage der
// eingescannten Lieferantenrechnungen), vorher in Einstellungen → Dokumente
// (Wunsch Patrick 1. Dezember 2026: „nimm die balge der kreditorenrechnungen
// ins ERP unter Fibu“). Weiterhin nur für Admins, wie bisher.
const KreditorenAblage = lazy(() => import("../../einstellungen/Kreditoren.jsx"));
const gemerktFibu = { teil: "export" };
// Für den Verweis aus den Einstellungen (#/erp/kreditoren): gleich dort öffnen
export function kreditorenVorwaehlen() { gemerkt.re = "fibu"; gemerktFibu.teil = "kreditoren"; }
function FibuBereich({ d, neu }) {
  const admin = !!(alt.istAdmin && alt.istAdmin());
  const [teil, setTeil] = useState(gemerktFibu.teil);
  gemerktFibu.teil = teil;
  const zeige = admin ? teil : "export";
  return (
    <>
      {admin && <div className="mat-kopf">
        {[["export", "Debitoren-Export"], ["kreditoren", "Kreditorenrechnungen"]].map(([w, t]) =>
          <button key={w} className={"knopf" + (zeige === w ? " knopf--haupt" : "")} data-erp-fibu={w} onClick={() => setTeil(w)}>{t}</button>)}
      </div>}
      {zeige === "kreditoren"
        ? <Suspense fallback={<div className="laedt">Kreditorenrechnungen laden …</div>}><KreditorenAblage /></Suspense>
        : <Fibu d={d} neu={neu} />}
    </>
  );
}

// Offen = weder exportiert noch bewusst „nicht in die Fibu“ gesetzt. fibu_nie gibt es seit 1.1261.0
// für falsche alte Rechnungen (Patrick 16. Dezember 2026, RE 2025008903), ohne ein Fibu-Datum vorzutäuschen.
const fibuOffen = (b) => !(b.daten || {}).fibu_am && !(b.daten || {}).fibu_nie;
export function Fibu({ d, neu }) {
  const [alle, setAlle] = useState(false);
  const liste = d.belege.filter((b) => (b.typ === "rechnung" || b.typ === "gutschrift") && b.status !== "storniert")
    // Offen = noch nicht in der Fibu. Der Status zählt hier nicht: Rechnungen aus dem Gewatec-Abgleich
    // kommen als „abgeschlossen“ an und fehlten sonst in der Liste, obwohl sie noch nie exportiert
    // wurden (Patrick 16. Dezember 2026, RE 2026009638 „Nichts zu exportieren“).
    .filter((b) => alle || fibuOffen(b));
  const [an, setAn] = useState(() => new Set());
  const gewaehlt = liste.filter((b) => an.has(b.id));
  const exportieren = async () => {
    if (!gewaehlt.length) throw new Error("Keine Belege gewählt.");
    // Seit 1.1032.0 TAF-Datei für Infoniqa ONE 50 wie bisher aus dem Gewatec (Patrick 3. Dezember 2026),
    // als Windows-1252, damit Umlaute in Infoniqa richtig ankommen.
    const text = fibuTaf(d, gewaehlt, (b) => belegSumme(d, b));
    const bytes = ansi(text);
    // Seit 1.1259.0 direkt in den gewählten Ordner (Patrick 15. Dezember 2026), sonst Download wie bisher.
    const griffe = ordner.filter(Boolean);
    let wo = "";
    if (griffe.length) {
      wo = " Abgelegt als " + (await fibuAblegen(griffe, tafName(heute()), bytes)) + " in " + griffe.map((h) => "„" + h.name + "“").join(" und ") + ".";
    } else {
      const blob = new Blob([bytes], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      const l = document.createElement("a");
      l.href = url; l.download = tafName(heute());
      document.body.appendChild(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
    const jetzt = new Date().toISOString();
    for (const b of gewaehlt) await aendern("erp_belege", b.id, { daten: { ...b.daten, fibu_am: jetzt } });
    alt.meldung(gewaehlt.length + " Belege exportiert." + wo, "gut");
    setAn(new Set()); neu();
  };
  // Umschalten: gewählte offene Belege „nie in die Fibu“, schon so markierte wieder offen
  const nieExportieren = async () => {
    for (const b of gewaehlt) {
      const da = { ...(b.daten || {}) };
      if (da.fibu_nie) delete da.fibu_nie; else da.fibu_nie = new Date().toISOString();
      await aendern("erp_belege", b.id, { daten: da });
    }
    alt.meldung(gewaehlt.length + " Belege umgestellt.", "gut");
    setAn(new Set()); neu();
  };
  const [ordner, setOrdner] = useState([]);
  useEffect(() => { if (kannOrdner) fibuOrdnerHolen().then(setOrdner); }, []);
  const ordnerWaehlen = async (i) => {
    try { await fibuOrdnerWaehlen(i); setOrdner(await fibuOrdnerHolen()); }
    catch (f) { if (f && f.name !== "AbortError") alt.meldung("Ordner wählen ging nicht: " + (f.message || f), "fehler"); }
  };
  const ordnerWeg = async (i) => { await fibuOrdnerWeg(i); setOrdner(await fibuOrdnerHolen()); };
  return (
    <>
      <div className="karte karte--hinweis"><p><b>Schnittstelle Infoniqa:</b> Der Export schreibt eine TAF-Datei (z.B. 261203.taf) wie bisher das Gewatec:
        Kunden ausserhalb der Schweiz ohne MWST (Exp0), Rechnungen in Fremdwährung auf Konto 1105. Die Datei in Infoniqa einlesen.</p></div>
      <div className="mat-kopf">
        <button className="knopf" onClick={() => setAn(new Set(liste.filter(fibuOffen).map((b) => b.id)))}>Alle offenen wählen</button>
        <button className="knopf knopf--still" data-erp-fibu-nie="" disabled={!gewaehlt.length} title="Gewählte Belege nie exportieren (z.B. falsche Rechnung); mit „Auch schon exportierte“ wieder sichtbar und umkehrbar"
          onClick={() => tun(nieExportieren)}>Nicht in die Fibu ({gewaehlt.length})</button>
        <button className="knopf knopf--haupt" data-erp-aktion="fibu" onClick={() => tun(exportieren)}>Export erstellen ({gewaehlt.length})</button>
        <label className="feld-haken"><input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} /><span>Auch schon exportierte</span></label>
      </div>
      {kannOrdner && [...Array(FIBU_ORDNER_ANZAHL).keys()].map((i) => <div key={i} className="mat-kopf" data-erp-fibu-ordner={i + 1}>
        <span>{["Import-Ordner (Infoniqa liest ein)", "Sicherungsordner (zum Nachverfolgen)"][i]}: {ordner[i] ? <><b>{ordner[i].name}</b> (auf diesem PC)</> : "kein Ordner gewählt"}</span>
        <button className="knopf knopf--klein" data-erp-fibu-ordner-waehlen={i + 1} onClick={() => ordnerWaehlen(i)}>{ordner[i] ? "Anderer Ordner" : "Ordner wählen"}</button>
        {ordner[i] && <button className="knopf knopf--klein knopf--still" data-erp-fibu-ordner-weg={i + 1} onClick={() => ordnerWeg(i)}>Entfernen</button>}
      </div>)}
      {kannOrdner && !ordner.some(Boolean) && <p className="klein">Ohne gewählten Ordner wird die Datei wie bisher heruntergeladen.</p>}
      <Tabelle kopf={["", "Beleg", "Datum", "Kunde", "Brutto CHF", "Fibu"]} leer="Nichts zu exportieren."
        zeilen={liste.map((b) => ({ key: b.id,
          zellen: [<input type="checkbox" checked={an.has(b.id)} onChange={(e) => setAn((s) => { const n = new Set(s); if (e.target.checked) n.add(b.id); else n.delete(b.id); return n; })} />,
            <b>{BELEGTYP[b.typ].kurz} {b.nr}</b>, datumText(b.datum), partnerText(d.partnerMap.get(b.partner_id)),
            chf((b.typ === "gutschrift" ? -1 : 1) * belegSumme(d, b).brutto), (b.daten || {}).fibu_am ? datumText(b.daten.fibu_am) : (b.daten || {}).fibu_nie ? "nicht in Fibu" : "offen"] }))} />
    </>
  );
}

// ---------- Rückverfolgung ----------
export function Rueckverfolgung({ d, neu }) {
  const [suche, setSuche] = useState("");
  const s = suche.trim();
  const chargen = [...new Set(d.bewegungen.map((x) => x.charge))];
  const treffer = s ? chargen.filter((c) => c.toLowerCase().includes(s.toLowerCase())).slice(0, 30) : [];
  const belege = s ? d.belege.filter((b) => b.nr.toLowerCase().includes(s.toLowerCase())).slice(0, 10) : [];
  return (
    <>
      <div className="mat-kopf"><Suche wert={suche} setzen={setSuche} platzhalter="Charge oder Beleg-Nr. (LS, FA, BE …)" /></div>
      {!s && <p className="klein">Charge eintippen: woher sie kommt (Lieferant oder Fertigungsauftrag mit Material) und wohin sie ging (Kunde, Fertigung).</p>}
      {belege.map((b) => {
        const ch = [...new Set(d.bewegungen.filter((x) => x.beleg_id === b.id).map((x) => x.charge))];
        return <div key={b.id} className="karte erp-spur"><b>{BELEGTYP[b.typ].name} {b.nr}</b> · {partnerText(d.partnerMap.get(b.partner_id))}
          <button className="knopf knopf--klein" onClick={() => belegOeffnen(d, neu, b)}>Öffnen</button>
          {ch.length ? <div>Chargen: {ch.map((c) => <button key={c} className="knopf knopf--klein knopf--still" onClick={() => setSuche(c)}>{c}</button>)}</div>
            : <div className="klein">Keine Lagerbuchungen.</div>}</div>;
      })}
      {treffer.map((c) => <ChargeSpur key={c} d={d} charge={c} setSuche={setSuche} neu={neu} />)}
      {s && !treffer.length && !belege.length && <p>Nichts gefunden.</p>}
    </>
  );
}

function ChargeSpur({ d, charge, setSuche, neu }) {
  const v = chargeVerfolgen(d, charge);
  const zeile = (x) => {
    const b = d.belegMap.get(x.beleg_id);
    const p = b && d.partnerMap.get(b.partner_id);
    return (
      <li key={x.id}>{datumText(x.am)} · {x.art} · {mengeText(x.menge)} {artikelText(d.artikelMap.get(x.artikel_id))}
        {b && <> · <button className="knopf knopf--klein knopf--still" onClick={() => belegOeffnen(d, neu, b)}>{BELEGTYP[b.typ].kurz} {b.nr}</button></>}
        {p && " · " + partnerText(p)}{x.notiz ? " · " + x.notiz : ""}</li>);
  };
  return (
    <div className="karte erp-spur" data-erp-spur={charge}>
      <h3>Charge {charge}</h3>
      <div className="erp-spur__teil"><b>Herkunft</b><ul>{v.herkunft.length ? v.herkunft.map(zeile) : <li>keine</li>}</ul></div>
      {v.material.length > 0 && <div className="erp-spur__teil"><b>Material daraus</b><ul>{v.material.map((m) => (
        <li key={m.id}>{mengeText(-m.menge)} {artikelText(d.artikelMap.get(m.artikel_id))} · Charge{" "}
          <button className="knopf knopf--klein knopf--still" onClick={() => setSuche(m.charge)}>{m.charge}</button></li>))}</ul></div>}
      <div className="erp-spur__teil"><b>Verwendung</b><ul>{v.verwendung.length ? v.verwendung.map(zeile) : <li>noch an Lager</li>}</ul></div>
      <div className="klein">Bestand jetzt: {mengeText(v.bewegungen.reduce((s, x) => s + zahl(x.menge), 0))}</div>
    </div>
  );
}

// Hinweis oben im Auftrag nach einem Abruf-PDF (seit 1.1301.0): was eingefügt wurde und der Abgleich
// von Index, Zeichnung, Preis und offener Menge (Patrick: „gleich einen index abgleich machen“)
function AbrufHinweis({ a }) {
  return (
    <div className="erp-abruf-hinweis" data-erp-abruf-hinweis="">
      <b>{a.neuerAuftrag ? (a.rahmen ? "Neuer Rahmenauftrag aus Mengenkontrakt" : "Neuer Auftrag aus Einzelbestellung") : "Aus Bestellung PDF"} {a.datei ? "„" + a.datei.name + "“" : ""}: noch nicht gespeichert. Bitte prüfen{a.neuerAuftrag ? " (Fälligkeit, Preis)" : ""} und speichern.</b>
      {a.zeilen.map((z, i) => (
        <div key={(z.posId || i) + z.neu.bemerkung} className="erp-abruf-hinweis__zeile">
          <div>{z.pos ? "Position " + z.pos : "Neue Position"}: {z.neu.abruf ? "auf Abruf" + (z.neu.bis ? " bis " + datumText(z.neu.bis) : "") : datumText(z.neu.termin) + " (KW " + z.neu.kw + ")"}, {mengeText(z.neu.menge)} Stk, „{z.neu.bemerkung}“
            {z.abrufVorher != null ? " · auf Abruf " + mengeText(z.abrufVorher) + " → " + mengeText(z.abrufNachher) : ""}</div>
          <div data-erp-abruf-index={z.indexPdf && !indexGleich(z.indexPdf, z.indexWir) ? "anders" : "gleich"}>
            Index: PDF {z.indexPdf || "–"}, Auftrag {z.indexWir || "–"} {z.indexPdf && indexGleich(z.indexPdf, z.indexWir) ? "✓" : ""}</div>
          {z.rot.map((t) => <div key={t} className="erp-abruf-hinweis--rot">✕ {t}</div>)}
          {z.gelb.map((t) => <div key={t} className="erp-abruf-hinweis--gelb">! {t}</div>)}
        </div>))}
      <span className="klein">Das PDF ist als Bestellung angehängt (kommt beim Drucken unter die AB) und wird beim Speichern beim Auftrag abgelegt.</span>
    </div>
  );
}
