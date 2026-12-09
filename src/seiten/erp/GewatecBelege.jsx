// =================================================================
//  TEST ERP: alte Belege aus dem Gewatec (seit 1.958.0, Wunsch Patrick
//  28. November 2026: „ich brauche auch einen bezug zu den bestellungen …
//  es wäre jetzt zeit zum alle bewegungsdaten holen“).
//  Rund 62'000 Positionen seit 2016 (Bestellungen, Wareneingänge, Aufträge,
//  Lieferscheine, Rechnungen, Gutschriften) liegen in der eigenen Tabelle
//  erp_belege_gewatec (sql/erp-belege-gewatec.sql). Sie rechnen NIRGENDS mit
//  und werden erst beim Anzeigen geholt, damit das ERP schnell bleibt
//  (Patrick wählte „Als Verlauf zum Ansehen“). Belege, die schon als echte
//  HoferTool-Belege übernommen sind, blendet die App hier aus.
// =================================================================
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster, KF, Gruppe, GTabelle } from "./Stamm.jsx";
import { datumText, chf, mengeText, partnerText } from "../../daten/erp.js";
import { BestellZertifikate } from "./Zertifikate.jsx";

export const GW_TYPEN = {
  bestellung: "Bestellung", wareneingang: "Wareneingang", auftrag: "Auftrag",
  lieferschein: "Lieferschein", rechnung: "Rechnung", gutschrift: "Gutschrift",
};
const SPALTEN = "gw_key, typ, nr, datum, partner_id, partner, artikel_id, artikelcode, text, menge, einheit, preis, preis_pro, betrag, erledigt, charge, bezug, ihre_nr, daten";
const TABELLE = "erp_belege_gewatec";

// Schon als echter Beleg übernommen? Dann nicht doppelt zeigen.
function schonDa(d, typ, nr) {
  if (!d.gwEchte) d.gwEchte = new Set(d.belege.map((b) => b.typ + ":" + b.nr));
  return d.gwEchte.has(typ + ":" + nr);
}
const suchWort = (s) => String(s || "").trim().replace(/[,()*%]/g, " ").split(/\s+/)[0] || "";

// Zeilen holen: je Artikel, je Partner oder je Belegart (Liste).
// fehlt = Tabelle noch nicht auf dem Server (SQL nicht eingespielt).
// offen: nur nicht Erledigtes (z. B. Lieferscheine, die im Gewatec noch nicht verrechnet sind)
// artikelIds: zusätzlich Zeilen dieser Artikel (z. B. Treffer über Kunden-Artikel- oder Zeichnungsnr., seit 1.1053.0)
export function useGewatecBelege({ an, typen, artikelId, partnerId, suche, anzahl, von, bis, offen, artikelIds }) {
  const [st, setSt] = useState({ zeilen: [], mehr: false, laedt: false, fehlt: false });
  const typText = (typen || []).join(",");
  const idText = (artikelIds || []).slice(0, 60).join(",");
  useEffect(() => {
    if (!an || (!artikelId && !partnerId && !typText)) { setSt({ zeilen: [], mehr: false, laedt: false, fehlt: false }); return; }
    let weg = false;
    setSt((v) => ({ ...v, laedt: true }));
    const abfrage = () => {
      let q = alt.db.from(TABELLE).select(SPALTEN);
      if (artikelId) q = q.eq("artikel_id", artikelId);
      if (partnerId) q = q.eq("partner_id", partnerId);
      if (typText) q = typen.length === 1 ? q.eq("typ", typen[0]) : q.in("typ", typen);
      if (von) q = q.gte("datum", von);
      if (bis) q = q.lte("datum", bis);
      if (offen) q = q.eq("erledigt", false);
      const s = suchWort(suche);
      if (s) q = q.or(["nr", "partner", "artikelcode", "text", "charge", "ihre_nr", "bezug"].map((k) => k + ".ilike.*" + s + "*")
        .concat(idText ? ["artikel_id.in.(" + idText + ")"] : []).join(","));
      return q.order("datum", { ascending: false, nullsFirst: false }).order("gw_key", { ascending: false });
    };
    // Der Server gibt höchstens 1'000 Zeilen je Anfrage: darüber seitenweise holen
    (async () => {
      const z = [];
      const SEITE = 1000;
      for (let ab = 0; ab <= anzahl; ab += SEITE) {
        const r = await abfrage().range(ab, Math.min(ab + SEITE, anzahl + 1) - 1);
        if (r.error) throw r.error;
        z.push(...(r.data || []));
        if ((r.data || []).length < Math.min(SEITE, anzahl + 1 - ab)) break;
      }
      return z;
    })().then((z) => {
      if (weg) return;
      setSt({ zeilen: z.slice(0, anzahl), mehr: z.length > anzahl, laedt: false, fehlt: false });
    }, () => { if (!weg) setSt({ zeilen: [], mehr: false, laedt: false, fehlt: true }); });
    return () => { weg = true; };
  }, [an, typText, artikelId, partnerId, suche, anzahl, von, bis, offen, idText]);
  return st;
}

