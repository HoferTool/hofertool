// Test ERP: Artikel-Stamm wie im Gewatec, im Stil des HoferTools (Wunsch
// Patrick 21. November 2026: „kannst du alles eher so bauen, aber moderner
// mit HoferTool-Stil“, „bau nicht alle Details, es geht nur um die
// Grundfunktionalität“). Oben der Kopf mit den Schlüsselfeldern und dem Bild,
// darunter Reiter, unten die Knöpfe. Alles wird direkt im Fenster geändert
// und mit „Speichern“ übernommen, auch die Preisliste aus der Kalkulation
// (Herkunft bleibt sichtbar, von Hand geändert mit Vermerk).
// Zeichnung kommt aus der HOCO Nr. (hoco_parts.zeichnung_url), das 3D-Modell mit dem Dokumentenmanagement (Patrick:
// „noch nicht holen, wir brauchen dann ein Dokumentenmanagement“).
import { useState, useEffect, lazy, Suspense } from "react";
import { waschprogAus, vsPunkteMitHerkunft } from "./faDaten.js";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { briefBlatt } from "../../teile/briefkopf.js";
import { tun, formular } from "./teile.jsx";
import { GFenster, KF, Gruppe, GTabelle, BildFlaeche, schliessenFragen, standText } from "./Stamm.jsx";
import {
  allesLaden, einfuegen, aendern, loeschen, artikelText, chf, mengeText, datumText, preisliste, peKurz, peZahl, zahl,
  PE_AUSWAHL, ARTIKELART, HOFER_NR, BELEGTYP, bestand, partnerText, posPe, identNr,
} from "../../daten/erp.js";
import { cockpitOeffnen } from "./Cockpit.jsx";
import { belegOeffnen, belegStand } from "./Belege.jsx";
import { partnerFensterOeffnen } from "./PartnerFenster.jsx";
import { umbuchenOeffnen, BewegungListe } from "./Bewegungen.jsx";
import { useGewatecBelege, gwReiterZeilen, gwPositionen, GwHaken, GwHinweis, GW_TYPEN, gwPartner, gwBelegOeffnen } from "./GewatecBelege.jsx";
import { ZiehListe } from "../../teile/ZiehListe.jsx";
import { ArtikelZertifikate } from "./Zertifikate.jsx";
import { erpNachHoco, feldName } from "../../daten/hocoErp.js";
import { istHand, neueHandKennung, handAbgleichen, herkunftText } from "../../daten/rkMassnahmen.js";
import { hinweisPunkte, hinweiseSpeichern, istErst, erstText, PunktDateien } from "../../teile/Planungshinweise.jsx";
import { indexVorbereiten, indexWechselOeffnen } from "./IndexWechsel.jsx";
import { kalkulationVonAussen } from "../Kalkulation.jsx";
import { kalkPreiseText } from "../../daten/kalkulation.js";
import { erpBereichDarf } from "../../daten/erpRechte.js";
import { auswahlDialog } from "../../teile/Dialoge.jsx";

let agZaehler = 0;
const agKey = () => "ag" + Date.now().toString(36) + "-" + (++agZaehler);

// Pro HOCO Nr. gibt es nur einen Artikel (Patrick 25. November 2026: „es kann
// pro hoco nr nur einen artikel geben“). Ein neuer Index ändert denselben
// Artikel, der alte kommt in den Verlauf daten.indexe. Positionen und
// Lagerbewegungen merken sich ihren Index selbst, so bleibt der Bestand je
// Index getrennt.
export function indexVerlauf(a, neuIdx, notiz) {
  const daten = { ...((a && a.daten) || {}) };
  const alt0 = (a && a.idx) || "";
  if (alt0 !== (neuIdx || "")) {
    daten.indexe = [...(daten.indexe || []), { idx: alt0, bis: new Date().toISOString().slice(0, 10), notiz: notiz || "" }];
  }
  return daten;
}

export async function neuerIndex(d, a, fertig) {
  const w = await alt.dialogFelder({
    titel: "Neuer Index für " + a.nr, bestaetigen: "Index ändern",
    text: "Der Artikel bleibt derselbe, nur der Index ändert. Der bisherige Index „" + (a.idx || "–")
      + "“ kommt in den Verlauf, sein Lagerbestand bleibt unter dem alten Index.",
    felder: [
      { name: "idx", label: "Neuer Index", wert: "", pflicht: true },
      { name: "notiz", label: "Notiz (freiwillig)", wert: "" },
    ],
  });
  if (!w) return null;
  const neu = String(w.idx || "").trim();
  if (neu === (a.idx || "")) { alt.meldung("Das ist schon der aktuelle Index.", "warn"); return null; }
  // Belege und Bewegungen ohne eigenen Index zuerst auf den alten festschreiben
  const altIdx = await tun(() => indexVorbereiten(a));
  if (altIdx === null) return null;
  const r = await tun(() => aendern("erp_artikel", a.id, { idx: neu, daten: indexVerlauf(a, neu, w.notiz), geaendert_am: new Date().toISOString() }),
    "Index von " + a.nr + " ist jetzt " + neu + ".");
  if (r !== null && a.art === "hofer") await erpNachHoco({ ...a, idx: neu }, a);
  // Offene Aufträge, Bestellungen, FAs und Lager auf den neuen Index umstellen (Fenster mit Häkchen)
  if (r !== null) await tun(() => indexWechselOeffnen(a, altIdx, neu, fertig));
  return r;
}

// a: bestehender Artikel oder null; was: { art, kopie, reiter }
export function artikelFensterOeffnen(d, neu, a, was) {
  fensterOeffnen((zu) => <ArtikelFenster start={d} aussen={neu} a0={a} was={was || {}} zu={zu} />);
}

// Felder im Reiter „Vorschriften“, gespeichert in daten.vorschriften
const VORSCHRIFTEN = [
  ["verpackung", "Verpackung", "z.B. Geb. HoCo, Stulpschachtel, Minigrip, einreihen, einölen"],
  ["liefer", "Liefervorschriften", "z.B. chargenrein, ein Artikel pro Lieferschein, Schmelze-Nr. auf Lieferschein"],
  ["pruef", "Prüfvorgaben", "z.B. 100% Sichtkontrolle, AQL, SPC"],
  ["fertigung", "Fertigungshinweise", "z.B. gratfrei, Drehbild, Rundlauf"],
  // Texte aus dem Gewatec-Arbeitsgang „Material bereitstellen“ (Patrick 3. Dezember 2026: „mach einen
  // bereich im artikel Material Infos … Es sind wichtige informationen. anzeigen nur im planwand auftrag“).
  // Nicht im Pad, FA, Prüfprotokoll oder Lieferschein, darum nicht in BEREICHE von rkMassnahmen.js.
  ["material", "Material Infos", "z.B. Materialattest bestellen, vom Kunden beigestellt, Magnet prüfen"],
];

const kundenBeilagen = (d, kid) => (((d && kid && d.partnerMap.get(kid)) || {}).daten || {}).beilagen || {};

const ME = [["Stk", "Stk"], ["kg", "kg"], ["m", "m"], ["Stg", "Stangen"]];

function formAus(a, art, was, d) {
  const ad = (a && a.daten) || {};
  const vs = ad.vorschriften || {};
  // Haken „Materialattest/Prüfbericht beilegen“: ohne eigenen Eintrag gilt, was beim Kunden steht
  // (Patrick 30. November 2026: „wenn ein artikel erstellt wird, zieht er automatisch materialattest
  // und Prüfbericht aus der Kundeneinstellung“)
  const kb = kundenBeilagen(d, a && a.kunde_id);
  const pl = a ? preisliste(a) : { pe: 1, staffeln: [] };
  return {
    art: a ? a.art : art || "hofer", nr: a && !was.kopie ? a.nr : "", idx: a ? a.idx || "" : "",
    bezeichnung: (a && a.bezeichnung) || "", zeichnung: (a && a.zeichnung) || "", kunde_id: (a && a.kunde_id) || "",
    einheit: (a && a.einheit) || (art === "rohmaterial" ? "kg" : "Stk"), preis: a && a.preis != null ? String(a.preis) : "",
    aktiv: a ? a.aktiv !== false : true,
    // Ident-Nr. Kunde wie in den Listen (Aufträge, Lieferscheine): von Hand, sonst aus dem Gewatec übernommen.
    // Vorher stand hier nur kunden_nr, das Feld blieb bei übernommenen Artikeln leer, obwohl die Auftragsliste
    // „ID 5001308“ zeigte (seit 1.1317.2, Patrick 22. Dezember 2026). Beim Speichern landet die Nummer in kunden_nr.
    kunden_nr: (a && identNr(a)) || "", wkst_nr: ad.wkst_nr || "",
    // Teilegewicht in g/Stk eingeben, gespeichert in kg/Stk (daten.gewicht, wie der Lieferschein-Druck rechnet)
    gewicht_g: ad.gewicht != null && ad.gewicht !== "" ? String(Math.round(Number(ad.gewicht) * 1e6) / 1e3) : "",
    rohmaterial_id: ad.rohmaterial_id || "", material: ad.material || "",
    materialbedarf: ad.materialbedarf != null ? String(ad.materialbedarf) : "", lieferant_id: ad.lieferant_id || "", lieferant_nr: ad.lieferant_nr || "", text: ad.text || "", ph: hinweisPunkte(ad), notiz_bilder: ad.notiz_bilder || [], modell: ad.modell || null,
    pe: String(pl.pe), staffeln: pl.staffeln.map((x) => ({ ab: String(x.ab), preis: String(x.preis) })),
    arbeitsplan: ((a && a.arbeitsplan) || []).map((x) => ({ ...x, _k: agKey() })),
    // Stückliste einer Baugruppe (seit 1.1159.0): Teile mit Menge je „pro“ Stück der Baugruppe
    stueckliste: (Array.isArray(ad.stueckliste) ? ad.stueckliste : []).map((x) => ({ nr: x.nr || "", menge: x.menge != null ? String(x.menge) : "1", pro: x.pro != null ? String(x.pro) : "1" })),
    // Vorschriften (seit 1.980.0): Patrick 30. November 2026 „Verpackung, Liefervorschriften,
    // Prüfvorgaben, Fertigungshinweise im Artikel“, nicht im Arbeitsgang
    // Seit 1.1041.0 einzelne Punkte: bisheriger Text wird Zeile für Zeile zu Punkten
    ...Object.fromEntries(VORSCHRIFTEN.map(([k]) => ["vs_" + k, vsPunkteMitHerkunft(vs, k)])),
    // Waschprogramm bei den Vorschriften (seit 1.996.0, Patrick 1. Dezember 2026: „nimm sie in den Artikel
    // zu den Vorschriften“); ohne eigenen Eintrag das aus dem Gewatec übernommene im Arbeitsgang Waschen
    vs_waschprog: vs.waschprog || waschprogAus(null, a && a.arbeitsplan),
    vs_b_attest: vs.materialattest ?? !!kb.materialattest, vs_b_pruef: vs.pruefbericht ?? !!kb.pruefbericht,
  };
}

