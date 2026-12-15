// =================================================================
//  EINSTELLUNGEN → DOKUMENTE
//  Ordner abgleichen (die App liest einen Ordner, ordnet jede Datei
//  am Namen zu und lädt erst nach einem Blick auf die Zuordnung hoch),
//  die Ordner, die die Aufgabe „HoferTool“ alle fünf Minuten liest
//  (Pool, Einrichtblätter, Zeichnungen) und was zuletzt abgelegt wurde. Die Regeln für Dateinamen sind fest im Code (DOK_REGELN).
//
//  Die Erkennung selbst (dokErkennen) und das Hochladen (dokHochladen)
//  sind noch im alten Programm: Sie werden auch beim Planen und von
//  der HOCO Nr. gebraucht.
// =================================================================
import { useEffect, useState } from "react";
import { alt, useDaten, useVerzoegert } from "../bruecke.jsx";
import { Suchfeld, passt } from "../teile/Suchfeld.jsx";
import { Gruppe, Zeile, SchalterZeile } from "./teile.jsx";
import { notizbuecherVerwalten } from "./Notizbuecher.jsx";
import { poolDruckLaden } from "../teile/poolDruck.js";

const kannOrdner = typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
const artVon = (a) => alt.DOK_ARTEN[a] || alt.DOK_ARTEN.sonstiges;
const DATEI_ARTEN = /\.(pdf|png|jpe?g|webp|tif?f|xlsx|xlsm|xls)$/i;
const typenSortiert = (typen) => typen.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), "de"));

// Einrichtblatt auf einen gewählten Typ setzen (oder ohne Typ zurück)
function typSetzen(z, t) {
  return Object.assign({}, z, t
    ? { typ: t, typGewaehlt: true, passt: true, grund: "Excel-Datei" }
    : { typ: null, typGewaehlt: false, passt: false, grund: "kein Maschinentyp gewählt" });
}

// Was auf die Fläche gezogen wurde, als [{ datei, ordner }]. Ganze Ordner
// (Chrome, Edge, Safari) werden mit ihren Unterordnern gelesen; jede Datei
// merkt sich die Namen der Ordner, in denen sie lag (der nächste zuletzt).
async function ausAblage(dt) {
  if (!dt) return [];
  // Die Einträge müssen sofort geholt werden, nach dem ersten await ist die Liste leer
  const eintraege = [...(dt.items || [])].map((i) => (i.kind === "file" && i.webkitGetAsEntry ? i.webkitGetAsEntry() : null));
  const lose = [...(dt.files || [])];
  if (!eintraege.some((e) => e && e.isDirectory)) return lose.map((datei) => ({ datei }));
  const aus = [];
  const datei = (e) => new Promise((ok, schief) => e.file(ok, schief));
  const lesen = (r) => new Promise((ok, schief) => r.readEntries(ok, schief));
  const gehe = async (e, ordner) => {
    if (aus.length >= 500 || !e) return;
    if (e.isFile) { aus.push({ datei: await datei(e), ordner }); return; }
    if (!e.isDirectory) return;
    const r = e.createReader();
    // readEntries liefert in Paketen, bis eine leere Liste kommt
    for (let teil = await lesen(r); teil.length; teil = await lesen(r)) {
      for (const k of teil) await gehe(k, ordner.concat(e.name));
    }
  };
  for (const e of eintraege) await gehe(e, []);
  return aus;
}

async function typenHolen() {
  if (alt.prod.typen && alt.prod.typen.length) return alt.prod.typen;
  try { return await alt.ladeTypen(); } catch (f) { return []; }
}

export default function Dokumente() {
  const darf = alt.darfSchreiben();
  // Zählt hoch, wenn etwas abgelegt oder aufgeräumt wurde: Verlauf und
  // „Zuletzt abgelegt“ laden dann frisch
  const [stand, setStand] = useState(0);
  const frisch = () => setStand((x) => x + 1);
  // Dateien, deren Zuordnung gerade angezeigt wird (null = keine)
  const [pool, setPool] = useState(null);

  // dateien: [{ datei, ordner }]; ordner sind die Namen der Ordner, aus
  // denen die Datei kam (beim Hineinziehen ganzer Ordner oder „Ordner wählen“)
  const pruefen = async (dateien) => {
    setPool({ laedt: true });
    const typen = await typenHolen();
    // WBG mit FA Nr. brauchen einen Blick in die Aufträge, bevor die Zuordnung feststeht
    const eintraege = await Promise.all(dateien.map(async ({ datei, ordner }) => {
      let zuordnung = alt.dokErkennen(datei.name, typen);
      if (zuordnung.art === "wbg" && zuordnung.fa) zuordnung = await alt.dokZielSuchen(zuordnung, typen);
      // Einrichtblatt ohne Typ im Namen (Wunsch Patrick, 7. Oktober 2026):
      // Heisst der Ordner wie ein Maschinentyp, gilt dieser Typ. Sonst wird
      // gefragt, nicht mehr still der Typ der Maschine des nächsten Auftrags genommen.
      if (zuordnung.art === "einrichtblatt" && zuordnung.hoco && !zuordnung.typ && /\.(xlsx|xlsm|xls)$/i.test(datei.name)) {
        let ordnerTyp = null;
        for (let i = (ordner || []).length - 1; i >= 0 && !ordnerTyp; i--) {
          ordnerTyp = alt.dokErkennen(ordner[i] + ".xlsx", typen).typ;
        }
        zuordnung = Object.assign({}, zuordnung, ordnerTyp
          ? { typ: ordnerTyp, typAusOrdner: true, geprueft: true }
          : { typFrage: true, geprueft: true, passt: false, grund: "kein Maschinentyp gewählt" });
      }
      return { datei, zuordnung };
    }));
    const offen = eintraege.filter((e) => e.zuordnung.typFrage);
    if (offen.length && typen.length) {
      const namen = offen.map((e) => "„" + e.datei.name + "“");
      const wahl = await alt.auswahlDialog("Für welchen Maschinentyp?",
        typenSortiert(typen).map((t) => ({ wert: t.id, text: t.name })),
        (offen.length === 1 ? "Im Namen von " + namen[0] + " steht kein Maschinentyp."
          : "Bei " + offen.length + " Einrichtblättern steht kein Maschinentyp im Namen: "
            + namen.slice(0, 5).join(", ") + (offen.length > 5 ? " …" : "") + ".")
          + (offen.length === 1 ? " In der Liste danach lässt sich der Typ noch ändern."
            : " Der gewählte Typ gilt für alle, in der Liste danach lässt er sich je Datei ändern."));
      const t = wahl !== null && typen.find((x) => String(x.id) === String(wahl));
      if (t) offen.forEach((e) => { e.zuordnung = typSetzen(e.zuordnung, t); });
    }
    setPool({ typen: typenSortiert(typen), eintraege: eintraege.map((e) => Object.assign(e, { nehmen: e.zuordnung.passt })) });
  };

  // Dateien aus dem Explorer auf die Fläche ziehen, auch ganze Ordner
  const [ueber, setUeber] = useState(false);
  const fallen = async (e) => {
    e.preventDefault(); setUeber(false);
    if (!darf) return;
    let dateien;
    try { dateien = await ausAblage(e.dataTransfer); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); return; }
    dateien = dateien.filter((d) => DATEI_ARTEN.test(d.datei.name));
    if (!dateien.length) { alt.meldung("Keine passenden Dateien (PDF, Bild oder Excel).", "warn"); return; }
    pruefen(dateien);
  };

  const ordnerLesen = async () => {
    let ordner;
    try { ordner = await window.showDirectoryPicker({ mode: "read" }); } catch (f) { return; } // abgebrochen
    const dateien = [];
    try {
      for await (const eintrag of ordner.values()) {
        if (eintrag.kind !== "file") continue;
        if (!DATEI_ARTEN.test(eintrag.name)) continue;
        dateien.push({ datei: await eintrag.getFile(), ordner: [ordner.name] });
        if (dateien.length >= 500) break;
      }
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); return; }
    if (!dateien.length) { alt.meldung("Im Ordner liegen keine Dateien.", "warn"); return; }
    pruefen(dateien);
  };

  const hochladenWaehlen = async () => {
    const dateien = await alt.dokWaehlen(true);
    if (dateien.length) pruefen(dateien.map((datei) => ({ datei })));
  };

  return (
    <>
      {/* Ganz oben: Passwörter der Notizbücher, nur für Admins
          (Wunsch Patrick 7. Oktober 2026) */}
      {alt.istAdmin() && <Gruppe titel="Notizbücher" id="nb-balken"
        text="Passwort eines Notizbuchs neu setzen oder die Sperre aufheben, ohne das alte zu kennen."
        aktionen={<button className="knopf knopf--klein" id="nb-verwalten" onClick={notizbuecherVerwalten}>Bearbeiten</button>} />}
      <Gruppe titel="Ordner abgleichen"
        text={kannOrdner
          ? "Die App ordnet jede Datei nach ihrem Namen zu und zeigt die Zuordnung, bevor etwas hochgeladen wird."
          : "Ganze Ordner gehen nur in Chrome oder Edge am Rechner."}
        aktionen={darf && kannOrdner && <button className="knopf knopf--klein knopf--haupt" id="pool-ordner"
          onClick={ordnerLesen}>Ordner wählen</button>}>
        {darf && !pool && <div id="pool-ablage" className={"pool-ablage" + (ueber ? " pool-ablage--ueber" : "")}
          onDragOver={(e) => { e.preventDefault(); setUeber(true); }}
          onDragLeave={() => setUeber(false)} onDrop={fallen}>
          <b>Dateien hierher ziehen</b>
          <span className="klein">WBG mit FA Nr. und HOCO Nr. im Namen (etwa „20268566 10007-0381.pdf“) kommen an den
            nächsten offenen Auftrag ohne FA Nr., die FA Nr. wird dort eingetragen. Einrichtblätter nur als Excel
            (etwa „10844-0049 SW-20.xlsx“). Steht kein Maschinentyp im Namen, fragt die App nach dem Typ, ausser
            der Ordner heisst wie der Typ: Dann einfach den ganzen Ordner hierher ziehen.</span>
        </div>}
        <div id="pool-liste">
          {pool && (pool.laedt
            ? <div className="laedt">Wird geprüft …</div>
            : <Zuordnung eintraege={pool.eintraege} typen={pool.typen} fertig={() => { setPool(null); frisch(); }} />)}
        </div>
      </Gruppe>
      <PoolDrucker />
      <PoolOrdner />
      <ZaProtokollOrdner />
      <EinrichtblattOrdner />
      <PruefberichtOrdner />
      <ZeichnungsOrdner />
      <Letzte stand={stand} hochladen={hochladenWaehlen} />
    </>
  );
}