// Positionen zu Belegen zusammenfassen (Reihenfolge wie geholt, neuste oben)
export function gwBelege(d, zeilen) {
  const m = new Map();
  for (const z of zeilen) {
    if (schonDa(d, z.typ, z.nr)) continue;
    const k = z.typ + ":" + z.nr;
    if (!m.has(k)) m.set(k, { key: "gw" + k, typ: z.typ, nr: z.nr, datum: z.datum, partner_id: z.partner_id, partner: z.partner, pos: [] });
    m.get(k).pos.push(z);
  }
  return [...m.values()];
}
export const gwPositionen = (d, zeilen) => zeilen.filter((z) => !schonDa(d, z.typ, z.nr));

export function gwPartner(d, z) {
  const p = z.partner_id && d.partnerMap.get(z.partner_id);
  return p ? partnerText(p) : z.partner || "–";
}
export function gwArtikel(d, z) {
  const a = z.artikel_id && d.artikelMap.get(z.artikel_id);
  return a ? a.nr : z.artikelcode || z.text || "";
}
export const gwBetrag = (z) => (z.betrag != null ? Number(z.betrag)
  : z.preis != null && z.menge != null ? Number(z.menge) * Number(z.preis) / (Number(z.preis_pro) || 1) : null);
export const gwSumme = (pos) => pos.reduce((s, z) => s + (gwBetrag(z) || 0), 0);
export const mitPreisGw = (typ) => typ !== "lieferschein";
export function gwStand(b) {
  if (b.typ === "bestellung") return b.pos.every((z) => z.erledigt) ? "erledigt" : "offen im Gewatec";
  if (b.pos.some((z) => z.daten && z.daten.storniert)) return "storniert";
  return "Gewatec";
}

// Häkchen „Gewatec-Verlauf“ mit Anzahl, für Listen und Reiter
export function GwHaken({ an, setAn, st, name }) {
  return <label className="feld-haken" data-erp-gw-haken={name || ""} title="Alte Belege aus dem Gewatec seit 2016, nur zum Ansehen">
    <input type="checkbox" checked={an} onChange={(e) => setAn(e.target.checked)} />
    <span>Gewatec-Verlauf{an && st && st.laedt ? " …" : ""}</span>
  </label>;
}
export function GwHinweis({ st, mehr }) {
  if (st.fehlt) return <p className="klein" data-erp-gw-fehlt="">Der Gewatec-Verlauf ist auf dem Server noch nicht eingerichtet (sql/erp-belege-gewatec.sql).</p>;
  if (st.mehr) return <p className="klein"><button type="button" className="knopf knopf--klein" data-erp-gw-mehr="" onClick={mehr}>Mehr aus dem Gewatec zeigen</button></p>;
  return null;
}

// ---------- Fenster eines alten Belegs (nur lesen) ----------
export function gwBelegOeffnen(d, typ, nr) {
  fensterOeffnen((zu) => <GwBelegFenster d={d} typ={typ} nr={nr} zu={zu} />);
}

