// =================================================================
//  EINSTELLUNGEN
//  Fenster mit Reitern. Allgemein, Backup und Fehlerprotokoll sind
//  hier, Dokumente, Farben und Material sowie Nutzer in eigenen
//  Dateien daneben.
//
//  Welcher Reiter zuletzt offen war, merkt sich einst.reiter im alten
//  Programm, damit das Fenster beim nächsten Öffnen dort weitermacht.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt } from "../bruecke.jsx";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { wiederOeffner } from "../teile/wiederherstellen.js";
import { zuschneiden } from "../teile/Zuschnitt.jsx";
import Dokumente from "./Dokumente.jsx";
import Farben from "./Farben.jsx";
import Symbole from "./Symbole.jsx";
import MahnBilder from "./MahnBilder.jsx";
import Nutzer from "./Nutzer.jsx";
import ErpRechte from "./ErpRechte.jsx";
import ServerStatus from "./ServerStatus.jsx";
import { darfErpRechteSetzen } from "../daten/erpRechte.js";
import Sicherung from "./Sicherung.jsx";
import PlanwandArchiv from "./PlanwandArchiv.jsx";
import EinrichtblattPdf from "./EinrichtblattPdf.jsx";
import RadioSender from "./Radio.jsx";
import Temp from "./Temp.jsx";
import Wartung from "./Wartung.jsx";
import Arbeitskleider from "./Arbeitskleider.jsx";
import { bestellmailOeffnen } from "./Bestellmail.jsx";
import { meldungenVerwalten } from "../teile/anmeldeMeldungen.jsx";
import { adressenAus, verteilerLaden, verteilerSpeichern } from "../teile/ferienTermin.js";
import { erpAdresse } from "../seiten/erp/erpFenster.js";
import { Gruppe, Zeile, SchalterZeile, ReiterZeichen } from "./teile.jsx";
import { Mailkonto } from "./Mailkonto.jsx";
import { menueFestAnwenden, menueFest } from "../huelle/Geruest.jsx";
import { todosSichtbar } from "../pad/planerTab.js";
import { REITER as ERP_REITER, reiterDarf as erpReiterDarf, reiterAus as erpReiterAus, startReiter as erpStartReiter, AUS as ERP_AUS, START as ERP_START } from "../seiten/erp/erpReiter.js";
import { erpZugang, gruppenLaden as erpGruppenLaden } from "../daten/erpRechte.js";
import { mobilGeraet } from "../seiten/zeit/app.js";

// Wer nicht Admin ist, sieht nur „Allgemein“ (Wunsch Patrick,
// 7. Oktober 2026: „für alle nicht Admins nur Allgemein sichtbar“).
// Ausnahme: Das Konto Planwand sieht auch „Dokumente“ und „Backup“
// (111.123.0) und seit 111.124.0 alles wie ein Admin ausser „Nutzer“
// (Wunsch Patrick, 9. Oktober 2026: „Planwand soll bei Einstellungen
// alles machen können wie Admin“), erkannt an darfDokumenteUndSicherung().
// Seit 1.12.3 wieder nur Allgemein, Dokumente und Backup (Wunsch Patrick,
// 9. Oktober 2026: „Planwand soll nur allgemein dokumente backup sehen“).
// Nutzer (Passwörter anderer, PINs anderer, Rollen) bleibt bei Admins. true = nur Admins, "dok" = Admins und Planwand,
// "mat" = Admins und wer „Materialplatz bearbeiten“ hat, "temp" = alle
// ausser Externen und Dienst (Temp-Ordner, seit 1.310.0 hier statt im Menü).
const REITER = [["allgemein", "Allgemein"], ["temp", "Temp", "temp"], ["dokumente", "Dokumente", "dok"], ["backup", "Backup", "dok"],
                ["wartung", "Wartung", "wartung"],
                // Arbeitskleider seit 1.1238.0 (Wunsch Patrick 14. Dezember
                // 2026: „welchen jeder sieht und anpassen kann von jedem“),
                // wie Wartung alle ausser Externen und Dienst
                ["arbeitskleider", "Arbeitskleider", "wartung"],
                // Eigene Reiter seit 1.430.0 (Wunsch Patrick 5. November 2026:
                // „mach Radio und Outlook je separat Reiter bei Einstellungen“),
                // vorher beides unter Allgemein; nur Admins wie vorher
                ["outlook", "Outlook", true], ["radio", "Radio", true],
                ["fehler", "Fehlerprotokoll", true], ["farben", "Farben und Material", "mat"],
                ["symbole", "Symbole", true],
                ["nutzer", "Nutzer", true],
                // Benutzergruppen fürs HOFER-ERP, nur Patrick (seit 1.969.0)
                ["erprechte", "ERP-Rechte", "erp"]];

const THEMEN = [["blau", "Blau"], ["rot", "Rot"], ["gruen", "Grün"], ["gelb", "Gelb"],
                ["rosa", "Rosa"], ["violett", "Violett"], ["orange", "Orange"]];

export function einstellungenOeffnen() {
  if (document.querySelector(".dialog--einstellungen")) return;
  alt.plan.imDialog = true;
  // Nach dem Neuladen wieder offen, im selben Reiter (alt.einst.reiter)
  fensterOeffnen((zu) => <Einstellungen zu={zu} />, () => { alt.plan.imDialog = false; }, null,
    { art: "einstellungen" });
}
wiederOeffner("einstellungen", () => einstellungenOeffnen());

