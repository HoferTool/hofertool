// =================================================================
//  DRUCKFORMULARE WIE IM GEWATEC (seit 1.935.0)
//  Wunsch Patrick 27. November 2026: Rechnung, Lieferschein,
//  Auftragsbestätigung, Angebot und Bestellung (vier Arten) sollen
//  genau so aussehen wie die Formulare aus dem Gewatec. Die Masse
//  stammen aus seinen Muster-PDF und sind darum in pt angegeben
//  (A4 = 595 × 842 pt, linker Rand 57 pt, Schrift Arial 10 pt,
//  Zeilenabstand 12 pt), so lassen sie sich direkt nachmessen.
//
//  Aufbau jedes Blatts: Hofer-Briefkopf und Formularkopf (Titel,
//  Strichcode, Angaben links, Anschrift rechts, Spaltenköpfe) stehen
//  im Kopf einer Tabelle, so wiederholt sie der Browser auf jeder
//  Seite wie das Gewatec. Die Seitenzahl steht unten rechts im
//  Seitenrand, weil der Browser sie nur dort zählen kann.
// =================================================================
import { alt } from "../../bruecke.jsx";
import { briefkopfHtml, BRIEF_CSS } from "../../teile/briefkopf.js";
import { schreibenPruefen } from "../../daten/erpRechte.js";
import { vsPunkte } from "./faDaten.js";
// Ringbezug mit Belege.jsx ist harmlos: abrufVerteilung wird erst beim Drucken aufgerufen
import { abrufVerteilung } from "./Belege.jsx";
import { agArt } from "../../daten/faStand.js";
import qrcode from "qrcode-generator";
import { adresseText, chf, zahl, datumText, mengeText, terminText, belegSumme, artikelIdxText, posIdx, posPe,
  posBetrag, kwText, hauptAdresse, auftragsPosVon, lsPositionenZu, BELEGTYP, unterpos, upBetrag, gwLieferungen, identNr, lsLieferdatum } from "../../daten/erp.js";

const esc = (t) => alt.esc(t == null ? "" : String(t));
const n = (v) => { const m = /-?\d[\d']*(?:[.,]\d+)?/.exec(String(v ?? "")); return m ? Number(m[0].replace(/'/g, "").replace(",", ".")) || 0 : 0; };
const ADRESSE_HOFER = "Hofer + Co. Präzisionsdrehteile, Alte Bernstrasse 24, 4573 Lohn- Ammannsegg";
const UID = "CHE-313.094.963  MWST";
const FAX = "0041 32 677 55 70";
const BANK = "<div class='bank'><table><tr><td>Bankverbindung:</td><td>CHF-Kto.:</td><td>UBS AG, CH-4500 Solothurn, Kto-Nr. 486946.08T, IBAN: CH20 0026 2262 4869 4608T, Clearing-Nr. 262</td></tr>"
  + "<tr><td></td><td>EURO-Kto.:</td><td>UBS AG, CH-4500 Solothurn, Kto-Nr. 486946.60V, IBAN: CH22 0026 2262 4869 4660V, Clearing-Nr. 262</td></tr></table></div>";

// Wer das Blatt druckt, steht als Sachbearbeiter im Kopf
function sachbearbeiter() {
  const ew = (k) => String((alt.einstellungWert && alt.einstellungWert(k, "")) || "");
  return {
    name: (alt.meinName && alt.meinName()) || "",
    tel: ew("telefon") || ew("rk_tel") || "0041 32 677 55 77",
    fax: FAX,
    mail: (alt.meineMail && alt.meineMail()) || "admin@hoferco.ch",
  };
}

// ---------- Strichcode Code 39 ----------
// Wie die Schrift „Code-39-30“ im Gewatec: Nummer mit Sternen als
// Start- und Stoppzeichen. Schmaler Strich 0.6 pt, breiter 1.5 pt.
const CODE39 = {
  0: "nnnwwnwnn", 1: "wnnwnnnnw", 2: "nnwwnnnnw", 3: "wnwwnnnnn", 4: "nnnwwnnnw",
  5: "wnnwwnnnn", 6: "nnwwwnnnn", 7: "nnnwnnwnw", 8: "wnnwnnwnn", 9: "nnwwnnwnn",
  "-": "nwnnnnwnw", "*": "nwnnwnwnn",
};
export function code39Svg(text, hoehe = 22) {
  const t = String(text || "");
  if (!t || !/^[0-9-]+$/.test(t)) return "";
  const S = 0.6, B = 1.5;
  let x = 0;
  const balken = [];
  for (const z of "*" + t + "*") {
    [...CODE39[z]].forEach((m, i) => {
      const w = m === "w" ? B : S;
      if (i % 2 === 0) balken.push("<rect x='" + x.toFixed(2) + "' y='0' width='" + w + "' height='" + hoehe + "'/>");
      x += w;
    });
    x += S;
  }
  return "<svg class='code39' xmlns='http://www.w3.org/2000/svg' viewBox='0 0 " + x.toFixed(2) + " " + hoehe + "' style='width:" + x.toFixed(2) + "pt;height:" + hoehe + "pt'>" + balken.join("") + "</svg>";
}

// ---------- QR-Code (seit 1.1186.0) ----------
// Auf dem FA-Begleitblatt, damit eingescannte Lieferantenprotokolle ZA extern
// (Schichtdicken …) von selbst zum FA und zur Bestellung finden
// (Patrick 11. Dezember 2026). Inhalt „HOFER-FA:<Nr>“, siehe daten/zaProtokolle.js.
export function qrSvg(inhalt, groesse = 46) {
  const qr = qrcode(0, "M");
  qr.addData(String(inhalt), "Byte");
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
    .replace("<svg ", "<svg class='qr' style='width:" + groesse + "pt;height:" + groesse + "pt' ");
}

// ---------- Bausteine ----------
const CSS = BRIEF_CSS + `
@page{size:A4;margin:0 0 9mm 0;@bottom-right{content:"Seite " counter(page) " / " counter(pages);font:8pt Arial,Helvetica,sans-serif;color:#000;margin-right:57pt;vertical-align:top}}
html,body{margin:0;padding:0;background:#fff}
body{font:10pt/12pt Arial,Helvetica,sans-serif;color:#000}
table{border-collapse:collapse}
td,th{padding:0;vertical-align:top;text-align:left;font-weight:400}
b,.b,.b td,.b th{font-weight:700}
table.seite{width:100%}
table.seite>thead>tr>td,table.seite>tbody>tr>td,table.seite>tfoot>tr>td{padding:0}
.innen{padding:0 57pt}
.kopf{position:relative;box-sizing:border-box}
.titel{font-size:16pt;line-height:20pt;position:relative;height:20pt;margin-bottom:3pt}
.codes{position:absolute;top:-2pt;display:flex;gap:8pt}
.code39{display:block}
.kv td{white-space:nowrap}
.adr{white-space:pre-line}
.rechts{position:absolute}
.nach{position:absolute;left:0;right:0}
.r{text-align:right}
.nw{white-space:nowrap}
table.sp{width:100%;table-layout:fixed}
table.sp th{font-weight:700}
.sp9 th{font-size:9pt}
.linie{border-top:1.2pt solid #000}
.strich{border-top:.8pt dashed #000}
.pos{page-break-inside:avoid;break-inside:avoid}
table.det td{white-space:nowrap}
table.det td.w{white-space:normal}
.lpt{font-weight:700;text-decoration:underline;font-size:9pt}
table.lp th{font-weight:700;font-size:9pt}
.gruss{page-break-inside:avoid;break-inside:avoid}
.bank{position:fixed;left:24pt;right:20pt;bottom:6pt;font-size:8pt;line-height:11pt}
.bank td{padding-right:6pt;white-space:nowrap}
.bank td:first-child{width:66pt}.bank td:nth-child(2){width:46pt}
.unten{position:fixed;left:57pt;right:57pt;bottom:4pt}
.test{color:#b00;font-weight:bold;position:absolute;right:57pt;top:0}
@media print{.test{display:none}.unten.letzte{position:static;margin:-20pt 57pt 0;break-inside:avoid;page-break-inside:avoid}}
@media screen{body{background:#e9edf2}table.seite{width:210mm;margin:0 auto;background:#fff;box-shadow:0 0 6px rgba(0,0,0,.25)}.bank,.unten{position:static;padding:8pt 0}}
`;

// Tabelle Bezeichnung : Wert (Doppelpunkt in eigener Spalte wie im Gewatec)
function det(zeilen, l = 63, c = 18, fett) {
  const z = zeilen.filter((x) => x && (x[1] || x[2]));
  if (!z.length) return "";
  return "<table class='det'>" + z.map(([a, w, immer]) => "<tr" + (fett ? " class='b'" : "") + "><td style='width:" + l + "pt'>" + esc(a)
    + "</td><td style='width:" + c + "pt'>:</td><td class='w'>" + (immer === "html" ? w : esc(w)) + "</td></tr>").join("") + "</table>";
}
const colgroup = (breiten) => "<colgroup>" + breiten.map((b) => "<col style='width:" + b + "pt'>").join("") + "</colgroup>";

// Kopf: Titel (mit Strichcodes daneben), Angaben links, Anschrift
// rechts (oben bündig mit dem Titel), darunter rechte Angaben.
function kopfHtml(k) {
  const links = k.links.filter((x) => x && x[1]);
  return "<div class='kopf' style='padding-top:" + k.oben + "pt;height:" + k.hoehe + "pt'>"
    + "<div class='titel'>" + esc(k.titel)
    + (k.codes && k.codes.length ? "<span class='codes' style='left:" + (k.codeX || 96) + "pt'>" + k.codes.map((c) => code39Svg(c)).join("") + "</span>" : "") + "</div>"
    + "<table class='kv'>" + links.map(([a, w, fett]) => "<tr" + (fett === true ? " class='b'" : "") + "><td style='width:" + k.kl + "pt'>" + esc(a) + "</td><td style='width:" + k.kc + "pt'>"
      + (a ? ":" : "") + "</td><td" + (fett === "wert" ? " class='b'" : "") + ">" + esc(w) + "</td></tr>").join("") + "</table>"
    + "<div class='rechts' style='left:" + (k.rechtsX || 291) + "pt;top:" + (k.oben + (k.adrOben || 0)) + "pt;right:0'>"
    + "<div class='adr'>" + esc(k.adresse) + "</div>"
    + (k.rechts && k.rechts.some((x) => x && x[1]) ? "<table class='kv' style='position:absolute;top:" + k.rechtsOben + "pt'>"
      + k.rechts.filter((x) => x && x[1]).map(([a, w]) => "<tr><td style='width:" + (k.rl || 85) + "pt'>" + esc(a) + "</td><td style='width:" + (k.rc || 11) + "pt'>:</td><td>" + esc(w) + "</td></tr>").join("")
      + (k.rechtsCodes ? "<tr><td colspan='3' style='padding-top:3pt'><span style='display:flex;gap:8pt'>" + k.rechtsCodes.map((c) => code39Svg(c)).join("") + "</span></td></tr>" : "")
      + "</table>" : "")
    + "</div>"
    + (k.nach ? "<div class='nach' style='top:" + k.nach.y + "pt'>" + k.nach.html + "</div>" : "")
    // QR-Code zwischen den Angaben links und der Anschrift (Bestellung ZA extern, seit 1.1186.0)
    + (k.qr ? "<div style='position:absolute;left:" + ((k.rechtsX || 291) - 50) + "pt;top:" + (k.oben + 2) + "pt'>" + qrSvg(k.qr, 40) + "</div>" : "")
    + "</div>";
}

// Jeden Fehler beim Zusammensetzen als Meldung zeigen, statt dass still
// nichts passiert (1.935.1, Patrick 27. November 2026: „wenn ich drucken
// drücke passiert nichts“). Seit 1.973.0 geht kein Tab mit Druckfenster
// mehr auf: das fertige Blatt kommt in die Vorschau bzw. direkt auf den
// Drucker, der für dieses Formular und diese Person eingestellt ist.
let fangen = null;
function sicher(fn, extra, opt) {
  return async (...args) => {
    const fehler = (e) => {
      const text = (e && e.message) || String(e);
      alt.meldung("Drucken fehlgeschlagen: " + text, "fehler");
      if (alt.fehlerMerken) alt.fehlerMerken("Drucken", text, e && e.stack ? String(e.stack).split("\n").slice(0, 3).join(" | ") : "");
      return null;
    };
    // Die Einstellungen aus dem Designer kommen einmal aus der Datenbank;
    // ohne Verbindung druckt das Formular mit den Standardtexten
    try { await formularEinstellungenLaden(); } catch (e) { /* Standardtexte */ }
    let blatt = null;
    fangen = {};
    try { fn(...args); blatt = fangen.html ? fangen : null; }
    catch (e) { return fehler(e); }
    finally { fangen = null; }
    if (!blatt) return null;
    try {
      const [{ formularDrucken }, { druckEinstLaden, druckFuer }] = await Promise.all([import("./DruckVorschau.jsx"), import("./druckEinst.js")]);
      const druck = druckFuer(await druckEinstLaden(), blatt.form);
      // opt.vorschau: immer erst ansehen, drucken aus der Vorschau (FA im Pad und in der Planwand,
      // Patrick 10. Dezember 2026: „soll … gedruckt und geöffnet werden können“)
      await formularDrucken({ html: blatt.html, titel: blatt.titel, druck: opt && opt.vorschau ? { ...druck, vorschau: true } : druck, extra });
    } catch (e) { return fehler(e); }
    return true;
  };
}

// Ganzes Blatt zusammensetzen und im eigenen Fenster öffnen
// Vortext steht zwischen Formularkopf und Positionen, Nachtext (daten.text) nach den Positionen
// (Patrick 1. Dezember 2026: „für alle formulare ausser FA und angebote vor und nachtexte“)
const vorText = (bd) => (String((bd || {}).vortext || "").trim() ? "<p class='vortext' style='white-space:pre-line;margin:0 0 10pt'>" + esc(String(bd.vortext).trim()) + "</p>" : "");
function blattOeffnen({ titel, kopf, spalten, inhalt, fuss, fussHoehe = 0, form, vor = "" }) {
  const sg = Number(einst(form).schrift) || 10;
  const abst = kopf && typeof kopf === "object" ? (Number(kopf.oben) || 0) + (Number(kopf.adrOben) || 0) : 0;
  const html = "<!doctype html><html><head><meta charset='utf-8'><title>" + esc(titel) + "</title><style>" + CSS
    + (sg !== 10 ? "body{font-size:" + sg + "pt;line-height:" + (sg * 1.2).toFixed(1) + "pt}" : "") + "</style></head><body>"
    // Folgeseiten beginnen auf der Höhe der Anschrift von Seite 1 (Patrick 9. Dezember
    // 2026: „auf 2ter seite fängt der text zu nahe beim briefkopf an. dort starten wo
    // bei der ersten seite die anschrift startet“). Dafür steht im wiederholten
    // Tabellenkopf unter dem Briefkopf ein leerer Abstand; auf Seite 1 zieht ein
    // gleich grosser negativer Rand den Formularkopf wieder hoch, dort bleibt alles wie bisher.
    + "<table class='seite'><thead><tr><td>" + briefkopfHtml() + (abst ? "<div class='folgeabstand' style='height:" + abst + "pt'></div>" : "") + "</td></tr></thead>"
    + "<tbody><tr><td><div class='innen' style='position:relative" + (abst ? ";margin-top:-" + abst + "pt" : "") + "'>" + (typeof kopf === "string" ? kopf : kopfHtml(kopf)) + vor
    // Spaltenköpfe im eigenen Tabellenkopf: der Browser wiederholt sie auf
    // jeder Folgeseite (der ganze Formularkopf ist dafür zu hoch, Chrome
    // wiederholt nur niedrige Tabellenköpfe)
    + (spalten ? "<table style='width:100%;margin-top:-8pt'><thead><tr><td style='padding-top:8pt'>" + spalten + "</td></tr></thead><tbody><tr><td>" + inhalt + "</td></tr></tbody></table>" : inhalt)
    + "</div></td></tr></tbody>"
    + "<tfoot><tr><td><div style='height:" + (fussHoehe + 10) + "pt'></div></td></tr></tfoot></table>"
    + (fuss || "")
    + (vorschau ? "" : "<script>setTimeout(()=>print(),400)</script>") + "</body></html>";
  if (vorschau) return html;
  if (fangen) { fangen.html = html; fangen.titel = titel; fangen.form = form; return html; }
  // Ausserhalb von sicher() (sollte nicht vorkommen): wie früher im Druckfenster
  import("./DruckVorschau.jsx").then((m) => m.aufGeraetDrucken(html));
  return html;
}

