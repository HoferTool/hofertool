// =================================================================
//  EINSTELLUNGEN → NUTZER
//  Benutzer mit Login (Rolle, Bearbeiten, Plant mit Kürzel, Geburtstag,
//  PIN und Passwort, Andere Nutzer, aktiv), der Link für
//  externe Partner und Personen ohne Login (nur für die Geburtstage
//  auf der Startseite). Ändern dürfen nur Administratoren, alle
//  anderen sehen die Liste.
// =================================================================
import { useEffect, useState } from "react";
import { alt, useDaten } from "../bruecke.jsx";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { Gruppe } from "./teile.jsx";
import { zuschneiden } from "../teile/Zuschnitt.jsx";
import { istAndererNutzer } from "../huelle/Anmeldung.jsx";
import { ERP_BEREICHE, erpEinstellungenNeu, darfErpRechteSetzen, gruppenLaden } from "../daten/erpRechte.js";

export default function Nutzer() {
  const bin = alt.istAdmin();
  const link = location.origin + location.pathname + "#/extern";
  const kopieren = async (e) => {
    const feld = e.currentTarget.parentElement.querySelector("input");
    try { await navigator.clipboard.writeText(link); }
    catch (f) { feld.select(); document.execCommand("copy"); }
    alt.meldung("Link kopiert.");
  };
  return (
    <>
      <Gruppe titel="Benutzer mit Login" text={bin
        ? "„Bearbeiten“ öffnet alles zu einer Person: Rolle, Rechte, Bild, Passwort und PIN."
        : "Ändern dürfen nur Administratoren."}>
        <div id="benutzerliste"><Benutzer bin={bin} /></div>
      </Gruppe>
      <Gruppe titel="Was die Rollen dürfen">
        <div className="rollenhilfe">
          <div><strong>Administrator</strong> darf alles, ohne etwas einzuschalten.</div>
          <div><strong>Planwand</strong> sieht alles und darf ändern.</div>
          <div><strong>Mechaniker</strong> sieht alles und darf ändern.</div>
          <div><strong>Mitarbeiter</strong> darf überall zusehen und den Einkauf nutzen, sonst nichts ändern.</div>
          <div><strong>Extern</strong> ist für Partner wie Zurbrügg: nur Planwand und Produktion der Parks mit „Extern“ im Namen ansehen
            und dort Stückzahlen melden, sonst nichts.</div>
          <div className="klein">Das Häkchen bei <strong>Plant</strong> heisst: Diese Person erscheint im
            Auftragsfenster unter „Siegel“. Das Kürzel daneben erscheint als Siegel in der Schnellvorschau.</div>
        </div>
      </Gruppe>
      <Gruppe titel="Link für externe Partner"
        text={"Für Zurbrügg. Ein Gerät, das die App darüber öffnet, zeigt keine Kacheln eurer Leute."}>
        <div className="linkzeile"><input type="text" id="extern-link" aria-label="Link für externe Partner" readOnly value={link} />
          <button className="knopf knopf--klein" id="extern-link-kopieren" onClick={kopieren}>Kopieren</button></div>
      </Gruppe>
      <Personen />
    </>
  );
}

// Bild oder Anfangsbuchstabe, wie in der Kopfzeile
function Bild({ url, name }) {
  return url
    ? <img className="kopf__bild" src={url} alt="" />
    : <span className="kopf__bild kopf__bild--leer">{(name || "?").charAt(0).toUpperCase()}</span>;
}

// Lädt ein gewähltes Bild zugeschnitten in die Ablage und gibt die
// öffentliche Adresse zurück (null, wenn abgebrochen).
async function bildHochladen(datei, pfad) {
  const klein = await zuschneiden(datei, { kante: 400 });
  if (!klein) return null;
  const r = await alt.db.storage.from("profilbilder").upload(pfad, klein, { contentType: "image/jpeg" });
  if (r.error) throw r.error;
  return alt.db.storage.from("profilbilder").getPublicUrl(pfad).data.publicUrl;
}

// Bild, das der Admin per Klick wechseln kann. Wer nie unter „Mein
// Konto“ vorbeikommt (Konten ohne Passwort am Tablet), bekommt sein
// Foto so vom Admin. Ein zweiter Knopf nimmt es wieder weg.
function BildWahl({ url, name, kennung, speichern }) {
  const waehlen = async (e) => {
    const f = (e.target.files || [])[0];
    e.target.value = "";
    if (!f) return;
    try {
      const adresse = await bildHochladen(f, "profil/" + kennung + "-" + Date.now() + ".jpg");
      if (adresse) await speichern(adresse);
    } catch (f2) { alt.meldung(alt.fehlertext(f2), "fehler"); }
  };
  return (
    <span className="bildwahl">
      <label className="bildwahl__knopf" title={url ? "Bild ändern" : "Bild setzen"}>
        <Bild url={url} name={name} />
        <input type="file" accept="image/*" hidden data-bild={kennung} onChange={waehlen} />
      </label>
      {url && <button type="button" className="bildwahl__weg" title="Bild entfernen" data-bildweg={kennung}
        onClick={() => speichern(null)}>×</button>}
    </span>
  );
}