function Einstellungen({ zu }) {
  const bin = alt.istAdmin();
  // Nur Reiter, für die man die Rechte hat. War zuletzt einer offen,
  // den diese Person nicht sehen darf — etwa weil vorher ein Admin
  // am selben Gerät angemeldet war —, geht es auf den ersten zurück.
  const dok = alt.darfDokumenteUndSicherung();
  // Farben und Material auch für alle mit dem Häkchen „Materialplatz
  // bearbeiten“ (seit 1.172.0, Wunsch Patrick 24. Oktober 2026)
  const mat = alt.darfMaterialplatz();
  const temp = !alt.istExtern() && alt.meineRolle() !== "dienst";
  // Wartung im Pad Mode: seit 1.505.1 sehen alle ausser Externen und Dienst
  // die Vorlagen und Zuteilungen (Wunsch Patrick 12. November 2026:
  // „Wartungsvorlagen sollen alle alle sehen“); ablegen und ändern weiter nur
  // mit Schreibrecht (`darf` in WartungVorlagen.jsx und Wartung.jsx)
  const wartung = !alt.istExtern() && alt.meineRolle() !== "dienst";
  const reiter = REITER.filter(([, , wer]) => wer === "erp" ? darfErpRechteSetzen() : wer === "temp" ? temp : wer === "wartung" ? wartung
    : !wer || bin || (wer === "dok" && dok) || (wer === "mat" && mat));
  if (!reiter.some(([w]) => w === alt.einst.reiter)) alt.einst.reiter = reiter[0][0];
  const [offen, setOffen] = useState(alt.einst.reiter);
  const waehlen = (w) => { alt.einst.reiter = w; setOffen(w); };

  let inhalt;
  if (offen === "allgemein") inhalt = <Allgemein bin={bin} />;
  else if (offen === "backup") inhalt = <Backup />;
  // Oben der Server-Status (seit 1.1019.0), darunter das Protokoll
  else if (offen === "fehler") inhalt = <><ServerStatus /><Fehlerprotokoll /></>;
  // Kreditorenrechnungen (nur Admins, seit 1.268.0) sind seit 1.999.0 im
  // HOFER-ERP unter Rechnungen → Fibu (Wunsch Patrick 1. Dezember 2026)
  else if (offen === "dokumente") inhalt = <><Dokumente />{alt.istAdmin() && <KreditorenUmgezogen />}</>;
  else if (offen === "farben") inhalt = <Farben />;
  else if (offen === "temp") inhalt = <Temp />;
  else if (offen === "wartung") inhalt = <Wartung />;
  else if (offen === "arbeitskleider") inhalt = <Arbeitskleider />;
  else if (offen === "outlook") inhalt = <><Mailkonto /><FerienVerteiler /></>;
  else if (offen === "radio") inhalt = <RadioSender />;
  else if (offen === "symbole") inhalt = <><Symbole /><MahnBilder /></>;
  else if (offen === "erprechte") inhalt = <ErpRechte />;
  else inhalt = <Nutzer />;

  return (
    <div className="dialog dialog--breit dialog--einstellungen es">
      <div className="einstellungenkopf">
        <h1 className="seitentitel">Einstellungen</h1>
        {/* Der Ablauf (Nachfrage, Abmelden, Aufräumen) liegt im alten Programm */}
        <button className="knopf knopf--gefahr" id="ab"
          onClick={() => window.abmeldenFragen && window.abmeldenFragen()}>Abmelden</button>
        <button className="dialog__schliessen-inline" title="Schliessen" data-zu="" onClick={zu}>✕</button>
      </div>
      {/* Breit: Reiter als Leiste links, der Inhalt rollt daneben.
          Schmal: Reiter oben zum Wischen. */}
      <div className="es-rumpf">
        <nav className="reiter es-reiter" aria-label="Bereiche der Einstellungen">
          {reiter.map(([w, t]) => (
            <button key={w} className={"reiter__knopf es-reiter__knopf" + (offen === w ? " aktiv" : "")}
              data-einst={w} aria-current={offen === w ? "page" : undefined}
              onClick={() => waehlen(w)}><ReiterZeichen name={w} /><span>{t}</span></button>
          ))}
        </nav>
        <div id="einst-inhalt" className="es-inhalt" key={offen}>{inhalt}</div>
      </div>
    </div>
  );
}

// ---------- Allgemein ----------

function Allgemein({ bin }) {
  return (
    <>
      <MeinKonto />
      <Darstellung />
      {!alt.istExtern() && alt.meineRolle() !== "dienst" && <PlanInfoWahl />}
      {!alt.istExtern() && alt.meineRolle() !== "dienst" && <AuftragFensterWahl />}
      {erpZugang(alt.profil) && <ErpAnsichtWahl />}
      {bin && <AnmeldeMeldungen />}
      {(bin || alt.darfDokumenteUndSicherung()) && <Bestellmail />}
      {bin && <Betriebsferien />}
      <UeberDieApp />
    </>
  );
}

