// Fibu-Export der Debitorenrechnungen für Infoniqa ONE 50 (früher Sage 50) im TAF-Format.
//
// Aufbau genau nach Patricks Gewatec-Dateien vom 23. November bis 3. Dezember 2026
// (Projektordner erp/fibu/*.taf): Adressen (Adr), Kunden (PKd), offene Posten (OPd),
// je Rechnung ein Beleg (Blg) mit drei Buchungen (Debitor, Erlös 3005, MWST 2200).
//
// Gutschriften wie im Gewatec (260831_2.taf): Text „GT <Nr>“, alle Beträge negativ.
//
// Korrekturen gegenüber Gewatec (Patrick 3. Dezember 2026):
//  - TIdx ist immer 3 (Gewatec schrieb 2).
//  - Exp0 (ohne MWST) richtet sich nach dem LAND des Kunden: alles ausser Schweiz ist Exp0.
//    Gewatec nahm dafür die Währung, das ist falsch (ein deutscher Kunde kann CHF haben).
//  - Konto 1105 und Beträge als ValFW (Fremdwährung) richten sich weiter nach der WÄHRUNG.
//  - Umlaute richtig (Windows-1252), Gewatec schrieb „?“.
//  - Postleitzahl und Ort getrennt, Gewatec schrieb bei Deutschland „71101 Schönaich“ in ACode.
//  - Jeder Kunde nur einmal in Adr und PKd (Gewatec wiederholte ihn je Rechnung).

const KONTO_CHF = 1100;
const KONTO_FW = 1105;
const ERLOES = 3005;
const MWST_KONTO = 2200;
const STEUER_CH = "USt77";
const STEUER_EXPORT = "Exp0";
const ZAHLUNG_STANDARD = "30";

// Länder wie im Gewatec/Infoniqa: Autokennzeichen (D statt DE). Im ERP stehen ISO-Codes.
const KFZ = { DE: "D", AT: "A", FR: "F", IT: "I", ES: "E", LI: "FL", US: "USA", PT: "P", SE: "S", HU: "H", NO: "N" };
const SCHWEIZ = new Set(["", "CH", "SCHWEIZ", "SUISSE", "SVIZZERA"]);

export const istSchweiz = (land) => SCHWEIZ.has(String(land || "").trim().toUpperCase());
export const landCode = (land) => {
  const l = String(land || "").trim().toUpperCase();
  return istSchweiz(l) ? "CH" : KFZ[l] || l;
};