// =================================================================
//  FA BEGLEITBLATT WEITERBEARBEITUNG (seit 1.994.0)
//  Patrick 1. Dezember 2026: „sobald ZA extern Arbeiten im FA sind,
//  brauchen wir einen Ausdruck, auf dem die relevanten Daten stehen,
//  ähnlich dem früheren FA … nach dem Drehen komplett weiter“; der
//  Vorschlag (Bild im Thread) „passt so“. Kopf mit FA Nr. als Strichcode,
//  Artikel, Mengen, dann nur die Arbeitsgänge nach dem Drehen mit Feldern
//  für Menge, Datum und Visum (ZA extern hervorgehoben, mit Bestellung,
//  raus/zurück), unten die Vorschriften aus dem Artikel.
// =================================================================
const FB_CSS = `
.fb-titel{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:1.2pt solid #003884;padding:14pt 0 5pt}
.fb-titel h1{margin:0;font-size:16pt;line-height:19pt;color:#003884}
.fb-titel .sub{font-size:9pt;color:#555}
.fb-nrqr{display:flex;align-items:flex-end;gap:8pt}.fb-nrqr svg.qr{display:block}
.fb-nr{text-align:right}.fb-nr b{display:block;font-size:18pt;line-height:21pt}.fb-nr .code39{margin-left:auto}
.fb-l{font-size:8pt;color:#555}
table.fb-kopf{width:100%;margin:9pt 0;table-layout:fixed}
table.fb-kopf td{padding:2pt 4pt 2pt 0}
table.fb-kopf td.fb-l{width:70pt;padding-top:3pt}
.fb-mengen{display:flex;border:1pt solid #003884;border-radius:5pt;margin-bottom:10pt}
.fb-mengen div{flex:1;padding:4pt 7pt;border-left:.6pt solid #99aabb;font-size:8pt;color:#555}
.fb-mengen div:first-child{border-left:0}
.fb-mengen b{display:block;font-size:13pt;line-height:17pt;color:#000}
.fb-mengen .leer b{border-bottom:.8pt solid #333;height:17pt}
h2.fb-h{font-size:10.5pt;color:#003884;margin:10pt 0 4pt;text-transform:uppercase;letter-spacing:.4pt}
table.fb-ag{width:100%;table-layout:fixed;font-size:9.5pt}
table.fb-ag th{font-size:8pt;color:#555;border-bottom:.8pt solid #333;padding:2pt 3pt}
table.fb-ag td{border-bottom:.5pt solid #aaa;padding:5pt 3pt;height:24pt}
table.fb-ag td.f{border-left:.5pt solid #ccc}
table.fb-ag tr.ext td{background:#fff4d6}
table.fb-ag tr.ext td:first-child{border-left:2.5pt solid #e08a00}
.fb-tag{display:inline-block;font-size:7pt;line-height:9pt;font-weight:700;background:#e08a00;color:#fff;border-radius:2pt;padding:0 3pt;margin-left:3pt}
.fb-klein{font-size:8pt;color:#444}
.fb-ext{display:flex;gap:7pt;margin-top:4pt;font-size:8pt;color:#444}
.fb-ext span{flex:1;border-bottom:.5pt solid #888;padding-bottom:9pt;white-space:nowrap;font-size:7.5pt}
.fb-vs{display:flex;flex-wrap:wrap;gap:5pt 0;font-size:9.5pt}
.fb-vs>div{width:50%;box-sizing:border-box;padding-right:12pt}
.fb-vs .fb-l{display:block}
.fb-box{display:inline-block;width:8pt;height:8pt;border:.8pt solid #333;vertical-align:-1pt;margin-right:3pt;text-align:center;font-size:7pt;line-height:8pt}
.fb-linien div{border-bottom:.5pt solid #aaa;height:20pt}
`;
export const begleitblattDrucken = sicher(begleitblattBlatt);
// Ganzer FA mit allen Arbeitsgängen (seit 1.1046.0, Knopf „FA drucken“ im Auftragsfenster der Planwand,
// Patrick 3. Dezember 2026: „struktur gleich wie beim begleitblatt in der logistik, nur mit allen arbeitsgängen“)
// Seit 1.1164.0 im Aufbau des Gewatec-FA (faAuftragBlatt), immer mit Vorschau
export const faBlattDrucken = sicher((d, b, f) => faAuftragBlatt(f), undefined, { vorschau: true });
function begleitblattBlatt(d, b, f, alle) {
  const z = (l, w, fett) => "<td class='fb-l'>" + esc(l) + "</td><td" + (fett ? " class='b'" : "") + ">" + (w || "–") + "</td>";
  const tage = (ag) => (ag.pauschal ? "Pauschal " + ag.pauschal + " " + (ag.pauschal_einheit || "Tage") : "");
  const zeilen = (alle ? f.alleAg : f.nachher).map((ag) => {
    const best = ag.extern ? f.zaBest(ag.pos) : null;
    const hinweis = [/WASCH/i.test(ag.ag_code || ag.code || "") && f.waschprog ? "Waschprogramm " + f.waschprog : "",
      alle && !ag.extern && String(ag.cnc || "").trim() && !/WASCH/i.test(ag.ag_code || ag.code || "") ? "Programm " + String(ag.cnc).trim() : "",
      ag.pruef || ""].filter(Boolean);
    return "<tr class='pos" + (ag.extern ? " ext" : "") + "'><td>" + esc(ag.pos) + "</td><td><b>" + esc(ag.bez || ag.ag_code || "") + "</b>"
      + (ag.extern ? "<span class='fb-tag'>ZA EXTERN</span>" : "")
      + (hinweis.length ? "<div class='fb-klein'>" + esc(hinweis.join(" · ")) + "</div>" : "")
      + (ag.extern ? "<div class='fb-ext'><span>Bestellung<br><b style='color:#000'>" + esc(best ? best.nr : "") + "</b></span><span>Raus am</span><span>Zurück am</span><span>Menge zurück</span></div>" : "")
      + "</td><td>" + (ag.extern ? "<b>" + esc(ag.maschine || "") + "</b>" + (tage(ag) ? "<div class='fb-klein'>" + esc(tage(ag)) + "</div>" : "") : esc(ag.maschine || ""))
      + "</td><td class='f'></td><td class='f'></td><td class='f'></td></tr>";
  }).join("");
  const vs = f.vs || {};
  const kopf = "<style>" + FB_CSS + "</style>"
    + "<div class='fb-titel'><div><h1>Fertigungsauftrag" + (alle ? "" : " – Weiterbearbeitung") + "</h1><div class='sub'>"
    + (alle ? "Alle Arbeitsgänge" : "Begleitblatt nach dem Drehen") + (f.hatExtern ? ", mit Zusatzarbeit extern" : "") + "</div></div>"
    // QR-Code links neben der Nummer (seit 1.1186.0): wird das Begleitblatt mit einem Protokoll des
    // Lieferanten eingescannt, findet die App daran FA und Bestellung ZA extern
    + "<div class='fb-nrqr'>" + (f.nr ? qrSvg("HOFER-FA:" + f.nr) : "")
    + "<div class='fb-nr'><span class='fb-l'>FA Nr. / Charge</span><b>" + esc(f.nr) + "</b>" + code39Svg(f.nr, 24) + "</div></div></div>"
    + "<table class='fb-kopf'><tr>" + z("HOCO Nr.", "<span style='font-size:12pt'>" + esc(f.hoco) + "</span>" + (f.idx ? " <span class='fb-klein'>Ind. " + esc(f.idx) + "</span>" : ""), true) + z("Kunde", esc(f.kunde), true) + "</tr>"
    + "<tr>" + z("Bezeichnung", esc(f.bezeichnung), true) + z("K-Art.-Nr.", esc(f.kArt), true) + "</tr>"
    + "<tr>" + z("Z-Nr.", esc([f.zNr, f.idx ? "Ind. " + f.idx : ""].filter(Boolean).join(" ")), true) + z("Gedreht auf", esc(f.maschine), true) + "</tr>"
    + "<tr>" + z("Material", esc(f.material), true) + z("Werkstoff-Nr.", esc(f.wkstNr), true) + "</tr>"
    // Kundenauftrag aus der Verknüpfung, sonst Lager-FA (seit 1.1000.0)
    + "<tr>" + z("Kunden-Auftrag", esc(f.kAuftrag || "Lager-FA"), true) + z("Ihre Bestellung", esc(f.ihreNr || ""), true) + "</tr></table>"
    + "<div class='fb-mengen'><div>Soll-Menge<b>" + esc(mengeText(f.menge) + " " + f.einheit) + "</b></div>"
    + "<div class='" + (f.fertig ? "" : "leer") + "'>Gedreht / fertig gemeldet<b>" + (f.fertig ? esc(mengeText(f.fertig) + " " + f.einheit) : "") + "</b></div>"
    // Kein Liefertermin mehr: es war nur das geplante Ende auf der Planwand (Patrick 1. Dezember 2026: „weg damit“)
    + "<div class='" + (f.waschprog ? "" : "leer") + "'>Waschprog-Nr.<b>" + esc(f.waschprog) + "</b></div></div>";
  // Punkte der Vorschriften untereinander (ein Punkt je Zeile im Artikel)
  const vsHtml = (t) => vsPunkte(t).map(esc).join("<br>") || "–";
  const inhalt = "<h2 class='fb-h'>" + (alle ? "Arbeitsgänge" : "Externe Arbeitsgänge (ZA extern)") + "</h2>"
    + "<table class='fb-ag'>" + colgroup([28, 0, 115, 52, 52, 40]).replace("width:0pt", "width:auto")
    + "<thead><tr><th>AG</th><th>Arbeitsgang</th><th>Arbeitsplatz / Lieferant</th><th>Menge gut</th><th>Datum</th><th>Visum</th></tr></thead><tbody>"
    + (zeilen || "<tr><td colspan='6'>" + (alle ? "Der FA hat keinen Arbeitsplan." : "Keine externen Arbeitsgänge im Arbeitsplan.") + "</td></tr>") + "</tbody></table>"
    + "<div class='pos'><h2 class='fb-h'>Vorschriften aus dem Artikel</h2><div class='fb-vs'>"
    + "<div><span class='fb-l'>Verpackung</span>" + vsHtml(vs.verpackung) + "</div>"
    + "<div><span class='fb-l'>Liefervorschriften</span>" + vsHtml(vs.liefer) + "</div>"
    + "<div><span class='fb-l'>Prüfvorgaben</span>" + vsHtml(vs.pruef) + "</div>"
    + "<div><span class='fb-l'>Beilagen</span><span class='fb-box'>" + (vs.materialattest ? "✓" : "") + "</span>Materialattest &nbsp; <span class='fb-box'>" + (vs.pruefbericht ? "✓" : "") + "</span>Prüfbericht</div>"
    + (vs.fertigung ? "<div style='width:100%'><span class='fb-l'>Fertigungshinweise</span>" + vsHtml(vs.fertigung) + "</div>" : "")
    + "</div></div>"
    + "<div class='pos'><h2 class='fb-h'>Bemerkungen</h2><div class='fb-linien'><div></div><div></div><div></div></div></div>";
  return blattOeffnen({ titel: "FA " + f.nr + (alle ? " " + f.hoco : " Weiterbearbeitung"), kopf, inhalt, form: "fa" });
}

