// HOFER-ERP: Materialzertifikate (seit 1.970.0, Wunsch Patrick 29. November 2026:
// „in den bestellungen brauche ich einen bereich um materialzertifikate anfügen
// zu können. diese müssen dann durchgängig auf den artikel und fa sein. in der
// planwand haben wir die bestellnummern fürs rohmaterial ja drin“).
//
// Angefügt wird an der Bestellung (auch an alten aus dem Gewatec-Verlauf).
// Gemerkt wird die Bestellnummer, nicht die Zeile: dieselbe zehnstellige Nummer
// steht auf der Planwand beim Material des Auftrags (material_bez, oft auch in
// der Notiz) und im ERP an der Charge des Wareneingangs (WE-<BE-Nr>-<Pos>).
// Daraus findet der Fertigungsauftrag seine Zertifikate, und der Artikel zeigt
// alle Zertifikate seiner FAs. Tabelle material_zertifikate, sql/material-zertifikate.sql.
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { Gruppe, GTabelle } from "./Stamm.jsx";
import { alleBestellungenLesen } from "../../daten/materialBestellung.js";
import { datumText, artikelText } from "../../daten/erp.js";
import { erpDarfSchreiben } from "../../daten/erpRechte.js";
import { artName } from "../../daten/pruefbericht.js";

const TABELLE = "material_zertifikate";
const fehltTabelle = (e) => /material_zertifikate|schema cache|does not exist|42P01|PGRST205/i.test(String((e && (e.message || e.code)) || e));

// Bestellnummern in einem Text (Material oder Notiz eines Planwand-Auftrags)
export function beNrnAusText(...texte) {
  return [...new Set(texte.flatMap((t) => alleBestellungenLesen(t || "").map((x) => x.nr)))];
}

// Bestellnummer aus einer Charge des Wareneingangs: WE-2025007893-10 → 2025007893
export function beNrAusCharge(charge) {
  const m = String(charge || "").match(/^WE-(.+)-\d+$/);
  return m ? m[1] : "";
}

export async function zertifikateLesen(beNrn) {
  const nrn = [...new Set((beNrn || []).filter(Boolean).map(String))];
  if (!nrn.length) return [];
  const r = await alt.zeitlimit(alt.db.from(TABELLE).select("*").in("be_nr", nrn).order("erstellt_am", { ascending: false }), 15000, "Zertifikate laden");
  if (r.error) throw r.error;
  return r.data || [];
}

// Lädt die Zertifikate zu den Bestellnummern; fehlt = Tabelle noch nicht auf dem Server
function useZertifikate(beNrn) {
  const schluessel = [...new Set((beNrn || []).filter(Boolean))].sort().join(",");
  const [st, setSt] = useState({ liste: null, fehlt: false, fehler: "" });
  const [runde, setRunde] = useState(0);
  useEffect(() => {
    let weg = false;
    if (!schluessel) { setSt({ liste: [], fehlt: false, fehler: "" }); return undefined; }
    zertifikateLesen(schluessel.split(","))
      .then((liste) => { if (!weg) setSt({ liste, fehlt: false, fehler: "" }); })
      .catch((e) => { if (!weg) setSt({ liste: [], fehlt: fehltTabelle(e), fehler: fehltTabelle(e) ? "" : alt.fehlertext(e) }); });
    return () => { weg = true; };
  }, [schluessel, runde]);
  return { ...st, neu: () => setRunde((x) => x + 1) };
}

const istPdf = (z) => /\.pdf$/i.test(z.name || z.url || "");
const ansehen = (z, titel) => alt.betrachter(z.url, (z.name || "Zertifikat") + (titel ? " · " + titel : ""), istPdf(z));

function Hinweis({ st }) {
  if (st.fehlt) return <p className="klein" data-zert-fehlt="">Materialzertifikate sind auf dem Server noch nicht eingerichtet (sql/material-zertifikate.sql).</p>;
  if (st.fehler) return <p className="fehler">{st.fehler}</p>;
  if (!st.liste) return <p className="klein">Lädt …</p>;
  return null;
}

