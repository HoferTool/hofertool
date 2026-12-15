// =================================================================
//  AUFTRAGSFENSTER
//  Einplanen, ändern, kopieren: ein Fenster in zwei Bereichen
//  (Anordnung Wunsch Patrick 6. Oktober 2026, vorher ragte unten
//  einiges aus dem Fenster):
//    links  Zustand als Auswahlfeld, FA Nr., Menge, darunter die
//           Abrufinformation, Maschine, Siegel (wer eingeplant hat),
//           Ab/Tage/Bis, Material, Farbe und unten die Notiz
//    rechts die Zeichnung quer (Zeichnungen sind fast immer quer),
//           darunter Zeichnung, Einrichtblatt und WBG nebeneinander
//  Keine Häkchen „FA erstellt“ oder „Material da“: Das ergibt sich
//  aus FA Nr. und Materialmenge.
//
//  Aufruf wie bisher: planAuftragDialog(auftrag, b, maschine, datum,
//  vorlage). Ohne auftrag ist es ein neuer Auftrag, mit vorlage eine
//  Kopie (alles übernommen ausser Nummer, Maschine, Stückzahl und
//  Zeichnung; Beginn dort, wo die Maschine wieder frei ist).
//  Mit leer (Plus-Knopf der Planwand, Wunsch Patrick 8. Oktober 2026)
//  ist alles leer, auch Maschine und Datum: Die HOCO Nr. holt
//  Maschine, Material, Zeichnung und Dauer aus Stammdaten und letztem
//  Auftrag; ohne Ab kommt der Auftrag ans Ende der Maschine.
// =================================================================
import { AuftragHinweise } from "../teile/RkMassnahmen.jsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { alt, useVerzoegert } from "../bruecke.jsx";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { auftragSpeichern, auftragLoeschen } from "./auftragSpeichern.js";
import { materialAusNotizEntfernen } from "../daten/materialBestellung.js";
import { dokZeigen } from "../teile/DokAbruf.jsx";
import { wiederOeffner } from "../teile/wiederherstellen.js";
import { useWaschprog, useWbgIndex } from "../daten/waschprog.js";
import { matInfo, MAT_INFO_ERKLAERUNG, materialImHaus, materialAbhoeren } from "../daten/material.js";
import { ImHausEinblendung } from "./MaterialImHaus.jsx";
import { mahnBilder } from "../daten/mahnbilder.js";
import { inEigenesFenster, eigeneFensterZu } from "../teile/eigenesFenster.js";
import { vorbereitenOeffnen } from "./Vorbereiten.jsx";
import { stueckzahlKorrigierenOeffnen } from "./StueckzahlKorrigieren.jsx";
import { problemArchivOeffnen, fruehereProblemeZahl } from "./ProblemArchiv.jsx";
import { blattInProduktionBearbeiten } from "../einrichtblatt/Blatt.jsx";
import { qsOeffnen } from "./QsMassnahmen.jsx";
import { QS_NEU } from "../daten/pruefbericht.js";
import { stueckzeitLaden, stueckzeitText } from "../daten/stueckzahl.js";
import { faAusPlanwand } from "./faErstellen.js";
import { Lieferpositionen } from "./Lieferpositionen.jsx";
import { erpDarfSchreiben, erpBereichDarf } from "../daten/erpRechte.js";
import { faDruckenAusPlanwand, begleitblattAusPlanwand } from "./faDrucken.js";
import { erpArtikelOeffnen } from "../seiten/erp/erpFenster.js";
import { rohmaterialEingangOeffnen, rohmaterialEingangDarf, bestellNummernIn } from "../teile/RohmaterialEingang.jsx";

// Hinweis auf erledigte Probleme dieser HOCO Nr. (seit 1.634.0, Wunsch
// Patrick 18. November 2026); nur wenn es welche gibt, nie für Externe
function FruehereProbleme({ hoco }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let weg = false;
    fruehereProblemeZahl(hoco).then((z) => { if (!weg) setN(z); });
    return () => { weg = true; };
  }, [hoco]);
  if (!n) return null;
  return (
    <button type="button" className="auf-fruehere" id="pl-fruehere-probleme"
      onClick={() => problemArchivOeffnen(hoco)}>
      ⚠ {n === 1 ? "1 früheres Problem" : n + " frühere Probleme"} zu {hoco} ansehen</button>);
}

// Öffnet die HOCO Nummern als Fenster gleich beim Teil. Hat die Nummer
// noch keine Stammdaten, steht sie dort in der Suche, damit man sie
// mit einem Tipp anlegen kann.
function stammdatenOeffnen(nr) {
  alt.prod.hocoOffen = nr;
  alt.prod.hocoSuche = nr;
  alt.hocoFenster();
}

// Tipp auf die HOCO Nr. oben links (seit 1.1063.0, Wunsch Patrick 4. Dezember
// 2026: „ich will, dass ich dort wählen kann, ob ich in hoco Nr. springe, oder
// direkt in den erp artikel“). Wer das ERP (Bereich Artikel) nicht sehen darf,
// z. B. Externe, bekommt wie bisher gleich die HOCO Nummern. Die Auswahl steht
// im Auftragsfenster selbst, damit sie auch im eigenen Browserfenster aufgeht.
function HocoNrWahl({ nr }) {
  const [offen, setOffen] = useState(false);
  const ref = useRef(null);
  const mitErp = erpBereichDarf("artikel");
  useEffect(() => {
    if (!offen || !ref.current) return undefined;
    const doc = ref.current.ownerDocument;
    const weg = (e) => { if (ref.current && !ref.current.contains(e.target)) setOffen(false); };
    // Escape schliesst nur die Auswahl, nicht das ganze Auftragsfenster: am Fenster
    // (window) abgefangen, das kommt vor der zentralen Escape-Behandlung am Dokument
    const win = doc.defaultView || window;
    const taste = (e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); setOffen(false); } };
    doc.addEventListener("pointerdown", weg, true);
    win.addEventListener("keydown", taste, true);
    return () => { doc.removeEventListener("pointerdown", weg, true); win.removeEventListener("keydown", taste, true); };
  }, [offen]);
  const tun = (fn) => { setOffen(false); fn(); };
  return (
    // Die Auswahl steht ausserhalb der Überschrift: sonst landet ihr Text im
    // Fenstertitel der Leiste oben, und das Ziehen am Titel greift
    <span className="auf-hocowahl" ref={ref}><h2>
      <button type="button" className="auf-kopf__hoco" id="pl-hoco-stamm" aria-haspopup={mitErp ? "menu" : undefined}
        aria-expanded={mitErp ? offen : undefined}
        title={mitErp ? nr + ": HOCO Nr. oder ERP-Artikel öffnen" : "Stammdaten von " + nr + " öffnen"}
        onClick={() => (mitErp ? setOffen((x) => !x) : stammdatenOeffnen(nr))}>{nr}</button></h2>
      {offen && <span className="auf-hocowahl__menue" role="menu" data-hoco-wahl="">
        <button type="button" role="menuitem" data-hoco-wahl-hoco="" onClick={() => tun(() => stammdatenOeffnen(nr))}>
          <span aria-hidden="true">📇</span> HOCO Nr. öffnen</button>
        <button type="button" role="menuitem" data-hoco-wahl-erp="" onClick={(e) => tun(() => erpArtikelOeffnen(nr, e.currentTarget.ownerDocument.defaultView))}>
          <span aria-hidden="true">🔩</span> ERP-Artikel öffnen</button>
      </span>}
    </span>);
}

export function planAuftragDialog(auftrag, b, vorgabeMaschine, vorgabeDatum, vorlage, leer) {
  alt.plan.imDialog = true;
  // Wer einen Auftrag öffnet, egal von wo, soll ihn danach markiert
  // wiederfinden (Wunsch Patrick 19. Oktober 2026: „damit man sieht,
  // wo man war“). Die Tafel zeigt es beim nächsten Zeichnen.
  if (auftrag && auftrag.id) alt.plan.angewaehlt = auftrag.id;
  // Auf der Planwand am Computer geht es gleich im eigenen Fenster auf
  // (Wunsch Patrick 26. Oktober 2026: „von Anfang an in einem separaten
  // Tab, nicht erst, wenn es aus dem HoferTool verschoben wird“). Ein
  // schon offenes eigenes Fenster macht dem neuen Auftrag Platz, das
  // neue kommt an dieselbe Stelle (gemerkte Lage).
  // Im Prüfstand nur, wenn ein Test es einschaltet: die übrigen Tests
  // suchen das Fenster in der Seite selbst
  const pruefstand = window.TEST && !window.TEST.eigenesFenster;
  const eigen = !pruefstand && !!document.getElementById("pw-inhalt") && eigenesFensterMoeglich() && !alt.istExtern();
  if (eigen) eigeneFensterZu();
  let lageWeg = null;
  const zu = fensterOeffnen((zu) => (
    <AuftragFenster auftrag={auftrag || null} b={b} vorgabeMaschine={vorgabeMaschine}
      vorgabeDatum={vorgabeDatum} vorlage={vorlage || null} leer={!auftrag && !vorlage && !!leer} zu={zu} />
  ), () => { alt.plan.imDialog = false; if (lageWeg) lageWeg(); }, "auftrag-huelle",
  // Nur ein bestehender Auftrag auf der Planwand geht nach dem Neuladen
  // wieder auf, frisch aus der Datenbank. Was im Fenster eingetippt,
  // aber nicht gespeichert war, ist dann weg; ein neuer Auftrag oder
  // eine Kopie gehen gar nicht wieder auf.
  // Aus dem Fortschritt (b.nachPlanAenderung) nicht: Dort fehlt die Tafel.
  auftrag && auftrag.id && !(b && b.nachPlanAenderung) ? { art: "auftrag", daten: { id: auftrag.id } } : null);
  const huellen = document.querySelectorAll(".auftrag-huelle");
  const huelle = huellen[huellen.length - 1];
  lageWeg = unterKopfLegen(huelle);
  // Lässt der Browser es nicht zu (Pop-ups gesperrt, Neuladen ohne
  // Klick), bleibt es still in der App; der Knopf ⧉ meldet dann den Grund
  if (eigen && huelle) {
    if (inEigenesFenster(huelle, zu, { titel: auftragTitel(auftrag), still: true })) alt.plan.imDialog = false;
    else popupGesperrtMelden();
  }
}

