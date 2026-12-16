// ZA extern anlegen mit eigener Eingabemaske wie beim Lieferschein (seit 1.1185.0, Patrick 11. Dezember 2026:
// „wenn ich … bei der kachel za extern anlegen auf eine zeile klicke, soll nicht zum erstellen die bestellposition
// aufgehen. es soll eine eingabemaske wie beim erstellen vom lieferschein aufgehen. die bestellart soll automatisch
// auf lieferschein/auftrag stehen. Es ist hier immer eine einzelbestellung“).
// Eingabe: Menge, Termin, Bemerkung. Nur angezeigt: Lieferant, Bearbeitungsvorschrift (Beschreibung des
// Arbeitsgangs, z. B. „Trowalisieren“), Liefer- und Versandbedingung aus dem Lieferantenstamm, Nettogewicht.
// „Positionen hinzufügen“ an einer Bestellung ZA extern geht wie beim Lieferschein: offene externe Arbeitsgänge
// beim selben Lieferanten anhaken und mit derselben Maske anhängen.
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { Feld, Suche, passt, tun } from "./teile.jsx";
import { belegOeffnen } from "./Belege.jsx";
import { zaZuordnung } from "../../daten/za.js";
import { teilegewichtFragen } from "../../daten/teilegewicht.js";
import { BESTELLARTEN } from "./formulare.js";
import { allesLaden, einfuegen, naechsteBelegNr, naechstePos, posSchritt, zahl, kwText, mengeText, artikelText, partnerText, posIdx } from "../../daten/erp.js";

const heute = () => new Date().toISOString().slice(0, 10);

// Termin = heute + Pauschalzeit (Tage, bei Stunden aufgerundet auf ganze Tage)
export function zaTermin(ag) {
  const n = Number(ag.pauschal) || 0;
  if (!n) return "";
  const tage = String(ag.pauschal_einheit || "Tag").startsWith("Std") ? Math.ceil(n / 24) : Math.ceil(n);
  const t = new Date(); t.setDate(t.getDate() + tage);
  return t.toISOString().slice(0, 10);
}

// Externe Arbeitsgänge offener FAs, für die es noch keine Bestellung ZA extern gibt.
// Eine Bestellung aus der App gehört zum Arbeitsgang über daten.fa_id und daten.ag_pos (Kopf oder Position).
// Bestellungen aus dem Gewatec kennen den Arbeitsgang nicht, nur die FA-Nummer in der Position
// (daten.gewatec.faid). Sie zählen für den Arbeitsgang mit demselben Lieferanten, ohne Lieferant
// im Arbeitsgang für den ganzen FA (seit 1.1181.0, Patrick 11. Dezember 2026: „ja, auch gewatec“;
// vorher standen FAs mit Gewatec-Bestellung fälschlich in der Liste).
// mitAbgeschlossen (seit 1.1267.0, Patrick 16. Dezember 2026: „es gibt fas die als abgeschlossen übernommen
// wurden und im gewatec nicht abgeschlossen sind. ich will für diese trotzdem einen za extern anlegen können“):
// auch abgeschlossene FAs zeigen. Beim Abschliessen bekommen alle Arbeitsgänge erledigt_am, darum gilt das
// dort nicht als Grund zum Ausblenden; schon bestellte ZA bleiben weiterhin weg.
// mitBestellten (seit 1.1269.0, Patrick 16. Dezember 2026: „für langläufer fa's mehrere bestellungen an den
// lieferanten … oder die teile staffelweise zum za geben“): schon bestellte Arbeitsgänge offener FAs bleiben
// mit Vermerk in der Liste, damit eine weitere Teilbestellung möglich ist.
export function offeneZaAnlegen(d, mitAbgeschlossen, mitBestellten) {
  const faJeNr = new Map(d.belege.filter((b) => b.typ === "fertigung").map((b) => [String(b.nr), b.id]));
  const bestellt = new Set();
  const gwFa = new Set(), gwFaLief = new Set();
  d.belege.filter((b) => b.typ === "bestellung" && b.status !== "storniert").forEach((b) => {
    const k = b.daten || {};
    if (k.fa_id) bestellt.add(k.fa_id + "|" + k.ag_pos);
    (d.posJe.get(b.id) || []).forEach((p) => {
      const q = p.daten || {};
      if (q.fa_id || q.fa_nr) {
        const z = zaZuordnung(b, p);
        const id = z.fa_id || faJeNr.get(z.fa_nr);
        if (id) bestellt.add(id + "|" + z.ag_pos);
      }
      const faid = String((q.gewatec || {}).faid || "").trim();
      if (!faid) return;
      gwFa.add(faid); gwFaLief.add(faid + "|" + b.partner_id);
    });
  });
  const z = [];
  d.belege.filter((b) => b.typ === "fertigung" && b.status !== "storniert" && (mitAbgeschlossen || b.status !== "abgeschlossen")).forEach((fa) => {
    const p = (d.posJe.get(fa.id) || []).find((x) => x.artikel_id);
    const zu = fa.status === "abgeschlossen";
    ((fa.daten || {}).ap || []).forEach((ag, i) => {
      const pos = ag.pos || (i + 1) * 10;
      if (!ag.extern || (ag.erledigt_am && !zu)) return;
      const lief = ag.lieferant_nr ? d.partner.find((x) => x.art === "lieferant" && x.nr === String(ag.lieferant_nr)) : null;
      const nr = String(fa.nr || "");
      const schon = bestellt.has(fa.id + "|" + pos) || (lief ? gwFaLief.has(nr + "|" + lief.id) : gwFa.has(nr));
      // Abgeschlossene FAs (nur mit Haken) zeigen auch schon bestellte Arbeitsgänge, mit Vermerk (1.1267.1,
      // Patrick 16. Dezember 2026: bei FA 2026008559 „ich will für vernickeln einen za anlegen“, obwohl im
      // Gewatec schon ZA-Bestellungen zu diesem FA bestehen, etwa für Teillieferungen)
      if (schon && !zu && !mitBestellten) return;
      z.push({ fa, p, ag, pos, lief, zu, schon });
    });
  });
  return z.sort((x, y) => String(y.fa.nr).localeCompare(String(x.fa.nr)));
}

