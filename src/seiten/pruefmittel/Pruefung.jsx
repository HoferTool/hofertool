// =================================================================
//  PRÜFMITTEL: PRÜFPROTOKOLL, n.i.O., AUSSCHEIDEN, PRÜFANWEISUNG
//  (seit 1.1178.0, ISO 9001 7.1.5, Wunsch Patrick 10. Dezember 2026)
//
//  - Prüfung erfassen: je Prüfung / Kalibrierung ein Eintrag mit Datum,
//    wer (Person oder Labor), Ergebnis i.O. / n.i.O., Messwerte (intern,
//    z.B. Gut- und Ausschussseite) und Zertifikat. Die Datenbank setzt
//    bei i.O. „Zuletzt geprüft“ und sperrt bei n.i.O. sofort.
//  - Bei n.i.O. die Aufträge, bei denen es seit der letzten i.O.-Prüfung
//    im Einsatz war, je Auftrag „unkritisch“ oder „nachprüfen / Kunde
//    informieren“ mit Begründung.
//  - Ausscheiden statt Löschen: Datum, Grund, „ersetzt durch“.
//  - Prüfanweisung je Typ (womit und wie intern geprüft wird), beim
//    Erfassen angezeigt. Kein Etikettdruck (Patrick: „wird schwierig“).
// =================================================================
import { useEffect, useState } from "react";
import { alt, useDaten } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { useEntwurfZurueck } from "../../teile/lokalZurueck.js";
import { ERGEBNIS, ENTSCHEIDE, GRUENDE, anweisungTyp, messwerteVorschlag, betroffenLaden,
  anweisungLaden, anweisungSpeichern, fehltTabelle } from "../../daten/pruefmittel.js";

const tagText = (t) => /^\d{4}-\d{2}-\d{2}/.test(t || "") ? t.slice(8, 10) + "." + t.slice(5, 7) + "." + t.slice(0, 4) : "";
const ohneSql = "Dafür fehlt noch sql/pruefmittel-iso.sql in der Datenbank.";

// ---------- Prüfung erfassen ----------

export function pruefungErfassen(p, zerts, fertig) {
  fensterOeffnen((zu) => <PruefungFenster p={p} zerts={zerts || []} zu={zu} fertig={fertig} />, null, "pm-huelle");
}