// ---------- An der Bestellung: anfügen, Charge eintragen, löschen ----------
// positionen: [{ pos, artikel_id, text }] der Bestellung, damit ein Zertifikat
// zur richtigen Materialposition gehört (bei nur einer Position von selbst).
export function BestellZertifikate({ d, beNr, belegId, positionen }) {
  const st = useZertifikate([beNr]);
  const [laedt, setLaedt] = useState(0);
  // Anfügen, Charge und Löschen nur mit „Schreiben“ im Bereich Bestellungen (Benutzergruppen, 1.969.0)
  const darf = erpDarfSchreiben("bestellung");
  const pos = (positionen || []).filter((p) => p.pos != null);
  const [fuer, setFuer] = useState(pos.length === 1 ? String(pos[0].pos) : "");
  const posText = (p) => p.pos + " · " + (p.artikel_id && d.artikelMap.get(p.artikel_id) ? artikelText(d.artikelMap.get(p.artikel_id)) : (p.text || ""));

  async function hochladen(e) {
    const dateien = [...((e.target.files) || [])];
    e.target.value = "";
    if (!dateien.length) return;
    const p = pos.find((x) => String(x.pos) === fuer);
    setLaedt(dateien.length);
    let gut = 0;
    for (const f of dateien) {
      try {
        const endung = ((f.name || "").match(/\.([a-z0-9]+)$/i) || [, "pdf"])[1].toLowerCase();
        const pfad = "erp/zertifikate/" + String(beNr).replace(/[^\w-]/g, "") + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + endung;
        const r = await alt.zeitlimit(alt.db.storage.from("zeichnungen").upload(pfad, f,
          { contentType: f.type || "application/octet-stream", upsert: false }), 120000, "Zertifikat hochladen");
        if (r.error) throw r.error;
        const url = alt.db.storage.from("zeichnungen").getPublicUrl(pfad).data.publicUrl;
        const ein = await alt.zeitlimit(alt.db.from(TABELLE).insert({ be_nr: String(beNr), pos: p ? p.pos : null, beleg_id: belegId || null,
          artikel_id: (p && p.artikel_id) || null, name: f.name || "Zertifikat", url, pfad, erstellt_von: (alt.meinName && alt.meinName()) || null })
          .select("*").single(), 15000, "Zertifikat speichern");
        if (ein.error) {
          // Ohne Zeile bliebe die Datei verwaist in der Ablage
          try { await alt.db.storage.from("zeichnungen").remove([pfad]); } catch { /* bleibt eben */ }
          throw ein.error;
        }
        alt.merkeSchritt("Zertifikat anfügen", alt.rueckWeg(TABELLE, { id: ein.data.id }));
        gut++;
      } catch (f2) {
        alt.meldung(fehltTabelle(f2) ? "Materialzertifikate sind auf dem Server noch nicht eingerichtet."
          : "Zertifikat " + (f.name || "") + " nicht angefügt: " + alt.fehlertext(f2), "fehler");
        break;
      }
    }
    setLaedt(0);
    if (gut) alt.meldung(gut === 1 ? "Zertifikat angefügt." : gut + " Zertifikate angefügt.", "gut");
    st.neu();
  }

  async function chargeSetzen(z, wert) {
    const w = wert.trim() || null;
    if (w === (z.charge || null)) return;
    const vorher = await alt.rueckSichern(TABELLE, { id: z.id });
    const r = await alt.zeitlimit(alt.db.from(TABELLE).update({ charge: w }).eq("id", z.id), 10000, "Charge speichern");
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    if (vorher.length) alt.merkeSchritt("Charge Zertifikat", alt.rueckSetz(TABELLE, vorher[0], { id: z.id }));
    st.neu();
  }

  async function weg(z) {
    if (!(await alt.nachfragen({ titel: "Löschen", gefahr: true, bestaetigen: "Löschen", text: "Zertifikat „" + (z.name || "") + "“ löschen?" }))) return;
    const vorher = await alt.rueckSichern(TABELLE, { id: z.id });
    const r = await alt.zeitlimit(alt.db.from(TABELLE).delete().eq("id", z.id), 10000, "Zertifikat löschen");
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    // Die Datei bleibt in der Ablage, damit Strg + Z die Zeile samt Datei zurückholt
    // („Nichts wird mehr von selbst gelöscht“)
    if (vorher.length) alt.merkeSchritt("Zertifikat löschen", alt.rueckRein(TABELLE, vorher));
    alt.meldung("Zertifikat gelöscht.", "gut");
    st.neu();
  }

  const liste = st.liste || [];
  return <Gruppe titel={"Materialzertifikate" + (liste.length ? " (" + liste.length + ")" : "")} klasse="erp-zert">
    <div data-zert-bestellung={beNr}>
      <Hinweis st={st} />
      {!st.fehlt && darf && <div className="erp-zert__neu">
        {pos.length > 1 && <label className="klein">Zu Position{" "}
          <select value={fuer} onChange={(e) => setFuer(e.target.value)} data-zert-pos="">
            <option value="">ganze Bestellung</option>
            {pos.map((p) => <option key={p.pos} value={String(p.pos)}>{posText(p)}</option>)}
          </select></label>}
        <label className="knopf knopf--klein" data-zert-neu="">{laedt ? "Lädt " + laedt + " …" : "+ Zertifikat anfügen"}
          <input type="file" hidden multiple accept=".pdf,image/*" onChange={hochladen} disabled={!!laedt} /></label>
        <span className="klein">PDF oder Foto, auch hineinziehen.</span>
      </div>}
      {st.liste && liste.length > 0 && <GTabelle kopf={["Zertifikat", "Position", "Charge / Schmelze", "Angefügt", ""]}
        zeilen={liste.map((z) => ({
          key: z.id,
          zellen: [
            <button type="button" className="knopf knopf--klein erp-zert__datei" data-zert-datei={z.name || ""} onClick={() => ansehen(z, "BE " + beNr)}>📄 {z.name || "Zertifikat"}</button>,
            z.pos != null ? posText(pos.find((p) => p.pos === z.pos) || { pos: z.pos, artikel_id: z.artikel_id }) : "ganze Bestellung",
            !darf ? (z.charge || "") : <input className="erp-zert__charge" defaultValue={z.charge || ""} placeholder="—" data-zert-charge=""
              onBlur={(e) => chargeSetzen(z, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }} />,
            datumText(String(z.erstellt_am || "").slice(0, 10)) + (z.erstellt_von ? " · " + z.erstellt_von : ""),
            darf && <button type="button" className="knopf knopf--klein knopf--still" title="Löschen" data-zert-weg="" onClick={() => weg(z)}>✕</button>,
          ],
        }))} />}
      {st.liste && !liste.length && !st.fehlt && <p className="klein">Noch kein Zertifikat zu Bestellung {beNr}.</p>}
    </div>
  </Gruppe>;
}