const agCode = (ag) => ag.code || ag.ag_code || "";
// Artikel einer Zeile (aus dem FA oder im Einzelfall ohne FA direkt)
const zeileArtikel = (d, x) => (x.ohneFa ? x.a : x.p ? d.artikelMap.get(x.p.artikel_id) : null);
const teilegewicht = (a) => Number((((a || {}).daten) || {}).gewicht) || 0;
const kgText = (kg) => (Math.round(kg * 10) / 10).toFixed(1) + " kg";
const bedText = (d, id) => { const b = d.bedingungen.find((x) => x.id === id); return b ? b.text : ""; };

// Versandbedingungen als Text (wie auf Belegen und beim Kunden); ein Text ausserhalb der Liste bleibt wählbar
function versandWahl(d, wert) {
  const l = d.bedingungen.filter((b) => b.art === "versand").map((b) => b.text).sort((a, b) => a.localeCompare(b, "de"));
  if (wert && !l.includes(wert)) l.push(wert);
  return [["", "—"]].concat(l.map((t) => [t, t]));
}

// Lieferant mit Suchleiste: Nr. oder Name tippen, Vorschläge wählen
let suchNr = 0;
function LieferantSuche({ d, wert, setzen }) {
  const [id] = useState(() => "erp-za-lief-" + (++suchNr));
  const liste = d.partner.filter((p) => p.art === "lieferant" && p.aktiv !== false).sort((a, b) => String(a.nr).localeCompare(String(b.nr)));
  const text = (p) => p.nr + " " + p.name;
  const p0 = d.partnerMap.get(wert);
  const [t, setT] = useState(p0 ? text(p0) : "");
  const tippen = (v) => {
    setT(v);
    const q = v.trim().toLowerCase();
    const p = liste.find((x) => text(x).toLowerCase() === q) || liste.find((x) => String(x.nr) === q);
    if (p) setzen(p.id); else if (!q) setzen("");
  };
  return (
    <label className="feld erp-feld"><span>Lieferant (suchen und wechseln)</span>
      <input type="search" list={id} value={t} placeholder="Nr. oder Name tippen …" data-erp-feld="za_lieferant"
        onChange={(e) => tippen(e.target.value)} onFocus={(e) => e.target.select()} />
      <datalist id={id}>{liste.map((p) => <option key={p.id} value={text(p)} />)}</datalist>
      {t.trim() && !p0 && <span className="feldhinweis">Kein Lieferant gewählt, bitte aus den Vorschlägen wählen.</span>}
      {p0 && t !== text(p0) && <span className="feldhinweis">Gewählt: {text(p0)}</span>}
    </label>
  );
}

