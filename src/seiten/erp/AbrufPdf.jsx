// =================================================================
//  ABRUFE AUS PDF EINTRAGEN (seit 1.1301.0)
//  Wunsch Patrick 17. Dezember 2026: „für unseren hauptkunden (Faulhaber)
//  abrufbestellungen automatisch in den lieferplan eintragen … das pdf in
//  ein fenster ziehen … gleich einen index abgleich machen“; neue Abrufe
//  „nicht ersetzen nur zufügen“.
//  Ablauf: PDF hineinziehen → Bestellung lesen (abrufPdf.js) → Auftrag über
//  „Ihre Bestellung“ = Kontrakt-Nr. suchen, Position über Ident-Nr. bzw.
//  Zeichnung → Auftrag geht im Bearbeiten auf, Fälligkeit eingefügt und Menge
//  von „auf Abruf“ abgezogen, PDF als Bestellung angehängt, oben die Prüfung
//  (Index, Zeichnung, Preis, offene Menge). Gespeichert wird erst mit Speichern.
// =================================================================
import { useState, useEffect } from "react";
import { kalkulationVonAussen } from "../Kalkulation.jsx";
import { kalkPreiseText } from "../../daten/kalkulation.js";
import { erpBereichDarf } from "../../daten/erpRechte.js";
import { alt } from "../../bruecke.jsx";
import { mengeText, kwText, posIdx, posPe, identNr, zahl, partnerText, artikelText } from "../../daten/erp.js";
import { abrufLesen, abrufBemerkung, abrufSchonDa, abrufEinfuegen, SEITE, OCR } from "../../daten/abrufPdf.js";
import { belegOeffnen, belegStand } from "./Belege.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster, KF, GTabelle } from "./Stamm.jsx";
import { ZeichnungVorschau } from "./ArtikelFenster.jsx";
import { datumText } from "../../daten/erp.js";


const nurZiffern = (s) => String(s || "").replace(/\D/g, "");
const gleich = (a, b) => String(a || "").trim().toUpperCase() === String(b || "").trim().toUpperCase();

async function pdfZeilen(datei) {
  const { pdfjs } = await import("../../teile/PdfAnsicht.jsx");
  const { zeilenAusStuecken } = await import("../../daten/kreditoren.js");
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await datei.arrayBuffer()), isEvalSupported: false }).promise;
  const zeilen = [];
  try {
    // SEITE dazwischen, damit eine beigelegte Zeichnung für sich gelesen wird
    for (let i = 1; i <= doc.numPages; i++) {
      if (i > 1) zeilen.push(SEITE);
      const seite = await doc.getPage(i);
      const tz = zeilenAusStuecken((await seite.getTextContent()).items);
      // Faulhaber legt die Zeichnung als reine Vektorgrafik ohne Text bei (Kontrakt 4600021308): dann
      // das Schriftfeld unten rechts mit der Texterkennung lesen, nur dort steht der Index („Revison C“)
      if (i > 1 && tz.join("").replace(/\s/g, "").length < 20) {
        try { const o = await schriftfeldLesen(seite); if (o.length) zeilen.push(OCR, ...o); } catch (f) { /* ohne Zeichnung weiter */ }
      } else zeilen.push(...tz);
    }
  } finally { try { doc.destroy(); } catch (f) { /* egal */ } }
  return zeilen;
}

// Schriftfeld einer Zeichnungsseite (rechte Hälfte, unterstes Viertel) gross rendern und lesen
async function schriftfeldLesen(seite) {
  const v0 = seite.getViewport({ scale: 1 });
  const skala = Math.min(4, 4200 / Math.max(v0.width, v0.height));
  const v = seite.getViewport({ scale: skala });
  const c = document.createElement("canvas");
  c.width = Math.round(v.width); c.height = Math.round(v.height);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await seite.render({ canvasContext: ctx, viewport: v }).promise;
  const x = Math.round(c.width * 0.5), y = Math.round(c.height * 0.75);
  const aus = document.createElement("canvas");
  aus.width = c.width - x; aus.height = c.height - y;
  aus.getContext("2d").drawImage(c, x, y, aus.width, aus.height, 0, 0, aus.width, aus.height);
  const { mitTexterkennung } = await import("../../daten/bestellFoto.js");
  const r = await mitTexterkennung(null, (w) => w.recognize(aus));
  return String((r && r.data && r.data.text) || "").split(/\n/).map((t) => t.trim()).filter(Boolean);
}