// =================================================================
//  FERTIGUNGSAUFTRAG WIE IM GEWATEC (seit 1.1164.0)
//  Patrick 10. Dezember 2026 mit Bild des Gewatec-FA: „baue mir den
//  fertigungsauftrag so auf, ohne strichcodes. die vorschriften aus den
//  artikeln sollen geeignet an der richtigen stelle angegeben werden. in
//  der spalte datum visum sollen elektronische signaturen zu sehen sein,
//  nach abschluss der arbeitsgänge. bei drehen komplett dort auch die
//  gemeldete stückzahl“.
//  Aufbau: Kopf (FA, Kundenauftrag, Fertigungsmenge, Gewicht, Kunde,
//  Bestellung, Artikel, geplanter Start und Ende, Liefertermin), Material
//  mit Bedarf, Arbeitsgänge (Pos., Leitzahl = AG-Code, Beschreibung und
//  Arbeitsplatz, Laufzeit/Vorgabe, Datum/Visum), keine Bemerkungen (seit 1.1166.1).
//  Vorschriften des Artikels gelb beim passenden Arbeitsgang:
//    Drehen komplett          Fertigungshinweise
//    Waschen                  Waschprogramm
//    Zwischen-/Endkontrolle   Prüfvorgaben; bei der Endkontrolle Beilagen (Attest, Prüfbericht)
//    Versand/Einlagern        Verpackung, Liefervorschriften
//  Was keinen passenden Arbeitsgang findet, steht unten unter „Weitere Vorschriften“.
//  „Material Infos“ bleiben wie abgemacht nur im Planwand-Auftrag.
// =================================================================
const FA_CSS = `
.innen{padding:0 24pt !important}
.fa,.fa *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.fa{border:1.4pt solid #000;font-size:10pt;line-height:12pt;margin-top:6pt}
.fa table{width:100%;border-collapse:collapse;table-layout:fixed}
.fa td{padding:2pt 5pt;vertical-align:top}
.fa .rl{border-right:1.2pt solid #000}
.fa .ul{border-bottom:1.2pt solid #000}
.fa .gross{font-size:15pt;line-height:18pt;font-weight:700;white-space:nowrap}
.fa .blau{color:#0b3aa8}
.fa .klein{font-size:8.5pt;line-height:10pt}
.fa .gelb{background:#fff35c;font-weight:700;padding:0 3pt;display:inline-block;margin:1pt 4pt 0 0;font-size:9.5pt;line-height:11pt}
.fa .rot{color:#c00;font-weight:700}
.fa table.kv td{padding:0 3pt 1pt 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fa table.kv td.w{white-space:normal}
.fa table.ag th{font-weight:400;font-size:8.5pt;line-height:10pt;text-align:left;padding:2pt 5pt;border-bottom:1.2pt solid #000}
.fa table.ag td{border-bottom:.9pt solid #000;padding:3pt 5pt;height:24pt}
.fa table.ag td.f{border-left:.9pt solid #000}
.fa table.ag tr:last-child td{border-bottom:0}
.fa table.ag tr{page-break-inside:avoid;break-inside:avoid}
.fa table.ag tr.ext td{background:#fff4d6}
.fa .sig{font-size:9pt;line-height:11pt}
.fa .sig b{font-size:9.5pt}
.fa .sig .ok{color:#0a7a2c;font-weight:700}
.fa .sig .st{display:block;margin-top:1pt;font-weight:700;font-size:10pt}
.fa .bem{min-height:36pt}
`;
function faAuftragBlatt(f) {
  const vs = f.vs || {};
  const zt = (iso) => { if (!iso) return ""; const t = new Date(iso); if (isNaN(t)) return ""; const z = (x) => String(x).padStart(2, "0");
    return z(t.getDate()) + "." + z(t.getMonth() + 1) + "." + String(t.getFullYear()).slice(2) + " " + z(t.getHours()) + ":" + z(t.getMinutes()); };
  const kw = (iso) => (iso ? "KW " + kwText(iso) : "");
  const zahl1 = (x, st) => alt.zahlText(Math.round(x * Math.pow(10, st)) / Math.pow(10, st));
  const gelb = (t) => "<span class='gelb'>" + esc(t) + "</span>";
  // Kompakt (Patrick 10. Dezember 2026: „der fa darf, wenn immer möglich nur eine seite haben“): Punkte nebeneinander
  const gelbListe = (punkte, vor) => "<div>" + vsPunkte(punkte).map((t) => gelb((vor || "") + t)).join("") + "</div>";
  const job = f.job || {};
  const pw = f.pw || {};
  const start = job.planned_from || pw.start || "";
  const ende = job.planned_to || (start && (job.planned_days || pw.tage) ? plusTage(start, Number(job.planned_days || pw.tage) - 1) : "") || f.termin || "";
  // Liefertermin aus dem verknüpften Kundenauftrag (nächste offene Fälligkeit), sonst Lager-FA
  const kp = f.kaPos;
  let liefer = "";
  if (kp) {
    const ab = ((kp.daten || {}).abrufe || []).filter((x) => x && (x.termin || x.abruf));
    const offen = ab.filter((x) => !x.erledigt);
    const n = offen[0] || ab[0];
    if (n && n.abruf) liefer = "auf Abruf";
    else if (n && n.termin) liefer = kw(n.termin) + " (" + datumText(n.termin) + ")" + (n.menge ? " · " + mengeText(n.menge) + " Stk" : "");
    else if (kp.termin) liefer = kw(kp.termin) + " (" + datumText(kp.termin) + ")";
    if (offen.length > 1) liefer += " · " + (offen.length - 1) + " weitere Fälligkeiten";
  }
  const gewicht = Number((f.ad || {}).gewicht) || 0;
  const kv = (zeilen, l) => "<table class='kv'>" + colgroup([l, 10, 0]).replace("width:0pt", "width:auto")
    + zeilen.filter(Boolean).map(([a, w, cls]) => "<tr><td>" + esc(a) + "</td><td>" + (a ? ":" : "") + "</td><td class='w" + (cls ? " " + cls : "") + "'>" + w + "</td></tr>").join("") + "</table>";

  // ---------- Vorschriften den Arbeitsgängen zuordnen ----------
  const ag = f.alleAg || [];
  const arten = ag.map((x) => agArt(x));
  const ersteVon = (...a) => arten.findIndex((x) => a.includes(x));
  const iDreh = ersteVon("drehen");
  const iWasch = ersteVon("waschen");
  const iEnd = arten.lastIndexOf("end") >= 0 ? arten.lastIndexOf("end") : arten.lastIndexOf("zwischen");
  const iVers = ersteVon("versand");
  const beim = ag.map(() => []);
  const rest = [];
  const hin = (i, html) => (i >= 0 ? beim[i].push(html) : rest.push(html));
  if (vsPunkte(vs.fertigung).length) hin(iDreh, gelbListe(vs.fertigung));
  if (f.waschprog && iWasch >= 0) beim[iWasch].push("<div>" + gelb("Progr. Nr. " + f.waschprog) + "</div>");
  if (vsPunkte(vs.pruef).length) {
    // Prüfvorgaben bei jeder Zwischen- und der Endkontrolle
    const kontr = arten.map((x, i) => (x === "zwischen" || x === "end" ? i : -1)).filter((i) => i >= 0);
    if (kontr.length) kontr.forEach((i) => beim[i].push(gelbListe(vs.pruef))); else rest.push(gelbListe(vs.pruef));
  }
  const beil = [vs.materialattest && "Mat.-Attest beilegen", vs.pruefbericht && "Prüfbericht beilegen"].filter(Boolean);
  if (beil.length) hin(iEnd >= 0 ? iEnd : iVers, gelbListe(beil));
  if (vsPunkte(vs.verpackung).length) hin(iVers, gelbListe(vs.verpackung, "Verp. Art: "));
  if (vsPunkte(vs.liefer).length) hin(iVers, gelbListe(vs.liefer));

  // ---------- Arbeitsgänge ----------
  const sigs = f.sig || [];
  const zeilen = ag.map((x, i) => {
    const art = arten[i];
    const platz = art === "drehen" && f.maschine ? f.maschine : x.maschine || "";
    const prog = art !== "waschen" && String(x.cnc || "").trim() ? "Programm " + String(x.cnc).trim() : "";
    const best = x.extern && f.zaBest ? f.zaBest(x.pos) : null;
    // Laufzeit / Vorgabe
    const lz = [];
    if (art === "drehen" && Number(x.te) > 0) {
      lz.push("Stk.-Zeit " + zahl1(Number(x.te), 1) + " s");
      const tage = Number(job.planned_days || pw.tage) || 0;
      if (tage > 0 && f.menge) {
        const proTag = f.menge / tage;
        lz.push(zahl1(proTag, 0) + " Stk./Tag · " + zahl1(proTag * Number(x.te) / 3600, 1) + " h/Tag", zahl1(tage, 1) + " Tage geplant");
      } else if (f.menge) lz.push(zahl1(f.menge * Number(x.te) / 3600, 1) + " h Laufzeit");
    }
    // Zeiten nur bei Drehen komplett, Rüsten nur bei Maschine einrichten (Patrick 10. Dezember 2026:
    // „vergiss das rüsten in drehen komplett. mach nur zeitangaben in drehen komplett, in den anderen
    // arbeitsgängen nicht. ausser bei maschine einrichten das rüsten“). Im Gewatec-Arbeitsplan steht die
    // Rüstzeit beim Drehen: hat Einrichten keine eigene, gilt die vom Drehen.
    if (art === "einrichten") {
      const r = Number(x.ruest) || Number((ag[iDreh] || {}).ruest) || 0;
      if (r > 0) lz.push("Rüsten " + zahl1(r, 2) + " h");
    }
    // Datum / Visum: elektronische Signatur nach Abschluss
    const s = sigs[i] || {};
    let sig = "";
    if (s.fertig) {
      sig = "<span class='ok'>✓</span> " + (s.wer ? "<b>" + esc(s.wer) + "</b>" : "<span class='ok'>erledigt</span>") + (s.am ? "<div>" + esc(zt(s.am)) + "</div>" : "")
        + (s.stueck ? "<span class='st'>Gemeldet: " + esc(mengeText(s.stueck)) + " " + esc(f.einheit || "Stk") + "</span>" : "");
    } else if (s.bisher) sig = "<span class='klein'>bisher gemeldet</span><span class='st'>" + esc(mengeText(s.stueck)) + " " + esc(f.einheit || "Stk") + "</span>";
    return "<tr" + (x.extern ? " class='ext'" : "") + "><td>" + esc(x.pos) + "</td><td class='klein'>" + esc(x.ag_code || x.code || "") + "</td>"
      + "<td><b>" + esc(x.bez || x.ag_code || "") + "</b>" + (x.extern ? " <span class='klein'>(ZA extern)</span>" : "")
      + ([platz, prog, x.pruef, best ? "Bestellung " + best.nr : ""].filter(Boolean).length
        ? "<div class='klein'>" + esc([platz, prog, x.pruef, best ? "Bestellung " + best.nr : ""].filter(Boolean).join(" · ")) + "</div>" : "")
      + beim[i].join("") + "</td>"
      + "<td class='klein'>" + lz.map(esc).join("<br>") + "</td>"
      + "<td class='f sig'>" + sig + "</td></tr>";
  }).join("");

  // ---------- Kopf ----------
  const kopf = "<style>" + FA_CSS + "</style><div class='fa'>"
    + "<table>" + colgroup([300, 0]).replace("width:0pt", "width:auto") + "<tr>"
    + "<td class='rl ul'><div class='gross'>FERTIGUNGS-AUFTRAG &nbsp;" + esc(f.nr) + "</div>"
    + "<div><b style='font-size:12.5pt'>Kundenauftrag &nbsp;" + esc(f.kAuftragKurz || (f.lagerFa ? "Lager-FA" : "–")) + "</b></div></td>"
    + "<td class='ul'><div class='gross blau'>Fertigungsmenge &nbsp;" + esc(mengeText(f.menge)) + " " + esc(f.einheit) + "</div>"
    + (gewicht ? "<div><b>Gewicht: " + esc(zahl1(gewicht * 1000, 2)) + " g pro " + esc(f.einheit) + "</b></div>" : "") + "</td></tr>"
    + "<tr><td class='rl ul'>"
    + "<table>" + colgroup([0, 112]).replace("width:0pt", "width:auto") + "<tr><td style='padding:0'>"
    + kv([["Kunden-Code", "<b>" + esc(f.kundeCode || "") + "</b>"], ["Auftrags-Nr.", "<b>" + esc(f.kAuftragKurz || "") + "</b>"], ["Kunde", esc(f.kunde || "")]], 76)
    + "</td><td style='border-left:1pt solid #000;border-bottom:1pt solid #000;padding:0 0 2pt 3pt'><span class='klein'>Bestell-Nr. / Datum</span><br><b>" + esc(f.ihreNr || "") + "</b><br><b>" + esc(f.bestellDatum ? datumText(f.bestellDatum) : "") + "</b></td></tr></table>"
    + "<div style='margin-top:3pt'>" + kv([["HoCo Art.-Nr.", "<b style='font-size:13pt'>" + esc(f.hoco) + "</b>"],
      ["Kunden Art.-Nr.", "<b>" + esc(f.kArt || "") + "</b>"],
      ["Zeichnungs-Nr.", "<b>" + esc(f.zNr || "") + (f.idx ? " &nbsp; Index : " + esc(f.idx) : "") + "</b>"],
      ["Artikelbezeichnung", "<b>" + esc(f.bezeichnung) + "</b>"]], 104) + "</div></td>"
    + "<td class='ul'>" + kv([["geplanter Start", start ? gelb(kw(start)) + " <span class='klein'>" + esc(datumText(start)) + "</span>" : "–"],
      ["geplantes Ende", ende ? gelb(kw(ende)) + " <span class='klein'>" + esc(datumText(ende)) + "</span>" : "–"],
      f.maschine ? ["Maschine", esc(f.maschine)] : null], 80)
    + "<div style='margin-top:6pt'>" + kv([["Liefertermin", kp ? "<b class='rot'>" + esc(liefer || "steht im Auftrag") + "</b>" : "<b>" + (f.lagerFa ? "Lager-FA" : "–") + "</b>"]], 94) + "</div></td></tr>"
    // Material
    + "<tr><td class='rl ul'>" + kv([["Materialbez.", "<b style='font-size:11.5pt'>" + esc(f.material || "–") + "</b>"
      + (f.wkstNr ? "<div><b>" + esc(f.wkstNr) + "</b></div>" : "")
      + ((f.rohZeilen || []).filter((z) => z !== f.material).length ? "<div class='klein'><b>" + esc((f.rohZeilen || []).filter((z) => z !== f.material).join(" · ")) + "</b></div>" : "")]], 76) + "</td>"
    + "<td class='ul'>" + kv([["Materialbedarf", f.bedarf ? "<b>" + esc(zahl1(f.bedarf.kg, 2)) + " kg</b>"
      + (f.bedarf.m ? "<div><b>" + esc(zahl1(f.bedarf.m, 2)) + " Meter</b></div>" : "")
      + (f.bedarf.stangen ? "<div><b>" + esc(zahl1(f.bedarf.stangen, 2)) + " Stangen</b></div>" : "") : "–"]], 94) + "</td></tr>"
    + "</table>"
    + "<table class='ag'>" + colgroup([34, 78, 0, 120, 125]).replace("width:0pt", "width:auto")
    + "<thead><tr><th>Pos.</th><th>Leitzahl</th><th>Arbeitsgangbeschreibung<br>Arbeitsplatz</th><th>Laufzeit<br>Vorgabe</th><th class='f'>Datum / Visum</th></tr></thead><tbody>"
    + (zeilen || "<tr><td colspan='5'>Der FA hat keinen Arbeitsplan.</td></tr>") + "</tbody></table>"
    // Keine Bemerkungen mehr (Patrick 10. Dezember 2026: „bemerkungen kannst du weglassen“); nur Vorschriften
    // ohne passenden Arbeitsgang stehen noch unten, damit keine verloren geht
    + (rest.length ? "<div style='padding:3pt 4pt'><b>Weitere Vorschriften:</b>" + rest.join("") + "</div>" : "") + "</div>";
  return blattOeffnen({ titel: "FA " + f.nr + " " + f.hoco, kopf, inhalt: "", form: "fa" });
}
function plusTage(iso, n) { const t = new Date(String(iso).slice(0, 10) + "T12:00:00"); t.setDate(t.getDate() + (n || 0)); return t.toISOString().slice(0, 10); }

// Druckeinstellungen auch für das Begleitblatt (nicht im Designer: es hat keine festen Texte)
export const DRUCK_FORMULARE = [["re", "Rechnung"], ["ls", "Lieferschein"], ["ab", "Auftragsbestätigung"], ["be", "Bestellung"], ["an", "Angebot"], ["fa", "Fertigungsauftrag / Begleitblatt"], ["lp", "Lieferplan"]];

