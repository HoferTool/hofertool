// Einstellungen → ERP-Rechte: Benutzergruppen für das HOFER-ERP mit
// „Lesen“ oder „Schreiben“ je Bereich (seit 1.969.0, Wunsch Patrick
// 29. November 2026). Sieht nur Patrick; welche Person in welcher Gruppe
// ist, stellt er unter Nutzer im Fenster der Person ein.
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { Gruppe } from "./teile.jsx";
import { ERP_BEREICHE, NUR_LESEN, gruppenLaden, gruppenSpeichern } from "../daten/erpRechte.js";

const STUFEN = [["", "Kein Zugriff"], ["lesen", "Lesen"], ["schreiben", "Schreiben"]];

export default function ErpRechte() {
  const [liste, setListe] = useState(null);
  const [personen, setPersonen] = useState([]);
  useEffect(() => {
    gruppenLaden().then((g) => setListe(g.map((x) => ({ ...x, rechte: { ...(x.rechte || {}) } }))));
    alt.db.from("profiles").select("id, full_name, email, einstellungen").then((r) => setPersonen(r.data || []), () => {});
  }, []);

  const speichern = async (neu, gut) => {
    const vorher = liste;
    setListe(neu);
    try { await gruppenSpeichern(neu); await kalkNachfuehren(neu, personen); if (gut) alt.meldung(gut, "gut"); }
    catch (e) { setListe(vorher); alt.meldung("Nicht gespeichert: " + alt.fehlertext(e), "fehler"); }
  };
  const neueGruppe = async () => {
    const w = await alt.dialogFelder({ titel: "Neue Benutzergruppe", felder: [{ name: "name", label: "Name der Gruppe", pflicht: true }], bestaetigen: "Anlegen" });
    if (!w || !String(w.name || "").trim()) return;
    const id = "g" + Date.now().toString(36);
    speichern([...liste, { id, name: String(w.name).trim(), rechte: {} }], "Gruppe angelegt.");
  };
  const aendern = (id, felder, gut) => speichern(liste.map((g) => (g.id === id ? { ...g, ...felder } : g)), gut);
  const wegnehmen = async (g) => {
    const drin = personen.filter((p) => (p.einstellungen || {}).erpGruppe === g.id).length;
    const ok = await alt.nachfragen({ titel: "Gruppe löschen?",
      text: "„" + g.name + "“ löschen?" + (drin ? " " + drin + " Person(en) sind in dieser Gruppe und sehen danach im ERP nichts mehr." : ""),
      bestaetigen: "Löschen", gefahr: true });
    if (ok) speichern(liste.filter((x) => x.id !== g.id), "Gruppe gelöscht.");
  };

  if (!liste) return <div className="laedt">Lädt …</div>;
  return (
    <Gruppe titel="HOFER-ERP: Benutzergruppen" text={"Je Bereich „Kein Zugriff“, „Lesen“ oder „Schreiben“. Welche Person in welcher Gruppe ist, "
      + "stellst du unter Nutzer im Fenster der Person ein. Admins dürfen immer alles, Externe nie."}
      aktionen={<button className="knopf knopf--haupt" data-erp-gruppe-neu="" onClick={neueGruppe}>+ Neue Gruppe</button>}>
      {!liste.length && <p className="es-gruppe__text">Noch keine Gruppe. Ohne Gruppe darf eine Person mit ERP-Zugriff alles.</p>}
      <div className="erp-gruppen">{liste.map((g) => {
        const drin = personen.filter((p) => (p.einstellungen || {}).erpGruppe === g.id);
        return (
          <div className="erp-gruppe" key={g.id} data-erp-gruppe={g.id}>
            <div className="erp-gruppe__kopf">
              <input className="feld" defaultValue={g.name} data-erp-gruppe-name={g.id}
                onBlur={(e) => { const n = e.target.value.trim(); if (n && n !== g.name) aendern(g.id, { name: n }, "Name gespeichert."); }} />
              <button className="linkknopf" onClick={() => speichern(liste.map((x) => x.id === g.id
                ? { ...x, rechte: Object.fromEntries(ERP_BEREICHE.map(([w]) => [w, NUR_LESEN.has(w) ? "lesen" : "schreiben"])) } : x), "Alles auf Schreiben.")}>Alles schreiben</button>
              <button className="linkknopf" onClick={() => speichern(liste.map((x) => x.id === g.id
                ? { ...x, rechte: Object.fromEntries(ERP_BEREICHE.map(([w]) => [w, "lesen"])) } : x), "Alles auf Lesen.")}>Alles lesen</button>
              <button className="linkknopf linkknopf--gefahr" data-erp-gruppe-weg={g.id} onClick={() => wegnehmen(g)}>Löschen</button>
            </div>
            <div className="erp-gruppe__rechte">{ERP_BEREICHE.map(([w, t]) => (
              <label className="erp-gruppe__recht" key={w}><span>{t}</span>
                <select className="auswahl" data-erp-recht={g.id + ":" + w} value={(g.rechte || {})[w] || ""}
                  onChange={(e) => { const r = { ...(g.rechte || {}) }; if (e.target.value) r[w] = e.target.value; else delete r[w]; aendern(g.id, { rechte: r }, "Gespeichert."); }}>
                  {STUFEN.filter(([s]) => !(s === "schreiben" && NUR_LESEN.has(w))).map(([s, st]) => <option key={s} value={s}>{st}</option>)}
                </select></label>
            ))}</div>
            <p className="es-gruppe__text">{drin.length ? "In der Gruppe: " + drin.map((p) => p.full_name || p.email).join(", ") : "Noch niemand in dieser Gruppe."}</p>
          </div>
        );
      })}</div>
    </Gruppe>
  );
}

// Die Datenbank lässt die Kalkulation nur mit dem Vermerk kalkulationSehen
// lesen: nach jeder Gruppenänderung bei den Mitgliedern nachführen.
async function kalkNachfuehren(liste, personen) {
  for (const p of personen) {
    const gid = (p.einstellungen || {}).erpGruppe;
    const g = gid && liste.find((x) => x.id === gid);
    if (!g) continue;
    const soll = !!(g.rechte || {}).kalk;
    if (!!(p.einstellungen || {}).kalkulationSehen === soll) continue;
    const r = await alt.db.from("profiles").select("einstellungen").eq("id", p.id).maybeSingle();
    const neu = { ...((r.data && r.data.einstellungen) || {}), kalkulationSehen: soll };
    const w = await alt.db.from("profiles").update({ einstellungen: neu }).eq("id", p.id);
    if (!w.error) p.einstellungen = neu;
  }
}
