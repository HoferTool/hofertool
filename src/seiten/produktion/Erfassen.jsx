// =================================================================
//  PRODUKTION · Erfassen
//  Zählerstände je Maschine, als Tag (Karten) oder Woche (Tabelle).
//  Datum, Tag/Woche, Park und Typ ändern nur den Ausschnitt, ohne
//  Parks und Maschinen neu zu laden. Nach jeder gespeicherten Zahl
//  werden nur die Zahlen neu geholt; Bildlauf und Fokus bleiben.
// =================================================================
import { useReducer } from "react";
import { standTagWaehlen, standTagHinweis } from "../../daten/stueckzahl.js";
import { alt, useDaten } from "../../bruecke.jsx";
import { dokZeigen } from "../../teile/DokAbruf.jsx";
import { auftragswechselLaden, wechselText } from "../../daten/auftragswechsel.js";

// Statt einer Suche filtern Knöpfe nach Maschinentyp (Wunsch 3. Oktober
// 2026): Am Tablet tippt man lieber einen Knopf, als zu schreiben.
// "ohne" steht für Maschinen, denen noch kein Typ zugeordnet ist.
const OHNE = "ohne";
const typVon = (m) => m.type_id || OHNE;

// Die Typen, die im gewählten Park vorkommen, in der Reihenfolge der
// Typenliste (alphabetisch), "Ohne Typ" am Schluss
function typenImPark(prod, imPark) {
  const da = new Set(imPark.map(typVon));
  const liste = (prod.typen || []).filter((t) => da.has(t.id)).map((t) => [t.id, t.name]);
  if (da.has(OHNE)) liste.push([OHNE, "Ohne Typ"]);
  // Typen, die die Liste (noch) nicht kennt, nicht verschlucken
  for (const id of da) if (!liste.some(([w]) => w === id)) liste.push([id, "Typ"]);
  return liste;
}

export default function Erfassen({ geladen, neuLaden, behaelter, zuMaschinen }) {
  const prod = alt.prod;
  const [, zeichnen] = useReducer((x) => x + 1, 0);

  if (!prod.parks.length) {
    return (
      <div className="karte karte--hinweis"><h2>Noch keine Maschinen</h2>
        <p>Lege zuerst einen Maschinenpark und Maschinen an.</p>
        {alt.darfSchreiben() &&
          <button className="knopf knopf--haupt" id="zu-maschinen" onClick={zuMaschinen}>Maschinen einrichten</button>}
      </div>
    );
  }
  // Eigener Maschinentyp (Einstellungen → Nutzer, seit 1.445.0): einmal je
  // Laden der App Park und Typ vorwählen (Wunsch Patrick 7. November 2026:
  // „bei Prod gleich ausgewählt“). Danach bleibt, was man selbst wählt.
  if (!prod.typVorgewaehlt) {
    prod.typVorgewaehlt = true;
    const meine = alt.meineTypen();
    const m = meine.length && prod.maschinen.find((x) => meine.includes(x.type_id)
      && prod.parks.some((p) => p.id === x.park_id));
    if (m) {
      prod.parkId = m.park_id;
      // Mehrere eigene Typen im selben Park: dann „Alle“, sonst genau der eine
      const imPark = meine.filter((t) => prod.maschinen.some((x) => x.park_id === m.park_id && x.type_id === t));
      prod.typFilter = imPark.length === 1 ? imPark[0] : null;
    }
  }
  if (!prod.parkId || !prod.parks.some((p) => p.id === prod.parkId)) prod.parkId = prod.parks[0].id;

  const imPark = prod.maschinen.filter((m) => m.park_id === prod.parkId);
  const typen = typenImPark(prod, imPark);
  // Ein gewählter Typ, den es in diesem Park nicht gibt, gilt als „Alle“
  const typ = typen.some(([w]) => w === prod.typFilter) ? prod.typFilter : null;
  const maschinen = typ ? imPark.filter((m) => typVon(m) === typ) : imPark;
  const istWoche = prod.modus === "woche";
  // Die Woche zeigt immer Montag bis Freitag; der Schalter „Samstag und Sonntag
  // zeigen“ ist weg (Wunsch Patrick, 7. Oktober 2026).
  const tageProWoche = 5;
  const von = istWoche ? alt.wochenStart(prod.tag) : prod.tag;
  const bis = istWoche ? alt.plusTage(von, tageProWoche - 1) : prod.tag;
  const setzen = (aenderung) => { Object.assign(prod, aenderung); zeichnen(); };

  const parkwahl = prod.parks.length >= 2 && (
    <div className="parkwahl">
      {prod.parks.map((p) => (
        <button key={p.id} className={"parkwahl__knopf" + (p.id === prod.parkId ? " aktiv" : "")}
          data-park={p.id} onClick={() => setzen({ parkId: p.id })}>{p.name}</button>
      ))}
    </div>
  );
  // Erst ab zwei Typen im Park gibt es etwas zu filtern
  const typwahl = typen.length >= 2 && (
    <div className="typwahl" id="typwahl" role="group" aria-label="Nach Maschinentyp filtern">
      <button className={"typwahl__knopf" + (!typ ? " aktiv" : "")} data-typfilter=""
        aria-pressed={!typ} onClick={() => setzen({ typFilter: null })}>Alle
        <span className="typwahl__zahl">{imPark.length}</span></button>
      {typen.map(([w, name]) => (
        <button key={w} className={"typwahl__knopf" + (typ === w ? " aktiv" : "")} data-typfilter={w}
          aria-pressed={typ === w} onClick={() => setzen({ typFilter: w })}>{name}
          <span className="typwahl__zahl">{imPark.filter((m) => typVon(m) === w).length}</span></button>
      ))}
    </div>
  );
  const leer = (
    <div className="karte karte--hinweis"><p>In diesem Maschinenpark ist noch keine Maschine angelegt.</p></div>
  );

  // Ohne Maschine nur Park und Hinweis
  if (!maschinen.length) return <>{parkwahl}{leer}</>;

  return (
    <>
      {parkwahl}
      <div className="steuerung">
        <button className="knopf knopf--klein" id="zurueck"
          onClick={() => setzen({ tag: alt.plusTage(prod.tag, istWoche ? -7 : -1) })}>‹</button>
        <div className="steuerung__mitte">
          <div className="steuerung__titel" id="zeitraum">{istWoche
            ? "Woche " + alt.kurzDatum(von) + " – " + alt.kurzDatum(bis)
            : alt.wochentagName(prod.tag) + ", " + alt.kurzDatum(prod.tag) + alt.ausIso(prod.tag).getFullYear()}</div>
          <button className="linkknopf" id="heute"
            onClick={() => setzen({ tag: alt.isoDatum(new Date()) })}>Heute</button>
        </div>
        <button className="knopf knopf--klein" id="vor"
          onClick={() => setzen({ tag: alt.plusTage(prod.tag, istWoche ? 7 : 1) })}>›</button>
      </div>
      <div className="erfassen-leiste">
      <div className="moduswahl">
        <button className={"moduswahl__knopf" + (!istWoche ? " aktiv" : "")} data-modus="tag"
          onClick={() => setzen({ modus: "tag" })}>Tag</button>
        <button className={"moduswahl__knopf" + (istWoche ? " aktiv" : "")} data-modus="woche"
          onClick={() => setzen({ modus: "woche" })}>Woche</button>
      </div>
      {typwahl}
      </div>
      <div id="raster">
        <Raster maschinen={maschinen} von={von} bis={bis} istWoche={istWoche}
          tageProWoche={tageProWoche} geladen={geladen} neuLaden={neuLaden} behaelter={behaelter} />
      </div>
    </>
  );
}