// Textfeld, das beim Verlassen speichert, und nur, wenn sich etwas
// geändert hat. Kommt von aussen ein neuer Wert (etwa das vorgeschlagene
// Kürzel beim Anhaken von „Plant“), zeigt es diesen.
function Feld({ wert, speichern, gross, ...rest }) {
  const [text, setText] = useState(wert || "");
  useEffect(() => { setText(wert || ""); }, [wert]);
  const fertig = () => {
    const neu = gross ? text.trim().toUpperCase() : text.trim();
    if (gross) setText(neu);
    if (neu !== (wert || "")) speichern(neu);
  };
  return <input type="text" {...rest} value={text} onChange={(e) => setText(e.target.value)} onBlur={fertig}
    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />;
}

const kuerzelVorschlag = (name) => {
  const teile = String(name || "").trim().split(/\s+/);
  return ((teile[0] || "").charAt(0) + (teile[1] || "").charAt(0)).toUpperCase();
};

// ---------- Benutzer mit Login ----------

let ladeNr = 0;

async function benutzerLaden(bin) {
  const r = await alt.zeitlimit(alt.db.from("profiles").select("*").order("full_name"), 9000, "Benutzer");
  if (r.error) throw r.error;
  // Maschinentypen für „Arbeitet an“ (seit 1.445.0)
  let typen = [];
  try {
    const t = await alt.zeitlimit(alt.db.from("machine_types").select("id, name, is_active").order("name"), 8000, "Typen");
    if (!t.error) typen = (t.data || []).filter((x) => x.is_active !== false);
  } catch (f) { /* ohne Typen geht es auch */ }
  // Wer schon eine PIN hat (nur ja/nein, nie die PIN selbst)
  let mitPin = null;
  if (bin) {
    try {
      const p = await alt.zeitlimit(alt.db.rpc("pin_vorhanden"), 8000, "PIN");
      if (!p.error && Array.isArray(p.data)) mitPin = new Set(p.data.map((x) => x.user_id));
    } catch (f) { /* ohne SQL gibt es noch keine PINs */ }
  }
  // Zuletzt online und letzte Anmeldung (nur Admin, sql/nutzer-online.sql)
  let status = null;
  if (bin) {
    try {
      const st = await alt.zeitlimit(alt.db.rpc("nutzer_status"), 8000, "Status");
      if (!st.error && Array.isArray(st.data)) status = new Map(st.data.map((x) => [x.user_id, x]));
    } catch (f) { /* ohne SQL bleibt die Mitte leer */ }
  }
  return { leute: r.data || [], typen, mitPin, status, nr: ++ladeNr };
}

function Benutzer({ bin }) {
  const { daten, fehler, neu } = useDaten(() => benutzerLaden(bin), []);
  if (fehler && !daten) return <p className="hinweis">Benutzer konnten nicht geladen werden: {alt.fehlertext(fehler)}</p>;
  if (!daten) return <div className="laedt">Wird geladen …</div>;
  // Neu aufgebaut bei jedem Laden: Die Liste hält Änderungen bis dahin selbst
  return <BenutzerListe key={daten.nr} {...daten} bin={bin} neu={neu} />;
}

// Liste: je Person Bild, ganzer Name und darunter Rolle und Merkmale,
// rechts ein Knopf „Bearbeiten“. Alles andere steht im Fenster (Wunsch
// Patrick, 7. Oktober 2026: „pro Nutzer den Namen ganz sehen, daneben
// einen Knopf zum Bearbeiten, dort alles andere, auch Passwort und PIN“).
// Wann zuletzt: eben, vor Minuten, heute, gestern oder mit Datum
const ONLINE_MS = 4 * 60000;
function wannText(iso) {
  if (!iso) return "noch nie";
  const d = new Date(iso);
  const ms = Date.now() - d.getTime();
  if (ms < ONLINE_MS) return "jetzt online";
  if (ms < 3600000) return "vor " + Math.max(1, Math.round(ms / 60000)) + " Min.";
  const p = (n) => String(n).padStart(2, "0");
  const zeit = p(d.getHours()) + ":" + p(d.getMinutes());
  const heute = new Date(); heute.setHours(0, 0, 0, 0);
  const tag = new Date(d); tag.setHours(0, 0, 0, 0);
  const tage = Math.round((heute - tag) / 86400000);
  if (tage === 0) return "heute " + zeit;
  if (tage === 1) return "gestern " + zeit;
  return p(d.getDate()) + "." + p(d.getMonth() + 1) + "." + d.getFullYear();
}