// Passt die Position zur Material-/Zeichnungsnummer des Kunden?
function posPasst(d, p, ap) {
  const a = d.artikelMap.get(p.artikel_id);
  if (!a) return false;
  const nrn = [identNr(a), a.zeichnung, (a.daten || {}).ident].filter(Boolean).map((x) => String(x).trim());
  return nrn.some((n) => gleich(n, ap.material) || (ap.zeichnung && gleich(n, ap.zeichnung)));
}

// Auftrag und Position zum Abruf suchen
function zuordnen(d, ap) {
  const auftraege = d.belege.filter((b) => b.typ === "auftrag" && b.status !== "storniert");
  const k = nurZiffern(ap.kontrakt);
  let kand = k ? auftraege.filter((b) => nurZiffern((b.daten || {}).ihre_nr) === k) : [];
  let ueberNr = true;
  // Ohne passenden Kontrakt: offene Rahmenaufträge eines Kunden „Faulhaber“ mit diesem Artikel
  // (bei 2026007070 steht „400021164“ statt „4600021164“)
  if (!kand.length) {
    ueberNr = false;
    kand = auftraege.filter((b) => b.status !== "abgeschlossen" && b.art === "rahmen"
      && /faulhaber/i.test(partnerText(d.partnerMap.get(b.partner_id)) || "")
      && (d.posJe.get(b.id) || []).some((p) => posPasst(d, p, ap)));
  }
  const treffer = [];
  for (const b of kand) {
    const pos = (d.posJe.get(b.id) || []).filter((p) => p.artikel_id || p.text);
    let p = pos.filter((x) => posPasst(d, x, ap));
    if (p.length > 1 && ap.kontraktPos) p = p.filter((x) => Number(x.pos) * 10 === ap.kontraktPos || Number(x.pos) === ap.kontraktPos).concat(p).slice(0, 1);
    if (!p.length && pos.length === 1) p = pos;
    if (!p.length && ap.kontraktPos) p = pos.filter((x) => Number(x.pos) * 10 === ap.kontraktPos);
    if (p.length) treffer.push({ b, p: p[0], ueberNr });
  }
  return treffer;
}

