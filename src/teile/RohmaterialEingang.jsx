// =================================================================
//  ROHMATERIAL-EINGANG (seit 1.1221.0)
//  Patrick 13. Dezember 2026: „wir brauchen noch einen button um
//  rohmaterial eingänge zu machen … direkt in der planwand im auftrag,
//  bei den rohmaterial daten … eingabe muss datum menge und ls nummer sein“
//  und „den button soll es auch im erp geben in der bestellung“.
//
//  Rohmaterial läuft ohne Lagerbuchung: der Eingang hängt nur an der
//  Bestellposition im HOFER-ERP (daten.eingaenge_rm) und steht dort im
//  Lieferplan unter „Lieferungen“. Lesen und Buchen gehen über die
//  Server-Funktionen aus sql/rohmaterial-eingang.sql, damit es auch aus
//  der Planwand geht, wer kein ERP-Recht hat (nie Externe).
//
//  rohmaterialEingangOeffnen({ nummern, nr, materialBez, nachher })
//    nummern: Bestellnummern zur Auswahl (aus „Menge vorhanden oder bestellt“)
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "./Fenster.jsx";
import { nachfragen, unterlieferungFragen } from "./Dialoge.jsx";

// Bestellnummern im Text („600 kg · Notz 2026008642“): zehn Ziffern, beginnt mit 20
export function bestellNummernIn(text) {
  // Ohne Rückblick im Muster: Safari 16.1 auf den iPads kennt ihn nicht
  return [...new Set([...String(text || "").matchAll(/(^|[^0-9])(20[0-9]{8})(?![0-9])/g)].map((m) => m[2]))];
}

export function rohmaterialEingangDarf() {
  return !!(alt.darfSchreiben && alt.darfSchreiben()) && !(alt.istExtern && alt.istExtern());
}

export function rohmaterialEingangOeffnen({ nummern = [], nr, materialBez = "", nachher } = {}) {
  fensterOeffnen((zu) => <Fenster nummern={nummern} nr0={nr || nummern[0] || ""} materialBez={materialBez}
    nachher={nachher} zu={zu} />, null, "rm-eingang-huelle");
}