function PruefungFenster({ p, zerts, zu, fertig }) {
  const extern = p.pruefung_wo === "extern";
  const [w, setW] = useState(() => ({
    am: alt.isoDatum(new Date()), wo: extern ? "extern" : "intern",
    pruefer: extern ? (p.ort_art === "extern" && p.ort_text) || "" : (alt.meinName && alt.meinName()) || "",
    ergebnis: "", messwerte: messwerteVorschlag(p), bemerkung: "", zert: "",
  }));
  const [datei, setDatei] = useState(null);
  const [laeuft, setLaeuft] = useState(false);
  useEntwurfZurueck(w, setW, true, alt.meldung);
  const setze = (k) => (e) => setW((x) => ({ ...x, [k]: e.target.value }));
  const mw = (i, k) => (e) => setW((x) => ({ ...x, messwerte: x.messwerte.map((m, j) => (j === i ? { ...m, [k]: e.target.value } : m)) }));

  const speichern = async () => {
    if (!w.ergebnis) { alt.meldung("Bitte i.O. oder n.i.O. wählen.", "warn"); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(w.am)) { alt.meldung("Bitte ein Datum eintragen.", "warn"); return; }
    setLaeuft(true);
    try {
      let url = null, name = null;
      if (datei) {
        const pdf = /pdf/i.test(datei.type) || /\.pdf$/i.test(datei.name);
        const endung = pdf ? "pdf" : ((datei.name.match(/\.([a-z0-9]{2,5})$/i) || [])[1] || "jpg").toLowerCase();
        const pfad = "pruefmittel/" + p.id + "/" + crypto.randomUUID() + "." + endung;
        const up = await alt.db.storage.from("zeichnungen").upload(pfad, datei,
          { contentType: datei.type || (pdf ? "application/pdf" : "application/octet-stream"), upsert: false });
        if (up.error) throw up.error;
        url = alt.db.storage.from("zeichnungen").getPublicUrl(pfad).data.publicUrl;
        name = datei.name;
      } else if (w.zert) {
        const z = zerts.find((x) => String(x.id) === w.zert);
        if (z) { url = z.url; name = z.name; }
      }
      const zeile = {
        pruefmittel_id: p.id, am: w.am, wo: w.wo, pruefer: w.pruefer.trim() || null, ergebnis: w.ergebnis,
        messwerte: w.wo === "intern" ? w.messwerte.filter((m) => (m.merkmal || m.soll || m.ist || "").trim()) : [],
        bemerkung: w.bemerkung.trim() || null, zertifikat_url: url, zertifikat_name: name,
      };
      const vorher = await alt.rueckSichern("pruefmittel", { id: p.id });
      const { data, error } = await alt.db.from("pruefmittel_pruefungen").insert(zeile).select("id");
      if (error) { alt.meldung(fehltTabelle(error) ? ohneSql : alt.fehlertext(error), "fehler"); setLaeuft(false); return; }
      const id = data && data[0] && data[0].id;
      // Die Datenbank macht das schon selbst (Auslöser); hier gleich mit, damit die Ansicht
      // sofort stimmt. Eine nachgetragene ältere Prüfung ändert „Zuletzt geprüft“ nicht.
      if (w.ergebnis === "nio") await alt.db.from("pruefmittel").update({ nio_seit: w.am, status: p.status === "weg" ? "weg" : "gesperrt" }).eq("id", p.id);
      else if (!p.letzte_pruefung || p.letzte_pruefung <= w.am) await alt.db.from("pruefmittel").update({ letzte_pruefung: w.am, einsatz_tage: 0,
        zaehlt_seit: p.zaehlt_seit ? new Date().toISOString() : null, nio_seit: null,
        ...(p.nio_seit && p.status === "gesperrt" ? { status: "aktiv" } : {}) }).eq("id", p.id);
      alt.merkeSchritt("Prüfung " + (p.nr || p.bezeichnung),
        [...(id ? [alt.rueckWeg("pruefmittel_pruefungen", { id })].flat() : []), ...[alt.rueckRein("pruefmittel", vorher)].flat()]);
      zu();
      if (w.ergebnis === "nio") {
        alt.meldung("n.i.O. erfasst: " + (p.nr || p.bezeichnung) + " ist gesperrt.", "warn");
        if (id) betroffenOeffnen(p, { id, am: w.am }, fertig);
      } else alt.meldung("Prüfung i.O. erfasst.", "gut");
      if (fertig) fertig();
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); setLaeuft(false); }
  };

  return (
    <div className="dialog dialog--breit pm-fenster pm-pruef" role="dialog" aria-modal="true" id="pm-pruef-fenster">
      <div className="blatt__kopf">
        <h2>Prüfung · {[p.nr, p.bezeichnung].filter(Boolean).join(" · ")}</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Abbrechen</button>
      </div>
      {w.wo === "intern" && <Anweisung p={p} />}
      <div className="pm-raster">
        <label className="feld pm-feld"><span>Datum</span>
          <input id="pmp-am" type="date" value={w.am} onChange={setze("am")} /></label>
        <div className="feld pm-feld"><span>Wer prüft</span>
          <div className="pm-wahl">
            {[["intern", "Intern"], ["extern", "Externes Labor"]].map(([k, t]) => (
              <button key={k} type="button" className={"knopf knopf--klein" + (w.wo === k ? " aktiv" : "")} data-pmpwo={k}
                onClick={() => setW((x) => ({ ...x, wo: k, pruefer: k === "intern" ? (alt.meinName && alt.meinName()) || "" : (p.ort_art === "extern" && p.ort_text) || "" }))}>{t}</button>))}
          </div></div>
        <label className="feld pm-feld"><span>{w.wo === "intern" ? "Geprüft von" : "Labor / Firma"}</span>
          <input id="pmp-pruefer" type="text" value={w.pruefer} onChange={setze("pruefer")} /></label>
      </div>
      <div className="pm-ergebnis">
        {ERGEBNIS.map(([k, t]) => (
          <button key={k} type="button" id={"pmp-" + k} className={"pm-ergebnis__knopf pm-ergebnis__knopf--" + k + (w.ergebnis === k ? " aktiv" : "")}
            onClick={() => setW((x) => ({ ...x, ergebnis: k }))}>{k === "io" ? "✓ " : "✕ "}{t}</button>))}
      </div>
      {w.ergebnis === "nio" && <p className="hinweis pm-rot" id="pmp-nio-hinweis">
        Das Prüfmittel wird sofort gesperrt und nicht mehr ausgebucht. Danach kommen die Aufträge, bei denen es seit der letzten i.O.-Prüfung im Einsatz war.</p>}
      {w.wo === "intern" && <>
        <h3 className="pm-verlauf__titel">Messwerte</h3>
        <table className="pm-mw" id="pmp-messwerte"><thead><tr><th>Merkmal</th><th>Soll</th><th>Ist</th><th /></tr></thead>
          <tbody>{w.messwerte.map((m, i) => (
            <tr key={i}>
              <td><input type="text" value={m.merkmal} onChange={mw(i, "merkmal")} data-pmmw={i + "-merkmal"} /></td>
              <td><input type="text" value={m.soll} onChange={mw(i, "soll")} data-pmmw={i + "-soll"} /></td>
              <td><input type="text" value={m.ist} onChange={mw(i, "ist")} data-pmmw={i + "-ist"} /></td>
              <td><button type="button" className="knopf knopf--still knopf--klein" title="Zeile weg"
                onClick={() => setW((x) => ({ ...x, messwerte: x.messwerte.filter((_, j) => j !== i) }))}>✕</button></td>
            </tr>))}</tbody></table>
        <button type="button" className="knopf knopf--klein" id="pmp-mw-neu"
          onClick={() => setW((x) => ({ ...x, messwerte: [...x.messwerte, { merkmal: "", soll: "", ist: "" }] }))}>+ Messwert</button>
      </>}
      <div className="pm-raster">
        <label className="feld pm-feld pm-feld--breit"><span>Bemerkung</span>
          <input id="pmp-bemerkung" type="text" value={w.bemerkung} onChange={setze("bemerkung")} /></label>
        {zerts.length > 0 && <label className="feld pm-feld pm-feld--breit"><span>Zertifikat aus der Liste</span>
          <select id="pmp-zert" value={w.zert} onChange={setze("zert")} disabled={!!datei}>
            <option value="">–</option>
            {zerts.map((z) => <option key={z.id} value={String(z.id)}>{(z.name || "Zertifikat") + (z.datum ? " · " + tagText(z.datum) : "")}</option>)}
          </select></label>}
        <label className="feld pm-feld pm-feld--breit"><span>{zerts.length ? "oder Zertifikat hochladen" : "Zertifikat hochladen (freiwillig)"}</span>
          <input id="pmp-datei" type="file" accept="application/pdf,image/*" onChange={(e) => setDatei(e.target.files[0] || null)} /></label>
      </div>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--haupt" id="pmp-speichern" disabled={laeuft} onClick={speichern}>{laeuft ? "Wird gespeichert …" : "Prüfung speichern"}</button>
      </div>
    </div>);
}

