// =================================================================
//  STARTSEITE · die kleinen Karten
//  Probleme, Einkauf, Bestellungen und Geburtstage. Die Vorbereitung
//  ist seit 111.26.0 weg, an ihrer Stelle stehen die Probleme.
//  Jede lädt für sich; fehlt eine Tabelle, bleibt nur ihre Karte weg.
// =================================================================
import { useEffect } from "react";
import { alt, useDaten } from "../../bruecke.jsx";
import { PRIO } from "../../daten/einkauf.js";
import { KlickKarte } from "./Karte.jsx";
import { einkaufOeffnen } from "../Einkauf.jsx";
import { Symbol } from "../../teile/zeichnen.jsx";

async function abfrage(anfrage, ms, name) {
  const { data, error } = await alt.zeitlimit(anfrage, ms, name);
  if (error) throw error;
  return data || [];
}

// ---------- Gemeldete Probleme von der Planwand ----------

// Lädt die Startseite selbst und gibt die Liste an die Karte.
// Leere Texte zählen nicht als Problem.
// Seit 1.445.0 sehen alle ausser Externen und Dienst die Probleme aller
// Parks (Wunsch Patrick 7. November 2026). Wer unter Einstellungen →
// Nutzer einen Maschinentyp hat, sieht die Probleme dieses Typs oben wie
// bisher; alle anderen stehen eingeklappt unter „Andere Probleme“, damit
// sie nicht nerven, aber lesbar bleiben. Ohne eigenen Typ (etwa Admins)
// stehen alle wie bisher.
export async function problemeLaden() {
  const [data, maschinen] = await Promise.all([
    abfrage(alt.db.from("planwand").select("*").not("problem", "is", null)
      .order("problem_at", { ascending: false }), 10000, "Probleme"),
    alt.ladeMaschinen(true, true).catch(() => [])]);
  const typVon = new Map((maschinen || []).map((m) => [m.id, m.type_id]));
  return data.filter((j) => String(j.problem || "").trim())
    .map((j) => ({ ...j, type_id: typVon.get(j.machine_id) || null }));
}

function ProblemZeile({ j, darf, neu }) {
  return (
    <div className="problemzeile">
      <span className="problemzeile__zeichen">⚠</span>
      <div className="problemzeile__inhalt">
        {/* Führt genau zu diesem Balken — über den Auftrag selbst, nicht
            über die Nummer, die bei mehreren Aufträgen gleich sein kann */}
        <button className="problemzeile__nr problemzeile__nr--klick" data-zeigen={j.id}
          onClick={() => alt.balkenZeigen(j.id)}>
          {j.job_number}
          {j.fa_nr && <> <span className="klein">FA {j.fa_nr}</span></>}
          {j.maschine && <> <span className="klein">· {j.maschine}</span></>}
        </button>
        <div>{j.problem}</div>
        <div className="klein">{j.problem_von || ""}
          {j.problem_at ? " · " + alt.datumZeitKurz(j.problem_at) : ""}</div>
      </div>
      {darf &&
        <button className="knopf knopf--klein problemzeile__erledigt" data-probweg={j.id}
          onClick={() => alt.problemQuittieren(j, null, neu)}>✓ Erledigt</button>}
    </div>
  );
}

export function Probleme({ liste, fehler, neu }) {
  const darf = alt.darfProblemErledigen();
  if (!liste && !fehler) return <div id="db-probleme" />;
  // Admins sehen seit 1.451.0 immer alle Probleme offen, auch mit eigenem
  // Maschinentyp (Wunsch Patrick 8. November 2026: „problemmeldungen
  // sollen admins alle sehen“); nichts eingeklappt unter „Andere Probleme“.
  const meine = alt.istAdmin() ? [] : alt.meineTypen();
  const alle = liste || [];
  const eigene = meine.length ? alle.filter((j) => meine.includes(j.type_id)) : alle;
  const andere = meine.length ? alle.filter((j) => !meine.includes(j.type_id)) : [];
  const n = eigene.length;

  return (
    <div id="db-probleme">
      <section className={"karte" + (n ? " karte--warnung" : "")}>
        <h2>{n ? "⚠ " : ""}Gemeldete Probleme{n > 0 && <> <span className="marke">{n}</span></>}</h2>
        {!liste && <p className="hinweis">Probleme konnten nicht geladen werden.</p>}
        {liste && !n && <p className="problemleer"><span className="problemleer__zeichen" aria-hidden="true">✓</span>
          {meine.length ? "Keine Probleme bei deinem Maschinentyp." : "Keine Probleme gemeldet."}</p>}
        {eigene.map((j) => <ProblemZeile key={j.id} j={j} darf={darf} neu={neu} />)}
        {andere.length > 0 && (
          <details className="probleme-andere" data-andere-probleme="">
            <summary>Andere Probleme <span className="probleme-andere__zahl">{andere.length}</span></summary>
            {andere.map((j) => <ProblemZeile key={j.id} j={j} darf={darf} neu={neu} />)}
          </details>)}
      </section>
    </div>
  );
}