// Sperrt der Browser Pop-ups, blieb das Fenster bisher still in der App,
// und man wusste nicht, warum es nicht als eigenes Fenster aufgeht
// (Patrick 3. November 2026: „in einem eigenen kleinen Tab öffnen“).
// Darum einmal je Tab sagen, wie man es erlaubt.
function popupGesperrtMelden() {
  try { if (sessionStorage.getItem("hofer.popupGesperrt")) return; sessionStorage.setItem("hofer.popupGesperrt", "1"); } catch (f) { /* dann jedes Mal */ }
  alt.meldung("Das Auftragsfenster geht als eigenes Fenster auf, aber der Browser sperrt Pop-ups. Oben rechts in der Adresszeile auf das Pop-up-Zeichen klicken und „Immer zulassen“ wählen. Bis dahin öffnet der Knopf ⧉ oben im Fenster es von Hand.", "warn");
}

// Auf der Planwand reicht das Fenster vom Kopf mit KW und Tag bis ganz
// nach unten, der Kopf bleibt hell und lesbar (Wunsch Patrick
// 24. Oktober 2026: „so weit wie möglich nach unten, so dass man knapp
// noch die KW und Tag sieht“). Ein Klick daneben schliesst wie immer
// (dialogSchliessen). Ohne Planwand-Kopf (Pad, Fortschritt) und am
// Handy bleibt das Fenster in der Mitte.
function unterKopfLegen(huelle) {
  if (!huelle) return null;
  const legen = () => {
    if (huelle.classList.contains("dialog-huelle--eigen")) return;
    const kopf = document.querySelector("#inhalt .pw-zeile--kopf");
    const r = kopf ? kopf.getBoundingClientRect() : null;
    const passt = r && r.height && !document.body.classList.contains("pad-offen")
      && innerWidth >= 720 && innerHeight - r.bottom >= 420;
    huelle.classList.toggle("auftrag-huelle--unten", !!passt);
    if (passt) huelle.style.setProperty("--auf-oben", Math.round(r.bottom) + "px");
  };
  legen();
  addEventListener("resize", legen);
  return () => removeEventListener("resize", legen);
}

// Verschieben (Wunsch Patrick 26. Oktober 2026: „muss im geöffneten
// Zustand verschoben werden können, auch über das HoferTool hinaus,
// z.B. auf einen anderen Bildschirm“): Am Kopf ziehen verschiebt das
// Fenster in der App; zieht man es über den Rand des Browsers hinaus,
// wird es dort ein eigenes Browserfenster (src/teile/eigenesFenster.js),
// das man auf jeden Bildschirm stellen kann. Dasselbe tut der Knopf ⧉.
// Nur am Computer mit Maus: auf iPad und Handy wäre es nur ein Tab.
export const eigenesFensterMoeglich = () => !alt.isMobil()
  && !document.body.classList.contains("pad-offen")
  && !(alt.istArchiv && alt.istArchiv())
  && window.matchMedia("(pointer: fine)").matches;

function auftragTitel(auftrag) {
  return (auftrag && auftrag.job_number ? "Auftrag " + auftrag.job_number : "Auftrag") + " – HoferTool";
}

function eigenesFensterOeffnen(kopf, zu, auftrag, lage) {
  const huelle = kopf && kopf.closest(".dialog-huelle");
  if (!huelle || huelle.classList.contains("dialog-huelle--eigen")) return false;
  const ok = inEigenesFenster(huelle, zu, { titel: auftragTitel(auftrag), lage });
  // Die Planwand dahinter soll weiter mitlaufen und bedienbar sein
  if (ok) alt.plan.imDialog = false;
  return ok;
}

function useZiehen(kopfRef, zu, auftrag, extern) {
  useEffect(() => {
    const kopf = kopfRef.current;
    if (!kopf || !eigenesFensterMoeglich()) return;
    kopf.classList.add("auf-kopf--ziehbar");
    const runter = (e) => {
      if (e.button !== 0 || e.pointerType !== "mouse") return;
      if (e.target.closest("button, a, input, select, textarea, label")) return;
      // Auf der Schrift (HOCO Nr., Maschine …) markieren statt ziehen,
      // damit man sie kopieren kann (Wunsch Patrick 29. Oktober 2026)
      if (e.target.closest("h2, .auf-kopf__unter, .siegel")) return;
      const huelle = kopf.closest(".dialog-huelle");
      const dialog = kopf.closest(".dialog");
      if (!huelle || !dialog || huelle.classList.contains("dialog-huelle--eigen")) return;
      e.preventDefault();
      const [x0, y0] = (dialog.dataset.verschoben || "0,0").split(",").map(Number);
      const r = dialog.getBoundingClientRect();
      const griff = { x: e.clientX - r.left, y: e.clientY - r.top };
      const sx = e.clientX, sy = e.clientY;
      kopf.setPointerCapture(e.pointerId);
      kopf.classList.add("auf-kopf--zieht");
      const ende = () => {
        kopf.removeEventListener("pointermove", zieh);
        kopf.removeEventListener("pointerup", ende);
        kopf.removeEventListener("lostpointercapture", ende);
        kopf.classList.remove("auf-kopf--zieht");
      };
      const zieh = (ev) => {
        const draussen = ev.clientX <= 0 || ev.clientY <= 0
          || ev.clientX >= innerWidth - 1 || ev.clientY >= innerHeight - 1;
        // Externe vorerst ohne eigenes Fenster (neue Funktion, Patrick gefragt)
        if (draussen && !extern) {
          ende();
          dialog.style.transform = ""; delete dialog.dataset.verschoben;
          // Dort hin, wo die Maus ist, mit dem Kopf unter dem Zeiger
          eigenesFensterOeffnen(kopf, zu, auftrag,
            { x: ev.screenX - griff.x, y: ev.screenY - griff.y - 30 });
          return;
        }
        const dx = x0 + ev.clientX - sx, dy = y0 + ev.clientY - sy;
        dialog.style.transform = `translate(${dx}px, ${dy}px)`;
        dialog.dataset.verschoben = dx + "," + dy;
      };
      kopf.addEventListener("pointermove", zieh);
      kopf.addEventListener("pointerup", ende);
      kopf.addEventListener("lostpointercapture", ende);
    };
    kopf.addEventListener("pointerdown", runter);
    return () => kopf.removeEventListener("pointerdown", runter);
  }, []);
}