// ---------- Nur ansehen: beim FA und beim Artikel ----------
// quellen: [{ be, fa }] welche Bestellung zu welchem FA gehört (fa leer beim FA selbst)
function ZertifikatTabelle({ st, quellen, mitFa, leer, titel }) {
  const liste = st.liste || [];
  const fasJe = new Map();
  quellen.forEach((q) => { if (!q.fa) return; if (!fasJe.has(q.be)) fasJe.set(q.be, new Set()); fasJe.get(q.be).add(q.fa); });
  return <>
    <Hinweis st={st} />
    {st.liste && (liste.length
      ? <GTabelle kopf={["Zertifikat", "Bestellung", "Charge / Schmelze"].concat(mitFa ? ["FA"] : []).concat(["Angefügt"])}
        zeilen={liste.map((z) => ({
          key: z.id, klick: () => ansehen(z, titel),
          zellen: [<span data-zert-datei={z.name || ""}>📄 {z.name || "Zertifikat"}</span>, z.be_nr + (z.pos != null ? " / " + z.pos : ""), z.charge || ""]
            .concat(mitFa ? [[...(fasJe.get(z.be_nr) || [])].sort().reverse().join(", ")] : [])
            .concat([datumText(String(z.erstellt_am || "").slice(0, 10))]),
        }))} />
      : !st.fehlt && <p className="klein">{leer}</p>)}
  </>;
}

