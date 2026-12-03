// =================================================================
//  PAD MODE: PP QS, PROD-SELBSTPRÜFUNG VOR DER ERSTTEILPRÜFUNG
//  (seit 1.1025.0, Wunsch Patrick 2. Dezember 2026: „wenn die Maschine
//  zu richten ist, soll der Button ersetzt werden durch Erstteilprüfung
//  (kurz PP QS) und man soll es dort machen können“)
//  Steht der Auftrag auf Rüsten, steht im Dashboard statt der Kachel
//  Art. Info die Kachel PP QS. Sie öffnet die Abhakliste mit denselben
//  Massen wie der Prüfbericht (ohne das, was erst nach der Produktion
//  kommt): jedes Mass „✓ i.O.“ abhaken oder „≠“ und den gemessenen Wert
//  eintippen, am Schluss das Kürzel als Visum. Nicht für Externe.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { kuerzelFeld, kuerzelGut } from "./Werkzeugwechsel.jsx";
import { tolVon, toleranzText, istPruefen, pmAnzeige, visumHinweisStart, visumFrageEnde, stammMitMassen } from "../daten/pruefbericht.js";
import { masseLaden, prodLaden, prodSpeichern, prodStand, tabelleFehlt } from "../daten/prodSelbst.js";

const zeitText = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit" }) + " "
    + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
};

// Kachel im Dashboard an der Stelle von Art. Info
export function PpQsKachel({ j, m }) {
  const [d, setD] = useState(null);
  const [zug, setZug] = useState(0);
  useEffect(() => {
    let weg = false;
    Promise.all([masseLaden(j.job_number).catch(() => []), prodLaden(j.id).catch((f) => (tabelleFehlt(f) ? { fehlt: true } : null))])
      .then(([masse, p]) => { if (!weg) setD({ masse, p }); });
    return () => { weg = true; };
  }, [j.id, zug]);
  const st = d ? prodStand(d.p && d.p.werte, d.masse) : null;
  const erledigt = !!(d && d.p && d.p.erledigt_am);
  let wert;
  if (!d) wert = <span className="pad-leer">wird geladen …</span>;
  else if (erledigt) wert = <>✓ erledigt</>;
  else if (!st.gesamt) wert = <span className="pad-leer">keine Prüfmasse</span>;
  else if (st.ok + st.abw) wert = <>{st.ok + st.abw} von {st.gesamt}</>;
  else wert = <span className="pad-leer">antippen und messen</span>;
  return (
    <div className={"pad-karte2 pad-karte2--zeit pad-karte2--ppqs" + (erledigt ? " pad-karte2--ppqsfertig" : "")}
      data-padfeld="ppqs" data-ppqs={erledigt ? "erledigt" : "offen"}
      onClick={() => ppQsOeffnen(j, m, () => setZug((z) => z + 1))}>
      <span className="pad-name">PP QS · antippen</span>
      <span className="pad-wert">{wert}</span>
      <span className="pad-artinfo-laenge">
        {erledigt ? d.p.visum + " · " + zeitText(d.p.erledigt_am) + (st.abw ? " · " + st.abw + " Abweichung" + (st.abw > 1 ? "en" : "") : "")
          : "Erstteilprüfung: ganzes Teil messen"}</span>
    </div>
  );
}

export function ppQsOeffnen(j, m, geaendert) {
  if (alt.istExtern()) return;
  fensterOeffnen((zu) => <PpQsFenster j={j} m={m} zu={() => { zu(); if (geaendert) geaendert(); }} />,
    geaendert, "ppqs-huelle");
}

