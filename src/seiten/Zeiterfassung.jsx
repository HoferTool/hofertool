// =================================================================
//  SEITE ZEITERFASSUNG (seit 1.626.0, Wunsch Patrick 18. November 2026:
//  „Zeiterfassungstool für die Mitarbeiter … auf den Handys und am PC
//  auch melden“, „jeder Mitarbeiter soll seine Zeiten sehen und managen
//  können“, „es gibt Stundenlöhner und Monatslöhner“)
//  Oben der grosse Knopf Kommen / Gehen, darunter Woche oder Monat mit
//  jedem Tag: Stempelungen, Ist, bei Monatslöhnern Soll und Differenz,
//  dazu der Saldo. Antippen eines Tages zeigt die Stempelungen zum
//  Ändern, Löschen und Nachtragen. Jede Änderung schreibt die Datenbank
//  in zeit_verlauf (Knopf „Verlauf“). Admins sehen dazu alle
//  Mitarbeiter, wer gerade da ist, und stellen je Person Lohnart,
//  Sollzeit, Pensum und Saldo-Übertrag ein. Nicht für Externe, Dienst
//  und Gerätekonten. Rechnung in src/daten/zeit.js.
// =================================================================
import { teilMerken } from "../teile/wiederherstellen.js";
import { useEffect, useState } from "react";
import { alt, useDaten, useGemerkt } from "../bruecke.jsx";
import {
  paareRechnen, tageRechnen, stand, stempeln, stempelLaden, uhrzeit, dauerText, tagVon,
  montag, tagePlus, ausFeldern, sollTag, abwesendeTage, freierTag, ferienStand, fehlerSuchen, feiertageEintragen, feiertageLaden, saldoRechnen, saldoVerlauf, stundenVerlauf, ferienStufenLaden, buchungenLaden, minutenJeFerientag, jubilaeen, STEMPELARTEN, stempelartName, BUCHUNGSARTEN, buchungsartName, buchungSichtbar } from "../daten/zeit.js";
import { zeitApp, istTerminal, terminalSetzen } from "./zeit/app.js";
import { feiertageOeffnen, stufenOeffnen } from "./zeit/Feiertage.jsx";
import { profilOeffnen } from "./zeit/Profil.jsx";
import Panel from "./zeit/Panel.jsx";
import { gesichtOeffnen } from "./zeit/GesichtEinlernen.jsx";
import { wlanOeffnen } from "./zeit/WlanLink.jsx";
import { stempelBildHolen, StempelBild, stempelBildDauer } from "./zeit/stempelBild.jsx";
import Auswertung from "./zeit/Auswertung.jsx";
import Kiosk from "./zeit/Kiosk.jsx";
import { WichtelNummer } from "./zeit/WichtelNummer.jsx";
import { wichtelZeit } from "../infoboard/wichtelZeit.js";
import { ABWESENHEITEN } from "../daten/abwesenheit.js";

const gemerkt = { reiter: "ich", person: null, ansicht: "woche", bezug: null, offen: null };
// Nach dem Neuladen wieder im selben Reiter und Unterreiter (Wunsch Patrick 25. November 2026)
teilMerken("zeit", () => ({ ...gemerkt }), (z) => { Object.assign(gemerkt, z); });
const WT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const LOHNART = { monat: "Monatslohn", stunde: "Stundenlohn" };
const ABW = { feiertag: "Feiertag (bezahlt)", ferien: "Ferien", kompensieren: "Kompensieren", militaer: "Militär/ZS", feuerwehr: "Feuerwehr", schule: "Schule", krankheit: "Krankheit", unfall: "Unfall" };

// Personen, die Zeiten erfassen: wie zeit_darf() in der Datenbank
function erfasst(p) {
  return p && p.is_active !== false && p.role !== "extern" && p.role !== "dienst" && !p.andere_nutzer;
}

async function personenLaden() {
  const r = await alt.zeitlimit(alt.db.from("profiles")
    .select("id, full_name, email, role, is_active, andere_nutzer, initialen, nur_zeit, ohne_passwort"), 10000, "Personen");
  return (r.data || []).filter((p) => (erfasst(p) || p.nur_zeit) && p.is_active !== false).sort((a, b) => alt.personName(a).localeCompare(alt.personName(b)));
}

async function einstLaden(personId) {
  const r = await alt.zeitlimit(alt.db.from("zeit_personen").select("*").eq("person_id", personId).maybeSingle(), 8000, "Zeit Person");
  return r.error ? null : r.data;
}

// Abwesenheiten der Planwand für diese Person. Die Datenbank sucht sie
// über den Namen und die Ferien-Namen (zeit_abwesenheiten), so sehen auch
// Konten nur für HOFERTIME ihre eigenen, ohne die Planwand lesen zu dürfen.
// Seit 1.641.0 mit Kennung und planwand (zeit_abwesenheiten_liste), damit
// ungeplante Krankheit, die nicht auf der Planwand steht, hier gelöscht
// werden kann; ohne das neue SQL wie vorher.
async function ferienLaden(personId, von, bis) {
  const holen = (fn) => alt.zeitlimit(alt.db.rpc(fn, { p_person: personId, p_von: von, p_bis: bis }),
    10000, "Ferien").then((x) => x, (e) => ({ error: e }));
  let r = await holen("zeit_abwesenheiten_liste");
  if (r.error || !Array.isArray(r.data)) r = await holen("zeit_abwesenheiten");
  return r.data || [];
}

function zeitraum(ansicht, bezug) {
  if (ansicht === "monat") {
    const von = new Date(bezug.getFullYear(), bezug.getMonth(), 1);
    return { von, bis: new Date(bezug.getFullYear(), bezug.getMonth() + 1, 1) };
  }
  const von = montag(bezug);
  return { von, bis: tagePlus(von, 7) };
}

function zeitraumText(ansicht, von) {
  if (ansicht === "monat") return von.toLocaleDateString("de-CH", { month: "long", year: "numeric" });
  const bis = tagePlus(von, 6);
  return "KW " + alt.kalenderwoche(alt.isoDatum(von)) + " · " + alt.kurzDatum(alt.isoDatum(von)) + " – " + alt.kurzDatum(alt.isoDatum(bis));
}

async function laden(personId, ansicht, bezugIso) {
  const bezug = alt.ausIso(bezugIso);
  const { von, bis } = zeitraum(ansicht, bezug);
  const [einst] = await Promise.all([einstLaden(personId), feiertageLaden()]);
  const startTag = (einst && einst.saldo_start_tag) || alt.isoDatum(new Date(new Date().getFullYear(), 0, 1));
  const abSaldo = alt.ausIso(startTag);
  const ab = abSaldo < von ? abSaldo : von;
  const morgen = tagePlus(new Date(), 1);
  const jahrEnde = alt.isoDatum(new Date(new Date().getFullYear(), 11, 31));
  const bisIso = alt.isoDatum(bis);
  // Ferien ab dem Jahr, für das der Übertrag im Profil steht, damit der
  // Rest der Vorjahre von selbst weiterläuft
  const ferienJahr = Number(einst && einst.ferien_jahr) || new Date().getFullYear();
  const ferienAb = [alt.plusTage(alt.isoDatum(ab), -30), ferienJahr + "-01-01"].sort()[0];
  const [stempelAlle, ferien, stufen, buchungen] = await Promise.all([
    stempelLaden(personId, ab.toISOString(), (bis > morgen ? bis : morgen).toISOString()),
    ferienLaden(personId, ferienAb, bisIso > jahrEnde ? bisIso : jahrEnde),
    ferienStufenLaden(),
    buchungenLaden(personId),
  ]);
  if (stempelAlle === null) return { fehlt: true };
  return { einst, stempelAlle, ferien, von, bis, stufen, buchungen };
}

export default function Zeiterfassung({ auffrischen }) {
  const admin = alt.zeitAdmin();
  const ich = alt.profil || {};
  const [reiter, setReiter] = useState(admin || gemerkt.reiter === "kiosk" ? gemerkt.reiter : "ich");
  const [person, setPerson] = useState(gemerkt.person);
  const [ansicht, setAnsicht] = useState(gemerkt.ansicht);
  const [bezug, setBezug] = useState(gemerkt.bezug || alt.isoDatum(new Date()));
  const [offen, setOffen] = useState(gemerkt.offen);
  useGemerkt(gemerkt, { reiter, person, ansicht, bezug, offen });

  // Stempel-Panel am iPad: nur Namen antippen und stempeln
  if (ich.zeit_terminal) return <><AppKopf name={alt.personName(ich)} panel /><Panel /></>;
  if (!erfasst(ich) && !admin && !ich.nur_zeit) {
    return <><h1 className="seitentitel">HOFERTIME</h1>
      <div className="karte karte--hinweis"><p>Mit diesem Konto werden keine Zeiten erfasst.</p></div></>;
  }
  const personId = reiter === "person" && person ? person.id : ich.id;
  const name = reiter === "person" && person ? alt.personName(person) : alt.personName(ich);

  const konto = reiter === "person" && person ? person : ich;
  return (
    <>
      {document.body.classList.contains("ze-app") ? <AppKopf name={alt.personName(ich)} /> : <h1 className="seitentitel">HOFERTIME</h1>}
      <div className="reiter ze-reiter">
          <button className={"reiter__knopf" + (reiter === "ich" ? " aktiv" : "")} id="ze-reiter-ich"
            onClick={() => setReiter("ich")}>Meine Zeiten</button>
          <button className={"reiter__knopf" + (reiter === "kiosk" ? " aktiv" : "")} id="ze-reiter-kiosk"
            onClick={() => setReiter("kiosk")}>Kiosk</button>
          {admin && <><button className={"reiter__knopf" + (reiter === "alle" ? " aktiv" : "")} id="ze-reiter-alle"
            onClick={() => setReiter("alle")}>Alle Mitarbeiter</button>
          <button className={"reiter__knopf" + (reiter === "auswertung" ? " aktiv" : "")} id="ze-reiter-auswertung"
            onClick={() => setReiter("auswertung")}>Auswertung</button>
          {person && <button className={"reiter__knopf" + (reiter === "person" ? " aktiv" : "")} id="ze-reiter-person"
            onClick={() => setReiter("person")}>{alt.personName(person)}</button>}</>}
        </div>
      {reiter === "kiosk" ? <Kiosk admin={admin} />
        : reiter === "auswertung" && admin ? <Auswertung auffrischen={auffrischen} />
        : reiter === "alle"
        ? <Alle auffrischen={auffrischen} oeffnen={(p) => { setPerson(p); setReiter("person"); setOffen(null); }} />
        : <Person key={personId} personId={personId} name={name} konto={konto} eigene={personId === ich.id} admin={admin}
            ansicht={ansicht} setAnsicht={setAnsicht} bezug={bezug} setBezug={setBezug}
            offen={offen} setOffen={setOffen} auffrischen={auffrischen} />}
    </>
  );
}

// Läuft die Uhr, jede halbe Minute neu zeichnen
function useTakt(an) {
  const [, setT] = useState(0);
  useEffect(() => {
    if (!an) return undefined;
    const t = setInterval(() => setT((x) => x + 1), 30000);
    return () => clearInterval(t);
  }, [an]);
}