function Info({ titel, wert, punkt, hinweis }) {
  return (
    <div className="nutzerinfo" title={hinweis}>
      <div className="nutzerinfo__titel">{titel}</div>
      <div className="nutzerinfo__wert">{punkt && <span className={"nutzerinfo__punkt nutzerinfo__punkt--" + punkt} />}{wert}</div>
    </div>
  );
}

function BenutzerListe({ leute, typen, mitPin, status, bin, neu }) {
  const ich = alt.profil && alt.profil.id;
  const ROLLEN = alt.ROLLEN;
  const oeffnen = (u) => {
    alt.plan.imDialog = true;
    fensterOeffnen((zu) => <NutzerFenster person={u} typen={typen} mitPin={mitPin} zu={zu} />,
      () => { alt.plan.imDialog = false; neu(); });
  };
  return (
    <div className="nutzerliste">
      {leute.map((u) => {
        const merkmale = [ROLLEN[u.role] || u.role];
        if (istAndererNutzer(u)) merkmale.push("Andere Nutzer");
        if (u.darf_materialplatz && u.role !== "admin") merkmale.push("Materialplatz");
        if (u.darf_notiz && !u.darf_materialplatz && u.role !== "admin") merkmale.push("Notiz");
        if (u.ist_planer && u.initialen) merkmale.push("plant als " + u.initialen);
        const start = u.startseite && (alt.SEITEN || []).find((x) => x.pfad === u.startseite);
        if (start && u.role !== "extern") merkmale.push("startet mit " + start.titel);
        if (bin && mitPin) merkmale.push(mitPin.has(u.id) ? "mit PIN" : "mit Passwort");
        return (
          <div key={u.id} className={"nutzerzeile" + (u.is_active ? "" : " nutzerzeile--inaktiv")} data-nutzer={u.id}>
            <Bild url={u.bild_url} name={u.full_name || u.email} />
            <div className="nutzerzeile__wer">
              <div className="nutzerzeile__name">{u.full_name || u.email}
                {u.id === ich && <> <span className="marke">du</span></>}
                {!u.is_active && <> <span className="marke marke--grau">inaktiv</span></>}</div>
              <div className="nutzerzeile__was">{merkmale.join(" · ")}</div>
            </div>
            <NutzerInfos u={u} status={status} bin={bin} />
            {bin && <button className="knopf knopf--klein" data-bearbeiten={u.id} onClick={() => oeffnen(u)}>Bearbeiten</button>}
          </div>
        );
      })}
    </div>
  );
}

const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September",
  "Oktober", "November", "Dezember"];
// Geburtstag ohne Jahr, wie er auf der Startseite gefeiert wird
const geburtstagText = (iso) => {
  const t = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return t ? Number(t[3]) + ". " + MONATE[Number(t[2]) - 1] : "–";
};

// Die Mitte der Zeile: zuletzt online, letzte Anmeldung, Geburtstag
// (Wunsch Patrick, 7. Oktober 2026: „die Lücke füllen, dass man sieht,
// wann zuletzt online und so“).
function NutzerInfos({ u, status, bin }) {
  const st = status && status.get(u.id);
  const fehlt = bin && !status ? "Dafür fehlt noch sql/nutzer-online.sql in der Datenbank." : undefined;
  const online = st && st.zuletzt_online && Date.now() - new Date(st.zuletzt_online).getTime() < ONLINE_MS;
  return (
    <div className="nutzerzeile__infos">
      {bin && <Info titel="Zuletzt online" hinweis={fehlt}
        wert={st ? wannText(st.zuletzt_online) : "–"} punkt={st ? (online ? "an" : "aus") : null} />}
      {bin && <Info titel="Letzte Anmeldung" hinweis={fehlt}
        wert={st ? (st.letzte_anmeldung ? wannText(st.letzte_anmeldung).replace("jetzt online", "gerade eben") : "noch nie") : "–"} />}
      <Info titel="Geburtstag" wert={geburtstagText(u.geburtstag)} />
    </div>
  );
}

