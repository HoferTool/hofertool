// =================================================================
//  MELDUNG NEUE INTERNE LINKS (seit 1.1256.0, Wunsch Patrick
//  15. Dezember 2026: „gib eine Meldung auf HoferTool, dass alle PCs
//  mit den neuen Links aktualisiert werden sollen, mach eine kleine
//  Anleitung, Chrome und nicht Edge, nur PCs, nicht Pads und Handys,
//  erklär kurz warum und den Vorteil“)
//
//  Karte auf der Startseite für alle ausser Externe und Dienst. Sie
//  verschwindet von selbst, sobald die App über die neue interne
//  Adresse (Port 9443) läuft, denn dort ist der PC schon umgestellt.
//  „Nicht mehr zeigen“ gilt je Gerät (nicht je Konto), weil es um
//  den einzelnen PC geht und Gerätekonten auf vielen PCs laufen.
// =================================================================
import { useState } from "react";
import { alt } from "../../bruecke.jsx";

const WEG = "hofer.interneLinks.weg";
const LINKS = [
  { name: "Hofer Tool", url: "https://api.hofertool.ch:9443/" },
  { name: "HOFER-ERP", url: "https://api.hofertool.ch:9443/erp/" },
  { name: "HOFERTIME", url: "https://api.hofertool.ch:9443/hofertime/" },
];

function lokal(name) {
  try { return localStorage.getItem(name); } catch { return null; }
}

// Zweite Meldung (Wunsch Patrick 15. Dezember 2026: „gib auch gleich durch,
// dass ab morgen früh Gewatec Geschichte ist und wir mit Hofer ERP
// arbeiten“). Eigene Karte, weil sie auch auf der neuen internen Adresse
// und auf iPads stehen soll; eigenes „Nicht mehr zeigen“ je Gerät.
const GEWATEC_WEG = "hofer.gewatecWeg.weg";

function weglegen(name, set) {
  set(true);
  try { localStorage.setItem(name, "1"); } catch { /* egal */ }
}

function GewatecWeg() {
  const [weg, setWeg] = useState(() => lokal(GEWATEC_WEG) === "1");
  if (weg) return null;
  return (
    <section className="karte interne-links interne-links--erp" id="db-gewatec-weg">
      <h2>Ab morgen früh: HOFER-ERP statt Gewatec</h2>
      <p>Ab Mittwoch, 16. Dezember, 05:00 Uhr ist <b>Gewatec Geschichte</b>. Ab dann arbeiten wir nur noch mit
        dem <b>HOFER-ERP</b> (Knopf «ERP» oben im Hofer Tool).</p>
      <div className="interne-links__knoepfe">
        <button className="knopf" id="db-gewatec-weg-zu" onClick={() => weglegen(GEWATEC_WEG, setWeg)}>Nicht mehr zeigen</button>
      </div>
    </section>
  );
}

export default function InterneLinks() {
  const rolle = alt.meineRolle ? alt.meineRolle() : "";
  if (rolle === "extern" || rolle === "dienst") return null;
  return <><GewatecWeg /><LinksKarte /></>;
}

function LinksKarte() {
  const schonIntern = location.port === "9443";
  const [weg, setWeg] = useState(() => lokal(WEG) === "1");
  if (schonIntern || weg) return null;
  const zu = () => weglegen(WEG, setWeg);
  return (
    <section className="karte interne-links" id="db-interne-links">
      <h2>Neue Links für alle PCs im Haus</h2>
      <p><b>Warum?</b> Die App kommt neu direkt von unserem eigenen Server im Haus statt aus dem Internet.
        <b> Vorteil:</b> Fällt das Internet aus, kann an den PCs trotzdem weitergearbeitet werden
        (Planwand, ERP, Fertigungsaufträge, Drucken), und die App lädt schneller. Gilt ab Mittwoch,
        16. Dezember, 05:00 Uhr.</p>
      <p className="interne-links__nur"><b>Nur PCs umstellen!</b> iPads, Handys und Externe bleiben auf den
        bisherigen Links, dort nichts ändern.</p>
      <p><b>Immer Google Chrome benutzen, nicht Edge.</b></p>
      <ul className="interne-links__liste">
        {LINKS.map((l) => (
          <li key={l.url}><b>{l.name}:</b> <a href={l.url} target="_blank" rel="noopener">{l.url}</a></li>
        ))}
      </ul>
      <p><b>So geht's (an jedem PC, für jeden Link):</b></p>
      <ol className="interne-links__schritte">
        <li>Chrome öffnen und den neuen Link aufrufen.</li>
        <li>Einmal neu anmelden (auch Gerätekonten wie Planwand).</li>
        <li>Oben rechts in der Adresszeile auf «App installieren» klicken und bestätigen.</li>
        <li>Alte App löschen: in Chrome <code>chrome://apps</code> eingeben, auf die alte App mit der rechten
          Maustaste klicken und «Aus Chrome entfernen» wählen.</li>
      </ol>
      <div className="interne-links__knoepfe">
        <a className="knopf knopf--haupt" id="db-interne-links-los" href={LINKS[0].url} target="_blank" rel="noopener">Neuen Link öffnen</a>
        <button className="knopf" id="db-interne-links-weg" onClick={zu}>Nicht mehr zeigen</button>
      </div>
    </section>
  );
}