function MeinKonto() {
  const profil = alt.profil || {};
  const [bild, setBild] = useState(profil.bild_url || null);
  const [name, setName] = useState(profil.full_name || "");
  const [geburtstag, setGeburtstag] = useState(profil.geburtstag || "");
  // Telefon fürs eigene Konto (seit 1.748.0): Dokumente wie der 8D-Report
  // nehmen Name, Mail und Telefon von hier (Wunsch Patrick 23. November 2026)
  const [telefon, setTelefon] = useState(() => String(alt.einstellungWert("telefon", "") || ""));
  const [passwort, setPasswort] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [mitPin, setMitPin] = useState(!!profil.ohne_passwort);
  const [merken, setMerken] = useState(() => alt.sitzungGemerkt(profil.email));
  const admin = alt.istAdmin();
  // Passwort und PIN ändert jeder an seinem eigenen Konto (Wunsch Patrick,
  // 9. Oktober 2026), nur Gerätekonten („Andere Nutzer“) und das
  // Dienstkonto nicht. Die Datenbank prüft dasselbe (sql/eigenes-passwort.sql).
  const selbst = admin || (!alt.istAndererNutzer() && profil.role !== "dienst");
  const db = alt.db;
  const { meldung, fehlertext } = alt;

  // ohne_passwort heisst seit 1.75.0 nur noch „mit PIN“: ganz ohne
  // Passwort und PIN geht nicht mehr (Wunsch Patrick 14. Oktober 2026)

  const bildWaehlen = async (e) => {
    const f = (e.target.files || [])[0];
    e.target.value = "";
    if (!f) return;
    try {
      const klein = await zuschneiden(f, { kante: 400 });
      if (!klein) return;
      const pfad = "profil/" + profil.id + "-" + Date.now() + ".jpg";
      const r = await db.storage.from("profilbilder").upload(pfad, klein, { contentType: "image/jpeg" });
      if (r.error) throw r.error;
      const url = db.storage.from("profilbilder").getPublicUrl(pfad).data.publicUrl;
      const u = await db.from("profiles").update({ bild_url: url }).eq("id", profil.id);
      if (u.error) throw u.error;
      profil.bild_url = url;
      setBild(url);
      meldung("Bild gespeichert.");
    } catch (f2) { meldung(fehlertext(f2), "fehler"); }
  };

  const nameSpeichern = async () => {
    const n = name.trim();
    const { error } = await db.from("profiles").update({ full_name: n }).eq("id", profil.id);
    if (error) return meldung(fehlertext(error), "fehler");
    profil.full_name = n;
    // Die Kopfzeile setzt den Namen nur beim Aufbau; hier gleich nachziehen
    const anz = document.querySelector("[data-benutzername]");
    if (anz) anz.textContent = n || profil.email;
    meldung("Name gespeichert.");
  };

  const geburtstagSpeichern = async (wert) => {
    setGeburtstag(wert);
    const { error } = await db.from("profiles").update({ geburtstag: wert || null }).eq("id", profil.id);
    if (error) meldung(fehlertext(error), "fehler");
    else { profil.geburtstag = wert || null; meldung("Gespeichert."); }
  };

  // Gerät merken: der Schlüssel der laufenden Sitzung wird aufgehoben
  const merkenAendern = async (e) => {
    const an = e.target.checked;
    setMerken(an);
    const s = await alt.sitzung();
    alt.sitzungMerken(profil.email, an && s ? s.refresh_token : null);
    meldung(an ? "Dieses Gerät merkt sich deine Anmeldung."
      : "Dieses Gerät fragt ab jetzt wieder nach Passwort oder PIN.");
  };

  // Ein eigenes Passwort ersetzt die PIN
  const pinAufheben = async () => {
    const r = await db.rpc("pin_entfernen");
    if (r.error) await db.from("profiles").update({ ohne_passwort: false }).eq("id", profil.id);
    profil.ohne_passwort = false;
    setMitPin(false);
  };

  const passwortAendern = async () => {
    // Mindestens 6 Zeichen (Wunsch Patrick, 11. Oktober 2026) — so viel
    // verlangt auch Supabase selbst, die Meldung kommt hier aber auf Deutsch.
    if (!passwort) return meldung("Bitte ein Passwort eingeben.", "warn");
    if (passwort.length < 6) return meldung("Das Passwort braucht mindestens 6 Zeichen.", "warn");
    const { error } = await db.auth.updateUser({ password: passwort });
    if (error) return meldung(fehlertext(error), "fehler");
    setPasswort("");
    if (profil.ohne_passwort) await pinAufheben();
    profil.ohne_passwort = false;
    setMitPin(false);
    meldung("Passwort geändert. Du meldest dich jetzt mit dem Passwort an.");
  };

  const pinSpeichern = async () => {
    const p = pin.trim(), p2 = pin2.trim();
    if (!/^\d{4,8}$/.test(p)) return meldung("Die PIN braucht 4 bis 8 Ziffern.", "warn");
    if (p !== p2) return meldung("Die beiden PINs sind nicht gleich.", "warn");
    const { error } = await db.rpc("pin_setzen", { p_pin: p });
    if (error) {
      return meldung(/pin_setzen/.test(error.message || "")
        ? "Dafür fehlt noch pin-anmeldung.sql in der Datenbank." : fehlertext(error), "fehler");
    }
    setPin(""); setPin2("");
    profil.ohne_passwort = true;
    setMitPin(true);
    meldung("PIN gespeichert. Ab jetzt: Kachel antippen und PIN eingeben.");
  };

  // PIN entfernen: erst ein neues Passwort, sonst wäre das Konto ohne Schutz
  const pinWeg = async () => {
    const w = await alt.dialogFelder({
      titel: "PIN entfernen",
      text: "Damit dein Konto geschützt bleibt, braucht es dafür ein Passwort.",
      felder: [{ name: "pw", label: "Neues Passwort", typ: "password", pflicht: true }],
      bestaetigen: "Speichern",
    });
    if (!w || !(w.pw || "")) return meldung("Kein Passwort eingegeben. Nichts geändert.", "warn");
    if (w.pw.length < 6) return meldung("Das Passwort braucht mindestens 6 Zeichen. Nichts geändert.", "warn");
    const r = await db.auth.updateUser({ password: w.pw });
    if (r.error) return meldung(fehlertext(r.error), "fehler");
    await pinAufheben();
    meldung("PIN entfernt. Du meldest dich jetzt mit dem Passwort an.");
  };

  const anzeigename = name.trim() || profil.email || "";
  return (
    <>
      <Gruppe titel="Mein Konto">
        <div className="es-konto">
          {bild
            ? <img className="profilbild-gross" src={bild} alt="" />
            : <span className="profilbild-gross kopf__bild--leer">
                {(anzeigename || "?").charAt(0).toUpperCase()}</span>}
          <div className="es-konto__wer">
            <div className="es-konto__name">{anzeigename}</div>
            <div className="es-zeile__hinweis">{profil.email || ""}</div>
          </div>
          <label className="knopf knopf--klein bildknopf">Bild wählen
            <input type="file" id="mk-datei" accept="image/*" hidden onChange={bildWaehlen} /></label>
        </div>
        <Zeile titel="Anzeigename">
          <div className="es-eingabe">
            <input type="text" id="mn" aria-label="Anzeigename" value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") nameSpeichern(); }} />
            <button className="knopf knopf--klein" id="ns" onClick={nameSpeichern}>Speichern</button>
          </div>
        </Zeile>
        <Zeile titel="Telefon" text="Steht in Dokumenten, die du erstellst, etwa im 8D-Report.">
          <input type="tel" id="mk-telefon" className="es-schmal" aria-label="Telefon" value={telefon}
            placeholder="032 677 55 77" onChange={(e) => setTelefon(e.target.value)}
            onBlur={() => { alt.einstellungSetzenWert("telefon", telefon.trim()); }} />
        </Zeile>
        <Zeile titel="Geburtstag" text="Erscheint auf der Startseite, wenn er in den nächsten zwei Wochen ansteht.">
          <input type="date" id="mk-geburtstag" className="es-schmal" aria-label="Geburtstag" value={geburtstag}
            onChange={(e) => geburtstagSpeichern(e.target.value)} />
        </Zeile>
      </Gruppe>

      <Gruppe titel="Anmeldung" id="es-anmeldung" text={(mitPin
        ? "Du meldest dich zurzeit mit deiner PIN an."
        : "Du meldest dich zurzeit mit deinem Passwort an.")
        + (selbst ? "" : " Passwort und PIN ändert ein Administrator.")}>
        {selbst && <>
        <Zeile titel="Neues Passwort" text={mitPin ? "Ersetzt deine PIN." : undefined}>
          <div className="es-eingabe">
            <input type="password" id="np" aria-label="Neues Passwort" autoComplete="new-password" value={passwort}
              onChange={(e) => setPasswort(e.target.value)} />
            <button className="knopf knopf--klein" id="ps" onClick={passwortAendern}>Passwort ändern</button>
          </div>
        </Zeile>
        <Zeile titel="PIN statt Passwort" text="Ersetzt das Passwort: Kachel antippen und PIN eingeben.">
          <div className="es-eingabe es-eingabe--pin">
            <input type="password" id="mk-pin" aria-label="PIN" inputMode="numeric" pattern="[0-9]*" maxLength={8}
              autoComplete="new-password" placeholder="4 bis 8 Ziffern" value={pin}
              onChange={(e) => setPin(e.target.value)} />
            <input type="password" id="mk-pin2" aria-label="PIN wiederholen" inputMode="numeric" pattern="[0-9]*"
              maxLength={8} autoComplete="new-password" placeholder="wiederholen" value={pin2}
              onChange={(e) => setPin2(e.target.value)} />
            <button className="knopf knopf--klein" id="mk-pinknopf" onClick={pinSpeichern}>PIN speichern</button>
          </div>
          {mitPin && <button className="linkknopf es-unterlink" id="mk-pinweg" onClick={pinWeg}>
            PIN entfernen und wieder mit Passwort anmelden</button>}
        </Zeile>
        </>}
        {alt.istAndererNutzer()
          ? <SchalterZeile id="mk-merken" titel="Auf diesem Gerät merken"
              text="Dieses Konto bleibt immer angemeldet, auch nach dem Schliessen." checked disabled />
          : <SchalterZeile id="mk-merken" titel="Auf diesem Gerät merken"
              text="Ein Tipp auf deine Kachel genügt hier, auch nach dem Abmelden."
              checked={merken} onChange={merkenAendern} />}
      </Gruppe>
    </>
  );
}