function PpQsFenster({ j, m, zu }) {
  const [masse, setMasse] = useState(null);
  const [p, setP] = useState(null);       // gespeicherte Zeile oder {}
  const [fehler, setFehler] = useState("");
  const [offenAbw, setOffenAbw] = useState({}); // Zeilen, bei denen das Wertfeld offen ist
  const [stand, setStand] = useState("");
  const timer = useRef(null);
  const letzt = useRef(null);
  const schreibt = alt.darfSchreiben() && !alt.istExtern();

  useEffect(() => {
    let weg = false;
    // Masse und gespeicherter Stand getrennt: fehlt nur die Tabelle, sieht man die Masse trotzdem
    masseLaden(j.job_number).then((ma) => { if (!weg) setMasse(ma); },
      (f) => { if (!weg) { setMasse([]); setFehler(alt.fehlertext(f)); } });
    prodLaden(j.id).then((pr) => { if (!weg) setP(pr || { werte: {} }); }, (f) => {
      if (weg) return;
      setFehler(tabelleFehlt(f) ? "PP QS ist in der Datenbank noch nicht eingerichtet (sql/prod-selbstpruefung.sql)." : alt.fehlertext(f));
      setP({ werte: {} });
    });
    return () => { weg = true; };
  }, [j.id]);
  letzt.current = p;
  // Prüfmasse ohne Visum (seit 1.1030.0): bevor man ausfüllt, bitten, die
  // Masse zu prüfen; „Zurück“ schliesst das Fenster wieder
  useEffect(() => {
    if (!schreibt) return;
    let weg = false;
    visumHinweisStart("ppqs:" + j.id, j.job_number, "").then((ja) => { if (!ja && !weg) zu2(); }, () => {});
    return () => { weg = true; };
  }, [j.id]);

  const speichern = async (x) => {
    setStand("Speichert …");
    try {
      const neu = await prodSpeichern(j, { werte: x.werte || {}, visum: x.visum || null, erledigt_am: x.erledigt_am || null });
      setStand("Gespeichert");
      return neu;
    } catch (f) {
      setStand(tabelleFehlt(f) ? "Nicht gespeichert: Tabelle fehlt noch" : "Nicht gespeichert: " + alt.fehlertext(f));
      return null;
    }
  };
  // Jede Eingabe speichert von selbst kurz danach, damit nichts verloren geht
  const werteSetzen = (id, v) => {
    setP((x) => {
      const werte = { ...(x.werte || {}) };
      if (v) werte[id] = v; else delete werte[id];
      const n = { ...x, werte };
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { timer.current = null; speichern(letzt.current); }, 600);
      return n;
    });
  };
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); speichern(letzt.current); } }, []);

  const zu2 = () => { if (timer.current) { clearTimeout(timer.current); timer.current = null; speichern(letzt.current); } zu(); };

  const fertig = async () => {
    // Prüfmasse ohne Visum: nochmals fragen, ob alle Masse stimmen (seit 1.1030.0)
    const masseOk = await visumFrageEnde(j.job_number, "", "Wenn nicht, bitte der QS melden.");
    if (masseOk === false) { alt.meldung("Bitte der QS melden, welche Masse nicht stimmen. PP QS bleibt offen.", "warn"); return; }
    let w = { kuerzel: "" };
    for (;;) {
      w = await alt.dialogFelder({ titel: "PP QS abschliessen",
        felder: [{ ...kuerzelFeld(w.kuerzel), label: "Kürzel (wer hat gemessen?)" }],
        bestaetigen: "Visieren" });
      if (!w) return;
      w.kuerzel = String(w.kuerzel || "").toUpperCase().replace(/\s+/g, "");
      if (kuerzelGut(w.kuerzel)) break;
      alt.meldung("Kürzel: bitte 2 bis 3 Buchstaben, etwa JPF.", "warn");
    }
    clearTimeout(timer.current); timer.current = null;
    const n = await speichern({ ...letzt.current, visum: w.kuerzel, erledigt_am: new Date().toISOString() });
    if (!n) return;
    setP(n);
    alt.meldung("PP QS erledigt. Jetzt die Erstteile zur QS bringen.", "gut");
    zu();
  };
  const wiederOeffnen = async () => {
    const n = await speichern({ ...letzt.current, erledigt_am: null });
    if (n) setP(n);
  };

  // Leeres Protokoll für ein Teil mit Notizfeld zum Ausfüllen von Hand
  // (Wunsch Patrick 3. Dezember 2026, leerProtokoll.js)
  const leerDrucken = async () => {
    try {
      const stamm = await stammMitMassen(j.job_number).catch(() => null);
      const k = (stamm && stamm.kopf) || {};
      const { leerProtokollDrucken } = await import("../seiten/qs/leerProtokoll.js");
      await leerProtokollDrucken({ titel: "Erstteilprüfung" + (k.index ? " · Index " + k.index : ""), zeilen: masse || [],
        felder: [["HOCO Nr.", j.job_number], ["Artikel", k.bezeichnung], ["FA Nr.", j.fa_nr], ["Maschine", m && m.name], ["Zeichnung", k.zeichnung], ["Allg. Toleranz", k.alltol]],
        datei: "Erstteilprüfung " + j.job_number + ".pdf" });
    } catch (f) { alt.meldung("Drucken ging nicht: " + alt.fehlertext(f), "fehler"); }
  };

  const st = masse && p ? prodStand(p.werte, masse) : null;
  const erledigt = !!(p && p.erledigt_am);
  const darf = schreibt && !erledigt && !fehler;
  return (
    <div className="dialog ppqs" role="dialog" aria-modal="true" id="ppqs-fenster" data-ohne-leiste="">
      <button className="qsf__zu" data-nein="" aria-label="Schliessen" onClick={zu2}>✕</button>
      <h2 className="ppqs__titel">PP QS · Erstteilprüfung {j.job_number}</h2>
      <p className="klein ppqs__unter">{[j.fa_nr ? "FA " + j.fa_nr : "", m && m.name].filter(Boolean).join(" · ")}
        {" · "}Ein ganzes Teil messen. Jedes Mass abhaken, nur bei einer Abweichung den Wert eintippen.</p>
      {fehler ? <p className="ppqs__fehler" id="ppqs-fehler">{fehler}</p> : null}
      {!masse || !p ? <p className="klein">Wird geladen …</p>
        : !masse.length && !fehler ? <p className="ppqs__fehler" id="ppqs-leer">Für {j.job_number} sind noch keine Prüfmasse erfasst. Bitte bei der QS melden.</p>
        : (
          <div className="ppqs__liste" id="ppqs-liste">
            {masse.map((z) => {
              if (z.abschnitt !== undefined) return <div key={"a" + z.id} className="ppqs__abschnitt">{z.abschnitt}</div>;
              const v = (p.werte || {})[z.id] || {};
              const t = tolVon(z);
              const abwOffen = offenAbw[z.id] || (!v.ok && v.ist !== undefined);
              const ergebnis = v.ist ? istPruefen(v.ist, t) : "";
              return (
                <div key={z.id} className={"ppqs__zeile" + (v.ok ? " ppqs__zeile--ok" : v.ist ? " ppqs__zeile--abw" : "")} data-ppqszeile={z.id}>
                  <span className="ppqs__nr">{z.nr || ""}</span>
                  <span className="ppqs__soll"><b>{z.soll}</b>
                    {t ? <small>{toleranzText(t)}</small> : null}
                    {pmAnzeige(z) ? <small className="ppqs__pm">{pmAnzeige(z)}</small> : null}</span>
                  <span className="ppqs__knoepfe">
                    <button type="button" className={"ppqs__ok" + (v.ok ? " an" : "")} data-ppqsok={z.id} disabled={!darf}
                      onClick={() => { setOffenAbw((o) => ({ ...o, [z.id]: false })); werteSetzen(z.id, v.ok ? null : { ok: true }); }}>✓ i.O.</button>
                    <button type="button" className={"ppqs__abw" + (abwOffen ? " an" : "")} data-ppqsabw={z.id} disabled={!darf}
                      title="Abweichung: gemessenen Wert eintippen"
                      onClick={() => {
                        if (abwOffen) { setOffenAbw((o) => ({ ...o, [z.id]: false })); werteSetzen(z.id, null); return; }
                        setOffenAbw((o) => ({ ...o, [z.id]: true })); werteSetzen(z.id, { ist: "" });
                      }}>≠</button>
                  </span>
                  {abwOffen ? (
                    <label className="ppqs__ist">Gemessen
                      <input type="text" inputMode="decimal" autoFocus data-ppqsist={z.id} value={v.ist || ""} disabled={!darf}
                        className={ergebnis === "schlecht" ? "ppqs__ist--schlecht" : ergebnis === "gut" ? "ppqs__ist--gut" : ""}
                        onChange={(e) => werteSetzen(z.id, { ist: e.target.value })} />
                      {ergebnis === "gut" ? <small>liegt in der Toleranz</small> : ergebnis === "schlecht" ? <small>ausserhalb der Toleranz</small> : null}
                    </label>) : null}
                </div>);
            })}
          </div>)}
      <div className="ppqs__fuss">
        {masse && masse.length ? <button type="button" className="knopf" id="ppqs-drucken" title="Leeres Protokoll für ein Teil zum Ausfüllen von Hand" onClick={leerDrucken}>🖨 Leer drucken</button> : null}
        <span className="klein" id="ppqs-stand">{st && st.gesamt ? (st.ok + st.abw) + " von " + st.gesamt + " Massen" + (st.abw ? " · " + st.abw + " Abweichung" + (st.abw > 1 ? "en" : "") : "") : ""}{stand ? " · " + stand : ""}</span>
        {erledigt
          ? <>
              <span className="ppqs__visum" id="ppqs-visum">✓ Erledigt von {p.visum} · {zeitText(p.erledigt_am)}</span>
              {schreibt ? <button type="button" className="knopf" id="ppqs-wieder" onClick={wiederOeffnen}>Nochmals ändern</button> : null}
            </>
          : darf && st && st.gesamt
            ? <button type="button" className="knopf knopf--haupt" id="ppqs-fertig" disabled={!!st.offen}
                title={st.offen ? "Zuerst alle Masse abhaken oder den Wert eintippen" : ""} onClick={fertig}>
                {st.offen ? "Noch " + st.offen + " offen" : "✓ Fertig, visieren"}</button>
            : null}
      </div>
    </div>
  );
}