// ---------- Kurzfassung der Einkaufsliste ----------

export function EinkaufKurz({ auffrischen }) {
  const { daten: liste, neu } = useDaten(() => abfrage(
    alt.db.from("shopping_items").select("*").eq("is_done", false)
      .order("prio").order("created_at").limit(12), 8000, "Einkauf"), [auffrischen]);
  // Der Abgleich frischt auch das offene Fenster der Einkaufsliste auf
  useEffect(() => {
    if (auffrischen) window.dispatchEvent(new Event("hofer-einkauf-neu"));
  }, [auffrischen]);
  if (!liste) return <div id="db-einkauf" />;
  return (
    <div id="db-einkauf">
      {/* Die ganze Liste als Fenster, seit 1.313.0 ohne eigenen Reiter */}
      <KlickKarte zu="einkauf" oeffnen={() => einkaufOeffnen(neu)}>
        <h2>Einkaufsliste{liste.length > 0 && <> <span className="marke">{liste.length}</span></>}</h2>
        {liste.length
          ? <div className="notizen">
              {liste.map((z) => (
                <div className="notiz" key={z.id}>
                  <span className={"priopunkt " + (PRIO[z.prio] || PRIO[3]).farbe}></span>
                  <span className="notiz__text">{z.text}
                    {z.menge && <> <span className="klein">{z.menge}</span></>}</span>
                </div>
              ))}
            </div>
          : <p className="hinweis">Nichts einzukaufen.</p>}
      </KlickKarte>
    </div>
  );
}

// ---------- Offene Bestellungen ----------

export function Bestellstand({ auffrischen }) {
  const { daten } = useDaten(() => abfrage(
    alt.db.from("order_items").select("status, needed_by")
      .in("status", ["offen", "bestellt", "teilweise_geliefert"]), 9000, "Bestellungen")
    .catch(() => []), [auffrischen]);
  if (!daten) return <div id="db-status" />;

  // Zusammenfassung statt langer Liste: wie viele in welchem Zustand
  const heute = alt.isoDatum(new Date());
  const zaehler = { offen: 0, bestellt: 0, teilweise_geliefert: 0 };
  let ueberfaellig = 0, spaeteste = null;
  daten.forEach((z) => {
    if (zaehler[z.status] !== undefined) zaehler[z.status]++;
    if (z.needed_by && z.needed_by < heute) {
      ueberfaellig++;
      if (!spaeteste || z.needed_by < spaeteste) spaeteste = z.needed_by;
    }
  });
  const gesamt = zaehler.offen + zaehler.bestellt + zaehler.teilweise_geliefert;

  return (
    <div id="db-status">
      <KlickKarte zu="bestellungen">
        <h2>Bestellungen{gesamt > 0 && <> <span className="marke">{gesamt}</span></>}</h2>
        {gesamt
          ? <>
              <div className="db-bestellzahlen">
                {[["offen", "offen"], ["bestellt", "bestellt"], ["teilweise_geliefert", "teilweise da"]]
                  .map(([st, text]) => (
                    <div className="db-bestellzahl" key={st}><strong>{zaehler[st]}</strong><span>{text}</span></div>
                  ))}
              </div>
              {ueberfaellig > 0 &&
                <p className="hinweis minus stark">{ueberfaellig}
                  {ueberfaellig === 1 ? " Position ist" : " Positionen sind"} über der Frist
                  {spaeteste ? ", seit " + alt.kurzDatum(spaeteste) : ""}.</p>}
            </>
          : <p className="hinweis">Keine offenen Bestellungen.</p>}
      </KlickKarte>
    </div>
  );
}