// =================================================================
//  DESIGNER (seit 1.936.0, Wunsch Patrick 27. November 2026: „Designer
//  für Formulare zum Anpassen“; die Texte hat er im Gewatec über
//  Crystal Reports gesteuert). Je Formular: feste Texte ändern oder
//  ausschalten, Schriftgrösse, Strichcode und Bankverbindung ein/aus.
//  Gespeichert in app_config.formulare (alle mit ERP-Zugang schreiben, seit 1.1210.0).
//  Platzhalter in den Texten: {nr} {datum} {name} {kunde}
// =================================================================
export const FORMULARE = [["re", "Rechnung"], ["ls", "Lieferschein"], ["ab", "Auftragsbestätigung"], ["be", "Bestellung"], ["an", "Angebot"]];
const URSPRUNG = "Der Ausführer der Waren, auf die sich dieses Handelspapier bezieht, erklärt, dass diese Waren, soweit nicht anders angegeben, präferenzbegünstigte Schweizer Ursprungswaren sind.\nKeine Kumulation angewendet (no cumulation applied)";
const ORT = "Lohn - Ammannsegg , den {datum}      {name}";
const GRUSS = "Mit freundlichen Grüssen\nHOFER + CO";
export const TEXTE = {
  re: [["ursprung", "Ursprungserklärung", URSPRUNG], ["ort", "Ort, Datum, Name", ORT], ["firma", "Firmenzeile am Schluss", "Hofer + Co Präzisionsdrehteile AG"]],
  ls: [["intro", "Satz über der Tabelle", "Wir senden Ihnen aufgrund der unten aufgeführten Liefer- und Zahlungsbedingungen:"],
    ["ursprung", "Ursprungserklärung", URSPRUNG], ["ort", "Ort, Datum, Name", ORT], ["quittung", "Ware erhalten (unten)", "Ware erhalten"]],
  ab: [["ursprung", "Ursprungserklärung", URSPRUNG], ["ort", "Ort, Datum, Name", ORT], ["gruss", "Gruss", GRUSS]],
  be: [["zertifikat", "Hinweis oben (nur Rohmaterial)", "Materialzertifikat  beilegen !"],
    ["hinweis", "Hinweis unten", "Bitte Teilen Sie uns eventuelle Lieferverzögerungen umgehend mit.\nWichtig! Unbedingt die Bestellnummer {nr} auf allen Korrespondenzen vermerken."],
    ["ab_bitte", "Bitte um Auftragsbestätigung (Rohmaterial, ZA)", "Bitte senden Sie uns eine Auftragsbestätigung!"],
    ["lieferadresse", "Lieferadresse (nur Rohmaterial)", "Lieferadresse:  " + ADRESSE_HOFER], ["gruss", "Gruss", GRUSS]],
  // Gültigkeit wie im Gewatec-Angebot; gilt, wenn in der Kalkulation keine eigene steht (Testdurchlauf 13. Dezember 2026)
  an: [["gueltig", "Gültigkeit (wenn in der Kalkulation leer)", "Offerte freibleibend, gültig 1 Monat ab Offertdatum. (Materialpreisveränderungen ausgenommen)"],
    ["schluss", "Schlusstext", "Ihrem Auftrag, dem wir unsere volle Aufmerksamkeit schenken werden, sehen wir gerne entgegen.\nFür allfällige weitere Fragen stehen wir Ihnen jederzeit zur Verfügung."],
    ["gruss", "Gruss", GRUSS]],
};
// Schalter je Formular: [Name, Bezeichnung, Standard]
export const SCHALTER = {
  re: [["codes", "Strichcode", true], ["bank", "Bankverbindung unten", true]],
  ls: [["codes", "Strichcode", true]], ab: [["codes", "Strichcode", true]], be: [["codes", "Strichcode (Rohmaterial)", true]], an: [],
};
export const FORMULAR_SCHLUESSEL = "formulare";
let einstellungen = {};
let geladenAm = 0;
let platz = {}; // Platzhalter des Blatts, das gerade gezeichnet wird
let vorschau = null; // Entwurf aus dem Designer, solange er eine Vorschau zeichnet
export async function formularEinstellungenLaden(neu) {
  if (!neu && Date.now() - geladenAm < 60000) return einstellungen;
  const r = await alt.zeitlimit(alt.db.from("app_config").select("wert").eq("schluessel", FORMULAR_SCHLUESSEL).limit(1), 5000, "Formulare");
  if (r.error) throw r.error;
  const z = (r.data || [])[0];
  try { einstellungen = z && z.wert ? (typeof z.wert === "string" ? JSON.parse(z.wert) : z.wert) : {}; } catch (e) { einstellungen = {}; }
  geladenAm = Date.now();
  return einstellungen;
}
export async function formularEinstellungenSpeichern(neu) {
  await schreibenPruefen(["stamm"]);
  const vorher = await alt.rueckSichern("app_config", { schluessel: FORMULAR_SCHLUESSEL });
  const r = await alt.db.from("app_config").upsert([{ schluessel: FORMULAR_SCHLUESSEL, wert: JSON.stringify(neu) }], { onConflict: "schluessel" });
  if (r.error) throw r.error;
  alt.merkeSchritt("Formulare ändern", vorher.length ? alt.rueckRein("app_config", vorher, "schluessel")
    : alt.rueckWeg("app_config", { schluessel: FORMULAR_SCHLUESSEL }));
  einstellungen = neu; geladenAm = Date.now();
}
const einst = (form) => ((vorschau || einstellungen) || {})[form] || {};
const schalter = (form, name) => { const w = (einst(form).schalter || {})[name]; return w == null ? true : !!w; };
// Text eines Formulars als HTML; null, wenn er ausgeschaltet ist
function text(form, id, werte = {}) {
  const std = (TEXTE[form] || []).find((x) => x[0] === id);
  const e = (einst(form).texte || {})[id] || {};
  if (e.aus) return null;
  const roh = e.text != null && String(e.text).trim() !== "" ? String(e.text) : (std ? std[2] : "");
  return esc(roh.replace(/\{(nr|datum|name|kunde)\}/g, (m, k) => ({ ...platz, ...werte })[k] ?? "")).replace(/\n/g, "<br>").replace(/ {2,}/g, (x) => "&nbsp;".repeat(x.length));
}

// Ursprungserklärung mit Ort, Datum und Sachbearbeiter, wie auf der
// Gewatec-Rechnung; seit 1.935.5 auch auf Lieferschein und Auftrags-
// bestätigung (Patrick 27. November 2026: „bring diesen überall“)
const absatz = (h, rand) => (h ? "<p style='margin:" + rand + "pt 0 0'>" + h + "</p>" : "");
const ursprung = (form, datum, name) => absatz(text(form, "ursprung"), 12) + absatz(text(form, "ort", { datum: datumText(datum), name }), 11);
const gruss = (form, x, name, oben = 30) => { const g = text(form, "gruss"); return g == null ? "" : "<div class='gruss' style='margin:" + oben + "pt 0 0 " + x + "pt'>" + g + "<br><br>" + esc(name) + "</div>"; };

// Werkstoff, Werkstoffnummer usw. eines Artikels
function artikelInfo(d, a, x) {
  const ad = (a && a.daten) || {};
  const ix = x ? posIdx(d, x) : (a && a.idx) || "";
  const roh = ad.rohmaterial_id && d.artikelMap.get(ad.rohmaterial_id);
  const rd = (roh && roh.daten) || {};
  const werkstoff = (roh && roh.bezeichnung) || ad.material || "";
  const wid = (q) => (/\b(1\.\d{4}|CW\d{3}[A-Z])\b/.exec(q || "") || [])[1] || "";
  // Werkstoff-Nr. und Zolltarif stehen bei den aus dem Gewatec übernommenen Artikeln im Stamm
  // (Rohmaterial daten.werkstoff bzw. gewatec.IdentNr, Artikel gewatec.Zolltarifnummer), nicht im Text;
  // ohne sie fehlten „Werkst. Nr.“ und „Zolltarif-Nr.“ auf Rechnung und Lieferschein (Testdurchlauf 13. Dezember 2026)
  return {
    ad, ix, werkstoff, wnr: rd.werkstoff || (rd.gewatec || {}).IdentNr || wid(werkstoff) || wid(a && a.bezeichnung),
    titel: a ? (a.bezeichnung || artikelIdxText(a, ix)) : (x && x.text) || "",
    zeichnung: a && (a.zeichnung || ix) ? (a.zeichnung || "") + " / Index: " + (ix || "--") : "",
    ident: identNr(a), code: a ? a.nr : "", zoll: ad.zolltarif || (ad.gewatec || {}).Zolltarifnummer || "",
  };
}
const peZahl = (x) => String(posPe(x));
const bedText = (d, id) => (d.bedingungen.find((x) => x.id === id) || {}).text || "";

// Abruf einer Lieferschein-Position wie im Gewatec („Abruf: 4501038383 Pos.10 v. 28.07.26“): die
// Bemerkung der beim Lieferschein gewählten Fälligkeit der Auftragsposition. Sonst der Positionstext,
// aber nicht, wenn er nur die Artikelbezeichnung wiederholt (vorher stand dort „Abruf: Getriebedeckel …“,
// Testdurchlauf 13. Dezember 2026)
function abrufText(d, lp, a) {
  if (!lp) return "";
  const ld = lp.daten || {};
  const ap = auftragsPosVon(d, lp);
  const f = ld.faelligkeit;
  const abr = ap && f && (((ap.daten || {}).abrufe || [])[f.i]);
  if (abr && String(abr.bemerkung || "").trim()) return String(abr.bemerkung).trim();
  const t = String(lp.text || "").trim();
  return t && !(a && (t === a.bezeichnung || t === artikelIdxText(a, ld.idx))) && !(ap && t === String(ap.text || "").trim() && a) ? t : "";
}
// Bestelldatum des Kunden: bei einigen aus dem Gewatec übernommenen Aufträgen fehlt es im Kopf, steht aber
// in der Position (gewatec.BestellDatum); im Gewatec-Druck stand es (Testdurchlauf 13. Dezember 2026)
const gwBestellDatum = (ap) => String((((ap && ap.daten) || {}).gewatec || {}).BestellDatum || "").slice(0, 10);
// „2026006640-1“: Beleg-Nr. mit Positionsnummer wie im Gewatec
const nrPos = (b, pos) => esc(b.nr) + (pos != null && pos !== "" ? "-" + esc(String(Number(pos) || pos)) : "");

// Liefer-, Versand- und Zahlungsbedingung: zuerst vom Beleg selbst, sonst
// vom Beleg, aus dem er entstand (Lieferschein → Auftrag, Rechnung →
// Lieferschein → Auftrag), sonst vom Kunden. Aus dem Gewatec übernommene
// Belege haben diese Felder oft leer (Patrick 27. November 2026: „hier fehlen
// die Versandbedingungen etc.“).
function bedingungen(d, b) {
  const kette = [];
  let x = b;
  for (let i = 0; x && i < 4; i++) { kette.push(x.daten || {}); x = x.bezug_id && d.belegMap.get(x.bezug_id); }
  const pd = ((d.partnerMap.get(b.partner_id) || {}).daten) || {};
  kette.push(pd);
  const erst = (k) => { for (const z of kette) if (z[k]) return z[k]; return ""; };
  return { liefer: bedText(d, erst("liefer")), zahlung: bedText(d, erst("zahlung")), versand: erst("versand") };
}

// Partner: Anschrift, Telefon, Fax, Ansprechpartner
function partnerInfo(d, b, anschrift) {
  const p = d.partnerMap.get(b.partner_id) || {};
  const pd = p.daten || {};
  const kontakt = (pd.kontakte || [])[0] || {};
  // Fax: bei aus dem Gewatec übernommenen Kunden steht er oft nur in der Notiz („Fax: 0041 …“)
  const faxNotiz = (/Fax:?\s*(\+?[\d][\d ]{6,}\d)/i.exec(pd.notiz || "") || [])[1] || "";
  return { p, pd, an: anschrift || hauptAdresse(p), tel: pd.telefon || kontakt.telefon || "", fax: pd.fax || faxNotiz, kontakt };
}

// Welche Abrufe einer Auftragsposition erledigt sind: im Gewatec abgehakt oder ganz geliefert
// (gleiche Rechnung wie die Haken im Auftragsfenster, abrufVerteilung)
function abrufErledigt(d, x) {
  const abr = (x.daten || {}).abrufe || [];
  if (!abr.length) return null;
  let da = [];
  try { da = abrufVerteilung(d, x); } catch { da = []; }
  return abr.map((r, i) => !!(r && r.erledigt) || (zahl(r && r.menge) > 0 && (da[i] || 0) >= zahl(r.menge)));
}

// Lieferplan einer Position (Abrufe oder der eine Termin)
// erledigt: Liste je Abruf (gleiche Reihenfolge wie daten.abrufe), true = erledigt bzw. ganz geliefert.
// Diese Abrufe fallen weg (AB, Patrick 13. Dezember 2026: „erledigte positionen in den lieferplänen
// sollen auf der ab nicht gedruckt werden“); sind alle erledigt, entfällt der Lieferplan ganz.
function lieferplan(x, { datum, fettZeilen, erledigt } = {}) {
  const xd = x.daten || {};
  const ein = esc(x.einheit || "Stk");
  // Feste Fälligkeiten ohne Menge („0 Stk“) gehören nicht aufs Papier (Patrick 17. Dezember 2026:
  // „was soll der eintrag KW-99122“, eine halb erfasste Zeile mit Datum 0027-04-15)
  const alle = (xd.abrufe || []).map((r, i) => ({ r, i })).filter(({ r }) => r && (r.abruf || zahl(r.menge) > 0));
  const abrufe = (erledigt ? alle.filter(({ i }) => !erledigt[i]) : alle).map(({ r }) => r);
  if (erledigt && alle.length && !abrufe.length) return "";
  const zeilen = abrufe.length
    ? abrufe.map((r) => [r.abruf ? "auf Abruf" : datum && r.termin ? datumText(r.termin) : r.kw && !/^\s*-/.test(String(r.kw)) ? "KW " + r.kw : r.termin ? "KW " + kwText(r.termin) : "auf Abruf", r.menge, r.bemerkung || ""])
    : [[datum && x.termin ? datumText(x.termin) : terminText(x) || "auf Abruf", x.menge, xd.lp_bemerkung || ""]];
  return "<div class='lpt' style='margin-top:9pt'>LIEFERPLAN:</div>"
    + "<table class='lp' style='margin:6pt 0 4pt'>" + colgroup([90, 51, 12, 200])
    + "<tr><th>Termin(e)</th><th class='r'>" + (datum ? "MENGE" : "Menge") + "</th><th></th><th>" + (datum ? "BEMERKUNG" : "Bemerkung") + "</th></tr>"
    + zeilen.map(([t, m, bem]) => "<tr" + (fettZeilen ? " class='b'" : "") + "><td>" + esc(t) + "</td><td class='r nw'>" + mengeText(m) + " " + ein + "</td><td></td><td>" + esc(bem) + "</td></tr>").join("")
    + "</table>";
}

