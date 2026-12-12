// Preisvorschläge beim Erfassen einer Auftragsposition (seit 1.1197.0, Wunsch Patrick
// 12. Dezember 2026: „wenn ich im auftrag anlegen auf das preis eingabefeld klicke, sollen
// die bekannten preise mit den mengen in einer liste angezeigt werden. die kommen aus
// bestehenden aufträgen und den kalkulationen. wenn ich noch nicht ins preisfeld geklickt
// habe und zuerst die fälligkeiten befülle, soll mir auf grund der gesamtmenge ein
// vorschlag gemacht werden“).
//
// Quellen: Preisliste des Artikels (Staffeln aus der Kalkulation), die Kalkulationen zur
// Artikel-Nr. (Vorschau mit Mengen und Preisen je Staffel) und alle Auftragspositionen des
// Artikels, echte und aus dem Gewatec (wie „Bisherige Preise aus Aufträgen“ im Artikel).
import { useState, useEffect, useMemo } from "react";
import { alt } from "../../bruecke.jsx";
import { zahl, chf, mengeText, datumText, partnerText, posPe, preisliste, peKurz } from "../../daten/erp.js";
import { erpBereichDarf } from "../../daten/erpRechte.js";
import { useGewatecBelege, gwPositionen, gwPartner } from "./GewatecBelege.jsx";

// Kalkulationen je Artikel-Nr. nur einmal holen, solange das Fenster offen ist
const kalkVorrat = new Map();
function kalkHolen(nr) {
  if (!kalkVorrat.has(nr)) {
    const p = alt.zeitlimit(alt.db.from("kalkulationen").select("id, nr, artikel, geaendert_am, vorschau")
      .ilike("artikel", "%" + nr + "%").order("geaendert_am", { ascending: false }).limit(50), 10000, "Kalkulationen")
      .then((r) => (r.error ? [] : r.data || []), () => []);
    kalkVorrat.set(nr, p);
    // nach 5 Minuten wieder frisch, damit neue Kalkulationen auch kommen
    setTimeout(() => kalkVorrat.delete(nr), 300000);
  }
  return kalkVorrat.get(nr);
}

// typ: "auftrag" (Verkaufspreise: Preisliste, Kalkulationen, Aufträge) oder "bestellung"
// (Einkaufspreise: nur bisherige Bestellungen, seit 1.1198.0, Patrick 12. Dezember 2026: „alles was
// wir hier für den auftrag machen, soll auch bei bestellungen einfliessen“)
export function usePreisQuellen(d, a, an, typ = "auftrag") {
  const verkauf = typ === "auftrag";
  const nr = verkauf && a && a.art === "hofer" ? String(a.nr || "").trim() : "";
  const kalkDarf = erpBereichDarf("kalk");
  const [kalks, setKalks] = useState(null);
  useEffect(() => {
    if (!an || !nr || !kalkDarf) { setKalks([]); return undefined; }
    let weg = false;
    setKalks(null);
    kalkHolen(nr).then((l) => { if (!weg) setKalks(l); });
    return () => { weg = true; };
  }, [an, nr, kalkDarf]);
  const gw = useGewatecBelege({ an: !!(an && a), typen: [typ], artikelId: a && a.id, anzahl: 500 });

  const liste = useMemo(() => {
    if (!a) return [];
    const raus = [];
    const pl = verkauf ? preisliste(a) : { staffeln: [] };
    pl.staffeln.forEach((s, i) => raus.push({ key: "pl" + i, art: "kalk", menge: s.ab, preis: s.preis, pe: pl.pe, waehrung: "CHF",
      datum: (pl.uebernommen_am || pl.geaendert_am || "").slice(0, 10), herkunft: "Preisliste" + (pl.kalkulation_nr ? " (Kalk. " + pl.kalkulation_nr + ")" : "") }));
    // Nur Kalkulationen, deren Artikel genau diese Nr. nennt (ilike findet auch 10789-01070)
    const genau = new RegExp("(^|[^0-9])" + nr.replace(/[^0-9A-Za-z]/g, (c) => "\\" + c) + "($|[^0-9])");
    for (const k of kalks || []) {
      if (!genau.test(String(k.artikel || ""))) continue;
      const v = k.vorschau || {};
      const m = v.mengen || [];
      const p = Array.isArray(v.preise) && v.preise.length === m.length ? v.preise : m.map((_, i) => (i === 0 ? v.preis : null));
      m.forEach((menge, i) => {
        if (p[i] == null) return;
        raus.push({ key: "k" + k.id + ":" + i, art: "kalk", menge, preis: Number(p[i]), pe: Number(v.pe) || 1, waehrung: v.waehrung || "CHF",
          datum: (k.geaendert_am || "").slice(0, 10), herkunft: "Kalkulation " + (k.nr || "") });
      });
    }
    d.positionen.filter((p) => p.artikel_id === a.id && p.preis != null && p.preis !== "").forEach((p) => {
      const b = d.belegMap.get(p.beleg_id);
      if (!b || b.typ !== typ || b.status === "storniert") return;
      raus.push({ key: p.id, art: "auftrag", menge: zahl(p.menge), preis: Number(p.preis), pe: posPe(p), waehrung: "CHF",
        datum: b.datum || "", herkunft: (verkauf ? "Auftrag " : "Bestellung ") + b.nr + " · " + partnerText(d.partnerMap.get(b.partner_id)) });
    });
    gwPositionen(d, gw.zeilen).forEach((z) => {
      if (z.preis == null || (z.daten && z.daten.storniert)) return;
      raus.push({ key: "gw" + z.gw_key, art: "auftrag", menge: zahl(z.menge), preis: Number(z.preis), pe: Number(z.preis_pro) || 1, waehrung: "CHF",
        datum: z.datum || "", herkunft: (verkauf ? "Auftrag " : "Bestellung ") + z.nr + " · " + gwPartner(d, z) + " (Gewatec)" });
    });
    return raus.filter((x) => Number.isFinite(x.preis));
  }, [a, d, kalks, gw.zeilen, nr, typ]);
  return { liste, laedt: kalks === null || gw.laedt };
}