// ---------- Bestellungen kompakt (neuer Look, seit 1.721.0) ----------
// Wunsch Patrick 23. November 2026: „unten gleich wie Heute noch offen,
// aber nicht so gross … Knopf für neuen Eintrag, soll zuerst zur Seite
// wechseln und dann die Maske aufgehen“. Kleine Schilder statt der
// grossen Kacheln; das Plus geht zu Bestellungen → Offen und drückt
// dort „Neue Position“, damit die Liste nach dem Speichern neu lädt.
function neuePositionAufSeite() {
  if (alt.best) alt.best.ansicht = "offen";
  location.hash = "#/bestellungen";
  const bis = Date.now() + 6000;
  const suchen = () => {
    const k = document.getElementById("b-neu");
    if (k) { k.click(); return; }
    if (Date.now() < bis) setTimeout(suchen, 120);
  };
  setTimeout(suchen, 120);
}

// Seit 1.735.0 übersichtlicher (Wunsch Patrick 23. November 2026:
// „Bestellungen Feld besser machen“): drei Kacheln Offen / Bestellt /
// Teilweise da, die gleich in den passenden Reiter führen, ein roter
// Hinweis für Positionen über der Frist, darunter die nächsten Positionen
// mit Artikel, Lieferant, Menge und Termin.
const BK_STATUS = [
  ["offen", "Offen", "offen"],
  ["bestellt", "Bestellt", "bestellt"],
  ["teilweise_geliefert", "Teilweise da", "bestellt"],
];

function reiterAufSeite(ansicht) {
  if (alt.best) alt.best.ansicht = ansicht;
  if (location.hash === "#/bestellungen" && alt.zeichneSeite) alt.zeichneSeite();
  else location.hash = "#/bestellungen";
}

function bkKurzDatum(iso) {
  const d = alt.ausIso ? alt.ausIso(iso) : new Date(iso);
  if (!d || isNaN(d.getTime())) return "";
  return String(d.getDate()).padStart(2, "0") + "." + String(d.getMonth() + 1).padStart(2, "0") + ".";
}