// Ein Bereich der Vorschriften als Liste einzelner Punkte mit „+ Punkt hinzufügen“ und × je Punkt
// (Patrick 3. Dezember 2026: „nicht reine textfelder sondern einzelne punkt und eine option zum punkte
// hinzufügen. die 4 bereiche bleiben“). Enter im Punkt legt darunter einen neuen an. Leere Punkte fallen
// beim Speichern weg.
function VsPunkte({ k, label, platzhalter, punkte, setzen, schild, mitDateien }) {
  const [laedt, setLaedt] = useState({});
  // neu: im Fenster hinzugefügt; beim Speichern bekommt der Punkt die Herkunft „von Hand“ (1.1058.0)
  const liste = punkte && punkte.length ? punkte : [{ text: "", neu: true }];
  const [fokus, setFokus] = useState(-1);
  useEffect(() => {
    if (fokus < 0) return;
    const el = document.querySelector('[data-erp-vs-punkte="' + k + '"] [data-erp-vs-punkt="' + fokus + '"]');
    if (el) el.focus();
    setFokus(-1);
  }, [fokus, k]);
  const aendern = (i, t) => setzen(liste.map((x, j) => (j === i ? { ...x, text: t } : x)));
  // Dateien je Punkt (nur Planungshinweise): mitDateien(fn) ändert die aktuelle Liste, weil das
  // Hochladen dauert und die Liste inzwischen anders sein kann
  const dateienDazu = async (i, dateien) => {
    const l = [...(dateien || [])];
    if (!l.length || !mitDateien) return false;
    setLaedt((x) => ({ ...x, [i]: (x[i] || 0) + l.length }));
    for (const f of l) {
      try {
        const b = await bildHochladen(f);
        mitDateien((alle) => alle.map((x, j) => (j === i ? { ...x, dateien: [...(x.dateien || []), { ...b, typ: f.type || "" }] } : x)));
      } catch (e) { alt.meldung("Datei nicht hochgeladen: " + ((e && e.message) || e), "fehler"); }
      setLaedt((x) => ({ ...x, [i]: (x[i] || 1) - 1 }));
    }
    return true;
  };
  const neu = (nach) => { const n = liste.slice(); n.splice(nach + 1, 0, { text: "", neu: true }); setzen(n); setFokus(nach + 1); };
  // Löschen fragt einmal nach (leere Punkte nicht)
  const weg = async (i) => {
    const t = String(liste[i].text || "").trim();
    if (t && !(await alt.nachfragen({ titel: "Punkt löschen", text: "„" + t + "“ löschen?", bestaetigen: "Löschen", gefahr: true }))) return;
    const n = liste.filter((_, j) => j !== i); setzen(n); setFokus(Math.min(i, n.length - 1));
  };
  return (
    <div className="gf-f gf-f--breit erp-vs-punkte" data-erp-vs-punkte={k}>
      <span className="gf-l">{label}</span>
      <div className="erp-vs-punkte__liste">
        {liste.map((p, i) => <div key={i} className={"erp-vs-punkt" + (mitDateien ? " erp-vs-punkt--dateien" : "")}
          onPaste={mitDateien ? (e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); e.stopPropagation(); dateienDazu(i, f); } } : undefined}
          onDrop={mitDateien ? (e) => { const f = [...(e.dataTransfer?.files || [])]; if (f.length) { e.preventDefault(); e.stopPropagation(); dateienDazu(i, f); } } : undefined}
          onDragOver={mitDateien ? (e) => e.preventDefault() : undefined}>
          <span className="erp-vs-punkt__zeichen" aria-hidden="true">•</span>
          <input type="text" value={p.text} data-erp-vs-punkt={i} placeholder={i === 0 ? platzhalter : "Punkt"}
            onChange={(e) => aendern(i, e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); neu(i); } }} />
          {schild ? schild(p) : istHand(p) ? <span className="erp-vs-punkt__herkunft erp-vs-punkt__herkunft--hand" data-erp-vs-hand=""
            title={"Neue Vorgabe, " + herkunftText(p) + ": wird in der Produktion wie eine Reklamations-Massnahme verfolgt"}>neu</span>
            : p.rk_nr && <span className="erp-vs-punkt__herkunft" title="Aus der Reklamation (D5 Abstellmassnahmen)" data-erp-vs-rk={p.rk_nr}>{p.rk_nr}</span>}
          {mitDateien && <label className="erp-vs-punkt__datei" title="Datei oder Bild an diesen Punkt anhängen (auch Strg + V oder hineinziehen)">📎
            <input type="file" multiple hidden data-ablegen="direkt" data-ph-datei-dazu={i} onChange={(e) => { dateienDazu(i, e.target.files); e.target.value = ""; }} /></label>}
          {(liste.length > 1 || p.text) && <button type="button" className="erp-vs-punkt__weg" title="Punkt löschen" aria-label="Punkt löschen"
            data-erp-vs-weg={i} onClick={() => weg(i)}>×</button>}
          {mitDateien && <PunktDateien dateien={p.dateien}
            weg={(n) => setzen(liste.map((x, j) => (j === i ? { ...x, dateien: (x.dateien || []).filter((_, m) => m !== n) } : x)))} />}
          {mitDateien && laedt[i] > 0 && <span className="klein ph-laedt">Wird hochgeladen …</span>}
        </div>)}
        <button type="button" className="erp-vs-punkte__neu" data-erp-vs-neu={k} onClick={() => neu(liste.length - 1)}>+ Punkt hinzufügen</button>
      </div>
    </div>
  );
}