// ---------- Freigabe durch die QS ----------
// Solange der Auftrag hier auf Rüsten steht, schaut das Pad, ob er auf
// „läuft“ geht (QS schliesst die Erstteilprüfung mit Freigabe ab oder
// stellt ihn von Hand um): sofort über Realtime auf genau diesen Auftrag,
// als Netz darunter jede Minute eine kleine Abfrage. Dann zeichnet sich das
// Pad neu; die Meldung „Freigabe erhalten“ zeigt Maschine.jsx.
export function useFreigabeWache(jobId, ruesten, neuZeichnen) {
  useEffect(() => {
    if (!jobId || !ruesten || alt.istExtern()) return undefined;
    let weg = false, kanal = null, entpreller = null;
    const pruefen = (status) => {
      if (weg || !status || status === "ruesten") return;
      weg = true;
      neuZeichnen();
    };
    const holen = () => alt.db.from("jobs").select("plan_status").eq("id", jobId).maybeSingle()
      .then(({ data }) => pruefen(data && data.plan_status), () => {});
    try {
      if (typeof alt.db.channel === "function") {
        kanal = alt.db.channel("ppqs-" + jobId + "-" + Math.random().toString(36).slice(2))
          .on("postgres_changes", { event: "UPDATE", schema: "public", table: "jobs", filter: "id=eq." + jobId }, (e) => {
            const neu = e && e.new && e.new.plan_status;
            clearTimeout(entpreller);
            // kurz gestreut, damit nicht alle Geräte gleichzeitig neu laden
            entpreller = setTimeout(() => (neu ? pruefen(neu) : holen()), 300 + Math.round(Math.random() * 1500));
          });
        kanal.subscribe();
      }
    } catch (f) { kanal = null; }
    const t = setInterval(() => { if (!document.hidden) holen(); }, 60000);
    return () => {
      weg = true; clearInterval(t); clearTimeout(entpreller);
      if (kanal) { try { alt.db.removeChannel(kanal); } catch (f) { /* egal */ } }
    };
  }, [jobId, ruesten]);
}