// Warten, bis die Planwand ihre Aufträge hat; höchstens 20 Sekunden
wiederOeffner("auftrag", ({ id }) => {
  const ende = Date.now() + 20000;
  const versuch = () => {
    const plan = alt.plan;
    if (!/^#\/?planwand/.test(location.hash) || document.querySelector(".dialog--auftrag")) return;
    const da = plan.auftraege && plan.b && plan.b.isConnected;
    const j = da ? plan.auftraege.find((x) => x.id === id) : null;
    if (j) planAuftragDialog(j, plan.b);
    else if (!da && Date.now() < ende) setTimeout(versuch, 200);
  };
  versuch();
});

const istBild = (adresse) => /\.(png|jpe?g|webp|gif)(\?|$)/i.test(adresse);

// Was beim Öffnen in den Feldern steht
function anfangswerte(auftrag, v, vorgabeMaschine, vorgabeDatum, leer) {
  const maschinen = alt.prod.maschinen || [];
  const quelle = auftrag || v || {};
  const leerOder = (x) => (x === null || x === undefined ? "" : x);
  const maschine = auftrag ? auftrag.machine_id
    : leer ? ""
    : (vorgabeMaschine || (maschinen[0] ? maschinen[0].id : ""));
  // Ein neuer Auftrag beginnt dort, wo die Maschine wieder frei ist —
  // nicht heute. Sonst liegt die Kopie sofort auf einem anderen Auftrag.
  const von = auftrag ? (auftrag.planned_from || "")
    : leer ? ""
    : (vorgabeDatum
       || alt.naechsterFreierTag(vorgabeMaschine || (v && v.machine_id)
            || (maschinen[0] ? maschinen[0].id : null))
       || alt.isoDatum(new Date()));
  const tage = quelle.planned_days || 1;

  // Wer hat eingeplant? Bei einem neuen Auftrag die eigenen Initialen,
  // sofern man selbst als Planer eingetragen ist.
  let planer = [];
  if (auftrag && auftrag.geplant_von) {
    planer = String(auftrag.geplant_von).split("/").map((x) => x.trim()).filter(Boolean);
  } else if (!auftrag) {
    const eigene = alt.meineInitialen();
    if (eigene) planer = [eigene];
  }

  // Die Notiz füllt Menge und Liefertermin nicht mehr aus (seit 1.158.0,
  // Wunsch Patrick 23. Oktober 2026: „die Phase ist durch“)
  const matMenge = quelle.material_menge || "";
  const liefer = quelle.material_liefertermin || "";

  return {
    nr: v ? (v.job_number || "") : "",
    faNr: auftrag ? (auftrag.fa_nr || "") : "",
    // Gehört nur zu diesem Auftrag: keine Stammdaten, nicht in die Kopie
    abruf: auftrag ? (auftrag.abruf_info || "") : "",
    maschine: maschine || "",
    von,
    tage: String(tage),
    bis: auftrag && auftrag.planned_from ? alt.letzterArbeitstag(auftrag.planned_from, tage) : "",
    menge: String(leerOder(auftrag ? auftrag.target_quantity : (v ? v.target_quantity : ""))),
    matOrt: alt.materialPlatz(quelle),
    planer,
    matBez: quelle.material_bez || "",
    matMenge,
    // Rotes M auf dem Balken trotz eingetragener Menge (Wunsch Patrick
    // 12. Oktober 2026); gehört zum Auftrag, nicht in die Kopie
    mTrotzdem: !!(auftrag && auftrag.material_m_trotzdem),
    liefer,
    farbe: (auftrag && auftrag.color) || (v && v.color) || "blau",
    zustand: (auftrag && auftrag.plan_status) || "geplant",
    // Die Zeile "Material: …" steht im eigenen Feld Materialplatz. Stand
    // sie auch hier, kam sie beim Speichern ein zweites Mal dazu. Was
    // aus der Bestellung in Menge und Liefertermin steht, fällt weg.
    notiz: materialAusNotizEntfernen(alt.notizTrennen(quelle.plan_note || "").notiz, matMenge, liefer),
    // Die Kopie übernimmt auch die Zeichnung
    pdf: auftrag ? auftrag.drawing_url : (v ? (v.drawing_url || null) : null),
    wbg: auftrag ? auftrag.wbg_url : (v ? (v.wbg_url || null) : null),
  };
}

// Zeichnung als Vorschau. PDFs stellt der Browser selbst dar, Bilder
// werden eingebettet. Die Fläche bleibt bedienbar (blättern, rollen);
// zum Vergrössern gibt es den Knopf in der Ecke.
function Vorschau({ adresse, titel }) {
  // Das PDF im Vorschaubild holt sich beim Laden den Fokus (Chromium), dann
  // erreicht Escape die App nicht mehr und das Fenster bleibt offen
  // (Prüfstand waschprog). Kurz nach dem Öffnen geben wir ihn zurück.
  const rahmen = useRef(null);
  useEffect(() => {
    const ende = Date.now() + 2500;
    const zurueck = () => {
      const f = rahmen.current;
      if (!f || document.activeElement !== f) return;
      f.blur();
      const d = f.closest(".dialog");
      if (d) { if (!d.hasAttribute("tabindex")) d.setAttribute("tabindex", "-1"); d.focus({ preventScroll: true }); }
    };
    const t = setInterval(() => { zurueck(); if (Date.now() > ende) clearInterval(t); }, 100);
    return () => clearInterval(t);
  }, [adresse]);
  if (!adresse) {
    return <div className="auf-vorschau" id="pl-vorschau">
      <span className="auf-vorschau__leer">Keine Zeichnung hinterlegt</span></div>;
  }
  const bild = istBild(adresse);
  return (
    <div className="auf-vorschau auf-vorschau--da" id="pl-vorschau">
      {bild
        ? <img src={adresse} alt="Zeichnung" />
        : <iframe ref={rahmen} src={adresse + "#navpanes=0&view=Fit"} title="Zeichnung" loading="lazy" />}
      <button type="button" className="auf-vorschau__gross" title="Gross ansehen"
        onClick={() => alt.betrachter(adresse, titel, !bild)}>⤢</button>
    </div>
  );
}

// Ein PDF-Anhang: ansehen, entfernen oder wählen und hochladen
// „abruf“ (gespeicherter Auftrag): Ansehen lässt den Pool-Rechner im
// Ordner nach Neuerem schauen und geht auch ohne Datei (dokZeigen)
function Anhang({ was, ordner, adresse, setzen, darf, titel, id, wegId, standId, stand, setStand, abruf }) {
  const hochladen = async (e) => {
    const datei = (e.target.files || [])[0];
    if (!datei) return;
    setStand(was + " wird hochgeladen …");
    try {
      const name = ordner + "/" + Date.now() + "-" + datei.name.replace(/[^a-zA-Z0-9.\-]/g, "_");
      const ablage = alt.db.storage.from("zeichnungen");
      const r = await ablage.upload(name, datei, { contentType: "application/pdf" });
      if (r.error) throw r.error;
      setzen(ablage.getPublicUrl(name).data.publicUrl);
      setStand(was + " hochgeladen: " + datei.name);
    } catch (f) {
      setStand("Hochladen fehlgeschlagen: " + (f.message || f));
    }
  };
  // Die Datei selbst bleibt in der Ablage, bis gespeichert wird
  const weg = async () => {
    const ok = await alt.nachfragen({ titel: "Anhang entfernen",
      text: "Soll das PDF von diesem Auftrag genommen werden?",
      bestaetigen: "Entfernen", gefahr: true });
    if (!ok) return;
    setzen(null);
    setStand("Entfernt. Wird beim Speichern übernommen.");
  };
  return (
    <>
      <div className="pdfreihe" id={id}>
        {(adresse || abruf) && <button type="button" className="knopf knopf--klein pdflink" data-pdfzeigen={adresse || ""}
          onClick={() => (abruf ? dokZeigen({ ...abruf, titel, adresse, neu: setzen })
            : alt.betrachter(adresse, titel, true))}>Ansehen</button>}
        {adresse && darf && <button type="button" className="knopf knopf--klein knopf--gefahr"
          id={wegId} title={was + " entfernen"} onClick={weg}>✕</button>}
        {/* Wählen erscheint nur, solange nichts dranhängt */}
        {!adresse && darf && <label className="knopf knopf--klein bildknopf">PDF wählen
          <input type="file" accept="application/pdf" hidden onChange={hochladen} /></label>}
      </div>
      {darf && <span className="feldhinweis" id={standId}>{stand}</span>}
    </>
  );
}

// Der letzte Auftrag dieser HOCO Nr.: welche Maschine, wie lange, welches
// Material. Ohne frühere Aufträge eine Maschine des Typs, auf dem die
// Nummer schon gerüstet wurde (hoco_type_data).
async function letzterAuftrag(nr) {
  const maschinen = alt.prod.maschinen || [];
  const bekannt = (id) => maschinen.some((m) => m.id === id);
  try {
    const r = await alt.db.from("jobs").select("machine_id, planned_days, material_bez, planned_from")
      .eq("job_number", nr).order("planned_from", { ascending: false, nullsFirst: false }).limit(5);
    const liste = r.data || [];
    const j = liste.find((x) => bekannt(x.machine_id)) || liste[0];
    let maschine = j && bekannt(j.machine_id) ? j.machine_id : "";
    if (!maschine) {
      const t = await alt.db.from("hoco_type_data").select("type_id").eq("hoco_nr", nr).limit(5);
      const typen = (t.data || []).map((x) => x.type_id);
      const m = maschinen.find((x) => typen.includes(x.type_id));
      if (m) maschine = m.id;
    }
    if (!j && !maschine) return null;
    return { maschine, tage: j ? Number(j.planned_days) || 0 : 0, material: j ? j.material_bez : null };
  } catch (f) { return null; }
}

function AuftragFenster({ auftrag, b, vorgabeMaschine, vorgabeDatum, vorlage: v, leer, zu }) {
  // „Mat. info.“ rechnet gleich neu, wenn jemand Länge, Form oder Typwerte
  // ändert, ohne Neuladen (seit 1.654.0, Wunsch Patrick 19. November 2026)
  const [, matNeu] = useState(0);
  useEffect(() => materialAbhoeren(() => matNeu((n) => n + 1)), []);
  const darf = alt.darfPlanen();
  // Ohne Planungsrecht ist das Fenster zum Nachschauen da: ändern lässt
  // sich nur, was auch vorher schon ging, also Zustand und Problem melden
  const nurLesen = !darf;
  // Den Materialplatz ändern nur Admins und wer das Häkchen „Materialplatz
  // bearbeiten“ hat, auch ohne Planungsrecht; alle anderen sehen ihn nur
  // (Wunsch Patrick, 9. Oktober 2026)
  const darfPlatz = alt.darfMaterialplatz();
  // Notiz auch mit eigenem Häkchen „Notiz bearbeiten“ (seit 1.333.0)
  const darfNotiz = alt.darfNotiz ? alt.darfNotiz() : darfPlatz;
  const extern = alt.istExtern();
  // Was im Fenster steht, wählt jede Person selbst (Einstellungen →
  // Allgemein, seit 1.931.0, Wunsch Patrick 27. November 2026). Nur bei
  // bestehenden Aufträgen; ein neuer Auftrag zeigt immer alles, damit
  // kein Pflichtfeld versteckt ist. Externe sehen immer alles wie bisher.
  const aus = auftrag && !extern ? alt.auftragFensterAus() : [];
  const zeig = (k) => !aus.includes(k);
  // Spalten einer Zeile an die sichtbaren Felder anpassen, damit keine
  // leeren Lücken bleiben
  const spalten = (n, voll) => (n < voll ? { gridTemplateColumns: "repeat(" + n + ", minmax(0, 1fr))" } : undefined);
  const kopfRef = useRef(null);
  useZiehen(kopfRef, zu, auftrag, extern);
  const maschinen = alt.prod.maschinen || [];
  const [w, setW] = useState(() => anfangswerte(auftrag, v, vorgabeMaschine, vorgabeDatum, leer));
  // Stand beim Öffnen: ohne Planungsrecht wird die Notiz nur gespeichert,
  // wenn sie wirklich geändert wurde
  const anfang = useRef(w);
  const setze = (feld, wert) => setW((x) => ({ ...x, [feld]: wert }));
  const waschprog = useWaschprog(typeof w.wbg === "string" ? w.wbg : "");
  // Stückzeit je HOCO Nr. und Typ der Maschine des Auftrags, nur zum
  // Ansehen (Wunsch Patrick 26. November 2026). Externe sehen sie nicht.
  const [stueckzeit, setStueckzeit] = useState(undefined);
  const szMaschine = maschinen.find((m) => m.id === (auftrag && auftrag.machine_id));
  const szTyp = szMaschine && szMaschine.type_id;
  useEffect(() => {
    if (!auftrag || !auftrag.job_number || !szTyp || extern) { setStueckzeit(undefined); return; }
    let aus = false;
    stueckzeitLaden(auftrag.job_number, szTyp)
      .then((s) => { if (!aus) setStueckzeit(s); })
      .catch(() => { if (!aus) setStueckzeit(undefined); });
    return () => { aus = true; };
  }, [auftrag && auftrag.job_number, szTyp, extern]);
  // Index aus der WBG (Wunsch Patrick 25. November 2026), nicht für Externe
  const wbgIndex = useWbgIndex(extern || typeof w.wbg !== "string" ? "" : w.wbg,
    !extern && auftrag && w.wbg === auftrag.wbg_url ? auftrag.wbg_index : null);
  // Von Hand eingetragen (seit 1.841.0, Wunsch Patrick 25. November 2026:
  // „wenn keiner da ist, soll es leer sein und man gibt ihn an“)
  const [idxHand, setIdxHand] = useState(null);
  const idxJetzt = idxHand !== null ? idxHand : (wbgIndex && wbgIndex !== "-" && wbgIndex !== "?" ? wbgIndex : "");
  const indexEintragen = async () => {
    const e = await alt.dialogFelder({ titel: "Index " + (auftrag.job_number || ""),
      felder: [{ name: "idx", label: "Index (leer = noch keiner)", wert: idxJetzt }], bestaetigen: "Speichern" });
    if (!e) return;
    const neuIdx = String(e.idx || "").trim();
    const u = await alt.db.from("jobs").update({ wbg_index: neuIdx || "-" }).eq("id", auftrag.id);
    if (u.error) { alt.meldung("Index nicht gespeichert: " + u.error.message, "fehler"); return; }
    alt.merkeSchritt("Index " + (auftrag.job_number || ""), [alt.rueckSetz("jobs", { wbg_index: auftrag.wbg_index || null }, { id: auftrag.id })]);
    auftrag.wbg_index = neuIdx || "-";
    setIdxHand(neuIdx);
    alt.meldung("Index gespeichert.", "gut");
  };
  // Knopf „FA erstellen“: die neue Nummer gleich ins Feld FA Nr. und als
  // Ausgangsstand merken, damit Speichern sie nicht nochmals schreibt
  const [faLaeuft, setFaLaeuft] = useState(false);
  const faErstellenKlick = async () => {
    if (faLaeuft) return;
    setFaLaeuft(true);
    try {
      const nr = await faAusPlanwand(auftrag, idxJetzt);
      if (nr) {
        anfang.current = { ...anfang.current, faNr: nr };
        setze("faNr", nr);
        if (alt.neuZeichnen && b) alt.neuZeichnen(b);
      }
    } finally { setFaLaeuft(false); }
  };
  const aktuell = useRef(w);
  aktuell.current = w;
  const tageVonHand = useRef(false);
  const [hocoInfo, setHocoInfo] = useState("");

  const [pdfStand, setPdfStand] = useState("");
  const [wbgStand, setWbgStand] = useState("");
  const [beschaeftigt, setBeschaeftigt] = useState(false);
  // Abrufinformation: Pflicht für Neue und alles ab 8. Oktober 2026
  // (Wunsch Patrick). Ohne das SQL gibt es die Spalte noch nicht.
  const abrufDa = alt.abrufSpalte(auftrag);
  const abrufMuss = darf && abrufDa && alt.abrufPflicht(auftrag);
  // Häkchen „M trotzdem zeigen“: ohne sql/material-m-trotzdem.sql gibt es
  // die Spalte noch nicht, dann nur grau
  const mSpalte = alt.spalteDa("material_m_trotzdem", auftrag);
  const [abrufFehlt, setAbrufFehlt] = useState(false);
  const abrufFeld = useRef(null);
  // Abrufinformation und Notiz zeigen immer den ganzen Text, ohne
  // eigenen Rollbalken; reicht der Platz nicht, rollt die linke Seite
  // (Wunsch Patrick 9. Oktober 2026). Die Notiz füllt ausserdem, was
  // unten noch frei ist, darum bekommt sie die Texthöhe als Mindesthöhe.
  const notizFeld = useRef(null);
  // Beim Öffnen hängt das Fenster im ersten Augenblick noch nicht im
  // Bild, scrollHeight ist dann 0 und das Feld blieb einzeilig, obwohl
  // mehrere Zeilen gespeichert waren (Meldung Patrick 12. Oktober 2026).
  // Darum misst ein ResizeObserver nach, sobald das Feld wirklich Platz
  // hat oder seine Breite ändert.
  useLayoutEffect(() => {
    const f = abrufFeld.current; if (!f) return;
    const messen = () => {
      if (!f.clientWidth) return;
      f.style.height = "auto"; f.style.height = (f.scrollHeight + 2) + "px";
    };
    messen();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(messen); ro.observe(f);
    return () => ro.disconnect();
  }, [w.abruf]);
  useLayoutEffect(() => {
    const f = notizFeld.current; if (!f) return;
    const messen = () => {
      const vorher = f.style.height;
      f.style.height = "0px";
      f.style.setProperty("--inhalt", (f.scrollHeight + 2) + "px");
      f.style.height = vorher;
    };
    messen();
    window.addEventListener("resize", messen);
    // Wie bei der Abrufinformation: erst messen, wenn das Fenster steht
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { if (f.clientWidth) messen(); }) : null;
    if (ro) ro.observe(f);
    return () => { window.removeEventListener("resize", messen); if (ro) ro.disconnect(); };
  }, [w.notiz]);

  // ----- Material im Haus -----
  // Steht auf dem Balken das rote M (geplant, keine Menge eingetragen
  // oder „M trotzdem zeigen“) und liegt passendes Restmaterial im Haus,
  // steht beim Öffnen die Einblendung über der Zeichnung (Wunsch Patrick
  // 17. Oktober 2026). Nicht für Externe (neue Funktion, nicht gefragt)
  // und nicht im Archiv.
  const [imHaus, setImHaus] = useState(null);
  useEffect(() => {
    const j = auftrag;
    if (!j || !j.id || extern || (alt.istArchiv && alt.istArchiv())) return;
    const mZeigen = !String(j.material_menge || "").trim() || !!j.material_m_trotzdem;
    if ((j.plan_status || "geplant") !== "geplant" || !mZeigen) return;
    let gueltig = true;
    (async () => {
      const treffer = await materialImHaus(j);
      if (!gueltig || !treffer.length) return;
      const bild = (await mahnBilder().catch(() => ({}))).material || null;
      if (gueltig) setImHaus({ treffer, bild });
    })().catch((f) => console.warn("Material im Haus:", f.message));
    return () => { gueltig = false; };
  }, []);

  // ----- Zeichnung der HOCO Nr. -----
  // Hängt am Auftrag noch keine Zeichnung, die HOCO Nr. hat aber eine,
  // wird sie beim Öffnen gleich angeheftet (Wunsch Patrick 5. Oktober
  // 2026): nicht nur anzeigen, sondern wirklich am Auftrag speichern.
  useEffect(() => {
    if (!auftrag || auftrag.drawing_url || !auftrag.job_number) return;
    let gueltig = true;
    alt.zeichnungAnheften(auftrag).then((adresse) => {
      if (!gueltig || !adresse || aktuell.current.pdf) return;
      setze("pdf", adresse);
      setPdfStand("Zeichnung von der HOCO Nr. angeheftet");
    }, () => { /* dann eben ohne */ });
    return () => { gueltig = false; };
  }, [auftrag]);

  // ----- Notiz: bleibt, wie sie geschrieben wird -----
  const notizAendern = (neu) => setze("notiz", neu);

  // ----- Von, Bis und Dauer im Gleichklang -----
  const vonAendern = (von) => setW((x) => ({ ...x, von,
    bis: von ? alt.letzterArbeitstag(von, Math.max(1, Number(x.tage) || 1)) : x.bis }));
  const tageAendern = (tage) => { tageVonHand.current = true; tageSetzen(tage); };
  const tageSetzen = (tage) => setW((x) => ({ ...x, tage,
    bis: x.von ? alt.letzterArbeitstag(x.von, Math.max(1, Number(tage) || 1)) : x.bis }));
  const bisAendern = (bis) => setW((x) => {
    if (!x.von || !bis) return { ...x, bis };
    const b2 = bis < x.von ? x.von : bis;
    return { ...x, bis: b2, tage: String(alt.arbeitstageZwischen(x.von, b2)) };
  });

  // ----- Werkstoff erkennen -----
  // Gruppe unter dem Feld, Farbe dazu. Beim Öffnen nur bei einem neuen
  // Auftrag auch die Farbe; gespeichert wird immer die Farbe des Werkstoffs.
  const matRuhig = useVerzoegert(w.matBez, 250);
  const ersterLauf = useRef(true);
  const gruppe = w.matBez.trim() ? alt.werkstoffErkennen(w.matBez) : null;
  useEffect(() => {
    const farbeSetzen = !ersterLauf.current || !auftrag;
    ersterLauf.current = false;
    if (!farbeSetzen || !matRuhig.trim()) return;
    const g = alt.werkstoffErkennen(matRuhig);
    if (g && aktuell.current.farbe !== g.farbe) setze("farbe", g.farbe);
  }, [matRuhig, auftrag]);

  // ----- HOCO Nr. nachschlagen -----
  // Sobald eine bekannte Nummer dasteht, die Stammdaten anzeigen und
  // Material, Zeichnung und Farbe übernehmen, soweit noch leer.
  const nrRuhig = useVerzoegert(w.nr, 400);
  useEffect(() => {
    if (auftrag) return;
    const nr = nrRuhig.trim();
    if (!nr) { setHocoInfo(""); return; }
    let gueltig = true;
    Promise.all([alt.ladeHocoEins(nr), letzterAuftrag(nr)]).then(([teil, vorher]) => {
      if (!gueltig) return;
      const jetzt = aktuell.current;
      const neu = {};
      const uebernommen = [];
      // Maschine und Dauer vom letzten Auftrag dieser Nummer, sonst eine
      // Maschine des Typs, auf dem sie schon lief. Die Maschine nur, wenn
      // noch keine gewählt ist (Plus-Knopf), sonst gilt der Klick auf die Zeile.
      if (vorher && !jetzt.maschine && vorher.maschine) {
        neu.maschine = vorher.maschine; uebernommen.push("Maschine");
      }
      if (vorher && vorher.tage && !tageVonHand.current && jetzt.tage === "1" && vorher.tage > 1) {
        tageSetzen(String(vorher.tage)); uebernommen.push("Dauer");
      }
      // Die Farbe kommt wie immer aus dem Werkstoff des Materials
      if (!jetzt.matBez && !(teil && teil.material) && vorher && vorher.material) {
        neu.matBez = vorher.material; uebernommen.push("Material");
      }
      if (!teil) {
        if (Object.keys(neu).length) setW((x) => ({ ...x, ...neu }));
        setHocoInfo((uebernommen.length ? "Vom letzten Auftrag übernommen: " + uebernommen.join(", ") + ". " : "")
          + "Zu dieser Nummer sind noch keine Stammdaten hinterlegt. "
          + "Anlegen geht unter Produktion → HOCO Nr.");
        return;
      }
      if (teil.zeichnung_url && !jetzt.pdf) {
        neu.pdf = teil.zeichnung_url;
        uebernommen.push("Zeichnung");
        setPdfStand("Zeichnung aus den Stammdaten übernommen");
      }
      if (!jetzt.matBez && teil.material) {
        neu.matBez = teil.material;
        uebernommen.push("Material");
      }
      // Die Farbe aus der Zuteilung, falls dort genau dieses Material
      // steht und noch keine eigene gewählt wurde
      if (teil.material && jetzt.farbe === "blau") {
        const zuteilung = alt.FARBZUTEILUNG;
        const passend = alt.PLANFARBEN.find((fb) => {
          const z = zuteilung[fb.wert];
          return z && z.material && String(z.material).toLowerCase() === String(teil.material).toLowerCase();
        });
        if (passend) { neu.farbe = passend.wert; uebernommen.push("Farbe"); }
      }
      if (Object.keys(neu).length) setW((x) => ({ ...x, ...neu }));
      setHocoInfo((teil.material || "")
        + (uebernommen.length ? "  ·  übernommen: " + uebernommen.join(", ") : ""));
    }, () => { /* dann eben ohne */ });
    return () => { gueltig = false; };
  }, [nrRuhig, auftrag]);

  // Eigene Farben gibt es nicht mehr (111.37.0). Hat ein alter Auftrag
  // noch eine, schlägt das Fenster beim Bearbeiten die nächstliegende
  // Palettenfarbe vor; gespeichert wird sie erst mit "Speichern".
  const [vorschlag] = useState(() => (/^#/.test(w.farbe) && !nurLesen
    ? alt.naechstePlanfarbe(w.farbe, alt.farbenZurWahl()).wert : null));
  useEffect(() => { if (vorschlag) setze("farbe", vorschlag); }, []);

  // Neue Farben gibt es nur noch in den Einstellungen unter Farben und
  // Material (Wunsch Patrick 8. Oktober 2026), nicht mehr hier mit „+“.
  // Symbole kommen nicht über dieses Fenster, sondern über den Smiley
  // auf der Planwand direkt an den Balken.
  const planerUmschalten = (k) => setW((x) => ({ ...x,
    planer: x.planer.includes(k) ? x.planer.filter((p) => p !== k) : [...x.planer, k] }));

  // ----- Speichern -----
  const speichern = async () => {
    if (beschaeftigt) return;
    // Wer nicht planen darf, kann trotzdem den Zustand setzen
    if (!darf && auftrag) {
      zu();
      try {
        // Mit dem Häkchen „Materialplatz bearbeiten“ auch die Notiz
        // (Wunsch Patrick 15. Oktober 2026), beides in einem Zug
        const platzNeu = (w.matOrt || "").trim();
        const platzAlt = alt.materialPlatz(auftrag).trim();
        const notizAlt = alt.notizTrennen(auftrag.plan_note || "").notiz;
        const notizNeu = darfNotiz && w.notiz !== anfang.current.notiz ? w.notiz : notizAlt;
        const platz = darfPlatz ? platzNeu : platzAlt;
        if ((darfPlatz && platzNeu !== platzAlt) || (darfNotiz && notizNeu !== notizAlt)) {
          const spalte = alt.materialPlatzSpalte();
          const aenderung = {};
          if (spalte && darfPlatz && platzNeu !== platzAlt) aenderung.material_platz = platzNeu || null;
          if (!spalte || notizNeu !== notizAlt) aenderung.plan_note = alt.notizZusammen(notizNeu, spalte ? "" : platz);
          await alt.aendernOhneUnbekannte("jobs", aenderung, "id", auftrag.id);
        }
        // Nur einen hier gewählten Zustand schreiben: sonst setzte ein
        // offenes Fenster den Zustand zurück, den inzwischen ein anderes
        // Gerät gesetzt hat (Wunsch Patrick 19. Oktober 2026)
        if (w.zustand !== anfang.current.zustand) {
          const r = await alt.zustandSetzen(auftrag, w.zustand);
          alt.meldung("Zustand geändert." + (r.hinweis ? " " + r.hinweis : ""));
        } else alt.meldung("Gespeichert.");
        alt.planAktualisieren(b);
      } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
      return;
    }
    if (abrufMuss && !w.abruf.trim()) {
      setAbrufFehlt(true);
      alt.meldung("Bitte die Abrufinformation eintragen, sonst lässt sich der Auftrag nicht speichern.", "warn");
      if (abrufFeld.current) abrufFeld.current.focus();
      return;
    }
    if (!w.maschine) { alt.meldung("Bitte eine Maschine wählen.", "warn"); return; }
    // Mit eigener Spalte steht der Materialplatz nicht mehr in der Notiz
    const platzSpalte = alt.materialPlatzSpalte();
    // Ohne Recht bleibt der Materialplatz, wie er war
    const datenAus = (w) => {
      const gruppe = w.matBez.trim() ? alt.werkstoffErkennen(w.matBez) : null;
      const platzWert = darfPlatz ? (w.matOrt || "") : (auftrag ? alt.materialPlatz(auftrag) : "");
      const daten = {
        planned_from: w.von || null,
        planned_days: Math.max(1, Math.round(Number(w.tage) || 1)),
        target_quantity: w.menge === "" ? null : Math.max(0, Math.round(Number(w.menge))),
        // Eine eben eingetippte Bestellung steht nach dem Speichern nur
        // noch in Menge und Liefertermin, nicht doppelt in der Notiz
        plan_note: alt.notizZusammen(materialAusNotizEntfernen(w.notiz, w.matMenge, w.liefer),
          platzSpalte ? "" : platzWert),
        drawing_url: w.pdf,
        wbg_url: w.wbg,
        plan_status: w.zustand,
        // Erkennt die App den Werkstoff, gilt immer seine Farbe; nur sonst
        // bleibt die bisherige des Auftrags
        color: gruppe ? gruppe.farbe : w.farbe,
        geplant_von: w.planer.length ? w.planer.join("/") : null,
        // FA gilt als erstellt, sobald eine FA Nr. dasteht, Material als
        // da, sobald eine Menge eingetragen ist
        fa_erstellt: !!w.faNr.trim(),
        material_ok: !!w.matMenge.trim(),
        material_bez: w.matBez.trim() || null,
        material_menge: w.matMenge.trim() || null,
        material_liefertermin: w.liefer || null,
        // Bei jedem Durchlauf eine andere — gehört an den Auftrag
        fa_nr: w.faNr.trim() || null,
        machine_id: w.maschine,
      };
      if (abrufDa) daten.abruf_info = w.abruf.trim() || null;
      if (mSpalte) daten.material_m_trotzdem = !!w.mTrotzdem;
      if (platzSpalte && darfPlatz) daten.material_platz = platzWert.trim() || null;
      return daten;
    };
    const daten = datenAus(w);
    // Mit demselben Konto auf zwei Geräten (Wunsch Patrick 19. Oktober
    // 2026): nur schreiben, was in diesem Fenster geändert wurde. Sonst
    // überschrieb ein länger offenes Fenster beim Speichern, was das
    // andere Gerät inzwischen gespeichert hatte, und es sah aus, als
    // hätte das nicht gespeichert.
    const vorher = auftrag ? datenAus(anfang.current) : null;
    const geaendert = vorher
      ? Object.keys(daten).filter((k) => JSON.stringify(daten[k]) !== JSON.stringify(vorher[k])
        // Die Farbe des erkannten Werkstoffs gilt immer (seit 1.73.1)
        || (k === "color" && daten.color !== auftrag.color))
      : null;
    setBeschaeftigt(true);
    try { await auftragSpeichern({ auftrag, daten, geaendert, nr: w.nr.trim(), b, zu }); }
    finally { setBeschaeftigt(false); }
  };

  const titelZeichnung = "Zeichnung " + ((auftrag && auftrag.job_number) || "");
  const planerListe = alt.PLANER;
  // Kürzel, die am Auftrag stehen oder einem selbst gehören, aber nicht
  // in der Planerliste sind: trotzdem als Knopf zeigen
  const planerExtra = w.planer.filter((k) =>
    !planerListe.some((u) => (u.initialen || "").trim() === k));
  const geaendertVon = auftrag && auftrag.geaendert_am ? alt.personOderSystem(auftrag.geaendert_von) : "";

  const hocoLink = auftrag && auftrag.job_number && !extern && !(alt.istArchiv && alt.istArchiv());
  const kopfM = maschinen.find((m) => m.id === w.maschine);
  const maschineKopf = kopfM ? kopfM.name + (kopfM.machine_number ? " (" + kopfM.machine_number + ")" : "") : "";
  return (
    <div className="dialog dialog--auftrag">
      {/* ---------- Kopfzeile ---------- */}
      <div className="auf-kopf" ref={kopfRef}>
        <div className="auf-kopf__titel">
          {auftrag
            ? <>
                {/* Tipp auf die HOCO Nr. öffnet ihre Stammdaten über dem
                    Auftragsfenster (Wunsch Patrick 30. Oktober 2026); nicht
                    für Externe und nicht im Archiv */}
                <div className="auf-kopf__nr">{hocoLink
                  ? <HocoNrWahl nr={auftrag.job_number} />
                  : <h2>{auftrag.job_number}</h2>}
                  {w.planer.length > 0 && <span className="siegel-reihe" id="pl-siegel">
                    {w.planer.map((k) => <span key={k} className="siegel"
                      title={"Eingeplant von " + (alt.siegelName(k) || k)}>{k}</span>)}</span>}</div>
                {/* Maschine mit Nummer aus der Auswahl unten, damit sie
                    sich gleich mitändert (Wunsch Patrick 12. Oktober 2026) */}
                <span className="auf-kopf__unter" id="pl-kopf-maschine">{maschineKopf || auftrag.maschine || ""}
                  {auftrag.stand ? " · " + alt.zahlText(auftrag.stand) : ""}
                  {auftrag.target_quantity ? " / " + alt.zahlText(auftrag.target_quantity) : ""}</span>
                {geaendertVon && <span className="auf-kopf__unter">Zuletzt geändert von {geaendertVon}
                  {auftrag.geaendert_am ? " · " + alt.datumZeitKurz(auftrag.geaendert_am) : ""}</span>}
              </>
            : <>
                <h2>{v ? "Kopie anlegen" : leer ? "Neuer Auftrag" : "Auftrag einplanen"}</h2>
                {v && <span className="auf-kopf__unter">von {v.job_number} — Nummer, Maschine,
                  Stückzahl und Zeichnung neu setzen</span>}
              </>}
        </div>
        {/* Schliessen als X oben rechts, die übrigen Knöpfe unten rechts
            (Wunsch Patrick, 13. Oktober 2026). Escape schliesst weiterhin. */}
        <div className="auf-kopf__knoepfe">
          {auftrag && !extern && <button type="button" className="knopf knopf--klein knopf--warnung" id="pl-problem-eigen"
            onClick={() => { zu(); alt.problemMelden(b, auftrag); }}>Problem</button>}
          {/* Checkliste fürs Rüsten (Wunsch Patrick 29. Oktober 2026), geht
              über dem Auftragsfenster auf, das offen bleibt; auch für
              Externe (Entscheid Patrick 29. Oktober 2026: „Extern ja“) */}
          {auftrag && <button type="button" className="knopf knopf--klein knopf--vorbereiten" id="pl-vorbereiten"
            onClick={() => vorbereitenOeffnen(auftrag)}>Vorbereiten</button>}
          {/* QS-Massnahmen aus Reklamationen und nötige Prüfmittel (seit 1.790.0) */}
          {QS_NEU && auftrag && !extern && <button type="button" className="knopf knopf--klein knopf--vorbereiten" id="pl-qs"
            onClick={() => qsOeffnen(auftrag)}>QS</button>}
          {/* Gemeldete Stückzahlen ändern oder auf 0 setzen (seit 1.824.0,
              Wunsch Patrick 25. November 2026), Schreibrecht, nicht Externe */}
          {/* FA im HOFER-ERP anlegen (seit 1.986.0, Wunsch Patrick 30. November 2026: „ein FA wird
              über die Planwand angelegt“); nur ohne FA Nr., mit Planrecht und Schreibrecht Fertigung.
              Die FA Nr. aus dem Gewatec eintippen geht weiter, solange der Abgleich läuft. */}
          {auftrag && !extern && darf && !w.faNr.trim() && erpDarfSchreiben("fertigung") && <button type="button"
            className="knopf knopf--klein knopf--vorbereiten" id="pl-fa-erstellen" disabled={faLaeuft}
            onClick={faErstellenKlick}>{faLaeuft ? "Lädt …" : "FA erstellen"}</button>}
          {/* Besteht schon ein FA, steht an derselben Stelle „FA drucken“: das Blatt wie das
              Begleitblatt, aber mit allen Arbeitsgängen (seit 1.1046.0, Wunsch Patrick 3. Dezember 2026);
              braucht Leserecht Fertigung im ERP, nicht für Externe */}
          {/* Seit 1.1252.0 für alle internen Benutzer und Geräte, auch ohne ERP-Recht, dazu das
              Begleitblatt (Wunsch Patrick 15. Dezember 2026; Externe nicht) */}
          {auftrag && !extern && w.faNr.trim() && <button type="button"
            className="knopf knopf--klein knopf--vorbereiten" id="pl-fa-drucken" disabled={faLaeuft}
            onClick={async () => { setFaLaeuft(true); try { await faDruckenAusPlanwand(w.faNr); } finally { setFaLaeuft(false); } }}>
            {faLaeuft ? "Lädt …" : "FA drucken"}</button>}
          {auftrag && !extern && w.faNr.trim() && <button type="button"
            className="knopf knopf--klein knopf--vorbereiten" id="pl-begleitblatt" disabled={faLaeuft}
            onClick={async () => { setFaLaeuft(true); try { await begleitblattAusPlanwand(w.faNr); } finally { setFaLaeuft(false); } }}>
            Begleitblatt</button>}
          {auftrag && !extern && alt.darfSchreiben() && <button type="button" className="knopf knopf--klein knopf--vorbereiten"
            id="pl-stueckzahl" title="Gemeldete Stückzahlen ändern oder zurücksetzen"
            onClick={() => stueckzahlKorrigierenOeffnen(auftrag, b)}>Stückzahl</button>}
          {!extern && eigenesFensterMoeglich() && <button type="button" className="dialog__schliessen-inline auf-kopf__eigen"
            id="pl-eigen" title="In eigenem Fenster öffnen, zum Verschieben auf einen anderen Bildschirm"
            aria-label="In eigenem Fenster öffnen"
            onClick={() => eigenesFensterOeffnen(kopfRef.current, zu, auftrag)}>⧉</button>}
          <button type="button" className="dialog__schliessen-inline" id="pl-nein" title="Schliessen"
            aria-label="Schliessen" data-zu="" onClick={zu}>✕</button>
        </div>
      </div>

      {auftrag && auftrag.problem && <div className="problemkasten problemkasten--schmal">
        <span>⚠ {auftrag.problem}</span>
        <span className="klein">{auftrag.problem_von || ""}</span>
        {alt.darfProblemErledigen() && <button type="button" className="knopf knopf--klein" id="pl-problemweg"
          onClick={() => { zu(); alt.problemQuittieren(auftrag, b); }}>✓ Erledigt</button>}
      </div>}

      {auftrag && auftrag.job_number && zeig("probleme") && <FruehereProbleme hoco={auftrag.job_number} />}

      {nurLesen && auftrag && <p className="klein auf-nurlesen" id="pl-nurlesen">
        Nur zum Ansehen. {extern ? "" : "Ändern lässt sich hier der Zustand, und mit „Problem“ meldest du, was fehlt oder klemmt."}</p>}

      {/* ---------- Zwei Bereiche ----------
          Links alles zum Auftrag und Material, unten die Notiz.
          Rechts die Zeichnung quer, darunter die Dokumente
          (Wunsch Patrick 6. Oktober 2026). */}
      <div className={"auf-raster" + (["matinfo", "stueckzeit", "zeichnung", "dokumente"].some(zeig) ? "" : " auf-raster--ohne-rechts")}>

        {/* Links: Auftrag, Material, Notiz */}
        <div className="auf-spalte auf-spalte--links">
          {!auftrag && <>
            <label className="feld"><span>HOCO Nr.</span>
              <input id="pl-nr" type="text" autoCapitalize="characters" value={w.nr}
                onChange={(e) => setze("nr", e.target.value)} /></label>
            <p className="klein" id="pl-hoco-info">{hocoInfo}</p>
          </>}
          {/* Zustand als ein Auswahlfeld statt fünf Knöpfe: braucht
              eine Zeile statt drei. Auch ohne Planrecht wählbar. */}
          {(() => { const n = ["zustand", "fa", "menge"].filter(zeig).length; return n > 0 && (
          <div className="auf-dreier auf-dreier--gleich" style={spalten(n, 3)}>
            {zeig("zustand") && <label className="feld"><span>Zustand</span>
              <select id="pl-zustand" className={"auf-zustandwahl auf-zustandwahl--" + w.zustand}
                disabled={extern} value={w.zustand} onChange={(e) => setze("zustand", e.target.value)}>
                {Object.keys(alt.PLANSTATUS).map((k) => (
                  <option key={k} value={k} data-plstatus={k}>
                    {alt.PLANSTATUS[k].zeichen} {alt.PLANSTATUS[k].name}</option>
                ))}
              </select></label>}
            {zeig("fa") && <label className="feld"><span>FA Nr.</span>
              <input id="pl-fa-nr" type="text" autoComplete="off" value={w.faNr} readOnly={!darf}
                onChange={(e) => setze("faNr", e.target.value)} /></label>}
            {zeig("menge") && <label className="feld"><span>Fertigungsmenge</span>
              <input id="pl-menge" inputMode="decimal" readOnly={nurLesen} type="number" min="0" step="1" value={w.menge}
                onChange={(e) => setze("menge", e.target.value)} /></label>}
          </div>); })()}
          {/* Gleich darunter die Abrufinformation, daneben das Siegel.
              Damit das Fenster auf dem Laptop ohne Rollen Platz hat,
              steht die Maschine dafür in der Zeile mit Ab, Tage und Bis. */}
          {(() => {
            const abrufZeigen = zeig("abruf") || (abrufMuss && !w.abruf.trim());
            const n = (abrufZeigen ? 1 : 0) + (zeig("siegel") ? 1 : 0);
            return n > 0 && (
          <div className="auf-zweier auf-zweier--abruf" style={spalten(n, 2)}>
            {/* Freier Text, keine Regel: „je 1000 Stk KW 44, 45, 46“ */}
            {abrufZeigen && <label className="feld auf-abruf"><span>Abrufinformation{abrufMuss ? " *" : ""}</span>
              {/* Mehrzeilig: Shift + Enter gibt eine neue Zeile, Enter allein
                  tut nichts wie vorher im einzeiligen Feld (Wunsch Patrick
                  9. Oktober 2026). Das Feld wächst mit dem Text. */}
              <textarea id="pl-abruf" ref={abrufFeld} rows={1} autoComplete="off" readOnly={nurLesen}
                className={abrufFehlt && !w.abruf.trim() ? "fehlt" : ""}
                title={darf && !abrufDa ? "Wird erst gespeichert, wenn sql/abruf-siegel.sql in Supabase ausgeführt ist." : undefined}
                placeholder={darf && !abrufDa ? "erst nach sql/abruf-siegel.sql" : "z. B. je 1'000 Stk KW 44, 45, 46"}
                value={w.abruf} onChange={(e) => setze("abruf", e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) e.preventDefault(); }} />
              {abrufFehlt && !w.abruf.trim() && <span className="feldhinweis feldhinweis--fehlt" id="pl-abruf-fehlt">
                Ohne Abrufinformation lässt sich der Auftrag nicht speichern.</span>}</label>}

            {zeig("siegel") && <div className="feld auf-siegel"><span className="feldlabel">Siegel</span>
              {!planerListe.length && !planerExtra.length
                ? <span className="feldhinweis">Niemand ist als Planer hinterlegt. Das wird in den
                    Einstellungen bei der Person angehakt, zusammen mit einem Kürzel.</span>
                : <div className="auf-planer">
                    {planerListe.map((u) => {
                      const kuerzel = (u.initialen || "").trim();
                      return <button key={u.id || kuerzel} type="button" data-planer={kuerzel}
                        className={"planerknopf" + (w.planer.includes(kuerzel) ? " aktiv" : "")}
                        title={u.full_name || u.email} disabled={nurLesen} onClick={() => planerUmschalten(kuerzel)}>{kuerzel}</button>;
                    })}
                    {planerExtra.map((k) => <button key={"x" + k} type="button" data-planer={k}
                      className="planerknopf aktiv" title={alt.siegelName(k) || k} disabled={nurLesen}
                      onClick={() => planerUmschalten(k)}>{k}</button>)}
                  </div>}
            </div>}
          </div>); })()}
          {/* Lieferpositionen des verknüpften Kundenauftrags, nur zum Lesen (seit 1.1001.0) */}
          {auftrag && !extern && zeig("lieferpos") && <Lieferpositionen auftrag={auftrag} faNr={w.faNr} />}
          {(() => {
            const masch = zeig("maschine") || !w.maschine, termin = zeig("termin");
            const n = (masch ? 1 : 0) + (termin ? 3 : 0);
            return n > 0 && (
          <div className="auf-vierer" style={!masch ? { gridTemplateColumns: "minmax(0, 1fr) 56px minmax(0, 1fr)" }
            : !termin ? { gridTemplateColumns: "minmax(0, 1fr)" } : undefined}>
            {masch && <label className="feld"><span>Maschine</span>
              <select id="pl-maschine" disabled={!darf} value={w.maschine}
                onChange={(e) => setze("maschine", e.target.value)}>
                {!w.maschine && <option value="">Maschine wählen</option>}
                {maschinen.map((m) => <option key={m.id} value={m.id}>
                  {m.name + (m.machine_number ? " (" + m.machine_number + ")" : "")}</option>)}
              </select></label>}
            {termin && <><label className="feld"><span>Ab</span>
              <input id="pl-von" type="date" readOnly={nurLesen} value={w.von} onChange={(e) => vonAendern(e.target.value)} /></label>
            <label className="feld"><span>Tage</span>
              <input id="pl-tage" inputMode="decimal" readOnly={nurLesen} type="number" min="1" step="1" value={w.tage}
                onChange={(e) => tageAendern(e.target.value)} /></label>
            <label className="feld"><span>Bis</span>
              <input id="pl-bis" type="date" readOnly={nurLesen} value={w.bis} onChange={(e) => bisAendern(e.target.value)} /></label></>}
          </div>); })()}
          {!auftrag && !w.von && <span className="feldhinweis" id="pl-ans-ende">
            Ohne Datum kommt der Auftrag ans Ende der Maschine.</span>}

          {["material", "matplatz", "matmenge", "liefertermin"].some(zeig) && <div className="auf-trenner" />}
          {(() => { const n = ["material", "matplatz"].filter(zeig).length; return n > 0 && (
          <div className="auf-zweier" style={spalten(n, 2)}>
            {/* Alles in einem Feld, so wie es an der Stange steht */}
            {zeig("material") && <label className="feld"><span>Material</span>
              <input id="pl-mat-bez" type="text" readOnly={nurLesen} list="pl-matliste" autoComplete="off"
                placeholder="z. B. X10CrNiS18-9 rd 011 mm h8" value={w.matBez}
                onChange={(e) => setze("matBez", e.target.value)} />
              <span className="pl-werkstoff" id="pl-werkstoff">
                {!w.matBez.trim() ? null
                  : !gruppe
                    ? <span className="gedaempft">Werkstoff nicht erkannt — in den Einstellungen unter
                        Farben und Material zuordnen</span>
                    : <><span className="ws-farbe" style={{ background: alt.farbeVon(gruppe.farbe).hex }} />
                        {gruppe.name}</>}
              </span></label>}
            {/* Eigenes Feld, unabhängig von Notiz und Bestellung */}
            {zeig("matplatz") && <label className="feld" id="pl-ortfeld"><span>Materialplatz</span>
              <input type="text" id="pl-matort" maxLength={120} readOnly={!darfPlatz}
                placeholder="z. B. Regal 4 oben, Palette bei der Säge" value={w.matOrt}
                onChange={(e) => setze("matOrt", e.target.value)} /></label>}
          </div>); })()}
          {(() => { const n = ["matmenge", "liefertermin"].filter(zeig).length; return n > 0 && (
          <div className="auf-zweier auf-zweier--menge" style={spalten(n, 2)}>
            {/* div statt label: das Häkchen darunter ist ein eigenes label */}
            {zeig("matmenge") && <div className="feld"><span>Menge vorhanden oder bestellt</span>
              <input id="pl-menge-mat" type="text" readOnly={nurLesen} value={w.matMenge}
                onChange={(e) => setze("matMenge", e.target.value)} />
              {/* Etwa bestellt, aber noch nicht da: das rote M bleibt */}
              <label className="auf-mtrotzdem" title={!mSpalte
                ? "Geht erst, wenn sql/material-m-trotzdem.sql in Supabase ausgeführt ist."
                : "Auf dem Balken steht das rote M, auch wenn bei der Menge etwas steht."}>
                <input type="checkbox" id="pl-m-trotzdem" checked={w.mTrotzdem}
                  disabled={nurLesen || !mSpalte}
                  onChange={(e) => setze("mTrotzdem", e.target.checked)} />
                <span>M trotzdem zeigen</span></label>
              {/* Rohmaterial-Eingang an die Bestellung buchen (seit 1.1221.0, Patrick 13. Dezember 2026),
                  ohne Lagerbuchung; nicht für Externe */}
              {auftrag && rohmaterialEingangDarf() && <button type="button" className="knopf knopf--klein auf-rm-eingang"
                id="pl-rm-eingang" title="Eingang von Rohmaterial mit Datum, Menge und LS-Nr. an die Bestellung buchen"
                onClick={() => rohmaterialEingangOeffnen({ nummern: bestellNummernIn(w.matMenge + " " + w.notiz),
                  materialBez: w.matBez })}>+ Rohmaterial-Eingang</button>}</div>}
            {zeig("liefertermin") && <label className="feld"><span>Liefertermin</span>
              <input id="pl-liefer" type="text" readOnly={nurLesen} value={w.liefer}
                onChange={(e) => setze("liefer", e.target.value)} /></label>}
          </div>); })()}
          {/* Keine Farbwahl mehr: die Farbe kommt nur vom Material (Wunsch
              Patrick 16. Oktober 2026: „Die Option Farben auszuwählen kannst
              du rausnehmen“) */}


          {/* Die Notiz füllt, was in der linken Spalte noch frei ist */}
          {/* Seit 1.1045.0 zuerst die Vorschriften des Artikels mit den Massnahmen aus Reklamationen,
              darunter die Notiz kleiner (Patrick 3. Dezember 2026: „führe die liste vor notiz für die maschine auf“) */}
          {zeig("notiz") && auftrag && auftrag.job_number && <AuftragHinweise hoco={auftrag.job_number} />}
          {zeig("notiz") && <label className="feld auf-notiz auf-notiz--klein"><span>Notiz für die Maschine</span>
            <textarea id="pl-notiz" ref={notizFeld} readOnly={!darf && !darfNotiz} value={w.notiz}
              onChange={(e) => notizAendern(e.target.value)} /></label>}
        </div>

        {/* Rechts: Zeichnung quer, darunter die Dokumente */}
        {["matinfo", "stueckzeit", "zeichnung", "dokumente"].some(zeig) && <div className="auf-spalte auf-spalte--zeichnung">
          {/* Mindestmenge für die ganze Fertigungsmenge und darunter für
              die noch offenen Stück, über der Zeichnung, genau wie in der
              Schnellvorschau (Wunsch Patrick 26. Oktober 2026; vorher
              über dem Zustand). Ist die Länge nicht bestätigt, steht
              „ca.“ vor der Zahl; antippen oder darüberfahren erklärt es. */}
          {auftrag && zeig("matinfo") && matInfo(auftrag) && (() => {
            const m = matInfo(auftrag);
            const ca = <button type="button" className="mat-info__l"
              title={MAT_INFO_ERKLAERUNG} aria-label={MAT_INFO_ERKLAERUNG}
              onClick={() => alt.meldung(MAT_INFO_ERKLAERUNG)}>ca.</button>;
            return <div className="mat-info" id="pl-matinfo">
              <div><b>Mat. info.:</b> {m.sicher === false && m.rest ? <>min. {ca} {m.rest}</> : m.text}</div>
              {m.offen && <div className="mat-info__offen" id="pl-matinfo-offen">
                {m.offen.stueck && m.sicher === false
                  ? <>{ca} {m.offen.text.replace(/^ca\. /, "")}</> : m.offen.text}</div>}
            </div>;
          })()}
          {stueckzeit !== undefined && zeig("stueckzeit") && <div className="mat-info" id="pl-stueckzeit">
            <b>Stückzeit:</b> {stueckzeit === null ? "fehlt" : stueckzeitText(stueckzeit)}
</div>}
          {zeig("zeichnung") && <div className="feld auf-zeichnung">
            <Vorschau adresse={w.pdf || ""} titel={titelZeichnung} />
            {imHaus && <ImHausEinblendung treffer={imHaus.treffer} bild={imHaus.bild} weg={() => setImHaus(null)}
              // Eintragen nur, wer das Feld ändern darf; gespeichert wird mit Speichern
              nutzen={nurLesen ? null : (text) => {
                const bisher = String(aktuell.current.matMenge || "").trim();
                setze("matMenge", bisher ? bisher + " + " + text : text);
                alt.meldung("Bei „Menge vorhanden oder bestellt“ eingetragen. Zum Behalten Speichern drücken.", "gut");
              }} />}</div>}
          {/* Dokumente direkt unter der Zeichnung, nebeneinander */}
          {zeig("dokumente") && <div className="auf-dokumente">
            <div className="auf-dok"><span className="feldlabel">Zeichnung</span>
              <div className="auf-dok__knoepfe">
                <Anhang was="PDF" ordner="zeichnung" adresse={w.pdf} setzen={(x) => setze("pdf", x)}
                  abruf={auftrag && auftrag.job_number ? { art: "zeichnung", hoco: auftrag.job_number } : null}
                  darf={darf} titel={titelZeichnung} id="pl-pdfreihe" wegId="pl-pdfweg"
                  standId="pl-pdfstand" stand={pdfStand} setStand={setPdfStand} /></div></div>

            {/* Das Einrichtblatt hängt an HOCO Nr. und Maschinentyp: es gilt
                das der gewählten Maschine, wie im Pad Mode */}
            {auftrag && auftrag.job_number && <div className="auf-dok"><span className="feldlabel">Einrichtblatt</span>
              <div className="auf-dok__knoepfe">
                <div className="pdfreihe" id="pl-blattreihe">
                  <button type="button" className="knopf knopf--klein pdflink"
                    title="Einrichtblatt für den Typ der gewählten Maschine" onClick={() => {
                    const m = maschinen.find((x) => x.id === w.maschine);
                    alt.einrichtblattPdfOeffnen(auftrag.job_number, m && m.type_id, auftrag.job_number, {
                      // Bearbeiten geht in der Produktion (seit 1.715.0)
                      bearbeitenAnders: (h, t, a) => { zu(); blattInProduktionBearbeiten(h, t, a); } });
                  }}>Ansehen</button></div>
                <span className="feldhinweis">für den Typ der gewählten Maschine</span></div></div>}

            {/* Das Warenbegleitblatt liegt später den fertigen Teilen bei */}
            <div className="auf-dok"><span className="feldlabel">WBG</span>
              <div className="auf-dok__knoepfe">
                <Anhang was="WBG" ordner="wbg" adresse={w.wbg} setzen={(x) => setze("wbg", x)}
                  abruf={auftrag && auftrag.job_number ? { art: "wbg", hoco: auftrag.job_number,
                    auftragId: auftrag.id, fa: auftrag.fa_nr } : null}
                  darf={darf} titel={"WBG " + ((auftrag && auftrag.job_number) || "")} wegId="pl-wbgweg"
                  standId="pl-wbgstand" stand={wbgStand} setStand={setWbgStand} />
                {/* Die Zeile „Waschprog-Nr.“ der WBG, aus der PDF gelesen
                    (Wunsch Patrick, 12. Oktober 2026) */}
                {waschprog && <span className="auf-waschprog" id="pl-waschprog">
                  Waschprog-Nr.: <b>{waschprog}</b></span>}
                {auftrag && !extern && <span className="auf-waschprog" id="pl-wbgindex" data-index={idxJetzt}>
                  Index: {alt.darfSchreiben()
                    ? <button type="button" className="knopf knopf--klein" id="pl-index-knopf" onClick={indexEintragen}>{idxJetzt || "eintragen"}</button>
                    : <b>{idxJetzt}</b>}</span>}</div></div>

            {/* Den Knopf Spezialwerkzeuge gibt es seit 1.443.0 nicht mehr (Wunsch
                Patrick 6. November 2026: „wird ja mit Stern gekennzeichnet“) */}
          </div>}
        </div>}
      </div>

      <div className="dialog__knoepfe auf-fuss">
        {auftrag && darf && <button className="knopf knopf--gefahr" id="pl-loeschen"
          onClick={() => auftragLoeschen(auftrag, b, zu)}>Löschen</button>}
        {/* Kopieren: der Auftrag kommt in die Zwischenablage, eingefügt
            wird mit einem Klick auf die Tafel */}
        {auftrag && darf && <button type="button" className="knopf" id="pl-kopieren-eigen"
          onClick={() => { zu(); alt.zwischenablageSetzen(auftrag, b); }}>Kopieren</button>}
        {!extern && <button className="knopf knopf--haupt" id="pl-ja" disabled={beschaeftigt}
          onClick={speichern}>Speichern</button>}
      </div>
    </div>
  );
}