// Fenster für eine Person: speichert jede Änderung sofort, die Liste
// dahinter lädt beim Schliessen neu.
// Seiten, die diese Person sehen darf, als Wahl für ihre Startseite
// (Wunsch Patrick 24. Oktober 2026). Gleiche Regeln wie seiteSichtbar,
// nur für die gewählte Person statt für die angemeldete.
function startSeiten(u) {
  return (alt.SEITEN || []).filter((x) => {
    // Bildschirme ist nur die Auswahl, gewählt wird der Bildschirm selbst
    if (x.pfad === "dashboard" || x.pfad === "bildschirme") return false;
    if (u.role === "dienst" && ["material", "maschinen", "statistik", "kalender"].includes(x.pfad)) return false;
    if (x.pfad === "infoboard") return u.role === "admin" || istAndererNutzer(u);
    if (x.pfad === "pausenraum") return u.role !== "extern" && u.role !== "dienst";
    if (x.pfad === "empfang") return u.role === "admin" && (u.role === "admin" || !!(u.einstellungen && u.einstellungen.empfangSehen));
    if (x.pfad === "kalkulation") return u.role !== "extern" && (u.role === "admin" || !!(u.einstellungen && u.einstellungen.kalkulationSehen));
    if (x.pfad === "erp") return u.role !== "extern" && (u.role === "admin" || !!(u.einstellungen && u.einstellungen.erpSehen));
    if (x.pfad === "qmalt") return u.role !== "extern" && (u.role === "admin" || !!(u.einstellungen && u.einstellungen.qmSehen));
    return true;
  });
}