// Vorschau einer Zeile: was eingetragen wird und was nicht passt
function pruefen(d, r, ap, datei) {
  const zeile = { datei, r, ap, rot: [], gelb: [] };
  if (!ap.kontrakt) zeile.gelb.push("Kein „Abruf zu Kontrakt“ im PDF");
  if (!(ap.menge > 0)) zeile.rot.push("Menge nicht gelesen");
  if (!ap.termin) zeile.rot.push("Liefertermin nicht gelesen");
  const t = zuordnen(d, ap);
  if (!t.length) { zeile.rot.push("Kein Auftrag mit „Ihre Bestellung“ " + (ap.kontrakt || "?") + " und Artikel " + ap.material); return zeile; }
  const { b, p, ueberNr } = t[0];
  if (t.length > 1) zeile.gelb.push("Mehrere Aufträge passen, genommen: " + b.nr);
  if (!ueberNr) zeile.gelb.push("Kontrakt " + ap.kontrakt + " steht in keinem Auftrag, gefunden über den Artikel (Ihre Bestellung: " + ((b.daten || {}).ihre_nr || "leer") + ")");
  zeile.b = b; zeile.p = p;
  const a = d.artikelMap.get(p.artikel_id);
  zeile.a = a;
  const abr = (p.daten || {}).abrufe || [];
  zeile.bemerkung = abrufBemerkung(r, ap);
  // Index-Abgleich: Index der Position, sonst des Artikels
  const idx = posIdx(d, p);
  zeile.idx = idx;
  if (ap.index && !gleich(ap.index, idx)) zeile.rot.push("Index: Faulhaber verlangt " + ap.index + ", Auftrag hat " + (idx || "keinen"));
  if (ap.index && a && a.idx && !gleich(a.idx, idx) && !gleich(ap.index, a.idx)) zeile.gelb.push("Artikel steht auf Index " + a.idx);
  // Preis je Stück vergleichen
  const unser = zahl(p.preis) / (posPe(p) || 1), ihr = ap.preis / (ap.pe || 1);
  if (ap.preis && zahl(p.preis) && Math.abs(unser - ihr) > 0.00005) zeile.gelb.push("Preis: PDF " + ap.preis + " " + (ap.waehrung || "") + " / " + ap.pe + ", Auftrag " + p.preis + " / " + (posPe(p) || 1));
  if (abrufSchonDa(abr, r.bestellnr, ap.pos)) { zeile.rot.push("Schon eingetragen"); zeile.schonDa = true; return zeile; }
  const neu = abrufEinfuegen(abr, { termin: ap.termin, kw: kwText(ap.termin), menge: ap.menge, bemerkung: zeile.bemerkung });
  const vorher = abr.find((x) => x.abruf);
  zeile.abrufVorher = vorher ? zahl(vorher.menge) : null;
  zeile.abrufNachher = neu.restAbruf;
  if (vorher && zahl(vorher.menge) < ap.menge) zeile.rot.push("Nur noch " + mengeText(zahl(vorher.menge)) + " auf Abruf");
  if (!vorher) zeile.gelb.push("Keine Zeile „auf Abruf“: die Menge der Position wird grösser");
  if (ap.offen != null && neu.restAbruf != null && neu.restAbruf !== ap.offen) zeile.gelb.push("Faulhaber offen " + mengeText(ap.offen) + ", bei uns danach " + mengeText(neu.restAbruf) + " auf Abruf");
  return zeile;
}

// Knopf in der Liste der Aufträge: PDF hineinziehen oder wählen. Für jeden gefundenen Auftrag geht
// das Auftragsfenster im Bearbeiten auf, die neue Fälligkeit steht schon im Lieferplan (nicht gespeichert)
// und das PDF hängt als Bestellung an (Patrick: „ich will, dass der lieferplan mit der angefügten
// fälligkeit offen bleibt, damit ich noch überprüfen kann“; „die bestellung auch gleich anhängen“)
export function AbrufAblage({ d, aussen }) {
  const [ueber, setUeber] = useState(false);
  const [lesen, setLesen] = useState(false);
  // PDF-Leser schon beim Hereinziehen laden, nicht erst beim Loslassen (Patrick: „etwas träge“)
  useEffect(() => {
    const vorladen = (e) => { if ([...((e.dataTransfer && e.dataTransfer.types) || [])].includes("Files")) { import("../../teile/PdfAnsicht.jsx").then((m) => m.pdfjs()).catch(() => {}); import("../../daten/kreditoren.js").catch(() => {}); } };
    window.addEventListener("dragenter", vorladen, { once: true });
    return () => window.removeEventListener("dragenter", vorladen);
  }, []);
  const los = async (liste) => { setLesen(true); try { await abrufPdfLesen(d, aussen, liste); } finally { setLesen(false); } };
  return (
    <label className={"erp-abruf-pdf" + (ueber ? " erp-abruf-pdf--ueber" : "")} data-abruf-ablage="" data-ohne-korb=""
      title="Faulhaber-PDF hierher ziehen oder wählen: Abruf (45… mit Kontrakt) kommt in den Lieferplan des Rahmens, Einzelbestellung (45… ohne Kontrakt) und Mengenkontrakt (46…) werden ein neuer Auftrag"
      onDragOver={(e) => { e.preventDefault(); setUeber(true); }} onDragLeave={() => setUeber(false)}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); setUeber(false); los(e.dataTransfer && e.dataTransfer.files); }}>
      📄 {lesen ? "PDF wird gelesen …" : "Bestellung PDF hier hineinziehen"}
      <input type="file" accept=".pdf,application/pdf" multiple hidden data-abruf-datei=""
        onChange={(e) => { const l = [...(e.target.files || [])]; e.target.value = ""; los(l); }} />
    </label>
  );
}