// Passender Preis zur Menge: der bekannte Preis mit der nächstgelegenen Menge (im
// Verhältnis, 900 liegt näher bei 1'000 als bei 500), bei gleich nahen der neuste.
// Nur CHF; Kalkulationen in Fremdwährung zeigt die Liste, schlägt sie aber nicht vor.
export function besterPreis(liste, menge) {
  const m = zahl(menge);
  if (!(m > 0)) return null;
  let best = null, bestAbst = Infinity;
  for (const x of liste) {
    if (x.waehrung !== "CHF" || !(x.menge > 0)) continue;
    const abst = Math.abs(Math.log(x.menge / m));
    if (abst < bestAbst - 1e-9 || (Math.abs(abst - bestAbst) < 1e-9 && x.datum > best.datum)) { best = x; bestAbst = abst; }
  }
  return best;
}

// Preisfeld mit Liste der bekannten Preise beim Antippen. waehlen(x) übernimmt einen Preis.
// feld: das eigentliche Eingabefeld (Feld in der Positionsliste, KF im Positionsfenster).
// Der Vorschlag nach Menge steht nur in der grünen Info unter dem Feld, nie im Feld selbst
// (Patrick 12. Dezember 2026: „der vorgeschlagene preis darf nicht in das feld geschrieben
// werden, sondern nur bei der vorschlag info angezeigt werden“, seit 1.1197.2); Antippen der
// Info übernimmt ihn. Hat der Artikel eine Preisliste, setzt diese wie bisher den Preis.
export function PreisFeld({ d, typ = "auftrag", artikelId, menge, preis, pe, auto, herkunft, feld, waehlen }) {
  const a = d.artikelMap.get(artikelId);
  const [offen, setOffen] = useState(false);
  const q = usePreisQuellen(d, a, true, typ);
  const leer = preis === "" || preis == null;
  const best = besterPreis(q.liste, menge);
  const ohneStaffel = typ !== "auftrag" || !a || !preisliste(a).staffeln.length;
  const gleich = best && !leer && zahl(preis) === best.preis && zahl(pe || 1) === best.pe;
  const vorschlag = a && ohneStaffel && best && !gleich ? best : null;

  const zeilen = useMemo(() => {
    const kalk = q.liste.filter((x) => x.art === "kalk").sort((x, y) => x.menge - y.menge || y.datum.localeCompare(x.datum));
    const auf = q.liste.filter((x) => x.art === "auftrag").sort((x, y) => y.datum.localeCompare(x.datum) || y.menge - x.menge);
    return { kalk, auf };
  }, [q.liste]);

  const zeile = (x) => (
    <button type="button" key={x.key} className={"erp-pv__zeile" + (best && best.key === x.key ? " erp-pv__zeile--passend" : "")}
      data-erp-pv-zeile={x.art} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
      onClick={() => { waehlen(x); setOffen(false); }}>
      <span className="erp-pv__menge">{mengeText(x.menge)} Stk</span>
      <b className="erp-pv__preis">{chf(x.preis)}{x.waehrung !== "CHF" ? " " + x.waehrung : ""}{x.pe > 1 ? " " + peKurz(x.pe) : ""}</b>
      <span className="erp-pv__herkunft">{x.herkunft}{x.datum ? " · " + datumText(x.datum) : ""}</span>
    </button>
  );
  return <>
    <div className="erp-pv__huelle" onFocus={() => { if (a) setOffen(true); }} onBlur={() => setOffen(false)}
      onKeyDown={(e) => { if (e.key === "Escape" && offen) { e.preventDefault(); e.stopPropagation(); setOffen(false); } }}>
      {feld}
      {vorschlag ? <button type="button" className="feldhinweis erp-pv__hinweis erp-pv__hinweis--knopf" data-erp-pv-hinweis=""
        title="Vorschlag übernehmen" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
        onClick={() => { waehlen(vorschlag); setOffen(false); }}>
        Vorschlag: <b>{chf(vorschlag.preis)}{vorschlag.pe > 1 ? " " + peKurz(vorschlag.pe) : ""}</b> ({vorschlagText(vorschlag)}) · übernehmen</button>
        : auto && herkunft && !leer && herkunft.startsWith("Preisliste")
          ? <span className="feldhinweis erp-pv__hinweis" data-erp-pv-hinweis="">Preis aus {herkunft}</span> : null}
    </div>
    {offen && <div className="erp-pv" data-erp-preisvorschlaege="">
      <div className="erp-pv__titel">Bekannte Preise{q.laedt ? " …" : ""}{zahl(menge) > 0 ? " · passend zu " + mengeText(zahl(menge)) + " Stk markiert" : ""}</div>
      {zeilen.kalk.length > 0 && <><div className="erp-pv__gruppe">Kalkulation / Preisliste</div>{zeilen.kalk.map(zeile)}</>}
      {zeilen.auf.length > 0 && <><div className="erp-pv__gruppe">{typ === "auftrag" ? "Bisherige Aufträge" : "Bisherige Bestellungen"}</div>{zeilen.auf.slice(0, 60).map(zeile)}</>}
      {!q.laedt && !q.liste.length && <div className="erp-pv__leer">Noch keine Preise zu diesem Artikel.</div>}
    </div>}
  </>;
}

export const vorschlagText = (x) => mengeText(x.menge) + " Stk aus " + x.herkunft;
