// =================================================================
//  EINSTELLUNGSFENSTER FÜR DEN FORMULARDRUCK (seit 1.973.0)
//  Patrick 30. November 2026: „wäre es möglich im erp ein einstellungs-
//  fenster zu machen, wo wir selber einstellen können?“, „geht das auch
//  pro benutzer oder benutzergruppe?“
//  Oben wählt man, für wen es gilt (alle, eine ERP-Gruppe oder eine
//  Person), darunter je Formular Drucker, Fach, Kopien, Vorschau und
//  (seit 1.1225.0) Briefkopf ja/nein.
//  Leer heisst „wie darüber“ (Person → Gruppe → Standard, druckEinst.js).
//  Alle mit ERP-Zugang (seit 1.1209.1, vorher nur Admins); gespeichert in app_config „erp_druck“.
//  Seit 1.1232.0 öffnet das Fenster auf der eigenen Person statt auf „Alle“
//  (Patrick 14. Dezember 2026: am Spedi-PC mit Ivianos Login den Lieferschein
//  eingestellt, danach war es bei Patrick auch so, weil es unter „Alle“ landete).
//  Wer „Alle“ speichert, wird einmal gefragt.
// =================================================================
import { useState, useEffect, useRef } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster } from "./Stamm.jsx";
import { DRUCK_FORMULARE as FORMULARE } from "./formulare.js";
import { druckEinstLaden, druckEinstSpeichern, GERAET } from "./druckEinst.js";
import { gruppenLaden } from "../../daten/erpRechte.js";
import { poolDruckLaden, druckerKurz } from "../../teile/poolDruck.js";

export function druckEinstellungenOeffnen() {
  // Seit 1.1209.1 für alle mit ERP-Zugang (Patrick 13. Dezember 2026: „nein das müssen alle sehen“),
  // in der Datenbank `sql/erp-druck-alle.sql`; Externe kommen nie ins ERP
  if (alt.istExtern && alt.istExtern()) return;
  fensterOeffnen((zu) => <DruckEinstellungen zu={zu} />);
}

const kopie = (o) => JSON.parse(JSON.stringify(o || {}));

// Wo in erp_druck die Zeilen für die gewählte Stufe liegen
function stufeHolen(e, wahl) {
  if (wahl === "standard") return e.standard || {};
  const [art, id] = wahl.split(":");
  return ((art === "g" ? e.gruppen : e.personen) || {})[id] || {};
}
function stufeSetzen(e, wahl, inhalt) {
  // Leere Formulare und leere Stufen weglassen, damit „wie darüber“ wirklich gilt
  const sauber = {};
  for (const [f, z] of Object.entries(inhalt)) {
    const t = {};
    for (const [k, v] of Object.entries(z || {})) if (v !== "" && v !== null && v !== undefined) t[k] = v;
    if (Object.keys(t).length) sauber[f] = t;
  }
  if (wahl === "standard") { e.standard = sauber; return e; }
  const [art, id] = wahl.split(":");
  const k = art === "g" ? "gruppen" : "personen";
  e[k] = e[k] || {};
  if (Object.keys(sauber).length) e[k][id] = sauber; else delete e[k][id];
  return e;
}