export async function abrufPdfLesen(d, aussen, liste) {
  const pdfs = [...(liste || [])].filter((f) => /\.pdf$/i.test(f.name || "") || f.type === "application/pdf");
  if (!pdfs.length) { alt.meldung("Bitte ein PDF nehmen.", "warn"); return; }
  for (const f of pdfs) {
    let zeilen;
    try {
      const r = abrufLesen(await pdfZeilen(f));
      if (!r.positionen.length) { alt.meldung(f.name + ": keine Bestellposition im PDF gefunden.", "fehler"); continue; }
      zeilen = r.positionen.map((ap) => pruefen(d, r, ap, f.name));
    } catch (e) { alt.meldung(f.name + ": PDF nicht lesbar: " + alt.fehlertext(e), "fehler"); continue; }
    // Einzelbestellung ohne „Abruf zu Kontrakt“ (seit 1.1305.0): eigenes Fenster mit Artikel,
    // früheren Aufträgen und Index-Abgleich, von dort „Auftrag erstellen“
    const einzeln = zeilen.filter((z) => !z.ap.kontrakt || z.r.kontrakt);
    if (einzeln.length) einzelOeffnen(d, aussen, f, einzeln[0].r, einzeln.map((z) => z.ap));
    zeilen = zeilen.filter((z) => z.ap.kontrakt && !z.r.kontrakt);
    const ohne = zeilen.filter((z) => !z.b || z.schonDa);
    ohne.forEach((z) => alt.meldung(f.name + (z.ap.pos ? " Pos. " + z.ap.pos : "") + ": " + z.rot.join(", "), z.schonDa ? "warn" : "fehler"));
    // Je Auftrag ein Fenster, mit allen Positionen dieses PDFs
    const je = new Map();
    zeilen.filter((z) => z.b && !z.schonDa).forEach((z) => { if (!je.has(z.b.id)) je.set(z.b.id, []); je.get(z.b.id).push(z); });
    for (const [, zz] of je) {
      belegOeffnen(d, aussen || (() => {}), zz[0].b, null, null, {
        datei: f,
        zeilen: zz.map((z) => ({ posId: z.p.id, pos: z.p.pos, neu: { termin: z.ap.termin, kw: kwText(z.ap.termin), menge: z.ap.menge, bemerkung: z.bemerkung },
          rot: z.rot, gelb: z.gelb, indexPdf: z.ap.index, indexWir: z.idx, abrufVorher: z.abrufVorher, abrufNachher: z.abrufNachher })),
      });
    }
  }
}

// =================================================================
//  EINZELBESTELLUNG OHNE RAHMEN (seit 1.1305.0)
//  Patrick 18. Dezember 2026: „es gibt von faulhaber auch einzelbestellungen,
//  welche nicht auf einen rahmen lauten. wenn ich so eine hineinziehe, möchte
//  ich, dass ein fenster aufgeht, wo ich sehe um welchen artikel es sich
//  handelt, und welche früheren aufträge bestehen. mach auch gleich einen
//  index check. ich will dann sagen können: auftrag erstellen. eröffne mir dann
//  den auftrag, befülle die fälligkeit und lass den lieferplan offen, damit ich
//  ändern kann. die bestellung auch gleich anhängen.“
//  Vorbild: Auftrag 2026007133 aus PO 4501079989 (Kunde, Bestelldatum, Ihre
//  Bestellung, Ihr Zeichen, Preis pro Stk, eine Fälligkeit ohne Bemerkung).
// =================================================================

