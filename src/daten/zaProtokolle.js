// =================================================================
//  LIEFERANTENPROTOKOLLE ZA EXTERN (seit 1.1186.0)
//  Patrick 11. Dezember 2026: „schichtdicken protokolle etc. welche in
//  papierform vom lieferanten in die spedition kommen … dort scannen wir
//  das begleitblatt zum za extern zusammen mit dem protokoll ein. das
//  dokument landet im gewatec p in einem ordner Lieferantenprotokolle ZA
//  Extern. kannst du sie dann zuweisen?“
//
//  Ablauf:
//   1. skripte/za-protokolle.ps1 (Aufgabe HoferTool) lädt jede neue Datei
//      aus dem Ordner hoch und trägt sie in za_protokolle ein (zustand „neu“).
//      Im Ordner wird nie etwas gelöscht oder verschoben.
//   2. Die App (ein PC mit Schreibrecht Logistik, im Hintergrund alle fünf
//      Minuten, und sofort beim Öffnen der Kachel) liest jede Seite: zuerst
//      den QR-Code („HOFER-FA:<Nr>“ auf dem FA-Begleitblatt, „HOFER-ZA:<Nr>“
//      auf der Bestellung ZA extern), bei älteren Blättern ohne QR-Code die
//      Nummern im Text (Texterkennung): Bestellnummer, sonst FA Nr.
//   3. Zugewiesen wird der Bestellung ZA extern (be_nr, beleg_id) und dem FA
//      (fa_nr). Hat der FA mehrere Bestellungen ZA extern, gilt die, deren
//      Teile gerade zurückkommen (noch offen bzw. zuletzt eingegangen).
//      Was nicht zu finden ist, bleibt „unklar“ und wird in der Logistik von
//      Hand zugewiesen.
//  Das Begleitblatt selbst (begleit_seite) geht nicht mit zum Kunden.
// =================================================================
import { alt } from "../bruecke.jsx";

export const TABELLE = "za_protokolle";
export const fehltTabelle = (e) => /za_protokolle|schema cache|does not exist|42P01|PGRST205/i.test(String((e && (e.message || e.code)) || e));

// ---------- Nummern aus QR-Code oder Text ----------
// → { fa, be } aus „HOFER-FA:123456“ bzw. „HOFER-ZA:2026001234“
export function qrDeuten(text) {
  const t = String(text || "").trim();
  const fa = /^HOFER-FA:\s*([\w-]+)/i.exec(t);
  if (fa) return { fa: fa[1] };
  const be = /^HOFER-ZA:\s*([\w-]+)/i.exec(t);
  if (be) return { be: be[1] };
  return null;
}

// Alle Zahlen mit 6 bis 10 Ziffern im erkannten Text (Bestell- und FA-Nummern),
// Leerzeichen innerhalb einer Nummer weg („2026 001234“ kommt bei Scans vor)
export function nummernAusText(text) {
  const t = String(text || "").replace(/(\d)[ ](?=\d)/g, "$1");
  // Ziffernfolgen ganz nehmen und nur die mit 6 bis 10 Ziffern behalten (ohne Rückblick-Muster, Safari 16)
  return [...new Set((t.match(/\d+/g) || []).filter((x) => x.length >= 6 && x.length <= 10))];
}