function GwBelegFenster({ d, typ, nr, zu }) {
  const [pos, setPos] = useState(null);
  const [folge, setFolge] = useState([]);
  useEffect(() => {
    let weg = false;
    alt.db.from(TABELLE).select(SPALTEN).eq("typ", typ).eq("nr", nr).order("gw_key").then((r) => { if (!weg) setPos(r.data || []); });
    // Bezug: zur Bestellung die Wareneingänge, zum Auftrag die Lieferscheine, zum Lieferschein die Rechnungen
    const nach = { bestellung: ["wareneingang", "bezug"], auftrag: ["lieferschein", "bezug"], lieferschein: ["rechnung", "bezug"] }[typ];
    if (nach) alt.db.from(TABELLE).select(SPALTEN).eq("typ", nach[0]).eq(nach[1], nr).order("datum").then((r) => { if (!weg) setFolge(r.data || []); });
    return () => { weg = true; };
  }, [typ, nr]);
  const p = pos || [];
  const erste = p[0] || {};
  const name = GW_TYPEN[typ] || typ;
  const preis = mitPreisGw(typ);
  const bezugTyp = { lieferschein: "auftrag", rechnung: "lieferschein", gutschrift: "lieferschein", wareneingang: "bestellung" }[typ];
  const bezugNr = erste.bezug;
  const bezugEcht = bezugNr && bezugTyp && d.belege.find((b) => b.typ === bezugTyp && b.nr === bezugNr);
  const bezugOeffnen = () => {
    if (bezugEcht) import("./Belege.jsx").then((m) => m.belegOeffnen(d, null, bezugEcht));
    else gwBelegOeffnen(d, bezugTyp, bezugNr);
  };
  const kopf = <>
    <KF label="Beleg" wert={name + " " + nr} nurLesen />
    <KF label="Datum" wert={datumText(erste.datum)} nurLesen />
    <KF label={typ === "bestellung" || typ === "wareneingang" ? "Lieferant" : "Kunde"} wert={gwPartner(d, erste)} nurLesen breit />
    {erste.ihre_nr && <KF label={typ === "bestellung" ? "Bestätigung" : typ === "wareneingang" ? "LS Lieferant" : "Ihre Bestellnr."} wert={erste.ihre_nr} nurLesen />}
    {bezugNr && bezugTyp && <KF label={GW_TYPEN[bezugTyp]} nurLesen wert={<button type="button" className="knopf knopf--klein" data-erp-gw-bezug="" onClick={bezugOeffnen}>{bezugNr}</button>} />}
  </>;
  return <GFenster titel={name + " " + nr + " (Gewatec)"} kopf={kopf} zu={zu} attr={{ "data-erp-gw-beleg": typ + ":" + nr }}
    fuss={<><span className="klein">Aus dem Gewatec übernommen, nur zum Ansehen.</span><button className="knopf" onClick={zu}>Schliessen</button></>}>
    <Gruppe titel="Positionen">
      {pos === null ? <p className="klein">Lädt …</p> :
        <GTabelle name="gewatec.positionen" kopf={["Pos", "Artikel", "Text", "Menge"].concat(preis ? ["Preis", "Betrag CHF"] : []).concat(["Charge"])} rechts={preis ? [3, 4, 5] : [3]}
          zeilen={p.map((z) => ({ key: z.gw_key, klick: z.artikel_id && d.artikelMap.get(z.artikel_id) ? () => import("./ArtikelFenster.jsx").then((m) => m.artikelFensterOeffnen(d, null, d.artikelMap.get(z.artikel_id), { reiter: "belege" })) : undefined,
            zellen: [(z.daten && z.daten.pos) || "", gwArtikel(d, z), z.text, mengeText(z.menge) + " " + (z.einheit || "")]
              .concat(preis ? [z.preis != null ? chf(z.preis) + (Number(z.preis_pro) > 1 ? " / " + z.preis_pro : "") : "", gwBetrag(z) != null ? chf(gwBetrag(z)) : ""] : [])
              .concat([z.charge || ""]) }))} />}
      {preis && p.length > 1 && <p className="gf-summe">Total <b>{chf(gwSumme(p))} CHF</b></p>}
    </Gruppe>
    {/* Materialzertifikate auch an alten Bestellungen (seit 1.970.0): die Planwand nennt oft deren Nummer */}
    {typ === "bestellung" && pos !== null && <BestellZertifikate d={d} beNr={nr}
      positionen={p.map((z) => ({ pos: Number((z.daten && z.daten.pos) || 0) || null, artikel_id: z.artikel_id, text: z.text }))} />}
    {folge.length > 0 && <Gruppe titel={{ bestellung: "Wareneingänge", auftrag: "Lieferscheine", lieferschein: "Rechnungen" }[typ]}>
      <GTabelle kopf={["Nr.", "Datum", "Artikel", "Menge", "Charge"]} rechts={[3]}
        zeilen={folge.map((z) => ({ key: z.gw_key, klick: z.typ !== "wareneingang" ? () => gwBelegOeffnen(d, z.typ, z.nr) : undefined,
          zellen: [z.typ === "wareneingang" ? (z.ihre_nr ? "LS " + z.ihre_nr : "–") : <b>{z.nr}</b>, datumText(z.datum), gwArtikel(d, z),
            mengeText(z.menge) + " " + (z.einheit || ""), z.charge || ""] }))} />
    </Gruppe>}
  </GFenster>;
}