const zahl = (v) => { const n = parseFloat(String(v ?? "").replace(/['\s]/g, "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const mengeText = (n) => (alt.zahlText ? alt.zahlText(n) : String(n));
const datumText = (d) => { if (!d) return ""; const [j, m, t] = String(d).slice(0, 10).split("-"); return t + "." + m + "." + j; };
const heute = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

// Eingegangen bisher: von Hand erfasst und aus dem Gewatec
function bisher(p) {
  return (p.eingaenge || []).reduce((s, e) => s + zahl(e.menge), 0) + (p.gewatec || []).reduce((s, e) => s + zahl(e.menge), 0);
}

function Fenster({ nummern, nr0, materialBez, nachher, zu }) {
  const [nr, setNr] = useState(nr0);
  const [pos, setPos] = useState(null); // null = lädt
  const [posId, setPosId] = useState("");
  const [fehler, setFehler] = useState("");
  const [w, setW] = useState({ datum: heute(), menge: "", ls: "" });
  const [laeuft, setLaeuft] = useState(false);

  async function laden(n, behalten) {
    setFehler("");
    if (!/^[0-9]{6,}$/.test(String(n || "").trim())) { setPos([]); return; }
    setPos(null);
    const { data, error } = await alt.db.rpc("rm_bestellung", { p_nr: String(n).trim() });
    if (error) {
      setFehler(/rm_bestellung|function/i.test(error.message) && !/Recht/.test(error.message)
        ? "Die Datenbank kennt diese Funktion noch nicht (sql/rohmaterial-eingang.sql)." : error.message);
      setPos([]); return;
    }
    const l = Array.isArray(data) ? data : [];
    setPos(l);
    if (behalten && l.some((p) => p.id === behalten)) return;
    // Vorschlag: Position mit demselben Material, sonst die erste nicht erledigte
    const mb = norm(materialBez);
    const p = (mb && l.find((x) => norm(x.text) && (mb.includes(norm(x.text)) || norm(x.text).includes(mb))))
      || l.find((x) => !x.erledigt) || l[0];
    setPosId(p ? p.id : "");
  }
  useEffect(() => { laden(nr0); }, []);

  const p = (pos || []).find((x) => x.id === posId);

  async function buchen() {
    if (!p) { alt.meldung("Erst eine Bestellposition wählen.", "warn"); return; }
    if (!w.datum) { alt.meldung("Datum fehlt.", "warn"); return; }
    if (!(zahl(w.menge) > 0)) { alt.meldung("Menge fehlt.", "warn"); return; }
    if (!w.ls.trim()) { alt.meldung("LS-Nr. fehlt.", "warn"); return; }
    // Weniger als offen: Teillieferung oder mit Unterlieferung abschliessen (seit 1.1270.0, Patrick 16. Dezember 2026)
    const offen = p.erledigt ? 0 : zahl(p.menge) - bisher(p);
    let abschliessen = false;
    if (offen > 1e-9 && zahl(w.menge) < offen - 1e-9) {
      const e = p.einheit ? " " + p.einheit : "";
      const wahl = await unterlieferungFragen({ titel: "Weniger als bestellt",
        text: "Eingang " + mengeText(zahl(w.menge)) + e + ", offen waren " + mengeText(offen) + e + ". Was ist mit dem Rest von "
          + mengeText(Math.round((offen - zahl(w.menge)) * 1000) / 1000) + e + "?" });
      if (!wahl) return;
      abschliessen = wahl === "ab";
    }
    setLaeuft(true);
    try {
      const { error } = await alt.db.rpc("rm_eingang_buchen", { p_pos: p.id, p_datum: w.datum, p_menge: zahl(w.menge), p_ls: w.ls.trim() });
      if (error) throw error;
      let zusatz = "", art = "gut";
      if (abschliessen) {
        const r = await alt.db.rpc("rm_pos_abschliessen", { p_pos: p.id });
        if (r.error) { art = "warn"; zusatz = " Abschliessen ging nicht: " + (/rm_pos_abschliessen|function/i.test(r.error.message)
          ? "die Datenbank kennt die Funktion noch nicht (sql/unterlieferung.sql)." : r.error.message); }
        else zusatz = " Position mit Unterlieferung abgeschlossen" + (r.data ? ", Bestellung " + p.nr + " abgeschlossen." : ".");
      }
      alt.meldung("Eingang " + mengeText(zahl(w.menge)) + " " + (p.einheit || "") + " an Bestellung " + p.nr + " gebucht." + zusatz, art);
      setW({ datum: heute(), menge: "", ls: "" });
      await laden(p.nr, p.id);
      if (nachher) nachher();
    } catch (f) {
      alt.meldung("Buchen ging nicht: " + (f.message || f), "fehler");
    } finally { setLaeuft(false); }
  }

  async function loeschen(e) {
    const ok = await nachfragen({ titel: "Eingang löschen", text: "Eingang vom " + datumText(e.datum) + " (" + mengeText(zahl(e.menge))
      + " " + (p.einheit || "") + ", LS " + e.ls + ") löschen?", bestaetigen: "Löschen", gefahr: true });
    if (!ok) return;
    setLaeuft(true);
    try {
      const { error } = await alt.db.rpc("rm_eingang_loeschen", { p_pos: p.id, p_k: e.k });
      if (error) throw error;
      alt.meldung("Eingang gelöscht.", "gut");
      await laden(p.nr, p.id);
      if (nachher) nachher();
    } catch (f) {
      alt.meldung("Löschen ging nicht: " + (f.message || f), "fehler");
    } finally { setLaeuft(false); }
  }

  const liste = p ? [...(p.eingaenge || []).map((e) => ({ ...e, hand: true })),
    ...(p.gewatec || []).map((e) => ({ datum: e.datum, menge: e.menge, ls: e.nr, gw: true }))]
    .sort((a, b) => String(a.datum).localeCompare(String(b.datum))) : [];

  return (
    <div className="dialog rm-eingang" role="dialog" id="rm-eingang">
      <h2>Rohmaterial-Eingang</h2>
      <p className="klein gedaempft">Ohne Lagerbuchung. Der Eingang steht danach bei der Bestellung im HOFER-ERP unter „Lieferungen“.</p>
      <div className="rm-eingang__zeile">
        <label className="feld"><span>Bestell-Nr.</span>
          <input type="text" id="rm-nr" inputMode="numeric" value={nr} list="rm-nummern" autoComplete="off"
            onChange={(e) => setNr(e.target.value)} onBlur={() => laden(nr)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); laden(nr); } }} />
          {nummern.length > 1 && <datalist id="rm-nummern">{nummern.map((n) => <option key={n} value={n} />)}</datalist>}
        </label>
        {nummern.length > 1 && <div className="rm-eingang__wahl">{nummern.map((n) =>
          <button key={n} type="button" className={"knopf knopf--klein" + (n === nr ? " knopf--haupt" : "")}
            onClick={() => { setNr(n); laden(n); }}>{n}</button>)}</div>}
      </div>
      {pos === null && <p className="klein">Lädt …</p>}
      {fehler && <p className="klein rm-eingang__fehler" id="rm-fehler">{fehler}</p>}
      {pos && !fehler && !pos.length && <p className="klein rm-eingang__fehler" id="rm-keine">
        {nr.trim() ? "Bestellung " + nr.trim() + " gibt es im HOFER-ERP nicht." : "Bitte die Bestell-Nr. eintippen."}</p>}
      {pos && pos.length > 0 && <>
        <p className="klein" id="rm-lieferant"><b>{pos[0].lieferant}</b> · Bestellung {pos[0].nr}</p>
        {pos.length > 1 && <label className="feld"><span>Position</span>
          <select id="rm-pos" value={posId} onChange={(e) => setPosId(e.target.value)}>
            {pos.map((x) => <option key={x.id} value={x.id}>{x.pos} · {x.text} · {mengeText(zahl(x.menge))} {x.einheit}</option>)}
          </select></label>}
        {p && <div className="rm-eingang__pos" id="rm-pos-info">
          {pos.length === 1 && <div><b>{p.pos}</b> {p.text}</div>}
          <div>Bestellt {mengeText(zahl(p.menge))} {p.einheit} · eingegangen <b id="rm-bisher">{mengeText(bisher(p))}</b> {p.einheit}
            {p.unter ? " · abgeschlossen mit Unterlieferung" : p.erledigt ? " · im Gewatec erledigt" : ""}</div>
          {liste.length > 0 && <table className="rm-eingang__liste" id="rm-liste"><tbody>
            {liste.map((e, i) => <tr key={e.k || "gw" + i} data-rm-eingang={e.k || ""}>
              <td>{datumText(e.datum)}</td><td className="rechts">{mengeText(zahl(e.menge))} {p.einheit}</td>
              <td className="rm-eingang__ls">{e.ls || "–"}</td><td className="gedaempft">{e.gw ? "Gewatec" : e.von}</td>
              <td>{e.hand && <button type="button" className="knopf knopf--klein knopf--still" title="Eingang löschen"
                aria-label="Eingang löschen" disabled={laeuft} onClick={() => loeschen(e)}>✕</button>}</td>
            </tr>)}</tbody></table>}
        </div>}
        <div className="rm-eingang__felder">
          <label className="feld"><span>Datum</span>
            <input type="date" id="rm-datum" value={w.datum} onChange={(e) => setW({ ...w, datum: e.target.value })} /></label>
          <label className="feld"><span>Menge{p && p.einheit ? " (" + p.einheit + ")" : ""}</span>
            <input type="text" id="rm-menge" inputMode="decimal" data-fokus="" value={w.menge}
              onChange={(e) => setW({ ...w, menge: e.target.value })} /></label>
          <label className="feld"><span>LS-Nr.</span>
            <input type="text" id="rm-ls" value={w.ls} autoComplete="off"
              onChange={(e) => setW({ ...w, ls: e.target.value })}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); buchen(); } }} /></label>
        </div>
      </>}
      <div className="dialog__knoepfe">
        <button type="button" className="knopf knopf--still" onClick={zu}>Schliessen</button>
        <button type="button" className="knopf knopf--haupt" id="rm-buchen" disabled={laeuft || !p} onClick={buchen}>
          {laeuft ? "Lädt …" : "Eingang buchen"}</button>
      </div>
    </div>
  );
}