export function BestellKurz({ auffrischen }) {
  const { daten } = useDaten(() => abfrage(
    alt.db.from("order_items")
      .select("id, status, needed_by, quantity, created_at, liefertermin, articles(article_number, name, unit, suppliers(name)), suppliers(name)")
      .in("status", ["offen", "bestellt", "teilweise_geliefert"]), 9000, "Bestellungen")
    .catch(() => abfrage(alt.db.from("order_items").select("id, status, needed_by, quantity, created_at")
      .in("status", ["offen", "bestellt", "teilweise_geliefert"]), 9000, "Bestellungen").catch(() => [])),
  [auffrischen]);
  if (!daten) return <div id="db-status" />;
  const heute = alt.isoDatum(new Date());
  const zaehler = { offen: 0, bestellt: 0, teilweise_geliefert: 0 };
  let ueberfaellig = 0;
  daten.forEach((z) => {
    if (zaehler[z.status] !== undefined) zaehler[z.status]++;
    if (z.needed_by && z.needed_by < heute) ueberfaellig++;
  });
  const gesamt = zaehler.offen + zaehler.bestellt + zaehler.teilweise_geliefert;
  // Zuerst was drängt (Frist), dann das noch nicht Bestellte, neuste zuerst
  const naechste = [...daten].sort((x, y) => {
    const fx = x.needed_by || "9999", fy = y.needed_by || "9999";
    if (fx !== fy) return fx < fy ? -1 : 1;
    const ox = x.status === "offen" ? 0 : 1, oy = y.status === "offen" ? 0 : 1;
    if (ox !== oy) return ox - oy;
    return String(y.created_at || "").localeCompare(String(x.created_at || ""));
  }).slice(0, 4);
  const textVon = { offen: "offen", bestellt: "bestellt", teilweise_geliefert: "teilweise da" };
  return (
    <div id="db-status">
      <KlickKarte zu="bestellungen" className="karte bestellkurz">
        <div className="karte__kopf"><h2>Bestellungen</h2>
          {alt.darfSchreiben() &&
            <button type="button" className="notizbuch-knopf" id="bestell-neu" aria-label="Neue Bestellposition"
              title="Neue Bestellposition" onClick={neuePositionAufSeite}><Symbol d="M12 5v14M5 12h14" /></button>}
        </div>
        {gesamt
          ? <>
              <div className="bk-kacheln">
                {BK_STATUS.map(([st, text, reiter]) => (
                  <button type="button" key={st} data-bestellkurz={st}
                    className={"bk-kachel bk-kachel--" + st + (zaehler[st] ? "" : " bk-kachel--leer")}
                    onClick={() => reiterAufSeite(reiter)}>
                    <b>{zaehler[st]}</b><span>{text}</span>
                  </button>))}
              </div>
              {ueberfaellig > 0 &&
                <button type="button" className="bk-frist" data-bestellkurz="frist" onClick={() => reiterAufSeite("bestellt")}>
                  <span className="bk-frist__zeichen" aria-hidden="true">!</span>
                  {ueberfaellig === 1 ? "1 Position über der Frist" : ueberfaellig + " Positionen über der Frist"}
                </button>}
              {naechste.some((z) => z.articles) &&
                <ul className="bk-liste">
                  {naechste.map((z) => {
                    const a = z.articles || {};
                    const lief = (z.suppliers && z.suppliers.name) || (a.suppliers && a.suppliers.name) || "";
                    const spaet = z.needed_by && z.needed_by < heute;
                    return (
                      <li key={z.id} className="bk-pos" data-bestellkurz-pos={z.id}>
                        <span className={"bk-pos__punkt bk-pos__punkt--" + z.status} title={textVon[z.status]} aria-hidden="true" />
                        <span className="bk-pos__was">
                          <b>{a.name || a.article_number || "Artikel"}</b>
                          <span className="klein">{[a.article_number && a.name ? a.article_number : "", lief].filter(Boolean).join(" · ")}</span>
                        </span>
                        <span className="bk-pos__menge">
                          {z.quantity != null && <b>{alt.zahlText ? alt.zahlText(z.quantity) : z.quantity} {a.unit || ""}</b>}
                          <span className={"klein" + (spaet ? " bk-pos__spaet" : "")}>
                            {z.needed_by ? (spaet ? "seit " : "bis ") + bkKurzDatum(z.needed_by) : (z.liefertermin || textVon[z.status])}
                          </span>
                        </span>
                      </li>);
                  })}
                </ul>}
              {gesamt > naechste.length &&
                <p className="bk-mehr">Alle {gesamt} Positionen ansehen →</p>}
            </>
          : <p className="hinweis">Keine offenen Bestellungen.</p>}
      </KlickKarte>
    </div>
  );
}

// ---------- Geburtstage oben (neuer Look, seit 1.721.0) ----------

// ---------- Geburtstage ----------

// Die Startseite lädt einmal und gibt die Liste an die Karte und an das
// blaue Band oben weiter (dort erscheint am Geburtstag die Person).
export async function geburtstageLaden() {
  const leute = await abfrage(alt.db.from("profiles").select("full_name, email, geburtstag, bild_url")
    .not("geburtstag", "is", null).eq("is_active", true), 8000, "Geburtstage");
  // Personen ohne Login zählen genauso
  try {
    const r = await alt.zeitlimit(alt.db.from("people").select("name, geburtstag, bild_url")
      .not("geburtstag", "is", null), 8000, "Personen");
    if (!r.error) {
      (r.data || []).forEach((m) => leute.push({
        full_name: m.name, email: m.name, geburtstag: m.geburtstag, bild_url: m.bild_url }));
    }
  } catch (f) { /* Tabelle gibt es vielleicht noch nicht */ }
  return geburtstageEinmal(leute);
}