function Schalter({ id, name, titel, text, beiAenderung, an }) {
  return (
    <SchalterZeile id={id} titel={titel} text={text} defaultChecked={an ? an() : alt.einstellung(name)}
      onChange={(e) => {
        alt.einstellungSetzen(name, e.target.checked);
        if (beiAenderung) beiAenderung(e.target.checked);
      }} />
  );
}

function Darstellung() {
  const [thema, setThema] = useState(alt.themaJetzt());
  return (
    <Gruppe titel="Darstellung">
      <Zeile titel="Themenfarbe">
        <div className="themawahl">
          {THEMEN.map(([w, t]) => (
            <button key={w} type="button" className={"themaknopf themaknopf--" + w + (thema === w ? " aktiv" : "")}
              data-thema={w} aria-pressed={thema === w} onClick={() => { alt.themaSetzen(w); setThema(w); }}>
              <span className="themaknopf__punkt" />{t}</button>
          ))}
        </div>
      </Zeile>
      <Schalter id="e-dunkel" name="dunkel" titel="Dunkler Modus"
        beiAenderung={(an) => { document.body.classList.toggle("dunkel", an); alt.fensterleisteFaerben(); }} />
      {todosSichtbar() && <Schalter id="e-menuefest" name="navmenuefest" titel="Menü immer zeigen" an={menueFest}
        text="Die Menüpunkte bleiben in der Seitenleiste stehen, die Todos stehen darunter. Mit ☰ fährst du das Menü ein und aus, ohne Zeit. Ohne wechselt die Leiste nach 3 Minuten zu den Todos."
        beiAenderung={() => menueFestAnwenden()} />}
      <Schalter id="e-wochestart" name="wochestart" titel="Erfassung mit der Woche öffnen"
        text="Sonst öffnet die Erfassung mit dem Tag." />
      {/* Sofort wirksam, nicht erst nach dem nächsten Anmelden. Andere
          Nutzer (Planwand, Päckli Pad …) werden nie von selbst abgemeldet,
          da gibt es nichts zu wählen (Wunsch Patrick, 8. Oktober 2026). */}
      {alt.istAndererNutzer()
        ? <SchalterZeile id="e-angemeldet" titel="Angemeldet bleiben"
            text="Dieses Konto wird nie von selbst abgemeldet." checked disabled />
        : (mobilGeraet() && !(alt.profil && alt.profil.zeit_terminal))
        // Handy und iPad bleiben immer angemeldet (1.1177.0, Entscheid Patrick 10. Dezember 2026)
        ? <SchalterZeile id="e-angemeldet" titel="Angemeldet bleiben"
            text="Auf Handy und iPad bleibst du immer angemeldet, bis du selbst abmeldest." checked disabled />
        : <Schalter id="e-angemeldet" name="angemeldetbleiben" titel="Angemeldet bleiben"
            text="Ohne meldet sich die App nach fünf Minuten ohne Bedienung selbst ab. Nach 4 Stunden ohne Bedienung wird immer abgemeldet."
            beiAenderung={async (an) => {
              if (window.untaetigNeuStarten) window.untaetigNeuStarten();
              // Angemeldet bleiben heisst auch: das Gerät merkt sich die
              // Anmeldung, sonst ist sie weg, wenn der Tab zugeht (1.753.2)
              const p = alt.profil || {};
              if (an && p.email && !alt.sitzungGemerkt(p.email)) {
                const s = await alt.sitzung();
                if (s && s.refresh_token) alt.sitzungMerken(p.email, s.refresh_token);
              }
            }} />}
    </Gruppe>
  );
}