// =================================================================
//  RECHNUNG (auch Gutschrift und Proforma)
// =================================================================
const SP_RE = [18, 58, 5, 207, 40, 6, 57, 90];
export const reDrucken = sicher(reDruckenBlatt);
// Mehrere Rechnungen als fertige Formular-HTML (seit 1.1203.0, Liste nach dem Erstellen
// aus Lieferscheinen): gleiches Blatt wie „Drucken“ im Beleg, aber ohne Vorschau und
// Pool-Drucker, damit alle zusammen über das Druckfenster des Browsers gehen
export async function rechnungenHtml(d, belege) {
  try { await formularEinstellungenLaden(); } catch (e) { /* Standardtexte */ }
  return belege.map((b) => {
    fangen = {};
    try { reDruckenBlatt(d, b); return { html: fangen.html, titel: fangen.titel || b.nr }; }
    finally { fangen = null; }
  });
}
function reDruckenBlatt(d, b) {
  const bd = b.daten || {};
  const t = BELEGTYP[b.typ] || BELEGTYP.rechnung;
  const { p, an } = partnerInfo(d, b, bd.anschrift || bd.rechnung_an);
  const sb = sachbearbeiter();
  platz = { nr: b.nr, datum: datumText(b.datum), name: sb.name, kunde: (d.partnerMap.get(b.partner_id) || {}).name || "" };
  const pos = d.posJe.get(b.id) || [];
  const s = belegSumme(d, b);
  const lsGesehen = new Set();
  let ersterLs = null;
  const bloecke = pos.map((x, i) => {
    const a = d.artikelMap.get(x.artikel_id);
    const ai = artikelInfo(d, a, x);
    const lp = x.bezug_id && d.posMap.get(x.bezug_id);
    const ls = lp && d.belegMap.get(lp.beleg_id);
    const ap = lp && auftragsPosVon(d, lp);
    const ab = ap && d.belegMap.get(ap.beleg_id);
    const abd = (ab && ab.daten) || {};
    const lsd = (ls && ls.daten) || {};
    if (ls && !ersterLs) ersterLs = ls;
    const ihre = abd.ihre_nr || lsd.ihre_nr || (!ls && bd.ihre_nr);
    const ihreDat = abd.ihre_datum || lsd.ihre_datum || gwBestellDatum(ap);
    const bem = lp ? abrufText(d, lp, a) || (x.text && a && x.text !== lp.text && x.text !== a.bezeichnung ? x.text : "")
      : (x.text && a && x.text !== a.bezeichnung ? x.text : "");
    const neuLs = ls && !lsGesehen.has(ls.id);
    if (ls) lsGesehen.add(ls.id);
    const verp = neuLs ? n(lsd.verp_kosten) : 0;
    const porto = neuLs ? n(lsd.porto) : 0;
    const neben = (l, w) => "<tr><td></td><td colspan='6' style='padding:2pt 0 0 15pt'>" + det([[l, " ", ""]], 137, 18) + "</td><td class='r'>" + chf(w) + "</td></tr>";
    return "<table class='sp pos" + (i ? " strich" : "") + "'>" + colgroup(SP_RE)
      + "<tr><td style='padding:3pt 0 0 3pt'>" + (i + 1) + ".0</td><td colspan='7' style='padding:3pt 0 0 15pt'>"
      + (ihre ? "Ihre Bestellung " + esc(ihre) + (ihreDat ? " v. " + datumText(ihreDat) : "") + (abd.zeichen ? "  " + esc(abd.zeichen) : "") + "<br>" : "")
      + (bem ? "Bemerkung:<span style='display:inline-block;width:12pt'></span>" + esc(bem) + "<br>" : "")
      + (ab || ls ? "<b>" + [ab ? "Unsere AB " + nrPos(ab, ap.pos) : "", ls ? "Lieferschein " + nrPos(ls, lp.pos) + " vom " + datumText(lsLieferdatum(ls)) : ""].filter(Boolean).join(" / ") + "</b>" : "")
      + "</td></tr>"
      + "<tr><td></td><td class='r b nw' style='padding-top:8pt'>" + mengeText(x.menge) + " " + esc(x.einheit || "Stk") + "</td><td></td>"
      + "<td style='padding-top:8pt'>" + esc(ai.titel) + "</td><td class='r nw' style='padding-top:8pt'>" + chf(x.preis).replace(".", ",") + "</td><td></td>"
      + "<td style='padding:8pt 0 0 2pt'>" + peZahl(x) + "</td><td class='r' style='padding-top:8pt'>" + chf(posBetrag(x)) + "</td></tr>"
      + "<tr><td colspan='2'></td><td></td><td colspan='5' style='padding:2pt 0 0'>"
      + det([["Zeichnung", ai.zeichnung], ["Ident-Nr.", ai.ident], ["Artikel-Code", ai.code], ["Material", ai.werkstoff], ["Werkst. Nr.", ai.wnr],
        // ohne Charge wie im Gewatec (Patrick 13. Dezember 2026: „ja“, Charge auf der Rechnung weg)
        ["Zolltarif-Nr.", ai.zoll]])
      + "</td></tr>"
      + (verp ? neben("Verpackung", verp) : "") + (porto ? neben("Porto", porto) : "")
      + "<tr><td colspan='8' style='height:4pt'></td></tr></table>";
  }).join("");
  const sz = (l, w, fett) => "<tr" + (fett ? " class='b'" : "") + "><td class='r'>" + l + "</td><td style='width:14pt;text-align:center'>:</td><td class='r' style='width:80pt'>" + w + "</td></tr>";
  const satz = (Number(s.satz) || 0).toFixed(2);
  const lsd = (ersterLs && ersterLs.daten) || {};
  const liefAdr = adresseText(lsd.anschrift || an).split("\n");
  const summen = "<div class='linie' style='margin-top:2pt'></div><div class='gruss'>"
    + "<table style='margin:4pt 0 0 auto;width:270pt'>"
    + (s.neben ? sz("Summe Porto u. Verpackung", chf(s.neben)) : "")
    + sz("gesamt netto", chf(s.netto)) + sz("zzgl. " + satz + " %  MwSt", chf(s.steuer))
    + "<tr><td colspan='3' style='padding-top:3pt'><div style='border-top:.6pt solid #000;border-bottom:.6pt solid #000;height:2pt'></div></td></tr>"
    + sz("Rechnungsbetrag in  CHF", chf(s.brutto), true) + "</table>"
    + "<div style='margin-top:8pt'>" + det([
      ["Lieferadresse", [liefAdr[0], liefAdr[1]].filter(Boolean).join(", ") + (liefAdr.length > 2 ? ",\n" + liefAdr.slice(2).join(", ") : ""), ""],
      ["Lieferbedingung", bedingungen(d, ersterLs || b).liefer], ["Versandbedingung", bedingungen(d, ersterLs || b).versand], ["Zahlungsbedingung", bedText(d, bd.zahlung) || bedingungen(d, b).zahlung],
    ].map((z) => z && [z[0], z[1]]), 144, 18).replace(/class='w'>([^<]*)\n/g, "class='w' style='white-space:pre-line'>$1\n") + "</div>"
    + (bd.text ? "<p style='white-space:pre-line;margin:8pt 0 0'>" + esc(bd.text) + "</p>" : "")
    + ursprung("re", b.datum, sb.name)
    + absatz(text("re", "firma"), 13) + "</div>";
  const spalten = "<table class='sp'>" + colgroup(SP_RE) + "<tr><th>POS</th><th style='padding-left:11pt'>MENGE</th><th></th><th style='padding-left:16pt'>BENENNUNG</th>"
    + "<th class='nw'>E-PREIS</th><th></th><th>PRO</th><th class='r'>BETRAG (CHF)</th></tr></table><div class='linie' style='margin-top:3pt'></div>";
  return blattOeffnen({
    titel: t.name + " " + b.nr,
    kopf: {
      titel: t.name, codes: schalter("re", "codes") ? [b.nr, p.nr] : null, codeX: 96, oben: 34, hoehe: 156, kl: 84, kc: 13,
      links: [[t.name + " Nr", b.nr, "wert"], ["Datum", datumText(b.datum)], ["Sachbearbeiter", sb.name], ["Telefon", sb.tel], ["Telefax", sb.fax],
        ["E-Mail", sb.mail], ["Unsere UID Nr.", UID, true], ["", "Knd. Nr:  " + (p.nr || "")]],
      adresse: adresseText(an), adrOben: 41,
    },
    spalten, inhalt: bloecke + summen, fuss: schalter("re", "bank") ? BANK : "", fussHoehe: schalter("re", "bank") ? 26 : 0, form: "re", vor: vorText(bd),
  });
}

// =================================================================
//  LIEFERSCHEIN
// =================================================================
const SP_LS = [18, 58, 5, 288, 112];
export const lsDrucken = sicher(lsDruckenBlatt);
// Lieferschein mit Beilagen (Zertifikate, Prüfberichte), seit 1.974.0:
// extra() liefert die Seiten der Beilagen als Bilder, sie kommen hinter den Lieferschein
export const lsDruckenMit = (d, b, extra) => sicher(lsDruckenBlatt, extra)(d, b);
function lsDruckenBlatt(d, b) {
  const bd = b.daten || {};
  const { p, an, tel, fax } = partnerInfo(d, b, bd.anschrift || bd.rechnung_an);
  const sb = sachbearbeiter();
  platz = { nr: b.nr, datum: datumText(lsLieferdatum(b)), name: sb.name, kunde: (d.partnerMap.get(b.partner_id) || {}).name || "" };
  const pos = d.posJe.get(b.id) || [];
  // Bis zu diesem Lieferschein geliefert: frühere Lieferscheine derselben Auftragsposition und dieser
  const vorher = (lb) => lb.id === b.id || String(lb.datum || "") < String(b.datum || "")
    || (String(lb.datum || "") === String(b.datum || "") && String(lb.nr || "") <= String(b.nr || ""));
  let netto = 0;
  // Ohne Endverpackung steht die Verpackungsinfo der Positionen bei „Verpackung :“ statt in der Position
  // (Patrick 16. Dezember 2026: „wenn keine endverpackung angegeben ist, soll die andere verpackungsinformation
  // nicht in der position abgedruckt werden, sondern dort wo sonst endverpackung gedruckt wird“)
  const endVerp = String(bd.endverpackung || "").trim();
  const verpInfos = [...new Set(pos.map((x) => String((x.daten || {}).verpackungsinfo || "").trim()).filter(Boolean))];
  const bloecke = pos.map((x, i) => {
    const a = d.artikelMap.get(x.artikel_id);
    const ai = artikelInfo(d, a, x);
    const ap = auftragsPosVon(d, x);
    const ab = ap && d.belegMap.get(ap.beleg_id);
    const abd = (ab && ab.daten) || {};
    const gesamt = ap ? n(ap.menge) : 0;
    const gel = ap ? lsPositionenZu(d, ap.id)
      .filter((y) => { const lb = d.belegMap.get(y.beleg_id); return lb && lb.status !== "storniert" && vorher(lb); })
      .reduce((s2, y) => s2 + n(y.menge), 0)
      // dazu die Lieferungen aus dem Gewatec bis zu diesem Datum: sonst zeigte der erste Lieferschein
      // nach dem Wechsel bei laufenden Rahmenaufträgen nur seine eigene Menge (Testdurchlauf 13. Dezember 2026)
      + gwLieferungen(d, ap, lsPositionenZu(d, ap.id)).filter((g) => String(g.datum || "") <= String(b.datum || "")).reduce((s2, g) => s2 + n(g.menge), 0) : n(x.menge);
    const kg = ai.ad.gewicht ? n(ai.ad.gewicht) * n(x.menge) : 0;
    netto += kg;
    const ein = esc(x.einheit || "Stk");
    const ihreNr = abd.ihre_nr || bd.ihre_nr;
    const ihreDat = abd.ihre_datum || bd.ihre_datum || gwBestellDatum(ap);
    const zeichen = abd.zeichen || bd.zeichen;
    const mz = (l, w) => "<tr class='b'><td style='width:140pt'>" + l + "</td><td style='width:10pt'>:</td><td class='r' style='width:56pt'>" + mengeText(w) + "</td><td style='padding-left:4pt'>" + ein + "</td></tr>";
    return "<table class='sp pos" + (i ? " strich" : "") + "'>" + colgroup(SP_LS)
      + "<tr><td colspan='5' style='padding:4pt 0 0 6pt' class='b'>" + (i + 1) + ".00</td></tr>"
      + "<tr><td colspan='5' style='padding:3pt 0 0 3pt'>"
      + (ab ? "Auftragsbestätigung: " + nrPos(ab, ap.pos) + " vom " + datumText(ab.datum) + "<br>" : "")
      + (ihreNr ? "Ihre Bestellung " + esc(ihreNr) + (ihreDat ? " vom " + datumText(ihreDat) : "") + (abrufText(d, x, a) ? " Abruf: " + esc(abrufText(d, x, a)) : "")
        + (zeichen ? " Zeichen: " + esc(zeichen) : "") : "") + "</td></tr>"
      + "<tr><td></td><td class='r b nw' style='padding-top:15pt'>" + mengeText(x.menge) + " " + ein + "</td><td></td>"
      + "<td class='b' style='padding-top:15pt'>" + esc(ai.titel) + "</td><td style='padding-top:15pt'>" + (kg ? kg.toFixed(2).replace(".", ",") + " kg" : "") + "</td></tr>"
      + "<tr><td colspan='2'></td><td></td><td colspan='2' style='padding-top:3pt'>"
      + det([["Werkstoff", ai.werkstoff], ["Werkst. ID", ai.wnr], ["Zeichnung", ai.zeichnung], ["Ident - Nr.", ai.ident], ["Artikel-Code", ai.code],
        ["Zolltarif-Nr.", ai.zoll], x.daten && x.daten.charge ? ["Charge", x.daten.charge] : null,
        // Schmelze-Nr. nur, wenn eingetragen (Wunsch Patrick 1. Dezember 2026)
        x.daten && x.daten.schmelze ? ["Schmelze-Nr.", x.daten.schmelze] : null,
        // Verpackungsinfo unter der Schmelze, nur wenn eingetragen (Wunsch Patrick 9. Dezember 2026)
        endVerp && x.daten && x.daten.verpackungsinfo ? ["Verpackungsinfo", x.daten.verpackungsinfo] : null], 61, 17)
      + "<table style='margin:6pt 0 4pt -1pt'>" + (ap ? mz("Gesamtmenge", gesamt) : "") + mz("Gelieferte Menge", gel) + "</table>"
      + "</td></tr></table>";
  }).join("");
  const bed = bedingungen(d, b);
  const gw = bd.gewatec || {};
  // Aus dem Gewatec übernommen: Gewicht und Summen stehen im Rohsatz
  if (!netto) netto = n(bd.gewicht) || n(gw.GewichtNetto);
  const brutto = n(bd.gewicht_brutto) || (n(gw.GewichtBrutto) !== netto ? n(gw.GewichtBrutto) : 0);
  const verpK = n(bd.verp_kosten) || n(gw.SummeVerpackung);
  const portoK = n(bd.porto) || n(gw.SummePorto);
  const gewicht = [brutto ? brutto.toFixed(1) + " kg brutto" : "", netto ? netto.toFixed(1) + " kg netto" : ""].filter(Boolean).join(" / ");
  const schluss = "<div class='linie' style='margin-top:2pt;padding-top:3pt'></div>"
    // Bei „Verpackung :“ steht nur die Endverpackung (Patrick 9. Dezember 2026); die interne Verpackungsvorschrift
    // nie, auch nicht als Ersatz (Patrick 16. Dezember 2026: „darf auf dem lieferschein nicht abgedruckt werden“)
    + det([["Verpackung", endVerp || verpInfos.join(" / ") || " "], ["Verpackungskosten", verpK ? "CHF    " + chf(verpK) : " "],
      ["Porto", portoK ? "CHF    " + chf(portoK) : " "], ["Gesamtgewicht", gewicht || " "],
      ["Versandbedingung", bed.versand || " "], ["Lieferbedingung", bed.liefer || " "]], 142, 17)
    + ursprung("ls", b.datum, sb.name)
    + (bd.text ? "<p style='white-space:pre-line;margin:8pt 0 0'>" + esc(bd.text) + "</p>" : "");
  const quittung = text("ls", "quittung");
  // „Ware erhalten / Datum / Unterschrift“ nur auf der letzten Seite (Patrick 9. Dezember 2026);
  // Klasse „letzte“: formularSeiten.js setzt sie nur dort unten hin, im Druckfenster folgt sie dem Inhalt
  const unten = quittung == null ? "" : "<div class='unten letzte'><table>" + colgroup([105, 162, 162])
    + "<tr><td>" + quittung + "</td><td>____________________________</td><td>____________________________</td></tr>"
    + "<tr><td></td><td>Datum:</td><td>Unterschrift:</td></tr></table></div>";
  const spalten = "<div class='linie'></div><table class='sp' style='margin:3pt 0'>" + colgroup(SP_LS) + "<tr><th style='padding-left:3pt'>POS</th><th style='padding-left:14pt'>MENGE</th><th></th>"
    + "<th>BENENNUNG</th><th>NETTO</th></tr></table><div class='linie'></div>";
  // Kopf seit 1.1276.1 rund 1 cm (28 pt) höher, näher am Briefkopf (Patrick 16. Dezember 2026:
  // „ca. 1cm weiter oben anfangen, damit wir etwas näher beim briefkopf sind“); vorher oben 77, Höhe 222, Einleitung 204
  return blattOeffnen({
    titel: "Lieferschein " + b.nr,
    kopf: {
      titel: "Lieferschein", codes: schalter("ls", "codes") ? [b.nr, p.nr] : null, codeX: 105, oben: 49, hoehe: 194, kl: 97, kc: 12,
      links: [["Lieferschein-Nr.", b.nr, "wert"], ["Datum", datumText(lsLieferdatum(b))], ["Sachbearbeiter", sb.name], ["Telefon", sb.tel], ["Telefax", sb.fax], ["E-Mail", sb.mail]],
      adresse: adresseText(an), rechtsOben: 82, rl: 85, rc: 11,
      rechts: [["Kundennummer", p.nr], ["Telefon", tel], ["Telefax", fax]],
      nach: { y: 176, html: text("ls", "intro") || "" },
    },
    spalten, inhalt: bloecke + schluss, fuss: unten, fussHoehe: quittung == null ? 0 : 30, form: "ls", vor: vorText(bd),
  });
}