// Eigener Kopf in der App HOFERTIME (ohne Kopfzeile und Menü des HoferTools)
function AppKopf({ name, panel }) {
  return (
    <header className="ze-appkopf">
      <img src="./logo-weiss.svg" alt="Hofer + Co" className="ze-appkopf__logo" />
      <b className="ze-appkopf__titel">HOFERTIME</b>
      <span className="ze-appkopf__name">{name}{istTerminal() ? " · Terminal" : ""}</span>
      <button className="knopf knopf--klein ze-appkopf__ab" id="ze-abmelden"
        onClick={() => (panel ? panelAbmelden() : istTerminal() && alt.jetztAbmelden ? alt.jetztAbmelden() : window.abmeldenFragen && window.abmeldenFragen())}>Abmelden</button>
    </header>);
}

// Nach dem Stempeln am Terminal: gross bestätigen, dann abmelden
function Bestaetigung({ b }) {
  useEffect(() => {
    const t = setTimeout(() => { if (alt.jetztAbmelden) alt.jetztAbmelden(); }, b.fehler && b.fehler.length ? 9000 : (b.bild ? stempelBildDauer(b.bild, b.art) : 4000));
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={"ze-bestaetigt ze-bestaetigt--" + b.art + (b.bild ? " ze-bestaetigt--bild" : "")} id="ze-bestaetigt" onClick={() => alt.jetztAbmelden && alt.jetztAbmelden()}>
      {b.bild ? <StempelBild name={b.bild} art={b.art} /> : <div className="ze-bestaetigt__haken">✓</div>}
      <div className="ze-bestaetigt__text">{b.art === "kommen" ? "Eingestempelt" : "Ausgestempelt"} {b.zeit}</div>
      <div className="ze-bestaetigt__name">{b.art === "kommen" ? "Guten Tag" : "Schönen Feierabend"}, {b.name}</div>
      {b.fehler && b.fehler.length > 0 && <div className="ze-bestaetigt__fehler">
        ⚠ Bitte korrigieren: {b.fehler.slice(0, 3).map((f) => alt.kurzDatum(f.tag) + " " + f.text).join(" · ")}{b.fehler.length > 3 ? " …" : ""}
        <div className="klein">Am Handy oder PC in HOFERTIME, oder hier nochmals anmelden.</div>
      </div>}
      <div className="klein">Wird abgemeldet …</div>
    </div>);
}

function Person({ personId, name, konto, eigene, admin, ansicht, setAnsicht, bezug, setBezug, offen, setOffen, auffrischen }) {
  const { daten, fehler, neu } = useDaten(() => laden(personId, ansicht, bezug), [personId, ansicht, bezug, auffrischen]);
  const [laeuft, setLaeuft] = useState(false);
  const [bestaetigt, setBestaetigt] = useState(null);
  const [animation, setAnimation] = useState(null);
  const [wichtel, setWichtel] = useState(false);
  useEffect(() => {
    if (!animation) return undefined;
    const t = setTimeout(() => setAnimation(null), stempelBildDauer(animation.bild, animation.art));
    return () => clearTimeout(t);
  }, [animation]);
  const jetzt = stand(daten && !daten.fehlt ? daten.stempelAlle : []);
  useTakt(jetzt.da);

  if (fehler && !daten) return <div className="karte karte--fehler"><p>{alt.fehlertext(fehler)}</p></div>;
  if (!daten) return <div className="laedt">Wird geladen …</div>;
  if (daten.fehlt) return <div className="karte karte--hinweis"><p>Die Zeiterfassung ist in der Datenbank noch nicht eingerichtet (sql/zeiterfassung.sql).</p></div>;

  const { einst, stempelAlle, ferien, von, bis, stufen, buchungen } = daten;
  const tage = tageRechnen(paareRechnen(stempelAlle), einst || null);
  const abw = feiertageEintragen(abwesendeTage(ferien), tage);
  const heute = alt.isoDatum(new Date());
  const monatslohn = !einst || einst.lohnart !== "stunde";
  const saldo = saldoRechnen(einst, stempelAlle, ferien, name, buchungen);
  const verlauf = saldo ? saldoVerlauf(einst, stempelAlle, ferien, buchungen) : new Map();

  const liste = [];
  for (let d = new Date(von); d < bis; d = tagePlus(d, 1)) liste.push(alt.isoDatum(d));
  let ist = 0, soll = 0;
  liste.forEach((d) => {
    ist += tage.get(d) ? tage.get(d).minuten : 0;
    if (d < heute) soll += sollTag(d, einst, abw);
  });
  const heuteMin = tage.get(heute) ? tage.get(heute).minuten : 0;
  // Stundenlohn: Stunden-Saldo je Tag, läuft über die Monate weiter und
  // sinkt nur mit „Auszahlung Stundenlohn“ (seit 1.1162.0, vorher ab dem
  // 1. jedes Monats bei 0, Wunsch Patrick 10. Dezember 2026)
  const stundenlohn = !!einst && einst.lohnart === "stunde";
  const aufgelaufen = stundenlohn ? stundenVerlauf(einst, stempelAlle, buchungen) : new Map();
  const spalte = saldo ? verlauf : aufgelaufen;
  const mitSpalte = !!saldo || stundenlohn;
  const zeileArt = saldo ? " ze-zeile--saldo" : (stundenlohn ? " ze-zeile--std" : "");

  async function knopf() {
    setLaeuft(true);
    const art = jetzt.da ? "gehen" : "kommen";
    const r = await stempeln(art, personId);
    setLaeuft(false);
    const bild = r && eigene ? await stempelBildHolen(personId) : null;
    if (r && eigene && istTerminal() && zeitApp) {
      setBestaetigt({ art, zeit: uhrzeit(r.zeit), name: name.split(" ")[0], fehler: fehlerListe, bild });
      return;
    }
    // Animation auch beim Stempeln am Handy oder PC, ohne Abmelden
    if (bild) setAnimation({ art, bild });
    if (r && fehlerListe.length) alt.meldung(fehlerListe.length + (fehlerListe.length === 1 ? " Sache stimmt" : " Sachen stimmen") + " noch nicht, siehe oben.", "warn");
    if (r) {
      alt.meldung((art === "kommen" ? "Eingestempelt " : "Ausgestempelt ") + uhrzeit(r.zeit) + (eigene ? "" : " für " + name) + ".", "gut");
      neu();
    }
  }

  // PDF „Tagessummen“ für die gezeigte Woche oder den Monat (seit 1.628.0)
  async function pdfMachen() {
    try {
      const { tagessummenPdf } = await import("./zeit/tagessummen.js");
      await tagessummenPdf([{ name, abteilung: einst && String(einst.abteilung || "").trim(), einst, stempel: stempelAlle, ferien, buchungen }],
        alt.isoDatum(von), alt.isoDatum(bis), stufen);
    } catch (f) { alt.meldung("PDF ging nicht: " + alt.fehlertext(f), "fehler"); }
  }

  const schieben = (n) => {
    const b = alt.ausIso(bezug);
    setBezug(alt.isoDatum(ansicht === "monat" ? new Date(b.getFullYear(), b.getMonth() + n, 1) : tagePlus(b, 7 * n)));
  };

  const jahr = new Date().getFullYear();
  const fe = ferienStand(einst, abw, jahr, heute, { stufen, buchungen });
  // Korrekturen und Auszahlungen sieht nur der Admin von HOFERTIME
  const sichtbar = admin ? (buchungen || []) : (buchungen || []).filter(buchungSichtbar);
  const gebuchtSicht = admin ? fe.gebucht : sichtbar.filter((b) => String(b.datum).startsWith(String(jahr))).reduce((x, b) => x + (Number(b.tage) || 0), 0);
  // Liste der Buchungen: bei Monatslohn in der Ferien-Kachel, bei Stundenlohn
  // in der Kachel Stunden-Saldo (dort gibt es kein Feriensaldo)
  const buchungsListe = sichtbar.length > 0 && <div className="ze-buchungen klein" id="ze-buchungen">
            {sichtbar.slice(-(admin ? 8 : 5)).map((b) => (
              <span key={b.id} className={"ze-buchung" + (b.art ? " ze-buchung--admin" : "")} data-ze-buchung-art={b.art || "umbuchung"}>
                {alt.kurzDatum(b.datum)}: {b.art ? buchungsartName(b.art) + " " : ""}
                {buchungText(b)}
                {b.notiz ? " · " + b.notiz : ""}
                {(admin || (eigene && !b.art)) && <button className="knopf knopf--klein knopf--still" aria-label="Buchung löschen" data-ze-umbuchung-weg={b.id} onClick={() => umbuchungWeg(b, neu, !admin)}>✕</button>}
              </span>))}
          </div>;
  const ersterStempel = stempelAlle[0] && tagVon(stempelAlle[0].zeit);
  const fehlerListe = fehlerSuchen(tage, einst, abw, heute, (einst && einst.saldo_start_tag) || ersterStempel);
  const zumTag = (d) => { setAnsicht("woche"); setBezug(d); setOffen(d); };
  return (
    <>
      {wichtel && <WichtelNummer zu={() => setWichtel(false)} />}
      {bestaetigt && <Bestaetigung b={bestaetigt} />}
      {animation && !bestaetigt && <div className={"ze-bestaetigt ze-bestaetigt--bild ze-bestaetigt--" + animation.art} id="ze-stempelbild" onClick={() => setAnimation(null)}>
        <StempelBild name={animation.bild} art={animation.art} />
      </div>}
      <section className={"karte ze-stempel" + (jetzt.da ? " ze-stempel--da" : "")}>
        <div className="ze-stempel__text">
          <div className="ze-stempel__name">{name}{einst ? <span className="klein"> · {LOHNART[einst.lohnart] || ""}</span> : null}</div>
          <div className="ze-stempel__stand" id="ze-stand">
            {jetzt.da ? "Eingestempelt seit " + uhrzeit(jetzt.letzte.zeit)
              : jetzt.letzte ? "Ausgestempelt · zuletzt " + alt.datumZeitKurz(jetzt.letzte.zeit) : "Noch nie gestempelt"}
          </div>
          <div className="klein">Heute {dauerText(heuteMin)}
            {saldo ? <> · Gleitzeit <b className={saldo.min < 0 ? "ze-minus" : "ze-plus"} id="ze-saldo">{dauerText(saldo.min)}</b></> : null}
          </div>
        </div>
        <button className={"ze-knopf " + (jetzt.da ? "ze-knopf--gehen" : "ze-knopf--kommen")} id="ze-knopf"
          disabled={laeuft} onClick={knopf}>{jetzt.da ? "Gehen" : "Kommen"}</button>
      </section>

      <div className="ze-leiste">
        <div className="ze-umschalter">
          <button className={"knopf knopf--klein" + (ansicht === "woche" ? " knopf--haupt" : "")} id="ze-woche"
            onClick={() => setAnsicht("woche")}>Woche</button>
          <button className={"knopf knopf--klein" + (ansicht === "monat" ? " knopf--haupt" : "")} id="ze-monat"
            onClick={() => setAnsicht("monat")}>Monat</button>
        </div>
        <div className="ze-blaettern">
          <button className="knopf knopf--klein" id="ze-zurueck" onClick={() => schieben(-1)}>‹</button>
          <b>{zeitraumText(ansicht, von)}</b>
          <button className="knopf knopf--klein" id="ze-vor" onClick={() => schieben(1)}>›</button>
          <button className="knopf knopf--klein" onClick={() => setBezug(heute)}>Heute</button>
        </div>
        <div className="ze-umschalter">
          <button className="knopf knopf--klein" id="ze-nachtragen" onClick={() => anwesendNachtragen(personId, heute, neu, stempelAlle)}>+ Nachtragen</button>
          <button className="knopf knopf--klein" id="ze-verlauf" onClick={() => verlaufZeigen(personId, name)}>Verlauf</button>
          <button className="knopf knopf--klein" id="ze-pdf" onClick={pdfMachen}>⬇ PDF</button>
          {(admin || eigene) && <button className="knopf knopf--klein" id="ze-gesicht-knopf" onClick={() => gesichtOeffnen(personId, name)}>🙂 Gesicht</button>}
          {eigene && konto && (konto.ohne_passwort || konto.nur_zeit) &&
            <button className="knopf knopf--klein" id="ze-pin-aendern" onClick={pinAendern}>🔑 PIN ändern</button>}
          {eigene && <button className="knopf knopf--klein" id="ze-wlan-knopf" onClick={wlanOeffnen}>📶 WLAN-Stempeln</button>}
          {eigene && wichtelZeit() && <button className="knopf knopf--klein ze-wichtel-knopf" id="ze-wichtel-knopf" onClick={() => setWichtel(true)}>🎁 Wichteln</button>}
          {admin && <button className="knopf knopf--klein" id="ze-einst" onClick={() => profilOeffnen(personId, name, einst, neu)}>👤 Profil</button>}
          {(admin || eigene) && monatslohn && <button className="knopf knopf--klein" id="ze-umbuchen" onClick={() => umbuchen(personId, name, einst, neu, !admin)}>⇄ Umbuchen</button>}
          {admin && einst && <button className="knopf knopf--klein" id="ze-buchung" onClick={() => buchungAnlegen(personId, name, einst, neu)}>＋ Buchung</button>}
          {admin && konto && konto.nur_zeit && <>
            <button className="knopf knopf--klein" id="ze-pin" onClick={() => pinSetzen(konto)}>PIN setzen</button>
            <button className="knopf knopf--klein knopf--gefahr" id="ze-konto-aus" onClick={() => kontoAus(konto)}>Konto deaktivieren</button>
          </>}
        </div>
      </div>

      {fehlerListe.length > 0 && <section className="karte ze-fehler" id="ze-fehler">
        <b>⚠ {fehlerListe.length === 1 ? "1 Sache stimmt nicht" : fehlerListe.length + " Sachen stimmen nicht"}</b>
        <div className="ze-fehler__liste">
          {fehlerListe.map((f) => (
            <button key={f.tag} className="ze-fehler__punkt" data-ze-fehler={f.tag} onClick={() => zumTag(f.tag)}>
              <b>{WT[alt.ausIso(f.tag).getDay()]} {alt.kurzDatum(f.tag)}</b> {f.text} <span className="klein">korrigieren ›</span>
            </button>))}
        </div>
      </section>}
      <section className="ze-kacheln">
        {monatslohn && saldo && <div className="karte ze-kachel">
          <span className="klein">Gleitzeit-Saldo</span>
          <b className={"ze-kachel__zahl " + (saldo.min < 0 ? "ze-minus" : "ze-plus")} id="ze-gleitzeit">{dauerText(saldo.min)}</b>
          <span className="klein">{saldo.ab ? "seit " + alt.kurzDatum(saldo.ab) : ""}</span>
        </div>}
        {stundenlohn && <div className="karte ze-kachel">
          <span className="klein">Stunden-Saldo</span>
          <b className="ze-kachel__zahl" id="ze-stunden-saldo">{dauerText(aufgelaufen.size ? [...aufgelaufen.values()].pop() : 0)}</b>
          <span className="klein">noch nicht ausbezahlt{aufgelaufen.size ? ", seit " + alt.kurzDatum([...aufgelaufen.keys()][0]) : ""}</span>
          {buchungsListe}
        </div>}
        {monatslohn && <div className="karte ze-kachel" id="ze-ferien">
          <span className="klein">Ferien {jahr}</span>
          <b className={"ze-kachel__zahl" + (fe.rest < 0 ? " ze-minus" : "")} id="ze-ferien-rest">{alt.zahlText(fe.rest)} Tage übrig</b>
          <span className="klein">Anspruch {alt.zahlText(fe.anspruch)}
            {fe.uebertrag ? " (Übertrag " + alt.zahlText(fe.uebertrag) + ")" : ""}
            {gebuchtSicht ? " (" + (admin ? "gebucht " : "umgebucht ") + (gebuchtSicht > 0 ? "+" : "") + alt.zahlText(gebuchtSicht) + ")" : ""}
            {" "}· bezogen {fe.bezogen} · geplant {fe.geplant}</span>
          {buchungsListe}
        </div>}
      </section>

      {saldo && <GleitzeitVerlauf verlauf={verlauf} liste={liste} heute={heute} zumTag={zumTag} />}
      {stundenlohn && <GleitzeitVerlauf verlauf={aufgelaufen} liste={liste} heute={heute} zumTag={zumTag}
        titel="Stunden-Saldo (bis zur Auszahlung)" />}

      <section className="karte ze-tage">
        <div className={"ze-zeile ze-zeile--kopf klein" + zeileArt}>
          <span>Tag</span><span>Stempelungen</span><span className="ze-zahl">Ist</span>
          {monatslohn && <><span className="ze-zahl">Soll</span><span className="ze-zahl">Diff.</span></>}
          {saldo && <span className="ze-zahl">Gleitzeit</span>}
          {stundenlohn && <span className="ze-zahl">Saldo</span>}
        </div>
        {liste.map((d) => {
          const t = tage.get(d);
          const s = d < heute ? sollTag(d, einst, abw) : (d === heute ? sollTag(d, einst, abw) : 0);
          const im = t ? t.minuten : 0;
          const frei = freierTag(d);
          const a = abw.get(d);
          const zukunft = d > heute;
          return (
            <div key={d} data-ze-tag={d}>
              <button className={"ze-zeile" + zeileArt + (d === heute ? " ze-zeile--heute" : "") + (frei ? " ze-zeile--frei" : "") + (t && t.fehler ? " ze-zeile--fehler" : "")}
                onClick={() => setOffen(offen === d ? null : d)} aria-expanded={offen === d}>
                <span><b>{WT[alt.ausIso(d).getDay()]}</b> {alt.kurzDatum(d)}</span>
                <span className="ze-paare">
                  {t ? t.paare.map((p, i) => (
                    <span key={i} className={"ze-paar" + (p.fehlt ? " ze-paar--fehlt" : "") + (p.laeuft ? " ze-paar--laeuft" : "") + (p.stempelart ? " ze-paar--art" : "")}
                      data-ze-paarart={p.stempelart || undefined}>
                      {p.kommen ? uhrzeit(p.kommen.zeit) : "?"}–{p.gehen ? uhrzeit(p.gehen.zeit) : (p.laeuft ? "jetzt" : "?")}
                      {p.stempelart ? " " + stempelartName(p.stempelart) : ""}
                    </span>)) : null}
                  {a ? <span className="ze-abw">{ABW[a] || a}</span> : null}
                  {/* Buchungen an diesem Tag (Umbuchung, Korrektur …), damit ein
                      Sprung der Gleitzeit in der Zeile erklärt ist. Die Person
                      sieht nur ihre Umbuchungen, der Admin alles (Patrick 19.11.2026). */}
                  {sichtbar.filter((b) => String(b.datum).slice(0, 10) === d).map((b) => (
                    <span key={"b" + b.id} className="ze-paar ze-paar--buchung" data-ze-buchung-tag={b.id}
                      title={b.notiz || undefined}>
                      {buchungsartName(b.art)}: {buchungText(b)}
                    </span>))}
                  {t && t.gutschrift ? <span className="ze-abw ze-gutschrift">Spätschicht +{dauerText(t.gutschrift)}</span> : null}
                  {t && t.aufgefuellt ? <span className="ze-abw ze-gutschrift" data-ze-aufgefuellt={d}>{t.auffuellName} +{dauerText(t.aufgefuellt)}</span> : null}
                  {t && t.spaetAus ? <span className="ze-abw ze-gutschrift ze-gutschrift--aus" data-ze-spaet-aus={d}>Spätschicht gelöscht</span> : null}
                  {t && t.fehler ? <span className="ze-hinweis">Stempelung fehlt</span> : null}
                </span>
                <span className="ze-zahl">{im ? dauerText(im) : ""}</span>
                {monatslohn && <>
                  <span className="ze-zahl klein">{s ? dauerText(s) : ""}</span>
                  <span className={"ze-zahl " + (im - s < 0 ? "ze-minus" : "ze-plus")}>{!zukunft && d !== heute && (s || im) ? dauerText(im - s) : ""}</span>
                </>}
                {mitSpalte && <span className={"ze-zahl ze-saldotag " + (saldo ? ((spalte.get(d) || 0) < 0 ? "ze-minus" : "ze-plus") : "")} data-ze-saldotag={d}>
                  {spalte.has(d) ? dauerText(spalte.get(d)) : ""}</span>}
              </button>
              {offen === d && <TagOffen tag={d} stempel={stempelAlle.filter((x) => tagVon(x.zeit) === d)} personId={personId} neu={neu}
                abwesend={(ferien || []).filter((f) => f.id && (alt.ferienTage || alt.arbeitstage)(f.von, Number(f.tage) || 1).includes(d))}
                alle={stempelAlle} tagInfo={t} soll={sollTag(d, einst, abw)} einst={einst} spaetDarf={admin}
                abwesendDarf={admin || eigene} selbst={!admin} planName={planName(einst, konto, name)} />}
            </div>);
        })}
        <div className={"ze-zeile ze-zeile--summe" + zeileArt}>
          <b>Total</b><span />
          <b className="ze-zahl" id="ze-ist">{dauerText(ist)}</b>
          {monatslohn && <>
            <b className="ze-zahl">{dauerText(soll)}</b>
            <b className={"ze-zahl " + (ist - soll < 0 ? "ze-minus" : "ze-plus")}>{dauerText(ist - (soll + (tage.get(heute) && liste.includes(heute) ? 0 : 0)))}</b>
          </>}
          {mitSpalte && <span />}
        </div>
      </section>
      {monatslohn && <p className="klein ze-erklaerung">
        Soll je Arbeitstag {dauerText(einst ? (einst.soll_woche_h * einst.pensum / 100 / 5) * 60 : 0)}
        {einst ? " (" + alt.zahlText(Number(einst.soll_woche_h)) + " h Woche, " + alt.zahlText(Number(einst.pensum)) + " %)" : " · noch keine Sollzeit eingestellt"}.
        Kein Soll an Wochenenden, Feiertagen, Betriebsferien und bei Ferien, Militär oder Feuerwehr auf der Planwand. Heute zählt das Soll erst, wenn es erreicht ist: die Gleitzeit steigt erst darüber.
        {saldo && saldo.ab ? " Saldo ab " + alt.kurzDatum(saldo.ab) + "." : ""}
      </p>}
    </>
  );
}

// Gleitzeit-Verlauf als Linie für den gezeigten Zeitraum (seit 1.633.0).
// Jeder Punkt ist der Stand am Ende des Tages, antippen springt zum Tag.
function GleitzeitVerlauf({ verlauf, liste, heute, zumTag, titel }) {
  const tage = liste.filter((d) => verlauf.has(d));
  // Am Montag hat die Woche erst einen Tag: dann den letzten Stand davor
  // dazunehmen, sonst fehlte die Grafik am Wochenanfang (seit 1.734.1).
  if (tage.length === 1) {
    const vorher = [...verlauf.keys()].filter((d) => d < tage[0]).sort();
    if (vorher.length) tage.unshift(vorher[vorher.length - 1]);
  }
  if (tage.length < 2) return null;
  const werte = tage.map((d) => verlauf.get(d));
  const B = 720, H = 160, RL = 56, RR = 12, RO = 12, RU = 22;
  const lo = Math.min(0, ...werte), hi = Math.max(0, ...werte);
  const span = hi - lo || 60;
  const x = (i) => RL + (i * (B - RL - RR)) / (tage.length - 1);
  const y = (v) => RO + ((hi - v) * (H - RO - RU)) / span;
  const pfad = werte.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join(" ");
  const aenderung = werte[werte.length - 1] - werte[0];
  const zeigen = tage.length <= 10 ? tage.map((_, i) => i) : [0, Math.floor(tage.length / 2), tage.length - 1];
  return (
    <section className="karte ze-verlauf" id="ze-verlauf">
      <div className="ze-verlauf__kopf">
        <b>{titel || "Gleitzeit-Verlauf"}</b>
        <span className="klein">von {dauerText(werte[0])} am {alt.kurzDatum(tage[0])} auf {dauerText(werte[werte.length - 1])}
          {tage[tage.length - 1] === heute ? " heute" : " am " + alt.kurzDatum(tage[tage.length - 1])}
          {" · "}<b className={aenderung < 0 ? "ze-minus" : "ze-plus"}>{aenderung > 0 ? "+" : ""}{dauerText(aenderung)}</b></span>
      </div>
      <svg viewBox={"0 0 " + B + " " + H} className="ze-verlauf__bild" role="img" aria-label={(titel || "Gleitzeit") + " je Tag"}>
        <line x1={RL} x2={B - RR} y1={y(0)} y2={y(0)} className="ze-verlauf__null" />
        <text x={RL - 6} y={y(hi) + 4} textAnchor="end" className="ze-verlauf__achse">{dauerText(hi)}</text>
        {lo < 0 && <text x={RL - 6} y={y(lo) + 4} textAnchor="end" className="ze-verlauf__achse">{dauerText(lo)}</text>}
        {hi !== 0 && lo !== 0 && <text x={RL - 6} y={y(0) + 4} textAnchor="end" className="ze-verlauf__achse">0:00</text>}
        <path d={pfad} className="ze-verlauf__linie" />
        {werte.map((v, i) => (
          <circle key={tage[i]} cx={x(i)} cy={y(v)} r={tage.length > 40 ? 2.5 : 4} className={"ze-verlauf__punkt" + (v < 0 ? " ze-verlauf__punkt--minus" : "")}
            onClick={() => zumTag(tage[i])}><title>{alt.kurzDatum(tage[i])}: {dauerText(v)}</title></circle>))}
        {zeigen.map((i) => (
          <text key={"t" + i} x={x(i)} y={H - 6} textAnchor="middle" className="ze-verlauf__achse">{alt.kurzDatum(tage[i])}</text>))}
      </svg>
    </section>);
}

function TagOffen({ tag, stempel, personId, neu, abwesendDarf, selbst, planName: wer, alle, tagInfo, soll, abwesend, einst, spaetDarf }) {
  const rest = soll - (tagInfo ? tagInfo.minuten : 0);
  const gearbeitet = tagInfo && tagInfo.paare.some((p) => !p.stempelart && p.kommen);
  return (
    <div className="ze-offen">
      {stempel.length ? stempel.map((s) => (
        <div key={s.id} className="ze-eintrag" data-ze-stempel={s.id}>
          <b className={s.art === "kommen" ? "ze-plus" : "ze-minus"}>{s.art === "kommen" ? "Kommen" : "Gehen"}</b>
          <b>{uhrzeit(s.zeit)}</b>
          {s.stempelart ? <span className="ze-abw">{stempelartName(s.stempelart)}</span> : null}
          <span className="klein">{[quelleText(s.quelle), s.notiz, s.geaendert_am ? "geändert " + alt.datumZeitKurz(s.geaendert_am) : ""].filter(Boolean).join(" · ")}</span>
          <button className="knopf knopf--klein" onClick={() => aendern(s, neu)}>Ändern</button>
          <button className="knopf knopf--klein knopf--gefahr" onClick={() => loeschen(s, neu)}>Löschen</button>
        </div>)) : <p className="klein">Keine Stempelungen.</p>}
      {(abwesend || []).map((f) => (
        <div key={f.id} className="ze-eintrag" data-ze-abwesenheit={f.id}>
          <b>{ABW[f.abwesenheit || "ferien"] || f.abwesenheit}</b>
          <span className="klein">{[(Number(f.tage) || 1) > 1 ? "ab " + alt.kurzDatum(f.von) + ", " + f.tage + " Tage" : "",
            f.planwand === false ? "nicht auf der Planwand" : "auf der Planwand", f.note].filter(Boolean).join(" · ")}</span>
          {abwesendDarf && <button className="knopf knopf--klein" data-ze-abw-aendern onClick={() => abwesenheitAendern(personId, f, neu, selbst)}>Ändern</button>}
          {abwesendDarf && <button className="knopf knopf--klein knopf--gefahr" data-ze-abw-loeschen onClick={() => abwesenheitLoeschen(personId, f, neu, selbst)}>Löschen</button>}
        </div>))}
      <div className="ze-offen__knoepfe">
        <button className="knopf knopf--klein knopf--haupt" data-ze-anwesend onClick={() => anwesendNachtragen(personId, tag, neu, alle)}>+ Anwesend von – bis</button>
        {gearbeitet && rest > 0 && <button className="knopf knopf--klein" data-ze-rest onClick={() => restVomTag(personId, tag, neu, tagInfo, rest)}>
          Rest vom Tag ({dauerText(rest)}) …</button>}
        <button className="knopf knopf--klein" data-ze-einzeln onClick={() => nachtragen(personId, tag, neu)}>Einzelne Stempelung</button>
        {abwesendDarf && <button className="knopf knopf--klein" data-ze-abwesend onClick={() => abwesendEintragen(wer, tag, neu, selbst)}>Abwesend …</button>}
        {spaetDarf && tagInfo && tagInfo.gutschrift > 0 && <button className="knopf knopf--klein knopf--gefahr" data-ze-spaet-loeschen
          onClick={() => spaetSetzen(personId, einst, tag, true, tagInfo.gutschrift, neu)}>Spätschicht löschen</button>}
        {spaetDarf && tagInfo && tagInfo.spaetAus > 0 && <button className="knopf knopf--klein" data-ze-spaet-zurueck
          onClick={() => spaetSetzen(personId, einst, tag, false, tagInfo.spaetAus, neu)}>Spätschicht wieder rechnen</button>}
      </div>
    </div>
  );
}

// ---------- Abwesend eintragen ----------
// Wunsch Patrick 18. November 2026 („ja“ auf den Vorschlag, krank oder
// kompensieren auch direkt in HOFERTIME einzutragen): schreibt einen
// Eintrag in die Ferienzeile der Planwand (vacations), dieselbe Quelle wie
// sonst, damit es nur eine Wahrheit gibt. Name wie auf der Planwand: der
// erste Name aus „Namen auf der Planwand“ im Profil, sonst der volle Name.
function planName(einst, konto, name) {
  const n = einst && Array.isArray(einst.ferien_namen) && einst.ferien_namen.find(Boolean);
  return n || (konto && konto.full_name) || name;
}

// Seit 1.629.0 (Wunsch Patrick 18. November 2026: „die Benutzer sollen
// auch an einem Tag Abwesenheitsarten eintragen können“) auch für sich
// selbst, auch mit reinem HOFERTIME-Konto: dann über die Funktion
// zeit_abwesend_eintragen in der Datenbank (sql/hofertime-4.sql), die nur
// für die angemeldete Person schreibt; ändern und löschen bleibt beim Admin.
// Wiederholen (seit 1.714.0, Wunsch Patrick 23. November 2026: „eine
// Option, dass man auch Wiederholungen machen kann, bsp für Schule“):
// jede Woche oder alle 2 Wochen bis zu einem Datum; jede Wiederholung
// wird ein eigener Eintrag wie von Hand (ändern und löschen einzeln),
// höchstens 60 Wiederholungen. Fällt ein Termin aufs Wochenende, rückt
// er auf den nächsten Arbeitstag.
const WIEDERHOLEN = [["nie", "Nicht wiederholen"], ["1", "Jede Woche"], ["2", "Alle 2 Wochen"], ["4", "Alle 4 Wochen"]];

// Schulferien der kantonalen Berufsfach- und Mittelschulen Solothurn
// (Ferienpläne des Amts für Berufsbildung, so.ch, gelesen am 23. November
// 2026). Bei Art Schule fallen Wiederholungen in diesen Ferien weg
// (Wunsch Patrick 23. November 2026: „nach Solothurn Schulferien
// erkennt und nur Schultage abrechnet, in Ferien nix“). Neue Schuljahre
// hier nachtragen, sobald der Kanton sie veröffentlicht.
const SCHULFERIEN_SO = [
  ["2026-09-28", "2026-10-16"], ["2026-12-21", "2027-01-01"], ["2027-02-08", "2027-02-19"],
  ["2027-04-12", "2027-04-23"], ["2027-07-12", "2027-08-13"],
  ["2027-10-04", "2027-10-22"], ["2027-12-27", "2028-01-07"], ["2028-02-07", "2028-02-18"],
  ["2028-04-10", "2028-04-21"], ["2028-07-10", "2028-08-11"],
];
const SCHULFERIEN_BIS = "2028-08-11";
const inSchulferien = (d) => SCHULFERIEN_SO.some(([a, b]) => d >= a && d <= b);
const WOCHENTAGE = [["", "Wie erster Tag"], ["1", "Montag"], ["2", "Dienstag"], ["3", "Mittwoch"], ["4", "Donnerstag"], ["5", "Freitag"]];

function wiederholTage(von, alle, bis, wochentag, ohneFerien) {
  if (!alle) return [von];
  let d = von;
  if (wochentag) {
    const wt = (x) => new Date(x + "T12:00:00").getDay();
    while (wt(d) !== wochentag) d = alt.plusTage(d, 1);
  }
  const liste = [];
  for (; d <= bis && liste.length < 60; d = alt.plusTage(d, 7 * alle)) {
    if (ohneFerien && inSchulferien(d)) continue;
    const t = alt.naechsterArbeitstag(d);
    if (t <= bis && !liste.includes(t)) liste.push(t);
  }
  return liste;
}

async function abwesendEintragen(wer, tag, neu, selbst) {
  const w = await alt.dialogFelder({
    titel: selbst ? "Abwesend eintragen" : "Abwesend " + wer,
    text: "Erscheint auch auf der Planwand, ausser Schule und ungeplante Krankheit: die zählen nur hier und lassen sich hier wieder löschen. Schule mit Wiederholen lässt die Schulferien Solothurn (Berufsfachschulen) aus.",
    felder: [
      { name: "art", label: "Art", wert: "krankheit", auswahl: ABWESENHEITEN.map((a) => [a.id, a.name]) },
      { name: "von", label: "Erster Tag", typ: "date", wert: tag, pflicht: true },
      { name: "tage", label: "Anzahl Arbeitstage", wert: "1", ziffern: true, pflicht: true },
      { name: "notiz", label: "Notiz (freiwillig)", wert: "" },
      { name: "wdh", label: "Wiederholen (z. B. Schule)", wert: "nie", auswahl: WIEDERHOLEN },
      { name: "wt", label: "Am Wochentag (nur mit Wiederholen)", wert: "", auswahl: WOCHENTAGE },
      { name: "bis", label: "Wiederholen bis (nur mit Wiederholen)", typ: "date", wert: "" },
      { name: "geplant", label: "Krankheit geplant (z. B. Operation): auch auf der Planwand zeigen", typ: "haken", wert: false },
    ],
    bestaetigen: "Eintragen" });
  if (!w) return;
  const tage = Math.round(Number(String(w.tage).replace(",", ".")));
  if (!w.von || !(tage >= 1 && tage <= 260)) { alt.meldung("Erster Tag und Anzahl Tage prüfen.", "warn"); return; }
  const alle = w.wdh && w.wdh !== "nie" ? Number(w.wdh) : 0;
  if (alle && (!w.bis || w.bis < w.von)) { alt.meldung("Bei Wiederholen bitte „Wiederholen bis“ eintragen (nach dem ersten Tag).", "warn"); return; }
  if (alle && tage > 7 * alle) { alt.meldung("Die Abwesenheit ist länger als der Abstand der Wiederholung.", "warn"); return; }
  const schule = alle && w.art === "schule";
  const termine = wiederholTage(alle ? w.von : (alt.ferienStart || alt.naechsterArbeitstag)(w.von), alle, w.bis, Number(w.wt) || 0, schule);
  if (schule && w.bis > SCHULFERIEN_BIS)
    alt.meldung("Schulferien Solothurn sind erst bis " + alt.kurzDatum(SCHULFERIEN_BIS) + " bekannt, danach wird jede Woche eingetragen.", "warn");
  if (!termine.length) { alt.meldung("Kein Arbeitstag bis zum Enddatum.", "warn"); return; }
  const artName = (ABWESENHEITEN.find((a) => a.id === w.art) || {}).name || w.art;
  const notiz = String(w.notiz || "").trim() || null;
  const fertig = (n) => {
    alt.meldung(n > 1 ? artName + " " + n + "-mal eingetragen." : artName + " eingetragen.", "gut");
    neu();
  };
  if (selbst) {
    if (tage > 60) { alt.meldung("Höchstens 60 Tage auf einmal.", "warn"); return; }
    let n = 0;
    for (const von of termine) {
      let r = await alt.db.rpc("zeit_abwesend_neu", { p_von: von, p_tage: tage, p_art: w.art, p_notiz: notiz, p_geplant: !!w.geplant });
      if (r.error && /zeit_abwesend_neu|schema cache/i.test(r.error.message || ""))
        r = await alt.db.rpc("zeit_abwesend_eintragen", { p_von: von, p_tage: tage, p_art: w.art, p_notiz: notiz });
      if (r.error) {
        const fehlt = /zeit_abwesend_eintragen|function|schema cache/i.test(r.error.message || "");
        alt.meldung(fehlt ? "Selbst eintragen ist noch nicht eingerichtet. Bitte einem Admin melden."
          : "Nicht eingetragen" + (n ? " ab " + alt.kurzDatum(von) + " (" + n + " schon eingetragen)" : "") + ": " + alt.fehlertext(r.error), "fehler");
        if (n) neu();
        return;
      }
      n++;
    }
    fertig(n);
    return;
  }
  // Ungeplante Krankheit nicht auf die Planwand (seit 1.641.0)
  const aufPlanwand = w.art !== "schule" && (w.art !== "krankheit" || !!w.geplant);
  const ids = [];
  for (const von of termine) {
    const zeile = aufPlanwand ? await freieZeile(von, tage) : 1;
    const zeileDaten = { person: wer, von, tage, zeile, note: notiz, abwesenheit: w.art, genehmigt: true };
    let r = await alt.db.from("vacations").insert({ ...zeileDaten, planwand: aufPlanwand }).select("id");
    if (r.error && /planwand/i.test(r.error.message || "")) {
      if (!aufPlanwand) { alt.meldung("Krankheit ohne Planwand ist in der Datenbank noch nicht eingerichtet (sql/hofertime-8-krank-planwand.sql).", "fehler"); break; }
      r = await alt.db.from("vacations").insert(zeileDaten).select("id");
    }
    if (r.error) { alt.meldung("Nicht eingetragen ab " + alt.kurzDatum(von) + ": " + alt.fehlertext(r.error), "fehler"); break; }
    const id = r.data && r.data[0] && r.data[0].id;
    if (id) ids.push(id);
  }
  if (ids.length) alt.merkeSchritt(artName + " von " + wer, ids.map((id) => alt.rueckWeg("vacations", { id })));
  if (ids.length === termine.length) fertig(ids.length);
  else if (ids.length) neu();
}

// Eingetragene Abwesenheiten ändern und löschen, auch nachträglich
// (seit 1.649.0, Wunsch Patrick 19. November 2026: „eingetragene
// abwesenheiten müssen geändert werden können, auch nachträglich“), alle
// Einträge der Person, auch die auf der Planwand. Über Funktionen in der
// Datenbank (sql/hofertime-10-abwesenheit-aendern.sql), damit auch die
// Person selbst mit reinem HOFERTIME-Konto darf. Rückgängig nur für den
// Admin, der die Tabelle direkt schreiben darf.
async function abwesenheitAendern(personId, f, neu, selbst) {
  const art = f.abwesenheit || "ferien";
  const w = await alt.dialogFelder({
    titel: "Abwesenheit ändern",
    text: "Gilt auch für die Planwand. Schule und ungeplante Krankheit stehen nicht auf der Planwand.",
    felder: [
      { name: "art", label: "Art", wert: art, auswahl: ABWESENHEITEN.map((a) => [a.id, a.name]) },
      { name: "von", label: "Erster Tag", typ: "date", wert: f.von, pflicht: true },
      { name: "tage", label: "Anzahl Arbeitstage", wert: String(Number(f.tage) || 1), ziffern: true, pflicht: true },
      { name: "notiz", label: "Notiz (freiwillig)", wert: f.note || "" },
      { name: "geplant", label: "Krankheit geplant (z. B. Operation): auch auf der Planwand zeigen", typ: "haken", wert: art === "krankheit" && f.planwand !== false },
    ],
    bestaetigen: "Speichern" });
  if (!w) return;
  const tage = Math.round(Number(String(w.tage).replace(",", ".")));
  if (!w.von || !(tage >= 1 && tage <= 260)) { alt.meldung("Erster Tag und Anzahl Tage prüfen.", "warn"); return; }
  const von = (alt.ferienStart || alt.naechsterArbeitstag)(w.von);
  const vorher = selbst ? [] : await alt.rueckSichern("vacations", { id: f.id });
  const r = await alt.db.rpc("zeit_abwesenheit_aendern", { p_person: personId, p_id: f.id, p_von: von, p_tage: tage,
    p_art: w.art, p_notiz: String(w.notiz || "").trim() || null, p_geplant: !!w.geplant });
  if (r.error) {
    alt.meldung(/zeit_abwesenheit_aendern|function|schema cache/i.test(r.error.message || "")
      ? "Ändern ist in der Datenbank noch nicht eingerichtet (sql/hofertime-10-abwesenheit-aendern.sql)."
      : "Nicht geändert: " + alt.fehlertext(r.error), "fehler");
    return;
  }
  const name = ABW[w.art] || w.art;
  if (vorher[0]) {
    const { id, ...alte } = vorher[0];
    alt.merkeSchritt(name + " geändert", alt.rueckSetz("vacations", alte, { id }));
  }
  alt.meldung(name + " geändert.", "gut");
  neu();
}

// ---------- Spätschicht eines Tages löschen ----------
// Wunsch Patrick 29. November 2026: „Ein Spätschicht-Eintrag soll auch
// gelöscht werden können.“ Die Gutschrift wird immer neu gerechnet, darum
// merkt sich zeit_personen.spaet_aus die Tage, an denen sie nicht gilt.
// Nur der Admin von HOFERTIME (Regel in der Datenbank), mit Rückgängig.
async function spaetSetzen(personId, einst, tag, weg, minuten, neu) {
  if (!einst) { alt.meldung("Kein Profil für diese Person.", "fehler"); return; }
  if (weg && !await alt.nachfragen({ titel: "Spätschicht löschen?", text: "Die Gutschrift +" + dauerText(minuten) + " am "
    + alt.kurzDatum(tag) + " wird nicht mehr gerechnet.", bestaetigen: "Löschen", gefahr: true })) return;
  const vorher = await alt.rueckSichern("zeit_personen", { person_id: personId });
  const liste = (Array.isArray(einst.spaet_aus) ? einst.spaet_aus : []).filter((x) => x !== tag);
  if (weg) liste.push(tag);
  liste.sort();
  const r = await alt.db.from("zeit_personen").update({ spaet_aus: liste }).eq("person_id", personId);
  if (r.error) {
    alt.meldung(/spaet_aus/.test(r.error.message || "")
      ? "Spätschicht löschen ist in der Datenbank noch nicht eingerichtet (sql/hofertime-22-spaet-loeschen.sql)."
      : "Nicht gespeichert: " + alt.fehlertext(r.error), "fehler");
    return;
  }
  if (vorher.length) alt.merkeSchritt(weg ? "Spätschicht gelöscht" : "Spätschicht wieder gerechnet", alt.rueckSetz("zeit_personen", { spaet_aus: (vorher[0] && vorher[0].spaet_aus) || [] }, { person_id: personId }));
  alt.meldung(weg ? "Spätschicht am " + alt.kurzDatum(tag) + " gelöscht." : "Spätschicht am " + alt.kurzDatum(tag) + " wird wieder gerechnet.", "gut");
  neu();
}

async function abwesenheitLoeschen(personId, f, neu, selbst) {
  const name = ABW[f.abwesenheit || "ferien"] || f.abwesenheit;
  if (!await alt.nachfragen({ titel: name + " löschen?", text: name + " ab " + alt.kurzDatum(f.von) + ((Number(f.tage) || 1) > 1 ? ", " + f.tage + " Tage," : "")
    + " wird gelöscht" + (f.planwand === false ? "." : ", auch auf der Planwand."), bestaetigen: "Löschen", gefahr: true })) return;
  const vorher = selbst ? [] : await alt.rueckSichern("vacations", { id: f.id });
  const r = await alt.db.rpc("zeit_abwesenheit_loeschen", { p_person: personId, p_id: f.id });
  if (r.error) {
    alt.meldung(/nicht gefunden/i.test(r.error.message || "") && f.planwand !== false
      ? "Löschen von Einträgen auf der Planwand ist in der Datenbank noch nicht eingerichtet (sql/hofertime-10-abwesenheit-aendern.sql)."
      : "Nicht gelöscht: " + alt.fehlertext(r.error), "fehler");
    return;
  }
  if (vorher.length) alt.merkeSchritt(name + " gelöscht", alt.rueckRein("vacations", vorher));
  alt.meldung(name + " gelöscht.", "gut");
  neu();
}

// Erste Ferienzeile ohne Überschneidung, wie freieFerienZeile auf der
// Planwand; hier frisch geladen, weil die Planwand nicht offen sein muss.
async function freieZeile(von, tage) {
  const tagePlan = (alt.ferienTage || alt.arbeitstage)(von, tage);
  const ab = alt.plusTage(von, -120);
  const r = await alt.zeitlimit(alt.db.from("vacations").select("zeile, von, tage").gte("von", ab).lte("von", tagePlan[tagePlan.length - 1]), 8000, "Ferien")
    .catch(() => ({ data: [] }));
  const alle = r.data || [];
  const hoechste = Math.max(5, ...alle.map((f) => Number(f.zeile) || 1));
  for (let z = 1; z <= hoechste + 1; z++) {
    const belegt = alle.some((f) => (Number(f.zeile) || 1) === z && (alt.ferienTage || alt.arbeitstage)(f.von, f.tage || 1).some((t) => tagePlan.includes(t)));
    if (!belegt) return z;
  }
  return hoechste + 1;
}

const QUELLEN = { handy: "Handy/Tablet", pc: "PC", terminal: "Terminal", nachgetragen: "nachgetragen", import: "übernommen" };
function quelleText(q) { return QUELLEN[q] || q || ""; }

function stempelFelder(s, tag) {
  return [
    { name: "art", label: "Art", wert: s ? s.art : "kommen", auswahl: [["kommen", "Kommen"], ["gehen", "Gehen"]] },
    { name: "datum", label: "Datum", typ: "date", wert: s ? tagVon(s.zeit) : tag, pflicht: true },
    { name: "zeit", label: "Uhrzeit", typ: "time", wert: s ? uhrzeit(s.zeit) : "", pflicht: true },
    { name: "stempelart", label: "Stempelart", wert: s ? s.stempelart || "" : "", auswahl: STEMPELARTEN.map((a) => [a.id, a.name]) },
    { name: "notiz", label: "Grund / Notiz (freiwillig)", wert: s ? s.notiz || "" : "", platzhalter: "z.B. Stempeln vergessen" },
  ];
}

// Ohne die Spalte stempelart (sql/hofertime-7-stempelart.sql noch nicht
// eingespielt) geht Arbeit weiter, eine andere Art meldet es verständlich.
function ohneArtSpalte(e) { return /stempelart/i.test(String((e && e.message) || "")); }

// Anwesend von – bis (seit 1.640.0, Wunsch Patrick 19. November 2026:
// „Stempelfunktion für anwesend von bis anstelle von einzelnen
// Stempelungen, wenn man etwas nachtragen will“): legt Kommen und Gehen
// in einem Zug an, beide mit derselben Stempelart; ein Rückgängig für beide.
async function anwesendNachtragen(personId, tag, neu, alle) {
  const w = await alt.dialogFelder({ titel: "Anwesend nachtragen", felder: [
    { name: "datum", label: "Datum", typ: "date", wert: tag, pflicht: true },
    { name: "von", label: "Von", typ: "time", wert: "", pflicht: true },
    { name: "bis", label: "Bis", typ: "time", wert: "", pflicht: true },
    { name: "stempelart", label: "Stempelart", wert: "", auswahl: STEMPELARTEN.map((a) => [a.id, a.name]) },
    { name: "notiz", label: "Grund / Notiz (freiwillig)", wert: "", platzhalter: "z.B. Stempeln vergessen" },
  ], bestaetigen: "Speichern" });
  if (!w) return;
  const von = ausFeldern(w.datum, w.von);
  const bis = ausFeldern(w.datum, w.bis);
  if (!von || !bis) { alt.meldung("Datum, Von und Bis prüfen.", "warn"); return; }
  if (new Date(bis) <= new Date(von)) { alt.meldung("Bis muss nach Von sein.", "warn"); return; }
  // Überschneidung mit schon erfassten Paaren dieses Tages
  const tagPaare = paareRechnen((alle || []).filter((x) => tagVon(x.zeit) === w.datum)).filter((p) => p.kommen && p.gehen);
  const ms = (x) => new Date(x).getTime();
  const kreuzt = tagPaare.find((p) => ms(p.kommen.zeit) < ms(bis) && ms(p.gehen.zeit) > ms(von));
  if (kreuzt) {
    alt.meldung("Überschneidet sich mit " + uhrzeit(kreuzt.kommen.zeit) + "–" + uhrzeit(kreuzt.gehen.zeit) + ". Bitte zuerst dort ändern.", "warn");
    return;
  }
  await paarEinfuegen(personId, von, bis, w.stempelart || "", w.notiz, "Anwesend nachtragen", neu);
}

async function paarEinfuegen(personId, von, bis, art, notiz, text, neu, vorher) {
  const zeile = (a, zeit) => {
    const z = { person_id: personId, art: a, zeit, quelle: "nachgetragen", notiz: String(notiz || "").trim() || null };
    if (art) z.stempelart = art;
    return z;
  };
  const zeilen = (vorher || []).concat([zeile("kommen", von), zeile("gehen", bis)]);
  const r = await alt.db.from("zeit_stempel").insert(zeilen).select("id");
  if (r.error) {
    alt.meldung(ohneArtSpalte(r.error) ? "Stempelart ist in der Datenbank noch nicht eingerichtet. Bitte einem Admin melden." : alt.fehlertext(r.error), "fehler");
    return false;
  }
  alt.merkeSchritt(text, (r.data || []).map((x) => alt.rueckWeg("zeit_stempel", { id: x.id })));
  alt.meldung("Gespeichert.", "gut");
  neu();
  return true;
}

// Rest vom Tag (seit 1.640.0, Wunsch Patrick 19. November 2026: „wenn
// jemand angefangen hat zu arbeiten und dann wegen krank oder so nach
// Hause muss, … Rest vom Tag mit krank etc. ausfüllen bis auf Sollzeit“):
// ab dem Gehen ein Paar mit der gewählten Art, so lang, dass der Tag
// die Sollzeit erreicht. Ist die Person noch eingestempelt, kommt das
// Gehen zur gewählten Zeit gleich dazu.
async function restVomTag(personId, tag, neu, t, rest) {
  const laeuft = t.paare.find((p) => p.laeuft);
  const letzte = t.paare.filter((p) => p.gehen).map((p) => p.gehen.zeit).sort((a, b) => new Date(a) - new Date(b)).pop();
  const vorschlag = laeuft ? uhrzeit(new Date().toISOString()) : (letzte ? uhrzeit(letzte) : "");
  const w = await alt.dialogFelder({ titel: "Rest vom Tag",
    text: "Füllt den Tag bis zur Sollzeit auf. Noch " + dauerText(rest) + (laeuft ? ". Du bist noch eingestempelt, das Gehen kommt zur Uhrzeit unten dazu." : "."),
    felder: [
      { name: "stempelart", label: "Grund", wert: "krankheit", auswahl: STEMPELARTEN.filter((a) => a.id).map((a) => [a.id, a.name]) },
      { name: "ab", label: laeuft ? "Gegangen um" : "Ab", typ: "time", wert: vorschlag, pflicht: true },
      { name: "notiz", label: "Notiz (freiwillig)", wert: "" },
    ], bestaetigen: "Auffüllen" });
  if (!w) return;
  const ab = ausFeldern(tag, w.ab);
  if (!ab) { alt.meldung("Uhrzeit prüfen.", "warn"); return; }
  let min = rest;
  const vorher = [];
  if (laeuft) {
    if (new Date(ab) <= new Date(laeuft.kommen.zeit)) { alt.meldung("Gegangen muss nach dem Kommen sein (" + uhrzeit(laeuft.kommen.zeit) + ").", "warn"); return; }
    // Das laufende Paar zählte bis jetzt; mit dem gewählten Gehen neu rechnen
    const bisher = (new Date() - new Date(laeuft.kommen.zeit)) / 6e4;
    const echt = (new Date(ab) - new Date(laeuft.kommen.zeit)) / 6e4;
    min = rest + bisher - echt;
    vorher.push({ person_id: personId, art: "gehen", zeit: ab, quelle: "nachgetragen", notiz: null });
  } else if (letzte && new Date(ab) < new Date(letzte)) { alt.meldung("Ab muss nach dem letzten Gehen sein (" + uhrzeit(letzte) + ").", "warn"); return; }
  min = Math.round(min);
  if (min <= 0) { alt.meldung("Die Sollzeit ist schon erreicht.", "warn"); return; }
  const bis = new Date(new Date(ab).getTime() + min * 6e4).toISOString();
  await paarEinfuegen(personId, ab, bis, w.stempelart, w.notiz || "Rest vom Tag", "Rest vom Tag " + stempelartName(w.stempelart), neu, vorher);
}

async function nachtragen(personId, tag, neu) {
  const w = await alt.dialogFelder({ titel: "Stempelung nachtragen", felder: stempelFelder(null, tag), bestaetigen: "Speichern" });
  if (!w) return;
  const zeit = ausFeldern(w.datum, w.zeit);
  if (!zeit) { alt.meldung("Datum und Uhrzeit prüfen.", "warn"); return; }
  const z = { person_id: personId, art: w.art, zeit, quelle: "nachgetragen", notiz: w.notiz || null };
  if (w.stempelart) z.stempelart = w.stempelart;
  const r = await alt.db.from("zeit_stempel").insert(z).select("id").single();
  if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
  alt.merkeSchritt("Stempelung nachtragen", alt.rueckWeg("zeit_stempel", { id: r.data.id }));
  alt.meldung("Nachgetragen.", "gut");
  neu();
}

async function aendern(s, neu) {
  const w = await alt.dialogFelder({ titel: "Stempelung ändern", felder: stempelFelder(s), bestaetigen: "Speichern" });
  if (!w) return;
  const zeit = ausFeldern(w.datum, w.zeit);
  if (!zeit) { alt.meldung("Datum und Uhrzeit prüfen.", "warn"); return; }
  const neuArt = w.stempelart || null;
  const aend = { art: w.art, zeit, notiz: w.notiz || null };
  if (neuArt !== (s.stempelart || null)) aend.stempelart = neuArt;
  const r = await alt.db.from("zeit_stempel").update(aend).eq("id", s.id);
  if (r.error) { alt.meldung(ohneArtSpalte(r.error) ? "Stempelart ist in der Datenbank noch nicht eingerichtet." : alt.fehlertext(r.error), "fehler"); return; }
  const alt0 = { art: s.art, zeit: s.zeit, notiz: s.notiz };
  if ("stempelart" in aend) alt0.stempelart = s.stempelart || null;
  alt.merkeSchritt("Stempelung ändern", alt.rueckSetz("zeit_stempel", alt0, { id: s.id }));
  alt.meldung("Geändert.", "gut");
  neu();
}

async function loeschen(s, neu) {
  const ok = await alt.nachfragen({ titel: "Stempelung löschen",
    text: (s.art === "kommen" ? "Kommen" : "Gehen") + " " + alt.datumZeitKurz(s.zeit) + " löschen?", bestaetigen: "Löschen", gefahr: true });
  if (!ok) return;
  const vorher = await alt.rueckSichern("zeit_stempel", { id: s.id });
  const r = await alt.db.from("zeit_stempel").delete().eq("id", s.id);
  if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
  if (vorher.length) alt.merkeSchritt("Stempelung löschen", alt.rueckRein("zeit_stempel", vorher));
  alt.meldung("Gelöscht.", "gut");
  neu();
}

async function verlaufZeigen(personId, name) {
  const r = await alt.zeitlimit(alt.db.from("zeit_verlauf").select("*").eq("person_id", personId)
    .order("wann", { ascending: false }).limit(100), 10000, "Verlauf");
  const leute = await alt.zeitlimit(alt.db.from("profiles").select("id, full_name, email"), 8000, "Personen").then((x) => x.data || [], () => []);
  const wer = new Map(leute.map((u) => [u.id, alt.personName(u)]));
  const was = { neu: "erfasst", geaendert: "geändert", geloescht: "gelöscht" };
  const st = (x) => x ? (x.art === "kommen" ? "Kommen " : "Gehen ") + alt.datumZeitKurz(x.zeit) : "";
  const zeilen = (r.data || []).map((v) => alt.datumZeitKurz(v.wann) + " · " + (wer.get(v.wer) || "") + ": " + (was[v.was] || v.was) + " "
    + (v.was === "geaendert" ? st(v.vorher) + " → " + st(v.nachher) : st(v.nachher || v.vorher)));
  await alt.nachfragen({ titel: "Verlauf " + name, text: zeilen.length ? zeilen.join("\n") : "Noch keine Änderungen.", bestaetigen: "Schliessen", ohneAbbrechen: true });
}

// ---------- Umbuchen Ferien ↔ Gleitzeit ----------
// Wunsch Patrick 18. November 2026: „Ferienguthaben und Gleitzeit sollen
// umgebucht werden können, in beide Richtungen“. Ein Ferientag gilt so
// viel wie die Sollzeit eines durchschnittlichen Arbeitstags im Profil.
// Seit 1.650.0 bucht jede Person mit Monatslohn selbst um, auch am Handy
// (Wunsch Patrick 19. November 2026). Gebucht wird über die Funktion
// zeit_umbuchen, die die Gleitzeit selbst aus der Sollzeit rechnet;
// Rückgängig nur beim Admin, nur er darf die Tabelle direkt ändern.
async function umbuchen(personId, name, einst, neu, selbst) {
  const proTag = minutenJeFerientag(einst);
  if (!proTag) { alt.meldung("Im Profil fehlt die Sollzeit, ohne sie lässt sich nicht umbuchen.", "warn"); return; }
  const w = await alt.dialogFelder({
    titel: "Umbuchen " + name,
    text: "1 Ferientag = " + dauerText(proTag) + " Gleitzeit (Sollzeit eines Arbeitstags).",
    felder: [
      { name: "richtung", label: "Richtung", wert: "zuFerien", auswahl: [["zuFerien", "Gleitzeit → Ferien (Ferientage dazu)"], ["zuGleitzeit", "Ferien → Gleitzeit (Ferientage weg)"]] },
      { name: "tage", label: "Ferientage (z.B. 1 oder 0.5)", wert: "1", dezimal: true, pflicht: true },
      { name: "datum", label: "Gebucht am", typ: "date", wert: alt.isoDatum(new Date()), pflicht: true },
      { name: "notiz", label: "Grund (freiwillig)", wert: "" },
    ],
    bestaetigen: "Umbuchen",
  });
  if (!w) return;
  const t = Number(String(w.tage).replace(",", "."));
  if (!Number.isFinite(t) || t <= 0) { alt.meldung("Bitte eine Zahl grösser als 0 eintragen.", "warn"); return; }
  const tage = w.richtung === "zuFerien" ? t : -t;
  const r = await alt.db.rpc("zeit_umbuchen", { p_person: personId, p_datum: w.datum, p_tage: tage, p_notiz: w.notiz || null });
  if (r.error) {
    alt.meldung(/zeit_umbuchen|function/i.test(String(r.error.message || ""))
      ? "Umbuchen geht noch nicht, die Datenbank kennt es noch nicht (sql/hofertime-11-umbuchen-selbst.sql)."
      : "Nicht umgebucht: " + alt.fehlertext(r.error), "fehler");
    return;
  }
  const b = Array.isArray(r.data) ? r.data[0] : r.data;
  if (!selbst && b && b.id) alt.merkeSchritt("Umbuchen " + name, alt.rueckWeg("zeit_buchungen", { id: b.id }));
  alt.meldung("Umgebucht: " + (tage > 0 ? "+" : "") + alt.zahlText(tage) + " Ferientage, " + dauerText(Math.round(-tage * proTag)) + " Gleitzeit.", "gut");
  neu();
}

function buchungText(b) {
  const t = Number(b.tage) || 0, m = Number(b.minuten) || 0;
  const teile = [];
  if (t || !b.art) teile.push((t > 0 ? "+" : "") + alt.zahlText(t) + " Tage Ferien");
  if (m || !b.art) teile.push((m > 0 ? "+" : "") + dauerText(m) + (b.art === "auszahlung_stunden" ? " Stunden" : " Gleitzeit"));
  return teile.join(", ");
}

// ---------- Buchungen nur für den Admin von HOFERTIME ----------
// Auszahlung Überstunden (Gleitzeit weg), Auszahlung Stundenlohn (weg von
// dem Stunden-Saldo, der sonst weiterläuft), Korrektur Gleitzeit und Korrektur
// Ferien (beides plus oder minus). Wunsch Patrick 19. November 2026; die
// Person sieht sie nicht. Geschrieben direkt in zeit_buchungen, das darf
// nur zeit_admin().
async function buchungAnlegen(personId, name, einst, neu) {
  const stunde = einst.lohnart === "stunde";
  const arten = BUCHUNGSARTEN.filter((a) => !a.lohn || a.lohn === (stunde ? "stunde" : "monat"));
  const w = await alt.dialogFelder({
    titel: "Buchung " + name,
    text: "Diese Buchungen sieht " + name.split(" ")[0] + " nicht. Sie zählen aber in Gleitzeit, Ferien bzw. Stunden mit.",
    felder: [
      { name: "art", label: "Buchungsart", wert: arten[0].id, auswahl: arten.map((a) => [a.id, a.name]) },
      { name: "wert", label: "Stunden (z.B. 12:30 oder 12.5) bzw. Tage; bei Korrektur mit − für weniger", wert: "", pflicht: true },
      { name: "datum", label: "Gebucht am", typ: "date", wert: alt.isoDatum(new Date()), pflicht: true },
      { name: "notiz", label: "Notiz (freiwillig)", wert: "" },
    ],
    bestaetigen: "Buchen",
  });
  if (!w) return;
  const a = BUCHUNGSARTEN.find((x) => x.id === w.art);
  const roh = String(w.wert || "").trim().replace(/[−–]/g, "-").replace(",", ".");
  let zahl;
  if (a.feld === "minuten" && /^-?\d+:\d{1,2}$/.test(roh)) {
    const neg = roh.startsWith("-"); const [h, mm] = roh.replace("-", "").split(":").map(Number);
    zahl = (neg ? -1 : 1) * (h * 60 + mm);
  } else {
    const n = Number(roh);
    zahl = a.feld === "minuten" ? Math.round(n * 60) : Math.round(n * 100) / 100;
  }
  if (!Number.isFinite(zahl) || zahl === 0) { alt.meldung("Bitte eine Zahl eintragen, nicht 0.", "warn"); return; }
  // Auszahlungen nehmen immer weg, egal ob mit oder ohne Minus getippt
  if (a.nurMinus) zahl = -Math.abs(zahl);
  const zeile = { person_id: personId, datum: w.datum, art: a.id, tage: a.feld === "tage" ? zahl : 0, minuten: a.feld === "minuten" ? zahl : 0, notiz: w.notiz || null };
  const r = await alt.db.from("zeit_buchungen").insert(zeile).select().single();
  if (r.error) {
    alt.meldung(/art/i.test(String(r.error.message || ""))
      ? "Die Datenbank kennt die Buchungsarten noch nicht (sql/hofertime-12-buchungsarten.sql)."
      : "Nicht gebucht: " + alt.fehlertext(r.error), "fehler");
    return;
  }
  alt.merkeSchritt(a.name + " " + name, alt.rueckWeg("zeit_buchungen", { id: r.data.id }));
  alt.meldung(a.name + ": " + buchungText(r.data) + " gebucht.", "gut");
  neu();
}

async function umbuchungWeg(b, neu, selbst) {
  if (!await alt.nachfragen({ titel: b.art ? buchungsartName(b.art) + " löschen?" : "Umbuchung löschen?", text: "Ferien und Gleitzeit stehen danach wieder wie vorher.", bestaetigen: "Löschen", gefahr: true })) return;
  const r = await alt.db.rpc("zeit_umbuchung_loeschen", { p_id: b.id });
  if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
  if (!selbst) alt.merkeSchritt("Umbuchung löschen", alt.rueckRein("zeit_buchungen", [b]));
  neu();
}

// ---------- Admins: alle Mitarbeiter ----------
async function alleLaden() {
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const vor = tagePlus(heute, -1);
  const mo = montag(new Date());
  const [leute, stempel, einst] = await Promise.all([
    personenLaden(),
    stempelLaden(null, (mo < vor ? mo : vor).toISOString(), tagePlus(heute, 1).toISOString()),
    alt.zeitlimit(alt.db.from("zeit_personen").select("*"), 8000, "Zeit Personen").then((x) => x.data || [], () => []),
  ]);
  if (stempel === null) return { fehlt: true };
  return { leute, stempel, einst: new Map(einst.map((e) => [e.person_id, e])), mo };
}

function Alle({ auffrischen, oeffnen }) {
  const { daten, fehler, neu } = useDaten(alleLaden, [auffrischen]);
  const [suche, setSuche] = useState("");
  useTakt(true);
  if (fehler && !daten) return <div className="karte karte--fehler"><p>{alt.fehlertext(fehler)}</p></div>;
  if (!daten) return <div className="laedt">Wird geladen …</div>;
  if (daten.fehlt) return <div className="karte karte--hinweis"><p>Die Zeiterfassung ist in der Datenbank noch nicht eingerichtet.</p></div>;
  const heute = alt.isoDatum(new Date());
  const moIso = alt.isoDatum(daten.mo);
  const zeilen = daten.leute.map((p) => {
    const st = daten.stempel.filter((s) => s.person_id === p.id);
    const tage = tageRechnen(paareRechnen(st), daten.einst.get(p.id) || null);
    let woche = 0;
    tage.forEach((t, d) => { if (d >= moIso) woche += t.minuten; });
    return { p, jetzt: stand(st), heute: tage.get(heute) ? tage.get(heute).minuten : 0, woche, e: daten.einst.get(p.id) };
  }).filter((z) => !suche.trim() || alt.personName(z.p).toLowerCase().includes(suche.trim().toLowerCase()));
  const da = zeilen.filter((z) => z.jetzt.da).length;
  // Dienstjubiläen alle 5 Jahre im nächsten Jahr (Wunsch Patrick 18. November 2026)
  const jubi = jubilaeen(daten.leute.map((p) => ({ person_id: p.id, name: alt.personName(p), eintritt: (daten.einst.get(p.id) || {}).eintritt }))
    .filter((x) => x.eintritt), heute, 365, 7);
  return (
    <>
      <div className="mat-kopf">
        <b id="ze-anwesend">{da} von {zeilen.length} anwesend</b>
        <input className="mat-sucheingabe" type="search" value={suche} placeholder="Person suchen" onChange={(e) => setSuche(e.target.value)} />
        <button className="knopf knopf--klein knopf--haupt" id="ze-neues-konto" onClick={() => neuesKonto(neu)}>+ Konto nur für HOFERTIME</button>
        <button className="knopf knopf--klein" id="ze-neues-panel" onClick={() => neuesPanel(neu)}>+ Stempel-Panel (iPad)</button>
        <button className="knopf knopf--klein" id="ze-feiertage-knopf" onClick={() => feiertageOeffnen(neu)}>Bezahlte Feiertage</button>
        <button className="knopf knopf--klein" id="ze-stufen-knopf" onClick={() => stufenOeffnen(neu)}>Ferien nach Alter</button>
      </div>
      {jubi.length > 0 && <section className="karte ze-jubi" id="ze-jubilaeen">
        <h3>🎉 Dienstjubiläen</h3>
        {jubi.map((x) => <div key={x.person_id + x.datum} className="ze-jubi__zeile" data-ze-jubi={x.person_id}>
          <span>{alt.kurzDatum(x.datum) + x.datum.slice(0, 4)}</span><b>{x.name}</b><span>{x.jahre} Jahre</span></div>)}
      </section>}
      <section className="karte ze-alle">
        <div className="ze-azeile ze-zeile--kopf klein">
          <span>Person</span><span>Jetzt</span><span className="ze-zahl">Heute</span><span className="ze-zahl">Diese Woche</span><span>Lohnart</span>
        </div>
        {zeilen.map((z) => (
          <button key={z.p.id} className="ze-azeile" data-ze-person={z.p.id} onClick={() => oeffnen(z.p)}>
            <b>{alt.personName(z.p)}{z.p.nur_zeit ? <span className="ze-schild">nur HOFERTIME</span> : null}{z.p.is_active === false ? <span className="ze-schild">deaktiviert</span> : null}</b>
            <span>{z.jetzt.da ? <span className="ze-da">● da seit {uhrzeit(z.jetzt.letzte.zeit)}</span>
              : <span className="klein">{z.jetzt.letzte ? "weg · " + alt.datumZeitKurz(z.jetzt.letzte.zeit) : "—"}</span>}</span>
            <span className="ze-zahl">{z.heute ? dauerText(z.heute) : ""}</span>
            <span className="ze-zahl">{z.woche ? dauerText(z.woche) : ""}</span>
            <span className="klein">{z.e ? LOHNART[z.e.lohnart] : "nicht eingestellt"}</span>
          </button>))}
      </section>
    </>
  );
}

// ---------- Konten nur für HOFERTIME (Admins) ----------
// Für Leute, die sonst nichts im HoferTool brauchen. Sie melden sich mit
// Name und PIN an, in HOFERTIME am iPad, Handy oder PC, und sehen nur ihre
// Zeiten. Angelegt über die Server-Funktion zeit-konto, die PIN setzt
// danach pin_setzen wie unter Einstellungen → Nutzer.
const PIN_FELD = { name: "pin", label: "PIN (4 bis 8 Ziffern, besser 6)", typ: "password", ziffern: true, pflicht: true };

async function pinSchreiben(id, pin) {
  if (!/^\d{4,8}$/.test(pin)) { alt.meldung("Die PIN braucht 4 bis 8 Ziffern.", "warn"); return false; }
  const { error } = await alt.db.rpc("pin_setzen", { p_pin: pin, p_ziel: id });
  if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return false; }
  return true;
}

