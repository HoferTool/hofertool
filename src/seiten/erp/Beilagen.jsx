// =================================================================
//  BEILAGEN ZUM LIEFERSCHEIN (seit 1.974.0)
//  Patrick 30. November 2026: „im bereich logistik, wenn ein lieferschein
//  angelegt wird, soll gefragt werden, welche dokumente mitgedruckt werden
//  sollen. Rohmaterialzertifikat, Prüfbericht, Spezielle Prüfberichte“.
//  Je Lieferschein-Position ist die Charge die FA-Nummer. Dazu gehören:
//   - Rohmaterialzertifikate der Bestellungen dieses FA (Zertifikate.jsx)
//   - Prüfprotokolle aus QS → Prüfberichte mit dieser FA-Nummer
//   - spezielle Prüfberichte: „kommt noch, sie werden am FA oder Auftrag
//     hängen“. Abgemacht: Dateien in daten.dokumente des FA- oder
//     Auftrags-Belegs ([{ name, url }]); sobald es die gibt, erscheinen sie hier.
//  Seit 1.980.0 kreuzt es nach dem Kunden vor (Artikel → Vorschriften, sonst Kunde → Beilagen).
//  Alles Angekreuzte kommt als Seiten hinter den Lieferschein, in die
//  Vorschau bzw. auf den Drucker des Lieferscheins (Druckeinstellungen).
// =================================================================
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster } from "./Stamm.jsx";
import { zertifikateLesen, faBestellungen } from "./Zertifikate.jsx";
import { lsDruckenMit, lsDrucken } from "./formulare.js";
import { pdfSeitenAlsJpg } from "../../teile/poolDruck.js";
import { endkontrolleStand } from "../../daten/endkontrolleStand.js";

export function beilagenFragen(d, ls) {
  fensterOeffnen((zu) => <Beilagen d={d} ls={ls} zu={zu} />);
}

const istPdf = (name) => /\.pdf($|\?)/i.test(String(name || ""));
const datum = (t) => (t ? new Date(t).toLocaleDateString("de-CH") : "");