// =================================================================
//  AUFTRAGSBESTÄTIGUNG
// =================================================================
const SP_AB = [18, 58, 5, 217, 36, 57, 90];
export const abDrucken = sicher(abDruckenBlatt);
// AB als fertige Formular-HTML ohne Druck (seit 1.1217.0, abMail.js: Bestellung anhängen, PDF + Mail)
export async function abHtml(d, b) {
  try { await formularEinstellungenLaden(); } catch (e) { /* Standardtexte */ }
  fangen = {};
  try { abDruckenBlatt(d, b); return { html: fangen.html, titel: fangen.titel || ("Auftragsbestätigung " + b.nr), form: fangen.form || "ab" }; }
  finally { fangen = null; }
}
function abDruckenBlatt(d, b) {
  const bd = b.daten || {};
  const { p, an, tel, fax, kontakt } = partnerInfo(d, b, bd.rechnung_an);
  const liefer = bd.anschrift || null;
  const sb = sachbearbeiter();
  platz = { nr: b.nr, datum: datumText(b.datum), name: sb.name, kunde: (d.partnerMap.get(b.partner_id) || {}).name || "" };
  const pos = d.posJe.get(b.id) || [];
  const s = belegSumme(d, b);
  const bloecke = pos.map((x, i) => {
    const a = d.artikelMap.get(x.artikel_id);
    const ai = artikelInfo(d, a, x);
    return "<table class='sp pos" + (i ? " strich" : "") + "'>" + colgroup(SP_AB)
      + "<tr><td class='b' style='padding-top:5pt'>" + (i + 1) + ".0</td><td colspan='2'></td><td colspan='4' class='b' style='padding-top:5pt'>"
      + (bd.ihre_nr ? "Ihre Bestellung " + esc(bd.ihre_nr) + ((bd.ihre_datum || gwBestellDatum(x)) ? " vom " + datumText(bd.ihre_datum || gwBestellDatum(x)) : "") : "") + "</td></tr>"
      + "<tr><td></td><td class='r nw' style='padding-top:6pt'>" + mengeText(x.menge) + " " + esc(x.einheit || "Stk") + "</td><td></td>"
      + "<td style='padding-top:6pt'>" + esc(ai.titel) + "</td><td class='nw' style='padding-top:6pt'>" + chf(x.preis).replace(".", ",") + "</td>"
      + "<td style='padding:6pt 0 0 4pt'>" + peZahl(x) + "</td><td class='r' style='padding-top:6pt'>" + chf(posBetrag(x)) + "</td></tr>"
      + "<tr><td colspan='2'></td><td></td><td colspan='4' style='padding-top:6pt'>"
      + det([["Werkstoff", ai.werkstoff], ["Werkst. ID", ai.wnr], ["Zeichnung", ai.zeichnung], ["Ident-Nr.", ai.ident], ["Artikel-Code", ai.code],
        // Bemerkung nur, wenn sie nicht bloss die Artikelbezeichnung wiederholt (Testdurchlauf 13. Dezember 2026)
        ["Zolltarif-Nr.", ai.zoll], x.text && a && x.text !== a.bezeichnung && x.text !== ai.titel ? ["Bemerkung", x.text] : null], 62, 16)
      + lieferplan(x, { erledigt: abrufErledigt(d, x) }) + "</td></tr>"
      // Unterpositionen (z. B. einmalige Werkzeugkosten) wie im Gewatec als 1.1, 1.2 …
      + unterpos(x).map((u, k) => "<tr><td style='padding-top:6pt'>" + (i + 1) + "." + (k + 1) + "</td><td class='r nw' style='padding-top:6pt'>"
        + (u.art === "einheit" ? "" : mengeText(u.menge ?? 1) + " Stk") + "</td><td></td><td style='padding-top:6pt'>" + esc(u.text || "Unterposition")
        + " <i>(" + (u.art === "einheit" ? "pro gelieferte Einheit" : "einmalig") + ")</i></td><td class='nw' style='padding-top:6pt'>"
        + (u.preis != null && u.preis !== "" ? chf(u.preis).replace(".", ",") : "") + "</td><td style='padding:6pt 0 0 4pt'>" + peZahl({ daten: { pe: u.pe } })
        + "</td><td class='r' style='padding-top:6pt'>" + chf(upBetrag(u, x.menge)) + "</td></tr>").join("")
      + "</table>";
  }).join("");
  const schluss = "<div class='linie' style='margin-top:2pt'></div>"
    + "<table style='margin:4pt 0 0 auto' class='b'><tr><td>Netto-Warenwert in CHF :</td><td class='r' style='width:90pt'>" + chf(s.netto) + "</td></tr></table>"
    + "<div style='margin-top:12pt'>" + det([
      liefer ? ["Versandanschrift", "<span class='adr'>" + esc(adresseText(liefer)) + "</span>", "html"] : null,
      ["Versandbedingung", bedingungen(d, b).versand], ["Lieferbedingung", bedingungen(d, b).liefer], ["Zahlungsbedingung", bedingungen(d, b).zahlung]], 143, 16) + "</div>"
    + (bd.text ? "<p style='white-space:pre-line;margin:8pt 0 0'>" + esc(bd.text) + "</p>" : "")
    + ursprung("ab", b.datum, sb.name)
    + gruss("ab", 320, sb.name, 30);
  const spalten = "<div class='linie'></div><table class='sp' style='margin:3pt 0'>" + colgroup(SP_AB)
    + "<tr><th>POS</th><th style='padding-left:11pt'>MENGE</th><th></th><th style='padding-left:-3pt'>Bezeichnung</th><th>PREIS</th><th>PRO</th><th class='r'>BETRAG(CHF)</th></tr></table><div class='linie'></div>";
  return blattOeffnen({
    titel: "Auftragsbestätigung " + b.nr,
    kopf: {
      titel: "Auftragsbestätigung", oben: 75, hoehe: 228, kl: 88, kc: 12,
      links: [["Bestätigungs-Nr.", b.nr, "wert"], ["Datum", datumText(b.datum)], ["Sachbearbeiter", sb.name], ["Telefon", sb.tel], ["Telefax", sb.fax], ["E-Mail", sb.mail]],
      adresse: adresseText(an), rechtsX: 297, rechtsOben: 65, rl: 85, rc: 11,
      rechts: [["Ihr Zeichen", bd.zeichen || kontakt.name || ""], ["Kundennummer", p.nr], ["Telefon", tel], ["Telefax", fax]],
      rechtsCodes: schalter("ab", "codes") ? [b.nr, p.nr] : null,
    },
    spalten, inhalt: bloecke + schluss, form: "ab", vor: vorText(bd),
  });
}

// =================================================================
//  BESTELLUNG (vier Arten wie im Gewatec, von Patrick bestätigt
//  27. November 2026)
// =================================================================
export const BESTELLARTEN = [
  ["rohmaterial", "Bestellung Rohmaterial"],
  ["za", "Bestellung Zusatzarbeit extern"],
  ["auftrag_ls", "Auftrag / Lieferschein an Lieferant"],
  ["ls_bestellung", "Lieferschein zu Bestellung"],
];
export function bestellart(d, b) {
  const a = (b.daten || {}).bestellart;
  if (a) return a;
  const erste = (d.posJe.get(b.id) || []).map((x) => d.artikelMap.get(x.artikel_id)).find(Boolean);
  return erste && erste.art === "rohmaterial" ? "rohmaterial" : "za";
}
const SP_BE = [18, 58, 5, 207, 40, 6, 57, 90];
const kgText = (kg) => (Math.round(kg * 10) / 10).toFixed(1).replace(".", ",") + " kg";
// „MECHAEXT012 Trowalisieren“ → „Trowalisieren“ (Code vorne weg, sonst der ganze Text)
function agOhneCode(text, code) {
  const t = String(text || "").trim();
  if (code && t.toUpperCase().startsWith(String(code).toUpperCase())) return t.slice(String(code).length).trim();
  const m = /^([A-ZÄÖÜ0-9_.\-]{3,})\s+(.+)$/.exec(t);
  return m && /\d/.test(m[1]) ? m[2] : t;
}
export const beDrucken = sicher(beDruckenBlatt);
// Bestellung als fertige Formular-HTML ohne Druck (seit 1.1226.0, bestellMail.js: PDF + Mail)
export async function beHtml(d, b) {
  try { await formularEinstellungenLaden(); } catch (e) { /* Standardtexte */ }
  fangen = {};
  try { beDruckenBlatt(d, b); return { html: fangen.html, titel: fangen.titel || ("Bestellung " + b.nr), form: fangen.form || "be" }; }
  finally { fangen = null; }
}
function beDruckenBlatt(d, b) {
  const bd = b.daten || {};
  const art = bestellart(d, b);
  const mitPreis = art === "rohmaterial" || art === "za";
  const { an, tel, fax } = partnerInfo(d, b, bd.anschrift);
  const sb = sachbearbeiter();
  platz = { nr: b.nr, datum: datumText(b.datum), name: sb.name, kunde: (d.partnerMap.get(b.partner_id) || {}).name || "" };
  const pos = d.posJe.get(b.id) || [];
  const posKg = (x) => {
    const eigen = (x.daten || {}).netto_kg;
    if (eigen != null && eigen !== "" && Number.isFinite(Number(eigen))) return Number(eigen);
    return (Number((((d.artikelMap.get(x.artikel_id) || {}).daten) || {}).gewicht) || 0) * zahl(x.menge);
  };
  const s = belegSumme(d, b);
  const heute = datumText(heuteLokal());
  const bloecke = pos.map((x, i) => {
    const a = d.artikelMap.get(x.artikel_id);
    const ai = artikelInfo(d, a, x);
    const xd = x.daten || {};
    // ZA extern (seit 1.1185.0, Patrick 11. Dezember 2026): der Name des Arbeitsgangs (z. B. MECHAEXT012) wird
    // nicht gedruckt, die Beschreibung (z. B. Trowalisieren) steht unter Bearbeitungsvorschrift. Ältere
    // Positionen haben „Code Beschreibung“ im Positionstext: dann ohne den Code.
    const fl = !!(xd.fremdleistung || bd.fremdleistung);
    const vorschrift = xd.vorschrift || bd.vorschrift || (fl ? agOhneCode(x.text, xd.ag_code || bd.ag_code) : "");
    const zusatz = [((a && a.daten) || {}).text, x.text && a && !fl ? x.text : ""].filter(Boolean).join("\n");
    // Nettogewicht: von Hand überschrieben (daten.netto_kg, ZA extern seit 1.1274.0), sonst Teilegewicht × Menge
    const kg = art !== "rohmaterial" ? posKg(x) : 0;
    const pt = "padding-top:6pt";
    const preisZellen = mitPreis
      ? "<td class='r nw' style='" + pt + "'>" + chf(x.preis).replace(".", ",") + "</td><td></td><td style='" + pt + ";padding-left:12pt'>" + peZahl(x)
        + "</td><td class='r' style='" + pt + "'>" + chf(posBetrag(x)) + "</td>"
      : "<td></td><td></td><td></td><td></td>";
    // Rohmaterial (seit 1.1201.0, Patrick 12. Dezember 2026: „für rohmaterial brauche ich auf der zweiten zeile
    // die werkst. nr und nicht nocheinmal die bezeichnung“): der Artikeltext beginnt meist mit der Bezeichnung,
    // diese Zeile fällt weg; direkt unter der Bezeichnung steht die Werkstoff-Nr. aus dem Rohmaterial-Artikel
    // (daten.werkstoff bzw. Ident-Nr. aus dem Gewatec), sonst wie bisher aus Bezeichnung oder Material.
    const rohAd = (a && a.daten) || {};
    const rohWnr = String(rohAd.werkstoff || rohAd.wkst_nr || (rohAd.gewatec || {}).IdentNr || ai.wnr || "").trim();
    const gleich = (z) => String(z || "").trim().replace(/\s+/g, " ").toLowerCase();
    const rohZusatz = zusatz.split("\n").filter((z) => z.trim() && gleich(z) !== gleich(ai.titel) && gleich(z) !== gleich(rohWnr)).join("\n");
    const angaben = art === "rohmaterial"
      ? (rohWnr ? "<div data-be-wnr>" + esc(rohWnr) + "</div>" : "")
        + (rohZusatz ? "<div style='white-space:pre-line'>" + esc(rohZusatz) + "</div>" : "")
        + det([["Ausführung", xd.ausfuehrung || ""], ["Komm. Nr.", xd.komm || ""]], 63, 16)
      : det([["Werkstoff", ai.werkstoff], ["Zeichnung", ai.zeichnung], ["Ident-Nr.", ai.ident], ["Artikel-Code", ai.code],
        ["Nettogewicht", kg ? kgText(kg) : ""]], 63, 16)
        + (zusatz ? "<div style='white-space:pre-line'>" + esc(zusatz) + "</div>" : "");
    const vor = vorschrift ? (art === "za"
      ? "<tr><td colspan='3'></td><td colspan='5'><div class='strich' style='margin-top:6pt;padding-top:3pt'><b>Bearbeitungsvorschrift:</b></div>"
        + "<div style='white-space:pre-line'>" + esc(vorschrift) + "</div><div class='strich' style='margin-top:9pt'></div></td></tr>"
      : "<tr><td colspan='8'><div class='strich' style='margin-top:9pt;padding-top:3pt'><b>Bearbeitungsvorschrift:</b></div>"
        + "<div style='white-space:pre-line;margin-top:2pt'>" + esc(vorschrift) + "</div><div class='strich' style='margin:9pt 0 0 0;width:72%'></div></td></tr>") : "";
    return "<table class='sp pos" + (i ? " strich" : "") + "'>" + colgroup(SP_BE)
      + "<tr><td colspan='8' style='padding:5pt 0 0 2pt'>" + (i + 1) + "</td></tr>"
      + "<tr><td colspan='2' class='nw' style='padding:6pt 0 0 2pt'>" + mengeText(x.menge) + " " + esc(x.einheit || "Stk") + "</td><td></td>"
      + "<td style='padding-top:6pt'>" + esc(ai.titel) + "</td>" + preisZellen + "</tr>"
      + "<tr><td colspan='3'></td><td colspan='5' style='padding-top:2pt'>" + angaben + "</td></tr>"
      + vor
      + "<tr><td colspan='3'></td><td colspan='5'>" + lieferplan(x, { datum: true, fettZeilen: art === "rohmaterial" }) + "</td></tr></table>";
  }).join("");
  // ZA extern: Liefer- und Versandbedingung aus Bestellung bzw. Lieferant, bei mehreren Positionen das ganze Nettogewicht
  const bed = bedingungen(d, b);
  const kgAlle = art !== "rohmaterial" ? pos.reduce((s2, x) => s2 + posKg(x), 0) : 0;
  const bedBlock = bd.fremdleistung || art === "auftrag_ls"
    ? "<div style='margin-top:8pt'>" + det([["Lieferbedingung", bed.liefer], ["Versandbedingung", bed.versand],
      ["Nettogewicht", pos.length > 1 && kgAlle ? kgText(kgAlle) + " gesamt" : ""]], 100, 16) + "</div>" : "";
  const schluss = "<div class='linie' style='margin-top:2pt'></div>" + bedBlock
    + (art !== "auftrag_ls" ? "<table style='margin:4pt 0 0 auto' class='b'><tr><td>" + (art === "ls_bestellung" ? "" : "Netto-Warenwert in CHF") + "</td><td>:</td>"
      + "<td class='r' style='width:80pt'>" + (mitPreis ? chf(s.netto) : "") + "</td></tr></table>" : "")
    + absatz(text("be", "hinweis", { nr: b.nr }), art === "auftrag_ls" || art === "ls_bestellung" ? 36 : 12)
    + (mitPreis ? absatz(text("be", "ab_bitte"), 11) : "")
    + (art === "rohmaterial" && text("be", "lieferadresse") ? "<p class='b' style='margin:9pt 0 0'>" + text("be", "lieferadresse") + "</p>" : "")
    + (bd.text ? "<p style='white-space:pre-line;margin:8pt 0 0'>" + esc(bd.text) + "</p>" : "")
    + gruss("be", art === "auftrag_ls" || art === "ls_bestellung" ? 320 : 291, sb.name, 18);
  const titel = { rohmaterial: "Bestellung", za: "Bestellung", auftrag_ls: "Auftrag / Lieferschein", ls_bestellung: "Lieferschein zu Bestellung" }[art];
  const spalten = "<div class='linie'></div><table class='sp sp9' style='margin:3pt 0'>" + colgroup(SP_BE) + "<tr><th>POS</th><th style='padding-left:17pt'>MENGE</th><th></th>"
    + "<th style='padding-left:-1pt'>BENENNUNG</th>" + (mitPreis ? "<th class='nw'>E-PREIS</th><th></th><th>PRO</th><th class='r'>BETRAG (CHF)</th>" : "<th></th><th></th><th></th><th></th>")
    + "</tr></table><div class='linie'></div>";
  const roh = art === "rohmaterial";
  const zert = roh ? text("be", "zertifikat") : null;
  return blattOeffnen({
    titel: titel + " " + b.nr,
    kopf: {
      titel, codes: roh && schalter("be", "codes") ? [b.nr] : null, codeX: 93, oben: roh ? 28 : 67, hoehe: roh ? 161 : 201, kl: 88, kc: 8,
      links: [["Bestell-Nr", b.nr, "wert"], [mitPreis ? "Bestelldatum" : "Datum", datumText(b.datum)], ["Sachbearbeiter", sb.name], ["Telefon", sb.tel],
        ["Telefax", sb.fax], ["E-Mail", sb.mail], mitPreis ? ["Druckdatum", heute] : null],
      adresse: adresseText(an), rechtsOben: 83, rl: 72, rc: 12,
      rechts: [["Telefon", tel], ["Telefax", fax]],
      nach: zert ? { y: 144, html: "<b style='font-size:11pt'>" + zert + "</b>" } : null,
      // ZA extern: QR-Code mit der Bestellnummer, damit ein mit diesem Blatt eingescanntes
      // Lieferantenprotokoll von selbst zur Bestellung findet (seit 1.1186.0)
      qr: !roh && art !== "ls_bestellung" && b.nr ? "HOFER-ZA:" + b.nr : null,
    },
    spalten, inhalt: bloecke + schluss, form: "be", vor: vorText(bd),
  });
}