function NutzerFenster({ person, typen = [], mitPin: pinAnfang, zu }) {
  const [u, setU] = useState(person);
  const [mitPin, setMitPin] = useState(() => !!(pinAnfang && pinAnfang.has(person.id)));
  const selbst = u.id === (alt.profil && alt.profil.id);
  const ROLLEN = alt.ROLLEN;
  const wer = u.full_name || u.email || "Person";

  // Zeigt die Änderung sofort (ein Häkchen soll beim Klick umspringen)
  // und nimmt sie zurück, wenn das Speichern scheitert.
  const aendern = async (felder, gut) => {
    const zurueck = {};
    Object.keys(felder).forEach((k) => { zurueck[k] = u[k]; });
    setU((x) => ({ ...x, ...felder }));
    const { error } = await alt.db.from("profiles").update(felder).eq("id", u.id);
    if (error) {
      alt.meldung("andere_nutzer" in felder && /andere_nutzer/.test(error.message || "")
        ? "Dafür fehlt noch sql/andere-nutzer.sql in der Datenbank."
        : "darf_materialplatz" in felder && /darf_materialplatz/.test(error.message || "")
          ? "Dafür fehlt noch sql/materialplatz-recht.sql in der Datenbank."
          : "darf_notiz" in felder && /darf_notiz/.test(error.message || "")
          ? "Dafür fehlt noch sql/notiz-recht.sql in der Datenbank."
          : "typen" in felder && /typen/.test(error.message || "")
            ? "Dafür fehlt noch sql/typ-je-person.sql in der Datenbank."
            : "startseite" in felder && /startseite/.test(error.message || "")
            ? "Dafür fehlt noch sql/startseite.sql in der Datenbank." : alt.fehlertext(error), "fehler");
      setU((x) => ({ ...x, ...zurueck }));
      return false;
    }
    if ("ist_planer" in felder || "initialen" in felder) await alt.planerLaden();
    if (gut) alt.meldung(gut);
    return true;
  };

  const rolle = async (wert) => {
    const ok = await alt.nachfragen({ titel: "Rolle ändern?", text: "Neue Rolle: " + (ROLLEN[wert] || wert), bestaetigen: "Ja, ändern" });
    if (ok) aendern({ role: wert }, "Rolle geändert.");
  };

  const plant = (an) => {
    const felder = { ist_planer: an };
    // Beim Anhaken ohne Kürzel gleich die Initialen vorschlagen
    if (an && !(u.initialen || "").trim()) {
      const k = kuerzelVorschlag(u.full_name);
      if (k) felder.initialen = k;
    }
    aendern(felder, "Gespeichert.");
  };

  const pinSetzen = async () => {
    const w = await alt.dialogFelder({
      titel: "PIN für " + wer,
      text: "Die Person tippt danach auf ihre Kachel und gibt diese PIN ein. Ihr bisheriges Passwort gilt nicht "
        + "mehr. Sag ihr die PIN persönlich.",
      felder: [{ name: "pin", label: "PIN (4 bis 8 Ziffern, besser 6)", typ: "password", ziffern: true, pflicht: true }],
      bestaetigen: "PIN setzen" });
    if (!w) return;
    const pin = String(w.pin || "").trim();
    if (!/^\d{4,8}$/.test(pin)) { alt.meldung("Die PIN braucht 4 bis 8 Ziffern.", "warn"); return; }
    const { error } = await alt.db.rpc("pin_setzen", { p_pin: pin, p_ziel: u.id });
    if (error) {
      alt.meldung(/pin_setzen/.test(error.message || "")
        ? "Dafür fehlt noch pin-anmeldung.sql in der Datenbank." : alt.fehlertext(error), "fehler");
      return;
    }
    setMitPin(true);
    setU((x) => ({ ...x, ohne_passwort: true }));
    alt.meldung("PIN gesetzt.");
  };

  // Passwort vergessen: Der Admin setzt ein neues, ohne das alte zu kennen.
  // Eine PIN fällt dabei weg, die Person meldet sich mit dem Passwort an.
  const passwortSetzen = async () => {
    const w = await alt.dialogFelder({
      titel: "Passwort für " + wer,
      text: "Die Person meldet sich danach mit diesem Passwort an. Eine PIN gilt dann nicht mehr. Sag ihr das "
        + "Passwort persönlich.",
      felder: [
        { name: "pw", label: "Neues Passwort (mindestens 6 Zeichen)", typ: "password", pflicht: true },
        { name: "pw2", label: "Nochmals eingeben", typ: "password", pflicht: true }],
      bestaetigen: "Passwort setzen" });
    if (!w) return;
    if (String(w.pw || "").length < 6) { alt.meldung("Das Passwort braucht mindestens 6 Zeichen.", "warn"); return; }
    if (w.pw !== w.pw2) { alt.meldung("Die beiden Passwörter sind nicht gleich.", "warn"); return; }
    const { error } = await alt.db.rpc("passwort_setzen", { p_passwort: w.pw, p_ziel: u.id });
    if (error) {
      alt.meldung(/passwort_setzen/.test(error.message || "")
        ? "Dafür fehlt noch pin-anmeldung.sql in der Datenbank." : alt.fehlertext(error), "fehler");
      return;
    }
    setMitPin(false);
    setU((x) => ({ ...x, ohne_passwort: false }));
    alt.meldung("Passwort gesetzt.");
  };

  const aktiv = async () => {
    const ein = !u.is_active;
    const ok = await alt.nachfragen({
      titel: ein ? "Benutzer aktivieren" : "Benutzer deaktivieren",
      text: ein ? "Die Person kann sich danach wieder anmelden." : "Die Person kann sich danach nicht mehr anmelden.",
      bestaetigen: ein ? "Aktivieren" : "Deaktivieren", gefahr: !ein });
    if (ok) aendern({ is_active: ein });
  };

  const typUmschalten = (typId, an) => {
    const liste = (u.typen || []).filter((x) => x !== typId);
    if (an) liste.push(typId);
    aendern({ typen: liste }, "Maschinentyp gespeichert.");
  };

  // Ohne Passwort und PIN gibt es seit 1.75.0 nicht mehr (Wunsch Patrick
  // 14. Oktober 2026); vergessen heisst: Admin setzt ein neues Passwort
  const anmeldungText = mitPin ? "Meldet sich mit PIN an." : "Meldet sich mit Passwort an.";

  return (
    <div className="dialog nutzerfenster">
      <button className="dialog__schliessen-inline" title="Schliessen" onClick={zu}>✕</button>
      <div className="nutzerfenster__kopf">
        <BildWahl url={u.bild_url} name={wer} kennung={u.id}
          speichern={(adresse) => aendern({ bild_url: adresse }, adresse ? "Bild gespeichert." : "Bild entfernt.")} />
        <label className="feld nutzerfenster__name"><span>Name</span>
          <Feld className="namensfeld-liste" data-name={u.id} wert={u.full_name} placeholder={u.email || ""}
            speichern={(name) => aendern({ full_name: name || null }, "Name gespeichert.")} /></label>
      </div>
      <div className="nutzerfenster__mail">{u.email}</div>

      <div className="nutzerfenster__raster">
        <label className="feld"><span>Rolle</span>
          {selbst
            ? <div className="nutzerfenster__wert">{ROLLEN[u.role] || u.role}</div>
            : <select className="auswahl" data-rolle={u.id} value={u.role || ""} onChange={(e) => rolle(e.target.value)}>
                {Object.keys(ROLLEN).map((w) => <option key={w} value={w}>{ROLLEN[w]}</option>)}
              </select>}</label>
        <label className="feld"><span>Geburtstag</span>
          <input type="date" className="gebfeld" data-geb={u.id} value={u.geburtstag || ""}
            onChange={(e) => aendern({ geburtstag: e.target.value || null }, "Geburtstag gespeichert.")} /></label>
        {u.role !== "extern" && (
          <label className="feld"><span>Startseite nach dem Anmelden</span>
            <select className="auswahl" data-startseite={u.id} value={u.startseite || ""}
              onChange={(e) => aendern({ startseite: e.target.value || null }, "Startseite gespeichert.")}>
              <option value="">Start (wie bisher)</option>
              {startSeiten(u).map((x) => <option key={x.pfad} value={x.pfad}>{x.titel}</option>)}
            </select></label>)}
        <label className="feld"><span>Kürzel auf dem Balken</span>
          <Feld className="kuerzelfeld" data-plan-kuerzel={u.id} maxLength={4} gross wert={u.initialen}
            speichern={(k) => aendern({ initialen: k || null }, "Kürzel gespeichert.")} /></label>
        <div className="nutzerfenster__haken">
          <label className="schalter"><input type="checkbox" data-plan-ist={u.id} checked={!!u.ist_planer}
            onChange={(e) => plant(e.target.checked)} /><span>Plant (erscheint unter „Eingeplant von“)</span></label>
          <label className="schalter"><input type="checkbox" data-andere={u.id} checked={istAndererNutzer(u)}
            onChange={(e) => aendern({ andere_nutzer: e.target.checked },
              e.target.checked ? "Steht jetzt unter „Andere Nutzer“." : "Steht jetzt bei den Personen.")} />
            <span>Andere Nutzer (Kachel bei der Anmeldung unten unter „Andere Nutzer“)</span></label>
          {u.role === "admin"
            ? <div className="nutzerfenster__wert">Materialplatz bearbeiten: immer</div>
            : <label className="schalter"><input type="checkbox" data-matplatz={u.id} checked={!!u.darf_materialplatz}
                onChange={(e) => aendern({ darf_materialplatz: e.target.checked },
                  e.target.checked ? "Darf jetzt den Materialplatz bearbeiten." : "Materialplatz nur noch ansehen.")} />
                <span>Materialplatz bearbeiten (Feld im Auftragsfenster)</span></label>}
          {u.role !== "admin" && u.role !== "extern" && (
            <label className="schalter"><input type="checkbox" data-notizrecht={u.id}
              checked={!!u.darf_notiz || !!u.darf_materialplatz} disabled={!!u.darf_materialplatz}
              onChange={(e) => aendern({ darf_notiz: e.target.checked },
                e.target.checked ? "Darf jetzt die Notiz für die Maschine bearbeiten." : "Notiz nur noch ansehen.")} />
              <span>Notiz für die Maschine bearbeiten (Feld im Auftragsfenster{u.darf_materialplatz ? ", schon mit Materialplatz" : ""})</span></label>)}
        </div>
      </div>

      {/* Seit 1.445.0 statt der Parks (Wunsch Patrick 7. November 2026):
          alle sehen alle Parks, der eigene Typ wird vorgewählt */}
      {typen.length > 0 && u.role !== "extern" && u.role !== "dienst" && (
        <div className="nutzerfenster__teil">
          <h3>Arbeitet an Maschinentyp</h3>
          <p className="es-gruppe__text">Wird in Produktion und Pad Mode vorgewählt. Auf der Startseite
            stehen die Probleme dieser Typen zuoberst, alle anderen zusammengefasst unter „Andere Probleme“ (Admins sehen immer alle offen).
            Sehen kann die Person trotzdem alle Parks.</p>
          <div className="parkzeile__wahl">{typen.map((t) => (
            <label className="parkchip" key={t.id}>
              <input type="checkbox" data-tu={u.id} data-tt={t.id} checked={(u.typen || []).includes(t.id)}
                onChange={(e) => typUmschalten(t.id, e.target.checked)} />
              <span>{t.name}</span></label>
          ))}</div>
        </div>
      )}

      {darfErpRechteSetzen() && u.role !== "extern" && u.role !== "dienst" && <ErpRechte u={u} setU={setU} />}

      <div className="nutzerfenster__teil">
        <h3>Anmeldung</h3>
        <p className="es-gruppe__text">{anmeldungText} „Passwort setzen“ nimmt eine PIN weg.</p>
        <div className="bu-anmeldung nutzerfenster__knoepfe">
          <button className="knopf knopf--klein" data-pinsetzen={u.id} onClick={pinSetzen}>
            {mitPin ? "PIN ändern" : "PIN setzen"}</button>
          <button className="knopf knopf--klein" data-pwsetzen={u.id} onClick={passwortSetzen}>Passwort setzen</button>
        </div>
      </div>

      <div className="dialog__knoepfe nutzerfenster__fuss">
        {!selbst && <button className={u.is_active ? "linkknopf linkknopf--gefahr" : "knopf"} data-aktiv={u.id}
          data-wert={u.is_active ? "0" : "1"} onClick={aktiv}>{u.is_active ? "Deaktivieren" : "Aktivieren"}</button>}
        <button className="knopf knopf--haupt" data-zu="" onClick={zu}>Fertig</button>
      </div>
    </div>
  );
}