// ---------- Zuweisen ----------
const istZa = (d, b) => {
  if (!b || b.typ !== "bestellung" || b.status === "storniert") return false;
  if ((b.daten || {}).fremdleistung) return true;
  return (d.posJe.get(b.id) || []).some((p) => ((d.artikelMap.get(p.artikel_id) || {}).art) === "hofer");
};
// FA und Arbeitsgang je Position (wie daten/za.js zaZuordnung, ohne Abhängigkeit)
const faVon = (b, p) => {
  const k = (b && b.daten) || {}, q = (p && p.daten) || {};
  // Aus dem Gewatec übernommene Bestellungen tragen den FA nur in der Position
  // (daten.gewatec.faid, wie im ZA-Fenster), 15.12.2026: Protokoll fand die Bestellung sonst nicht
  return String(q.fa_nr || k.fa_nr || String(((q.gewatec || {}).faid) || "").trim() || "");
};
const faNrVonBestellung = (d, b) => {
  const nrn = (d.posJe.get(b.id) || []).map((p) => faVon(b, p)).filter(Boolean);
  if (nrn.length) return nrn[0];
  const fa = (b.daten || {}).fa_id && d.belegMap.get(b.daten.fa_id);
  return fa ? String(fa.nr) : "";
};
const bestellungenVonFa = (d, faNr) => {
  const fa = d.belege.find((b) => b.typ === "fertigung" && String(b.nr) === String(faNr));
  return d.belege.filter((b) => istZa(d, b) && ((fa && (b.daten || {}).fa_id === fa.id)
    || (d.posJe.get(b.id) || []).some((p) => faVon(b, p) === String(faNr))));
};
// Eingegangen je Bestellung: letzter Eingang und ob noch etwas offen ist
function eingangStand(d, b) {
  const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id);
  let letzter = "", offen = false;
  pos.forEach((p) => {
    const ein = d.bewegungen.filter((x) => x.position_id === p.id && x.art === "eingang");
    const menge = ein.reduce((s, x) => s + Math.abs(Number(x.menge) || 0), 0);
    if (menge < (Number(p.menge) || 0)) offen = true;
    ein.forEach((x) => { const t = String(x.am || ""); if (t > letzter) letzter = t; });
  });
  return { letzter, offen: offen && b.status !== "abgeschlossen" };
}
// Bei mehreren Bestellungen ZA extern zum FA: die, deren Teile gerade zurückkommen.
// Zuerst die zuletzt eingegangene der letzten 14 Tage, sonst die älteste noch offene,
// sonst die neuste.
export function besteBestellung(d, liste) {
  if (liste.length <= 1) return liste[0] || null;
  const st = liste.map((b) => ({ b, ...eingangStand(d, b) }));
  const grenze = new Date(Date.now() - 14 * 86400000).toISOString();
  const kuerzlich = st.filter((x) => x.letzter && x.letzter >= grenze).sort((a, b) => b.letzter.localeCompare(a.letzter));
  if (kuerzlich.length) return kuerzlich[0].b;
  const offen = st.filter((x) => x.offen).sort((a, b) => String(a.b.datum || "").localeCompare(String(b.b.datum || "")));
  if (offen.length) return offen[0].b;
  return st.sort((a, b) => String(b.b.datum || "").localeCompare(String(a.b.datum || "")))[0].b;
}

// erg: { fa, be, nummern } → { zustand, fa_nr, be_nr, beleg_id, notiz }
export function zuordnen(d, erg) {
  const mitBe = (b, wie) => {
    const fa = faNrVonBestellung(d, b);
    return { zustand: "zugewiesen", fa_nr: fa || null, be_nr: String(b.nr), beleg_id: b.id, notiz: wie };
  };
  const mitFa = (faNr, wie) => {
    const liste = bestellungenVonFa(d, faNr);
    const b = besteBestellung(d, liste);
    if (!b) return { zustand: "zugewiesen", fa_nr: String(faNr), be_nr: null, beleg_id: null, notiz: wie + ", keine Bestellung ZA extern zum FA" };
    return { ...mitBe(b, wie), fa_nr: String(faNr),
      notiz: wie + (liste.length > 1 ? ", " + liste.length + " Bestellungen ZA extern zum FA, die passendste gewählt" : "") };
  };
  const beNr = (nr) => d.belege.find((b) => istZa(d, b) && String(b.nr) === String(nr));
  const faDa = (nr) => d.belege.some((b) => b.typ === "fertigung" && String(b.nr) === String(nr));
  if (erg && erg.be) { const b = beNr(erg.be); if (b) return mitBe(b, "QR-Code Bestellung"); }
  if (erg && erg.fa) return mitFa(erg.fa, "QR-Code Begleitblatt");
  const nummern = (erg && erg.nummern) || [];
  for (const n of nummern) { const b = beNr(n); if (b) return mitBe(b, "Bestellnummer im Text"); }
  for (const n of nummern) if (faDa(n)) return mitFa(n, "FA Nr. im Text");
  return { zustand: "unklar", fa_nr: null, be_nr: null, beleg_id: null,
    notiz: nummern.length ? "Keine passende Nummer gefunden (" + nummern.slice(0, 6).join(", ") + ")" : "Kein QR-Code und keine Nummer erkannt" };
}