// =================================================================
//  ANGEBOT (aus der Kalkulation)
//  k = Kalkulation, nr = Angebots-Nr., zeilen = [{ menge, preis, waehrung, pe }]
// =================================================================
const SP_AN = [42, 51, 8, 42, 102, 6, 59, 20, 151];
export const angebotDrucken = sicher(angebotDruckenBlatt);
// Angebot als fertige Formular-HTML ohne Druck (seit 1.1226.0, angebotMail.js: PDF + Mail)
export async function angebotHtml(args) {
  try { await formularEinstellungenLaden(); } catch (e) { /* Standardtexte */ }
  fangen = {};
  try { angebotDruckenBlatt(args); return { html: fangen.html, titel: fangen.titel || ("Angebot " + (args.nr || "")), form: fangen.form || "an" }; }
  finally { fangen = null; }
}
function angebotDruckenBlatt({ k, nr, zeilen, adresse, datumText: dt, teile, sammel, werkz }) {
  const sb = sachbearbeiter();
  const kopf = k.kopf || {};
  platz = { nr: nr || "", datum: dt(new Date().toISOString().slice(0, 10)), name: sb.name, kunde: String(adresse || "").split("\n")[0] };
  const ag = k.angebot || {};
  const teilVon = (kk) => {
    const q = kk.kopf || {};
    const zeichnung = (q.zeichnung || "") + (q.index ? " / Index: " + q.index : "");
    return det([["Bezeichnung", q.bezeichnung, true], ["Werkstoff", (kk.material || {}).bez, true], ["Artikel-Code", q.artikel, true],
      ["Ident - Nr.", q.ident || " ", true], ["Zeichnung", zeichnung, true]], 89, 12)
      // Zusatzinfo aus dem Kopf der Kalkulation; die Notizen bleiben intern
      + (String(q.zusatzinfo || "").trim() ? "<p class='kalk-zusatzinfo' style='white-space:pre-line;margin:6pt 0 0'>" + esc(String(q.zusatzinfo).trim()) + "</p>" : "");
  };
  // pos: beim Sammelangebot steht die Nummer der Position nur in der ersten
  // Staffelzeile, sonst wie bisher 1, 2, 3 je Staffel
  // Einmalige Werkzeugkosten, wenn in der Kalkulation „separat im Angebot“ gewählt ist
  // (seit 1.1144.0): eigene Zeile unter den Staffelpreisen, Menge 1 pauschal
  const preiseVon = (zz, pos, wz) => "<table class='sp'>" + colgroup(SP_AN)
    + zz.map((r, i) => "<tr style='height:25.5pt'><td>" + (pos ? (i === 0 ? pos : "") : i + 1) + "</td><td class='r'>" + esc(r.menge) + "</td><td></td><td>Stk</td>"
      + "<td class='r'>" + esc(r.preis) + "</td><td></td><td>" + esc(r.waehrung) + "</td><td class='r'>" + esc(r.pe) + "</td><td></td></tr>").join("")
    + (wz || []).map((w) => "<tr class='an-werkz' style='height:25.5pt'><td></td><td class='r'>1</td><td></td><td>Psch</td>"
      + "<td class='r'>" + esc(w.preis) + "</td><td></td><td>" + esc(w.waehrung) + "</td><td colspan='2' class='nw'>" + esc(w.text) + " einmalig</td></tr>").join("")
    + "</table>";
  const kopfZeile = "<table class='sp sp9' style='margin:2pt 0'>" + colgroup(SP_AN) + "<tr><th>POS</th><th class='r'>MENGE</th><th></th><th>ME</th>"
    + "<th colspan='3' style='padding-left:44pt'>Preis (exkl. MwSt.)</th><th>PRO</th><th></th></tr></table>";
  // „Anfrage“ ist meist ein Datum; aus WinKalk kommt oft die Art („Mail“), dann „Ihre Anfrage Mail“ statt „vom Mail“
  const anfrageDatum = /^\d{4}-\d\d-\d\d/.test(String(kopf.anfrage || ""));
  const anfrageText = kopf.anfrage || kopf.anfrage_nr
    ? "Ihre Anfrage" + (kopf.anfrage_nr ? " Nr. " + kopf.anfrage_nr : "")
      + (kopf.anfrage ? (anfrageDatum ? " vom " + dt(kopf.anfrage) : " " + String(kopf.anfrage).trim()) : "") : "";
  // Sammelangebot (Wunsch Patrick 28. November 2026): alle Kalkulationen mit
  // derselben Sammelnummer als Positionen in einem Angebot
  const mitte = teile && teile.length
    ? "<div class='linie'></div>" + kopfZeile + "<div class='linie'></div>"
      + teile.map((t, i) => "<div style='padding:6pt 0 2pt;break-inside:avoid'>" + teilVon(t.k) + "<div style='padding-top:3pt'>" + preiseVon(t.zeilen, i + 1, t.werkz) + "</div></div>").join("<div class='linie'></div>")
      + "<div class='linie' style='margin-top:4pt'></div>"
    : "<div class='linie'></div><div style='padding:6pt 0 4pt'>" + teilVon(k) + "</div><div class='linie'></div>"
      + kopfZeile + "<div class='linie'></div>"
      + "<div style='padding-top:3pt'>" + preiseVon(zeilen, 0, werkz) + "</div><div class='linie' style='margin-top:4pt'></div>";
  const inhalt = (anfrageText ? "<p class='b' style='margin:0 0 15pt'>" + esc(anfrageText) + "</p>" : "<div style='height:27pt'></div>")
    + mitte
    + "<div style='margin-top:30pt'>" + det([["Lieferfrist", ag.lieferzeit], ["Lieferbedingung", ag.lieferbed], ["Versandbedingung", ag.versand], ["Zahlungsbedingung", ag.zahlung]], 89, 12) + "</div>"
    + (ag.gueltig ? "<p style='white-space:pre-line;margin:12pt 0 0'>" + esc(ag.gueltig) + "</p>" : absatz(text("an", "gueltig"), 12))
    + absatz(text("an", "schluss"), 7)
    + gruss("an", 291, sb.name, 72);
  return blattOeffnen({
    titel: "Angebot " + (nr || ""),
    kopf: {
      titel: "Angebot", oben: 75, hoehe: 199, kl: 89, kc: 12,
      links: [["Angebots-Nr.", nr || "", "wert"], ["Datum", dt(new Date().toISOString().slice(0, 10))], ["Sachbearbeiter", sb.name], ["Telefon", sb.tel],
        ["Telefax", sb.fax], ["E-Mail", sb.mail]],
      adresse: adresse, rechtsX: 291, rechtsOben: 59, rl: 83, rc: 11,
      rechts: [["Ihr Zeichen", kopf.zeichen], ["Kundennummer", kopf.kundencode], ["Telefon", kopf.telefon], ["Telefax", kopf.fax],
        sammel ? ["Sammelangebot", sammel] : null].filter(Boolean),
    },
    inhalt, form: "an",
  });
}


// =================================================================
//  VORSCHAU für den Designer: zeichnet ein Formular mit Beispieldaten
//  und dem Entwurf (noch nicht gespeichert) und gibt das HTML zurück
// =================================================================
export function formularVorschau(form, entwurf, bestellartWahl = "rohmaterial") {
  const heute = new Date().toISOString().slice(0, 10);
  const kunde = { id: "vk", nr: "10001", name: "Muster AG", daten: { adresse: { strasse: "Musterstrasse 1", plz: "4500", ort: "Solothurn" }, telefon: "032 000 00 00", versand: "Post" } };
  const artikel = { id: "va", nr: "A-1000", bezeichnung: "Musterteil Ø 12 x 40", art: form === "be" ? "rohmaterial" : "teil", daten: { material: "1.4305", gewicht: 0.02 } };
  const ab = { id: "vab", typ: "auftrag", nr: "2026000001", datum: heute, partner_id: "vk", daten: {} };
  const ls = { id: "vls", typ: "lieferschein", nr: "2026000002", datum: heute, partner_id: "vk", bezug_id: "vab", daten: { verpackung: "Karton" } };
  const re = { id: "vre", typ: "rechnung", nr: "2026000003", datum: heute, partner_id: "vk", bezug_id: "vls", daten: {} };
  const be = { id: "vbe", typ: "bestellung", nr: "2026000004", datum: heute, partner_id: "vk", daten: { bestellart: bestellartWahl } };
  const pab = { id: "pab", beleg_id: "vab", artikel_id: "va", menge: 1000, einheit: "Stk", preis: 0.85, termin: heute, daten: {} };
  const pls = { id: "pls", beleg_id: "vls", artikel_id: "va", menge: 1000, einheit: "Stk", preis: 0.85, bezug_id: "pab", daten: {} };
  const pre = { id: "pre", beleg_id: "vre", artikel_id: "va", menge: 1000, einheit: "Stk", preis: 0.85, bezug_id: "pls", daten: {} };
  const pbe = { id: "pbe", beleg_id: "vbe", artikel_id: "va", menge: 50, einheit: "m", preis: 12.4, termin: heute, daten: {} };
  const belege = [ab, ls, re, be];
  const positionen = [pab, pls, pre, pbe];
  const d = {
    partnerMap: new Map([["vk", kunde]]), artikelMap: new Map([["va", artikel]]),
    belegMap: new Map(belege.map((b) => [b.id, b])), posMap: new Map(positionen.map((p) => [p.id, p])),
    posJe: new Map(belege.map((b) => [b.id, positionen.filter((p) => p.beleg_id === b.id)])),
    positionen, belege, bedingungen: [],
  };
  vorschau = entwurf || {};
  try {
    if (form === "re") return reDruckenBlatt(d, re);
    if (form === "ls") return lsDruckenBlatt(d, ls);
    if (form === "ab") return abDruckenBlatt(d, ab);
    if (form === "be") return beDruckenBlatt(d, be);
    return angebotDruckenBlatt({
      k: { kopf: { bezeichnung: "Musterteil Ø 12 x 40", artikel: "A-1000", zeichnung: "Z-123" }, material: { bez: "1.4305" }, angebot: { lieferzeit: "4 Wochen" } },
      nr: "20260001", adresse: "Muster AG\nMusterstrasse 1\n4500 Solothurn", datumText,
      zeilen: [{ menge: "1'000", preis: "0.85", waehrung: "CHF", pe: "1" }],
    });
  } catch (e) {
    return "<p style='font:14px Arial;padding:20px;color:#b00'>Vorschau nicht möglich: " + esc((e && e.message) || String(e)) + "</p>";
  } finally { vorschau = null; }
}