// Jede Person nur einmal (Wunsch Patrick 17. Dezember 2026: „Geburtstage
// sollen nur einmal angezeigt werden“). Aus der Zeit vor HOFERTIME gibt es
// manche Leute zusätzlich als Person ohne Login. Gleich gilt: gleicher
// Name, oder gleicher Geburtstag und der eine Name beginnt mit dem andern
// („Anna Muster“ / „Anna Muster-Beispiel“). Die Profile mit Login
// kommen zuerst und gewinnen darum.
function nameSchluessel(n) {
  return vollerName(n).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
export function geburtstageEinmal(leute) {
  const behalten = [];
  (leute || []).forEach((m) => {
    const n = nameSchluessel(m.full_name || m.email);
    const tag = String(m.geburtstag || "").slice(0, 10);
    const doppelt = behalten.some((b) => b.n === n
      || (tag && b.tag === tag && n && b.n && (b.n.startsWith(n + " ") || n.startsWith(b.n + " "))));
    if (!doppelt) behalten.push({ n, tag, m });
  });
  return behalten.map((b) => b.m);
}

// Vor- und Nachname (Wunsch 4. Oktober 2026). Steht statt eines Namens
// nur der Anmeldename da (etwa „vorname.nachname“ oder die Mailadresse),
// wird daraus „Vorname Nachname“.
export function vollerName(name) {
  let n = String(name || "").trim();
  if (n.includes("@")) n = n.split("@")[0];
  if (!/\s/.test(n)) n = n.replace(/[._-]+/g, " ");
  return n.split(/\s+/).filter(Boolean)
    .map((w) => (w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(" ");
}

// Nächster Geburtstag, Tage bis dahin und das neue Alter je Person,
// sortiert nach dem nächsten. Zeilen ohne gültiges Datum fallen weg,
// statt dass die ganze Liste abbricht.
export function geburtstageAufbereiten(leute) {
  const heute = new Date();
  const heuteNur = new Date(heute.getFullYear(), heute.getMonth(), heute.getDate());
  return (leute || []).filter((m) => {
    if (!m.geburtstag) return false;
    const d = alt.ausIso(m.geburtstag);
    return d && !isNaN(d.getTime());
  }).map((m) => {
    const g = alt.ausIso(m.geburtstag);
    let naechster = new Date(heute.getFullYear(), g.getMonth(), g.getDate());
    if (naechster < heuteNur) naechster = new Date(heute.getFullYear() + 1, g.getMonth(), g.getDate());
    return {
      name: vollerName(m.full_name || m.email),
      bild: m.bild_url,
      geboren: m.geburtstag,
      datum: alt.isoDatum(naechster),
      tage: Math.round((naechster - heuteNur) / 86400000),
      alter: naechster.getFullYear() - g.getFullYear(),
    };
  }).sort((a, c) => a.tage - c.tage);
}

export function Geburtstage({ leute, fehler }) {

  // Fehlt die Spalte in der Datenbank, sagen wir das offen, statt den
  // Bereich still verschwinden zu lassen.
  if (fehler && !leute) {
    return (
      <div id="db-geburtstage"><section className="karte"><h2>Geburtstage</h2>
        <p className="hinweis">Noch nicht verfügbar: {alt.fehlertext(fehler)}</p></section></div>
    );
  }
  if (!leute) return <div id="db-geburtstage" />;
  if (!leute.length) {
    return (
      <div id="db-geburtstage"><section className="karte"><h2>Geburtstage</h2>
        <p className="hinweis">Noch kein Geburtstag hinterlegt.
          {" "}Jeder trägt seinen unter Einstellungen ein.</p></section></div>
    );
  }

  const alle = geburtstageAufbereiten(leute);

  // Alle innerhalb von 30 Tagen, höchstens fünf. Sind es weniger als
  // fünf, wird mit den nächstfolgenden aufgefüllt.
  let liste = alle.filter((m) => m.tage <= 30).slice(0, 5);
  if (liste.length < 5) liste = alle.slice(0, 5);

  return (
    <div id="db-geburtstage">
      <section className="karte"><h2>Geburtstage</h2>
        {liste.map((m, i) => (
          <div className="gebzeile" key={m.name + i}>
            {m.bild
              ? <img className="kopf__bild" src={m.bild} alt="" />
              : <span className="kopf__bild kopf__bild--leer">{m.name.charAt(0).toUpperCase()}</span>}
            <div className="problemzeile__inhalt">
              <div className="problemzeile__nr">{m.name} <span className="klein">wird {m.alter}</span></div>
              <div className="klein">
                {m.tage === 0 ? "Heute!" : m.tage === 1 ? "Morgen"
                  : "in " + m.tage + (m.tage > 30 ? " Tagen, also später" : " Tagen")}
                {" · " + alt.langDatum(m.datum)}
              </div>
            </div>
            {m.tage === 0 && <span className="gebtorte">🎂</span>}
          </div>
        ))}
      </section>
    </div>
  );
}