// Hofer-Artikel zur Material-/Zeichnungsnummer des Kunden; bei mehreren der mit passendem Index zuerst
export function artikelZurBestellung(d, ap) {
  const l = d.artikel.filter((a) => a.art === "hofer" && a.aktiv !== false && [identNr(a), a.zeichnung, (a.daten || {}).ident].filter(Boolean)
    .some((n) => gleich(n, ap.material) || (ap.zeichnung && gleich(n, ap.zeichnung))));
  return l.sort((x, y) => (gleich(y.idx, ap.index) ? 1 : 0) - (gleich(x.idx, ap.index) ? 1 : 0) || (gleich(identNr(y), ap.material) ? 1 : 0) - (gleich(identNr(x), ap.material) ? 1 : 0));
}

// Alle Auftragspositionen dieses Artikels, neueste zuerst
function fruehereAuftraege(d, a) {
  if (!a) return [];
  const l = [];
  for (const b of d.belege) {
    if (b.typ !== "auftrag") continue;
    for (const p of d.posJe.get(b.id) || []) if (p.artikel_id === a.id) l.push({ b, p });
  }
  return l.sort((x, y) => String(y.b.datum || "").localeCompare(String(x.b.datum || "")) || String(y.b.nr).localeCompare(String(x.b.nr)));
}

// Kunde: der des letzten Auftrags dieses Artikels, sonst der Kunde am Artikel, sonst ein Kunde „Faulhaber“
function kundeFuer(d, a, frueher) {
  if (frueher.length && frueher[0].b.partner_id) return frueher[0].b.partner_id;
  if (a && a.kunde_id) return a.kunde_id;
  const f = d.partner.find((x) => x.art === "kunde" && x.aktiv !== false && /faulhaber/i.test(x.name || ""));
  return f ? f.id : "";
}

// Preis wie im Vorbild pro Stk (656,00 / 100 → 6.56); geht das nicht glatt auf 4 Stellen, bleibt die PE des PDFs
export function preisProStk(ap) {
  const pe = ap.pe || 1, je = ap.preis / pe;
  if (pe === 1 || Math.abs(Math.round(je * 10000) - je * 10000) < 1e-6) return { preis: Math.round(je * 10000) / 10000, pe: 1 };
  return { preis: ap.preis, pe };
}

function einzelOeffnen(d, aussen, datei, r, positionen) {
  fensterOeffnen((zu) => <EinzelFenster d={d} aussen={aussen || (() => {})} datei={datei} r={r} positionen={positionen} zu={zu} />);
}

