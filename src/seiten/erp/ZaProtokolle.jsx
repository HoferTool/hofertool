// HOFER-ERP: Lieferantenprotokolle ZA extern (seit 1.1186.0), Ablauf in daten/zaProtokolle.js.
// - Kachel „Lieferantenprotokolle ZA“ in der Logistik: alle eingescannten Protokolle, was
//   zugewiesen ist und was nicht, von Hand zuweisen oder ändern.
// - Gruppe „Lieferantenprotokolle ZA extern“ in der Bestellung ZA extern und im FA.
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { Gruppe } from "./Stamm.jsx";
import { Tabelle, Suche, passt } from "./teile.jsx";
import { erpDarfSchreiben } from "../../daten/erpRechte.js";
import { partnerText, artikelText } from "../../daten/erp.js";
import { TABELLE, fehltTabelle, zuweisenDurchgang, zuordnen, protokolleLesen } from "../../daten/zaProtokolle.js";

const istPdf = (z) => /\.pdf($|\?)/i.test(z.name || z.url || "");
export const protokollAnsehen = (z) => alt.betrachter(z.url, (z.name || "Lieferantenprotokoll") + (z.fa_nr ? " · FA " + z.fa_nr : ""), istPdf(z));
const zeit = (t) => (t ? new Date(t).toLocaleString("de-CH", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");
const ZUSTAND = { neu: "wird gelesen …", zugewiesen: "zugewiesen", unklar: "nicht erkannt" };

function useProtokolle(filter, an = true) {
  const schluessel = JSON.stringify(filter || {});
  const [st, setSt] = useState({ liste: null, fehlt: false, fehler: "" });
  const [runde, setRunde] = useState(0);
  useEffect(() => {
    if (!an) return undefined;
    let weg = false;
    const f = filter || {};
    if ((f.faNrn && !f.faNrn.length) || (f.beNrn && !f.beNrn.length)) { setSt({ liste: [], fehlt: false, fehler: "" }); return undefined; }
    protokolleLesen(f).then((liste) => { if (!weg) setSt({ liste, fehlt: false, fehler: "" }); })
      .catch((e) => { if (!weg) setSt({ liste: [], fehlt: fehltTabelle(e), fehler: fehltTabelle(e) ? "" : alt.fehlertext(e) }); });
    const neu = () => setRunde((x) => x + 1);
    window.addEventListener("hofer-za-protokolle", neu);
    return () => { weg = true; window.removeEventListener("hofer-za-protokolle", neu); };
  }, [schluessel, runde, an]);
  return { ...st, neu: () => setRunde((x) => x + 1) };
}

// Bestellung (und Lieferant, Artikel) zu einer Zeile
function bezug(d, z) {
  const b = z.beleg_id ? d.belegMap.get(z.beleg_id) : d.belege.find((x) => x.typ === "bestellung" && String(x.nr) === String(z.be_nr || ""));
  const p = b && (d.posJe.get(b.id) || []).find((x) => x.artikel_id);
  return { b, lief: b && d.partnerMap.get(b.partner_id), art: p && d.artikelMap.get(p.artikel_id) };
}

// ---------- Von Hand zuweisen ----------
function ZuweisenFenster({ d, z, zu, fertig }) {
  const [nr, setNr] = useState(z.be_nr || z.fa_nr || "");
  const [laeuft, setLaeuft] = useState(false);
  const vorschau = nr.trim() ? zuordnen(d, { nummern: [nr.trim()] }) : null;
  const speichern = async (werte) => {
    setLaeuft(true);
    try {
      const vorher = await alt.rueckSichern(TABELLE, { id: z.id });
      const r = await alt.zeitlimit(alt.db.from(TABELLE).update({ ...werte, geaendert_am: new Date().toISOString(),
        geaendert_von: (alt.meinName && alt.meinName()) || null }).eq("id", z.id), 15000, "Lieferantenprotokoll zuweisen");
      if (r.error) throw r.error;
      if (vorher.length) alt.merkeSchritt("Lieferantenprotokoll zuweisen", alt.rueckSetz(TABELLE, vorher[0], { id: z.id }));
      alt.meldung(werte.zustand === "neu" ? "Wird neu gelesen." : "Zugewiesen.", "gut");
      zu(); fertig();
    } catch (e) { alt.meldung(alt.fehlertext(e), "fehler"); setLaeuft(false); }
  };
  return (
    <div className="dialog erp-fenster erp-fenster--breit" role="dialog" data-za-prot-zuweisen={z.id}>
      <h2>Lieferantenprotokoll zuweisen</h2>
      <p className="klein">{z.name} · {zeit(z.erstellt_am)} · <a href="#" onClick={(e) => { e.preventDefault(); protokollAnsehen(z); }}>ansehen</a></p>
      <div className="erp-formular">
        <label className="erp-feld erp-feld--breit">Bestellnummer ZA extern oder FA Nr.
          <input value={nr} onChange={(e) => setNr(e.target.value)} autoFocus data-za-prot-nr="" placeholder="z. B. 2026001234 oder 123456" />
        </label>
      </div>
      {vorschau && <p className={vorschau.zustand === "zugewiesen" ? "klein" : "fehler"} data-za-prot-vorschau="">
        {vorschau.zustand === "zugewiesen"
          ? [vorschau.be_nr ? "Bestellung " + vorschau.be_nr : "", vorschau.fa_nr ? "FA " + vorschau.fa_nr : "",
            vorschau.be_nr ? "" : "(keine Bestellung ZA extern zum FA)"].filter(Boolean).join(" · ")
          : "Keine Bestellung ZA extern und kein FA mit dieser Nummer."}
      </p>}
      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" data-nein="" onClick={zu}>Abbrechen</button>
        <button type="button" className="knopf knopf--still" disabled={laeuft} data-za-prot-neu-lesen=""
          onClick={() => speichern({ zustand: "neu", erkannt: null, fa_nr: null, be_nr: null, beleg_id: null, notiz: null })}>Neu lesen lassen</button>
        <button type="button" className="knopf knopf--haupt" disabled={laeuft || !vorschau || vorschau.zustand !== "zugewiesen"} data-za-prot-speichern=""
          onClick={() => speichern({ zustand: "zugewiesen", erkannt: "hand", fa_nr: vorschau.fa_nr, be_nr: vorschau.be_nr, beleg_id: vorschau.beleg_id,
            notiz: "von Hand" })}>Zuweisen</button>
      </div>
    </div>
  );
}

// ---------- Kachel in der Logistik ----------
export function ProtokolleLogistik({ d, neu, belegOeffnen }) {
  const st = useProtokolle({});
  const [suche, setSuche] = useState("");
  const [nurOffen, setNurOffen] = useState(false);
  const [liest, setLiest] = useState(false);
  const darf = erpDarfSchreiben("logistik") || erpDarfSchreiben("bestellung");
  // Beim Öffnen gleich lesen, was neu da ist
  const lesen = async () => {
    setLiest(true);
    try { await zuweisenDurchgang({ hoechstens: 20 }); } finally { setLiest(false); st.neu(); }
  };
  useEffect(() => { if (darf) lesen(); }, []);
  const liste = (st.liste || []).filter((z) => (!nurOffen || z.zustand !== "zugewiesen")).filter((z) => {
    const { lief, art } = bezug(d, z);
    return passt(suche, [z.name, z.fa_nr, z.be_nr, lief && lief.name, art && artikelText(art), z.notiz].join(" "));
  });
  const offen = (st.liste || []).filter((z) => z.zustand !== "zugewiesen").length;
  const zuweisen = (z) => {
    if (!darf) { protokollAnsehen(z); return; }
    fensterOeffnen((zu) => <ZuweisenFenster d={d} z={z} zu={zu} fertig={() => st.neu()} />);
  };
  return (
    <section className="logi-funktion" data-logi-funktion="za-prot">
      <div className="mat-kopf">
        <h2 className="logi-funktion__titel">Lieferantenprotokolle ZA extern</h2>
        <Suche wert={suche} setzen={setSuche} platzhalter="FA, Bestellung, Lieferant, Artikel …" />
        <label className="klein"><input type="checkbox" checked={nurOffen} onChange={(e) => setNurOffen(e.target.checked)} /> nur nicht zugewiesene{offen ? " (" + offen + ")" : ""}</label>
        {darf && <button type="button" className="knopf knopf--klein" disabled={liest} onClick={lesen} data-za-prot-lesen="">{liest ? "Liest …" : "Neue jetzt lesen"}</button>}
      </div>
      <p className="klein">Eingescannt in der Spedition (Begleitblatt oder Bestellung ZA extern zusammen mit dem Protokoll des Lieferanten), Ordner „Lieferantenprotokolle ZA Extern“. Die App liest den QR-Code bzw. die Nummer und weist das Protokoll der Bestellung und dem FA zu. Der Dateiname öffnet das Protokoll, die Zeile antippen weist von Hand zu.</p>
      {st.fehlt ? <p className="klein">Die Lieferantenprotokolle sind auf dem Server noch nicht eingerichtet (sql/za-protokolle.sql).</p>
        : st.fehler ? <p className="fehler">{st.fehler}</p>
          : st.liste === null ? <p className="klein">Lädt …</p>
            : <Tabelle lager={d} kopf={["Eingescannt", "Datei", "Stand", "FA", "Bestellung", "Lieferant", "Artikel", "Erkannt"]}
              leer={nurOffen ? "Alle Protokolle sind zugewiesen." : "Noch keine Lieferantenprotokolle eingescannt."}
              zeilen={liste.map((z) => {
                const { b, lief, art } = bezug(d, z);
                const fa = z.fa_nr && d.belege.find((x) => x.typ === "fertigung" && String(x.nr) === String(z.fa_nr));
                return {
                  key: z.id, klasse: z.zustand === "unklar" ? "erp-rot" : "", klick: () => zuweisen(z), sort: [z.erstellt_am || ""],
                  zellen: [zeit(z.erstellt_am),
                    <a href={z.url} data-za-prot-datei="" onClick={(e) => { e.preventDefault(); e.stopPropagation(); protokollAnsehen(z); }}>{"📄 " + (z.name || "Protokoll")}</a>,
                    <span data-za-prot-zustand={z.zustand}>{ZUSTAND[z.zustand] || z.zustand}</span>,
                    fa ? <a href="#" onClick={(e) => { e.preventDefault(); e.stopPropagation(); belegOeffnen(d, neu, fa); }}>{z.fa_nr}</a> : (z.fa_nr || "–"),
                    b ? <a href="#" data-za-prot-be={b.nr} onClick={(e) => { e.preventDefault(); e.stopPropagation(); belegOeffnen(d, neu, b); }}>{b.nr}</a> : (z.be_nr || "–"),
                    lief ? partnerText(lief) : "–", art ? artikelText(art) : "–",
                    <span className="klein">{[z.erkannt === "qr" ? "QR-Code" : z.erkannt === "text" ? "Text" : z.erkannt === "hand" ? "von Hand" : "", z.notiz].filter(Boolean).join(" · ")}</span>],
                };
              })} />}
    </section>
  );
}

// ---------- Gruppe in Bestellung ZA extern und FA ----------
export function ProtokolleGruppe({ d, b }) {
  const fa = b.typ === "fertigung";
  const st = useProtokolle(fa ? { faNrn: [String(b.nr)] } : { beNrn: [String(b.nr)] });
  const liste = st.liste || [];
  // Nur wenn es welche gibt: die meisten FAs haben keine externen Arbeitsgänge
  if (st.fehlt || !liste.length) return null;
  return <Gruppe titel={"Lieferantenprotokolle ZA extern" + (liste.length ? " (" + liste.length + ")" : "")} klasse="erp-zert">
    <div data-za-prot-gruppe={b.nr}>
      <ul className="erp-za-prot-liste">{liste.map((z) => <li key={z.id}>
        <a href={z.url} data-za-prot-link="" onClick={(e) => { e.preventDefault(); protokollAnsehen(z); }}>{"📄 " + (z.name || "Protokoll")}</a>
        <span className="klein"> · {zeit(z.erstellt_am)}{fa && z.be_nr ? " · Bestellung " + z.be_nr : ""}{!fa && z.fa_nr ? " · FA " + z.fa_nr : ""}</span>
      </li>)}</ul>
    </div>
  </Gruppe>;
}

// Für die Liste der Kacheln: Zahl der nicht zugewiesenen (einmal je Öffnen des Reiters geladen)
let zahlStand = { n: 0, zeit: 0 };
export function nichtZugewiesen() {
  if (Date.now() - zahlStand.zeit > 60000) {
    zahlStand.zeit = Date.now();
    if (alt.db) Promise.resolve().then(() => alt.zeitlimit(alt.db.from(TABELLE).select("id").neq("zustand", "zugewiesen").limit(500), 10000, "Lieferantenprotokolle"))
      .then((r) => { const n = (r && r.data && r.data.length) || 0; if (!r.error && n !== zahlStand.n) { zahlStand.n = n; window.dispatchEvent(new Event("hofer-za-protokolle")); } }, () => {});
  }
  return zahlStand.n;
}