// ---------- Zuordnung prüfen, dann hochladen ----------

function Zuordnung({ eintraege: anfang, typen, fertig }) {
  const [eintraege, setEintraege] = useState(anfang);
  const [nehmen, setNehmen] = useState(() => anfang.map((e) => e.nehmen));
  // Typ eines Einrichtblatts ohne Typ im Namen hier je Datei ändern
  const typWaehlen = (i, id) => {
    const t = (typen || []).find((x) => String(x.id) === id) || null;
    setEintraege((l) => l.map((e, j) => (j === i ? Object.assign({}, e, { zuordnung: typSetzen(e.zuordnung, t) }) : e)));
    setNehmen((n) => n.map((x, j) => (j === i ? !!t : x)));
  };
  const [laeuft, setLaeuft] = useState(null);
  const anzahl = nehmen.filter(Boolean).length;

  const los = async () => {
    if (laeuft || !anzahl) return;
    const liste = eintraege.filter((e, i) => nehmen[i]);
    let gut = 0, schief = 0;
    for (const e of liste) {
      setLaeuft("lädt " + (gut + schief + 1) + " von " + liste.length + " …");
      try { await alt.dokHochladen(e.datei, e.zuordnung, "ordner"); gut++; }
      catch (f) { schief++; alt.meldung(e.datei.name + ": " + alt.fehlertext(f), "fehler"); }
    }
    alt.meldung(gut + " Dateien abgelegt" + (schief ? ", " + schief + " fehlgeschlagen" : "."), schief ? "warn" : "gut");
    fertig();
  };

  return (
    <>
      <div className="pool-kopf">
        <span><b>{eintraege.length}</b> Dateien gelesen · <b>{anzahl}</b> zugeordnet</span>
        <button className="knopf knopf--klein knopf--haupt" id="pool-los"
          disabled={!anzahl} onClick={los}>{laeuft || anzahl + " hochladen"}</button>
      </div>
      <table className="tabelle"><thead><tr><th /><th>Datei</th><th>Art</th><th>HOCO Nr.</th><th>Typ</th><th>Auftrag</th></tr></thead>
        <tbody>{eintraege.map((e, i) => (
          <tr key={i} className={nehmen[i] ? "" : "pool-zeile--offen"}>
            <td><input type="checkbox" data-pool={i} checked={nehmen[i]}
              disabled={e.zuordnung.typFrage && !e.zuordnung.typ}
              onChange={(ev) => setNehmen((n) => n.map((x, j) => (j === i ? ev.target.checked : x)))} /></td>
            <td>{e.datei.name}</td>
            <td>{artVon(e.zuordnung.art).zeichen} {artVon(e.zuordnung.art).name}</td>
            <td>{e.zuordnung.hoco || "—"}</td>
            <td>{e.zuordnung.typFrage
              ? <select data-pooltyp={i} value={e.zuordnung.typ ? String(e.zuordnung.typ.id) : ""}
                  onChange={(ev) => typWaehlen(i, ev.target.value)}>
                  <option value="">Typ wählen …</option>
                  {(typen || []).map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
                </select>
              : e.zuordnung.typ ? e.zuordnung.typ.name + (e.zuordnung.typAusOrdner ? " (vom Ordner)" : "") : "—"}</td>
            <td className="klein">{e.zuordnung.fa
              ? (e.zuordnung.auftrag
                  ? "FA " + e.zuordnung.fa + (e.zuordnung.auftrag.planned_from ? " · geplant " + alt.kurzDatum(e.zuordnung.auftrag.planned_from) : "")
                  : e.zuordnung.grund)
              : (e.zuordnung.art === "wbg" ? e.zuordnung.grund : "—")}</td>
          </tr>
        ))}</tbody>
      </table>
      <p className="hinweis">Grau hinterlegte Zeilen konnte die App keiner Nummer, keinem Typ oder keinem
        offenen Auftrag zuordnen. Eine WBG braucht die FA Nr. im Namen, sonst ist sie nicht eindeutig. Fehlt bei einem Einrichtblatt nur der Typ, wähle ihn in der Spalte Typ. Benenne die Datei um, plane zuerst den Auftrag oder lade sie direkt bei der HOCO Nr. hoch.</p>
    </>
  );
}

// ---------- Die Aufgabe „HoferTool“ auf dem Pool-Rechner ----------
//  Seit 111.108.0 (Wunsch Patrick 8. Oktober 2026) eine einzige Aufgabe
//  für alles, alle fünf Minuten im Hintergrund, ohne Knöpfe in der App:
//  WBGs aus dem Pool-Ordner (dort danach gelöscht), Zeichnungen und
//  Einrichtblätter (dort nur lesen), dazu Solar. Unveränderte Dateien
//  bleiben liegen. Jeder Teil meldet seinen Stand in app_config
//  (dok_pool_status, dok_pfad_status, eb_ordner_status), „gesehen“ ist
//  der letzte Durchlauf, „zuletzt“ wann zuletzt etwas hochkam.

function jsonOder(text, ersatz) {
  try { return text ? JSON.parse(text) : ersatz; } catch (f) { return ersatz; }
}

async function configLaden(schluessel, name) {
  const werte = {};
  try {
    const r = await alt.zeitlimit(alt.db.from("app_config").select("schluessel, wert")
      .in("schluessel", schluessel), 6000, name);
    ((r && r.data) || []).forEach((x) => { werte[x.schluessel] = x.wert; });
  } catch (f) { /* leer lassen */ }
  // Wann geladen: das Alter einer Meldung zählt ab hier, nicht ab „jetzt“.
  // Sonst zeigt ein Tab, den der Browser schlafen gelegt hat, beim
  // Zurückkommen fälschlich „meldet sich nicht“ (14. Dezember 2026).
  Object.defineProperty(werte, "_geladen", { value: Date.now(), enumerable: false });
  return werte;
}

// Jede Minute nachsehen, damit der Stand von selbst nachkommt
function useNachsehen(laden) {
  const [auffrischen, setAuffrischen] = useState(0);
  const { daten } = useDaten(laden, [auffrischen]);
  useEffect(() => {
    const neu = () => setAuffrischen((n) => n + 1);
    const t = setInterval(neu, 60000);
    // Zurück auf der Seite: sofort frisch holen, nicht bis zu einer Minute alten Stand zeigen
    const sichtbar = () => { if (document.visibilityState === "visible") neu(); };
    document.addEventListener("visibilitychange", sichtbar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", sichtbar); };
  }, []);
  return { daten, neu: () => setAuffrischen((n) => n + 1) };
}

// Punkt, letzter Durchlauf, wann zuletzt etwas kam, Fehler. Grün, wenn
// sich die Aufgabe in den letzten 15 Minuten gemeldet hat.
function Lebt({ stand, children }) {
  if (!stand || !stand.immer) {
    return <span className="gedaempft">Die Aufgabe „HoferTool“ hat sich noch nicht gemeldet.</span>;
  }
  const minuten = (Date.now() - new Date(stand.gesehen || stand.zeit).getTime()) / 60000;
  const z = stand.zuletzt;
  return <>
    <span className={"dokpfad-punkt " + (minuten < 15 ? "dokpfad-punkt--gut" : "dokpfad-punkt--alt")} />
    Geprüft {alt.datumZeitKurz(stand.gesehen || stand.zeit)}{stand.rechner ? " auf " + stand.rechner : ""}
    {minuten >= 15 && <> <b>— seit {minuten < 5400 ? Math.round(minuten) + " Minuten" : "Tagen"} keine Meldung</b></>}
    {children}
    <div className="klein gedaempft">{z && z.zeit ? "Zuletzt hochgeladen " + alt.datumZeitKurz(z.zeit) + " (" + z.anzahl + ")"
      : "Noch nichts hochgeladen"}</div>
    {stand.fehler && <div className="klein" style={{ color: "var(--gefahr)" }}>{stand.fehler}</div>}
  </>;
}

// ---------- Drucker am Pool-Rechner ----------
//  iPad und Handy am WLAN Hofer&Co erreichen den Sharp im Firmennetz
//  nicht. Der Knopf „Drucken“ im Betrachter legt darum einen Auftrag
//  ab, den drucken.ps1 auf dem Pool-Rechner holt und auf diesem Drucker
//  druckt (Wunsch Patrick, 9. Oktober 2026, src/teile/poolDruck.js).
//  Die Liste der Drucker meldet der Pool-Rechner selbst (druck_status).

const druckLaden = () => configLaden(["druck", "druck_status"], "Drucker");

function PoolDrucker() {
  const { daten } = useNachsehen(druckLaden);
  return (
    <Gruppe titel="Drucker am Pool-Rechner" id="pool-drucker"
      text={"iPad und Handy im WLAN Hofer&Co kommen nicht an den Drucker im Firmennetz. Ist hier ein Drucker gewählt, "
        + "fragt „Drucken“ bei einer WBG, ob über den Pool-Rechner gedruckt werden soll. Alles andere (Zeichnung, "
        + "Einrichtblatt, Dokumente) geht vom iPad und Handy aus auf Wunsch über den Pool-Rechner auf den Drucker für alles andere. "
        + "Der Pool-Rechner schaut alle paar Sekunden nach und druckt."}>
      {daten ? <DruckerFormular werte={daten} /> : <div className="laedt">Wird geladen …</div>}
    </Gruppe>
  );
}

function DruckerFormular({ werte }) {
  const einst = jsonOder(werte.druck, null) || {};
  const st = jsonOder(werte.druck_status, null);
  const [drucker, setDrucker] = useState(einst.drucker || "");
  const [drucker2, setDrucker2] = useState(einst.drucker2 || "");
  const [druckerA4, setDruckerA4] = useState(einst.drucker_a4 || "");
  const [fachA4, setFachA4] = useState(einst.fach_a4 || "");
  const darf = alt.darfDokumenteUndSicherung();
  const liste = (st && st.drucker) || [];
  // Gewählter Drucker auch dann in der Liste, wenn der Pool-Rechner ihn (noch) nicht meldet
  const namen = drucker && !liste.includes(drucker) ? [drucker, ...liste] : liste;
  const namen2 = drucker2 && !liste.includes(drucker2) ? [drucker2, ...liste] : liste;
  const namenA4 = druckerA4 && !liste.includes(druckerA4) ? [druckerA4, ...liste] : liste;
  // Fächer meldet der Pool-Rechner je Drucker; gewähltes Fach bleibt auch ohne Meldung in der Liste
  const faecherDa = (st && st.faecher && st.faecher[druckerA4 || st.standard]) || [];
  const faecher = fachA4 && !faecherDa.includes(fachA4) ? [fachA4, ...faecherDa] : faecherDa;

  const speichern = async () => {
    const r = await alt.db.from("app_config").upsert([{ schluessel: "druck",
      wert: JSON.stringify(Object.assign({}, einst, { drucker, drucker2: drucker ? drucker2 : "", drucker_a4: druckerA4, fach_a4: fachA4 })) }]);
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    poolDruckLaden(true);
    alt.meldung(drucker ? "Drucker gespeichert. „Drucken“ fragt jetzt, wohin." : "Drucken über den Pool-Rechner ist aus.");
  };

  const sek = st && st.gesehen ? ((werte._geladen || Date.now()) - new Date(st.gesehen).getTime()) / 1000 : null;
  return (
    <>
      <Zeile titel="Drucker Planbüro WBG" text="So heisst er auf dem Pool-Rechner. Leer = nur auf dem eigenen Gerät drucken.">
        <select id="pooldrucker" aria-label="Drucker am Pool-Rechner" value={drucker} disabled={!darf}
          onChange={(e) => setDrucker(e.target.value)}>
          <option value="">Keiner</option>
          {namen.map((n) => <option key={n} value={n}>{n}{st && st.standard === n ? " (Standard)" : ""}</option>)}
        </select>
      </Zeile>
      <Zeile titel="Drucker Spedition WBG" text="Freiwillig. Dann zeigt „Drucken“ bei einer WBG die Knöpfe „Planbüro WBG“ und „Spedition WBG“.">
        <select id="pooldrucker-2" aria-label="Drucker Spedition WBG" value={drucker2} disabled={!darf || !drucker}
          onChange={(e) => setDrucker2(e.target.value)}>
          <option value="">Keiner</option>
          {namen2.filter((n) => n !== drucker).map((n) => <option key={n} value={n}>{n}{st && st.standard === n ? " (Standard)" : ""}</option>)}
        </select>
      </Zeile>
      <Zeile titel="Drucker für alles andere" text={"Für alles ausser WBGs, vom iPad und Handy aus. Gedruckt wird mit den "
        + "auf A4 aus dem Fach darunter. Leer = Standarddrucker des Pool-Rechners"
        + (st && st.standard ? " (" + st.standard + ")." : ".")}>
        <select id="pooldrucker-a4" aria-label="Drucker für alles andere" value={druckerA4} disabled={!darf}
          onChange={(e) => { setDruckerA4(e.target.value); setFachA4(""); }}>
          <option value="">Standarddrucker</option>
          {namenA4.map((n) => <option key={n} value={n}>{n}{st && st.standard === n ? " (Standard)" : ""}</option>)}
        </select>
      </Zeile>
      <Zeile titel="Papierfach für A4" text={"Das Fach mit normalem A4-Papier, nicht das mit dem Papier für die WBG. "
        + "Automatisch = der Drucker wählt selbst."
        + (st && !st.faecher ? " Die Fächer kommen, sobald der Pool-Rechner die neue Fassung geholt hat (bis zehn Minuten)." : "")}>
        <select id="pooldrucker-fach" aria-label="Papierfach für A4" value={fachA4} disabled={!darf}
          onChange={(e) => setFachA4(e.target.value)}>
          <option value="">Automatisch</option>
          {faecher.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </Zeile>
      <div className="knopfreihe es-knopfreihe es-knopfreihe--ende">
        <div id="pooldrucker-stand" className="dokpfad-stand">
          {!st ? <span className="gedaempft">Der Pool-Rechner hat sich noch nicht gemeldet. Die Liste der Drucker
            kommt, sobald die Aufgabe „HoferTool“ dort die neue Fassung geholt hat (bis zehn Minuten).</span>
            : <>
              <span className={"dokpfad-punkt " + (sek < 120 ? "dokpfad-punkt--gut" : "dokpfad-punkt--alt")} />
              Bereit {alt.datumZeitKurz(st.gesehen)}{st.rechner ? " auf " + st.rechner : ""}
              {sek >= 120 && <> <b>— der Pool-Rechner meldet sich nicht (ist er an und angemeldet?)</b></>}
              <div className="klein gedaempft">{st.excel ? "Excel ist da, Einrichtblätter gehen auch."
                : "Kein Excel auf dem Pool-Rechner: Einrichtblätter nur auf dem eigenen Gerät."}</div>
              {st.zuletzt && st.zuletzt.zeit && <div className="klein gedaempft">Zuletzt gedruckt {
                alt.datumZeitKurz(st.zuletzt.zeit)}{st.zuletzt.titel ? ": " + st.zuletzt.titel : ""}</div>}
              {st.fehler && <div className="klein" style={{ color: "var(--gefahr)" }}>{st.fehler}</div>}
            </>}
        </div>
        {darf && <button className="knopf knopf--klein" id="pooldrucker-speichern" onClick={speichern}>Drucker speichern</button>}
      </div>
    </>
  );
}

const poolLaden = () => configLaden(["dok_pool_pfad", "dok_pool_status"], "Pool");

function PoolOrdner() {
  const { daten } = useNachsehen(poolLaden);
  // Räumt nur noch alte Werkzeugwechsel weg, WBGs bleiben seit 1.813.0 alle (seit 1.814.0 nur noch mit diesem Knopf, nie von selbst)
  const aufraeumen = async () => {
    const n = await alt.wbgAufraeumen(true);
    alt.meldung(n ? n + " alte Werkzeugwechsel entfernt." : "Nichts aufzuräumen.");
  };
  return (
    <Gruppe titel="Pool-Ordner" id="pool-ordner"
      aktionen={<button className="knopf knopf--klein" id="wbg-aufraeumen" onClick={aufraeumen}>Alte Werkzeugwechsel aufräumen</button>}
      text={"Nur für WBGs. Die Aufgabe „HoferTool“ lädt alle fünf Minuten die WBGs aus diesem Ordner hoch und "
        + "löscht sie dort, in der App bleiben alle WBGs gespeichert, auch nach dem Auftrag. Anderes kommt in den Unterordner „nicht zugeordnet“. Eine WBG ohne geplanten Auftrag "
        + "bleibt bis zu sieben Tage liegen und kommt mit, sobald er geplant ist. Was in „nicht zugeordnet“ liegt, "
        + "liest die Aufgabe nicht mehr. Für einen neuen Versuch die Datei von dort in den Pool-Ordner kopieren und "
        + "einfügen, nicht ausschneiden: Nur eine Kopie zählt als neu und wartet wieder sieben Tage, eine "
        + "ausgeschnittene Datei behält ihr altes Datum und geht ohne Auftrag sofort zurück."}>
      {daten ? <PoolFormular werte={daten} /> : <div className="laedt">Wird geladen …</div>}
    </Gruppe>
  );
}

function PoolFormular({ werte }) {
  const [pfad, setPfad] = useState(werte.dok_pool_pfad || "");
  const st = jsonOder(werte.dok_pool_status, null);
  const admin = alt.darfDokumenteUndSicherung(); // Admins und Planwand (9. Oktober 2026)

  const speichern = async () => {
    const r = await alt.db.from("app_config").upsert([{ schluessel: "dok_pool_pfad", wert: pfad.trim() }]);
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    alt.meldung("Pool-Ordner gespeichert.");
  };

  const lief = st && st.immer;
  return (
    <>
      <Zeile titel="Ordner" text="Auf dem Rechner, auf dem die Aufgabe läuft. Leer lassen, dann gilt C:\Hofer\Pool.">
        <input type="text" id="dokpool" aria-label="Pool-Ordner" placeholder={"C:\\Hofer\\Pool"} value={pfad}
          disabled={!admin} onChange={(e) => setPfad(e.target.value)} />
      </Zeile>
      <div className="knopfreihe es-knopfreihe es-knopfreihe--ende">
        <div id="dokpool-stand" className="dokpfad-stand">
          <Lebt stand={st}>{lief && st.wartet && st.wartet.length ? " · " + st.wartet.length + " warten auf ihren Auftrag" : ""}</Lebt>
          {lief && st.wartet && st.wartet.length > 0 && <div className="klein gedaempft">Wartet: {
            st.wartet.slice(0, 12).join(", ") + (st.wartet.length > 12 ? " …" : "")}</div>}
          {lief && st.ohne && st.ohne.length > 0 && <div className="klein gedaempft">Nicht zugeordnet: {
            st.ohne.slice(0, 12).join(", ") + (st.ohne.length > 12 ? " …" : "")}</div>}
        </div>
        {admin && <button className="knopf knopf--klein" id="dokpool-speichern" onClick={speichern}>Ordner speichern</button>}
      </div>
    </>
  );
}

// ---------- Lieferantenprotokolle ZA extern (seit 1.1186.0, nur lesen) ----------
//  za-protokolle.ps1 lädt neue Scans aus diesem Ordner hoch, die App weist sie der
//  Bestellung ZA extern und dem FA zu (Logistik → Lieferantenprotokolle ZA).
// Dazu die Meldungen der Rechner, die den Ordner nicht finden (za_protokoll_suche:<Rechner>),
// damit hier steht, warum nichts ankommt (15. Dezember 2026: Ordner nie gefunden, nirgends sichtbar)
const zaProtLaden = async () => {
  const werte = await configLaden(["za_protokoll_pfad", "za_protokoll_status"], "Lieferantenprotokolle");
  try {
    const r = await alt.zeitlimit(alt.db.from("app_config").select("schluessel, wert")
      .like("schluessel", "za_protokoll_suche:%").limit(20), 6000, "Lieferantenprotokolle");
    werte._suche = ((r && r.data) || []).map((x) => jsonOder(x.wert, null)).filter(Boolean);
  } catch (_) { werte._suche = []; }
  return werte;
};

function ZaProtokollOrdner() {
  const { daten } = useNachsehen(zaProtLaden);
  return (
    <Gruppe titel="Lieferantenprotokolle ZA extern" id="za-prot-ordner"
      text={"Hier landen die in der Spedition eingescannten Protokolle der Lieferanten (Schichtdicken …) zusammen mit dem "
        + "Begleitblatt oder der Bestellung ZA extern. Die Aufgabe „HoferTool“ lädt neue Dateien alle fünf Minuten hoch, im Ordner "
        + "wird nichts gelöscht. Die App liest den QR-Code und weist sie Bestellung und FA zu (Test ERP → Logistik → Lieferantenprotokolle ZA)."}>
      {daten ? <ZaProtFormular werte={daten} /> : <div className="laedt">Wird geladen …</div>}
    </Gruppe>
  );
}

function ZaProtFormular({ werte }) {
  const [pfad, setPfad] = useState(werte.za_protokoll_pfad || "");
  const st = jsonOder(werte.za_protokoll_status, null);
  // Nur Suchmeldungen, die neuer sind als die letzte Meldung mit gefundenem Ordner
  const suche = (werte._suche || []).filter((x) => x && x.zeit && !(st && st.zeit && st.zeit > x.zeit));
  const admin = alt.darfDokumenteUndSicherung();
  const speichern = async () => {
    const r = await alt.db.from("app_config").upsert([{ schluessel: "za_protokoll_pfad", wert: pfad.trim() }]);
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    alt.meldung("Ordner gespeichert.");
  };
  return (
    <>
      <Zeile titel="Ordner" text="Leer lassen, dann sucht die Aufgabe „Lieferantenprotokolle ZA Extern“ auf P:, G: und G:\Dokumente.">
        <input type="text" id="za-prot-pfad" aria-label="Ordner Lieferantenprotokolle ZA extern" placeholder={"P:\\Lieferantenprotokolle ZA Extern"}
          value={pfad} disabled={!admin} onChange={(e) => setPfad(e.target.value)} />
      </Zeile>
      <div className="knopfreihe es-knopfreihe es-knopfreihe--ende">
        <div id="za-prot-stand" className="dokpfad-stand">
          <Lebt stand={st}>{st && st.ordner ? " · " + st.ordner + " (" + (st.dateien || 0) + " Dateien)" : ""}</Lebt>
          {suche.map((x) => (
            <div key={x.rechner} className="klein" data-za-prot-suche="" style={{ color: "var(--gefahr)" }}>
              Ordner nicht gefunden auf {x.rechner} ({alt.datumZeitKurz(x.zeit)}{x.konto ? ", Konto " + x.konto : ""})
              {x.pruefung ? ": " + x.pruefung : ""}{x.fehler ? " · " + x.fehler : ""}
            </div>
          ))}
        </div>
        {admin && <button className="knopf knopf--klein" id="za-prot-speichern" onClick={speichern}>Ordner speichern</button>}
      </div>
    </>
  );
}

// ---------- Einrichtblatt-Ordner (nur lesen, je Ordner ein Typ) ----------
//  einrichtblaetter.ps1 liest diese Ordner und lädt neue und geänderte
//  Excel-Dateien mit HOCO Nr. im Namen als Einrichtblatt auf den Typ
//  des Ordners. Es löscht dort nie etwas.

async function ebLaden() {
  const werte = await configLaden(["eb_ordner", "eb_ordner_status"], "Einrichtblatt-Ordner");
  const typen = await typenHolen();
  return { werte, typen };
}

function EinrichtblattOrdner() {
  const { daten } = useNachsehen(ebLaden);
  return (
    <Gruppe titel="Einrichtblatt-Ordner" id="eb-ordner"
      text={"Je Ordner ein Maschinentyp. Die Aufgabe „HoferTool“ lädt alle fünf Minuten neue und geänderte "
        + "Excel-Dateien mit HOCO Nr. im Namen hoch. In den Ordnern wird nie etwas gelöscht, verschoben oder geändert."}>
      {daten ? <EbFormular werte={daten.werte} typen={daten.typen} />
        : <div className="laedt">Wird geladen …</div>}
    </Gruppe>
  );
}

function EbFormular({ werte, typen }) {
  const start = jsonOder(werte.eb_ordner, null) || {};
  const [ordner, setOrdner] = useState(
    (start.ordner && start.ordner.length) ? start.ordner : [{ pfad: "", typ: "", unter: false }]);
  const st = jsonOder(werte.eb_ordner_status, null);
  const admin = alt.darfDokumenteUndSicherung(); // Admins und Planwand (9. Oktober 2026)

  const aendern = (i, feld, wert) => setOrdner((l) => l.map((o, j) => (j === i ? { ...o, [feld]: wert } : o)));
  const speichern = async () => {
    const l = ordner.map((o) => ({ pfad: (o.pfad || "").trim(), typ: o.typ || "", unter: !!o.unter }))
      .filter((o) => o.pfad);
    if (l.some((o) => !o.typ)) { alt.meldung("Bei jedem Ordner einen Maschinentyp wählen.", "warn"); return; }
    const r = await alt.db.from("app_config").upsert([{ schluessel: "eb_ordner", wert: JSON.stringify({ ordner: l }) }]);
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    alt.meldung("Gespeichert.", "gut");
  };

  const lief = st && st.immer;
  return (
    <>
      {ordner.map((o, i) => (
        <div className="eb-ordner-zeile" key={i}>
          <input type="text" className="eb-ordner-pfad" aria-label="Ordner" placeholder={"\\\\Server\\Einrichtblätter\\SW-20"}
            value={o.pfad} disabled={!admin} onChange={(e) => aendern(i, "pfad", e.target.value)} />
          <select aria-label="Maschinentyp" value={o.typ} disabled={!admin} onChange={(e) => aendern(i, "typ", e.target.value)}>
            <option value="">Typ wählen</option>
            {typen.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <label className="eb-ordner-unter klein">
            <input type="checkbox" checked={!!o.unter} disabled={!admin}
              onChange={(e) => aendern(i, "unter", e.target.checked)} /> mit Unterordnern</label>
          {admin && <button className="knopf knopf--klein" aria-label="Ordner entfernen" title="Ordner entfernen"
            onClick={() => setOrdner((l) => (l.length > 1 ? l.filter((x, j) => j !== i) : [{ pfad: "", typ: "", unter: false }]))}>✕</button>}
        </div>
      ))}
      {admin && <button className="knopf knopf--klein" id="eb-ordner-dazu"
        onClick={() => setOrdner((l) => [...l, { pfad: "", typ: "", unter: false }])}>+ Ordner</button>}
      <p className="klein gedaempft">Ordner auf einem anderen Rechner als \\Server\Freigabe\… eintragen, nicht mit
        Laufwerksbuchstaben wie Z:. Gibt es für eine HOCO Nr. mehrere Excel-Dateien, zählt die zuletzt geänderte.</p>
      <div className="knopfreihe es-knopfreihe es-knopfreihe--ende">
        <div id="eb-stand" className="dokpfad-stand">
          <Lebt stand={st}>{lief ? " · " + alt.zahlText(st.excel || 0) + " Excel-Dateien"
            + (st.rest ? " · " + alt.zahlText(st.rest) + " folgen im nächsten Durchlauf" : "") : ""}</Lebt>
        </div>
        {admin && <button className="knopf knopf--klein" id="eb-speichern" onClick={speichern}>Ordner speichern</button>}</div>
      {lief && st.ordner && st.ordner.some((o) => o.fehler) && <div className="klein" style={{ color: "var(--gefahr)" }}>
        {st.ordner.filter((o) => o.fehler).map((o) => o.pfad + ": " + o.fehler).join(" · ")}</div>}
    </>
  );
}

// ---------- Prüfbericht-Ordner (nur lesen, seit 1.771.0) ----------
//  pruefberichte.ps1 lädt aus diesen Ordnern alle Excel-Prüfberichte mit
//  HOCO Nr. im Namen oder im Namen eines Ordners darüber hoch; die App
//  zeigt sie unter Qualitätssicherung → Prüfberichte (Wunsch Patrick
//  24. November 2026: „will das als Pfad hinterlegen, dort ist es nach
//  Ordner“). Im Ordner wird nie etwas gelöscht oder geändert.

const pbLaden = () => configLaden(["pruefbericht_ordner", "pruefbericht_status"], "Prüfbericht-Ordner");

function PruefberichtOrdner() {
  const { daten } = useNachsehen(pbLaden);
  if (!alt.istAdmin()) return null;
  return (
    <Gruppe titel="Prüfbericht-Ordner" id="pb-ordner"
      text={"Die Aufgabe „HoferTool“ lädt alle fünf Minuten neue und geänderte Excel-Prüfberichte hoch. Die HOCO Nr. "
        + "darf im Dateinamen oder im Namen eines Ordners darüber stehen. Zu sehen unter Qualitätssicherung → Prüfberichte. "
        + "Im Ordner wird nie etwas gelöscht, verschoben oder geändert."}>
      {daten ? <PbFormular werte={daten} /> : <div className="laedt">Wird geladen …</div>}
    </Gruppe>
  );
}

function PbFormular({ werte }) {
  const start = jsonOder(werte.pruefbericht_ordner, null) || {};
  const [ordner, setOrdner] = useState((start.ordner && start.ordner.length) ? start.ordner : [{ pfad: "", unter: true }]);
  const st = jsonOder(werte.pruefbericht_status, null);
  const aendern = (i, feld, wert) => setOrdner((l) => l.map((o, j) => (j === i ? { ...o, [feld]: wert } : o)));
  const speichern = async () => {
    const l = ordner.map((o) => ({ pfad: (o.pfad || "").trim(), unter: !!o.unter })).filter((o) => o.pfad);
    const r = await alt.db.from("app_config").upsert([{ schluessel: "pruefbericht_ordner", wert: JSON.stringify({ ordner: l }) }]);
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    alt.meldung("Gespeichert.", "gut");
  };
  const lief = st && st.immer;
  return (
    <>
      {ordner.map((o, i) => (
        <div className="eb-ordner-zeile" key={i}>
          <input type="text" className="eb-ordner-pfad" aria-label="Ordner" placeholder={"\\\\Server\\QS\\Prüfberichte"}
            value={o.pfad} data-pbordner={i} onChange={(e) => aendern(i, "pfad", e.target.value)} />
          <label className="eb-ordner-unter klein">
            <input type="checkbox" checked={!!o.unter} onChange={(e) => aendern(i, "unter", e.target.checked)} /> mit Unterordnern</label>
          <button className="knopf knopf--klein" aria-label="Ordner entfernen" title="Ordner entfernen"
            onClick={() => setOrdner((l) => (l.length > 1 ? l.filter((x, j) => j !== i) : [{ pfad: "", unter: true }]))}>✕</button>
        </div>
      ))}
      <button className="knopf knopf--klein" onClick={() => setOrdner((l) => [...l, { pfad: "", unter: true }])}>+ Ordner</button>
      <div className="knopfreihe es-knopfreihe es-knopfreihe--ende">
        <div id="pb-ordner-stand" className="dokpfad-stand">
          <Lebt stand={st}>{lief ? " · " + alt.zahlText(st.excel || 0) + " Prüfberichte"
            + (st.rest ? " · " + alt.zahlText(st.rest) + " folgen im nächsten Durchlauf" : "") : ""}</Lebt>
        </div>
        <button className="knopf knopf--klein" id="pb-ordner-speichern" onClick={speichern}>Ordner speichern</button></div>
      {lief && st.ordner && st.ordner.some((o) => o.fehler) && <div className="klein" style={{ color: "var(--gefahr)" }}>
        {st.ordner.filter((o) => o.fehler).map((o) => o.pfad + ": " + o.fehler).join(" · ")}</div>}
    </>
  );
}

// ---------- Zeichnungs-Ordner (nur lesen) ----------
//  zeichnungen.ps1 lädt hier je HOCO Nr. eine PDF hoch („hofer“ vor
//  „kunde“ vor irgendeiner, 111.114.0); „Zeichnung entfernen“ im
//  Betrachter holt die nächste, von Hand Hochgeladenes ist Master. Die
//  HOCO Nr. steht im Dateinamen oder im Namen eines Ordners darüber
//  (111.113.0). Es löscht, verschiebt und ändert dort nie etwas.

const zngLaden = () => configLaden(["zng_ordner", "dok_pfad_status"], "Zeichnungs-Ordner");

function ZeichnungsOrdner() {
  const { daten, neu } = useNachsehen(zngLaden);
  return (
    <Gruppe titel="Zeichnungs-Ordner" id="zng-ordner"
      text={"Die Aufgabe „HoferTool“ lädt hier alle fünf Minuten je HOCO Nr. eine PDF hoch: zuerst eine mit „hofer“ im Namen, "
        + "sonst „kunde“, sonst irgendeine. Die HOCO Nr. darf im Dateinamen oder im Namen eines Ordners darüber stehen. "
        + "Passt die Zeichnung nicht, nimmt man sie im Betrachter mit „Zeichnung entfernen“ weg, dann kommt die nächste Datei. "
        + "Eine von Hand hochgeladene Zeichnung bleibt immer. Im Ordner wird nie etwas gelöscht, verschoben oder geändert."}>
      {daten ? <ZngFormular werte={daten} neu={neu} /> : <div className="laedt">Wird geladen …</div>}
    </Gruppe>
  );
}

function ZngFormular({ werte, neu }) {
  const start = jsonOder(werte.zng_ordner, null) || {};
  const [pfad, setPfad] = useState(start.pfad || "");
  const [unter, setUnter] = useState(!!start.unter);
  const st = jsonOder(werte.dok_pfad_status, null);
  const admin = alt.darfDokumenteUndSicherung(); // Admins und Planwand (9. Oktober 2026)

  const speichern = async () => {
    const r = await alt.db.from("app_config").upsert([{ schluessel: "zng_ordner",
      wert: JSON.stringify({ pfad: pfad.trim(), unter }) }]);
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
    alt.meldung("Gespeichert.", "gut");
    neu();
  };

  const lief = st && st.immer;
  return (
    <>
      <Zeile titel="Ordner" text="Als \\Server\Freigabe\… eintragen, nicht mit Laufwerksbuchstaben wie Z:.">
        <input type="text" id="zng-pfad" aria-label="Zeichnungs-Ordner" placeholder={"\\\\Server\\Zeichnungen"}
          value={pfad} disabled={!admin} onChange={(e) => setPfad(e.target.value)} />
      </Zeile>
      <SchalterZeile id="zng-unter" titel="Unterordner einbeziehen" checked={unter}
        onChange={admin ? (e) => setUnter(e.target.checked) : () => {}} />
      <div className="knopfreihe es-knopfreihe es-knopfreihe--ende">
        <div id="zng-stand" className="dokpfad-stand">
          <Lebt stand={st}>{lief ? " · " + alt.zahlText(st.nummern || 0) + " HOCO Nr. mit Zeichnung im Ordner"
            + (st.rest ? " · " + alt.zahlText(st.rest) + " folgen im nächsten Durchlauf" : "") : ""}</Lebt>
        </div>
        {admin && <button className="knopf knopf--klein" id="zng-speichern" onClick={speichern}>Ordner speichern</button>}
      </div>
    </>
  );
}

// Den Verlauf (Tabelle dokumente_verlauf) schreiben App und Aufgaben
// weiter, angezeigt wird er nicht mehr (Wunsch 5. Oktober 2026): Er ist
// nur zum Nachschauen, wenn etwas nicht stimmt.

// ---------- Zuletzt abgelegt ----------

// Ohne Suche nur die letzten 10 (Wunsch Patrick 12. Oktober 2026),
// mit Suche alle abgelegten Dokumente, die passen. Gesucht wird in der
// Datenbank, nicht in den 10 sichtbaren.
const LETZTE_ANZAHL = 10;
const LETZTE_TREFFER = 200;

async function letzteLaden(suche) {
  // Komma, Klammern und Anführungszeichen trennen bei or() die Bedingungen
  const t = (suche || "").replace(/[,()"%*\\]/g, " ").trim();
  let abfrage = alt.db.from("dokumente").select("*");
  if (t) {
    const muster = "%" + t.replace(/\s+/g, "%") + "%";
    abfrage = abfrage.or(["dateiname", "titel", "hoco_nr", "art"].map((f) => f + ".ilike." + muster).join(","));
  }
  const r = await abfrage.order("erstellt_am", { ascending: false }).limit(t ? LETZTE_TREFFER : LETZTE_ANZAHL);
  if (r.error) throw r.error;
  const doks = r.data || [];
  await Promise.all([wbgAuftraegeHolen(doks), maschinenZuordnen(doks)]);
  return doks;
}

// Wo eine WBG hängt (Wunsch Patrick 29. Oktober 2026: „zeig mir bei den
// WBG, wo sie zugeordnet wurden“): Die WBG steht in jobs.wbg_url des
// Auftrags, an den sie kam. Je WBG-Eintrag die Aufträge mit genau dieser
// Adresse und ihre Maschine, als d.auftraege. Fehlt etwas, bleibt die
// Liste wie vorher.
async function wbgAuftraegeHolen(doks) {
  const wbgs = doks.filter((d) => d.art === "wbg" && d.datei_url);
  if (!wbgs.length) return;
  try {
    const [r, maschinen] = await Promise.all([
      alt.db.from("jobs").select("*").in("wbg_url", wbgs.map((d) => d.datei_url)),
      alt.ladeMaschinen(true, true).catch(() => []),
    ]);
    if (r.error) return;
    const mName = {};
    maschinen.forEach((m) => { mName[m.id] = m.machine_number || m.name; });
    wbgs.forEach((d) => {
      d.auftraege = (r.data || []).filter((j) => j.wbg_url === d.datei_url)
        .map((j) => Object.assign({}, j, { maschineName: mName[j.machine_id] || "" }));
    });
  } catch (f) { /* dann eben ohne Auftrag */ }
}

// Bei welcher Maschine ein Dokument gelandet ist (Wunsch Patrick
// 29. Oktober 2026: „in den Dokumenten auch wissen, bei welcher Maschine
// er zugeordnet wurde“). WBG: die Maschine ihres Auftrags (kommt aus
// wbgAuftraegeHolen). Einrichtblatt: es gilt für einen Maschinentyp,
// also der Typ. Zeichnung: hängt an der HOCO Nr., darum die Maschinen
// der noch offenen Aufträge dieser Nummer. Fehlt etwas, bleibt es leer.
async function maschinenZuordnen(doks) {
  try {
    const mitTyp = doks.filter((d) => d.type_id);
    const zng = doks.filter((d) => d.art === "zeichnung" && d.hoco_nr);
    const [typen, maschinen, jobs] = await Promise.all([
      mitTyp.length ? alt.ladeTypen().catch(() => []) : [],
      zng.length ? alt.ladeMaschinen(true, true).catch(() => []) : [],
      zng.length ? alt.db.from("jobs").select("job_number, machine_id, ended_at, planned_from")
        .in("job_number", [...new Set(zng.map((d) => d.hoco_nr))]).is("ended_at", null)
        .then((r) => r.data || [], () => []) : [],
    ]);
    const tName = {};
    typen.forEach((t) => { tName[t.id] = t.name; });
    mitTyp.forEach((d) => { if (tName[d.type_id]) d.typName = tName[d.type_id]; });
    const mName = {};
    maschinen.forEach((m) => { mName[m.id] = m.machine_number || m.name; });
    zng.forEach((d) => {
      d.maschinen = [...new Set(jobs.filter((j) => j.job_number === d.hoco_nr && !j.ended_at && mName[j.machine_id])
        .map((j) => mName[j.machine_id]))];
    });
  } catch (f) { /* dann eben ohne Maschine */ }
}

function MaschineSpalte({ d }) {
  let text = "", klein = "";
  if (d.art === "wbg" && d.auftraege) {
    text = [...new Set(d.auftraege.map((j) => j.maschineName).filter(Boolean))].join(", ");
    if (!text) klein = "keine";
  } else if (d.typName) {
    text = d.typName; klein = "Maschinentyp";
  } else if (d.art === "zeichnung" && d.maschinen) {
    text = d.maschinen.join(", ");
    klein = text ? "offene Aufträge" : "kein offener Auftrag";
  }
  if (!text && !klein) return null;
  return <span data-dokmaschine="">{text ? <b>{text}</b> : null}
    {klein ? <div className="klein gedaempft">{klein}</div> : null}</span>;
}

const ZUSTAND_TEXT = { geplant: "geplant", ruesten: "Rüsten", laeuft: "läuft", fertig: "fertig" };

function datumLang(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? m[3] + "." + m[2] + "." + m[1] : "";
}

// Wie auf der Startseite: das Auftragsfenster nimmt die Maschinen aus prod.maschinen
async function auftragOeffnen(j) {
  if (!(alt.prod.maschinen || []).length) {
    try { alt.prod.maschinen = await alt.ladeMaschinen(false, true); } catch { /* Fenster geht trotzdem auf */ }
  }
  const { maschineName, ...auftrag } = j;
  alt.planAuftragDialog(auftrag, {});
}

function GehoertZu({ d }) {
  if (d.art !== "wbg" || !d.auftraege) return d.hoco_nr || "";
  if (!d.auftraege.length) {
    return <>{d.hoco_nr || ""}<div className="klein gedaempft" data-wbgziel="">an keinem Auftrag (mehr)</div></>;
  }
  return (
    <>{d.auftraege.map((j) => {
      const teile = [j.fa_nr ? "FA " + j.fa_nr : "", j.maschineName,
        j.planned_from ? "ab " + datumLang(j.planned_from) : "",
        j.ended_at ? "fertig" : (ZUSTAND_TEXT[j.plan_status] || "")].filter(Boolean);
      return (
        <div key={j.id} data-wbgziel={j.id}>
          <button className="linkknopf" title="Auftrag öffnen" onClick={() => auftragOeffnen(j)}>
            Auftrag {j.job_number || d.hoco_nr || ""}</button>
          <div className="klein gedaempft">{teile.join(" · ")}</div>
        </div>);
    })}</>
  );
}

// erstellt_am ist ein Zeitstempel; kurzDatum las daraus „NaN.NaN.“.
// Mit Jahr, weil die Suche auch Älteres findet, und mit Uhrzeit
// (Wunsch Patrick 14. Oktober 2026: „will Uhrzeit bei hochgeladenen Docs sehen“).
function abgelegtAm(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear()
    + " " + p(d.getHours()) + ":" + p(d.getMinutes());
}

function Letzte({ stand, hochladen }) {
  const [suche, setSuche] = useState("");
  const sucheRuhig = useVerzoegert(suche.trim(), 300);
  const { daten: geladen, fehler, neu } = useDaten(() => letzteLaden(sucheRuhig), [stand, sucheRuhig]);
  // Dasselbe nochmals im Gerät, damit beim Tippen nichts Unpassendes
  // stehen bleibt, bis die Datenbank geantwortet hat
  const liste = geladen && (sucheRuhig
    ? geladen.filter((d) => suche.trim().split(/\s+/).every((w) =>
      passt(w, [d.dateiname, d.titel, d.hoco_nr, d.art, artVon(d.art).name])))
    : geladen);
  const loeschen = async (id) => {
    const ok = await alt.nachfragen({ titel: "Dokument löschen", text: "Soll dieses Dokument gelöscht werden?",
      bestaetigen: "Löschen", gefahr: true });
    if (!ok) return;
    try { await alt.dokLoeschen(id); alt.meldung("Gelöscht."); neu(); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  let inhalt;
  if (fehler && !liste) inhalt = <p className="hinweis">Dafür fehlt noch dokumente.sql in der Datenbank.</p>;
  else if (!liste) inhalt = <div className="laedt">Wird geladen …</div>;
  else if (!liste.length) inhalt = <p className="es-leer">{sucheRuhig ? "Nichts gefunden." : "Noch nichts abgelegt."}</p>;
  else {
    inhalt = (
      <table className="tabelle">
        <thead><tr><th>Art</th><th>Datei</th><th>Gehört zu</th><th>Maschine</th><th>Abgelegt</th><th /></tr></thead>
        <tbody>{liste.map((d) => (
          <tr key={d.id}>
            <td>{artVon(d.art).zeichen} {artVon(d.art).name}</td>
            <td>{d.dateiname || d.titel || ""}</td>
            <td><GehoertZu d={d} /></td>
            <td><MaschineSpalte d={d} /></td>
            <td className="klein nowrap">{abgelegtAm(d.erstellt_am)}</td>
            <td className="rechts nowrap">
              <button className="linkknopf" data-dokauf={d.datei_url}
                onClick={() => alt.betrachter(d.datei_url, "Dokument", true)}>Ansehen</button>{" "}
              <button className="linkknopf linkknopf--gefahr" data-dokweg={d.id} onClick={() => loeschen(d.id)}>Löschen</button>
            </td>
          </tr>
        ))}</tbody>
      </table>
    );
  }
  return (
    <Gruppe titel="Zuletzt abgelegt"
      text={sucheRuhig ? (liste && liste.length >= LETZTE_TREFFER ? "Die neuesten " + LETZTE_TREFFER + " Treffer." : "Treffer aus allen abgelegten Dokumenten.")
        : "Die letzten " + LETZTE_ANZAHL + " Dokumente. Die Suche findet alle."}
      aktionen={<>
        {/* Nur ansehen, ohne hochzuladen: etwa ein Einrichtblatt als
            Excel vom Stick oder aus dem Mail */}
        <label className="knopf knopf--klein" id="dok-ansehen">Datei ansehen
          <input type="file" hidden data-ablegen="direkt" accept={"application/pdf,image/*,.xlsx,.xlsm,.xls"}
            onChange={(e) => { const d = e.target.files && e.target.files[0]; e.target.value = ""; alt.dateiAnsehen(d); }} /></label>{" "}
        <button className="knopf knopf--klein" id="dok-neu" data-ablegen="" onClick={hochladen}>Dateien hochladen</button>
      </>}>
      <Suchfeld id="dok-letzte-suche" wert={suche} setzen={setSuche} platzhalter="Datei, HOCO Nr. oder Art suchen" />
      <div id="dok-letzte">{inhalt}</div>
    </Gruppe>
  );
}