function EinzelFenster({ d, aussen, datei, r, positionen, zu }) {
  // Je Position der gewählte Artikel (bei mehreren Treffern wählbar)
  const [wahl, setWahl] = useState(() => positionen.map((ap) => (artikelZurBestellung(d, ap)[0] || {}).id || ""));
  const schon = d.belege.filter((b) => b.typ === "auftrag" && b.status !== "storniert" && nurZiffern((b.daten || {}).ihre_nr) === nurZiffern(r.bestellnr));
  const infos = positionen.map((ap, i) => {
    const kand = artikelZurBestellung(d, ap);
    const a = d.artikelMap.get(wahl[i]) || null;
    const frueher = fruehereAuftraege(d, a);
    return { ap, kand, a, frueher };
  });
  const fehlt = infos.some((x) => !x.a);
  const rahmen = !!r.kontrakt;
  const kunde = d.partnerMap.get(kundeFuer(d, infos[0] && infos[0].a, (infos[0] && infos[0].frueher) || []));

  const erstellen = () => {
    if (fehlt) { alt.meldung("Zu jeder Position braucht es einen Artikel.", "warn"); return; }
    const pos = infos.map(({ ap, a }) => {
      const pr = preisProStk(ap);
      const termin = rahmen ? "" : ap.termin || r.liefertermin || "";
      // Mengenkontrakt: die ganze Menge „auf Abruf“ bis Laufzeitende (Patrick: „setzte die gesamtmenge auf abruf“)
      const lp = rahmen ? { termin: "", kw: "", abruf: true, bis: r.laufzeitEnde || "", menge: ap.menge, bemerkung: "" }
        : { termin, kw: termin ? kwText(termin) : "", menge: ap.menge, bemerkung: "" };
      return { artikel_id: a.id, text: "", menge: ap.menge, einheit: a.einheit || "Stk", preis: pr.preis, termin, termin_kw: "",
        daten: { pe: pr.pe, idx: a.idx || "", abrufe: [lp] } };
    });
    const vorlage = { typ: "auftrag", art: rahmen ? "rahmen" : "einzel", partner_id: kunde ? kunde.id : "", status: "offen",
      daten: { ihre_nr: r.bestellnr, ihre_datum: r.datum || "", ...(r.zeichen ? { zeichen: r.zeichen } : {}) }, positionen: pos };
    zu();
    belegOeffnen(d, aussen, null, vorlage, null, {
      datei, neuerAuftrag: true, rahmen,
      zeilen: infos.map(({ ap, a }) => ({ pos: 0, neu: rahmen ? { abruf: true, bis: r.laufzeitEnde || "", menge: ap.menge, bemerkung: "" }
        : { termin: ap.termin || r.liefertermin, kw: kwText(ap.termin || r.liefertermin), menge: ap.menge, bemerkung: "" },
        rot: [], gelb: [], indexPdf: ap.index, indexWir: a.idx || "" })),
    });
  };

  return (
    <GFenster titel={(rahmen ? "Mengenkontrakt " + r.bestellnr + " (neuer Rahmenauftrag)" : "Einzelbestellung " + r.bestellnr + " (ohne Rahmen)")} zu={zu} attr={{ "data-erp-einzel": r.bestellnr }}
      kopf={<>
        <KF label="Bestellung" nurLesen wert={<b>{r.bestellnr}</b>} />
        <KF label="Bestelldatum" nurLesen wert={datumText(r.datum)} />
        <KF label="Kunde" nurLesen wert={kunde ? partnerText(kunde) : <span className="erp-abruf-hinweis--rot">nicht gefunden, im Auftrag wählen</span>} />
        <KF label="Ihr Zeichen" nurLesen wert={r.zeichen || "–"} />
        {rahmen && <KF label="Laufzeit bis" nurLesen wert={datumText(r.laufzeitEnde)} />}
        <KF label="PDF" nurLesen wert={datei.name} />
      </>}
      fuss={<>
        <button className="knopf knopf--still" data-nein="" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" data-erp-einzel-erstellen="" disabled={fehlt} onClick={erstellen}>{rahmen ? "Rahmenauftrag erstellen" : "Auftrag erstellen"}</button>
      </>}>
      {schon.length > 0 && <div className="erp-abruf-hinweis" data-erp-einzel-schon="">
        <div className="erp-abruf-hinweis--rot">✕ Diese Bestellung steht schon in {schon.map((b) => "Auftrag " + b.nr).join(", ")}.</div>
        {schon.map((b) => <button key={b.id} className="knopf knopf--klein" onClick={() => { zu(); belegOeffnen(d, aussen, b); }}>Auftrag {b.nr} öffnen</button>)}
      </div>}
      {infos.map(({ ap, kand, a, frueher }, i) => {
        const idxGleich = a && gleich(ap.index, a.idx);
        const pr = preisProStk(ap);
        const letzter = frueher[0];
        const preisAlt = letzter ? zahl(letzter.p.preis) / (posPe(letzter.p) || 1) : null;
        const indexe = ((a && a.daten && a.daten.indexe) || []).map((x) => x.idx).filter(Boolean);
        return (
          <div key={i} className="erp-einzel" data-erp-einzel-pos={ap.pos}>
            <div className="erp-einzel__oben">
              <div className="erp-einzel__angaben">
                <h3>Pos. {ap.pos}: {ap.material} · {ap.bezeichnung}</h3>
                <div>Menge <b>{mengeText(ap.menge)} {ap.einheit === "ST" ? "Stk" : ap.einheit}</b>{rahmen ? <> · auf Abruf bis <b>{datumText(r.laufzeitEnde)}</b></>
                  : <> · Liefertermin <b>{datumText(ap.termin || r.liefertermin)}</b> (KW {kwText(ap.termin || r.liefertermin)})</>}
                  {" "}· Preis <b>{ap.preis} {ap.waehrung || "CHF"}</b>{ap.pe > 1 ? " / " + ap.pe + " Stk" : " / Stk"}{pr.pe === 1 && ap.pe > 1 ? " = " + pr.preis + " pro Stk" : ""}</div>
                {kand.length > 1 && <label className="klein">Artikel:{" "}
                  <select value={wahl[i]} data-erp-einzel-artikel="" onChange={(e) => setWahl((w) => w.map((x, j) => (j === i ? e.target.value : x)))}>
                    {kand.map((k) => <option key={k.id} value={k.id}>{artikelText(k)}</option>)}
                  </select></label>}
                {a ? <div className="erp-einzel__artikel" data-erp-einzel-gefunden="">
                  <div>Artikel <b>{a.nr}</b> · {a.bezeichnung || ""}</div>
                  <div>Zeichnung {a.zeichnung || "–"} · Ident-Nr. Kunde {identNr(a) || "–"}</div>
                </div> : <div className="erp-abruf-hinweis--rot" data-erp-einzel-gefunden="nein">✕ Kein Hofer-Artikel mit Ident-Nr. oder Zeichnung {ap.material}{ap.zeichnung && ap.zeichnung !== ap.material ? " / " + ap.zeichnung : ""}. Zuerst den Artikel anlegen.</div>}
                {a && <div className={"erp-einzel__index " + (idxGleich ? "erp-einzel__index--gut" : "erp-einzel__index--rot")} data-erp-abruf-index={idxGleich ? "gleich" : "anders"}>
                  Index-Check: PDF <b>{ap.index || "–"}</b>{ap.indexQuelle ? " (aus " + ap.indexQuelle + ")" : ""}, Artikel <b>{a.idx || "–"}</b> {idxGleich ? "✓ gleich" : "✕ anders"}
                  {indexe.length > 0 && <span className="klein"> · frühere Indexe {indexe.join(", ")}</span>}</div>}
                {a && <ZeichnungIndex a={a} />}
                {preisAlt != null && Math.abs(preisAlt - ap.preis / (ap.pe || 1)) > 0.00005 && <div className="erp-abruf-hinweis--gelb">! Preis: letzter Auftrag {letzter.b.nr} {Math.round(preisAlt * 10000) / 10000} pro Stk, PDF {Math.round(ap.preis / (ap.pe || 1) * 10000) / 10000} pro Stk</div>}
              </div>
              {a && a.nr && <div className="erp-einzel__zeichnung"><ZeichnungVorschau nr={a.nr} titel={a.nr} /></div>}
            </div>
            {a && !rahmen && <KalkListe nr={a.nr} />}
            {a && <>
              <h4>Frühere Aufträge ({frueher.length})</h4>
              <GTabelle name="erp-einzel-frueher" leer="Noch kein Auftrag mit diesem Artikel."
                kopf={["Auftrag", "Datum", "Ihre Bestellung", "Art", "Index", "Menge", "Preis pro Stk", "Termin", "Stand"]} rechts={[5, 6]}
                zeilen={frueher.slice(0, 50).map(({ b, p }) => {
                  const st = belegStand(d, b);
                  return { key: p.id, klick: () => belegOeffnen(d, aussen, b),
                    zellen: [b.nr, datumText(b.datum), (b.daten || {}).ihre_nr || "", b.art === "rahmen" ? "Rahmen" : "Einzel", posIdx(d, p) || "",
                      mengeText(p.menge), String(Math.round(zahl(p.preis) / (posPe(p) || 1) * 10000) / 10000), p.termin ? datumText(p.termin) : "",
                      <span className={"erp-schild " + st[1]}>{st[0]}</span>] };
                })} />
            </>}
          </div>);
      })}
    </GFenster>
  );
}

