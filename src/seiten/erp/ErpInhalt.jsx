// Test ERP: Hauptseite mit Reitern. Lädt alle ERP-Tabellen auf einmal,
// für die Testversion sind es wenige Zeilen.
import { teilMerken } from "../../teile/wiederherstellen.js";
import { teststandOeffnen } from "./Teststand.jsx";
import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { useDaten, useGemerkt } from "../../bruecke.jsx";
import { allesLaden, erpGeaendertHoeren } from "../../daten/erp.js";
import Stammdaten, { Artikel } from "./Stammdaten.jsx";
import { artikelFensterOeffnen } from "./ArtikelFenster.jsx";
import { partnerFensterOeffnen } from "./PartnerFenster.jsx";
import Kalkulation from "../Kalkulation.jsx";
import { BelegListe, Rechnungen, kreditorenVorwaehlen, belegOeffnen } from "./Belege.jsx";
import Statistik from "./Statistik.jsx";
import Logistik from "./Logistik.jsx";
import { alt } from "../../bruecke.jsx";
import { gewatecLogOeffnen } from "./GewatecLog.jsx";
import { druckEinstellungenOeffnen } from "./DruckEinstellungen.jsx";
import { erpBereichDarf, erpDarfSchreiben, gruppenLaden } from "../../daten/erpRechte.js";
import { REITER, reiterDarf, reiterAus, startReiter } from "./erpReiter.js";
// Reklamationsmanagement seit 1.1004.0 im HOFER-ERP statt unter QS (Wunsch
// Patrick 2. Dezember 2026: „nimm das reklamationsmanagement ins erp“).
// Erst beim Öffnen geladen, damit das ERP schnell bleibt.
const Reklamationen = lazy(() => import("../qs/Reklamationen.jsx"));
// QMS seit 1.1049.0 auch im HOFER-ERP (Wunsch Patrick 3. Dezember 2026: „nimm qms
// auch ins erp“): dieselbe Seite wie im Menü, nicht doppelt gebaut.
const Qms = lazy(() => import("../QmAlternativ.jsx"));

// Eigene Reihenfolge je Person in den Einstellungen (wie erpLogistikReihe);
// unbekannte fallen weg, neue Reiter kommen hinten dazu
const REIHE = "erpReiterReihe";
function reiheLesen() {
  const r = String((alt.einstellungWert && alt.einstellungWert(REIHE, "")) || "").split(",").filter(Boolean);
  return r.filter((id) => REITER.some(([w]) => w === id)).concat(REITER.map(([w]) => w).filter((id) => !r.includes(id)));
}
const gemerkt = { reiter: "kalk", kalk: "modul" };
// Reiter je Belegart, damit hinter einem geöffneten Beleg die passende Liste steht
const BELEG_REITER = { auftrag: "auftrag", proforma: "auftrag", fertigung: "fertigung", bestellung: "bestellung", lieferschein: "lieferschein", rechnung: "rechnung", gutschrift: "rechnung" };
// Nach dem Neuladen wieder im selben Reiter und Unterreiter (Wunsch Patrick 25. November 2026)
// Nach dem Neuladen gilt der gemerkte Bereich, sonst der Startbereich aus den Einstellungen
let wiederDa = false, startGenommen = false;
teilMerken("erp", () => ({ ...gemerkt }), (z) => { Object.assign(gemerkt, z); wiederDa = true; });
// Startbereich nur beim ersten Öffnen nach dem Laden; danach wie zuletzt
function ersterReiter() {
  const s = !wiederDa && !startGenommen ? startReiter() : "";
  startGenommen = true;
  if (s) return s;
  // Zuletzt offen, aber inzwischen ausgeblendet: dann der erste sichtbare
  return reiterAus().includes(gemerkt.reiter) ? "" : gemerkt.reiter;
}

