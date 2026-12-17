// =================================================================
//  ARTIKELLISTE FILTERN UND DRUCKEN (seit 1.1281.0)
//  Patrick 17. Dezember 2026: „im reiter artikel für die suchleiste einen
//  button für den ausdruck der angezeigten liste … filtern nach Kunde /
//  Artikel / Artikeltyp / Artikel von – bis (z.B. 10010-0100 – 10210-0050)
//  … beim Drucken soll noch eine Auswahl der angezeigten Spalten kommen,
//  diese Einstellung soll pro Benutzer gemerkt sein. So kann ich aus der
//  Artikelliste z.B. eine Lagerbestandesliste drucken.“
//  Gedruckt wird genau die angezeigte (gefilterte) Liste, ohne die Grenze
//  „Mehr zeigen“, A4 hoch oder quer (seit 1.1282.0 ohne Briefkopf).
// =================================================================
import { useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { ARTIKELART, chf, mengeText, peKurz, artikelMaterial } from "../../daten/erp.js";
import { lagerWerte } from "./lagerSpalten.jsx";
import { imRahmenDrucken, aufGeraetDrucken } from "./DruckVorschau.jsx";

// ---------- Nummernbereich von – bis ----------
// 10010-0100 → 100100100; „10010“ allein meint bei „von“ 10010-0000, bei
// „bis“ 10010-9999, damit ganze Gruppen ohne zweiten Teil gehen.
export function nrZahl(nr, bis) {
  const t = String(nr || "").trim().replace(/\s+/g, "");
  let m = /^(\d{1,5})-?(\d{4})$/.exec(t);
  if (m && (t.includes("-") || t.length === 9)) return Number(m[1]) * 10000 + Number(m[2]);
  m = /^(\d{1,5})-?$/.exec(t);
  if (m) return Number(m[1]) * 10000 + (bis ? 9999 : 0);
  return null;
}

// Liegt die Artikel-Nr. im Bereich? Nummern in anderer Form vergleicht es als Text.
export function imBereich(nr, von, bis) {
  const v = String(von || "").trim(), b = String(bis || "").trim();
  if (!v && !b) return true;
  const z = nrZahl(nr, false);
  const zv = v ? nrZahl(v, false) : null, zb = b ? nrZahl(b, true) : null;
  if (z != null && (!v || zv != null) && (!b || zb != null)) return (zv == null || z >= zv) && (zb == null || z <= zb);
  const t = String(nr || "").toLowerCase();
  return (!v || t >= v.toLowerCase()) && (!b || t <= b.toLowerCase() + "\uffff");
}

// ---------- Spalten zum Drucken ----------
const kunde = (d, a) => (d.partnerMap.get(a.kunde_id) || {}).name || "";
const dt = (a) => a.daten || {};
const preisText = (a) => a.preis != null ? chf(a.preis) + (peKurz(dt(a).pe) ? " " + peKurz(dt(a).pe) : "") : "";
const einh = (a) => a.einheit && a.einheit !== "Stk" ? " " + a.einheit : "";

// [schlüssel, titel, wert(d, a), rechtsbündig, nur bei Art]
export const DRUCK_SPALTEN = [
  ["nr", "Artikel-Nr.", (d, a) => a.nr],
  ["idx", "Index", (d, a) => a.idx || "", false, "hofer"],
  ["bez", "Bezeichnung", (d, a) => a.bezeichnung || ""],
  ["zeichnung", "Zeichnung", (d, a) => a.zeichnung || "", false, "hofer"],
  ["kundennr", "Kunden-Art.-Nr.", (d, a) => dt(a).kunden_nr || dt(a).ident || "", false, "hofer"],
  ["material", "Material", (d, a) => artikelMaterial(d, a), false, "hofer"],
  ["werkstoff", "Werkstoff", (d, a) => [...new Set([dt(a).material, dt(a).werkstoff, dt(a).wkst_nr].filter(Boolean))].join(" · "), false, "andere"],
  ["kunde", "Kunde", (d, a) => kunde(d, a), false, "hofer"],
  ["einheit", "Einheit", (d, a) => a.einheit || ""],
  ["preis", "Preis", (d, a) => preisText(a), true],
  ["bestand", "Lagerbestand", (d, a) => mengeText(lagerWerte(d, a.id).summe) + einh(a), true],
  // Mehrere Plätze: je Platz eine Zeile in der Zelle, die Lagerart steht auf derselben Höhe (seit 1.1282.0)
  ["platz", "Lagerplatz", (d, a) => lagerWerte(d, a.id).plaetze.map(([p, n], i, alle) => alle.length > 1 ? p + ": " + mengeText(n) : p).join("\n")],
  ["lagerart", "Lagerart", (d, a) => lagerWerte(d, a.id).arten.map((x) => x || "–").join("\n")],
  ["gezaehlt", "Gezählt (leer)", () => "", true],
];
const spaltenFuer = (art) => DRUCK_SPALTEN.filter((s) => !s[4] || s[4] === art || (s[4] === "andere" && art !== "hofer"));
const STANDARD = ["nr", "idx", "bez", "kunde", "bestand", "platz", "lagerart"];

const schluessel = (art) => "artikelDruck." + art;
function gemerkt(art) {
  const w = alt.einstellungWert ? alt.einstellungWert(schluessel(art), null) : null;
  let o = null;
  try { o = typeof w === "string" ? JSON.parse(w) : w; } catch (e) { o = null; }
  const gueltig = spaltenFuer(art).map((s) => s[0]);
  const spalten = (o && Array.isArray(o.spalten) ? o.spalten : STANDARD).filter((k) => gueltig.includes(k));
  return { spalten: spalten.length ? spalten : ["nr", "bez"], quer: !!(o && o.quer), nurBestand: !!(o && o.nurBestand) };
}

// ---------- Fenster „Liste drucken“ ----------
export function artikelListeDrucken(d, liste, art, filterText) {
  if (!liste.length) { alt.meldung("Die Liste ist leer, es gibt nichts zu drucken.", "warn"); return; }
  fensterOeffnen((zu) => <DruckWahl d={d} liste={liste} art={art} filterText={filterText} zu={zu} />);
}

function DruckWahl({ d, liste, art, filterText, zu }) {
  const alle = spaltenFuer(art);
  const [w, setW] = useState(() => gemerkt(art));
  const an = (k) => w.spalten.includes(k);
  // Reihenfolge immer wie in der Liste, egal in welcher Folge angehakt
  const umschalten = (k) => setW({ ...w, spalten: alle.map((s) => s[0]).filter((x) => (x === k ? !an(k) : an(x))) });
  const mitBestand = (a) => lagerWerte(d, a.id).summe > 0;
  const anzahl = w.nurBestand ? liste.filter(mitBestand).length : liste.length;
  const los = () => {
    if (!w.spalten.length) { alt.meldung("Mindestens eine Spalte anhaken.", "warn"); return; }
    if (alt.einstellungSetzenWert) alt.einstellungSetzenWert(schluessel(art), JSON.stringify(w));
    const zeilen = w.nurBestand ? liste.filter(mitBestand) : liste;
    if (!zeilen.length) { alt.meldung("Kein Artikel der Liste hat Lagerbestand.", "warn"); return; }
    const html = blattHtml(d, zeilen, alle.filter((s) => an(s[0])), art, filterText, w);
    zu();
    if (!imRahmenDrucken(html)) aufGeraetDrucken(html);
  };
  return (
    <div className="dialog erp-fenster" role="dialog" data-artikel-druck="">
      <h2>Artikelliste drucken</h2>
      <p className="klein">{alt.zahlText(anzahl)} Artikel{filterText ? " · " + filterText : ""}</p>
      <h3 className="erp-formular__titel">Spalten</h3>
      <div className="artikel-druck__spalten">
        {alle.map(([k, t]) => <label key={k} className="feld-haken" data-druck-spalte={k}>
          <input type="checkbox" checked={an(k)} onChange={() => umschalten(k)} /><span>{t}</span></label>)}
      </div>
      <h3 className="erp-formular__titel">Blatt</h3>
      <div className="artikel-druck__spalten">
        <label className="feld-haken" data-druck-nurbestand=""><input type="checkbox" checked={w.nurBestand}
          onChange={(e) => setW({ ...w, nurBestand: e.target.checked })} /><span>Nur Artikel mit Lagerbestand</span></label>
        <label className="feld-haken" data-druck-quer=""><input type="checkbox" checked={w.quer}
          onChange={(e) => setW({ ...w, quer: e.target.checked })} /><span>Querformat</span></label>
      </div>
      <p className="klein">Die Auswahl wird für dich gemerkt.</p>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" data-nein="" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" data-artikel-druck-los="" onClick={los}>Drucken</button>
      </div>
    </div>
  );
}

function blattHtml(d, zeilen, spalten, art, filterText, w) {
  const esc = alt.esc;
  const heute = new Date();
  const datum = heute.toLocaleDateString("de-CH") + " " + heute.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
  const titel = spalten.some((s) => s[0] === "bestand") ? "Lagerbestandesliste" : "Artikelliste";
  const kopf = spalten.map((s) => "<th" + (s[3] ? " class='r'" : "") + ">" + esc(s[1]) + "</th>").join("");
  const reihen = zeilen.map((a) => "<tr>" + spalten.map((s) => {
    const v = s[2](d, a);
    return "<td" + (s[3] ? " class='r'" : "") + (s[0] === "gezaehlt" ? " style='min-width:28mm'" : "") + ">" + (s[0] === "nr" ? "<b>" + esc(v) + "</b>" : esc(v)) + "</td>";
  }).join("") + "</tr>").join("");
  // Total nur bei gleicher Einheit, sonst zählt es Stück und kg zusammen
  const einheiten = new Set(zeilen.map((a) => a.einheit || "Stk"));
  const summe = spalten.some((s) => s[0] === "bestand") && einheiten.size === 1
    ? zeilen.reduce((x, a) => x + (lagerWerte(d, a.id).summe || 0), 0) : null;
  const roh = "<!doctype html><html><head><meta charset='utf-8'><title>" + esc(titel + " " + ARTIKELART[art]) + "</title><style>"
    + "body{font:9pt Arial,sans-serif;color:#111}h1{font-size:14pt;margin:4mm 0 1mm}"
    + ".info{color:#444;margin-bottom:3mm}table.l{width:100%;border-collapse:collapse}"
    + "table.l th,table.l td{border-bottom:1px solid #ccc;padding:3px 4px;text-align:left;vertical-align:top}"
    + "table.l th{background:#eef2f7;border-bottom:1.5px solid #8aa}table.l thead{display:table-header-group}"
    + "table.l tr{break-inside:avoid}table.l td{white-space:pre-line}.r{text-align:right!important}tfoot td{font-weight:bold;border-top:1.5px solid #8aa}"
    + "</style></head><body>"
    + "<h1>" + esc(titel) + " · " + esc(ARTIKELART[art]) + "</h1>"
    + "<div class='info'>" + esc(alt.zahlText(zeilen.length)) + " Artikel" + (filterText ? " · " + esc(filterText) : "")
    + (w.nurBestand ? " · nur mit Lagerbestand" : "") + " · Stand " + esc(datum) + "</div>"
    + "<table class='l'><thead><tr>" + kopf + "</tr></thead><tbody>" + reihen + "</tbody>"
    + (summe != null && spalten.length > 1 ? "<tfoot><tr>" + spalten.map((s, i) => "<td" + (s[3] ? " class='r'" : "") + ">"
      + (s[0] === "bestand" ? esc(mengeText(Math.round(summe * 1000) / 1000)) : i === 0 ? "Total" : "") + "</td>").join("") + "</tr></tfoot>" : "")
    + "</table><script>setTimeout(()=>print(),400)</script></body></html>";
  // Ohne Briefkopf, damit mehr Zeilen aufs Blatt passen (seit 1.1282.0, Patrick 17. Dezember 2026:
  // „den briefkopf kanns du für die Liste weglassen, damit mehr Platz ist“); nur schmale Ränder
  return roh.replace("</style>", "@page{size:A4 " + (w.quer ? "landscape" : "portrait") + ";margin:10mm}h1{margin-top:0}</style>");
}