// Kalkulationen zum Artikel (seit 1.1305.0, Patrick 18. Dezember 2026: „bei einzelbestellungen kannst du
// mir auch gleich die liste der bestehenden kalkulationen anzeigen, wenn ich auf eine draufklicke, öffnet
// sie sich“). Dieselbe Abfrage wie im Artikelfenster an der Artikel-Nr.
function KalkListe({ nr }) {
  const darf = erpBereichDarf("kalk");
  const [l, setL] = useState(null);
  useEffect(() => {
    if (!nr || !darf) return undefined;
    let weg = false;
    alt.zeitlimit(alt.db.from("kalkulationen").select("id, nr, kunde, artikel, geaendert_am, vorschau")
      .ilike("artikel", "%" + nr + "%").order("geaendert_am", { ascending: false }).limit(100), 10000, "Kalkulationen")
      .then((r) => { if (!weg) setL(r.error ? { fehler: r.error } : r.data || []); }, (f) => { if (!weg) setL({ fehler: f }); });
    return () => { weg = true; };
  }, [nr, darf]);
  if (!darf) return null;
  const liste = Array.isArray(l) ? l : [];
  return (<>
    <h4>Kalkulationen ({l ? liste.length : "…"})</h4>
    {!l ? <div className="klein">Kalkulationen werden geladen …</div>
      : l.fehler ? <div className="erp-abruf-hinweis--gelb">! Kalkulationen nicht ladbar: {alt.fehlertext ? alt.fehlertext(l.fehler) : String(l.fehler)}</div>
        : <div data-erp-einzel-kalk=""><GTabelle name="erp-einzel-kalk" leer={"Keine Kalkulation zu " + nr + "."}
          kopf={["Kalkulation", "Kunde", "Artikel", "Geändert", "Preise"]}
          zeilen={liste.map((k) => ({ key: k.id, klick: () => {
            window.dispatchEvent(new CustomEvent("hofer-erp-reiter", { detail: "kalk" }));
            kalkulationVonAussen(k.id);
          }, zellen: [k.nr || "ohne Nr.", k.kunde || "", k.artikel || "", k.geaendert_am ? datumText(k.geaendert_am.slice(0, 10)) : "", kalkPreiseText(k.vorschau) || ""] }))} /></div>}
  </>);
}