async function neuesKonto(neu) {
  const w = await alt.dialogFelder({
    titel: "Neues Konto für HOFERTIME",
    text: "Die Person sieht nur ihre eigenen Zeiten, sonst nichts vom HoferTool. Sie tippt in HOFERTIME auf ihren Namen und gibt die PIN ein. Sag ihr die PIN persönlich.",
    felder: [{ name: "name", label: "Vorname und Name", pflicht: true }, PIN_FELD,
      { name: "lohnart", label: "Lohnart", wert: "monat", auswahl: [["monat", "Monatslohn"], ["stunde", "Stundenlohn"]] }],
    bestaetigen: "Konto anlegen",
  });
  if (!w) return;
  const name = String(w.name || "").trim();
  const pin = String(w.pin || "").trim();
  if (!/^\d{4,8}$/.test(pin)) { alt.meldung("Die PIN braucht 4 bis 8 Ziffern.", "warn"); return; }
  const r = await alt.zeitlimit(alt.db.functions.invoke("zeit-konto", { body: { name } }), 20000, "Konto anlegen")
    .then((x) => x, (f) => ({ error: f }));
  const id = r.data && r.data.id;
  if (r.error || !id) { alt.meldung("Konto nicht angelegt: " + alt.fehlertext(r.error || (r.data && r.data.fehler)), "fehler"); return; }
  if (!(await pinSchreiben(id, pin))) return;
  await alt.db.from("zeit_personen").upsert({ person_id: id, lohnart: w.lohnart || "monat" }, { onConflict: "person_id" });
  alt.meldung("Konto für " + name + " angelegt.", "gut");
  neu();
}

