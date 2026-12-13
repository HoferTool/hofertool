// Test ERP: Indexwechsel auf offene Belege und Lager übertragen (Wunsch Patrick
// 13. Dezember 2026: „bei der index änderung eines artikels, muss ein fenster
// aufgehen, wo alles geändert wird. Aufträge/Bestellungen/FA's/Lagerbestände“,
// „bei mehreren offenen aufträgen etc. muss jede position individuell markiert
// werden können“).
// Nach dem neuen Index zeigt ein Fenster alle offenen Positionen von Aufträgen,
// Bestellungen und Fertigungsaufträgen sowie den Lagerbestand, die noch den
// alten Index tragen. Jede Zeile hat ein Häkchen (Vorgabe: alle an). Erledigte
// oder stornierte Belege bleiben unverändert, sie stehen gar nicht in der Liste.
// Positionen bekommen den neuen Index in daten.idx; der Lagerbestand wird als
// Umbuchung vom alten auf den neuen Index gebucht (gleiche Charge, gleicher
// Platz), so bleibt in den Lagerbewegungen sichtbar, was wann umgestellt wurde.
import { useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster, KF, GTabelle } from "./Stamm.jsx";
import {
  allesLaden, aendern, buchen, zahl, mengeText, datumText, artikelText, partnerText, bestand, lagerName, BELEGTYP,
} from "../../daten/erp.js";
import { erledigt } from "./Cockpit.jsx";

const TYPEN = ["auftrag", "bestellung", "fertigung"];
const istText = { auftrag: "Geliefert", bestellung: "Eingegangen", fertigung: "Fertig" };

// Offene Positionen und Lagerbestand mit dem alten Index
export function indexBetroffene(d, artikelId, altIdx) {
  const pos = d.positionen.filter((p) => p.artikel_id === artikelId)
    .map((p) => ({ p, b: d.belegMap.get(p.beleg_id) }))
    .filter(({ b }) => b && TYPEN.includes(b.typ) && b.status !== "storniert" && b.status !== "abgeschlossen")
    .filter(({ p }) => String(((p.daten || {}).idx) ?? altIdx) === altIdx)
    .map(({ p, b }) => ({ p, b, ist: erledigt(d, b.typ, p), soll: zahl(p.menge) }))
    .filter((x) => x.ist < x.soll - 1e-9)
    .sort((x, y) => TYPEN.indexOf(x.b.typ) - TYPEN.indexOf(y.b.typ) || (x.b.datum || "").localeCompare(y.b.datum || "") || (x.p.pos || 0) - (y.p.pos || 0));
  const lager = bestand(d, artikelId).filter((e) => String(e.idx || "") === altIdx && e.menge > 1e-9);
  return { pos, lager };
}

// Positionen und Bewegungen ohne eigenen Index zählen zum Index des Artikels.
// Bevor der Artikel den neuen Index trägt, bekommen sie den alten fest, sonst
// wanderten erledigte Belege und nicht gewählte Zeilen still mit.
async function altenIndexFestschreiben(d, a, altIdx) {
  for (const p of d.positionen.filter((x) => x.artikel_id === a.id && (x.daten || {}).idx == null)) {
    await aendern("erp_positionen", p.id, { daten: { ...(p.daten || {}), idx: altIdx } });
  }
  if (d.bewegungen.some((x) => x.artikel_id === a.id && x.idx == null)) {
    try {
      await alt.zeitlimit(alt.db.from("erp_bewegungen").update({ idx: altIdx }).eq("artikel_id", a.id).is("idx", null), 10000, "erp_bewegungen");
    } catch (e) { alt.fehlerMerken("Indexwechsel", alt.fehlertext(e)); }
  }
}

// Vor dem Speichern des neuen Index aufrufen (der Artikel trägt noch den alten).
// Liest frisch aus der Datenbank, die Liste im Fenster kann älter sein.
export async function indexVorbereiten(a) {
  const altIdx = String(a.idx || "");
  await altenIndexFestschreiben(await allesLaden(), a, altIdx);
  return altIdx;
}

// Nach dem Speichern: Fenster öffnen, wenn etwas betroffen ist. fertig() kommt nach dem Schliessen.
export async function indexWechselOeffnen(a, altIdx, neuIdx, fertig) {
  const d = await allesLaden();
  const { pos, lager } = indexBetroffene(d, a.id, altIdx);
  if (!pos.length && !lager.length) {
    alt.meldung("Keine offenen Aufträge, Bestellungen, FAs oder Lagerbestand mit Index „" + (altIdx || "–") + "“.", "gut");
    if (fertig) await fertig();
    return;
  }
  fensterOeffnen((zu) => <IndexWechsel d={d} a={d.artikelMap.get(a.id) || a} altIdx={altIdx} neuIdx={neuIdx} pos={pos} lager={lager}
    zu={async () => { zu(); if (fertig) await fertig(); }} />);
}

const lagerKey = (e) => "L|" + e.charge + "|" + (e.lager_id || "");