// Index der hinterlegten Zeichnung im ERP (hoco_parts.index_nr) gegen den Artikel (seit 1.1305.5, Patrick
// 18. Dezember 2026: „schauen ob der index im artikel mit dem index in der aktuellen zeichnung im erp
// übereinstimmt und warnen falls nicht“). Die Zeichnungen sind meist Scans, darum der Index aus den Stammdaten.
function ZeichnungIndex({ a }) {
  const [z, setZ] = useState(undefined);
  useEffect(() => {
    let weg = false;
    alt.zeitlimit(alt.db.from("hoco_parts").select("index_nr, zeichnung_url").eq("hoco_nr", a.nr).maybeSingle(), 8000, "Zeichnung")
      .then((r) => { if (!weg) setZ(r.error ? null : r.data || null); }, () => { if (!weg) setZ(null); });
    return () => { weg = true; };
  }, [a.nr]);
  if (z === undefined) return null;
  const zi = String((z && z.index_nr) || "").trim();
  if (!z || !z.zeichnung_url) return <div className="erp-abruf-hinweis--gelb" data-erp-einzel-zindex="fehlt">! Keine Zeichnung im ERP hinterlegt</div>;
  if (!zi) return <div className="erp-abruf-hinweis--gelb" data-erp-einzel-zindex="leer">! Zeichnung im ERP ohne Index</div>;
  return gleich(zi, a.idx)
    ? <div className="klein" data-erp-einzel-zindex="gleich">Zeichnung im ERP: Index {zi} ✓</div>
    : <div className="erp-abruf-hinweis--rot" data-erp-einzel-zindex="anders">✕ Zeichnung im ERP hat Index {zi}, Artikel {a.idx || "–"}</div>;
}