function ArtikelFenster({ start, aussen, a0, was, zu }) {
  const [d, setD] = useState(start);
  const [id, setId] = useState(a0 && !was.kopie ? a0.id : null);
  const a = id ? d.artikelMap.get(id) || a0 : null;
  // Einmal erzeugen: formAus gibt jedem Arbeitsgang einen neuen Schlüssel _k
  const [w, setW] = useState(() => formAus(a0, was.art, was, start));
  const [basis, setBasis] = useState(() => standText(w));
  const [reiter, setReiter] = useState(was.reiter === "bewegungen" ? "lager" : (was.reiter || "artikel"));
  const [laeuft, setLaeuft] = useState(false);
  const hofer = w.art === "hofer";
  const geaendert = standText(w) !== basis;
  const set = (name) => (x) => setW((v) => ({ ...v, [name]: x }));
  // Neuer Artikel: mit dem Kunden kommen seine Beilagen-Haken in die Vorschriften
  const kundeSetzen = (k) => setW((v) => {
    if (id) return { ...v, kunde_id: k };
    const kb = kundenBeilagen(d, k);
    return { ...v, kunde_id: k, vs_b_attest: !!kb.materialattest, vs_b_pruef: !!kb.pruefbericht };
  });
  const kunde = d.partnerMap.get(w.kunde_id);
  const roh = d.artikelMap.get(w.rohmaterial_id);
  const pl = a ? preisliste(a) : { staffeln: [] };

  const kunden = [["", "—"]].concat(d.partner.filter((p) => p.art === "kunde").sort((x, y) => x.nr.localeCompare(y.nr)).map((p) => [p.id, p.nr + " " + p.name]));
  const lieferanten = [["", "—"]].concat(d.partner.filter((p) => p.art === "lieferant").sort((x, y) => x.nr.localeCompare(y.nr)).map((p) => [p.id, p.nr + " " + p.name]));
  const rohe = [["", "—"]].concat(d.artikel.filter((x) => x.art === "rohmaterial").sort((x, y) => x.nr.localeCompare(y.nr))
    .map((x) => [x.id, x.nr + (x.bezeichnung && x.bezeichnung !== x.nr ? " · " + x.bezeichnung : "")]));

  // Kalkulationen zu diesem Artikel für das Menü an der Artikel-Nr. (seit 1.1064.0, Wunsch
  // Patrick 4. Dezember 2026: „im artikel will ich mit rechtsklick auf die artikel nr
  // kalkulationen anzeigen, wählen können“). Nur Kopf und Vorschau, wie die Liste der Kalkulation.
  const kalkNr = hofer && a ? String(a.nr || "").trim() : "";
  const kalkDarf = erpBereichDarf("kalk");
  const [kalks, setKalks] = useState(null);
  useEffect(() => {
    if (!kalkNr || !kalkDarf) { setKalks(null); return undefined; }
    let weg = false;
    setKalks(null);
    alt.zeitlimit(alt.db.from("kalkulationen").select("id, nr, kunde, artikel, geaendert_am, vorschau")
      .ilike("artikel", "%" + kalkNr + "%").order("geaendert_am", { ascending: false }).limit(100), 10000, "Kalkulationen")
      .then((r) => { if (!weg) setKalks(r.error ? { fehler: r.error } : r.data || []); },
        (f) => { if (!weg) setKalks({ fehler: f }); });
    return () => { weg = true; };
  }, [kalkNr, kalkDarf]);

  // Vorschriften frisch aus der Datenbank (1.1051.0): das ERP läuft oft lange in einem eigenen Fenster,
  // seine Artikel sind dann von vorher. Punkte, die eine Reklamation inzwischen eingetragen hat, sollen
  // trotzdem gleich erscheinen (Patrick 3. Dezember 2026: „im artikel in den vorschriften auch keine
  // punkte übernommen“). Nur solange im Fenster noch nichts geändert ist.
  useEffect(() => {
    if (!a0 || !a0.id || was.kopie || a0.art !== "hofer") return;
    let weg = false;
    alt.zeitlimit(alt.db.from("erp_artikel").select("daten").eq("id", a0.id).limit(1), 8000, "Artikel").then((r) => {
      const dn = !weg && !r.error && (r.data || [])[0] && r.data[0].daten;
      if (!dn || JSON.stringify(dn.vorschriften || {}) === JSON.stringify(((a0.daten || {}).vorschriften) || {})) return;
      const f = formAus({ ...a0, daten: { ...(a0.daten || {}), vorschriften: dn.vorschriften } }, was.art, was, start);
      const vs = Object.fromEntries(Object.keys(f).filter((k) => k.startsWith("vs_")).map((k) => [k, f[k]]));
      setW((v) => {
        if (standText(v) !== basis) return v;
        const n = { ...v, ...vs };
        setBasis(standText(n));
        return n;
      });
    }, () => { /* dann wie geladen */ });
    return () => { weg = true; };
  }, []);

  const frisch = async (nid) => { const n = await allesLaden(); setD(n); aussen(); return n.artikelMap.get(nid || id); };

  const speichern = async () => {
    const nr = w.nr.trim();
    if (!nr) throw new Error("Artikel Code fehlt.");
    if (hofer && !HOFER_NR.test(nr)) throw new Error("Hofer + Co Artikel haben die Form xxxxx-xxxx.");
    if (hofer && d.artikel.some((x) => x.id !== id && x.art === "hofer" && x.nr === nr)) {
      throw new Error("Den Artikel " + nr + " gibt es schon. Pro HOCO Nr. gibt es nur einen Artikel, einen neuen Index setzt man dort mit „Neuer Index“.");
    }
    if (!hofer && d.artikel.some((x) => x.id !== id && x.art === w.art && x.nr === nr && (x.idx || "") === w.idx.trim())) {
      throw new Error("Diesen Artikel gibt es schon.");
    }
    const basisDaten = hofer && a ? indexVerlauf(a, w.idx.trim(), "") : { ...((a0 && a0.daten) || {}) };
    // Planungshinweise (früher Notiz) als Punkte, dazu die Notiz als Text für bisherige Leser (1.1248.0)
    const ph = hinweiseSpeichern(w.ph, (alt.meinName && alt.meinName()) || "");
    const daten = { ...basisDaten, kunden_nr: w.kunden_nr, text: w.text, notiz: ph.notiz, planungshinweise: { punkte: ph.punkte },
      notiz_bilder: w.notiz_bilder || [], modell: w.modell || null };
    if (hofer) {
      // Teilegewicht für das Nettogewicht im Lieferschein (Patrick 1. Dezember 2026)
      const g = Number(String(w.gewicht_g || "").replace(",", ".").replace(/['\s]/g, ""));
      if (g > 0) daten.gewicht = Math.round(g * 1e3) / 1e6; else delete daten.gewicht;
      // Text (ein Punkt je Zeile) für alle bisherigen Leser, dazu die Punkte mit Herkunft
      // Neu von Hand eingetragene Punkte (ausser Material Infos) bekommen eine eigene Herkunft und
      // laufen dann wie Massnahmen aus Reklamationen durch Pad, Erstteil und Endkontrolle (1.1058.0)
      const jetzt = new Date().toISOString(), wer = (alt.meinName && alt.meinName()) || "";
      const punkte = Object.fromEntries(VORSCHRIFTEN.map(([k]) => [k, (w["vs_" + k] || [])
        .map(({ neu, ...p }) => {
          const q = { ...p, text: String(p.text || "").replace(/\s*\n\s*/g, " ").trim() };
          // nur in einem bestehenden Artikel: bei einem ganz neuen ist ohnehin alles neu
          return neu && a && !q.rk_id && k !== "material" && q.text ? { ...q, rk_id: neueHandKennung(), hand_von: wer, hand_am: jetzt } : q;
        }).filter((p) => p.text)]));
      daten.vorschriften = { ...Object.fromEntries(VORSCHRIFTEN.map(([k]) => [k, punkte[k].map((p) => p.text).join("\n")])), punkte,
        materialattest: !!w.vs_b_attest, pruefbericht: !!w.vs_b_pruef, waschprog: String(w.vs_waschprog || "").trim() };
      daten.rohmaterial_id = w.rohmaterial_id || null;
      daten.material = w.material;
      // Werkstoff-Nr. für die WBG (Feld „Material:“ unten, seit 1.994.0, Patrick 1. Dezember 2026)
      daten.wkst_nr = String(w.wkst_nr || "").trim();
      daten.materialbedarf = w.materialbedarf.trim() === "" ? null : zahl(w.materialbedarf);
      // Stückliste: Artikel über die Nr. (HOCO-Artikel vor Handelsware), leere Zeilen fallen weg
      const sl = (w.stueckliste || []).map((x) => ({ ...x, nr: String(x.nr || "").trim() })).filter((x) => x.nr)
        .map((x, i) => { const t = stuecklisteTeil(d, x.nr);
          return { pos: i + 1, nr: x.nr, artikel_id: t ? t.id : null, menge: zahl(x.menge) || 1, pro: zahl(x.pro) || 1 }; });
      if (sl.some((x) => x.nr === nr)) throw new Error("Eine Baugruppe kann nicht sich selbst in der Stückliste haben.");
      if (sl.length) daten.stueckliste = sl; else delete daten.stueckliste;
      const st = w.staffeln.filter((x) => String(x.preis ?? "").trim() !== "")
        .map((x) => ({ ab: Math.max(0, Math.round(zahl(x.ab))), preis: zahl(x.preis) })).sort((x, y) => x.ab - y.ab);
      if (st.some((x, i) => i && x.ab === st[i - 1].ab)) throw new Error("Zwei Staffeln mit derselben Menge.");
      const neuPe = peZahl(w.pe);
      const alt0 = a0 ? preisliste(a0) : { pe: 1, staffeln: [] };
      // Von Hand geändert: Herkunft aus der Kalkulation bleibt, mit Vermerk
      const gleich = neuPe === alt0.pe && st.length === alt0.staffeln.length
        && st.every((x, i) => x.ab === alt0.staffeln[i].ab && Math.abs(x.preis - alt0.staffeln[i].preis) < 1e-9);
      daten.pe = neuPe;
      daten.preisliste = { ...((a0 && a0.daten && a0.daten.preisliste) || {}), pe: neuPe, waehrung: "CHF", staffeln: st,
        von_hand: gleich ? !!alt0.von_hand : true, geaendert_am: gleich ? alt0.geaendert_am || null : new Date().toISOString() };
      if (!gleich && !st.length && !alt0.kalkulation_nr) delete daten.preisliste;
    } else {
      daten.lieferant_id = w.lieferant_id || null;
      daten.lieferant_nr = w.lieferant_nr;
    }
    const st0 = hofer && daten.preisliste ? daten.preisliste.staffeln : [];
    const zeile = { art: w.art, nr, idx: hofer ? w.idx.trim() : "", bezeichnung: w.bezeichnung.trim() || null,
      zeichnung: hofer ? w.zeichnung.trim() || null : null, kunde_id: hofer ? w.kunde_id || null : null, einheit: w.einheit,
      preis: hofer ? (st0.length ? st0[0].preis : null) : w.preis === "" ? null : zahl(w.preis), aktiv: !!w.aktiv,
      arbeitsplan: w.arbeitsplan.map(({ _k, ...x }, i) => ({ ...x, pos: (i + 1) * 10 })), geaendert_am: new Date().toISOString(), daten };
    // Von Hand ergänzte Punkte, die der Artikel vor dem Speichern in der Datenbank hatte (die Liste
    // im ERP kann älter sein als das, was das Fenster gerade zeigt)
    let handVorher = [];
    if (hofer && id) {
      try {
        const v = await alt.zeitlimit(alt.db.from("erp_artikel").select("daten").eq("id", id).limit(1), 8000, "Artikel");
        const vs0 = (((v.data || [])[0] || {}).daten || {}).vorschriften || {};
        handVorher = VORSCHRIFTEN.flatMap(([k]) => vsPunkteMitHerkunft(vs0, k)).filter(istHand).map((p) => p.rk_id);
      } catch (f) { /* dann bleiben alte Massnahmen stehen */ }
    }
    // Index im Feld geändert: wie „Neuer Index“ zuerst den alten festschreiben, danach das Fenster zum Umstellen
    const idxWechsel = hofer && a && (a.idx || "") !== w.idx.trim();
    const altIdx = idxWechsel ? await indexVorbereiten(a) : null;
    let r;
    // aendern kann ohne Zeile zurückkommen; dann gilt der Stand, den wir geschrieben haben,
    // sonst verlöre das Fenster seinen Artikel und hiesse wieder „neu“
    if (id) r = (await aendern("erp_artikel", id, zeile)) || { ...a, ...zeile, id };
    else r = await einfuegen("erp_artikel", { ...zeile, kalkulation_id: null });
    // Verfolgung der von Hand ergänzten Punkte nachführen (neue anlegen, gelöschte weg)
    if (hofer) await handAbgleichen(nr, VORSCHRIFTEN.filter(([k]) => k !== "material")
      .flatMap(([k]) => daten.vorschriften.punkte[k].filter(istHand).map((p) => ({ bereich: k, text: p.text, rk_id: p.rk_id }))),
      handVorher);
    const n = await frisch(r.id);
    setId(r.id);
    const f = formAus(n || r, w.art, {}, d);
    setW(f); setBasis(standText(f));
    // Der ERP-Artikel ist führend: Artikel, Zeichnung, Index und Material auch
    // ins Fenster HOCO Nr. (seit 1.1050.0, Patrick 3. Dezember 2026)
    const nachHoco = hofer ? await erpNachHoco(n || r, a) : [];
    alt.meldung("Artikel " + artikelText(r) + " gespeichert" + (nachHoco.length ? ", in der HOCO Nr. nachgeführt: " + nachHoco.map(feldName).join(", ") + "." : "."), "gut");
    if (idxWechsel) await tun(() => indexWechselOeffnen(r, altIdx, w.idx.trim(), async () => {
      const n2 = await frisch(r.id); if (n2) { const f2 = formAus(n2, w.art, {}, d); setW(f2); setBasis(standText(f2)); }
    }));
  };

  const schliessen = async () => { if (await schliessenFragen(geaendert, alt, speichern)) zu(); };
  const artLoeschen = async () => {
    if (!a) return zu();
    if (d.positionen.some((p) => p.artikel_id === a.id) || d.bewegungen.some((x) => x.artikel_id === a.id)) {
      alt.meldung("Der Artikel steht schon in Belegen oder Buchungen und bleibt. Statt löschen: Aktiv ausschalten.", "warn"); return;
    }
    if (!(await alt.nachfragen({ titel: "Löschen", text: artikelText(a) + " löschen?", bestaetigen: "Löschen", gefahr: true }))) return;
    const r = await tun(() => loeschen("erp_artikel", a.id), "Gelöscht.");
    if (r !== null) { aussen(); zu(); }
  };

  const titel = (ARTIKELART[w.art] || "Artikel") + (id ? " " + artikelText(a) : " neu");
  // Die Kalkulation geht im Reiter Kalkulation des ERP als eigenes Fenster auf; die
  // übernommene (Herkunft der Preisliste) trägt ein Häkchen.
  const kalkAus = a && (a.kalkulation_id || pl.kalkulation_id);
  const kalkText = (k) => "🧮 " + (k.nr || "ohne Nr.") + " · " + (k.kunde || "ohne Kunde")
    + (k.geaendert_am ? " · " + datumText(k.geaendert_am.slice(0, 10)) : "")
    + (kalkPreiseText(k.vorschau) ? " · " + kalkPreiseText(k.vorschau) : "") + (k.id === kalkAus ? " ✓" : "");
  const kalkOeffnen = (k) => {
    window.dispatchEvent(new CustomEvent("hofer-erp-reiter", { detail: "kalk" }));
    kalkulationVonAussen(k.id);
  };
  const kalkListe = Array.isArray(kalks) ? kalks : [];
  const KALK_MAX = 8;
  const kalkMenue = !kalkNr || !kalkDarf ? [] : !kalks ? [["🧮 Kalkulationen laden …", () => {}]]
    : kalks.fehler ? [["🧮 Kalkulationen nicht ladbar", () => alt.meldung(alt.fehlertext ? alt.fehlertext(kalks.fehler) : String(kalks.fehler.message || kalks.fehler), "fehler")]]
    : !kalkListe.length ? [["🧮 Keine Kalkulation zu " + kalkNr, () => {}]]
    : kalkListe.slice(0, KALK_MAX).map((k) => [kalkText(k), () => kalkOeffnen(k)]).concat(kalkListe.length > KALK_MAX
      ? [["🧮 Alle " + kalkListe.length + " Kalkulationen …", async () => {
        const wahl = await auswahlDialog("Kalkulationen zu " + kalkNr, kalkListe.map((k) => ({ wert: k.id, text: kalkText(k) })), "Welche Kalkulation öffnen?", true);
        const k = wahl && kalkListe.find((x) => String(x.id) === wahl);
        if (k) kalkOeffnen(k);
      }]] : []);
  const codeMenue = a && [...kalkMenue, ["Artikel-Cockpit", () => cockpitOeffnen(d, aussen, a)], hofer && ["Preisliste drucken", () => preislisteDrucken(d, a)],
    ["Belege mit diesem Artikel", () => setReiter("belege")], ["Lagerbestand", () => setReiter("lager")]];
  const kundeMenue = kunde && [["Kunde öffnen", () => partnerFensterOeffnen(d, aussen, kunde)],
    ["Artikel-Cockpit", () => cockpitOeffnen(d, aussen, a || null)]];
  const rohMenue = roh && [["Rohmaterial öffnen", () => artikelFensterOeffnen(d, aussen, roh)],
    ["Cockpit Rohmaterial", () => cockpitOeffnen(d, aussen, roh)]];

  const kopf = <>
    <KF label="Artikel Code" name="nr" wert={w.nr} setzen={set("nr")} menue={codeMenue} feldMenue platzhalter={hofer ? "xxxxx-xxxx" : ""} />
    {hofer ? <KF label="Index" name="idx" wert={w.idx} setzen={set("idx")} /> : <KF label="Artikelart" wert={ARTIKELART[w.art]} nurLesen />}
    <KF label="Matchcode" name="bezeichnung" wert={w.bezeichnung} setzen={set("bezeichnung")} breit />
    {hofer && <KF label="Zeichnungsnr." name="zeichnung" wert={w.zeichnung} setzen={set("zeichnung")} />}
    {hofer && <KF label="Kunde" name="kunde_id" wert={w.kunde_id} setzen={kundeSetzen} auswahl={kunden} menue={kundeMenue} />}
    {hofer && <KF label="Ident-Nr. Kunde" name="kunden_nr" wert={w.kunden_nr} setzen={set("kunden_nr")} />}
    {hofer && <KF label="Teilegewicht g/Stk" name="gewicht_g" wert={w.gewicht_g} setzen={set("gewicht_g")} />}
    {hofer && <KF label="Werkstoff-Nr. (WBG)" name="wkst_nr" wert={w.wkst_nr} setzen={set("wkst_nr")} />}
    <KF label="ME" name="einheit" wert={w.einheit} setzen={set("einheit")} auswahl={ME} />
    {hofer && <KF label="Rohmaterial" nurLesen menue={rohMenue}
      wert={<span data-erp-art-roh="">{roh ? roh.nr : w.material ? <>{w.material} <small>(nur Text)</small></> : "–"}</span>} />}
    <KF label="Aktiv" typ="haken" name="aktiv" wert={w.aktiv} setzen={set("aktiv")} />
  </>;

  const fuss = <>
    {id && <button className="knopf knopf--gefahr" onClick={artLoeschen}>Löschen</button>}
    {a && <button className="knopf" data-erp-art-kopie="" onClick={() => artikelFensterOeffnen(d, aussen, a, { kopie: true })}>Kopieren</button>}
    {a && hofer && <button className="knopf" data-erp-art-index="" onClick={() => neuerIndex(d, a, async () => {
      const n = await frisch(a.id); const f = formAus(n, w.art, {}, d); setW(f); setBasis(standText(f));
    })}>Neuer Index</button>}
    {a && <button className="knopf" data-erp-art-cockpit="" onClick={() => cockpitOeffnen(d, aussen, a)}>Artikel-Cockpit</button>}
    <span className="gf-fuss__luecke" />
    {geaendert && <span className="klein gf-geaendert">nicht gespeichert</span>}
    <button className="knopf knopf--still" data-nein="" onClick={schliessen}>Beenden</button>
    <button className="knopf knopf--haupt" disabled={laeuft || (!geaendert && !!id)} data-erp-speichern="" onClick={async () => {
      setLaeuft(true); await tun(speichern); setLaeuft(false);
    }}>Speichern</button>
  </>;

  const reiterListe = [["artikel", "Artikel"], hofer && ["verkauf", "Verkauf"], hofer && ["arbeitsplan", "Arbeitsplan"], hofer && ["stueckliste", "Stückliste" + (w.stueckliste && w.stueckliste.length ? " (" + w.stueckliste.length + ")" : "")],
    hofer && ["vorschriften", "Vorschriften"], ["lager", "Lager"], ["belege", "Belege"], ["dokumente", "Dokumente"], hofer && ["reklamationen", "Reklamationen"]];

  return (
    <GFenster titel={titel} kopf={kopf} bild={hofer && a && a.nr ? <ZeichnungVorschau nr={a.nr} titel={titel} /> : <BildFlaeche text={hofer ? "Zeichnung" : "Bild"} />} reiter={reiterListe}
      aktiv={reiter} setAktiv={setReiter} fuss={fuss} zu={schliessen} klasse="erp-artfenster"
      attr={{ "data-erp-artfenster": id ? a.nr : "neu" }}>
      {reiter === "artikel" && <div className="gf-spalten">
        <div>
          {hofer ? <Gruppe titel="Rohmaterial">
            <KF label="Rohmaterial-Artikel" name="rohmaterial_id" wert={w.rohmaterial_id} setzen={set("rohmaterial_id")} auswahl={rohe} menue={rohMenue} />
            <KF label="Material (Text)" name="material" wert={w.material} setzen={set("material")}
              platzhalter="steht da, solange es keinen Rohmaterial-Artikel gibt" />
          </Gruppe> : <Gruppe titel="Einkauf">
            <KF label="Einstandspreis CHF" name="preis" wert={w.preis} setzen={set("preis")} typ="zahl" rechts />
            <KF label="Lieferant" name="lieferant_id" wert={w.lieferant_id} setzen={set("lieferant_id")} auswahl={lieferanten}
              menue={d.partnerMap.get(w.lieferant_id) && [["Lieferant öffnen", () => partnerFensterOeffnen(d, aussen, d.partnerMap.get(w.lieferant_id))]]} />
            <KF label="Art.-Nr. Lieferant" name="lieferant_nr" wert={w.lieferant_nr} setzen={set("lieferant_nr")} />
          </Gruppe>}
          <KF label="Text" name="text" typ="textarea" wert={w.text} setzen={set("text")} platzhalter="Text für Belege" breit />
          {!hofer && a && <GewatecAngaben a={a} />}
        </div>
        <div>
          {a && <BestandKurz d={d} a={a} zumLager={() => setReiter("lager")} />}
          <NotizMitBildern w={w} setW={setW} set={set} />
          {a && <p className="klein">Zuletzt geändert {a.geaendert_am ? datumText(a.geaendert_am.slice(0, 10)) : "–"}
            {pl.kalkulation_nr ? " · aus Kalkulation " + pl.kalkulation_nr : ""}</p>}
          {hofer && a && (a.daten?.indexe || []).length > 0 && <Gruppe titel="Frühere Indexe">
            <div data-erp-art-indexe="">{a.daten.indexe.slice().reverse().map((x, i) => <p key={i} className="klein">
              <b>{x.idx || "–"}</b>{x.bis || x.am ? " · bis " + datumText(x.bis || x.am) : ""}{x.notiz ? " · " + x.notiz : ""}</p>)}</div>
          </Gruppe>}
        </div>
      </div>}

      {reiter === "verkauf" && <><Verkauf d={d} a={a} w={w} setW={setW} /><AuftragsPreise d={d} a={a} aussen={aussen} /></>}

      {reiter === "vorschriften" && hofer && <div className="gf-spalten" data-erp-art-vorschriften="">
        {[VORSCHRIFTEN.slice(0, 2), VORSCHRIFTEN.slice(2)].map((teil, i) => <div key={i}>
          {i === 0 && <KF label="Waschprogramm" name="vs_waschprog" wert={w.vs_waschprog} setzen={set("vs_waschprog")} platzhalter="z.B. 11/3" />}
          {i === 0 && <Gruppe titel="Beilagen zum Lieferschein">
            <KF label="Materialattest beilegen" typ="haken" name="vs_b_attest" wert={w.vs_b_attest} setzen={set("vs_b_attest")} />
            <KF label="Prüfbericht beilegen" typ="haken" name="vs_b_pruef" wert={w.vs_b_pruef} setzen={set("vs_b_pruef")} />
          </Gruppe>}
          {teil.map(([k, name, bsp]) => <VsPunkte key={k} k={k} label={name} platzhalter={bsp} punkte={w["vs_" + k]} setzen={set("vs_" + k)} />)}
        </div>)}
      </div>}

      {reiter === "arbeitsplan" && <ArbeitsplanReiter w={w} setW={setW} set={set} roh={roh} />}
      {reiter === "stueckliste" && <StuecklisteReiter d={d} w={w} setW={setW} aussen={aussen} />}

      {reiter === "lager" && <LagerReiter d={d} a={a} neu={() => frisch()} aussen={aussen} />}
      {reiter === "belege" && <BelegeReiter d={d} a={a} aussen={aussen} />}

      {reiter === "dokumente" && <div className="erp-artfenster__rechts gf-doku">
        <div className="erp-art-zeichnung" data-erp-art-zeichnung="">
          {hofer && a && a.nr ? <ZeichnungVorschau nr={a.nr} titel={titel} gross />
            : <div className="h3d-hinweis"><b>Zeichnung</b><br />Keine Zeichnung hinterlegt.</div>}
        </div>
        <div className="erp-art-modell" data-erp-art-modell="">
          <ModellFeld nr={hofer && a ? a.nr : ""} w={w} setW={setW} titel={titel} />
        </div>
        {a && a.nr && <GewatecFas nr={a.nr} />}
        {a && a.id && <ArtikelZertifikate d={d} a={a} />}
      </div>}

      {reiter === "reklamationen" && <ReklamationenReiter a={a} />}
    </GFenster>
  );
}

// Eingescannte FAs aus dem Gewatec (Wunsch Patrick 29. November 2026: „bei den
// artikeln eingescannte fa's in dokumenten angehängt“). gewatec-takt.ps1 lädt sie
// von G:\Dokumente hoch und trägt sie in dokumente (art „fa“) ein.
function GewatecFas({ nr }) {
  const [liste, setListe] = useState(null);
  useEffect(() => {
    let weg = false;
    (async () => {
      try {
        const { data, error } = await alt.zeitlimit(alt.db.from("dokumente").select("id,titel,dateiname,datei_url,erstellt_am")
          .eq("hoco_nr", nr).eq("art", "fa").order("erstellt_am", { ascending: false }).limit(500), 15000, "FAs laden");
        if (error) throw error;
        if (!weg) setListe(data || []);
      } catch { if (!weg) setListe([]); }
    })();
    return () => { weg = true; };
  }, [nr]);
  if (!liste || !liste.length) return null;
  return (
    <div className="erp-art-fas" data-erp-art-fas="">
      <b>Eingescannte FAs ({liste.length})</b>
      <div className="erp-art-fas__liste">
        {liste.map((f) => (
          <button key={f.id} type="button" className="erp-art-fas__fa" data-erp-fa={f.dateiname}
            onClick={() => alt.betrachter(f.datei_url, (f.titel || "FA") + " · " + nr, /\.pdf$/i.test(f.dateiname || f.datei_url))}>
            📄 {f.titel || f.dateiname}
          </button>
        ))}
      </div>
    </div>
  );
}

// Reklamationen aus dem Reklamationsmanagement (QS) zu dieser HOCO Nr. (Wunsch Patrick 27. November 2026).
// Die Tabelle lesen nur Admins (bin_admin()), darum für alle anderen nur ein Hinweis.
const RK_STAND = { offen: "Offen", bearbeitung: "In Bearbeitung", abgeschlossen: "Abgeschlossen", abgelehnt: "Abgelehnt" };
const RK_ART = { kunde: "Kunde", lieferant: "Lieferant", intern: "Intern" };
function ReklamationenReiter({ a }) {
  const nr = a && a.nr;
  const admin = alt.istAdmin && alt.istAdmin();
  const [liste, setListe] = useState(null);
  const [fehler, setFehler] = useState("");
  const laden = async () => {
    if (!nr || !admin) return;
    try {
      const { data, error } = await alt.zeitlimit(alt.db.from("reklamationen").select("*").eq("hoco_nr", nr)
        .order("eingang", { ascending: false }), 15000, "Reklamationen laden");
      if (error) throw error;
      setListe(data || []); setFehler("");
    } catch (e) { setFehler(String(e.message || e)); setListe([]); }
  };
  useEffect(() => { laden(); }, [nr]);
  if (!admin) return <p className="klein" data-erp-art-rk="">Reklamationen sehen nur Admins.</p>;
  if (!nr) return <p className="klein" data-erp-art-rk="">Erst den Artikel speichern.</p>;
  if (!liste) return <p className="klein" data-erp-art-rk="">Wird geladen …</p>;
  const oeffnen = async (r) => {
    const m = await import("../qs/Reklamationen.jsx");
    m.reklamationOeffnen(r, laden, {}, liste);
  };
  const neu = async () => {
    const m = await import("../qs/Reklamationen.jsx");
    m.reklamationOeffnen({ hoco_nr: nr, art: "kunde", status: "offen" }, laden, {}, liste);
  };
  return <div data-erp-art-rk="">
    {fehler && <p className="fehler">{fehler}</p>}
    <p><button type="button" className="knopf knopf--klein" data-erp-art-rk-neu="" onClick={neu}>+ Reklamation</button></p>
    <GTabelle kopf={["Nr.", "Eingang", "Art", "Kunde / Lieferant", "Stand", "Fehler", "Menge"]} rechts={[6]}
      leer={"Keine Reklamationen zu " + nr + "."}
      zeilen={liste.map((r) => ({
        key: r.id, klick: () => oeffnen(r),
        zellen: [<b data-erp-art-rk-nr={r.nr || ""}>{r.nr || "–"}</b>, r.eingang ? datumText(r.eingang) : "–", RK_ART[r.art] || r.art || "",
          r.partner || "", RK_STAND[r.status] || r.status || "", r.fehlerart || r.fehler || "",
          r.menge_reklamiert != null ? alt.zahlText(r.menge_reklamiert) : ""],
      }))} />
  </div>;
}

// Zeichnung der HOCO Nr. (hoco_parts.zeichnung_url, dieselbe wie auf der
// Planwand), Wunsch Patrick 25. November 2026: „zeichnung??“
const istBild = (u) => /\.(png|jpe?g|gif|webp)(\?|$)/i.test(u || "");
export function ZeichnungVorschau({ nr, titel, gross }) {
  const [url, setUrl] = useState(undefined);
  useEffect(() => {
    let weg = false;
    alt.db.from("hoco_parts").select("zeichnung_url").eq("hoco_nr", nr).maybeSingle()
      .then(({ data }) => { if (!weg) setUrl((data && data.zeichnung_url) || null); }, () => { if (!weg) setUrl(null); });
    return () => { weg = true; };
  }, [nr]);
  const kl = "erp-zvorschau" + (gross ? " erp-zvorschau--gross" : "");
  if (url === undefined) return <div className={kl} data-erp-zeichnung=""><span className="klein">Zeichnung wird geladen …</span></div>;
  if (!url) return <div className={kl} data-erp-zeichnung="leer"><span className="klein">Keine Zeichnung hinterlegt</span></div>;
  const bild = istBild(url);
  return (<div className={kl + " erp-zvorschau--da"} data-erp-zeichnung="da">
    {bild ? <img src={url} alt="Zeichnung" /> : <iframe src={url + "#navpanes=0&toolbar=0&view=Fit"} title="Zeichnung" loading="lazy" />}
    <button type="button" className="erp-zvorschau__gross" title="Gross ansehen" data-erp-zeichnung-gross=""
      onClick={() => alt.betrachter(url, "Zeichnung " + (titel || nr), !bild)}>⤢</button>
  </div>);
}

// 3D-Modell zum Artikel (Wunsch Patrick 26. November 2026: „also zeichnung
// und 3d modell“): eigenes Modell in daten.modell {url, pfad, name}, sonst das
// STEP aus HOFER2DTO3D zur HOCO Nr. (zeichnung_3d.step_url). STEP/STP zeigt
// Step3D, alle anderen Formate der 3D-Viewer (modellLesen, ModellAnsicht).
const Step3D = lazy(() => import("../hofer2dto3d/Step3D.jsx"));
const istStep = (n) => /\.(step|stp)$/i.test(n || "");

function ModellZeigen({ url, name }) {
  const [m, setM] = useState(null);
  const [fehler, setFehler] = useState("");
  const step = istStep(name) || istStep((url || "").split("?")[0]);
  useEffect(() => {
    if (step || !url) return;
    let weg = false;
    setM(null); setFehler("");
    (async () => {
      const [{ modellLesen }, antwort] = await Promise.all([import("../modell3d/Ansicht.jsx"), fetch(url)]);
      if (!antwort.ok) throw new Error("Datei nicht gefunden");
      const datei = new File([await antwort.blob()], name || "modell.glb");
      const mod = await import("../modell3d/Ansicht.jsx");
      const gelesen = await modellLesen([datei]);
      if (!weg) setM({ gelesen, Ansicht: mod.default });
    })().catch((f) => { if (!weg) setFehler(String((f && f.message) || f)); });
    return () => { weg = true; };
  }, [url, name, step]);
  if (step) return <Suspense fallback={<span className="klein">3D wird geladen …</span>}><Step3D url={url} /></Suspense>;
  if (fehler) return <div className="h3d-hinweis">3D-Modell konnte nicht gelesen werden: {fehler}</div>;
  if (!m) return <span className="klein">3D-Modell wird geladen …</span>;
  return <m.Ansicht modell={m.gelesen} />;
}

function ModellFeld({ nr, w, setW, titel }) {
  const [ersatz, setErsatz] = useState(null);
  const [laedt, setLaedt] = useState(false);
  const eigen = w.modell && w.modell.url ? w.modell : null;
  useEffect(() => {
    if (eigen || !nr) { setErsatz(null); return; }
    let weg = false;
    alt.db.from("zeichnung_3d").select("step_url, step_name").eq("hoco", nr).not("step_url", "is", null).limit(1)
      .then(({ data }) => { const z = data && data[0]; if (!weg) setErsatz(z && z.step_url ? { url: z.step_url, name: z.step_name || "modell.step" } : null); },
        () => {});
    return () => { weg = true; };
  }, [nr, eigen && eigen.url]);
  const modell = eigen || ersatz;
  async function waehlen(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!f) return;
    setLaedt(true);
    try {
      const endung = ((f.name || "").match(/\.([a-z0-9]+)$/i) || [, "bin"])[1].toLowerCase();
      const pfad = "erp/artikel/modell-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + endung;
      const r = await alt.zeitlimit(alt.db.storage.from("zeichnungen").upload(pfad, f,
        { contentType: "application/octet-stream", upsert: false }), 120000, "3D-Modell hochladen");
      if (r.error) throw r.error;
      setW((x) => ({ ...x, modell: { url: alt.db.storage.from("zeichnungen").getPublicUrl(pfad).data.publicUrl, pfad, name: f.name } }));
      alt.meldung("3D-Modell geladen. Mit Speichern ablegen.", "gut");
    } catch (f2) { alt.meldung("3D-Modell nicht hochgeladen: " + ((f2 && f2.message) || f2), "fehler"); }
    setLaedt(false);
  }
  const gross = () => fensterOeffnen((zu) =>
    <div className="dialog erp-modell-gross">
      <div className="erp-modell__kopf"><b>3D-Modell {titel || nr}</b>
        <span className="erp-modell__knoepfe"><button className="knopf knopf--klein" onClick={zu}>✕</button></span></div>
      <div className="erp-modell__flaeche"><ModellZeigen url={modell.url} name={modell.name} /></div>
    </div>);
  return (<div className="erp-modell" data-erp-modell={modell ? "da" : "leer"}>
    <div className="erp-modell__kopf">
      <b>3D-Modell</b>
      <span className="klein">{modell ? (modell.name || "") + (eigen ? "" : " (aus HOFER2DTO3D)") : "keines hinterlegt"}</span>
      <span className="erp-modell__knoepfe">
        <label className="knopf knopf--klein" data-erp-modell-neu="">{laedt ? "Lädt …" : eigen ? "Ersetzen" : "+ 3D-Modell"}
          <input type="file" hidden accept=".step,.stp,.dae,.kmz,.glb,.gltf,.obj,.stl,.fbx,.3ds,.wrl,.3mf,.ply" onChange={waehlen} disabled={laedt} /></label>
        {eigen && <button type="button" className="knopf knopf--klein knopf--still" title="Entfernen" data-erp-modell-weg=""
          onClick={() => setW((x) => ({ ...x, modell: null }))}>✕</button>}
        {modell && <button type="button" className="knopf knopf--klein" title="Gross ansehen" data-erp-modell-gross="" onClick={gross}>⤢</button>}
      </span>
    </div>
    <div className="erp-modell__flaeche">
      {modell ? <ModellZeigen url={modell.url} name={modell.name} />
        : <div className="h3d-hinweis">STEP oder 3D-Datei (GLB, STL, OBJ …) mit „+ 3D-Modell“ hinterlegen.</div>}
    </div>
  </div>);
}

// Notiz mit Bildern: Strg + V oder Hineinziehen legt das Bild in die Ablage
// (zeichnungen/erp/artikel/), gespeichert mit dem Artikel in daten.notiz_bilder
// (Wunsch Patrick 25. November 2026: „im Feld Notiz sollen auch Bilder
// eingefügt werden können“).
async function bildHochladen(datei) {
  const endung = ((datei.name || "").match(/\.([a-z0-9]+)$/i) || [, (datei.type || "image/png").split("/")[1] || "png"])[1].toLowerCase();
  const pfad = "erp/artikel/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + endung;
  const r = await alt.zeitlimit(alt.db.storage.from("zeichnungen").upload(pfad, datei,
    { contentType: datei.type || "image/png", upsert: false }), 60000, "Bild hochladen");
  if (r.error) throw r.error;
  return { url: alt.db.storage.from("zeichnungen").getPublicUrl(pfad).data.publicUrl, pfad, name: datei.name || "Bild" };
}

function NotizMitBildern({ w, setW, set }) {
  const [laedt, setLaedt] = useState(0);
  const bilder = w.notiz_bilder || [];
  async function dazu(dateien) {
    const liste = [...dateien].filter((f) => /^image\//.test(f.type));
    if (!liste.length) return false;
    setLaedt((n) => n + liste.length);
    for (const f of liste) {
      try {
        const b = await bildHochladen(f);
        setW((x) => ({ ...x, notiz_bilder: [...(x.notiz_bilder || []), b] }));
      } catch (e) { alt.meldung("Bild nicht hochgeladen: " + (e.message || e), "fehler"); }
      setLaedt((n) => n - 1);
    }
    return true;
  }
  const klebe = (e) => {
    const f = [...(e.clipboardData?.files || [])];
    if (f.some((x) => /^image\//.test(x.type))) { e.preventDefault(); dazu(f); }
  };
  const ablegen = (e) => {
    const f = [...(e.dataTransfer?.files || [])];
    if (f.some((x) => /^image\//.test(x.type))) { e.preventDefault(); e.stopPropagation(); dazu(f); }
  };
  return (<div className="erp-notiz" data-erp-notiz="" onPaste={klebe} onDrop={ablegen} onDragOver={(e) => e.preventDefault()}>
    {/* Früher „Notiz“ als Textfeld, seit 1.1248.0 „Planungshinweise“ als Punkte wie die Vorschriften;
        neue Punkte sind „zuerst behandeln“, bis sie bei einer Kalkulation oder einem Auftrag abgehakt sind */}
    <VsPunkte k="ph" label="Planungshinweise" platzhalter="z.B. Material beim Kunden anfragen; Bilder mit Strg + V einfügen"
      punkte={w.ph} setzen={set("ph")}
      mitDateien={(fn) => setW((v) => ({ ...v, ph: fn(v.ph && v.ph.length ? v.ph : [{ text: "", neu: true }]) }))}
      schild={(p) => (p.neu || istErst(p) ? <span className="erp-vs-punkt__herkunft ph-schild" data-ph-schild=""
        title={"Zuerst behandeln: kommt bei der nächsten Kalkulation oder beim nächsten Auftrag als einzeln abzuhakender Punkt"
          + (p.neu ? "" : " (" + erstText(p) + ")")}>zuerst</span> : null)} />
    {(bilder.length > 0 || laedt > 0) && <div className="erp-notiz__bilder" data-erp-notiz-bilder="">
      {bilder.map((b, i) => <div key={b.pfad || b.url} className="erp-notiz__bild">
        <img src={b.url} alt={b.name || "Bild"} onClick={() => alt.betrachter(b.url, b.name || "Bild", false)} />
        <button type="button" title="Bild entfernen" data-erp-notiz-weg={i}
          onClick={() => setW((x) => ({ ...x, notiz_bilder: (x.notiz_bilder || []).filter((_, k) => k !== i) }))}>✕</button>
      </div>)}
      {laedt > 0 && <div className="erp-notiz__bild erp-notiz__bild--laedt">…</div>}
    </div>}
    <label className="knopf knopf--still klein erp-notiz__knopf">+ Bild
      <input type="file" accept="image/*" multiple hidden data-ablegen="direkt" onChange={(e) => { dazu(e.target.files); e.target.value = ""; }} />
    </label>
  </div>);
}

// Arbeitsplan wie im Gewatec: oben Material und Bedarf, darunter die
// Arbeitsgänge als Tabelle, bearbeitet je Arbeitsgang in einem Fenster.
// Nur die Felder, die wir brauchen (Patrick: „wir verwenden nicht alles“).
export const AG_FORM = [
  { name: "code", label: "AG-Code", platzhalter: "z.B. DREH" },
  { name: "bez", label: "Beschreibung", typ: "textarea", zeilen: 3, breit: true },
  { name: "maschine", label: "Arbeitsplatz (Betriebsmittel, extern: Lieferant)", breit: true },
  { name: "te", label: "Stückzeit s", typ: "zahl" }, { name: "ruest", label: "Rüstzeit h", typ: "zahl" },
  { name: "extern", label: "Extern", typ: "haken" },
  // Pauschalzeit der Fremdarbeit wie im Gewatec (seit 1.925.0), meist in Tagen
  { name: "pauschal", label: "Pauschalzeit (extern)", typ: "zahl" }, { name: "pauschal_einheit", label: "Einheit Pauschalzeit", platzhalter: "Tag" },
  { name: "pruef", label: "Prüfung / Hinweis", typ: "textarea", zeilen: 2, breit: true },
];

// „Material bereitstellen“ braucht keine Eingabefelder ausser einem Kommentar
// (Wunsch Patrick 9. Dezember 2026); Felder mit Wert bleiben, damit nichts verloren geht
export const istMaterialBereit = (x) => !!x && !x.extern && /^\s*material\s+bereit/i.test(String(x.bez || ""));
export function agFelder(x) {
  if (!istMaterialBereit(x)) return AG_FORM;
  return AG_FORM.filter((f) => ["code", "bez"].includes(f.name) || (f.name !== "pruef" && f.typ !== "haken" && String(x[f.name] || "").trim()))
    .concat([{ name: "pruef", label: "Kommentar", typ: "textarea", zeilen: 3, breit: true }]);
}

// nurAp (seit 1.1250.0): nur die Arbeitsgänge, ohne Material, für das Fenster beim „FA erstellen“
export function ArbeitsplanReiter({ w, setW, set, roh, nurAp, hinweis }) {
  const [wahl, setWahl] = useState(null);
  const ap = w.arbeitsplan;
  const setAp = (neu) => setW((v) => ({ ...v, arbeitsplan: neu }));
  const bearbeiten = (i, vorlage) => {
    const x0 = i == null ? vorlage : ap[i];
    // Aus dem Gewatec übernommene Arbeitspläne haben den AG-Code in ag_code
    const x = x0 && !x0.code && x0.ag_code ? { ...x0, code: x0.ag_code } : x0;
    formular({ titel: i == null ? (x.extern ? "Neuer Arbeitsgang extern" : "Neuer Arbeitsgang intern") : "Arbeitsgang " + ((i + 1) * 10),
      felder: agFelder(x), wert: x, breit: true,
      speichern: (neuW) => {
        if (!String(neuW.bez || "").trim()) throw new Error("Beschreibung fehlt.");
        if (i == null) { setAp(ap.concat([{ ...neuW, _k: agKey() }])); setWahl(ap.length); } else setAp(ap.map((y, j) => (j === i ? { ...neuW, _k: y._k } : y)));
      },
      loeschen: i == null ? null : () => { setAp(ap.filter((_, j) => j !== i)); setWahl(null); } });
  };
  const schieben = (r) => {
    if (wahl == null || wahl + r < 0 || wahl + r >= ap.length) return;
    const neu = ap.slice(); [neu[wahl], neu[wahl + r]] = [neu[wahl + r], neu[wahl]];
    setAp(neu); setWahl(wahl + r);
  };
  return <>
    {!nurAp && <div className="gf-zeile">
      <KF label="Material" nurLesen wert={roh ? roh.nr + (roh.bezeichnung && roh.bezeichnung !== roh.nr ? " · " + roh.bezeichnung : "") : w.material || "–"} breit />
      <KF label="Materialbedarf kg pro Fertigteil" name="materialbedarf" typ="zahl" rechts wert={w.materialbedarf} setzen={set("materialbedarf")} />
    </div>}
    {/* Reihenfolge mit Ziehen wie in der Kalkulation (seit 1.804.0, Wunsch Patrick 25. November 2026) */}
    <div className="gf-tab-huelle erp-ap">
      <div className="erp-ap__zeile erp-ap__kopf" aria-hidden="true">
        <span>Pos</span><span>I/E</span><span>AG-Code</span><span>Beschreibung</span><span>Arbeitsplatz</span><span className="rechts">SZ s / Pauschal</span><span className="rechts">RZ h</span>
      </div>
      {!ap.length && <div className="gf-tab__leer">Noch kein Arbeitsgang. Meist kommt er aus der Kalkulation.</div>}
      <ZiehListe id="erp-ap-liste" className="erp-ap__liste" darf={true}
        ordnen={(reihe) => {
          const gewaehlt = wahl == null ? null : ap[wahl] && ap[wahl]._k;
          const neu = reihe.map((k) => ap.find((x) => x._k === k)).filter(Boolean);
          setAp(neu);
          if (gewaehlt) setWahl(neu.findIndex((x) => x._k === gewaehlt));
        }}
        eintraege={ap.map((x, i) => ({ key: x._k, inhalt:
          <div className={"erp-ap__zeile erp-klick" + (wahl === i ? " gewaehlt" : "")} data-erp-zeile={i}
            onClick={() => setWahl(i)} onDoubleClick={() => bearbeiten(i)}>
            <span>{(i + 1) * 10}</span><span>{x.extern ? "E" : "I"}</span><span>{x.code || x.ag_code || ""}</span><span>{x.bez || ""}</span>
            <span>{x.maschine || ""}</span><span className="rechts">{x.extern && x.pauschal ? x.pauschal + " " + (x.pauschal_einheit || "") : x.te || ""}</span><span className="rechts">{x.ruest || ""}</span>
          </div> }))} />
    </div>
    <div className="gf-zeile gf-knoepfe">
      <button type="button" className="knopf knopf--klein" data-erp-ag-neu="int" onClick={() => bearbeiten(null, { extern: false })}>Neu intern</button>
      <button type="button" className="knopf knopf--klein" data-erp-ag-neu="ext" onClick={() => bearbeiten(null, { extern: true })}>Neu extern</button>
      <button type="button" className="knopf knopf--klein" disabled={wahl == null} data-erp-ag-bearbeiten="" onClick={() => bearbeiten(wahl)}>Bearbeiten</button>
      <button type="button" className="knopf knopf--klein knopf--gefahr" disabled={wahl == null}
        onClick={() => { setAp(ap.filter((_, j) => j !== wahl)); setWahl(null); }}>Löschen</button>
      <button type="button" className="knopf knopf--klein" disabled={wahl == null || wahl === 0} title="Nach oben" onClick={() => schieben(-1)}>↑</button>
      <button type="button" className="knopf knopf--klein" disabled={wahl == null || wahl === ap.length - 1} title="Nach unten" onClick={() => schieben(1)}>↓</button>
      <span className="klein">{hinweis || "Fertigungsaufträge übernehmen diesen Arbeitsplan. Am Griff ziehen ändert die Reihenfolge, Doppelklick bearbeitet. Gespeichert mit „Speichern“."}</span>
    </div>
  </>;
}

// Teil der Stückliste über seine Nr.: HOCO-Artikel zuerst, sonst Handelsware/Rohmaterial
export function stuecklisteTeil(d, nr) {
  const k = String(nr || "").trim(); if (!k) return null;
  const l = d.artikel.filter((x) => x.nr === k);
  return l.find((x) => x.art === "hofer") || l[0] || null;
}

// Reiter „Stückliste“ (seit 1.1159.0, Patrick 9. Dezember 2026: „die panikstifte sind baugruppen … Wir müssen
// die stücklisten noch in die Artikel integrieren“). Aus dem Gewatec übernommen (sql/erp-stuecklisten-gewatec.sql),
// hier von Hand änderbar; gespeichert in daten.stueckliste mit „Speichern“.
function StuecklisteReiter({ d, w, setW, aussen }) {
  const sl = w.stueckliste || [];
  const setSl = (neu) => setW((v) => ({ ...v, stueckliste: neu }));
  const setZ = (i, name, x) => setSl(sl.map((z, j) => (j === i ? { ...z, [name]: x } : z)));
  const nrn = d.artikel.filter((x) => x.art === "hofer" && x.nr).map((x) => x.nr);
  return <div data-erp-art-stueckliste="">
    <datalist id="erp-sl-nrn">{[...new Set(nrn)].slice(0, 5000).map((n) => <option key={n} value={n} />)}</datalist>
    <table className="gf-tab erp-sl-tab">
      <thead><tr><th>Pos</th><th>Artikel</th><th>Bezeichnung</th><th className="rechts">Menge</th><th className="rechts">pro Stk</th><th /></tr></thead>
      <tbody>{sl.map((z, i) => { const t = stuecklisteTeil(d, z.nr);
        return <tr key={i} data-erp-sl-zeile={i}>
          <td>{i + 1}</td>
          <td><input list="erp-sl-nrn" value={z.nr} data-erp-sl-feld="nr" onChange={(e) => setZ(i, "nr", e.target.value)} style={{ maxWidth: 130 }} /></td>
          <td>{t ? <a href="#" className="erp-klick" data-erp-sl-oeffnen={i} onClick={(e) => { e.preventDefault(); artikelFensterOeffnen(d, aussen, t); }}>{t.bezeichnung || t.nr}</a>
            : <span className="klein">{z.nr ? "Artikel unbekannt" : ""}</span>}</td>
          <td><input className="gf-rechts" inputMode="decimal" value={z.menge} data-erp-sl-feld="menge" onChange={(e) => setZ(i, "menge", e.target.value)} style={{ maxWidth: 80 }} /></td>
          <td><input className="gf-rechts" inputMode="decimal" value={z.pro} data-erp-sl-feld="pro" onChange={(e) => setZ(i, "pro", e.target.value)} style={{ maxWidth: 80 }} /></td>
          <td><button type="button" className="knopf knopf--klein knopf--gefahr" title="Entfernen" onClick={() => setSl(sl.filter((_, j) => j !== i))}>✕</button></td>
        </tr>; })}</tbody>
    </table>
    {!sl.length && <div className="gf-tab__leer">Keine Stückliste. Nur Baugruppen (z. B. montierte Panikstifte) haben eine.</div>}
    <div className="gf-zeile gf-knoepfe">
      <button type="button" className="knopf knopf--klein" data-erp-sl-neu="" onClick={() => setSl(sl.concat([{ nr: "", menge: "1", pro: "1" }]))}>+ Teil hinzufügen</button>
      <span className="klein">Menge der Teile pro Stück der Baugruppe. Klick auf die Bezeichnung öffnet das Teil. Gespeichert mit „Speichern“.</span>
    </div>
  </div>;
}

function Verkauf({ d, a, w, setW }) {
  const pl = a ? preisliste(a) : { staffeln: [] };
  const setZ = (i, name, x) => setW((v) => ({ ...v, staffeln: v.staffeln.map((z, j) => (j === i ? { ...z, [name]: x } : z)) }));
  const pe = peZahl(w.pe);
  return (
    <div className="erp-preisliste" id="erp-preisliste">
      <p className="klein" data-erp-pl-herkunft="">
        {pl.kalkulation_nr ? <>Preise aus Kalkulation <b>{pl.kalkulation_nr}</b>{pl.uebernommen_am ? " vom " + datumText(pl.uebernommen_am.slice(0, 10)) : ""}
          {pl.aus_waehrung ? " (aus " + pl.aus_waehrung + " in CHF umgerechnet)" : ""}
          {pl.von_hand ? <> · <b className="erp-rot">von Hand geändert{pl.geaendert_am ? " am " + datumText(pl.geaendert_am.slice(0, 10)) : ""}</b></> : ""}</>
          : pl.staffeln.length ? "Preise von Hand eingetragen." : "Noch keine Preisliste. In der offenen Kalkulation „Artikel und Arbeitsplan übernehmen“ oder hier eintragen."}
      </p>
      <div className="gf-zeile">
        <KF label="Preis pro" name="pe" wert={w.pe} setzen={(x) => setW((v) => ({ ...v, pe: x }))} auswahl={PE_AUSWAHL} />
        {a && pl.staffeln.length > 0 && <button className="knopf knopf--klein" data-erp-pl-drucken="" onClick={() => preislisteDrucken(d, a)}>Preisliste drucken</button>}
      </div>
      <table className="gf-tab erp-pl-tab">
        <thead><tr><th className="rechts">Ab Menge (Stk)</th><th className="rechts">Preis CHF {peKurz(pe)}</th><th className="rechts">je Stk</th><th /></tr></thead>
        <tbody>{w.staffeln.map((z, i) => <tr key={i} data-erp-pl-zeile={i}>
          <td><input className="gf-rechts" inputMode="decimal" value={z.ab} data-erp-feld="ab" onChange={(e) => setZ(i, "ab", e.target.value)} /></td>
          <td><input className="gf-rechts" inputMode="decimal" value={z.preis} data-erp-feld="preis" onChange={(e) => setZ(i, "preis", e.target.value)} /></td>
          <td className="rechts klein">{z.preis !== "" ? (zahl(z.preis) / pe).toFixed(4) : ""}</td>
          <td><button type="button" className="knopf knopf--klein knopf--gefahr" title="Entfernen"
            onClick={() => setW((v) => ({ ...v, staffeln: v.staffeln.filter((_, j) => j !== i) }))}>✕</button></td>
        </tr>)}</tbody>
      </table>
      <button type="button" className="knopf knopf--klein" data-erp-pl-neu=""
        onClick={() => setW((v) => ({ ...v, staffeln: v.staffeln.concat([{ ab: "", preis: "" }]) }))}>+ Staffel</button>
    </div>
  );
}

// Bisherige Verkaufspreise aus den Aufträgen (seit 1.1163.0, Wunsch Patrick
// 10. Dezember 2026: „führe dort alle staffelmengen mit bisherigen preisen aus
// den aufträgen chronologisch auf“). Der Reiter war leer, weil nur 11 von rund
// 2'700 Artikeln eine Preisliste aus der Kalkulation haben; die Preise der
// Kunden stehen aber in den Aufträgen. Hier alle Auftragspositionen des
// Artikels, echte und aus dem Gewatec übernommene, neueste zuerst, nur zum Ansehen.
function AuftragsPreise({ d, a, aussen }) {
  const gw = useGewatecBelege({ an: !!a, typen: ["auftrag"], artikelId: a && a.id, anzahl: 3000 });
  if (!a) return null;
  const echte = d.positionen.filter((p) => p.artikel_id === a.id).map((p) => ({ p, b: d.belegMap.get(p.beleg_id) }))
    .filter((x) => x.b && x.b.typ === "auftrag")
    .map(({ p, b }) => ({ datum: b.datum || "", nr: b.nr, kunde: partnerText(d.partnerMap.get(b.partner_id)), menge: p.menge,
      einheit: p.einheit, preis: p.preis, pe: posPe(p), storno: b.status === "storniert", klick: () => belegOeffnen(d, aussen, b), key: p.id }));
  const alte = gwPositionen(d, gw.zeilen).map((z) => ({ datum: z.datum || "", nr: z.nr, kunde: gwPartner(d, z), menge: z.menge,
    einheit: z.einheit, preis: z.preis, pe: Number(z.preis_pro) || 1, storno: !!(z.daten && z.daten.storniert), gw: true,
    klick: () => gwBelegOeffnen(d, "auftrag", z.nr), key: "gw" + z.gw_key }));
  // Neueste zuerst (Patrick 12. Dezember 2026); der Datumskopf schaltet um.
  const liste = echte.concat(alte).sort((x, y) => y.datum.localeCompare(x.datum) || String(y.nr).localeCompare(String(x.nr)));
  const peText = (pe) => (pe === 1 ? "Stk" : mengeText(pe) + " Stk");
  const zeilen = liste.map((x) => ({ key: x.key, klick: x.klick, datum: x.datum, klasse: x.storno ? "erp-storno" : "",
    zellen: [datumText(x.datum), <b>{x.nr}</b>, x.kunde, mengeText(x.menge) + " " + (x.einheit || ""),
      x.preis != null ? chf(x.preis) : "", x.preis != null ? peText(x.pe) : "",
      x.preis != null ? (Number(x.preis) / x.pe).toFixed(4) : "", (x.gw ? "Gewatec" : "HoferTool") + (x.storno ? " · storniert" : "")] }));
  return <div className="erp-auftragspreise" data-erp-auftragspreise="">
    <h4>Bisherige Preise aus Aufträgen{gw.laedt ? " …" : " (" + liste.length + ")"}</h4>
    <GTabelle name="erp-auftragspreise" kopf={["Datum", "Auftrag", "Kunde", "Menge", "Preis CHF", "pro", "je Stk", "Herkunft"]}
      rechts={[3, 4, 6]} leer={gw.laedt ? "Lädt …" : "Noch in keinem Auftrag."} zeilen={zeilen} />
    {gw.fehlt && <GwHinweis st={gw} />}
    {gw.mehr && <p className="klein">Es gibt mehr als 3'000 alte Auftragspositionen, gezeigt sind die neusten.</p>}
  </div>;
}

// Wunsch Patrick 4. Dezember 2026: „zeig mir im artikel den lagerbestand schon im
// hauptreiter an, nicht erst unter lager“. Kurz: Total und je Lagerplatz (Chargen
// und Indexe zusammengezählt); antippen führt in den Reiter Lager mit allen Einzelheiten.
function BestandKurz({ d, a, zumLager }) {
  const liste = bestand(d, a.id);
  const jePlatz = new Map();
  for (const e of liste) jePlatz.set(e.lager_id, (jePlatz.get(e.lager_id) || 0) + e.menge);
  const zeilen = [...jePlatz].filter(([, m]) => m !== 0);
  const summe = liste.reduce((s, e) => s + e.menge, 0);
  const eh = a.einheit || "";
  return <Gruppe titel="Lagerbestand" klasse="erp-bestand-kurz">
    <div data-erp-bestand-kurz="" role="button" tabIndex={0} title="Zum Reiter Lager" onClick={zumLager}
      onKeyDown={(e) => { if (e.key === "Enter") zumLager(); }}>
      <p className={"erp-bestand-kurz__total" + (summe < 0 ? " erp-minus" : "")}>
        Total <b>{mengeText(summe)} {eh}</b></p>
      {zeilen.length > 1 || (zeilen.length === 1 && zeilen[0][0]) ? zeilen.map(([lid, m]) => {
        const l = d.lagerMap.get(lid);
        return <p key={lid || "ohne"} className={"klein" + (m < 0 ? " erp-minus" : "")}>
          {l ? [l.lagerart, l.platz].filter(Boolean).join(" · ") || "–" : "ohne Lagerplatz"}: <b>{mengeText(m)} {eh}</b></p>;
      }) : null}
      {!liste.length && <p className="klein">Kein Bestand.</p>}
    </div>
  </Gruppe>;
}

function LagerReiter({ d, a, neu, aussen }) {
  if (!a) return <p className="klein">Erst speichern.</p>;
  const liste = bestand(d, a.id);
  const summe = liste.reduce((s, e) => s + e.menge, 0);
  // Wunsch Patrick 27. November 2026: zuerst die Bestandesübersicht nach Charge
  // (antippen = Umbuchen), darunter die Lagerbewegungen.
  return <>
    <h4 className="erp-lager-bew">Bestandesübersicht</h4>
    <GTabelle kopf={["Index", "Charge", "Lagerart", "Lagerplatz", "Menge"]} rechts={[4]} leer="Kein Bestand."
      zeilen={liste.map((e) => { const l = d.lagerMap.get(e.lager_id);
        return { key: e.idx + "|" + e.charge + e.lager_id, klasse: e.menge < 0 ? "erp-minus" : "",
          klick: () => umbuchenOeffnen(d, e, neu),
          zellen: [(e.idx || "–") + (a.art === "hofer" && (e.idx || "") !== (a.idx || "") ? " (alt)" : ""), e.charge,
            l ? l.lagerart : "–", l ? l.platz : "–", mengeText(e.menge) + " " + (a.einheit || "")] }; })} />
    <p className="klein">Zeile antippen: Umbuchen, Zubuchen oder Abbuchen auf diesem Bestand. „+ Zubuchen neuer Bestand“ für neue Charge, Index oder Platz.{" "}
      <button type="button" className="knopf knopf--klein" data-erp-zubuchen-neu="" onClick={() => umbuchenOeffnen(d, null, neu, a)}>+ Zubuchen neuer Bestand</button></p>
    <p className="gf-summe">Bestand gesamt <b>{mengeText(summe)} {a.einheit}</b></p>
    <h4 className="erp-lager-bew">Lagerbewegungen</h4>
    <BewegungListe d={d} artikelId={a.id} aussen={aussen} />
  </>;
}

// Häkchen je Belegart (Wunsch Patrick 27. November 2026: „hier will ich
// checkboxen für die belegart“), wie bei den Lagerbewegungen. Nur Arten, die
// beim Artikel vorkommen; abgewählte merkt sich das Fenster nur, solange es offen ist.
// Angaben aus dem Gewatec-Artikelstamm (seit 1.958.0, Wunsch Patrick 28. November 2026:
// „schau dir diesen rohmaterial artikel genau an. wir brauchen die infos auch im hofertool“).
// Sie lagen schon beim Artikel (daten.werkstoff, daten.gruppe, daten.gewatec), waren aber
// nicht zu sehen. Nur lesen: geändert wird im HoferTool über die übrigen Felder.
function GewatecAngaben({ a }) {
  const ad = a.daten || {};
  const g = ad.gewatec || {};
  const erstellt = String(g.ErstellungsDatum || "").slice(0, 10);
  const felder = [["Werkstoff-Nr.", ad.werkstoff || g.IdentNr], ["Gruppe", ad.gruppe || g.Gkuerzel || g.gruppe],
    ["Erstellt", /^\d{4}-\d\d-\d\d$/.test(erstellt) ? datumText(erstellt) : ""], ["DIN", g.DIN], ["Zolltarif", g.Zolltarifnummer]]
    .filter(([, v]) => v && String(v).trim());
  if (!felder.length) return null;
  return <Gruppe titel="Aus dem Gewatec"><div data-erp-art-gewatec="">
    {felder.map(([l, v]) => <KF key={l} label={l} wert={String(v)} nurLesen />)}
  </div></Gruppe>;
}

function BelegeReiter({ d, a, aussen }) {
  const [aus, setAus] = useState({});
  // Alte Gewatec-Belege gleich mit anzeigen (seit 1.958.0, Wunsch Patrick 28. November 2026:
  // „ich brauche auch einen bezug zu den bestellungen“), erst beim Öffnen des Reiters geholt
  const [gwAn, setGwAn] = useState(true);
  const [gwAnzahl, setGwAnzahl] = useState(300);
  // Knopf „Alle Bestellungen“ (Patrick 28. November 2026: „von einem rohmaterial alle bestellungen
  // sehen … altes und neues“): nur Bestellungen und Wareneingänge, alt und neu
  const [nurBe, setNurBe] = useState(false);
  const gw = useGewatecBelege({ an: gwAn && !!a, artikelId: a && a.id, anzahl: gwAnzahl });
  if (!a) return <p className="klein">Erst speichern.</p>;
  const alle = d.positionen.filter((p) => p.artikel_id === a.id).map((p) => ({ p, b: d.belegMap.get(p.beleg_id) })).filter((x) => x.b)
    .sort((x, y) => (y.b.datum || "").localeCompare(x.b.datum || ""));
  const typen = Object.keys(BELEGTYP).filter((t) => alle.some((x) => x.b.typ === t));
  const pos = alle.filter((x) => (nurBe ? x.b.typ === "bestellung" : !aus[x.b.typ]));
  const gwZeilen = gwReiterZeilen(d, gw.zeilen, false)
    .filter((z) => (nurBe ? z.zellen[0] === GW_TYPEN.bestellung || z.zellen[0] === GW_TYPEN.wareneingang : !aus["gw:" + z.zellen[0]]));
  const gwTypen = [...new Set(gwPositionen(d, gw.zeilen).map((z) => GW_TYPEN[z.typ]))];
  const echte = pos.map(({ p, b }) => ({ key: p.id, klick: () => belegOeffnen(d, aussen, b), datum: b.datum || "",
    zellen: [BELEGTYP[b.typ].name, <b>{b.nr}</b>, datumText(b.datum), partnerText(d.partnerMap.get(b.partner_id)),
      mengeText(p.menge) + " " + (p.einheit || ""), p.preis != null ? chf(p.preis) : "", belegStand(d, b)[0]] }));
  const zeilen = echte.concat(gwZeilen).sort((x, y) => y.datum.localeCompare(x.datum));
  return <>
    <div className="mat-kopf">
      <button type="button" className={"knopf knopf--klein" + (nurBe ? " knopf--haupt" : "")} data-erp-alle-bestellungen=""
        onClick={() => { setNurBe(!nurBe); if (!nurBe) setGwAn(true); }}>{nurBe ? "Alle Belege" : "Alle Bestellungen"}</button>
      {!nurBe && <span className="erp-bew-arten">
      {typen.length > 1 && typen.map((t) => <label key={t} data-erp-beleg-art={t}>
        <input type="checkbox" checked={!aus[t]} onChange={(e) => setAus({ ...aus, [t]: !e.target.checked })} /> {BELEGTYP[t].name}
        {" "}<span className="klein">({alle.filter((x) => x.b.typ === t).length})</span>
      </label>)}
      <GwHaken an={gwAn} setAn={setGwAn} st={gw} name="artikel" />
      {gwAn && gwTypen.length > 1 && gwTypen.map((t) => <label key={"gw" + t} data-erp-gw-art={t}>
        <input type="checkbox" checked={!aus["gw:" + t]} onChange={(e) => setAus({ ...aus, ["gw:" + t]: !e.target.checked })} /> {t}
      </label>)}
    </span>}</div>
    <GTabelle kopf={["Beleg", "Nr.", "Datum", "Partner", "Menge", "Preis", "Stand"]} rechts={[4, 5]} leer="Noch in keinem Beleg."
      zeilen={zeilen} />
    <GwHinweis st={gw} mehr={() => setGwAnzahl((n) => n + 500)} />
  </>;
}

export function preislisteDrucken(d, a) {
  const pl = preisliste(a);
  const esc = alt.esc;
  const kunde = d.partnerMap.get(a.kunde_id);
  const zeilen = pl.staffeln.map((x) => "<tr><td class='r'>" + mengeText(x.ab) + " Stk</td><td class='r'><b>" + chf(x.preis) + "</b></td></tr>").join("");
  const roh = "<!doctype html><html><head><meta charset='utf-8'><title>Preisliste " + esc(artikelText(a)) + "</title><style>"
    + "body{font:11pt Arial,sans-serif;margin:18mm 16mm;color:#111}h1{font-size:16pt;margin:30px 0 4px}table{width:60%;border-collapse:collapse;margin-top:16px}"
    + "th,td{border-bottom:1px solid #ccc;padding:5px 4px;text-align:left}th{background:#eef2f7}.r{text-align:right}"
    + ".kopf{display:flex;justify-content:space-between}.test{color:#b00;font-weight:bold}small{color:#555}@media print{.test{display:none}}</style></head><body>"
    + "<!--INHALT-->"
    + "<h1>Preisliste " + esc(artikelText(a)) + "</h1>"
    + "<div>" + esc(a.bezeichnung || "") + (a.zeichnung ? " · Zeichnung " + esc(a.zeichnung) + (a.idx ? " Index " + esc(a.idx) : "") : "")
    + (kunde ? "<br>Kunde " + esc(kunde.nr + " " + kunde.name) : "") + "</div>"
    + "<table><thead><tr><th class='r'>Ab Menge</th><th class='r'>Preis CHF pro " + (pl.pe === 1 ? "Stk" : mengeText(pl.pe) + " Stk") + "</th></tr></thead><tbody>" + zeilen + "</tbody></table>"
    + "<p><small>Preise exkl. MWST, Stand " + datumText(new Date().toISOString().slice(0, 10))
    + (pl.kalkulation_nr ? " · Kalkulation " + esc(pl.kalkulation_nr) : "") + "</small></p>"
    + "<script>setTimeout(()=>print(),300)</script></body></html>";
  const html = briefBlatt(roh);
  const w = window.open("", "_blank");
  if (!w) { alt.meldung("Das Fenster wurde vom Browser blockiert.", "warn"); return; }
  w.document.write(html);
  w.document.close();
}