function Raster({ maschinen, von, bis, istWoche, tageProWoche, geladen, neuLaden, behaelter }) {
  const prod = alt.prod;
  const ids = maschinen.map((m) => m.id);
  const { daten: staende, fehler, neu } = useDaten(
    // Die Auftragswechsel sind Beiwerk: fehlen sie, gehen die Zahlen vor
    () => Promise.all([alt.ladeZaehlerstaende(von, bis, ids),
      auftragswechselLaden(ids, von, bis).catch(() => ({}))])
      .then(async ([st, wechsel]) => ({ ...st, wechsel, nummern: await nummernLaden(st, von, bis) })),
    [von, bis, ids.join(","), geladen]);

  if (fehler && !staende) {
    return <div className="karte karte--fehler"><p>{alt.fehlertext(fehler)}</p></div>;
  }
  if (!staende) return <div className="laedt">Zahlen werden geladen …</div>;

  const aktionen = auftragsAktionen(neuLaden);
  // Tagesleistung über alle Aufträge des Tages (Kalendertag 00:00 bis
  // 00:00, so wie record_date gespeichert wird)
  const leistung = (mid, datum) => {
    const k = mid + "|" + datum;
    if (staende.tagSumme && k in staende.tagSumme) return staende.tagSumme[k];
    const e = staende.proSchluessel[k];
    return e && Number.isFinite(e.leistung) ? e.leistung : null;
  };
  const wechsel = (mid, datum) => (staende.wechsel && staende.wechsel[mid + "|" + datum]) || [];
  // Je Tag ein Feld je Auftrag: am Wechseltag oben der alte, unten der
  // neue (Wunsch Patrick 21. Oktober 2026). Externe behalten vorerst
  // das eine Feld, bis Patrick entschieden hat.
  const jeAuftrag = !alt.istExtern();
  const feld = (m, datum, mitLeistung) => {
    const felder = jeAuftrag ? feldAuftraege(m, datum, staende, wechsel(m.id, datum)) : null;
    // Vor dem Start des laufenden Auftrags und ohne Zahl: kein Feld
    if (felder && !felder.length) return <><div className="kein-feld">–</div>{mitLeistung(null)}</>;
    if (!felder || felder.length < 2) {
      const f = felder && felder[0];
      return <>
        <StandFeld maschine={m} datum={datum} staende={staende} neu={neu}
          auftragId={f ? f.id : undefined} istAlt={f ? f.alt : false} bisher={f ? f.bisher : null} />
        {mitLeistung(f ? f.leistung : leistung(m.id, datum))}
      </>;
    }
    return (
      <div className="stand-doppel" data-doppel={m.id}>
        {felder.map((f) => (
          <div key={f.id} className={"stand-doppel__teil" + (f.alt ? " stand-doppel__teil--alt" : "")}>
            <span className="stand-doppel__nr">{f.alt ? "alt " : "neu "}{f.nr}</span>
            <StandFeld maschine={m} datum={datum} staende={staende} neu={neu}
              auftragId={f.id} istAlt={f.alt} bisher={f.bisher} />
            {mitLeistung(f.leistung)}
          </div>
        ))}
      </div>
    );
  };

  // Tag: je Maschine eine Karte im Stil der Woche. Oben Zustand, Nummer
  // und Balken, in der Mitte gross das Feld für den Zählerstand mit der
  // Tagesleistung, unten die Knöpfe.
  if (!istWoche) {
    return (
      <div className="mkarten mkarten--tag">
        {maschinen.map((m) => {
          const j = prod.auftraege[m.id];
          const w = wechsel(m.id, prod.tag);
          const eingabe = (
            <div className="mk-eingabe">
              <div className="mkarte__label">Zählerstand<span>gesamt seit Auftragsbeginn</span></div>
              <div className="mk-feld">
                {feld(m, prod.tag, (x) => (
                  <span className="zelle__leistung">
                    {x !== null && x !== undefined
                      ? leistungText(x) + (prod.tag === alt.isoDatum(new Date()) ? " heute" : " am Tag") : ""}</span>
                ))}
              </div>
              {w.map((x) => (
                <div key={x.zeit} className="mk-wechsel" data-wechsel={m.id}>
                  <b>⇄ Auftragswechsel</b> <span>{x.uhr}</span>{" "}
                  {x.vorher ? <><span>{x.vorher}</span> → </> : "neu "}<span>{x.neu}</span></div>
              ))}
            </div>
          );
          return (
            <div className="mkarte mkarte--tag" key={m.id} data-msuche={m.id}>
              <AuftragsBlock maschine={m} aktionen={aktionen} mitte={eingabe}
                stand={j ? aktuellerStand(m.id, staende) : null} letzter={letzterEintrag(m.id, staende)} />
            </div>
          );
        })}
      </div>
    );
  }

  const tage = [];
  for (let i = 0; i < tageProWoche; i++) tage.push(alt.plusTage(von, i));
  const heute = alt.isoDatum(new Date());

  return (
    <>
      <div className="karte karte--raster"><div className="rasterrolle">
        <table className="raster raster--woche">
          <thead><tr><th className="fest">Maschine und Auftrag</th>
            {tage.map((t, i) => (
              <th key={t} className={t === heute ? "heute" : ""}>{alt.WT_KURZ[i]}
                <span className="th__datum">{alt.kurzDatum(t)}</span></th>
            ))}
            <th className="aw-summe">Woche<span className="th__datum">Stück</span></th>
          </tr></thead>
          <tbody>
            {maschinen.map((m) => {
              const j = prod.auftraege[m.id];
              // Die Woche zählt nur den Auftrag, der jetzt an der Maschine
              // ist: Kam er am Mittwoch, zählen Mittwoch bis Freitag
              // (Wunsch Patrick 21. Oktober 2026). Ohne Auftrag der, der
              // in dieser Woche zuletzt Zahlen hatte.
              let summe = 0, erfasst = false;
              const sj = jeAuftrag ? summenAuftrag(m.id, j, tage, staende) : null;
              tage.forEach((t) => {
                let l;
                if (!jeAuftrag) l = leistung(m.id, t);
                else {
                  const e = sj ? staende.proSchluessel[m.id + "|" + t + "|" + sj] : null;
                  l = e && Number.isFinite(e.leistung) ? e.leistung : null;
                }
                if (l !== null) { summe += l; erfasst = true; }
              });
              return (
                <tr key={m.id}>
                  <th className="fest fest--voll fest--woche" data-msuche={m.id}>
                    <AuftragsBlock maschine={m} aktionen={aktionen}
                      stand={j ? aktuellerStand(m.id, staende) : null} letzter={letzterEintrag(m.id, staende)} />
                  </th>
                  {tage.map((t) => {
                    const w = wechsel(m.id, t);
                    // Tage eines früheren Auftrags stehen blass da: Sie
                    // zählen nicht zur Woche
                    const fremd = jeAuftrag && sj && !staende.proSchluessel[m.id + "|" + t + "|" + sj]
                      && (staende.proSchluessel[m.id + "|" + t] || {}).job_id
                      && staende.proSchluessel[m.id + "|" + t].job_id !== sj;
                    return (
                      <td key={t} className={(t === heute ? "heute" : "") + (fremd ? " zelle--fremd" : "")}>
                        {/* Die Zeile darunter steht immer da, auch leer, damit
                            alle Felder einer Reihe auf gleicher Höhe bleiben */}
                        {feld(m, t, (x) => (
                          <span className="zelle__leistung">
                            {x !== null && x !== undefined ? leistungText(x) : ""}</span>
                        ))}
                        {w.length > 0 &&
                          <span className="zelle__wechsel" data-wechsel={m.id}
                            title={"Auftragswechsel " + w.map(wechselText).join(", ")}>
                            ⇄ {w.map((x) => x.uhr).join(", ")}</span>}
                      </td>
                    );
                  })}
                  <td className="aw-summe">{erfasst
                    ? <b>{leistungText(summe)}</b> : <span className="kein-feld">–</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div></div>
      <p className="hinweis">Die grosse Zahl ist der Zählerstand seit Auftragsbeginn.
        {" "}Darunter steht die daraus errechnete Tagesleistung, ganz rechts die Summe der Woche
        {" "}für den Auftrag, der jetzt an der Maschine ist. Blasse Tage gehören zu einem früheren Auftrag.
        {" "}Am Tag eines Wechsels steht oben der alte und unten der neue Auftrag.
        {" "}Links stehen Stand und Ziel des laufenden Auftrags.
        {" "}Ein Tag zählt von 00:00 bis 00:00. ⇄ zeigt einen Auftragswechsel an diesem Tag.</p>
    </>
  );
}

function leistungText(n) {
  return (n > 0 ? "+" : "") + alt.zahlText(n);
}

// HOCO Nr. der Aufträge, die im Zeitraum Zahlen haben, aber nicht mehr
// an der Maschine sind; für die Anschrift „alt …“ am Wechseltag
async function nummernLaden(st, von, bis) {
  const ids = new Set();
  Object.values(st.proMaschine || {}).forEach((l) => l.forEach((z) => {
    if (z.job_id && z.record_date >= von && z.record_date <= bis) ids.add(z.job_id);
  }));
  Object.values(alt.prod.auftraege || {}).forEach((j) => ids.delete(j.id));
  if (!ids.size) return {};
  try {
    const { data } = await alt.db.from("jobs").select("id, job_number").in("id", [...ids]);
    const raus = {};
    (data || []).forEach((j) => { raus[j.id] = j.job_number; });
    return raus;
  } catch (f) { return {}; }
}

// Welche Aufträge an diesem Tag ein Feld bekommen: jeder mit einer Zahl
// an dem Tag, der alte vom Wechsel an dem Tag (auch noch ohne Zahl,
// damit man seinen letzten Stand nachtragen kann) und der laufende ab
// seinem Start. Alte oben, der laufende zuletzt.
function feldAuftraege(m, datum, staende, wechsel) {
  const j = alt.prod.auftraege[m.id];
  const laeuft = j && j.plan_status === "laeuft" ? j : null;
  const liste = (staende.proMaschine && staende.proMaschine[m.id]) || [];
  const reihe = [];
  const dazu = (id) => { if (id && !reihe.includes(id)) reihe.push(id); };
  liste.filter((z) => z.record_date === datum)
    .sort((a, b) => String(a.updated_at || "").localeCompare(String(b.updated_at || "")))
    .forEach((z) => dazu(z.job_id));
  wechsel.forEach((w) => dazu(w.vorherId));
  const start = laeuft && laeuft.started_at ? alt.isoDatum(new Date(laeuft.started_at)) : null;
  if (laeuft && (!start || datum >= start)) dazu(laeuft.id);
  // Der laufende Auftrag steht immer unten
  if (laeuft && reihe.includes(laeuft.id)) { reihe.splice(reihe.indexOf(laeuft.id), 1); reihe.push(laeuft.id); }

  return reihe.map((id) => {
    const e = staende.proSchluessel[m.id + "|" + datum + "|" + id];
    // Ohne Zahl an dem Tag steht der letzte Stand davor als Hinweis im Feld
    let bisher = null;
    if (!e) {
      for (let i = liste.length - 1; i >= 0; i--) {
        if (liste[i].job_id === id && liste[i].record_date < datum) { bisher = liste[i].quantity; break; }
      }
    }
    const w = wechsel.find((x) => x.vorherId === id);
    return {
      id, alt: !laeuft || id !== laeuft.id, eintrag: e || null, bisher,
      leistung: e && Number.isFinite(e.leistung) ? e.leistung : null,
      nr: (laeuft && id === laeuft.id ? laeuft.job_number : null)
        || (w && w.vorher) || (staende.nummern && staende.nummern[id]) || "",
    };
  });
}

// Der Auftrag, dessen Stück die Woche zählt: der an der Maschine, sonst
// der mit der jüngsten Zahl in dieser Woche
function summenAuftrag(mid, j, tage, staende) {
  if (j) return j.id;
  for (let i = tage.length - 1; i >= 0; i--) {
    const e = staende.proSchluessel[mid + "|" + tage[i]];
    if (e) return e.job_id;
  }
  return null;
}

// Letzter erfasster Eintrag des laufenden Auftrags (oder null)
function letzterEintrag(maschineId, staende) {
  const j = alt.prod.auftraege[maschineId];
  if (!j) return null;
  const liste = (staende.proMaschine && staende.proMaschine[maschineId]) || [];
  for (let i = liste.length - 1; i >= 0; i--) {
    if (liste[i].job_id === j.id) return liste[i];
  }
  return null;
}

// Letzter erfasster Zählerstand des laufenden Auftrags
function aktuellerStand(maschineId, staende) {
  const e = letzterEintrag(maschineId, staende);
  return e ? e.quantity : 0;
}

// ---------- Ein Eingabefeld für den Zählerstand ----------

function StandFeld({ maschine, datum, staende, neu, auftragId: fuer, istAlt, bisher }) {
  const j = alt.prod.auftraege[maschine.id];
  // Mit fuer gehört das Feld genau einem Auftrag (zwei Felder am
  // Wechseltag); ohne gilt wie bisher der Eintrag des Tages
  const eintrag = fuer
    ? staende.proSchluessel[maschine.id + "|" + datum + "|" + fuer]
    : staende.proSchluessel[maschine.id + "|" + datum];
  if (fuer && istAlt) return <AltFeld maschine={maschine} datum={datum} eintrag={eintrag}
    auftragId={fuer} bisher={bisher} neu={neu} staende={staende} />;
  // Zahlen erfassen geht nur, solange der Auftrag wirklich läuft —
  // nicht schon bei Geplant oder Rüsten. Ohne laufenden
  // Auftrag lässt sich nur ein vorhandener Eintrag aus der
  // Vergangenheit noch korrigieren.
  const laeuftJetzt = j && j.plan_status === "laeuft";
  const istVergangenheit = datum < alt.isoDatum(new Date());
  if (!laeuftJetzt && !(istVergangenheit && eintrag)) return <div className="kein-feld">–</div>;

  const auftragId = fuer || (laeuftJetzt ? j.id : eintrag.job_id);
  const wert = eintrag ? String(eintrag.quantity) : "";

  const speichern = async (e) => {
    const el = e.target;
    const roh = el.value.trim();
    if (roh === "") return;
    const stand = Math.max(0, Math.round(Number(roh)));
    if (!Number.isFinite(stand)) { alt.meldung("Bitte eine Zahl eingeben.", "warn"); return; }
    if (eintrag && eintrag.quantity === stand) return;

    // Erste Zahl heute: Frage „Wurde heute schon produziert?“. Bei
    // Nein geht der Stand auf den letzten Arbeitstag (Wunsch 8. Oktober 2026).
    const tag = await standTagWaehlen(laeuftJetzt ? j : { id: auftragId }, datum);
    if (!tag) { el.value = wert; return; }
    el.classList.add("menge--speichert");
    // Der frühere Wert genau dieses Auftrags an diesem Tag, vor dem
    // Speichern gelesen, damit ihn das Speichern nicht schon überschreibt
    const frueher = tag === datum ? eintrag : staende.proSchluessel[maschine.id + "|" + tag + "|" + auftragId];
    const vorherWert = frueher && frueher.job_id === auftragId ? frueher.quantity : null;
    try {
      await alt.speichereStand(maschine.id, tag, stand, auftragId);
      alt.merkeSchritt("Zählerstand vom " + alt.kurzDatum(tag), vorherWert === null
        ? alt.rueckWeg("production_records", { machine_id: maschine.id, record_date: tag, job_id: auftragId })
        : alt.rueckStand(maschine.id, tag, vorherWert, auftragId));
      if (tag !== datum) {
        // Das Feld von heute bleibt leer, die Zahl steht beim Vortag
        el.value = wert;
        alt.meldung("Stückzahl eingetragen." + standTagHinweis(tag));
      }
      el.classList.remove("menge--speichert");
      el.classList.add("menge--gespeichert");
      setTimeout(() => el.classList.remove("menge--gespeichert"), 900);
      // Nur die Zahlen neu holen, damit die Tagesleistungen stimmen
      neu();
    } catch (f) {
      el.classList.remove("menge--speichert");
      el.classList.add("menge--fehler");
      el.value = wert;
      alt.meldung(alt.fehlertext(f), "fehler");
    }
  };

  // Ungesteuertes Feld: Was man tippt, bleibt stehen, bis man das Feld
  // verlässt. Ändert sich der gespeicherte Wert, kommt ein frisches
  // Feld (key), damit nicht der alte Text stehen bleibt.
  return (
    <input key={wert} className="menge" type="number" inputMode="numeric" min="0" step="1"
      aria-label={"Stückzahl " + (maschine.name || "") + " " + alt.kurzDatum(datum)}
      data-maschine={maschine.id} data-datum={datum} data-auftrag={auftragId}
      // Externe dürfen sonst nichts ändern, aber ihre Stückzahlen melden
      disabled={!(alt.darfSchreiben() || alt.istExtern())}
      defaultValue={wert}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } }}
      onChange={() => {}}
      onBlur={speichern} />
  );
}

// Feld eines Auftrags, der nicht mehr läuft: korrigiert seine Zahl an
// dem Tag oder trägt am Wechseltag seinen letzten Stand nach. Ohne
// Frage „Wurde heute schon produziert?“: Der Tag steht ja fest.
function AltFeld({ maschine, datum, eintrag, auftragId, bisher, neu }) {
  const wert = eintrag ? String(eintrag.quantity) : "";
  const speichern = async (e) => {
    const el = e.target;
    const roh = el.value.trim();
    if (roh === "") return;
    const stand = Math.max(0, Math.round(Number(roh)));
    if (!Number.isFinite(stand)) { alt.meldung("Bitte eine Zahl eingeben.", "warn"); return; }
    if (eintrag && eintrag.quantity === stand) return;
    el.classList.add("menge--speichert");
    const vorher = eintrag ? eintrag.quantity : null;
    try {
      await alt.speichereStand(maschine.id, datum, stand, auftragId);
      alt.merkeSchritt("Zählerstand vom " + alt.kurzDatum(datum), vorher === null
        ? alt.rueckWeg("production_records", { machine_id: maschine.id, record_date: datum, job_id: auftragId })
        : alt.rueckStand(maschine.id, datum, vorher, auftragId));
      el.classList.remove("menge--speichert");
      el.classList.add("menge--gespeichert");
      setTimeout(() => el.classList.remove("menge--gespeichert"), 900);
      neu();
    } catch (f) {
      el.classList.remove("menge--speichert");
      el.classList.add("menge--fehler");
      el.value = wert;
      alt.meldung(alt.fehlertext(f), "fehler");
    }
  };
  return (
    <input key={wert} className="menge menge--alt" type="number" inputMode="numeric" min="0" step="1"
      aria-label={"Stückzahl alter Auftrag " + (maschine.name || "") + " " + alt.kurzDatum(datum)}
      data-maschine={maschine.id} data-datum={datum} data-auftrag={auftragId}
      disabled={!(alt.darfSchreiben() || alt.istExtern())}
      placeholder={bisher !== null && bisher !== undefined ? "bisher " + alt.zahlText(bisher) : ""}
      defaultValue={wert}
      onFocus={(e) => e.target.select()}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } }}
      onChange={() => {}}
      onBlur={speichern} />
  );
}