// ---------- Datei lesen ----------
const SEITEN_HOECHSTENS = 8;

async function seitenBilder(blob) {
  const istPdf = blob.type === "application/pdf" || (await blob.slice(0, 5).text()) === "%PDF-";
  if (!istPdf) {
    const bild = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bild.width; c.height = bild.height;
    c.getContext("2d").drawImage(bild, 0, 0);
    return [c];
  }
  const { pdfjs } = await import("../teile/PdfAnsicht.jsx");
  const lib = await pdfjs();
  const aufgabe = lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
  const doc = await aufgabe.promise;
  const aus = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, SEITEN_HOECHSTENS); i++) {
      const seite = await doc.getPage(i);
      // 200 Punkte je Zoll: genug für QR-Code und Schrift, eine A4-Seite rund 1650 × 2340 Punkte
      const v = seite.getViewport({ scale: 200 / 72 });
      const c = document.createElement("canvas");
      c.width = Math.floor(v.width); c.height = Math.floor(v.height);
      const g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await seite.render({ canvasContext: g, viewport: v, canvas: c }).promise;
      aus.push(c);
    }
  } finally { aufgabe.destroy(); }
  return aus;
}

async function qrAufSeite(jsQR, c) {
  const g = c.getContext("2d", { willReadFrequently: true });
  const versuch = (x, y, w, h) => {
    const bild = g.getImageData(x, y, w, h);
    const r = jsQR(bild.data, w, h, { inversionAttempts: "dontInvert" });
    return r && qrDeuten(r.data);
  };
  // Ganze Seite, dann das obere Drittel (dort steht der Code), dann die Seite gedreht
  // (quer eingelegt) über die Hälften
  const schnell = versuch(0, 0, c.width, c.height)
    || versuch(0, 0, c.width, Math.floor(c.height / 3))
    || versuch(0, Math.floor(c.height / 2), c.width, c.height - Math.floor(c.height / 2));
  if (schnell) return schnell;
  // 15.12.2026: Der kleine QR-Code oben rechts auf dem FA-Begleitblatt wird auf einem
  // Scan (Begleitblatt und Protokoll auf einer Seite) auf der ganzen Seite nicht gefunden,
  // in einem Ausschnitt aber schon. Darum die Seite in überlappenden Kacheln absuchen
  // (gut ein Drittel der Seitenbreite, halb überlappend, oben zuerst).
  const s = Math.floor(Math.min(c.width, c.height) * 0.35), schritt = Math.floor(s / 2);
  for (let y = 0; y < c.height; y += schritt) {
    for (let x = 0; x < c.width; x += schritt) {
      const w = Math.min(s, c.width - x), h = Math.min(s, c.height - y);
      if (w < s / 2 || h < s / 2) continue;
      const q = versuch(x, y, w, h);
      if (q) return q;
    }
  }
  return null;
}

// → { fa, be, nummern, seite } (seite: 1 = erste, Seite des Begleitblatts)
export async function protokollLesen(blob, { texterkennung = true } = {}) {
  const seiten = await seitenBilder(blob);
  const { default: jsQR } = await import("jsqr");
  try {
    for (let i = 0; i < seiten.length; i++) {
      const q = await qrAufSeite(jsQR, seiten[i]);
      if (q) return { ...q, nummern: [], seite: i + 1 };
    }
    if (!texterkennung) return { nummern: [], seite: null };
    // Älteres Begleitblatt ohne QR-Code: Text der ersten zwei Seiten lesen
    const { mitTexterkennung } = await import("./bestellFoto.js");
    const nummern = [];
    let seite = null;
    await mitTexterkennung(null, async (w) => {
      for (let i = 0; i < Math.min(seiten.length, 2); i++) {
        const r = await w.recognize(seiten[i]);
        const text = (r && r.data && r.data.text) || "";
        const n = nummernAusText(text);
        if (n.length && /Fertigungsauftrag|Begleitblatt|FA Nr|Bestell/i.test(text) && seite == null) seite = i + 1;
        n.forEach((x) => { if (!nummern.includes(x)) nummern.push(x); });
      }
    });
    return { nummern, seite };
  } finally { seiten.forEach((c) => { c.width = c.height = 0; }); }
}