// Bestellarten, die bei ZA extern Sinn machen (ohne Rohmaterial)
const ZA_ARTEN = BESTELLARTEN.filter((b) => b[0] !== "rohmaterial");

// Maske. x = eine Zeile aus „ZA extern anlegen“ (neue Bestellung), zuBe = bestehende Bestellung (Positionen hinzufügen)
export function ZaFenster({ d, x, zuBe, zu, fertig, aussen }) {
  const zeilen = zuBe
    ? offeneZaAnlegen(d).filter((r) => (r.lief ? r.lief.id === zuBe.partner_id : true))
    : [x];
  const [w, setW] = useState(() => zeilen.map((r) => ({
    an: !zuBe, menge: r.ohneFa ? "" : r.p ? String(zahl(r.p.menge) || "") : "", termin: zaTermin(r.ag), bemerkung: "",
    // Vorgeschlagen aus dem Arbeitsgang, ergänzbar (Patrick 11. Dezember 2026: „auch die bearbeitungsvorschrift muss ergänzt werden können“)
    vorschrift: String(r.ag.bez || "").trim(),
    // Nettogewicht: null = Vorschlag (Teilegewicht × Menge), sonst eigener Wert (Patrick 16. Dezember 2026:
    // „wenn ich einen za extern anlege, will ich das nettogewicht noch überschreiben können“)
    netto: null })));
  const [liefId, setLiefId] = useState(() => (zuBe ? zuBe.partner_id : (x && x.lief ? x.lief.id : "")));
  const [suche, setSuche] = useState("");
  const [, setNeu] = useState(0);
  const [laeuft, setLaeuft] = useState(false);
  // Bestellart wählbar (seit 1.1190.0, Patrick 12. Dezember 2026: „die besteelart muss auch geändert werden können“),
  // Vorschlag Auftrag / Lieferschein; Rohmaterial passt bei ZA extern nicht und steht nicht in der Auswahl
  const [art, setArt] = useState("auftrag_ls");
  const lief = d.partnerMap.get(liefId) || null;
  // Lieferant, Liefer- und Versandbedingung sind nur Vorschläge aus dem Stamm und lassen sich ändern
  // (Patrick 11. Dezember 2026: „muss aber änderbar sein, es soll nur aus den stammdaten vorschlagen.
  // über eine suchleiste will ich noch wechseln können“). Beim Hinzufügen gilt der Kopf der Bestellung.
  const ausStamm = (id) => { const pd = ((d.partnerMap.get(id) || {}).daten) || {}; return { liefer: pd.liefer || "", versand: pd.versand || "" }; };
  const [bed, setBed] = useState(() => (zuBe ? { liefer: (zuBe.daten || {}).liefer || "", versand: (zuBe.daten || {}).versand || "" } : ausStamm(liefId)));
  const ld = bed;
  const lieferantWechseln = (id) => { setLiefId(id); if (id) setBed(ausStamm(id)); };
  const setzen = (i, k, v) => setW((l) => l.map((y, j) => (j === i ? { ...y, [k]: v } : y)));
  // Teilegewicht fehlt im Artikel: gleich beim Öffnen fragen, damit das Nettogewicht stimmt (wie beim Lieferschein)
  useEffect(() => {
    const t = setTimeout(async () => {
      const a = zuBe ? [] : [zeileArtikel(d, x)].filter(Boolean);
      if (a.length && await teilegewichtFragen(a, "die Bestellung ZA extern")) setNeu((n) => n + 1);
    }, 60);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const nettoVorschlag = (i) => teilegewicht(zeileArtikel(d, zeilen[i])) * zahl(w[i].menge);
  const nettoEigen = (i) => w[i].netto != null && String(w[i].netto).trim() !== "";
  const netto = (i) => (nettoEigen(i) ? zahl(w[i].netto) : nettoVorschlag(i));
  // Feld zeigt den Vorschlag, bis jemand etwas eintippt; leeren = wieder Vorschlag
  const nettoFeld = (i, a) => {
    const v = nettoVorschlag(i);
    return <Feld f={{ name: "za_netto", label: "Nettogewicht (kg)", typ: "zahl", platzhalter: v ? "" : "kg",
      hinweis: !teilegewicht(a) ? "Teilegewicht fehlt im Artikel, bitte von Hand eintragen."
        : nettoEigen(i) ? "Überschrieben, Vorschlag " + kgText(v) + " (Feld leeren = Vorschlag)." : "Vorschlag aus Teilegewicht × Menge, überschreibbar." }}
      wert={nettoEigen(i) ? w[i].netto : v ? (Math.round(v * 10) / 10).toFixed(1) : ""}
      setzen={(t) => setzen(i, "netto", String(t).trim() === "" ? null : t)} />;
  };
  const angehakt = w.map((y, i) => (y.an ? i : -1)).filter((i) => i >= 0);
  const fehlendGewicht = angehakt.filter((i) => !netto(i)).length;
  const nettoGesamt = angehakt.reduce((s, i) => s + netto(i), 0)
    + (zuBe ? zaNetto(d, zuBe) : 0);
  const ohneS = !suche.trim();
  const suchText = (r) => [r.fa && r.fa.nr, artikelText(zeileArtikel(d, r)), agCode(r.ag), r.ag.bez].join(" ");

  const los = async () => {
    const wahl = angehakt.map((i) => ({ r: zeilen[i], v: w[i] }));
    if (!wahl.length) throw new Error("Keinen Arbeitsgang angehakt.");
    if (!liefId) throw new Error("Lieferant fehlt.");
    for (const { r, v } of wahl) {
      if (!(zahl(v.menge) > 0)) throw new Error((r.fa ? "FA " + r.fa.nr : artikelText(r.a)) + ": Menge fehlt.");
      if (!v.termin) throw new Error((r.fa ? "FA " + r.fa.nr : artikelText(r.a)) + ": Termin fehlt.");
      if (v.netto != null && String(v.netto).trim() !== "" && !(zahl(v.netto) >= 0 && /\d/.test(v.netto))) throw new Error((r.fa ? "FA " + r.fa.nr : artikelText(r.a)) + ": Nettogewicht ist keine Zahl.");
    }
    setLaeuft(true);
    if (zuBe) await teilegewichtFragen(wahl.map(({ r }) => zeileArtikel(d, r)).filter(Boolean), "die Bestellung ZA extern");
    const r0 = wahl[0].r;
    const kopfFa = r0.ohneFa ? { ohne_fa: true } : { fa_id: r0.fa.id, fa_nr: r0.fa.nr };
    const be = zuBe || await einfuegen("erp_belege", { typ: "bestellung", nr: naechsteBelegNr(d, "bestellung"), partner_id: liefId,
      art: "einzel", status: "offen", datum: heute(),
      daten: { fremdleistung: true, bestellart: art || "auftrag_ls", ...kopfFa, ag_pos: r0.pos, ag_code: agCode(r0.ag),
        ...(ld.liefer ? { liefer: ld.liefer } : {}), ...(ld.versand ? { versand: ld.versand } : {}) } });
    const vorhanden = zuBe ? (d.posJe.get(zuBe.id) || []).map((p) => p.pos) : [];
    const schritt = posSchritt("bestellung", vorhanden);
    let n = naechstePos("bestellung", vorhanden);
    for (const { r, v } of wahl) {
      const a = zeileArtikel(d, r);
      const idx = r.ohneFa ? r.a.idx || "" : r.p ? posIdx(d, r.p) : "";
      // Kein Positionstext: der Name des Arbeitsgangs (z. B. MECHAEXT012) wird nicht gedruckt (Patrick),
      // die Beschreibung steht als Bearbeitungsvorschrift
      await einfuegen("erp_positionen", { beleg_id: be.id, pos: n, artikel_id: a ? a.id : null, text: "", menge: zahl(v.menge),
        einheit: (r.p && r.p.einheit) || (a && a.einheit) || "Stk", termin: v.termin,
        daten: { fremdleistung: true, ...(idx ? { idx } : {}), ...(r.ohneFa ? {} : { fa_id: r.fa.id, fa_nr: r.fa.nr }), ag_pos: r.pos, ag_code: agCode(r.ag),
          vorschrift: String(v.vorschrift || "").trim(),
          // Nur ein von Hand überschriebenes Nettogewicht wird gespeichert; sonst rechnen Druck und Anzeige weiter
          // Teilegewicht × Menge (folgt also späteren Mengenänderungen)
          ...(v.netto != null && String(v.netto).trim() !== "" ? { netto_kg: zahl(v.netto) } : {}),
          // Bemerkung als Fälligkeit im Lieferplan, damit sie dort in der Spalte Bemerkung steht und
          // nicht nur gedruckt wird (Patrick 14. Dezember 2026)
          ...(v.bemerkung.trim() ? { abrufe: [{ termin: v.termin, kw: kwText(v.termin), menge: zahl(v.menge), bemerkung: v.bemerkung.trim() }] } : {}) } });
      n += schritt;
    }
    alt.meldung(zuBe ? "Positionen zu Bestellung " + be.nr + " hinzugefügt." : "Bestellung ZA extern " + be.nr + " erstellt.", "gut");
    zu(); if (fertig) await fertig(be);
    // Neue Bestellung gleich im Vordergrund, wie der neue Lieferschein
    if (!zuBe) { const m = await allesLaden(); const neuBe = m.belegMap.get(be.id); if (neuBe) belegOeffnen(m, aussen || (() => {}), neuBe); }
  };

  const zeilenKopf = (r) => {
    const idx = r.ohneFa ? r.a.idx : r.p ? posIdx(d, r.p) : "";
    return <>{r.fa ? <>FA <b>{r.fa.nr}</b> · </> : "Ohne FA · "}{artikelText(zeileArtikel(d, r))}{idx ? " · Index " + idx : ""}
      <br /><small>Arbeitsgang {r.pos} {agCode(r.ag)}{r.fa && r.p ? ", FA-Menge " + mengeText(r.p.menge) : ""}</small></>;
  };
  const zeigen = zeilen.map((r, i) => ohneS || w[i].an || passt(suche, suchText(r)));
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog" data-erp-za-fenster="">
      <h2>{zuBe ? "Positionen zu Bestellung " + zuBe.nr : "Bestellung ZA extern" + (x && x.fa ? " aus FA " + x.fa.nr : "")}</h2>
      {!zuBe && <div className="erp-za-info" data-erp-za-zeile={x.fa ? x.fa.nr : x.a.nr}>{zeilenKopf(x)}</div>}
      <div className="erp-formular erp-za-kopf" data-erp-za-kopf="">
        {zuBe
          ? <Feld f={{ name: "za_lieferant", label: "Lieferant", nurLesen: true }} wert={partnerText(lief)} setzen={() => {}} />
          : <LieferantSuche d={d} wert={liefId} setzen={lieferantWechseln} />}
        {zuBe
          ? <Feld f={{ name: "za_bestellart", label: "Bestellart", nurLesen: true }}
            wert={(BESTELLARTEN.find((b) => b[0] === (zuBe.daten || {}).bestellart) || [0, "Auftrag / Lieferschein an Lieferant"])[1]} setzen={() => {}} />
          : <Feld f={{ name: "za_bestellart", label: "Bestellart", auswahl: ZA_ARTEN }} wert={art} setzen={setArt} />}
        {zuBe
          ? <>
            <Feld f={{ name: "za_liefer", label: "Lieferbedingung", nurLesen: true }} wert={bedText(d, ld.liefer) || "–"} setzen={() => {}} />
            <Feld f={{ name: "za_versand", label: "Versandbedingung", nurLesen: true }} wert={ld.versand || "–"} setzen={() => {}} />
          </>
          : <>
            <Feld f={{ name: "za_liefer", label: "Lieferbedingung", auswahl: [["", "—"]].concat(d.bedingungen.filter((b) => b.art === "liefer")
              .map((b) => [b.id, b.code + " · " + b.text])) }} wert={bed.liefer} setzen={(v) => setBed((b) => ({ ...b, liefer: v }))} />
            <Feld f={{ name: "za_versand", label: "Versandbedingung", auswahl: versandWahl(d, bed.versand) }} wert={bed.versand}
              setzen={(v) => setBed((b) => ({ ...b, versand: v }))} />
          </>}
        {!zuBe && <>
          <Feld f={{ name: "za_vorschrift", label: "Bearbeitungsvorschrift", typ: "textarea", zeilen: 2 }} wert={w[0].vorschrift} setzen={(v) => setzen(0, "vorschrift", v)} />
          <Feld f={{ name: "za_menge", label: "Menge", typ: "zahl" }} wert={w[0].menge} setzen={(v) => setzen(0, "menge", v)} />
          <Feld f={{ name: "za_termin", label: "Termin", typ: "datum" }} wert={w[0].termin} setzen={(v) => setzen(0, "termin", v)} />
          <Feld f={{ name: "za_bemerkung", label: "Bemerkung" }} wert={w[0].bemerkung} setzen={(v) => setzen(0, "bemerkung", v)} />
          {nettoFeld(0, zeileArtikel(d, x))}
        </>}
      </div>
      {zuBe && !zeilen.length && <p data-erp-za-keine="">Keine offenen externen Arbeitsgänge bei diesem Lieferanten.</p>}
      {zeilen.length > 1 && <div className="erp-ls-suche">
        <Suche wert={suche} setzen={setSuche} fokus platzhalter="FA, Artikel, Arbeitsgang …" />
        <small> {zeilen.length} Arbeitsgänge{angehakt.length ? ", " + angehakt.length + " angehakt" : ""}</small>
      </div>}
      {zuBe && zeilen.map((r, i) => {
        if (!zeigen[i]) return null;
        const a = zeileArtikel(d, r);
        const kopfText = zeilenKopf(r);
        return (
          <div key={(r.fa ? r.fa.id : r.a.id) + "|" + r.pos} className="erp-liste__zeile erp-wahlzeile erp-lswahl" data-erp-za-zeile={r.fa ? r.fa.nr : r.a.nr}>
            <label className="feld-haken"><input type="checkbox" checked={w[i].an} onChange={(e) => setzen(i, "an", e.target.checked)} /><span>{kopfText}</span></label>
            <div className="erp-formular">
              <Feld f={{ name: "za_vorschrift", label: "Bearbeitungsvorschrift", typ: "textarea", zeilen: 2, breit: true }} wert={w[i].vorschrift} setzen={(v) => setzen(i, "vorschrift", v)} />
              <Feld f={{ name: "za_menge", label: "Menge", typ: "zahl" }} wert={w[i].menge} setzen={(v) => setzen(i, "menge", v)} />
              <Feld f={{ name: "za_termin", label: "Termin", typ: "datum" }} wert={w[i].termin} setzen={(v) => setzen(i, "termin", v)} />
              <Feld f={{ name: "za_bemerkung", label: "Bemerkung" }} wert={w[i].bemerkung} setzen={(v) => setzen(i, "bemerkung", v)} />
              {nettoFeld(i, a)}
            </div>
          </div>);
      })}
      {(zuBe || angehakt.length > 1) && <p className="klein" data-erp-za-netto-gesamt="">Nettogewicht gesamt{zuBe ? " (bisherige und neue Positionen)" : ""}: <b>{nettoGesamt ? kgText(nettoGesamt) : "–"}</b>
        {fehlendGewicht ? " (bei " + fehlendGewicht + " fehlt das Nettogewicht)" : ""}</p>}
      {/* Knöpfe links (Patrick 12. Dezember 2026: „bestellung erstellen auch nach links“) */}
      <div className="dialog__knoepfe erp-za-knoepfe">
        <button className="knopf knopf--haupt" disabled={laeuft || (zuBe && !zeilen.length)} data-erp-ja="" data-erp-za-los=""
          onClick={async () => { await tun(los); setLaeuft(false); }}>{zuBe ? "Positionen hinzufügen" : "Bestellung erstellen"}</button>
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
      </div>
    </div>
  );
}

// Nettogewicht einer Position: von Hand überschrieben (daten.netto_kg, seit 1.1274.0), sonst Teilegewicht × Menge
export function posNetto(d, p) {
  const eigen = ((p && p.daten) || {}).netto_kg;
  if (eigen != null && eigen !== "" && Number.isFinite(Number(eigen))) return Number(eigen);
  return teilegewicht(d.artikelMap.get(p.artikel_id)) * zahl(p.menge);
}

// Nettogewicht einer Bestellung (Summe je Position), für Druck und Anzeige
export function zaNetto(d, b) {
  return (d.posJe.get(b.id) || []).reduce((s, p) => s + posNetto(d, p), 0);
}