// Zeilen für den Reiter „Belege“ beim Artikel und beim Partner
export function gwReiterZeilen(d, zeilen, mitArtikel) {
  return gwPositionen(d, zeilen).map((z) => ({ key: z.gw_key, klasse: "erp-gewatec", klick: () => gwBelegOeffnen(d, z.typ, z.nr),
    datum: z.datum || "",
    zellen: [GW_TYPEN[z.typ] || z.typ, <b>{z.nr}</b>, datumText(z.datum), mitArtikel ? gwArtikel(d, z) : gwPartner(d, z),
      mengeText(z.menge) + " " + (z.einheit || ""), z.preis != null && mitPreisGw(z.typ) ? chf(z.preis) : "", z.typ === "bestellung" ? (z.erledigt ? "erledigt" : "offen") : "Gewatec"] }));
}

// Häkchen „Gewatec-Verlauf“ je Liste und je Person gemerkt, wie „Liste anzeigen“
export function useGwAn(name, standard) {
  const schluessel = "gewatecVerlauf." + name;
  const [an, setAn] = useState(() => {
    const w = alt.einstellungWert ? alt.einstellungWert(schluessel, standard ? "1" : "0") : standard;
    return w === true || w === "true" || w === "1";
  });
  const setzen = (w) => { setAn(w); if (alt.einstellungSetzenWert) alt.einstellungSetzenWert(schluessel, w ? "1" : "0"); };
  return [an, setzen];
}

// Art einer alten Bestellung wie bestellArt: Hofer-Artikel = ZA extern, sonst Rohmaterial oder Andere
export function gwBestellArt(d, b) {
  const arten = b.pos.map((z) => (z.artikel_id && d.artikelMap.get(z.artikel_id) || {}).art);
  if (arten.includes("hofer")) return "za";
  if (arten.includes("rohmaterial")) return "roh";
  return "andere";
}

// Zeilen für die Liste je Belegart
// kundenSpalten(pos): Zusatzspalten nach „Artikel“ (Bezeichnung, Kunden-Art.-Nr., Bestellnr. … seit 1.1053.0)
export function gwListenZeilen(d, belege, typ, kundenSpalten) {
  return belege.map((b) => {
    const art = b.pos.map((z) => gwArtikel(d, z)).filter(Boolean);
    const ka = kundenSpalten ? kundenSpalten(b.pos) : [];
    return { key: b.key, artikel: b.pos.map((z) => z.artikel_id), klasse: "erp-gewatec", klick: () => gwBelegOeffnen(d, b.typ, b.nr),
      zellen: [<b>{b.nr}</b>, datumText(b.datum), gwPartner(d, b), [...new Set(art)].slice(0, 3).join(", ") + (art.length > 3 ? " …" : ""), ...ka,
        mitPreisGw(typ) && typ !== "fertigung" ? chf(gwSumme(b.pos)) : mengeText(b.pos.reduce((s, z) => s + (Number(z.menge) || 0), 0)), gwStand(b)] };
  });
}