// Bestellnummern eines FA: Material auf der Planwand und Material-Entnahmen im ERP
export async function faBestellungen(d, b) {
  const nrn = new Set();
  (d.bewegungen || []).filter((x) => x.beleg_id === b.id).forEach((x) => { const n = beNrAusCharge(x.charge); if (n) nrn.add(n); });
  const pw = (b.daten && b.daten.planwand) || {};
  try {
    // „Menge vorhanden oder bestellt“ (material_menge) ist das Feld, in dem die Bestellnummer
    // wirklich steht (Patrick 10.12.2026, z. B. „800 kg · Notz 2026008219“); vorher nur Material und Notiz
    let q = alt.db.from("jobs").select("material_bez, material_menge, plan_note");
    q = pw.job_id ? q.eq("id", pw.job_id) : q.eq("fa_nr", b.nr);
    const r = await alt.zeitlimit(q.limit(5), 15000, "Planwand lesen");
    (r.data || []).forEach((j) => beNrnAusText(j.material_menge, j.material_bez, j.plan_note).forEach((n) => nrn.add(n)));
  } catch { /* ohne Planwand nur die ERP-Buchungen */ }
  return [...nrn];
}

export function FaZertifikate({ d, b }) {
  const [nrn, setNrn] = useState(null);
  useEffect(() => { let weg = false; faBestellungen(d, b).then((n) => { if (!weg) setNrn(n); }); return () => { weg = true; }; }, [b.id, d]);
  const st = useZertifikate(nrn || []);
  const n = (st.liste || []).length;
  return <Gruppe titel={"Materialzertifikate" + (n ? " (" + n + ")" : "")} klasse="erp-zert">
    <div data-zert-fa={b.nr}>
      {nrn === null ? <p className="klein">Lädt …</p>
        : <ZertifikatTabelle st={st} quellen={[]} titel={"FA " + b.nr}
          leer={nrn.length ? "Zu Bestellung " + nrn.join(", ") + " ist noch kein Zertifikat angefügt."
            : "Keine Rohmaterial-Bestellnummer beim Material dieses FA (Planwand)."} />}
    </div>
  </Gruppe>;
}

// Bestellungen eines Artikels: bei Hofer-Artikeln über alle Aufträge der Planwand
// (HOCO Nr.) und die FAs im ERP, bei Rohmaterial die Bestellungen, in denen er steht
async function artikelBestellungen(d, a) {
  const quellen = [];
  const dazu = (be, fa) => { if (be && !quellen.some((q) => q.be === be && q.fa === fa)) quellen.push({ be, fa: fa || "" }); };
  if (a.art === "rohmaterial") {
    (d.positionen || []).filter((p) => p.artikel_id === a.id).forEach((p) => {
      const bel = d.belegMap.get(p.beleg_id);
      if (bel && bel.typ === "bestellung") dazu(bel.nr, "");
    });
    return quellen;
  }
  const fas = (d.belege || []).filter((b) => b.typ === "fertigung" && (d.posJe.get(b.id) || []).some((p) => p.artikel_id === a.id));
  const faIds = new Map(fas.map((b) => [b.id, b.nr]));
  (d.bewegungen || []).filter((x) => faIds.has(x.beleg_id)).forEach((x) => dazu(beNrAusCharge(x.charge), faIds.get(x.beleg_id)));
  if (a.nr) {
    try {
      const r = await alt.zeitlimit(alt.db.from("jobs").select("fa_nr, material_bez, material_menge, plan_note").eq("job_number", a.nr).limit(500), 15000, "Planwand lesen");
      (r.data || []).forEach((j) => beNrnAusText(j.material_menge, j.material_bez, j.plan_note).forEach((n) => dazu(n, j.fa_nr || "")));
    } catch { /* ohne Planwand nur die ERP-Buchungen */ }
  }
  return quellen;
}