// ---------- Maschine ohne laufenden Auftrag ----------

function AuftragFehlt({ maschine, aktionen }) {
  return (
    <div className="auftrag auftrag--leer">
      <span className="auftrag__nr auftrag__nr--frei">Maschine frei</span>
      {/* Nach dem Beenden rückt nichts mehr von selbst nach (seit 1.1074.0,
          Patrick 4. Dezember 2026): erst dieser Knopf setzt den nächsten auf Rüsten */}
      {alt.darfSchreiben() && <span className="auftrag__frei">
        <button className="aw-knopf" data-auftrag-richten={maschine.id}
          onClick={() => aktionen.richten(maschine)}>Nächster Auftrag richten</button>
        <button className="linkknopf" data-auftrag-start={maschine.id}
          onClick={() => aktionen.starten(maschine)}>Auftrag wählen</button></span>}
    </div>
  );
}

// ---------- Alles zum Auftrag in einem Block (Woche und Tag) ----------

// Oben Maschine und Zustand, darunter gross die Nummer, ein Balken für
// Stand und Ziel und die Knöpfe in einer Reihe. Die Tagesansicht setzt
// ihr Eingabefeld als „mitte“ vor die Knöpfe.
function AuftragsBlock({ maschine, aktionen, stand, mitte, letzter }) {
  const j = alt.prod.auftraege[maschine.id];
  const schreiben = alt.darfSchreiben();
  const kopf = (
    <span className="aw-name">{maschine.name}
      {maschine.machine_number && <> <span className="aw-mnr">{maschine.machine_number}</span></>}
    </span>
  );
  if (!j) {
    return (
      <>
        <div className="aw-kopf">{kopf}</div>
        <div className="fest__zeile"><AuftragFehlt maschine={maschine} aktionen={aktionen} /></div>
        {mitte}
      </>
    );
  }

  const schl = alt.PLANSTATUS[j.plan_status] ? j.plan_status : "geplant";
  const zustand = alt.PLANSTATUS[schl];
  const ziel = Number(j.target_quantity) || 0;
  const st = Number(stand) || 0;
  const anteil = ziel ? Math.round(st / ziel * 100) : 0;

  return (
    <>
      <div className="aw-kopf">{kopf}
        {/* Den Zustand darf jeder ändern, auch ohne Schreibrecht */}
        <span className="aw-kopf__rechts">
          <button className={"auftrag__status aw-status aw-status--" + schl} data-auftrag-status={j.id}
            title="Zustand ändern" onClick={() => aktionen.zustand(j)}>{zustand.zeichen} {zustand.name}</button>
          {/* Beenden steht direkt neben dem Zustand (Wunsch Patrick
              12. Oktober 2026), mit denselben Fragen wie überall:
              letzte Stückzahl, Stückzeit; danach ist die Maschine frei */}
          {/* Auch Externe beenden ihre Aufträge (Wunsch Patrick 5. November 2026) */}
          {(schreiben || alt.istExtern()) &&
            <button className="aw-knopf aw-knopf--ende" data-auftrag-ende={j.id} data-maschine={maschine.id}
              onClick={() => aktionen.beenden(j)}>Beenden</button>}
        </span>
      </div>
      <div className="aw-nr">{j.job_number}</div>
      {ziel ? <>
        <div className={"aw-fortschritt aw-fortschritt--" + schl + (anteil >= 100 ? " aw-fortschritt--voll" : "")}
          role="img" aria-label={"Stand " + alt.zahlText(st) + " von " + alt.zahlText(ziel) + " Stück"}>
          <i style={{ width: Math.min(100, anteil) + "%" }} />
        </div>
        <div className="aw-zahlen">
          <span><b>{alt.zahlText(st)}</b> von {alt.zahlText(ziel)} Stück</span>
          <span className="aw-prozent">{anteil} %</span>
        </div>
      </> : (
        <div className="aw-zahlen">
          <span>Stand <b>{alt.zahlText(st)}</b> Stück</span>
          <span>seit {alt.kurzDatum(alt.isoDatum(new Date(j.started_at)))}</span>
        </div>
      )}
      {/* Den letzten Eintrag löschen, etwa nach einem Tippfehler
          (Wunsch Patrick 13. Oktober 2026); wer Zahlen melden darf,
          auch Externe bei ihren Maschinen (Patrick 13. Oktober 2026) */}
      {letzter && (schreiben || alt.istExtern()) &&
        <button className="linkknopf aw-letzter-weg" data-letzter-weg={maschine.id}
          title={"Löscht " + alt.zahlText(letzter.quantity) + " Stück vom " + alt.kurzDatum(letzter.record_date)}
          onClick={() => aktionen.letztenLoeschen(j, maschine)}>
          Letzten Eintrag löschen ({alt.zahlText(letzter.quantity)} · {alt.kurzDatum(letzter.record_date)})</button>}
      {mitte}
      <div className="aw-knoepfe">
        {/* Die HOCO Nr. steht am Auftrag, damit öffnet sich das
            Einrichtblatt für diese Maschine direkt */}
        <button className="aw-knopf" data-blatt={j.id} data-maschine={maschine.id}
          onClick={() => aktionen.einrichtblatt(j, maschine)}>Einrichtblatt</button>
        {/* Zeichnung und WBG im selben Betrachter wie im Auftragsfenster
            und im Pad (Wunsch Patrick 12. Oktober 2026) */}
        <button className="aw-knopf" data-zeichnung={j.id} onClick={() => aktionen.dok("zeichnung", j)}>Zeichnung</button>
        <button className="aw-knopf" data-wbg={j.id} onClick={() => aktionen.dok("wbg", j)}>WBG</button>
        {schreiben &&
          <button className="aw-knopf" data-auftrag-menge={j.id} onClick={() => aktionen.menge(j)}>Menge</button>}
      </div>
    </>
  );
}