// Alles, was zu den FAs des Lieferscheins gehört
async function beilagenSuchen(d, ls) {
  const pos = (d.positionen || []).filter((p) => p.beleg_id === ls.id);
  const fas = [...new Set(pos.map((p) => (p.daten || {}).charge).filter(Boolean))];
  const liste = [];
  let endHinweis = [];
  // Rohmaterialzertifikate
  const beNrn = new Set();
  for (const nr of fas) {
    const fa = (d.belege || []).find((b) => b.typ === "fertigung" && b.nr === nr);
    if (fa) (await faBestellungen(d, fa)).forEach((n) => beNrn.add(n));
  }
  try {
    const zs = await zertifikateLesen([...beNrn]);
    // Mehrere an derselben Bestellung (Rahmen mit Abrufen, mehrere Chargen des
    // Lieferanten): alle zeigen, keines vorwählen, man hakt das richtige an
    // (Patrick 30. November 2026: „bei bestellungen mit rahmen … mehrere auf versch. abrufpositionen“)
    const jeBe = new Map(); zs.forEach((z) => jeBe.set(z.be_nr, (jeBe.get(z.be_nr) || 0) + 1));
    zs.forEach((z) => liste.push({ id: "z" + z.id, art: "zert", titel: z.name || "Zertifikat",
      info: "Bestellung " + z.be_nr + (z.pos != null ? " Pos. " + z.pos : "") + (z.charge ? " · Charge " + z.charge : "")
        + (jeBe.get(z.be_nr) > 1 ? " · eines von " + jeBe.get(z.be_nr) + ", bitte wählen" : ""),
      url: z.url, an: jeBe.get(z.be_nr) === 1 }));
  } catch (e) { /* ohne Tabelle keine Zertifikate */ }
  // Prüfprotokolle
  if (fas.length) {
    try {
      const r = await alt.zeitlimit(alt.db.from("pruefprotokolle").select("*").in("fa_nr", fas), 15000, "Prüfprotokolle");
      const { artName } = await import("../../daten/pruefbericht.js");
      // Hinweis QS (seit 1.1179.0): Endkontrolle je FA offen oder n.i.O.; sperrt nicht
      endHinweis = fas.map((f) => [f, endkontrolleStand(((r && r.data) || []).filter((p) => String(p.fa_nr) === String(f)))]).filter(([, x]) => x.stand !== "ok");
      // Offene LL fertiger Aufträge sind erledigt und gehen gleich mit (seit 1.979.0)
      try { const { llFertigeAbschliessen } = await import("../qs/Pruefberichte.jsx"); await llFertigeAbschliessen((r && r.data) || []); } catch (e) { /* bleibt offen */ }
      ((r && r.data) || []).sort((a, b) => String(a.erstellt_am).localeCompare(String(b.erstellt_am))).forEach((w) => liste.push({
        id: "p" + w.id, art: "pruef", titel: artName(w.kopf || {}).name + " FA " + w.fa_nr,
        info: (w.abgeschlossen_am ? "abgeschlossen " + datum(w.abgeschlossen_am) : "noch offen, im aktuellen Stand") + (w.entscheid ? " · " + w.entscheid : ""),
        // Auch noch nicht freigegebene gehen im aktuellen Stand mit (1.1168.0, Patrick 10. Dezember 2026:
        // „kannst du sie auch anzeigen, wenn sie noch nicht fertig und freigegeben sind? einfach im
        // aktuellen status zum anzeigen und drucken. dasselbe bei der lieferscheinerstellung vor dem drucken“)
        protokoll: w, an: true }));
    } catch (e) { /* ohne Tabelle keine Protokolle */ }
  }
  // Lieferantenprotokolle ZA extern (seit 1.1186.0): eingescannt mit dem Begleitblatt; die Seite mit dem
  // Begleitblatt geht nicht mit (begleit_seite). Nicht vorgekreuzt: man wählt, was der Kunde bekommt.
  if (fas.length) {
    try {
      const r = await alt.zeitlimit(alt.db.from("za_protokolle").select("*").in("fa_nr", fas), 15000, "Lieferantenprotokolle");
      ((r && r.data) || []).sort((a, b) => String(a.erstellt_am).localeCompare(String(b.erstellt_am))).forEach((w) => liste.push({
        id: "l" + w.id, art: "za", titel: w.name || "Lieferantenprotokoll", url: w.url, ohneSeite: w.begleit_seite || null,
        info: "FA " + w.fa_nr + (w.be_nr ? " · Bestellung ZA " + w.be_nr : "") + (w.begleit_seite ? " · ohne Begleitblatt (Seite " + w.begleit_seite + ")" : ""), an: false }));
    } catch (e) { /* ohne Tabelle keine Lieferantenprotokolle */ }
  }
  // Spezielle Prüfberichte am FA oder am Auftrag
  const belege = [...fas.map((nr) => (d.belege || []).find((b) => b.typ === "fertigung" && b.nr === nr)),
    ...pos.map((p) => { const ap = p.bezug_id && d.posMap.get(p.bezug_id); return ap && d.belegMap.get(ap.beleg_id); })].filter(Boolean);
  const gesehen = new Set();
  for (const b of belege) {
    if (gesehen.has(b.id)) continue; gesehen.add(b.id);
    (((b.daten || {}).dokumente) || []).forEach((x, i) => x && x.url && liste.push({ id: "s" + b.id + "-" + i, art: "spezial",
      titel: x.name || "Prüfbericht", info: (b.typ === "fertigung" ? "FA " : "Auftrag ") + b.nr, url: x.url, an: true }));
  }
  // Was verlangt ist (seit 1.980.0): Artikel → Reiter „Vorschriften“, ohne Eintrag dort der
  // Kunde → Reiter „Beilagen“. Ein Artikel des Lieferscheins, der es verlangt, genügt. Steht
  // nirgends etwas, kreuzt es vor wie bisher.
  const kunde = ((d.partnerMap.get(ls.partner_id) || {}).daten || {}).beilagen;
  const je = pos.map((p) => { const a = d.artikelMap && d.artikelMap.get(p.artikel_id); return ((a && a.daten) || {}).vorschriften; });
  const verlangt = (k) => { const w = je.map((v) => (v && v[k] != null ? !!v[k] : kunde ? !!kunde[k] : null)).filter((x) => x !== null); return w.length ? w.some(Boolean) : null; };
  const kb = { materialattest: verlangt("materialattest"), pruefbericht: verlangt("pruefbericht"), text: (kunde && kunde.text) || "" };
  liste.forEach((x) => {
    if (x.art === "zert" && kb.materialattest === false) x.an = false;
    if (x.art === "pruef" && kb.pruefbericht === false) x.an = false;
  });
  const gesetzt = kb.materialattest !== null || kb.pruefbericht !== null || kb.text;
  return { fas, liste, kunde: gesetzt ? kb : null, endHinweis };
}

// Seiten einer Beilage als Bilder
async function seitenVon(x) {
  if (x.protokoll) {
    const { protokollPdf } = await import("../qs/Pruefberichte.jsx");
    const blob = await protokollPdf(x.protokoll, { kunde: true }); // dem Kunden nur Tabelle 1, ohne Messdaten
    return pdfZuBildern(new Uint8Array(await blob.arrayBuffer()));
  }
  const a = await fetch(x.url);
  if (!a.ok) throw new Error(x.titel + " ist nicht erreichbar");
  const blob = await a.blob();
  if (istPdf(x.url) || istPdf(x.titel) || blob.type === "application/pdf") {
    const seiten = await pdfZuBildern(new Uint8Array(await blob.arrayBuffer()));
    // Lieferantenprotokoll: die eingescannte Seite mit dem Begleitblatt bleibt intern
    return x.ohneSeite && seiten.length > 1 ? seiten.filter((_, i) => i + 1 !== x.ohneSeite) : seiten;
  }
  return [{ blob, quer: false }];
}
async function pdfZuBildern(daten) {
  const { pdfjs } = await import("../../teile/PdfAnsicht.jsx");
  return pdfSeitenAlsJpg(await pdfjs(), daten);
}