// Was im Fenster beim Drüberfahren über einen Planwand-Balken steht
// (1.924.0, Wunsch Patrick 27. November 2026: „benutzerdefiniert wählen,
// was im Fenster beim Drüberfahren angezeigt wird“). Häkchen ein/aus und
// mit ↑ ↓ die Reihenfolge. Gespeichert am Konto, gilt auf jedem Gerät
// sofort beim nächsten Drüberfahren. Externe haben die Wahl (noch) nicht.
function PlanInfoWahl() {
  const felder = alt.PLAN_INFO_FELDER;
  const name = (k) => (felder.find((f) => f[0] === k) || [])[1];
  // Liste aller Zeilen: gewählte in ihrer Reihenfolge, danach die übrigen
  const aufbauen = () => {
    const wahl = alt.planInfoWahl();
    return [...wahl.map((k) => ({ k, an: true })),
            ...felder.filter((f) => !wahl.includes(f[0])).map((f) => ({ k: f[0], an: false }))];
  };
  const [liste, setListe] = useState(aufbauen);
  const ablegen = (neu) => {
    setListe(neu);
    const an = neu.filter((x) => x.an).map((x) => x.k);
    alt.einstellungSetzenWert("planInfoFelder", an.length ? an.join(",") : "-");
  };
  const schieben = (i, um) => {
    const z = i + um;
    if (z < 0 || z >= liste.length) return;
    const neu = liste.slice();
    [neu[i], neu[z]] = [neu[z], neu[i]];
    ablegen(neu);
  };
  const standard = () => {
    alt.einstellungSetzenWert("planInfoFelder", "");
    setListe(felder.map((f) => ({ k: f[0], an: true })));
  };
  return (
    <Gruppe titel="Planwand: Fenster beim Drüberfahren"
      text="Wähle, was im Fenster steht, wenn du über einen Auftrag fährst. Mit den Pfeilen änderst du die Reihenfolge. HOCO Nr. und Siegel stehen immer oben. Gilt auf allen deinen Geräten."
      aktionen={<button type="button" className="knopf knopf--klein" data-planinfo-standard onClick={standard}>Wie am Anfang</button>}>
      <ul className="planinfo-wahl">
        {liste.map((x, i) => (
          <li key={x.k} className={"planinfo-wahl__zeile" + (x.an ? "" : " planinfo-wahl__zeile--aus")}>
            <label className="planinfo-wahl__name">
              <input type="checkbox" data-planinfo={x.k} checked={x.an}
                onChange={(e) => ablegen(liste.map((y) => (y.k === x.k ? { ...y, an: e.target.checked } : y)))} />
              <span>{name(x.k)}</span>
            </label>
            <button type="button" className="planinfo-wahl__pfeil" aria-label="Nach oben" title="Nach oben"
              disabled={i === 0} onClick={() => schieben(i, -1)}>↑</button>
            <button type="button" className="planinfo-wahl__pfeil" aria-label="Nach unten" title="Nach unten"
              disabled={i === liste.length - 1} onClick={() => schieben(i, 1)}>↓</button>
          </li>
        ))}
      </ul>
    </Gruppe>
  );
}