export function ArtikelZertifikate({ d, a }) {
  const [quellen, setQuellen] = useState(null);
  useEffect(() => {
    let weg = false;
    if (!a || !a.id) { setQuellen([]); return undefined; }
    artikelBestellungen(d, a).then((q) => { if (!weg) setQuellen(q); }).catch(() => { if (!weg) setQuellen([]); });
    return () => { weg = true; };
  }, [a && a.id, d]);
  const st = useZertifikate((quellen || []).map((q) => q.be));
  const n = (st.liste || []).length;
  return <div className="erp-zert erp-art-zert" data-zert-artikel={(a && a.nr) || ""}>
    <b>Materialzertifikate{n ? " (" + n + ")" : ""}</b>
    {quellen === null ? <p className="klein">Lädt …</p>
      : <ZertifikatTabelle st={st} quellen={quellen} mitFa={a.art !== "rohmaterial"} titel={a.nr || ""}
        leer={quellen.length ? "Zu den Bestellungen dieses Artikels ist noch kein Zertifikat angefügt." : "Keine Rohmaterial-Bestellungen zu diesem Artikel gefunden."} />}
  </div>;
}

// Spalte „Zertifikat“ in der Liste der Bestellungen (1.975.0, Patrick 30. November 2026:
// „in der liste der bestellungen eine spalte mit dem link zum rohmaterialzertifikat,
// wenn vorhanden“). Einmal alle Zertifikate (nur Nr., Name, Adresse), je Bestellnummer.
export function useZertifikateJeBestellung(an) {
  const [je, setJe] = useState(() => new Map());
  useEffect(() => {
    if (!an) return undefined;
    let weg = false;
    const laden = async () => {
      try {
        const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, be_nr, name, url, charge").order("erstellt_am", { ascending: true }).limit(10000), 15000, "Zertifikate");
        if (r.error) throw r.error;
        const m = new Map();
        (r.data || []).forEach((z) => { const k = String(z.be_nr || ""); if (k) m.set(k, (m.get(k) || []).concat([z])); });
        if (!weg) setJe(m);
      } catch { /* ohne Tabelle bleibt die Spalte leer */ }
    };
    laden();
    window.addEventListener("hofer-erp-neu", laden);
    return () => { weg = true; window.removeEventListener("hofer-erp-neu", laden); };
  }, [an]);
  return je;
}

// Prüfprotokoll als PDF wie in QS → Prüfberichte (ganze Zeile erst beim Antippen holen)
let pdfLaeuft = false;
async function pruefberichtZeigen(x) {
  if (x.excel) { alt.betrachter(x.url, x.titel || x.name || "Prüfbericht-Vorlage", false, "excel"); return; }
  if (x.url) { alt.betrachter(x.url, x.name || "Prüfbericht", istPdf(x)); return; }
  if (pdfLaeuft) return;
  pdfLaeuft = true;
  try {
    alt.meldung("Prüfbericht wird als PDF erstellt …");
    const r = await alt.zeitlimit(alt.db.from("pruefprotokolle").select("*").eq("id", x.pid), 15000, "Prüfbericht");
    if (r.error) throw r.error;
    const w = (r.data || [])[0];
    if (!w) throw new Error("Prüfbericht nicht gefunden");
    const { protokollPdf } = await import("../qs/Pruefberichte.jsx");
    const blob = await protokollPdf(w);
    const name = ("Prüfprotokoll " + (w.hoco_nr || "") + " " + artName(w.kopf).kurz + (w.fa_nr ? " FA " + w.fa_nr : "") + " " + (w.datum || "") + ".pdf").replace(/[\\/:*?"<>|]/g, "");
    alt.betrachter(URL.createObjectURL(blob), name, true);
  } catch (f) { alt.meldung("PDF ging nicht: " + alt.fehlertext(f), "fehler"); }
  pdfLaeuft = false;
}

export function ZertLinks({ liste }) {
  if (!liste || !liste.length) return "";
  const zert = liste.filter((z) => !z.art);
  const pruef = liste.filter((z) => z.art);
  return <span className="erp-zert-links" data-erp-zert-links={liste.length}>
    {/* Mehrere, wenn der Lieferant mehrere Chargen liefert (Patrick): je eines mit Nummer */}
    {zert.map((z, i) => <a key={z.id} href={z.url} title={(z.name || "Zertifikat") + (z.charge ? " · Charge " + z.charge : "")} data-erp-zert-link=""
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); ansehen(z); }}>{zert.length > 1 ? "📄 " + (z.charge || i + 1) : "📄 Zertifikat"}</a>)}
    {/* Prüfberichte (1.1168.0): Protokolle der QS zur FA Nr. und spezielle Prüfberichte am FA */}
    {pruef.map((x) => <a key={x.id} href={x.url || "#"} data-erp-pruef-link={x.art} className={x.offen ? "erp-pruef-offen" : ""}
      title={x.titel + (x.offen ? " (noch offen)" : "")}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); pruefberichtZeigen(x); }}>{(x.art === "vorlage" ? "📑 " : x.art === "za" ? "🧾 " : "📋 ") + x.kurz + (x.offen ? " (offen)" : "")}</a>)}
  </span>;
}