// Wert wie bei Gewatec: mit Anführungszeichen, sobald Leerzeichen oder Sonderzeichen drin sind.
const wert = (v) => {
  const s = String(v ?? "").replace(/"/g, "'").replace(/[\r\n\t]+/g, " ").trim();
  return /[\s{}=;]/.test(s) ? '"' + s + '"' : s;
};
const betrag = (n) => (Math.round(n * 100) / 100).toFixed(2);
const datum = (iso) => {
  const [j, m, t] = String(iso || "").slice(0, 10).split("-");
  return t + "." + m + "." + j;
};

// Deutsche Adressen aus Gewatec haben oft „71101 Schönaich“ in der PLZ und keinen Ort.
export function plzOrt(plz, ort) {
  let p = String(plz || "").trim(), o = String(ort || "").trim();
  const m = !o && p.match(/^(\S*\d\S*)\s+(.+)$/);
  if (m) { p = m[1]; o = m[2]; }
  return [p, o];
}

// Aus dem Gewatec übernommene Kunden haben die Strasse teils in Name 2 statt im Strassenfeld
// (z. B. FAULHABER „Lengnaustrasse 13“), dann stünde im Export „Road=“ leer (Patrick 15. Dezember 2026).
// Darum: Strasse leer → Name 2 bzw. Name 3 nehmen, wenn das wie eine Strasse aussieht (Wort + Hausnummer).
const SIEHT_WIE_STRASSE = /(strasse|straße|str\.|weg|gasse|platz|allee|ring|rain|matt|rue|route|chemin|via|street|road|ulica|ul\.)\b.*\d|\D\s\d+\s*[a-z]?\s*$/i;
export function strasseVon(ad = {}) {
  const s = String(ad.strasse || "").trim();
  if (s) return s;
  for (const n of [ad.name2, ad.name3]) {
    const t = String(n || "").trim();
    if (t && !/postfach|case postale|eori|uid|mwst/i.test(t) && SIEHT_WIE_STRASSE.test(t)) return t;
  }
  return "";
}

const TRENN = "/*-------------------------------------------------------------------------*/";

// summe(b) liefert { netto, steuer } des Belegs (belegSumme aus erp.js).
export function fibuTaf(d, belege, summe) {
  const kunden = new Map();
  const ops = [];
  const blg = [];
  const code = (id) => ((d.bedingungen || []).find((x) => x.id === id) || {}).code;
  // Aufsteigend nach Beleg-Nr., wie Gewatec, damit die Datei gleich herauskommt (Patrick 3. Dezember 2026:
  // „du musst mit der tiefsten rechnungsnummer anfangen“). Die Liste im ERP zeigt die neusten oben.
  const sortiert = [...belege].sort((a, b) => String(a.nr).localeCompare(String(b.nr), "de", { numeric: true }));
  for (const b of sortiert) {
    const p = d.partnerMap.get(b.partner_id) || {};
    const pd = p.daten || {};
    const ad = pd.adresse || {};
    const bd = b.daten || {};
    const waehrung = String(bd.waehrung || pd.waehrung || "CHF").toUpperCase();
    const fw = waehrung !== "CHF";
    const konto = fw ? KONTO_FW : KONTO_CHF;
    const val = fw ? "ValFW" : "ValNt";
    const export_ = !istSchweiz(ad.land);
    const steuer = export_ ? STEUER_EXPORT : STEUER_CH;
    const s = summe(b);
    const vz = b.typ === "gutschrift" ? -1 : 1;
    const netto = vz * s.netto;
    const mwst = export_ ? 0 : vz * s.steuer;
    const brutto = netto + mwst;
    const nr = String(b.nr);
    const text = wert((b.typ === "gutschrift" ? "GT " : "AR ") + nr);
    const key = p.nr || "";
    if (!kunden.has(key)) {
      const [plz, ort] = plzOrt(ad.plz, ad.ort);
      const lc = landCode(ad.land);
      const name = wert(p.name || "");
      kunden.set(key, {
        adr: `{Adr AdrId=${key} Sort=${name} Corp=${name} Road=${wert(strasseVon(ad))} ACode=${wert(plz)} City=${wert(ort)} CCode=${lc} Lang=${lc}}`,
        pkd: `{PKd PkKey=${key} Sort=${name} AdrId=${key} Text=${name} AccId=${konto} GAcc=${ERLOES} ZabId=${wert(code(pd.zahlung) || code(bd.zahlung) || ZAHLUNG_STANDARD)}}`,
      });
    }
    ops.push(`{OPd OpId=${nr} PkKey=${key} Text=${text} DateO=${datum(b.datum)} MVal=${betrag(brutto)} TaxId=${steuer}}`);
    blg.push(`{Blg Date=${datum(b.datum)} Orig=1 `);
    blg.push(`\t{Bk AccId=${konto} Type=0 CAcc=${ERLOES} ${val}=${betrag(brutto)} Text=${text} PkKey=${key} OpId=${nr} Flags=1}`);
    blg.push(`\t{Bk AccId=${ERLOES} Type=1 CAcc=${konto} TaxId=${steuer} TIdx=3 ${val}=${betrag(netto)} ValTx=${betrag(mwst)} Text=${text}}`);
    blg.push(`\t{Bk AccId=${MWST_KONTO} Type=1 CAcc=${konto} BType=2 ${val}=${betrag(mwst)} ValTx=${betrag(netto)} Text=${text}}}`);
  }
  const k = [...kunden.values()];
  return ["", TRENN, "", ...k.map((x) => x.adr), "", TRENN, "", ...k.map((x) => x.pkd), "", TRENN, "",
    ...ops, "", TRENN, "", ...blg, "", TRENN, "", ""].join("\n"); // nur LF wie die Gewatec-Dateien
}

// Infoniqa liest TAF als Windows-1252 (ANSI). TextEncoder kann nur UTF-8, darum von Hand.
const CP1252 = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "–": 0x96, "—": 0x97, "™": 0x99, "Œ": 0x8c, "œ": 0x9c, "Š": 0x8a, "š": 0x9a, "Ž": 0x8e, "ž": 0x9e, "Ÿ": 0x9f };
export function ansi(text) {
  const t = String(text).normalize("NFC");
  const out = new Uint8Array(t.length);
  let i = 0;
  for (const z of t) {
    const c = z.codePointAt(0);
    out[i++] = c < 0x80 || (c >= 0xa0 && c <= 0xff) ? c : CP1252[z] || 0x3f;
  }
  return out.slice(0, i);
}

// Dateiname wie bei Gewatec: JJMMTT.taf
export const tafName = (iso) => String(iso).slice(2, 4) + String(iso).slice(5, 7) + String(iso).slice(8, 10) + ".taf";