// Was im Auftragsfenster steht, wenn man einen bestehenden Auftrag öffnet
// (1.931.0, Wunsch Patrick 27. November 2026). Nur ein/aus, die Anordnung
// bleibt, weil das Fenster als Formular aufgebaut ist. Ein neuer Auftrag
// zeigt immer alles, damit kein Pflichtfeld fehlt.
function AuftragFensterWahl() {
  const felder = alt.AUFTRAG_FENSTER_FELDER;
  const [aus, setAus] = useState(() => alt.auftragFensterAus());
  const ablegen = (neu) => { setAus(neu); alt.einstellungSetzenWert("auftragFensterAus", neu.join(",")); };
  return (
    <Gruppe titel="Planwand: Auftragsfenster"
      text="Wähle, was im Fenster steht, wenn du einen Auftrag öffnest. Ein neuer Auftrag zeigt immer alles. Gilt auf allen deinen Geräten."
      aktionen={<button type="button" className="knopf knopf--klein" data-auftragwahl-standard onClick={() => ablegen([])}>Alles zeigen</button>}>
      <ul className="planinfo-wahl">
        {felder.map(([k, name]) => (
          <li key={k} className={"planinfo-wahl__zeile" + (aus.includes(k) ? " planinfo-wahl__zeile--aus" : "")}>
            <label className="planinfo-wahl__name">
              <input type="checkbox" data-auftragwahl={k} checked={!aus.includes(k)}
                onChange={(e) => ablegen(e.target.checked ? aus.filter((x) => x !== k) : [...aus, k])} />
              <span>{name}</span>
            </label>
          </li>
        ))}
      </ul>
    </Gruppe>
  );
}

// HOFER-ERP: welcher Bereich beim Öffnen kommt und welche Kacheln oben stehen
// (1.1133.0, Patrick 9. Dezember 2026: „in den einstellungen, soll
// benutzerdefiniert das startfenster und die angezeigten bereiche eingestellt
// werden können“). Nur Bereiche, die man sehen darf. Gilt auf allen Geräten.
function ErpAnsichtWahl() {
  const [, setGeladen] = useState(false);
  useEffect(() => { erpGruppenLaden().then(() => setGeladen(true)); }, []);
  const [aus, setAus] = useState(erpReiterAus);
  const [start, setStart] = useState(erpStartReiter);
  const frei = ERP_REITER.filter(([w]) => erpReiterDarf(w));
  const melden = () => window.dispatchEvent(new Event("hofer-erp-ansicht"));
  const ausAblegen = (neu) => {
    if (frei.length && frei.every(([w]) => neu.includes(w))) { alt.meldung("Mindestens ein Bereich muss sichtbar bleiben.", "warn"); return; }
    setAus(neu); alt.einstellungSetzenWert(ERP_AUS, neu.join(","));
    // Ein ausgeblendeter Startbereich wäre verwirrend: dann wieder „wie zuletzt“
    if (start && neu.includes(start)) { setStart(""); alt.einstellungSetzenWert(ERP_START, ""); }
    melden();
  };
  const startAblegen = (w) => { setStart(w); alt.einstellungSetzenWert(ERP_START, w); melden(); };
  if (!frei.length) return null;
  return (
    <Gruppe titel="HOFER-ERP: Start und Bereiche"
      text="Wähle, welcher Bereich beim Öffnen des ERP kommt und welche Kacheln oben stehen. Ausgeblendete Bereiche gehen über Verweise (etwa einen Beleg aus der Planwand) trotzdem auf. Gilt auf allen deinen Geräten."
      aktionen={<button type="button" className="knopf knopf--klein" data-erpansicht-standard onClick={() => { ausAblegen([]); startAblegen(""); }}>Alles zeigen</button>}>
      <Zeile titel="Startfenster" text="Dieser Bereich ist offen, wenn du das ERP öffnest.">
        <select className="auswahl" data-erp-start value={start} onChange={(e) => startAblegen(e.target.value)}>
          <option value="">Wie zuletzt geöffnet</option>
          {frei.filter(([w]) => !aus.includes(w)).map(([w, t, z]) => <option key={w} value={w}>{z} {t}</option>)}
        </select>
      </Zeile>
      <ul className="planinfo-wahl">
        {frei.map(([w, t, z]) => (
          <li key={w} className={"planinfo-wahl__zeile" + (aus.includes(w) ? " planinfo-wahl__zeile--aus" : "")}>
            <label className="planinfo-wahl__name">
              <input type="checkbox" data-erp-bereich={w} checked={!aus.includes(w)}
                onChange={(e) => ausAblegen(e.target.checked ? aus.filter((x) => x !== w) : [...aus, w])} />
              <span>{z} {t}</span>
            </label>
          </li>
        ))}
      </ul>
    </Gruppe>
  );
}