// ---------- Zertifikate in den Logistik-Listen (seit 1.1167.0) ----------
// Patrick 10. Dezember 2026: „kannst du mir auch in der suchleiste für zu erstellende lieferscheine,
// di zertifikate anzeigen? oder generell im bereich logistik in den suchleisten, wo zertifikate
// verlinkt sein können?“ Jede Liste, deren Zeile an einem FA hängt, bekommt eine Spalte „Zertifikat“.
// Weg wie beim FA (faBestellungen), nur für viele FAs auf einmal: Bestellnummern aus der Planwand
// („Menge vorhanden oder bestellt“, Material, Notiz) und aus WE-Chargen der Material-Entnahmen,
// dazu einmal alle Zertifikate. Gelesen wird in Stücken zu 100, damit die Anfragen kurz bleiben.
// hocoVon: [[FA-Nr., HOCO Nr.], …] für FAs, die weder im ERP noch auf der Planwand stehen
// (alte Gewatec-FAs in der FA Übersicht), damit auch sie ihre Excel-Vorlage finden (1.1169.1)
export function useZertifikateJeFa(d, faNrn, hocoVon) {
  const nrn = [...new Set((faNrn || []).filter(Boolean).map(String))].sort();
  const extra = (hocoVon || []).filter((x) => x && x[0] && x[1]).map((x) => String(x[0]) + "=" + String(x[1]));
  const schluessel = nrn.join(",") + (extra.length ? "|" + [...new Set(extra)].sort().join(",") : "");
  const [st, setSt] = useState({ jobs: null, zert: null, pruef: null });
  useEffect(() => {
    let weg = false;
    // Ohne FA nichts laden (z. B. Listen anderer Belegarten, die den Haken nicht brauchen)
    if (!schluessel) { setSt({ jobs: new Map(), zert: new Map(), pruef: new Map() }); return undefined; }
    const laden = async () => {
      const [teilFa, teilHoco] = schluessel.split("|");
      // Schlüssel „a:…“ sind keine FA, sondern Zeilen, die nur eine HOCO Nr. haben (Lieferschein anlegen ohne FA-Charge)
      const liste = teilFa ? teilFa.split(",").filter((n) => !n.startsWith("a:")) : [];
      const fa = (d.belege || []).filter((b) => b.typ === "fertigung" && liste.includes(String(b.nr)));
      const jobFa = new Map();
      fa.forEach((b) => { const j = ((b.daten || {}).planwand || {}).job_id; if (j) jobFa.set(String(j), String(b.nr)); });
      const jobs = new Map(); // FA-Nr. → Bestellnummern aus der Planwand
      const dazu = (nr, n) => { if (nr) jobs.set(nr, [...new Set((jobs.get(nr) || []).concat(n))]); };
      const hocoJe = new Map(); // FA-Nr. → HOCO Nummern (für die Excel-Vorlage, solange kein Protokoll da ist)
      const hocoDazu = (nr, h) => { if (nr && h) hocoJe.set(nr, [...new Set((hocoJe.get(nr) || []).concat([String(h)]))]); };
      const nimm = (r) => ((r && r.data) || []).forEach((j) => {
        const nr = jobFa.get(String(j.id)) || (j.fa_nr ? String(j.fa_nr) : "");
        dazu(nr, beNrnAusText(j.material_menge, j.material_bez, j.plan_note));
        hocoDazu(nr, j.job_number);
      });
      (teilHoco ? teilHoco.split(",") : []).forEach((x) => { const i = x.indexOf("="); hocoDazu(x.slice(0, i), x.slice(i + 1)); });
      // HOCO Nr. auch aus dem Artikel des FA im ERP
      fa.forEach((b) => ((d.posJe && d.posJe.get(b.id)) || []).forEach((p) => { const a = d.artikelMap && d.artikelMap.get(p.artikel_id); if (a && a.nr) hocoDazu(String(b.nr), a.nr); }));
      try {
        const ids = [...jobFa.keys()];
        for (let i = 0; i < ids.length; i += 100) {
          nimm(await alt.zeitlimit(alt.db.from("jobs").select("id, fa_nr, job_number, material_bez, material_menge, plan_note").in("id", ids.slice(i, i + 100)), 15000, "Planwand lesen"));
        }
        const ohneJob = liste.filter((n) => !jobs.has(n));
        for (let i = 0; i < ohneJob.length; i += 100) {
          nimm(await alt.zeitlimit(alt.db.from("jobs").select("id, fa_nr, job_number, material_bez, material_menge, plan_note").in("fa_nr", ohneJob.slice(i, i + 100)), 15000, "Planwand lesen"));
        }
      } catch { /* ohne Planwand nur die ERP-Buchungen */ }
      // Prüfprotokolle der QS je FA Nr. (ohne Messwerte, die kommen erst beim Antippen)
      const pruef = new Map();
      try {
        for (let i = 0; i < liste.length; i += 100) {
          const r = await alt.zeitlimit(alt.db.from("pruefprotokolle").select("id, hoco_nr, fa_nr, kopf, abgeschlossen_am, entscheid, erstellt_am")
            .in("fa_nr", liste.slice(i, i + 100)), 15000, "Prüfprotokolle");
          if (r.error) throw r.error;
          (r.data || []).sort((a, b) => String(a.erstellt_am).localeCompare(String(b.erstellt_am))).forEach((w) => {
            const k = String(w.fa_nr || ""), a = artName(w.kopf);
            pruef.set(k, (pruef.get(k) || []).concat([{ id: "p" + w.id, pid: w.id, art: "pruef", kurz: a.kurz,
              titel: a.name + " " + (w.hoco_nr || "") + " FA " + k + (w.entscheid ? " · " + w.entscheid : ""), offen: !w.abgeschlossen_am }]));
          });
        }
      } catch { /* ohne Tabelle keine Prüfberichte */ }
      // Lieferantenprotokolle ZA extern je FA Nr. (seit 1.1186.0, eingescannt in der Spedition)
      try {
        for (let i = 0; i < liste.length; i += 100) {
          const r = await alt.zeitlimit(alt.db.from("za_protokolle").select("id, fa_nr, be_nr, name, url, erstellt_am")
            .in("fa_nr", liste.slice(i, i + 100)), 15000, "Lieferantenprotokolle");
          if (r.error) throw r.error;
          (r.data || []).sort((a, b) => String(a.erstellt_am).localeCompare(String(b.erstellt_am))).forEach((w) => {
            const k = String(w.fa_nr || "");
            pruef.set(k, (pruef.get(k) || []).concat([{ id: "l" + w.id, art: "za", kurz: "Lieferantenprotokoll", url: w.url, name: w.name || "Lieferantenprotokoll",
              titel: "Lieferantenprotokoll ZA extern" + (w.be_nr ? " · Bestellung " + w.be_nr : "") + " · FA " + k + " · " + (w.name || "") }]));
          });
        }
      } catch { /* ohne Tabelle keine Lieferantenprotokolle */ }
      // Excel-Prüfbericht-Vorlagen der HOCO Nr. (Ablage, pruefbericht_dateien) für FAs ohne Protokoll
      // (1.1169.0, Patrick 10. Dezember 2026: „ja bitte“ auf die Frage, ob die Vorlage erscheinen soll,
      // solange es noch kein Protokoll gibt)
      const vorlagen = new Map();
      try {
        const hocos = [...new Set([...hocoJe.keys()].filter((n) => !pruef.has(n)).flatMap((n) => hocoJe.get(n) || []))];
        for (let i = 0; i < hocos.length; i += 100) {
          const r = await alt.zeitlimit(alt.db.from("pruefbericht_dateien").select("id, hoco_nr, name, url, index_nr")
            .in("hoco_nr", hocos.slice(i, i + 100)), 15000, "Prüfbericht-Vorlagen");
          if (r.error) throw r.error;
          (r.data || []).filter((v) => v.url).sort((a, b) => String(a.name).localeCompare(String(b.name)))
            .forEach((v) => vorlagen.set(String(v.hoco_nr), (vorlagen.get(String(v.hoco_nr)) || []).concat([v])));
        }
      } catch { /* ohne Tabelle keine Vorlagen */ }
      const vorlageJe = new Map();
      hocoJe.forEach((hs, nr) => vorlageJe.set(nr, hs.flatMap((h) => vorlagen.get(h) || [])));
      let zert = new Map();
      try {
        const r = await alt.zeitlimit(alt.db.from(TABELLE).select("id, be_nr, name, url, charge").order("erstellt_am", { ascending: true }).limit(10000), 15000, "Zertifikate");
        if (r.error) throw r.error;
        (r.data || []).forEach((z) => { const k = String(z.be_nr || ""); if (k) zert.set(k, (zert.get(k) || []).concat([z])); });
      } catch { zert = new Map(); /* ohne Tabelle bleibt die Spalte leer */ }
      if (!weg) setSt({ jobs, zert, pruef, vorlageJe });
    };
    laden();
    window.addEventListener("hofer-erp-neu", laden);
    return () => { weg = true; window.removeEventListener("hofer-erp-neu", laden); };
  }, [schluessel]);
  // Material-Entnahmen im ERP (Charge WE-<BE-Nr>-<Pos>) je FA, ohne Server
  const faBuchung = new Map();
  if (schluessel) (d.bewegungen || []).forEach((x) => {
    const n = beNrAusCharge(x.charge);
    const b = n && d.belegMap && d.belegMap.get(x.beleg_id);
    if (b && b.typ === "fertigung") faBuchung.set(String(b.nr), (faBuchung.get(String(b.nr)) || []).concat([n]));
  });
  // Zertifikate zu einer oder mehreren FA-Nummern, ohne doppelte; null = lädt noch
  return (...fas) => {
    if (!st.zert) return null;
    const be = new Set();
    fas.flat().filter(Boolean).forEach((f) => { [...((st.jobs && st.jobs.get(String(f))) || []), ...(faBuchung.get(String(f)) || [])].forEach((n) => be.add(n)); });
    const aus = [];
    be.forEach((n) => (st.zert.get(n) || []).forEach((z) => { if (!aus.some((y) => y.id === z.id)) aus.push(z); }));
    // Dahinter die Prüfberichte: Protokolle der QS und spezielle Prüfberichte am FA (wie Lieferschein → Beilagen)
    const vl = [];
    [...new Set(fas.flat().filter(Boolean).map(String))].forEach((f) => {
      ((st.pruef && st.pruef.get(f)) || []).forEach((x) => aus.push(x));
      ((st.vorlageJe && st.vorlageJe.get(f)) || []).forEach((v) => { if (!vl.some((y) => y.id === v.id)) vl.push(v); });
      const fa = (d.belege || []).find((b) => b.typ === "fertigung" && String(b.nr) === f);
      (((fa && fa.daten) || {}).dokumente || []).forEach((x, i) => x && x.url && aus.push({ id: "s" + fa.id + "-" + i, art: "spezial",
        kurz: "Prüfbericht", titel: (x.name || "Prüfbericht") + " · FA " + f, url: x.url, name: x.name || "Prüfbericht" }));
    });
    // Noch kein Protokoll: die Excel-Vorlage(n) der HOCO Nr. zum Ansehen und Drucken
    if (!aus.some((x) => x.art === "pruef")) vl.forEach((v, i) => aus.push({ id: "v" + v.id, art: "vorlage", url: v.url, name: v.name, excel: true,
      kurz: "Vorlage" + (vl.length > 1 ? " " + (i + 1) : ""), titel: "Prüfbericht-Vorlage " + v.hoco_nr + (v.index_nr ? " Index " + v.index_nr : "") + " · " + (v.name || "") }));
    return aus;
  };
}

// Zelle „Zertifikat“: Links wie in der Bestellliste, „…“ solange geladen wird
export function ZertZelle({ liste }) {
  if (liste === null) return <span className="klein" data-zert-laedt="">…</span>;
  return <ZertLinks liste={liste} />;
}