async function pinSetzen(konto) {
  const w = await alt.dialogFelder({ titel: "PIN für " + alt.personName(konto), felder: [PIN_FELD], bestaetigen: "PIN setzen" });
  if (!w) return;
  if (await pinSchreiben(konto.id, String(w.pin || "").trim())) alt.meldung("PIN gesetzt.", "gut");
}

// Die eigene PIN ändern (Wunsch Patrick 18. November 2026: „die Benutzer
// sollen ihren PIN ändern können“). pin_setzen ohne Ziel gilt für das
// eigene Konto, die Datenbank prüft das (anmeldung_darf).
async function pinAendern() {
  const w = await alt.dialogFelder({
    titel: "PIN ändern",
    text: "Neue PIN zweimal eingeben. Danach meldest du dich mit der neuen PIN an.",
    felder: [{ ...PIN_FELD, label: "Neue PIN (4 bis 8 Ziffern)" },
      { name: "pin2", label: "Neue PIN nochmals", typ: "password", ziffern: true, pflicht: true }],
    bestaetigen: "PIN ändern",
  });
  if (!w) return;
  const pin = String(w.pin || "").trim();
  if (pin !== String(w.pin2 || "").trim()) { alt.meldung("Die beiden PINs sind nicht gleich.", "warn"); return; }
  if (!/^\d{4,8}$/.test(pin)) { alt.meldung("Die PIN braucht 4 bis 8 Ziffern.", "warn"); return; }
  const { error } = await alt.db.rpc("pin_setzen", { p_pin: pin });
  if (error) { alt.meldung(alt.fehlertext(error), "fehler"); return; }
  alt.meldung("PIN geändert.", "gut");
}