// ---------- Durchgang: neue Protokolle lesen und zuweisen ----------
let laeuft = null;
export function zuweisenDurchgang(opt = {}) {
  if (laeuft) return laeuft;
  laeuft = (async () => {
    let n = 0;
    try {
      const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, name, url").eq("zustand", "neu")
        .order("erstellt_am", { ascending: true }).limit(opt.hoechstens || 10), 15000, "Lieferantenprotokolle");
      if (r.error) throw r.error;
      const neu = r.data || [];
      if (!neu.length) return 0;
      const { allesLaden } = await import("./erp.js");
      const d = await allesLaden();
      for (const z of neu) {
        let werte;
        try {
          const a = await fetch(z.url);
          if (!a.ok) throw new Error("Datei nicht erreichbar (" + a.status + ")");
          const erg = await protokollLesen(await a.blob());
          werte = { ...zuordnen(d, erg), erkannt: erg.fa || erg.be ? "qr" : erg.nummern.length ? "text" : null, begleit_seite: erg.seite || null };
        } catch (f) {
          werte = { zustand: "unklar", notiz: "Lesen ging nicht: " + ((f && f.message) || f) };
        }
        const u = await alt.zeitlimit(alt.db.from(TABELLE).update({ ...werte, geaendert_am: new Date().toISOString(), geaendert_von: "automatisch" })
          .eq("id", z.id).eq("zustand", "neu"), 15000, "Lieferantenprotokoll zuweisen");
        if (u.error) throw u.error;
        n++;
      }
      if (n) window.dispatchEvent(new Event("hofer-za-protokolle"));
    } catch (f) {
      if (!fehltTabelle(f)) console.warn("Lieferantenprotokolle ZA:", f);
    } finally { laeuft = null; }
    return n;
  })();
  return laeuft;
}

// Im Hintergrund auf einem PC mit Schreibrecht Logistik (wie die Lieferpositionen)
let takt = null;
export function zaProtokollWaechter() {
  if (takt) return;
  if (window.TEST) { window.TEST.zaProtokolleZuweisen = () => zuweisenDurchgang(); return; }
  const los = async () => {
    try {
      if (!alt.db || !alt.profil || alt.istExtern() || document.body.classList.contains("pad-offen")) return;
      if (window.innerWidth < 900 || /iPad|iPhone|Android/i.test(navigator.userAgent)) return;
      const { erpDarfSchreiben, gruppenLaden } = await import("./erpRechte.js");
      if ((alt.profil.einstellungen || {}).erpGruppe) await gruppenLaden().catch(() => {});
      if (!erpDarfSchreiben("logistik")) return;
      await zuweisenDurchgang();
    } catch (_) { /* nächstes Mal */ }
  };
  takt = setInterval(los, 5 * 60000);
  setTimeout(los, 120000);
}

// ---------- Lesen für die Anzeige ----------
export async function protokolleLesen({ faNrn, beNrn } = {}) {
  let q = alt.db.from(TABELLE).select("*").order("erstellt_am", { ascending: false });
  if (faNrn) q = q.in("fa_nr", faNrn.map(String));
  else if (beNrn) q = q.in("be_nr", beNrn.map(String));
  else q = q.limit(500);
  const r = await alt.zeitlimit(q, 15000, "Lieferantenprotokolle");
  if (r.error) throw r.error;
  return r.data || [];
}