// ---------- Prüfanweisung je Typ ----------

function Anweisung({ p }) {
  const typ = anweisungTyp(p);
  const [text, setText] = useState(null);   // null = lädt, false = Tabelle fehlt
  const [bearbeiten, setBearbeiten] = useState(false);
  const [entwurf, setEntwurf] = useState("");
  useEffect(() => { let weg = false; anweisungLaden(typ).then((t) => { if (!weg) setText(t === null ? false : t); }, () => { if (!weg) setText(false); }); return () => { weg = true; }; }, [typ]);
  if (text === false || text === null) return null;
  const speichern = async () => {
    try { await anweisungSpeichern(typ, entwurf.trim()); setText(entwurf.trim()); setBearbeiten(false); alt.meldung("Prüfanweisung gespeichert.", "gut"); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  return (
    <div className="pm-anweisung" id="pm-anweisung">
      <div className="pm-anweisung__kopf"><b>Prüfanweisung · {typ}</b>
        {!bearbeiten && <button type="button" className="knopf knopf--klein knopf--still" id="pm-anweisung-bearbeiten"
          onClick={() => { setEntwurf(text); setBearbeiten(true); }}>{text ? "Ändern" : "+ Anweisung schreiben"}</button>}</div>
      {bearbeiten ? <>
        <textarea id="pm-anweisung-text" rows={4} value={entwurf} onChange={(e) => setEntwurf(e.target.value)}
          placeholder={"Womit und wie wird ein " + typ + " geprüft? z.B. mit Endmassen / Kontrollring, Gut- und Ausschussseite messen, Grenzen …"} />
        <div className="pm-anweisung__knoepfe">
          <button type="button" className="knopf knopf--klein knopf--haupt" id="pm-anweisung-speichern" onClick={speichern}>Speichern</button>
          <button type="button" className="knopf knopf--klein knopf--still" onClick={() => setBearbeiten(false)}>Abbrechen</button></div>
      </> : text ? <p className="pm-anweisung__text" id="pm-anweisung-anzeige">{text}</p>
        : <p className="hinweis">Für den Typ „{typ}“ ist noch keine Prüfanweisung hinterlegt.</p>}
    </div>);
}

// Eigenes Fenster nur für die Prüfanweisung (aus dem Fenster eines Prüfmittels)
export function anweisungOeffnen(p) {
  fensterOeffnen((zu) => (
    <div className="dialog pm-fenster" role="dialog" aria-modal="true" id="pm-anweisung-fenster">
      <div className="blatt__kopf"><h2>Prüfanweisung</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Schliessen</button></div>
      <Anweisung p={p} />
    </div>), null, "pm-huelle");
}

// ---------- Prüfprotokoll im Fenster eines Prüfmittels ----------

export function Protokoll({ pruefungen, p, fertig, namen }) {
  if (pruefungen === null) return null;   // Tabelle fehlt noch
  return (<>
    <h3 className="pm-verlauf__titel">Prüfprotokoll{pruefungen && pruefungen.length ? " (" + pruefungen.length + ")" : ""}</h3>
    {!pruefungen ? <div className="laedt">Wird geladen …</div>
      : !pruefungen.length ? <p className="hinweis" id="pm-prot-keine">Noch keine Prüfung erfasst.</p>
      : <ul className="pm-verlauf pm-prot" id="pm-prot">
          {pruefungen.map((x) => (
            <li key={x.id} data-pmprot={x.id} className={x.ergebnis === "nio" ? "pm-prot--nio" : ""}>
              <span className="klein">{tagText(x.am)}</span>
              <b className={x.ergebnis === "nio" ? "pm-rot" : "pm-gruen"}>{x.ergebnis === "nio" ? "✕ n.i.O." : "✓ i.O."}</b>
              <span>{x.wo === "extern" ? "Labor " : ""}{x.pruefer || (namen && namen.get(x.erstellt_von)) || ""}
                {x.messwerte && x.messwerte.length ? <span className="klein"> · {x.messwerte.map((m) => [m.merkmal, m.ist && (m.soll ? m.ist + " (Soll " + m.soll + ")" : m.ist)].filter(Boolean).join(" ")).join(" · ")}</span> : null}
                {x.bemerkung ? <span className="klein"> · {x.bemerkung}</span> : null}</span>
              <span className="pm-prot__rechts">
                {x.zertifikat_url && <button type="button" className="knopf knopf--klein knopf--still" data-pmprotzert={x.id}
                  onClick={() => alt.betrachter(x.zertifikat_url, (x.zertifikat_name || "Zertifikat") + " · " + (p.nr || ""), /\.pdf$/i.test(x.zertifikat_url || x.zertifikat_name || ""))}>📄 Zertifikat</button>}
                {x.ergebnis === "nio" && <button type="button" className="knopf knopf--klein" data-pmbetroffen={x.id}
                  onClick={() => betroffenOeffnen(p, x, fertig)}>Betroffene Aufträge</button>}
              </span>
            </li>))}
        </ul>}
  </>);
}

// ---------- n.i.O.: betroffene Aufträge ----------

export function betroffenOeffnen(p, pruefung, fertig) {
  fensterOeffnen((zu) => <Betroffen p={p} pruefung={pruefung} zu={zu} fertig={fertig} />, null, "pm-huelle");
}

function Betroffen({ p, pruefung, zu, fertig }) {
  const { daten, fehler } = useDaten(() => betroffenLaden(pruefung.id), []);
  const [w, setW] = useState(null);   // job_id → { entscheid, begruendung }
  useEffect(() => {
    if (!daten || w) return;
    const m = {};
    for (const e of daten.entscheide) m[e.job_id] = { entscheid: e.entscheid, begruendung: e.begruendung || "" };
    setW(m);
  }, [daten, w]);
  const setze = (job, k, v) => setW((x) => ({ ...x, [job]: { entscheid: "", begruendung: "", ...(x[job] || {}), [k]: v } }));
  const speichern = async () => {
    const zeilen = Object.entries(w || {}).filter(([, v]) => v.entscheid)
      .map(([job_id, v]) => ({ pruefung_id: pruefung.id, job_id, entscheid: v.entscheid, begruendung: (v.begruendung || "").trim() || null, am: new Date().toISOString() }));
    const ohne = zeilen.filter((z) => !z.begruendung);
    if (ohne.length) { alt.meldung("Bitte bei jedem Entscheid eine Begründung eintragen.", "warn"); return; }
    if (!zeilen.length) { zu(); return; }
    const { error } = await alt.db.from("pruefmittel_nio_entscheide").upsert(zeilen, { onConflict: "pruefung_id,job_id" });
    if (error) { alt.meldung(fehltTabelle(error) ? ohneSql : alt.fehlertext(error), "fehler"); return; }
    alt.meldung(zeilen.length + " Entscheide gespeichert.", "gut");
    zu();
    if (fertig) fertig();
  };
  const auftraege = (daten && daten.auftraege) || [];
  const entschieden = auftraege.filter((a) => w && w[a.job_id] && w[a.job_id].entscheid).length;
  return (
    <div className="dialog dialog--breit pm-fenster pm-betroffen" role="dialog" aria-modal="true" id="pm-betroffen-fenster">
      <div className="blatt__kopf">
        <h2>n.i.O. · {[p.nr, p.bezeichnung].filter(Boolean).join(" · ")}</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Schliessen</button>
      </div>
      <p className="hinweis">Geprüft am {tagText(pruefung.am)}. Aufträge, bei denen das Prüfmittel seit der letzten i.O.-Prüfung
        {pruefung.seit_io ? " (" + tagText(pruefung.seit_io) + ")" : ""} im Einsatz war. Je Auftrag entscheiden und begründen.</p>
      {fehler ? <div className="karte karte--fehler"><p>{fehltTabelle(fehler) ? ohneSql : alt.fehlertext(fehler)}</p></div>
        : !daten || !w ? <div className="laedt">Wird geladen …</div>
        : !auftraege.length ? <div className="karte karte--hinweis" id="pm-betroffen-keine"><p>Seit der letzten i.O.-Prüfung war es an keinem Auftrag im Einsatz.</p></div>
        : <>
          <p className="klein" id="pm-betroffen-zahl">{entschieden} von {auftraege.length} entschieden</p>
          <div className="pm-betroffen__liste" id="pm-betroffen-liste">
            {auftraege.map((a) => {
              const e = w[a.job_id] || {};
              return (
                <div key={a.job_id} className={"pm-betr" + (e.entscheid ? " pm-betr--" + e.entscheid : "")} data-pmbetr={a.job_id}>
                  <div className="pm-betr__kopf">
                    <b>{a.job_number || "?"}</b>
                    {a.fa_nr && <span>FA {a.fa_nr}</span>}
                    {a.maschine && <span>Maschine {a.maschine}</span>}
                    <span className="klein">{[tagText(a.von), a.bis ? tagText(a.bis) : "läuft"].filter(Boolean).join(" – ")}</span>
                    {a.direkt ? <span className="pm-schild">ausgebucht</span> : <span className="pm-schild" title="War an der Maschine, als der Auftrag lief">an der Maschine</span>}
                  </div>
                  <div className="pm-betr__wahl">
                    {ENTSCHEIDE.map(([k, t]) => (
                      <button key={k} type="button" className={"knopf knopf--klein" + (e.entscheid === k ? " aktiv" : "")} data-pmentscheid={k}
                        onClick={() => setze(a.job_id, "entscheid", k)}>{t}</button>))}
                    <input type="text" className="pm-betr__grund" placeholder="Begründung" value={e.begruendung || ""}
                      data-pmgrund={a.job_id} onChange={(ev) => setze(a.job_id, "begruendung", ev.target.value)} />
                  </div>
                </div>);
            })}
          </div>
        </>}
      <div className="dialog__knoepfe">
        {auftraege.length > 0 && <button className="knopf knopf--haupt" id="pm-betroffen-speichern" onClick={speichern}>Entscheide speichern</button>}
      </div>
    </div>);
}

// ---------- Ausscheiden ----------

export function ausscheiden(p, fertig) {
  fensterOeffnen((zu) => <Ausscheiden p={p} zu={zu} fertig={fertig} />, null, "pm-huelle");
}

function Ausscheiden({ p, zu, fertig }) {
  const [w, setW] = useState({ am: alt.isoDatum(new Date()), grund: p.nio_seit ? "n.i.O." : "", anderer: "", ersetzt: "" });
  const setze = (k) => (e) => setW((x) => ({ ...x, [k]: e.target.value }));
  const speichern = async () => {
    const grund = w.grund === "anderes" ? w.anderer.trim() : w.grund;
    if (!grund) { alt.meldung("Bitte einen Grund wählen.", "warn"); return; }
    const daten = { status: "weg", ausgeschieden_am: w.am || alt.isoDatum(new Date()), ausgeschieden_grund: grund,
      ersetzt_durch: w.ersetzt.trim() || null, ort_art: "schrank", machine_id: null, job_id: null, zaehlt_seit: null };
    const vorher = await alt.rueckSichern("pruefmittel", { id: p.id });
    let { error } = await alt.db.from("pruefmittel").update(daten).eq("id", p.id);
    // Ohne die neuen Spalten (sql/pruefmittel-iso.sql) wenigstens den Status
    if (error && /column|schema cache|PGRST204/i.test(String(error.message || error.code))) {
      ({ error } = await alt.db.from("pruefmittel").update({ status: "weg", notiz: [p.notiz, "Ausgeschieden " + tagText(daten.ausgeschieden_am) + ": " + grund].filter(Boolean).join("\n") }).eq("id", p.id));
    }
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
    alt.merkeSchritt("Ausscheiden von " + (p.nr || p.bezeichnung), alt.rueckRein("pruefmittel", vorher));
    alt.meldung((p.nr || p.bezeichnung) + " ausgeschieden.", "gut");
    zu();
    if (fertig) fertig();
  };
  return (
    <div className="dialog pm-fenster" role="dialog" aria-modal="true" id="pm-ausscheiden-fenster">
      <div className="blatt__kopf">
        <h2>Ausscheiden · {[p.nr, p.bezeichnung].filter(Boolean).join(" · ")}</h2>
        <button className="knopf knopf--still" data-zu="" onClick={zu}>Abbrechen</button>
      </div>
      <p className="hinweis">Das Prüfmittel bleibt mit Verlauf und Prüfprotokoll erhalten, steht aber nicht mehr in der Liste (Filter Status „Ausgeschieden“).</p>
      <label className="feld"><span>Datum</span><input id="pma-am" type="date" value={w.am} onChange={setze("am")} /></label>
      <div className="feld"><span>Grund</span>
        <div className="pm-wahl">
          {[...GRUENDE, "anderes"].map((g) => (
            <button key={g} type="button" className={"knopf knopf--klein" + (w.grund === g ? " aktiv" : "")} data-pmagrund={g}
              onClick={() => setW((x) => ({ ...x, grund: g }))}>{g === "anderes" ? "Anderer …" : g}</button>))}
        </div></div>
      {w.grund === "anderes" && <label className="feld"><span>Anderer Grund</span>
        <input id="pma-anderer" type="text" value={w.anderer} onChange={setze("anderer")} /></label>}
      <label className="feld"><span>Ersetzt durch Nr. (freiwillig)</span>
        <input id="pma-ersetzt" type="text" value={w.ersetzt} onChange={setze("ersetzt")} placeholder="Nr. des neuen Prüfmittels" /></label>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--haupt knopf--gefahr" id="pma-ok" onClick={speichern}>Ausscheiden</button>
      </div>
    </div>);
}