// Eine Beilage vor dem Drucken ansehen (Prüfprotokoll so, wie es mitgedruckt wird)
async function ansehen(x) {
  try {
    if (x.protokoll) {
      const { protokollPdf } = await import("../qs/Pruefberichte.jsx");
      const blob = await protokollPdf(x.protokoll, { kunde: true });
      alt.betrachter(URL.createObjectURL(blob), x.titel + ".pdf", true);
    } else alt.betrachter(x.url, x.titel, istPdf(x.url) || istPdf(x.titel));
  } catch (e) { alt.meldung("Ansehen ging nicht: " + ((e && e.message) || e), "fehler"); }
}

const ARTEN = [["zert", "Rohmaterialzertifikate"], ["pruef", "Prüfberichte"], ["spezial", "Spezielle Prüfberichte"], ["za", "Lieferantenprotokolle ZA extern"]];

function Beilagen({ d, ls, zu }) {
  const [st, setSt] = useState(null);
  const [an, setAn] = useState({});
  useEffect(() => {
    let weg = false;
    beilagenSuchen(d, ls).then((s) => { if (!weg) { setSt(s); setAn(Object.fromEntries(s.liste.map((x) => [x.id, x.an]))); } },
      (e) => { if (!weg) setSt({ fas: [], liste: [], fehler: alt.fehlertext ? alt.fehlertext(e) : String(e) }); });
    return () => { weg = true; };
  }, [ls.id]);
  const gewaehlt = st ? st.liste.filter((x) => an[x.id]) : [];
  const drucken = () => {
    zu();
    if (!gewaehlt.length) { lsDrucken(d, ls); return; }
    lsDruckenMit(d, ls, async () => {
      const alle = [];
      for (const x of gewaehlt) {
        try { alle.push(...await seitenVon(x)); }
        catch (e) { alt.meldung(x.titel + " fehlt im Druck: " + ((e && e.message) || e), "warn"); }
      }
      return alle;
    });
  };
  return (
    <GFenster titel={"Lieferschein " + ls.nr + " drucken"} zu={zu} klasse="erp-beilagen" attr={{ "data-erp-beilagen": ls.nr }}
      fuss={<>
        <span className="gf-fuss__luecke" />
        <button type="button" className="knopf knopf--still" data-nein="" onClick={zu}>Nicht drucken</button>
        <button type="button" className="knopf knopf--haupt" data-erp-beilagen-drucken="" data-fokus="" disabled={!st} onClick={drucken}>
          {gewaehlt.length ? "Lieferschein mit " + gewaehlt.length + (gewaehlt.length === 1 ? " Beilage" : " Beilagen") + " drucken" : "Nur Lieferschein drucken"}</button>
      </>}>
      <p>Welche Dokumente sollen mit dem Lieferschein gedruckt werden?</p>
      {!st ? <p data-erp-beilagen-laedt="">Sucht Zertifikate und Prüfberichte {"…"}</p> : <>
        {st.kunde && <p className="erp-beilagen__kunde" data-erp-beilagen-kunde="">Verlangt (Artikel bzw. Kunde): {[
          st.kunde.materialattest && "Materialattest", st.kunde.pruefbericht && "Prüfbericht", st.kunde.text].filter(Boolean).join(", ") || "keine Beilagen"}</p>}
        {st.fehler && <p className="erp-vorschau__warn">{st.fehler}</p>}
        {(st.endHinweis || []).length > 0 && <p className="erp-vorschau__warn" data-erp-beilagen-endkontrolle="">⚠ Hinweis QS: {st.endHinweis.map(([f, x]) => "FA " + f + ": " + x.text).join(" · ")}.</p>}
        {!st.fas.length && <p className="erp-beilagen__leer">Keine Charge mit FA-Nummer im Lieferschein, darum keine Beilagen.</p>}
        {ARTEN.map(([art, name]) => {
          const teil = st.liste.filter((x) => x.art === art);
          if (art === "za" && !teil.length) return null; // nur wo es ZA extern mit Protokoll gab
          return <div key={art} className="erp-beilagen__gruppe" data-erp-beilagen-art={art}>
            <h3>{name}</h3>
            {teil.length ? teil.map((x) => <label key={x.id} className="erp-beilagen__zeile" data-erp-beilage={x.id}>
              <input type="checkbox" checked={!!an[x.id]} onChange={(e) => setAn((a) => ({ ...a, [x.id]: e.target.checked }))} />
              <span><b>{x.titel}</b> <span className="erp-beilagen__info">{x.info}</span></span>
              <button type="button" className="knopf knopf--klein erp-beilagen__ansehen" data-erp-beilage-ansehen={x.id}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); ansehen(x); }}>Ansehen</button>
            </label>)
              : <p className="erp-beilagen__leer">{art === "spezial" ? "Keine am FA oder Auftrag angehängt." : "Keine zu " + (st.fas.length ? "FA " + st.fas.join(", ") : "diesem Lieferschein") + "."}</p>}
          </div>;
        })}
      </>}
    </GFenster>
  );
}