async function kontoAus(konto) {
  const ok = await alt.nachfragen({ titel: "Konto deaktivieren",
    text: alt.personName(konto) + " kann sich danach nicht mehr anmelden. Die Zeiten bleiben. Wieder einschalten geht unter Einstellungen → Nutzer.",
    bestaetigen: "Deaktivieren", gefahr: true });
  if (!ok) return;
  const r = await alt.db.from("profiles").update({ is_active: false }).eq("id", konto.id);
  if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); return; }
  alt.merkeSchritt("Konto deaktivieren", alt.rueckSetz("profiles", { is_active: true }, { id: konto.id }));
  alt.meldung("Deaktiviert.", "gut");
}

function TerminalSchalter() {
  const [an, setAn] = useState(istTerminal());
  return (
    <label className="schalter ze-terminal" title="Für ein iPad in der Firma, an dem alle stempeln">
      <input type="checkbox" id="ze-terminal" checked={an} onChange={(e) => {
        terminalSetzen(e.target.checked);
        // Ein Terminal darf niemanden mit einem Tipp hereinlassen
        if (e.target.checked) { try { localStorage.removeItem("hofer.geraet.sitzungen"); localStorage.removeItem("hofer.geraet.sitzungen.zeit"); } catch (f) { /* egal */ } }
        setAn(e.target.checked);
        alt.meldung(e.target.checked ? "Dieses Gerät ist jetzt ein Stempel-Terminal: kein Merken der Anmeldung, nach dem Stempeln abmelden." : "Kein Terminal mehr.", "gut");
      }} />
      <span>Dieses Gerät ist ein Stempel-Terminal</span>
    </label>);
}