// HOFER-ERP: Zugang und Benutzergruppe je Person (seit 1.969.0, Wunsch
// Patrick 29. November 2026). Sieht nur Patrick; Externe und Dienstkonten
// bekommen das Feld gar nicht, Admins dürfen alles (24. November 2026).
// Die Gruppen selbst stehen unter Einstellungen → ERP-Rechte.
function ErpRechte({ u, setU }) {
  const [gruppen, setGruppen] = useState(null);
  useEffect(() => { gruppenLaden().then(setGruppen); }, []);
  const istAdm = u.role === "admin";
  const ein = u.einstellungen || {};
  const zugang = istAdm || !!ein.erpSehen;

  // Liest die einstellungen frisch, damit nichts überschrieben wird,
  // was die Person inzwischen selbst gespeichert hat
  const speichern = async (was, gut) => {
    const alt0 = u.einstellungen;
    // gleich anzeigen, damit das Häkchen beim Klick umspringt
    setU((x) => ({ ...x, einstellungen: erpEinstellungenNeu(x.einstellungen, was, gruppen) }));
    const r = await alt.db.from("profiles").select("einstellungen").eq("id", u.id).maybeSingle();
    if (r.error) { alt.meldung(alt.fehlertext(r.error), "fehler"); setU((x) => ({ ...x, einstellungen: alt0 })); return; }
    const neu = erpEinstellungenNeu(r.data && r.data.einstellungen, was, gruppen);
    setU((x) => ({ ...x, einstellungen: neu }));
    const { error } = await alt.db.from("profiles").update({ einstellungen: neu }).eq("id", u.id);
    if (error) { alt.meldung(alt.fehlertext(error), "fehler"); setU((x) => ({ ...x, einstellungen: alt0 })); return; }
    alt.meldung(gut, "gut");
  };
  const g = gruppen && ein.erpGruppe ? gruppen.find((x) => x.id === ein.erpGruppe) : null;

  return (
    <div className="nutzerfenster__teil" data-erp-rechte={u.id}>
      <h3>HOFER-ERP</h3>
      {istAdm
        ? <p className="es-gruppe__text">Admins dürfen im HOFER-ERP alles.</p>
        : <>
          <label className="schalter"><input type="checkbox" data-erp-zugang={u.id} checked={zugang}
            onChange={(e) => speichern({ zugang: e.target.checked },
              e.target.checked ? "Sieht jetzt das HOFER-ERP." : "Sieht das HOFER-ERP nicht mehr.")} />
            <span>Zugriff auf das HOFER-ERP</span></label>
          {zugang && gruppen && <label className="feld"><span>Benutzergruppe</span>
            <select className="auswahl" data-erp-gruppe-wahl={u.id} value={ein.erpGruppe || ""}
              onChange={(e) => speichern({ gruppe: e.target.value }, "Gruppe gespeichert.")}>
              <option value="">Ohne Gruppe: darf alles</option>
              {gruppen.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              {ein.erpGruppe && !g && <option value={ein.erpGruppe}>(gelöschte Gruppe: sieht nichts)</option>}
            </select></label>}
          {zugang && g && <p className="es-gruppe__text" data-erp-gruppe-rechte="">{ERP_BEREICHE
            .filter(([w]) => (g.rechte || {})[w]).map(([w, t]) => t + ": " + (g.rechte[w] === "schreiben" ? "schreiben" : "lesen")).join(" · ")
            || "Diese Gruppe sieht noch keinen Bereich."}</p>}
          {zugang && <p className="es-gruppe__text">Gruppen anlegen und Rechte festlegen: Einstellungen → ERP-Rechte.</p>}
        </>}
    </div>
  );
}

// ---------- Personen ohne Login ----------

async function personenLaden() {
  const r = await alt.zeitlimit(alt.db.from("people").select("*").order("name"), 8000, "Personen");
  if (r.error) throw r.error;
  return r.data || [];
}

function Personen() {
  const { daten: leute, fehler, neu } = useDaten(personenLaden, []);
  const oeffnen = (person) => {
    alt.plan.imDialog = true;
    fensterOeffnen((zu) => <PersonFenster person={person} zu={zu} fertig={neu} />, () => { alt.plan.imDialog = false; });
  };
  const loeschen = async (m) => {
    const ok = await alt.nachfragen({ titel: "Person löschen", text: m.name + " wird aus der Liste entfernt.",
      bestaetigen: "Löschen", gefahr: true });
    if (!ok) return;
    const { error } = await alt.db.from("people").delete().eq("id", m.id);
    if (error) alt.meldung(alt.fehlertext(error), "fehler");
    else { alt.meldung("Gelöscht."); neu(); }
  };

  let inhalt;
  if (fehler && !leute) inhalt = <p className="hinweis">Noch nicht verfügbar: {alt.fehlertext(fehler)}</p>;
  else if (!leute) inhalt = <div className="laedt">Wird geladen …</div>;
  else if (!leute.length) inhalt = <p className="es-leer">Noch niemand eingetragen.</p>;
  else {
    inhalt = (
      <table className="tabelle"><tbody>{leute.map((m) => (
        <tr key={m.id}>
          <td><div className="bl-person"><Bild url={m.bild_url} name={m.name} /><span>{m.name}</span></div></td>
          <td className="klein">{m.geburtstag ? alt.langDatum(m.geburtstag) : "–"}</td>
          <td className="rechts nowrap">
            <button className="linkknopf" data-pe={m.id} onClick={() => oeffnen(m)}>Bearbeiten</button>
            <button className="linkknopf linkknopf--gefahr" data-peweg={m.id} data-name={m.name}
              onClick={() => loeschen(m)}>Löschen</button>
          </td>
        </tr>
      ))}</tbody></table>
    );
  }
  return (
    <Gruppe titel="Personen ohne Login"
      text="Nur für den Geburtstag auf der Startseite."
      aktionen={<button className="knopf knopf--klein" id="pe-neu" onClick={() => oeffnen(null)}>+ Person</button>}>
      <div id="personenliste">{inhalt}</div>
    </Gruppe>
  );
}

function PersonFenster({ person, zu, fertig }) {
  const [name, setName] = useState(person ? person.name || "" : "");
  const [geb, setGeb] = useState(person ? person.geburtstag || "" : "");
  const [bild, setBild] = useState(person ? person.bild_url || null : null);

  const bildWaehlen = async (e) => {
    const f = (e.target.files || [])[0];
    e.target.value = "";
    if (!f) return;
    try {
      const adresse = await bildHochladen(f, "person/" + Date.now() + ".jpg");
      if (!adresse) return;
      setBild(adresse);
      alt.meldung("Bild übernommen.");
    } catch (f2) { alt.meldung(alt.fehlertext(f2), "fehler"); }
  };

  const speichern = async () => {
    const n = name.trim();
    if (!n) { alt.meldung("Bitte einen Namen eintragen.", "warn"); return; }
    const daten = { name: n, geburtstag: geb || null, bild_url: bild };
    const { error } = person
      ? await alt.db.from("people").update(daten).eq("id", person.id)
      : await alt.db.from("people").insert(daten);
    zu();
    if (error) alt.meldung(alt.fehlertext(error), "fehler");
    else { alt.meldung("Gespeichert."); fertig(); }
  };

  return (
    <div className="dialog">
      <h2>{person ? "Person bearbeiten" : "Neue Person"}</h2>
      <div className="kontokopf">
        {bild
          ? <img className="profilbild-gross" id="pd-vorschau" src={bild} alt="" />
          : <span className="profilbild-gross kopf__bild--leer" id="pd-vorschau">{(name || "?").charAt(0).toUpperCase()}</span>}
        <label className="knopf bildknopf">Bild wählen<input type="file" id="pd-datei" accept="image/*" hidden onChange={bildWaehlen} /></label>
        {bild && <button type="button" className="knopf knopf--still" id="pd-bildweg" onClick={() => setBild(null)}>Entfernen</button>}
      </div>
      <label className="feld"><span>Name</span>
        <input type="text" id="pd-name" data-fokus="" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="feld"><span>Geburtstag</span>
        <input type="date" id="pd-geb" value={geb} onChange={(e) => setGeb(e.target.value)} /></label>
      <div className="dialog__knoepfe">
        <button className="knopf knopf--still" id="pd-nein" data-nein="" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" id="pd-ja" onClick={speichern}>Speichern</button>
      </div>
    </div>
  );
}