function DruckEinstellungen({ zu }) {
  const [e, setE] = useState(null);
  const [gruppen, setGruppen] = useState([]);
  const [leute, setLeute] = useState([]);
  const [pool, setPool] = useState(null);
  // Eigene Person zuerst: Einstellungen sollen pro Benutzer gelten, „Alle“ nur bewusst
  const eigen = (alt.profil && alt.profil.id) ? "p:" + alt.profil.id : "standard";
  const [wahl, setWahl] = useState(eigen);
  const standardVorher = useRef("{}"); // gespeicherter Stand von „Alle“, um Änderungen daran zu erkennen
  const [zeilen, setZeilen] = useState({});
  const [geaendert, setGeaendert] = useState(false);
  const [speichert, setSpeichert] = useState(false);

  useEffect(() => {
    druckEinstLaden(true).then((x) => { setE(kopie(x)); setZeilen(kopie(stufeHolen(x, eigen))); standardVorher.current = JSON.stringify(x.standard || {}); });
    gruppenLaden().then((g) => setGruppen(g || []), () => {});
    poolDruckLaden(true).then(setPool, () => {});
    alt.db.from("profiles").select("id, full_name, email, role").then((r) => {
      setLeute(((r && r.data) || []).filter((p) => !["extern", "dienst", "planwand"].includes(p.role))
        .sort((a, b) => String(a.full_name || a.email).localeCompare(String(b.full_name || b.email), "de")));
    }, () => {});
  }, []);

  const wechseln = (neu) => {
    // Ungespeichertes der bisherigen Stufe mitnehmen, gespeichert wird alles zusammen
    const e2 = stufeSetzen(kopie(e), wahl, zeilen);
    setE(e2); setWahl(neu); setZeilen(kopie(stufeHolen(e2, neu)));
  };
  const setzen = (form, feld, wert) => {
    setZeilen((z) => {
      const n = { ...z, [form]: { ...(z[form] || {}), [feld]: wert } };
      if (feld === "drucker") delete n[form].fach; // Fächer gehören zum Drucker
      return n;
    });
    setGeaendert(true);
  };
  const speichern = async () => {
    const neu = stufeSetzen(kopie(e), wahl, zeilen);
    // Nachfragen nur, wenn sich „Alle“ wirklich ändert (auch wenn danach eine andere Stufe gewählt ist)
    if (JSON.stringify(neu.standard || {}) !== standardVorher.current) {
      const ok = await alt.nachfragen({ titel: "Für alle speichern?",
        text: "Diese Einstellungen gelten dann für alle, die keine eigene haben. Nur für dich: oben bei „Gilt für“ deinen Namen wählen.",
        bestaetigen: "Für alle speichern" });
      if (!ok) return;
    }
    setSpeichert(true);
    try {
      await druckEinstSpeichern(neu);
      setE(neu); setGeaendert(false); standardVorher.current = JSON.stringify(neu.standard || {});
      alt.meldung("Druckeinstellungen gespeichert.", "gut");
    } catch (f) { alt.meldung("Speichern ging nicht: " + ((f && f.message) || f), "fehler"); }
    setSpeichert(false);
  };

  const stand = (pool && pool.stand) || {};
  const drucker = stand.drucker || [];
  const faecher = stand.faecher || {};
  const istStandard = wahl === "standard";
  const erbt = istStandard ? "Druckfenster auf diesem Gerät" : "wie darüber";

  return (
    <GFenster titel="Druckeinstellungen" zu={zu} klasse="erp-druckeinst" attr={{ "data-erp-druckeinst": "" }}
      fuss={<>
        <span className="gf-fuss__luecke" />
        <button type="button" className="knopf knopf--still" data-nein="" onClick={zu}>Schliessen</button>
        <button type="button" className="knopf knopf--haupt" data-erp-druckeinst-speichern="" disabled={!e || speichert || !geaendert}
          onClick={speichern}>{speichert ? "Speichert …" : "Speichern"}</button>
      </>}>
      {!e ? <p>Lädt …</p> : <div className="erp-druckeinst__innen">
        <label className="erp-druckeinst__fuer">Gilt für
          <select value={wahl} data-erp-druckeinst-fuer="" onChange={(x) => wechseln(x.target.value)}>
            <option value="standard">Alle (Standard)</option>
            {gruppen.length > 0 && <optgroup label="Gruppe">
              {gruppen.map((g) => <option key={g.id} value={"g:" + g.id}>{g.name}{(e.gruppen || {})[g.id] ? " •" : ""}</option>)}</optgroup>}
            {leute.length > 0 && <optgroup label="Person">
              {leute.map((p) => <option key={p.id} value={"p:" + p.id}>{p.full_name || p.email}{(e.personen || {})[p.id] ? " •" : ""}</option>)}</optgroup>}
          </select>
        </label>
        <p className="erp-druckeinst__hinweis">{istStandard
          ? "Gilt für alle, die keine eigene Einstellung und keine ihrer Gruppe haben."
          : "Leer lassen heisst: wie bei der Gruppe bzw. beim Standard. Zuerst gilt die Person, dann ihre Gruppe, dann der Standard."}</p>
        {!drucker.length && <p className="erp-vorschau__warn">Der Druck-Rechner im Büro hat noch keine Drucker gemeldet.</p>}
        <div className="erp-druckeinst__tabelle">
          <table>
            <thead><tr><th>Formular</th><th>Drucker</th><th>Fach</th><th title="Wie viele Exemplare beim Drucken, auch über das Druckfenster dieses Geräts">Exemplare</th><th>Vorschau</th><th>Briefkopf</th></tr></thead>
            <tbody>
              {FORMULARE.map(([form, name]) => {
                const z = zeilen[form] || {};
                const f = z.drucker && z.drucker !== GERAET ? (faecher[z.drucker] || []) : [];
                const kopfWert = z.briefkopf === undefined || z.briefkopf === "" ? "" : z.briefkopf ? "ja" : "nein";
                const vorschau = z.vorschau === undefined || z.vorschau === "" ? "" : z.vorschau ? "ja" : "nein";
                return <tr key={form} data-erp-druckeinst-form={form}>
                  <td>{name}</td>
                  <td><select value={z.drucker || ""} data-feld="drucker" onChange={(x) => setzen(form, "drucker", x.target.value)}>
                    <option value="">({erbt})</option>
                    <option value={GERAET}>Druckfenster auf diesem Gerät</option>
                    {drucker.map((d) => <option key={d} value={d}>{druckerKurz(d)}</option>)}
                    {z.drucker && z.drucker !== GERAET && !drucker.includes(z.drucker) && <option value={z.drucker}>{druckerKurz(z.drucker)} (nicht gemeldet)</option>}
                  </select></td>
                  <td><select value={z.fach || ""} data-feld="fach" disabled={!f.length && !z.fach} onChange={(x) => setzen(form, "fach", x.target.value)}>
                    <option value="">(automatisch)</option>
                    {f.map((n) => <option key={n} value={n}>{n}</option>)}
                    {z.fach && !f.includes(z.fach) && <option value={z.fach}>{z.fach}</option>}
                  </select></td>
                  <td><input type="number" min="1" max="20" value={z.kopien || ""} placeholder={istStandard ? "1" : ""} data-feld="kopien"
                    onChange={(x) => setzen(form, "kopien", x.target.value === "" ? "" : Math.max(1, Math.min(20, Number(x.target.value) || 1)))} /></td>
                  <td><select value={vorschau} data-feld="vorschau" onChange={(x) => setzen(form, "vorschau", x.target.value === "" ? "" : x.target.value === "ja")}>
                    <option value="">({istStandard ? "ja" : "wie darüber"})</option>
                    <option value="ja">ja</option>
                    <option value="nein">nein, gleich drucken</option>
                  </select></td>
                  <td><select value={kopfWert} data-feld="briefkopf" onChange={(x) => setzen(form, "briefkopf", x.target.value === "" ? "" : x.target.value === "ja")}>
                    <option value="">({istStandard ? "ja" : "wie darüber"})</option>
                    <option value="ja">ja, drucken</option>
                    <option value="nein">nein (vorgedrucktes Papier)</option>
                  </select></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <p className="erp-druckeinst__hinweis" data-erp-druckeinst-pc="">Die Liste zeigt die Drucker des Druck-Rechners im Büro{stand.rechner ? " (" + stand.rechner + ")" : ""}.
          Drucker, die nur auf deinem PC eingerichtet sind (z.B. „AB“), kann der Browser nicht auflisten: dafür „Druckfenster auf diesem Gerät“
          wählen, dort steht jeder Drucker des PCs zur Wahl. Mit Vorschau „nein“ geht das Druckfenster gleich auf, sonst zuerst die Vorschau.
          Briefkopf „nein“ lässt den blauen Kopf weg (für vorgedrucktes Briefpapier), der Platz bleibt frei; in der Vorschau lässt er sich noch umschalten.
          Soll ein PC-Drucker hier in der Liste stehen (Drucken ohne Druckfenster), muss er auch auf dem Druck-Rechner eingerichtet sein.</p>
      </div>}
    </GFenster>
  );
}