// Ein Panel meldet sich nur mit Rückfrage ab, sonst stünde das iPad still
async function panelAbmelden() {
  const ok = await alt.nachfragen({ titel: "Panel abmelden", text: "Danach kann an diesem iPad niemand mehr stempeln, bis sich das Panel wieder anmeldet.", bestaetigen: "Abmelden", gefahr: true });
  if (ok && alt.jetztAbmelden) alt.jetztAbmelden();
}

async function neuesPanel(neu) {
  const w = await alt.dialogFelder({
    titel: "Neues Stempel-Panel",
    text: "Für ein iPad in der Firma: dort tippt jeder auf seinen Namen und stempelt, ohne Anmeldung. Danach am iPad hofertool.github.io/hofertool/hofertime öffnen, unten „Andere Nutzer“, das Panel wählen und einmal die PIN eingeben. Es bleibt angemeldet.",
    felder: [{ name: "name", label: "Name des Panels", wert: "Panel Eingang", pflicht: true }, PIN_FELD],
    bestaetigen: "Panel anlegen",
  });
  if (!w) return;
  const pin = String(w.pin || "").trim();
  if (!/^\d{4,8}$/.test(pin)) { alt.meldung("Die PIN braucht 4 bis 8 Ziffern.", "warn"); return; }
  const r = await alt.zeitlimit(alt.db.functions.invoke("zeit-konto", { body: { name: String(w.name).trim(), panel: true } }), 20000, "Panel anlegen")
    .then((x) => x, (f) => ({ error: f }));
  const id = r.data && r.data.id;
  if (r.error || !id) { alt.meldung("Panel nicht angelegt: " + alt.fehlertext(r.error || (r.data && r.data.fehler)), "fehler"); return; }
  if (!(await pinSchreiben(id, pin))) return;
  alt.meldung("Panel angelegt.", "gut");
  neu();
}