// Was die Knöpfe am Auftrag tun. Danach werden die Aufträge neu
// geladen (neuLaden), nicht die ganze Seite neu aufgebaut.
function auftragsAktionen(neuLaden) {
  const fertig = (text, r) => { alt.meldung(text + (r && r.hinweis ? " " + r.hinweis : "")); neuLaden(); };

  return {
    async einrichtblatt(j, m) {
      await alt.einrichtblattPdfOeffnen(j.job_number, m && m.type_id, j.job_number);
    },

    // Die Zeichnung kommt wie auf der Planwand vom Auftrag oder sonst
    // von der HOCO Nr.; ohne Datei steht „Keine … vorhanden“ da.
    async dok(art, j) {
      const istWbg = art === "wbg";
      const adresse = istWbg ? j.wbg_url : (j.drawing_url || await alt.zeichnungAnheften(j));
      dokZeigen({ art, titel: (istWbg ? "WBG " : "Zeichnung ") + (j.job_number || ""),
        adresse: adresse || null, hoco: j.job_number, auftragId: j.id, fa: j.fa_nr,
        neu: (a) => { if (istWbg) j.wbg_url = a; else j.drawing_url = a; } });
    },

    async zustand(j) {
      const P = alt.PLANSTATUS;
      const wahl = await alt.auswahlDialog("Zustand ändern — " + j.job_number,
        Object.keys(P).map((k) => ({ wert: k, text: P[k].zeichen + "  " + P[k].name })));
      if (!wahl || wahl === j.plan_status) return;
      try { fertig("Zustand geändert.", await alt.zustandSetzen(j, wahl)); }
      catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
    },

    // Nur was auf der Planwand für diese Maschine eingeplant ist, in
    // der geplanten Reihenfolge
    async starten(maschine) {
      let geplant = [];
      try {
        const { data, error } = await alt.zeitlimit(
          alt.db.from("jobs").select("*").eq("machine_id", maschine.id)
            .is("ended_at", null).not("planned_from", "is", null)
            .order("planned_from"), 10000, "Planung");
        if (error) throw error;
        geplant = (data || []).filter((j) => j.plan_status !== "fertig");
      } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); return; }

      if (!geplant.length) {
        await alt.nachfragen({ titel: "Nichts eingeplant",
          text: "Für " + maschine.name + " steht auf der Planwand kein Auftrag. "
              + "Aufträge werden dort angelegt und eingeplant.",
          bestaetigen: "Verstanden" });
        return;
      }
      const wahl = await alt.auswahlDialog("Auftrag auf " + maschine.name,
        geplant.map((j) => ({ wert: j.id, text: j.job_number + "   ab " + alt.kurzDatum(j.planned_from)
          + (j.target_quantity ? "  ·  " + alt.zahlText(j.target_quantity) + " Stück" : "") })));
      if (!wahl) return;
      const auftrag = geplant.find((j) => j.id === wahl);
      try { fertig("Auftrag " + auftrag.job_number + " gestartet.", await alt.zustandSetzen(auftrag, "laeuft")); }
      catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
    },

    async richten(maschine) {
      try { if (await alt.naechstenRichten(maschine)) neuLaden(); }
      catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
    },

    async menge(j) {
      const w = await alt.dialogFelder({ titel: "Fertigungsmenge", text: "Auftrag " + j.job_number,
        felder: [{ name: "menge", label: "Wie viele Stück", typ: "number",
                   wert: j.target_quantity === null || j.target_quantity === undefined ? "" : j.target_quantity }],
        bestaetigen: "Speichern" });
      if (!w) return;
      const { error } = await alt.db.from("jobs")
        .update({ target_quantity: w.menge === 0 && String(w.menge) === "0"
          ? 0 : (w.menge ? Math.max(0, Math.round(w.menge)) : null) })
        .eq("id", j.id);
      if (error) alt.meldung(alt.fehlertext(error), "fehler");
      else fertig("Gespeichert.");
    },

    // Der jüngste Eintrag dieses Auftrags, frisch aus der Datenbank,
    // damit auch einer ausserhalb des gezeigten Zeitraums zählt
    async letztenLoeschen(j, m) {
      let e;
      try {
        const { data, error } = await alt.zeitlimit(
          alt.db.from("production_records").select("machine_id, record_date, quantity, job_id")
            .eq("machine_id", m.id).eq("job_id", j.id)
            .order("record_date", { ascending: false }).limit(1), 10000, "Stückzahl");
        if (error) throw error;
        e = data && data[0];
      } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); return; }
      if (!e) { alt.meldung("Für diesen Auftrag ist nichts erfasst.", "warn"); return; }
      const ok = await alt.nachfragen({ titel: "Letzten Eintrag löschen",
        text: m.name + ", Auftrag " + j.job_number + ": Zählerstand " + alt.zahlText(e.quantity)
            + " vom " + alt.kurzDatum(e.record_date) + " wird gelöscht.",
        bestaetigen: "Löschen", gefahr: true });
      if (!ok) return;
      const { data: weg, error } = await alt.db.from("production_records").delete()
        .eq("machine_id", m.id).eq("record_date", e.record_date).eq("job_id", j.id).select();
      if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
      // Ohne Recht löscht die Datenbank still nichts
      if (Array.isArray(weg) && !weg.length) {
        alt.meldung("Nicht gelöscht: Dafür fehlt das Recht (sql/stueckzahl-loeschen.sql).", "fehler");
        return;
      }
      alt.merkeSchritt("Zählerstand vom " + alt.kurzDatum(e.record_date) + " gelöscht",
        alt.rueckStand(m.id, e.record_date, e.quantity, j.id));
      fertig("Eintrag gelöscht.");
    },

    async beenden(j) {
      const ok = await alt.nachfragen({ titel: "Auftrag beenden",
        text: "Auftrag " + j.job_number + " wird abgeschlossen. "
            + "Der Zähler beginnt beim nächsten Auftrag wieder bei null. "
            + "Die erfassten Zahlen bleiben erhalten.",
        bestaetigen: "Auftrag beenden" });
      if (!ok) return;
      try { fertig("Auftrag beendet.", await alt.zustandSetzen(j, "fertig")); }
      catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
    },
  };
}