function IndexWechsel({ d, a, altIdx, neuIdx, pos, lager, zu }) {
  const [an, setAn] = useState(() => new Set([...pos.map((x) => x.p.id), ...lager.map(lagerKey)]));
  const [laeuft, setLaeuft] = useState(false);
  const umschalten = (k) => setAn((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const gruppe = (keys, ein) => setAn((s) => { const n = new Set(s); keys.forEach((k) => (ein ? n.add(k) : n.delete(k))); return n; });
  const haken = (k) => <input type="checkbox" checked={an.has(k)} readOnly data-idx-haken={k} />;

  const los = async () => {
    setLaeuft(true);
    let nPos = 0, nLager = 0;
    try {
      for (const { p } of pos) {
        if (!an.has(p.id)) continue;
        await aendern("erp_positionen", p.id, { daten: { ...(p.daten || {}), idx: neuIdx } });
        nPos++;
      }
      const vermerk = "Indexwechsel " + (altIdx || "–") + " → " + (neuIdx || "–");
      for (const e of lager) {
        if (!an.has(lagerKey(e))) continue;
        const gemeinsam = { artikel_id: a.id, charge: e.charge, lager_id: e.lager_id, art: "umbuchung", notiz: vermerk };
        await buchen({ ...gemeinsam, idx: altIdx, menge: -e.menge, herkunft: "→ Ind. " + (neuIdx || "–") });
        await buchen({ ...gemeinsam, idx: neuIdx, menge: e.menge, herkunft: "von Ind. " + (altIdx || "–") });
        nLager++;
      }
      alt.meldung("Auf Index " + (neuIdx || "–") + " umgestellt: " + nPos + (nPos === 1 ? " Position" : " Positionen")
        + ", " + nLager + (nLager === 1 ? " Lagerbestand." : " Lagerbestände."), "gut");
      await zu();
    } catch (err) {
      alt.meldung(alt.fehlertext(err) + (nPos || nLager ? " (bis dahin umgestellt: " + nPos + " Positionen, " + nLager + " Lagerbestände)" : ""), "fehler");
      setLaeuft(false);
    }
  };

  const kopf = <>
    <KF label="Artikel" nurLesen wert={artikelText({ ...a, idx: "" })} breit />
    <KF label="Alter Index" nurLesen wert={altIdx || "–"} />
    <KF label="Neuer Index" nurLesen wert={neuIdx || "–"} />
  </>;
  const anzahl = an.size;

  return (
    <GFenster titel={"Index " + (altIdx || "–") + " → " + (neuIdx || "–") + " übertragen"} kopf={kopf} zu={zu} attr={{ "data-erp-indexwechsel": a.nr }}
      fuss={<>
        <span className="klein">Erledigte Belege bleiben unverändert. Nicht angehakte Zeilen behalten den Index „{altIdx || "–"}“.</span>
        <span className="gf-fuss__luecke" />
        <button className="knopf knopf--still" data-nein="" disabled={laeuft} onClick={zu}>Nichts umstellen</button>
        <button className="knopf knopf--haupt" data-idx-los="" disabled={laeuft || !anzahl} onClick={los}>
          {laeuft ? "Stellt um …" : anzahl + " umstellen"}</button>
      </>}>
      {TYPEN.map((typ) => {
        const z = pos.filter((x) => x.b.typ === typ);
        if (!z.length) return null;
        const keys = z.map((x) => x.p.id);
        const alleAn = keys.every((k) => an.has(k));
        return <section key={typ} className="gf-abschnitt" data-idx-teil={typ}>
          <h3>{BELEGTYP[typ].mehr} <small>{keys.filter((k) => an.has(k)).length} von {z.length} gewählt</small>{" "}
            <button className="knopf knopf--klein" onClick={() => gruppe(keys, !alleAn)}>{alleAn ? "Keine" : "Alle"}</button></h3>
          <GTabelle kopf={["", BELEGTYP[typ].name, "Pos", "Datum", BELEGTYP[typ].partner === "lieferant" ? "Lieferant" : "Kunde", "Termin", "Menge", istText[typ], "Offen"]}
            rechts={[6, 7, 8]}
            zeilen={z.map(({ p, b, ist, soll }) => ({ key: p.id, klick: () => umschalten(p.id), klasse: an.has(p.id) ? "" : "erp-blass",
              zellen: [haken(p.id), <b>{b.nr}</b>, p.pos, datumText(b.datum), partnerText(d.partnerMap.get(b.partner_id)),
                p.termin ? datumText(p.termin) : "", mengeText(soll), mengeText(ist), mengeText(Math.max(0, soll - ist))] }))} />
        </section>;
      })}
      {lager.length > 0 && (() => {
        const keys = lager.map(lagerKey);
        const alleAn = keys.every((k) => an.has(k));
        return <section className="gf-abschnitt" data-idx-teil="lager">
          <h3>Lagerbestand <small>{keys.filter((k) => an.has(k)).length} von {lager.length} gewählt</small>{" "}
            <button className="knopf knopf--klein" onClick={() => gruppe(keys, !alleAn)}>{alleAn ? "Keine" : "Alle"}</button></h3>
          <GTabelle kopf={["", "Charge", "Lagerart", "Lagerplatz", "Menge"]} rechts={[4]}
            zeilen={lager.map((e) => { const l = d.lagerMap.get(e.lager_id); const k = lagerKey(e);
              return { key: k, klick: () => umschalten(k), klasse: an.has(k) ? "" : "erp-blass",
                zellen: [haken(k), e.charge, l ? l.lagerart : "–", l ? l.platz || lagerName(l) : "–", mengeText(e.menge) + " " + (a.einheit || "")] }; })} />
        </section>;
      })()}
    </GFenster>
  );
}