// Reiter aus der Adresse (#/erp/kalk), z. B. vom alten Verweis auf die Kalkulation
// oder aus den Stammdaten; danach steht wieder nur #/erp in der Adresse
// Beleg aus der Adresse (#/erp/beleg/<id>/<pos>, aus der Planwand seit 1.1002.0); danach wieder #/erp
function belegAusAdresse() {
  const m = location.hash.match(/^#\/?erp\/beleg\/([^/]+)(?:\/([^/]+))?/);
  if (!m) return null;
  try { history.replaceState(history.state, "", location.pathname + location.search + "#/erp"); } catch (f) { /* egal */ }
  return { id: decodeURIComponent(m[1]), pos: m[2] ? decodeURIComponent(m[2]) : null };
}

// Artikel aus der Adresse (#/erp/artikel/<HOCO Nr.>, aus dem Auftragsfenster seit 1.1063.0)
function artikelAusAdresse() {
  const m = location.hash.match(/^#\/?erp\/artikel\/([^/?]+)/);
  if (!m) return null;
  try { history.replaceState(history.state, "", location.pathname + location.search + "#/erp"); } catch (f) { /* egal */ }
  return decodeURIComponent(m[1]);
}

// Kunde, Lieferant oder Artikel über die id (#/erp/partner/<id>, #/erp/artikelid/<id>), aus der
// Suche oben „auch im HOFER-ERP“ (seit 1.1082.0)
function idAusAdresse() {
  const m = location.hash.match(/^#\/?erp\/(partner|artikelid)\/([^/?]+)/);
  if (!m) return null;
  try { history.replaceState(history.state, "", location.pathname + location.search + "#/erp"); } catch (f) { /* egal */ }
  return { art: m[1], id: decodeURIComponent(m[2]) };
}

function reiterAusAdresse() {
  if (/^#\/?erp\/beleg\//.test(location.hash)) return null;
  if (/^#\/?erp\/(partner|artikelid)\/./.test(location.hash)) return null;
  if (/^#\/?erp\/artikel\/./.test(location.hash)) return null;
  const m = location.hash.match(/^#\/?erp\/([a-z]+)/);
  // Kreditorenrechnungen liegen unter Rechnungen → Fibu (seit 1.999.0)
  if (m && m[1] === "kreditoren") { kreditorenVorwaehlen(); m[1] = "rechnung"; }
  // alter Name aus dem Verweis in QS (seit 1.1004.0)
  if (m && m[1] === "reklamationen") m[1] = "reklamation";
  if (!m || !REITER.some(([w]) => w === m[1])) return null;
  try { history.replaceState(history.state, "", location.pathname + location.search + "#/erp"); } catch (f) { /* egal */ }
  return m[1];
}

export default function ErpInhalt({ auffrischen }) {
  // Nur die Reiter, die die Gruppe der Person sehen darf (seit 1.969.0, Einstellungen → Benutzer)
  const [gruppenDa, setGruppenDa] = useState(false);
  useEffect(() => { gruppenLaden().then(() => setGruppenDa(true)); }, [auffrischen]);
  const [reihe, setReihe] = useState(reiheLesen);
  const reiterErlaubt = reihe.map((id) => REITER.find(([w]) => w === id)).filter((r) => r && reiterDarf(r[0]));
  // In den Einstellungen ausgeblendete Bereiche fallen aus den Kacheln (seit 1.1133.0)
  const [aus, setAus] = useState(reiterAus);
  useEffect(() => { const f = () => setAus(reiterAus()); window.addEventListener("hofer-erp-ansicht", f); window.addEventListener("focus", f); return () => { window.removeEventListener("hofer-erp-ansicht", f); window.removeEventListener("focus", f); }; }, []);
  const [reiterWahl, setReiter] = useState(() => reiterAusAdresse() || ersterReiter());
  // „Zur Kalkulation“ in den Stammdaten wechselt den Reiter (seit 1.995.0 ist das ERP eine eigene App)
  useEffect(() => { const f = (e) => setReiter(e.detail); window.addEventListener("hofer-erp-reiter", f); return () => window.removeEventListener("hofer-erp-reiter", f); }, []);
  const sichtbar = reiterErlaubt.filter(([w]) => !aus.includes(w));
  const reiter = reiterErlaubt.some(([w]) => w === reiterWahl) ? reiterWahl : ((sichtbar[0] || reiterErlaubt[0]) || [""])[0];
  // Ein ausgeblendeter Bereich, der über einen Verweis offen ist, zeigt seine Kachel solange dazu
  const reiterFrei = reiterErlaubt.filter(([w]) => !aus.includes(w) || w === reiter);
  const kalk = "modul";
  useGemerkt(gemerkt, { reiter, kalk });
  const { daten: d, fehler, neu } = useDaten(allesLaden, [auffrischen]);
  // Neuer FA aus der Planwand (auch aus einem anderen Fenster): Liste gleich nachladen (seit 1.1251.1);
  // kurz gestreut, falls mehrere Fenster offen sind
  useEffect(() => erpGeaendertHoeren(() => setTimeout(neu, 300 + Math.random() * 2500)), [neu]);
  // Beleg aus der Adresse öffnen, sobald die Daten da sind; auch wenn das ERP-Fenster schon offen war
  const [belegWahl, setBelegWahl] = useState(() => belegAusAdresse());
  const [artikelWahl, setArtikelWahl] = useState(() => artikelAusAdresse());
  const [idWahl, setIdWahl] = useState(() => idAusAdresse());
  useEffect(() => {
    const f = () => {
      const w = belegAusAdresse(); if (w) setBelegWahl(w);
      const a = artikelAusAdresse(); if (a) setArtikelWahl(a);
      const i = idAusAdresse(); if (i) setIdWahl(i);
    };
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    if (!belegWahl || !d || !gruppenDa) return;
    const b = d.belegMap.get(belegWahl.id);
    setBelegWahl(null);
    if (!b) { alt.meldung("Der Beleg ist im HOFER-ERP nicht zu finden.", "warn"); return; }
    if (BELEG_REITER[b.typ] && erpBereichDarf(BELEG_REITER[b.typ])) setReiter(BELEG_REITER[b.typ]);
    belegOeffnen(d, neu, b, null, belegWahl.pos);
  }, [belegWahl, d, gruppenDa]);
  // Artikel aus der Adresse: Reiter Artikel dahinter, dann das Artikelfenster
  useEffect(() => {
    if (!artikelWahl || !d || !gruppenDa) return;
    const nr = artikelWahl;
    setArtikelWahl(null);
    if (!erpBereichDarf("artikel")) { alt.meldung("Den Bereich Artikel im HOFER-ERP darfst du nicht sehen.", "warn"); return; }
    // Pro HOCO Nr. gibt es eigentlich nur einen Artikel; sonst der aktive mit dem neusten Index
    const gleich = (x) => String(x.nr || "").trim().toLowerCase() === nr.trim().toLowerCase();
    const a = d.artikel.filter((x) => x.art === "hofer" && gleich(x))
      .sort((x, y) => (y.aktiv !== false) - (x.aktiv !== false) || String(y.idx || "").localeCompare(String(x.idx || "")))[0]
      || d.artikel.find(gleich);
    setReiter("artikel");
    if (!a) { alt.meldung("Zu " + nr + " gibt es im HOFER-ERP noch keinen Artikel. Anlegen geht in den HOCO Nummern mit „Im ERP anlegen“.", "warn"); return; }
    artikelFensterOeffnen(d, neu, a);
  }, [artikelWahl, d, gruppenDa]);
  // Kunde/Lieferant (Stammdaten dahinter) oder Artikel über die id aus der Suche oben
  useEffect(() => {
    if (!idWahl || !d || !gruppenDa) return;
    const w = idWahl;
    setIdWahl(null);
    if (w.art === "partner") {
      const p = d.partnerMap.get(w.id);
      if (!erpBereichDarf("stamm")) { alt.meldung("Die Stammdaten im HOFER-ERP darfst du nicht sehen.", "warn"); return; }
      if (!p) { alt.meldung("Der Kunde bzw. Lieferant ist im HOFER-ERP nicht zu finden.", "warn"); return; }
      setReiter("stamm");
      partnerFensterOeffnen(d, neu, p);
      return;
    }
    const a = d.artikelMap.get(w.id);
    if (!erpBereichDarf("artikel")) { alt.meldung("Den Bereich Artikel im HOFER-ERP darfst du nicht sehen.", "warn"); return; }
    if (!a) { alt.meldung("Der Artikel ist im HOFER-ERP nicht zu finden.", "warn"); return; }
    setReiter("artikel");
    artikelFensterOeffnen(d, neu, a);
  }, [idWahl, d, gruppenDa]);
  // Übernimmt die offene Kalkulation Artikel und Arbeitsplan, laden die Stammdaten frisch
  useEffect(() => { const f = () => neu(); window.addEventListener("hofer-erp-neu", f); return () => window.removeEventListener("hofer-erp-neu", f); }, [neu]);
  return (
    <div className="erp">
      <ErpHeld />
      <ErpKacheln liste={reiterFrei} reiter={reiter} waehlen={setReiter} reihe={reihe} setReihe={setReihe} />
      {gruppenDa && !reiterErlaubt.length && <div className="karte" data-erp-nichts=""><p>Für dich ist im HOFER-ERP noch kein Bereich freigegeben. Bitte beim Admin melden.</p></div>}
      {reiter && reiter !== "reklamation" && reiter !== "qms" && !erpDarfSchreiben(reiter) && erpBereichDarf(reiter) && <div className="erp-nurlesen" data-erp-nurlesen="">👁 Nur lesen: hier kannst du nichts ändern.</div>}
      {fehler && <div className="karte karte--fehler"><p>{String(fehler.message || fehler)}</p></div>}
      {!d && !fehler && <div className="laedt">HOFER-ERP lädt …</div>}
      {d && gruppenDa && <>
        {reiter === "auftrag" && <BelegListe d={d} neu={neu} typ="auftrag" ohneNeu={!erpDarfSchreiben("auftrag")}
          hinweis="Einzelauftrag mit Termin je Position, Rahmenauftrag mit Lieferplan (Abrufe). Daraus Fertigungsauftrag, Lieferschein und Proforma." />}
        {reiter === "fertigung" && <BelegListe d={d} neu={neu} typ="fertigung" mitStk ohneNeu
          hinweis="Fertigungsaufträge entstehen im Auftrag und übernehmen den Arbeitsplan des Artikels." />}
        {reiter === "bestellung" && <BelegListe d={d} neu={neu} typ="bestellung" ohneNeu={!erpDarfSchreiben("bestellung")}
          hinweis="Wie Aufträge, Einzel- oder Rahmenbestellung. Der Wareneingang bucht die Charge ins Lager." />}
        {reiter === "lieferschein" && <BelegListe d={d} neu={neu} typ="lieferschein" ohneNeu
          hinweis="Lieferscheine entstehen im Auftrag und liefern nur Bestand mit demselben Index." />}
        {reiter === "rechnung" && <Rechnungen d={d} neu={neu} />}
        {reiter === "logistik" && <Logistik d={d} neu={neu} />}
        {reiter === "artikel" && <Artikel d={d} neu={neu} />}
        {reiter === "kalk" && <div className="erp-kalk">
          {/* Das bestehende Modul Kalkulation steht seit 1.672.0 hier (Wunsch Patrick) */}
          {/* Artikel und Arbeitsplan übernimmt seit 1.848.0 der Knopf in der offenen Kalkulation */}
          <Kalkulation auffrischen={auffrischen} />
        </div>}
        {reiter === "reklamation" && <Suspense fallback={<div className="laedt">Reklamationen laden …</div>}><Reklamationen /></Suspense>}
        {reiter === "qms" && <Suspense fallback={<div className="laedt">QMS laden …</div>}><Qms auffrischen={auffrischen} imErp /></Suspense>}
        {reiter === "stamm" && <Stammdaten d={d} neu={neu} />}
        {reiter === "statistik" && <Statistik d={d} neu={neu} />}
      </>}
    </div>
  );
}

// Hauptreiter als Kacheln, seit 1.1062.0 in zwei Reihen (Patrick 4. Dezember 2026:
// „mach mir bei erp kacheln doch 2 reihen und die kacheln etwas grösser“). Ziehen mit Maus, Finger oder Stift erst ab 8 Punkten
// Bewegung, sonst bleibt es ein Antippen (gleich wie die Kacheln in Logistik).
function ErpKacheln({ liste, reiter, waehlen, reihe, setReihe }) {
  const zug = useRef(null);
  const runter = (e, id) => {
    if (e.button > 0) return;
    zug.current = { id, x: e.clientX, y: e.clientY, aktiv: false, start: reihe.slice(), reihe: reihe.slice() };
    const bewegen = (ev) => {
      const z = zug.current; if (!z) return;
      if (!z.aktiv && Math.hypot(ev.clientX - z.x, ev.clientY - z.y) < 8) return;
      z.aktiv = true; document.body.classList.add("zieh-laeuft");
      const ziel = document.elementFromPoint(ev.clientX, ev.clientY);
      const k = ziel && ziel.closest("[data-erp-reiter]");
      const zid = k && k.getAttribute("data-erp-reiter");
      // Seit 1.1064.2 tauschen nur die zwei Kacheln den Platz, die anderen bleiben stehen
      // (Patrick 4. Dezember 2026: „sollen sich nur die positionen dieser 2 kacheln austauschen“).
      // Immer von der Reihenfolge beim Anfassen aus, damit Überfahren anderer Kacheln nichts mischt.
      // Über der eigenen Lücke: zurück auf den Anfang.
      const r = z.start.slice();
      if (zid) {
        const a = r.indexOf(z.id), b = r.indexOf(zid);
        if (a >= 0 && b >= 0 && a !== b) { r[a] = zid; r[b] = z.id; }
      }
      if (zid && r.join() !== z.reihe.join()) { z.reihe = r; setReihe(r); }
    };
    const los = () => {
      const z = zug.current;
      window.removeEventListener("pointermove", bewegen); window.removeEventListener("pointerup", los); window.removeEventListener("pointercancel", los);
      document.body.classList.remove("zieh-laeuft");
      if (z && z.aktiv) {
        z.nachZug = true;
        try { alt.einstellungAblegen && alt.einstellungAblegen(REIHE, z.reihe.join(",")); } catch (_) { /* nur Komfort */ }
      }
      setTimeout(() => { zug.current = null; }, 0);
    };
    window.addEventListener("pointermove", bewegen); window.addEventListener("pointerup", los); window.addEventListener("pointercancel", los);
  };
  const aktiv = liste.find(([w]) => w === reiter);
  return (<>
    <div className="erp-kacheln" data-erp-kacheln="" style={{ "--erp-kacheln": Math.ceil(liste.length / 2) || 1 }}>
      {liste.map(([w, t, z]) => (
        <button key={w} type="button" className={"erp-kachel" + (reiter === w ? " aktiv" : "")} data-erp-reiter={w}
          onPointerDown={(e) => runter(e, w)} onClick={() => { if (!(zug.current && zug.current.nachZug)) waehlen(w); }}
          onDragStart={(e) => e.preventDefault()} title={t + " (antippen öffnet, ziehen verschiebt)"} aria-pressed={reiter === w}>
          <span className="erp-kachel__zeichen" aria-hidden="true">{z}</span>
          <span className="erp-kachel__titel">{t}</span>
        </button>))}
    </div>
    {/* Auf dem Handy reicht der Platz nur für die Zeichen: der Name des offenen Reiters steht darunter */}
    {aktiv && <div className="erp-kacheln__name" aria-hidden="true">{aktiv[2]} {aktiv[1]}</div>}
  </>);
}

// Kopf der Seite: dunkles Hofer-Blau mit Raster, Lichtlinie und leuchtendem
// Logo (Wunsch Patrick 27. November 2026: „cooler, mit Hofer-Logo und etwas
// futuristisch“). Die Kacheln darunter sind seit 1.887.0 weg (Patrick:
// „vergiss die Startkacheln, brauchen wir nicht“).
function ErpHeld() {
  const heute = new Date().toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="erp-held" data-erp-held="">
      <div className="erp-held__raster" aria-hidden="true" />
      <div className="erp-held__scan" aria-hidden="true" />
      <div className="erp-held__kopf">
        <img className="erp-held__logo" src={import.meta.env.BASE_URL + "logo-weiss.svg"} alt="Hofer + Co" />
        <div className="erp-held__titel">
          <h1 className="seitentitel">HOFER-ERP</h1>
          <div className="erp-held__unter">Hofer + Co Präzisionsdrehteile · {heute}</div>
        </div>
        <div className="erp-held__rechts">
          <div className="erp-held__status"><span className="erp-held__punkt" />System online</div>
          {/* Softwarestand mit Datum (Patrick 9. Dezember 2026: „zeige mir im erp
              oben bei system online den software stand an und von wann er ist“) */}
          <div className="erp-held__status erp-held__stand" data-erp-softwarestand=""
            title="Version der App und Zeitpunkt, an dem dieser Stand gebaut wurde">Software {alt.APP_VERSION} · {bauZeitText()}</div>
          {/* Gewatec-Stand, eigene Anzeige und Testdaten zurücksetzen für alle
              ERP-Nutzer (Patrick 9. Dezember 2026: „die benutzer müssen die
              einstellungen für die anzeigen und die spaltensortierungen etc.
              machen können … auch testdaten zurücksetzen und den abgleich
              kontrollieren“). Die ERP-App hat keinen Kopf mit dem Bild für die
              Einstellungen, darum hier ein eigener Knopf. */}
          <GewatecStand />
          <button type="button" className="erp-held__status erp-held__test" data-erp-meine-einst=""
            onClick={meineEinstellungen} title="Startfenster und sichtbare Bereiche, Darstellung, Abmelden">⚙ Meine Einstellungen</button>
          {/* Druckeinstellungen für alle im ERP (seit 1.1209.1 bzw. Knopf hier seit 1.1210.0) */}
          <button type="button" className="erp-held__status erp-held__test" data-erp-druckeinst-knopf=""
            onClick={druckEinstellungenOeffnen} title="Drucker, Fach, Exemplare und Vorschau je Formular, Gruppe und Person">🖨 Druck</button>
          <TeststandKnopf />
        </div>
      </div>
    </div>
  );
}

// Bauzeit kommt aus vite.config.js; im Prüfstand ohne Vite fehlt sie
function bauZeitText() {
  const iso = typeof __BAUZEIT__ !== "undefined" ? __BAUZEIT__ : "";
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return "Datum unbekannt";
  return d.toLocaleDateString("de-CH", { day: "2-digit", month: "2-digit", year: "numeric" })
    + " " + d.toLocaleTimeString("de-CH", { hour: "2-digit", minute: "2-digit" });
}

// Einstellungen im Reiter „Allgemein“ öffnen und gleich zum ERP-Teil rollen
function meineEinstellungen() {
  if (alt.einst) alt.einst.reiter = "allgemein";
  alt.einstellungenOeffnen();
  setTimeout(() => {
    const g = document.querySelector("[data-erp-start]");
    if (g && g.scrollIntoView) g.scrollIntoView({ block: "center" });
  }, 300);
}

// Letzter Gewatec-Abgleich (skripte/gewatec-takt.ps1 auf Patricks PC, alle
// 15 Minuten bis zum Echtstart, Wunsch Patrick 29. November 2026). Orange,
// wenn der letzte Lauf fehlschlug oder seit über einer Stunde keiner kam.
function GewatecStand() {
  const [st, setSt] = useState(null);
  useEffect(() => {
    let weg = false;
    const holen = async () => {
      try {
        const r = await alt.db.from("app_config").select("wert").eq("schluessel", "gewatec_abgleich").maybeSingle();
        if (!weg && r.data?.wert) setSt(JSON.parse(r.data.wert));
      } catch { /* ohne Stand bleibt die Zeile leer */ }
    };
    holen();
    // alle 5 Minuten, gestreut, damit nicht alle Geräte gleichzeitig fragen
    const t = setInterval(holen, 300000 + Math.round(Math.random() * 60000));
    return () => { weg = true; clearInterval(t); };
  }, []);
  if (!st?.am) return null;
  const am = new Date(st.am);
  // geprueft = letzte Prüfung ohne Änderung (seit 1.967.2); orange erst, wenn auch die über eine Stunde her ist
  const zuletzt = st.geprueft && new Date(st.geprueft) > am ? new Date(st.geprueft) : am;
  const alt60 = Date.now() - zuletzt.getTime() > 3600000;
  const schlecht = st.ok === false || alt60;
  const zeit = zuletzt.toLocaleString("de-CH", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const titel = st.ok === false ? "Fehler: " + (st.fehler || "unbekannt") + (st.zuletzt_gut ? " · zuletzt gut " + new Date(st.zuletzt_gut).toLocaleString("de-CH") : "")
    : Object.entries(st.zahlen || {}).filter(([, n]) => n).map(([k, n]) => k.replace(/_/g, " ") + " " + n).join(" · ") || "keine Änderungen";
  return (
    <button type="button" className={"erp-held__status erp-held__gewatec" + (st.ok === false ? " erp-held__gewatec--fehler" : schlecht ? " erp-held__gewatec--warn" : "")}
      title={titel + " · Klick: letzte Aktualisierungen"} data-erp-gewatec="" onClick={gewatecLogOeffnen}>
      <span className="erp-held__punkt" />Gewatec {st.ok === false ? "Fehler" : zuletzt > am ? "geprüft" : "abgeglichen"} {zeit}
    </button>
  );
}

// Knopf zum Teststand: heisst „Teststand merken“, solange keiner gemerkt ist, danach
// „Testdaten zurücksetzen“ (Patrick 29. November 2026: „das müsste ja vorher passieren“).
// Echtstart 16. Dezember 2026: nur bis 15. Dezember 2026, 20:00 Schweizer Zeit sichtbar
// (Patrick 15.12.: „nur den testknopf bis 20:00 herstellen“), danach verschwindet er von
// selbst; die Datenbank sperrt die Funktionen ab dann ebenfalls (sql/erp-echtstart-teststand-weg.sql).
// „TESTVERSION ERP“ auf den Drucken und das Schild „Testversion“ bleiben weg (1.1251.0).
export const TESTSTAND_BIS = Date.parse("2026-12-15T19:00:00Z");
function TeststandKnopf() {
  const [gemerkt, setGemerkt] = useState(null);
  const [offen, setOffen] = useState(() => Date.now() < TESTSTAND_BIS);
  const laden = () => alt.db.from("app_config").select("wert").eq("schluessel", "erp_teststand").maybeSingle()
    .then((r) => setGemerkt(!!(r && r.data && r.data.wert)), () => setGemerkt(false));
  useEffect(() => {
    laden();
    window.addEventListener("hofer-erp-teststand", laden);
    // jede Minute prüfen, damit der Knopf um 20:00 auch ohne Neuladen verschwindet
    const t = setInterval(() => setOffen(Date.now() < TESTSTAND_BIS), 60000);
    return () => { window.removeEventListener("hofer-erp-teststand", laden); clearInterval(t); };
  }, []);
  if (!offen) return null;
  // Ohne gemerkten Stand gibt es für Nicht-Admins nichts zu tun: merken dürfen nur Admins
  if (!gemerkt && !(alt.istAdmin && alt.istAdmin())) return null;
  return (
    <button type="button" className="erp-held__status erp-held__test" data-erp-teststand-knopf="" onClick={teststandOeffnen}
      title="Teststand merken und Testdaten zurücksetzen (nur bis 15.12.2026, 20:00)">{gemerkt ? "↺ Testdaten zurücksetzen" : "🧪 Teststand merken"}</button>
  );
}
