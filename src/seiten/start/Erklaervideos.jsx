// =================================================================
//  ERKLÄRVIDEOS (seit 1.1307.0, Wunsch Patrick 18. Dezember 2026:
//  „bringe beide Videos ins HoferTool bei jeder Anmeldung und auf die
//  Startseite zum Ansehen, bis ‚nicht mehr anzeigen‘ gedrückt wird“)
//
//  Zwei Erklärvideos zum HoferTool (einfache Fassung und Technik-
//  Fassung). Nach jeder Anmeldung (und jedem Start eines neuen Tabs)
//  geht ein Fenster mit den Videos auf, und auf der Startseite steht
//  eine Karte, beides bis die Person „Nicht mehr anzeigen“ drückt
//  (Vermerk erklaervideos_aus am Konto, also auf allen Geräten).
//
//  Die Videos liegen NICHT im Repository (öffentlich, die Technik-
//  Fassung zeigt Interna), sondern in der nicht öffentlichen Ablage
//  „erklaervideos“ (sql/erklaervideos.sql); die App holt befristete
//  Adressen. Ein Video, das (noch) nicht in der Ablage liegt, fehlt
//  einfach in der Auswahl; fehlen beide, zeigt die App nichts.
//
//  Nicht für Externe, das Dienstkonto, Gerätekonten („Andere Nutzer“
//  wie Planwand und Pad Mode), Bildschirme und HOFERTIME allein.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { bekommtMeldungen } from "../../teile/anmeldeMeldungen.jsx";

const ABLAGE = "erklaervideos";
export const AUS = "erklaervideos_aus";
// Merkt im Tab, dass das Fenster für diese Person schon kam: Neuladen
// zeigt es nicht nochmals, eine neue Anmeldung schon (rueckLeeren in
// app.js räumt den Vermerk beim Abmelden weg)
export const GEZEIGT = "hofer.erklaervideos.gezeigt";

const VIDEOS = [
  { id: "einfach", name: "Video 1: Überblick (7½ Min.)", titel: "Video 1: Wie das HoferTool gebaut ist", datei: "hofertool-einfach.mp4",
    text: "Der einfache Überblick für alle: Browser, Programm und Daten. Wie die Daten geschützt und gesichert sind, und was bei einem Ausfall passiert." },
  { id: "technik", name: "Video 2: Unter der Haube (16 Min.)", titel: "Video 2: Unter der Haube", datei: "hofertool-technik.mp4",
    text: "Für alle, die es genauer wissen wollen: der Server mit Ubuntu und Docker, die Datenbank, Cloudflare, Schlüssel und Ausweise. Dazu vier Beispiele Schritt für Schritt: Anmelden mit PIN, einen Auftrag verschieben, eine Zeichnung aufs iPad bringen, einen Lieferschein speichern." },
];

// Infotext über den Videos (Wunsch Patrick 18. Dezember 2026: „die
// Mitarbeiter sollen wissen, was in dem Video zu sehen ist … erklärt
// wird, wie sicher es ist und dass es interessant ist, den Aufbau zu kennen“)
const PUNKTE = [
  ["Unsere Daten bleiben bei uns.", "Sie liegen auf unserem eigenen Server im Serverraum in Lohn-Ammannsegg, nicht in einer fremden Cloud."],
  ["Ohne Anmeldung sieht niemand etwas.", "Jede Anfrage wird von der Datenbank selbst geprüft, Zeile für Zeile. Jede Person sieht nur, was sie sehen darf."],
  ["Alles ist verschlüsselt.", "Jede Verbindung ist geschützt wie beim E-Banking. Passwörter und PINs werden nie lesbar gespeichert."],
  ["Von aussen ist keine Tür offen.", "Der Zugang von unterwegs läuft über einen gesicherten Tunnel. Unser Server ist von aussen gar nicht sichtbar."],
  ["Alles ist mehrfach gesichert.", "Jede Nacht wird alles gesichert, zusätzlich auf einen zweiten Server. Fällt etwas aus, ist es schnell wiederhergestellt."],
  ["Im Haus läuft es auch ohne Internet weiter.", "Die PCs holen App und Daten direkt vom Server im Haus."],
];

function Info({ videos }) {
  return (
    <div className="ev-info" data-ev-info="">
      <h3>So funktioniert unser HoferTool</h3>
      <p>Jeden Tag arbeiten wir mit dem HoferTool: Planwand, Produktion, QS, ERP und vieles mehr. Aber was steckt eigentlich
        dahinter? Wo liegen unsere Daten? Wer kann sie sehen? Und was passiert, wenn einmal etwas ausfällt?</p>
      <p>Diese Fragen hören wir oft. Darum gibt es zwei kurze Videos. Es lohnt sich, sie anzuschauen: Wer weiss, wie das
        HoferTool aufgebaut ist, versteht besser, warum es so funktioniert, wie es funktioniert. Und kann Kunden, Lieferanten
        und Auditoren auch selbst erklären, wie wir mit Daten umgehen.</p>
      <h4>Das Wichtigste in Kürze</h4>
      <ul>{PUNKTE.map(([fett, rest]) => <li key={fett}><b>{fett}</b> {rest}</li>)}</ul>
      <h4>Was ihr in den Videos seht</h4>
      {videos.map((v) => <p key={v.id}><b>{v.titel}</b><br />{v.text}</p>)}
      <p>Fragen? Einfach bei Patrick melden.</p>
    </div>
  );
}

let adressen = null;   // Promise auf [{…video, url}], ein Satz je Sitzung
let adressenFuer = null;