// Meldungen beim Anmelden (1.44.0, Wunsch Patrick 13. Oktober 2026):
// Admins schreiben hier, was neu ist; alle sehen es nach dem Anmelden.
function AnmeldeMeldungen() {
  return (
    <Gruppe titel="Meldungen beim Anmelden">
      <Zeile titel="Meldungen" text="Erscheint bei allen nach dem Anmelden, bis sie auf „Gelesen“ tippen. Zum Beispiel, um Neues in der App zu erklären.">
        <button className="knopf knopf--klein" id="am-verwalten" onClick={meldungenVerwalten}>Verwalten …</button>
      </Zeile>
    </Gruppe>
  );
}

// Text der Bestellmail (Admins und Planwand seit 111.124.0, eigenes
// Fenster). Den PIN der Planwand gibt es nicht mehr (9. Oktober 2026).
function Bestellmail() {
  return (
    <Gruppe titel="Für alle">
      {/* Der Text steht nicht mehr hier, sondern im eigenen Fenster mit Vorschau */}
      <Zeile titel="Text für Bestellmails" text="Die Mail an den Lieferanten mit Logos und Links.">
        <button className="knopf knopf--klein" id="bestellmail-oeffnen" onClick={bestellmailOeffnen}>Text bearbeiten</button>
      </Zeile>
    </Gruppe>
  );
}