// =================================================================
//  LIEFERPLAN DRUCKEN WIE IM GEWATEC (seit 1.1304.0)
//  Patrick 18. Dezember 2026: „wenn ich in einem auftrag bin, in den
//  fälligkeiten, muss ich den lieferplan drucken können, gemäss gewatec
//  vorlage“ (Bild im Thread). Aufbau wie dort: Kopf „Lieferplan zu
//  Auftrag …“ mit Druckdatum, Kunde, Auftrag, Artikel, links die
//  eingeteilten Fälligkeiten (Bemerkung als graues Band darüber, PFZ =
//  Fälligkeiten aufsummiert), rechts die erfolgten Lieferungen auf der
//  Höhe ihrer Fälligkeit (LFZ = Lieferungen aufsummiert), unten die
//  Summen und der Lagerbestand. Gerechnet wird nichts Neues: die Zahlen
//  kommen fertig aus LieferplanAnsicht, so stimmen Bildschirm und Papier.
// =================================================================
const LP_CSS = `
.innen{padding:0 34pt !important}
.lpd,.lpd *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.lpd{font-size:9pt;line-height:11pt;margin-top:8pt}
.lpd .kopfz{display:flex;justify-content:space-between;border-top:1.4pt solid #000;border-bottom:.6pt solid #000;padding:3pt 0 2pt;font-weight:700}
.lpd .kopfz span:last-child{font-weight:400}
.lpd table{border-collapse:collapse}
.lpd .info{width:100%;margin-top:10pt;table-layout:fixed}
.lpd .info td{vertical-align:top;padding:0}
.lpd .schild{display:inline-block;background:#5d7ba6;color:#fff;font-weight:700;width:70pt;padding:2pt 6pt;box-sizing:border-box}
.lpd .kv td{padding:0 3pt 0 0;white-space:nowrap;vertical-align:top}
.lpd .kv td.w{font-weight:700;white-space:normal}
.lpd .haupt{width:100%;margin-top:12pt;table-layout:fixed;border-top:.8pt solid #000}
.lpd .haupt td,.lpd .haupt th{padding:1pt 3pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left;vertical-align:bottom}
.lpd .haupt .r{text-align:right}
.lpd .haupt .tr{border-left:.8pt solid #000}
.lpd .haupt .ab th{font-weight:700;padding-top:4pt}
.lpd .haupt .sk th{font-weight:700;background:#e3e3e3}
.lpd .haupt tr.z td{height:15pt}
.lpd .haupt tr.bem td.b1{background:#e9e9e9;font-style:italic;text-align:center;height:10pt;line-height:10pt}
.lpd .haupt tr.leer td{height:6pt}
.lpd .haupt tr{page-break-inside:avoid;break-inside:avoid}
.lpd .haken{display:inline-block;width:10pt;vertical-align:-1pt;margin-right:2pt}
.lpd .ohne{display:inline-block;width:12pt}
.lpd .summen{width:100%;margin-top:0;border-top:.8pt solid #000;table-layout:fixed;page-break-inside:avoid;break-inside:avoid}
.lpd .summen td{padding:1pt 3pt;white-space:nowrap}
.lpd .summen .r{text-align:right;font-weight:700}
.lpd .rot{color:#c00}
.lpd .lager td{font-size:11pt;padding-top:6pt}
.lpd .stl{width:100%;margin-top:14pt;border-top:.8pt solid #000;table-layout:fixed;page-break-inside:avoid;break-inside:avoid}
.lpd .stl td,.lpd .stl th{padding:1pt 3pt;text-align:left;vertical-align:top}
.lpd .stl .r{text-align:right}
.lpd .stl .ab th{font-weight:700;padding-top:4pt}
.lpd .stl .sk th{font-weight:700;background:#e3e3e3}
.lpd .stl td.f{font-weight:700;white-space:nowrap}
.lpd .stl tbody tr{border-bottom:.4pt solid #bbb}
`;
// Stückliste unten im Lieferplan (seit 1.1315.0, Patrick 20. Dezember 2026: „unten beim Druck vom Lieferplan mit
// ab, aus welchen Einzelteilen der Artikel besteht, aber nur die Einzelteile mit Hoco Nr.“, Info für die Montage
// der Glutz-Panikstifte). Nur Teile, die HOCO-Artikel sind (Art „hofer“), keine Handelsware; ohne solche Teile
// bleibt der Druck wie vorher. „Für offen“ = offene Menge × Menge je Stück der Baugruppe.
// Die HOCO-Einzelteile einer Stückliste (Einträge { x, t }): Druck und Lagerbestand im Auftrag nutzen dieselbe Auswahl
export function stuecklisteHoco(d, a) {
  const sl = Array.isArray(a && a.daten && a.daten.stueckliste) ? a.daten.stueckliste : [];
  const teil = (x) => {
    const t = x.artikel_id && d.artikelMap.get(x.artikel_id);
    if (t && t.art === "hofer") return t;
    const k = String(x.nr || "").trim();
    return k ? d.artikel.find((y) => y.nr === k && y.art === "hofer") || null : null;
  };
  return sl.map((x) => ({ x, t: teil(x) })).filter((z) => z.t);
}
function lpStueckliste(d, a, s, ein) {
  const teile = stuecklisteHoco(d, a);
  if (!teile.length) return "";
  const offen = zahl(s && s.offen) || 0;
  const zeilen = teile.map(({ x, t }, i) => {
    const je = (zahl(x.menge) || 1) / (zahl(x.pro) || 1);
    return "<tr><td>" + (i + 1) + "</td><td class='f'>" + esc(t.nr) + "</td><td>" + esc(t.bezeichnung || "") + "</td>"
      + "<td class='r'>" + mengeText(je) + "</td><td class='r'>" + (offen > 0 ? mengeText(je * offen) : "") + "</td></tr>";
  }).join("");
  return "<table class='stl'><colgroup><col style='width:26pt'><col style='width:80pt'><col><col style='width:70pt'><col style='width:80pt'></colgroup>"
    + "<thead><tr class='ab'><th colspan='5'>Stückliste (Einzelteile mit HOCO Nr.):</th></tr>"
    + "<tr class='sk'><th>Pos</th><th>HOCO Nr.</th><th>Bezeichnung</th><th class='r'>Menge je " + ein + "</th><th class='r'>für offen</th></tr></thead>"
    + "<tbody>" + zeilen + "</tbody></table>";
}

// Häkchen im Kästchen wie das Zeichen „erledigt“ im Gewatec
const LP_HAKEN = "<svg class='haken' viewBox='0 0 12 12'><rect x='1' y='2' width='9' height='9.4' rx='1' fill='none' stroke='#333' stroke-width='1'/>"
  + "<path d='M3 6.6l2 2.1 5.4-7' fill='none' stroke='#c0392b' stroke-width='1.6'/></svg>";

// Heute nach Schweizer Zeit (toISOString wäre UTC, kurz nach Mitternacht noch gestern)
const heuteLokal = () => { const t = new Date(); return t.getFullYear() + "-" + String(t.getMonth() + 1).padStart(2, "0") + "-" + String(t.getDate()).padStart(2, "0"); };
export const lpDrucken = sicher(lpBlatt, undefined, { vorschau: true });
// lp: fertige Zahlen aus LieferplanAnsicht (zeilen, verteilt, lieferungen, plaetze, zu, Summen, Lager)
function lpBlatt(d, p, lp) {
  // Im Bearbeiten hat die Position nicht immer beleg_id: der Beleg kommt darum mit
  const b = lp.b || d.belegMap.get(p.beleg_id || (d.posMap.get(p.id) || {}).beleg_id) || {};
  const bd = b.daten || {};
  const kunde = d.partnerMap.get(b.partner_id) || {};
  const adr = hauptAdresse(kunde) || {};
  const a = d.artikelMap.get(p.artikel_id);
  const ai = artikelInfo(d, a, p);
  // Positionsnummer: im Bearbeiten fehlt sie an der Kopie, dann aus der gespeicherten Position bzw. der Reihenfolge
  const gesp = d.posMap.get(p.id) || {};
  const liste = (b.id && d.posJe.get(b.id)) || [];
  const posNr = p.pos != null && p.pos !== "" ? p.pos : gesp.pos != null && gesp.pos !== "" ? gesp.pos : liste.findIndex((x) => x.id === p.id) + 1 || "";
  const nrText = (b.nr || "") + (posNr !== "" ? "-" + (Number(posNr) || posNr) : "");
  const nr = esc(nrText);
  const titel = "Lieferplan " + nrText;
  platz = { nr: b.nr, datum: datumText(heuteLokal()), name: sachbearbeiter().name, kunde: kunde.name || "" };
  const kv = (zeilen) => "<table class='kv'>" + zeilen.map(([k, w]) => "<tr><td style='width:62pt'>" + esc(k) + "</td><td style='width:8pt'>" + (k ? ":" : "&nbsp;") + "</td><td class='w'>" + esc(w || "") + "</td></tr>").join("") + "</table>";
  const block = (schild, inhalt) => "<td style='width:80pt'><span class='schild'>" + schild + "</span></td><td>" + inhalt + "</td>";
  const info = "<table class='info'><colgroup><col style='width:80pt'><col><col style='width:80pt'><col style='width:150pt'></colgroup>"
    + "<tr>" + block("Kunde", kv([["Code", kunde.nr], ["Name1", adr.name || kunde.name], ["Name2", adr.zusatz]]))
    + block("Auftrag", kv([["Nummer", nrText], ["Bestell-Nr.", bd.ihre_nr]])) + "</tr>"
    + "<tr><td colspan='4' style='height:6pt'></td></tr>"
    + "<tr>" + block("Artikel", kv([["Code", ai.code], ["Ident-Nr.", ai.ident], ["Zeichnung", ai.zeichnung], ["", ""], ["Bezeichnung", ai.titel]])) + "<td colspan='2'></td></tr></table>";

  // Spalten: links Datum, KW, Menge, Offen, PFZ; rechts Datum, Menge, Lieferschein, RL, LFZ
  const sp = [70, 22, 46, 46, 50, 58, 46, 78, 22, 50];
  let pfz = 0, lfz = 0;
  const links = (z, v) => {
    pfz += v.m;
    const fertig = v.m > 0 && v.da >= v.m;
    return "<td>" + (fertig ? LP_HAKEN : "<span class='ohne'></span>") + esc(z.abruf ? "auf Abruf" : datumText(z.termin)) + "</td>"
      + "<td class='r'>" + esc(z.abruf || !z.termin ? "" : String(Number(String(kwText(z.termin)).split("/")[0]) || "")) + "</td>"
      + "<td class='r'>" + mengeText(v.m) + "</td>"
      + "<td class='r'>" + (!fertig && v.offen > 0 ? mengeText(v.offen) : "") + "</td>"
      + "<td class='r'>" + mengeText(pfz) + "</td>";
  };
  const rechts = (l) => {
    if (!l) return "<td class='tr'></td><td></td><td></td><td></td><td></td>";
    lfz += l.menge;
    return "<td class='tr'>" + esc(datumText(l.datum)) + "</td><td class='r'>" + mengeText(l.menge) + "</td><td style='padding-left:10pt'>" + esc(l.nr) + "</td>"
      + "<td class='r'></td><td class='r'>" + mengeText(lfz) + "</td>";
  };
  let zeilen = "";
  lp.plaetze.forEach((pl) => {
    const l = pl.k != null ? lp.lieferungen[pl.k] : null;
    if (pl.i != null) {
      const z = lp.zeilen[pl.i];
      const bem = String(z.bemerkung || "").trim();
      if (bem) zeilen += "<tr class='bem'><td></td><td colspan='4' class='b1'>" + esc(bem) + "</td><td class='tr'></td><td colspan='4'></td></tr>";
      zeilen += "<tr class='z'>" + links(z, lp.verteilt[pl.i]) + rechts(l) + "</tr>";
    } else zeilen += "<tr class='z'><td colspan='5'></td>" + rechts(l) + "</tr>";
  });
  if (!lp.plaetze.length) zeilen = "<tr class='z'><td colspan='5'>Noch keine Fälligkeit.</td><td class='tr' colspan='5'></td></tr>";
  zeilen += "<tr class='leer'><td colspan='5'></td><td class='tr' colspan='5'></td></tr>";
  const haupt = "<table class='haupt'>" + colgroup(sp)
    + "<thead><tr class='ab'><th colspan='5'>eingeteilte Fälligkeiten:</th><th colspan='5' class='tr'>erfolgte Lieferungen:</th></tr>"
    + "<tr class='sk'><th>Datum</th><th class='r'>KW</th><th class='r'>Menge</th><th class='r'>Offen</th><th class='r'>PFZ</th>"
    + "<th class='tr'>Datum</th><th class='r'>Menge</th><th style='padding-left:10pt'>Lieferschein</th><th class='r'>RL</th><th class='r'>LFZ</th></tr></thead>"
    + "<tbody>" + zeilen + "</tbody></table>";

  const s = lp.summen;
  const ein = esc(p.einheit || "Stk");
  const summen = "<table class='summen'><colgroup><col style='width:70pt'><col style='width:70pt'><col style='width:10pt'><col style='width:76pt'><col><col style='width:120pt'><col style='width:10pt'><col style='width:80pt'></colgroup>"
    + "<tr><td colspan='8' style='height:8pt'></td></tr>"
    + "<tr><td></td><td>rückständig</td><td>:</td><td class='r" + (s.rueck > 0 ? " rot" : "") + "'>" + mengeText(s.rueck) + "</td><td></td><td>geliefert</td><td>:</td><td class='r'>" + mengeText(s.geliefert) + "</td></tr>"
    + "<tr><td></td><td>offen</td><td>:</td><td class='r'>" + mengeText(s.offen) + "</td><td></td><td>Rücklieferungen</td><td>:</td><td class='r'>0</td></tr>"
    + "<tr><td></td><td>bestellt</td><td>:</td><td class='r'>" + mengeText(s.bestellt) + "</td><td></td><td>Unter-/Überlieferung</td><td>:</td><td class='r'>" + mengeText(s.ueber) + "</td></tr>"
    + "<tr class='lager'><td></td><td>Lagerbestand</td><td>:</td><td class='r'>" + mengeText(lp.lager) + " " + ein + "</td><td colspan='4'></td></tr>"
    + "</table>";

  const kopf = "<style>" + LP_CSS + "</style><div class='lpd'><div class='kopfz'><span>Lieferplan zu Auftrag " + nr + "</span><span>Druck: "
    + esc(datumText(heuteLokal())) + "</span></div>" + info + haupt + summen + lpStueckliste(d, a, s, ein) + "</div>";
  return blattOeffnen({ titel, kopf, inhalt: "", form: "lp" });
}