export function videosLaden() {
  const p = alt.profil;
  if (adressen && adressenFuer === (p && p.id)) return adressen;
  adressenFuer = p && p.id;
  adressen = alt.zeitlimit(alt.db.storage.from(ABLAGE).createSignedUrls(VIDEOS.map((v) => v.datei), 6 * 3600), 15000, "Erklärvideos")
    .then((r) => {
      if (r.error || !Array.isArray(r.data)) return [];
      return VIDEOS.map((v) => {
        const d = r.data.find((x) => x.path === v.datei);
        return d && d.signedUrl && !d.error ? { ...v, url: d.signedUrl } : null;
      }).filter(Boolean);
    })
    .catch(() => []);
  // Fehlschläge nicht für immer merken: beim nächsten Mal neu versuchen
  adressen.then((l) => { if (!l.length) adressen = null; });
  return adressen;
}

export function bekommtVideos() {
  const p = alt.profil;
  if (!bekommtMeldungen(p) || p.nur_zeit) return false;
  if (alt.istArchiv && alt.istArchiv()) return false;
  if (alt.istAndererNutzer && alt.istAndererNutzer()) return false;
  if (p.einstellungen && p.einstellungen.infoboardBildschirm) return false;
  return true;
}

const istAus = () => (alt.einstellungWert ? alt.einstellungWert(AUS, "") === "1" : false);
const ausSetzen = () => { alt.einstellungSetzenWert && alt.einstellungSetzenWert(AUS, "1"); window.dispatchEvent(new Event("erklaervideos-aus")); };

function VideoFenster({ zu, videos, start }) {
  const [id, setId] = useState(start || videos[0].id);
  const v = videos.find((x) => x.id === id) || videos[0];
  return (
    <div className="dialog kt-tutorial" id="ev-fenster">
      <div className="kt-tutorial__kopf"><h2>{v.titel}</h2>
        {videos.length > 1 && <div className="hc-tutorial-wahl">{videos.map((x) => (
          <button key={x.id} data-ev-wahl={x.id} className={"knopf knopf--klein" + (x.id === id ? " knopf--haupt" : "")}
            onClick={() => setId(x.id)}>{x.name}</button>))}</div>}
      </div>
      <Info videos={videos} />
      {/* Kein Autostart: das Fenster kommt bei jeder Anmeldung, ein
          Video mit Ton, das von selbst losgeht, wäre in der Werkstatt lästig */}
      <video key={v.url} src={v.url} controls playsInline preload="metadata" className="kt-tutorial__video" />
      <div className="kt-tutorial__fuss">
        <button className="knopf" id="ev-aus" onClick={() => { ausSetzen(); zu(); }}>Nicht mehr anzeigen</button>
        <button className="knopf knopf--haupt" id="ev-zu" onClick={zu}>Schliessen</button>
      </div>
    </div>
  );
}

export async function erklaervideosOeffnen(start) {
  const videos = await videosLaden();
  if (!videos.length) { alt.meldung("Die Erklärvideos sind gerade nicht erreichbar.", "warn"); return; }
  fensterOeffnen((zu) => <VideoFenster zu={zu} videos={videos} start={start} />, null, "kt-tutorial-huelle");
}

// Nach der Anmeldung (app.js, nach den Meldungen beim Anmelden)
export async function erklaervideosNachAnmeldung() {
  try {
    const p = alt.profil;
    if (!bekommtVideos() || istAus()) return;
    try { if (sessionStorage.getItem(GEZEIGT) === p.id) return; } catch (f) { /* ohne Merken */ }
    const videos = await videosLaden();
    if (!videos.length || alt.profil !== p) return;
    // Erst wenn die Meldungen beim Anmelden quittiert sind und kein
    // Bildschirm (Infoboard, Empfang) offen ist
    for (let i = 0; i < 600 && document.querySelector(".anmeldemeldung-huelle"); i++) {
      await new Promise((r) => setTimeout(r, 1000));
      if (alt.profil !== p) return;
    }
    if (document.body.classList.contains("ib-ruht") || document.getElementById("pad") || istAus()) return;
    try { sessionStorage.setItem(GEZEIGT, p.id); } catch (f) { /* egal */ }
    fensterOeffnen((zu) => <VideoFenster zu={zu} videos={videos} />, null, "kt-tutorial-huelle");
  } catch (f) {
    console.warn("Erklärvideos:", f && f.message);
  }
}

// Karte auf der Startseite
export default function Erklaervideos() {
  const zeigen = bekommtVideos();
  const [aus, setAus] = useState(istAus);
  const [videos, setVideos] = useState(null);
  useEffect(() => {
    const weg = () => setAus(true);
    window.addEventListener("erklaervideos-aus", weg);
    return () => window.removeEventListener("erklaervideos-aus", weg);
  }, []);
  useEffect(() => {
    if (!zeigen || aus) return;
    let weg = false;
    videosLaden().then((l) => { if (!weg) setVideos(l); });
    return () => { weg = true; };
  }, [zeigen, aus]);
  if (!zeigen || aus || !videos || !videos.length) return null;
  return (
    <section className="karte neues-tutorial erklaervideos" id="db-erklaervideos">
      <div className="neues-tutorial__text">
        <h2>Erklärvideos zum HoferTool</h2>
        <Info videos={videos} />
        <div className="neues-tutorial__knoepfe">
          {videos.map((v, i) => (
            <button key={v.id} className={"knopf" + (i === 0 ? " knopf--haupt" : "")} data-ev-los={v.id}
              onClick={() => erklaervideosOeffnen(v.id)}>▶ {v.name}</button>))}
          <button className="knopf" id="db-erklaervideos-aus" onClick={() => { ausSetzen(); setAus(true); }}>Nicht mehr anzeigen</button>
        </div>
      </div>
    </section>
  );
}