// Empfänger des Outlook-Termins beim Eintragen von Ferien (1.235.0,
// Wunsch Patrick 27. Oktober 2026), nur Admins; src/teile/ferienTermin.js
function FerienVerteiler() {
  const [text, setText] = useState("");
  const [gespeichert, setGespeichert] = useState("");
  useEffect(() => { verteilerLaden().then((v) => { setText(v); setGespeichert(v); }); }, []);
  const speichern = async () => {
    const falsch = text.split(/[\s,;]+/).filter((a) => a && !adressenAus(a).length);
    try {
      const neu = await verteilerSpeichern(text);
      setText(neu); setGespeichert(neu);
      alt.meldung(falsch.length ? "Gespeichert. Weggelassen, weil keine Mailadresse: " + falsch.join(", ") : "Empfänger gespeichert.",
        falsch.length ? "warn" : "gut");
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  return (
    <Gruppe titel="Ferien">
      <Zeile breit titel="Outlook-Termin an" text="Beim Eintragen von Ferien macht die App eine Mail mit dem Termin für den Kalender an diese Adressen. Mehrere mit Komma, Strichpunkt oder je auf einer Zeile. Leer = keine Mail.">
        <textarea id="ferien-verteiler" rows={3} value={text} placeholder="name@hoferco.ch; ..."
          onChange={(e) => setText(e.target.value)} style={{ width: "100%" }} />
        {text !== gespeichert && (
          <button className="knopf knopf--klein knopf--haupt" id="ferien-verteiler-speichern" onClick={speichern}>Speichern</button>
        )}
      </Zeile>
    </Gruppe>
  );
}

// Betriebsferien (1.266.0, Wunsch Patrick 29. Oktober 2026): Kalender-
// wochen, die jedes Jahr frei sind; die Planwand blendet sie aus und
// zählt sie nicht als Arbeitstage (betriebsferienSetzen in app.js).
function Betriebsferien() {
  const jetzt = () => alt.betriebsferienKw().join(", ");
  const [text, setText] = useState(jetzt);
  const [gespeichert, setGespeichert] = useState(jetzt);
  const speichern = async () => {
    const teile = text.split(/[\s,;]+/).filter(Boolean);
    const wochen = teile.map(Number);
    if (wochen.some((n) => !Number.isInteger(n) || n < 1 || n > 53)) {
      alt.meldung("Bitte nur Kalenderwochen von 1 bis 53, zum Beispiel: 52, 53", "warn");
      return;
    }
    try {
      const { error } = await alt.db.from("app_config").upsert({ schluessel: "betriebsferien_kw", wert: wochen });
      if (error) throw error;
      alt.betriebsferienSetzen(wochen);
      const neu = jetzt();
      setText(neu); setGespeichert(neu);
      alt.meldung(neu ? "Betriebsferien gespeichert: KW " + neu : "Keine Betriebsferien mehr.", "gut");
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  return (
    <Gruppe titel="Betriebsferien">
      <Zeile titel="Kalenderwochen" text="Diese Wochen sind jedes Jahr frei. Die Planwand zeigt sie nicht, und Aufträge laufen darüber hinweg wie über ein Wochenende. Mehrere mit Komma. Leer = keine.">
        <input id="betriebsferien-kw" value={text} placeholder="52, 53" onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && text !== gespeichert) speichern(); }} style={{ width: "10em" }} />
        {text !== gespeichert && (
          <button className="knopf knopf--klein knopf--haupt" id="betriebsferien-speichern" onClick={speichern}>Speichern</button>
        )}
      </Zeile>
    </Gruppe>
  );
}

// Zeigt, welche Datei der Server gerade ausliefert. Damit lässt sich
// unterscheiden, ob ein Upload nicht angekommen ist oder ob der
// Browser eine alte Fassung festhält.
function UeberDieApp() {
  const [stand, setStand] = useState("Dateistand wird geprüft …");
  useEffect(() => {
    let weg = false;
    (async () => {
      let text;
      try {
        const r = await fetch("./index.html?stand=" + Date.now(), { method: "HEAD", cache: "no-store" });
        const wann = r.headers.get("last-modified");
        text = wann ? "Datei vom " + new Date(wann).toLocaleString("de-CH") : "Dateistand unbekannt";
      } catch (f) { text = "Dateistand nicht abrufbar"; }
      if (!weg) setStand(text);
    })();
    return () => { weg = true; };
  }, []);
  return (
    <p className="es-fuss">Version {alt.APP_VERSION} ·{" "}
      <span id="dateistand">{stand}</span></p>
  );
}

// ---------- Backup ----------

// „Planwand als Excel“ ist weg (Wunsch Patrick 8. Oktober 2026)
// Darunter das Planwand-Archiv zum Nachschauen (1.22.0, Wunsch Patrick 10. Oktober 2026)
// und die Einrichtblätter als PDF (1.200.0, Wunsch Patrick 26. Oktober 2026)
function Backup() {
  return <><Sicherung /><PlanwandArchiv /><EinrichtblattPdf /></>;
}

// ---------- Fehlerprotokoll ----------

function Fehlerprotokoll() {
  const [liste, setListe] = useState(() => alt.fehlerLesen().slice().reverse());
  const leeren = async () => {
    const ja = await alt.nachfragen({ titel: "Protokoll leeren?",
      text: "Alle Einträge auf diesem Gerät werden gelöscht.", bestaetigen: "Leeren", gefahr: true });
    if (!ja) return;
    localStorage.removeItem(alt.FEHLER_SCHLUESSEL);
    setListe([]);
  };
  return (
    <Gruppe titel="Fehlerprotokoll"
      text={(liste.length === 1 ? "1 Eintrag" : liste.length + " Einträge") + " auf diesem Gerät"}
      aktionen={liste.length > 0 && <>
        <button className="linkknopf linkknopf--gefahr" id="fp-leeren" onClick={leeren}>Leeren</button>
        <button className="knopf knopf--klein" id="fp-datei" onClick={() => alt.fehlerAlsDatei()}>
          Als Datei herunterladen</button>
      </>}>
      {liste.length
        ? <>
            <div className="tabellenrolle"><table className="tabelle fp-tabelle">
              <thead><tr><th>Zeit</th><th>Seite</th><th>Person</th><th>Meldung</th></tr></thead>
              <tbody>{liste.map((e, i) => (
                <tr key={i}>
                  <td className="klein nowrap">{alt.datumZeitKurz(e.zeit)}</td>
                  <td className="klein">{e.seite || ""}</td>
                  <td className="klein">{e.person || ""}</td>
                  <td>{e.art === "Programmfehler" && <><span className="marke marke--warn">intern</span> </>}
                    {e.art === "Server" && <><span className="marke marke--server">Server</span> </>}
                    {e.text || ""}
                    {e.zusatz && <div className="klein gedaempft">{e.zusatz}</div>}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </>
        : <div className="es-leer"><span className="es-leer__zeichen" aria-hidden="true">✓</span>
            Keine Fehler aufgezeichnet.</div>}
    </Gruppe>
  );
}

// Hinweis am alten Ort: die Kreditorenrechnungen sind seit 1.999.0 im HOFER-ERP
// unter Rechnungen → Fibu (Wunsch Patrick 1. Dezember 2026). Der Knopf öffnet
// das ERP gleich dort; die Ablage im Hintergrund läuft unverändert weiter.
function KreditorenUmgezogen() {
  return (
    <Gruppe titel="Kreditorenrechnungen" id="kred-umgezogen"
      text="Die Ablage der Kreditorenrechnungen ist jetzt im HOFER-ERP unter Rechnungen → Fibu → Kreditorenrechnungen."
      aktionen={<a className="knopf knopf--haupt" data-kred-zum-erp="" href={erpAdresse("kreditoren")} target="hofer-erp">Im HOFER-ERP öffnen</a>} />
  );
}
