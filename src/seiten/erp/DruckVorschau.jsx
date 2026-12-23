// =================================================================
//  DRUCKVORSCHAU DER ERP-FORMULARE (seit 1.973.0)
//  Patrick 30. November 2026: „können wir auch eine Vorschau einbauen?“
//  Zeigt die Seiten genau so, wie sie auf den Drucker gehen (Bilder aus
//  formularSeiten.js). „Drucken“ schickt sie über den Pool-Rechner auf
//  den eingestellten Drucker (druckEinst.js), ohne Druckfenster;
//  „Auf diesem Gerät“ öffnet wie früher das Druckfenster des Browsers.
// =================================================================
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster } from "./Stamm.jsx";
import { formularSeiten } from "./formularSeiten.js";
import { poolDrucken, poolDruckLaden, poolLebt, druckerKurz } from "../../teile/poolDruck.js";
import { druckEinstellungenOeffnen } from "./DruckEinstellungen.jsx";
import { ohneBriefkopf } from "../../teile/briefkopf.js";

// Druckfenster des Browsers mit dem Formular (wie vor 1.973.0)
// seiten (seit 1.1217.0): fertige Seitenbilder mit Beilagen bzw. angehängter Bestellung; vorher
// gingen die Beilagen über „Auf diesem Gerät drucken“ verloren, gedruckt wurde nur das Formular
// fertig: wird gerufen, wenn das Druckfenster zu ist (bzw. gleich, wenn ein neues Fenster aufging)
export function aufGeraetDrucken(html, seiten, titel, fertig) {
  if (seiten && seiten.length) html = bilderHtml(seiten, titel || ((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || ""));
  // Seit 1.1318.1 (Patrick 23. Dezember 2026: „beim lieferplandruck werden popups gesperrt, wenn
  // ich den button auf diesem gerät drucken drücke“): Die Vorschau steht oft im eigenen
  // Browserfenster (Auftrag abgelöst). window.open lief aber über das Hauptfenster, das den Klick
  // nicht bekommen hat, darum sperrte der Browser das neue Fenster als Popup. Jetzt öffnet das
  // Fenster, in dem geklickt wurde; sperrt der Browser trotzdem, druckt ein unsichtbarer Rahmen
  // dort (ohne Popup, nur am PC; iPad und iPhone drucken aus einem Rahmen nicht).
  let quelle = window;
  try {
    const d = window.__hoferMeldungDok && window.__hoferMeldungDok();
    const eigen = d && d.defaultView && !d.defaultView.closed ? d.defaultView : null;
    const aktiv = (f) => { try { return !!(f.navigator.userActivation && f.navigator.userActivation.isActive); } catch (e) { return false; } };
    if (eigen && (aktiv(eigen) || !aktiv(window))) quelle = eigen;
  } catch (e) { /* Hauptfenster */ }
  const mitDruck = /setTimeout\(\(\)=>print\(\)/.test(html) ? html : html.replace("</body>", "<script>setTimeout(()=>print(),400)</script></body>");
  let w = null;
  try { w = quelle.open("", "_blank"); } catch (e) { w = null; }
  if (!w) {
    if (imRahmenDrucken(html, fertig)) return;
    alt.meldung("Das Druckfenster wurde vom Browser blockiert. Bitte Popups für das HoferTool erlauben.", "warn"); return;
  }
  w.document.open(); w.document.write(mitDruck); w.document.close();
  if (fertig) fertig();
}

// Druckfenster des Browsers ohne neues Fenster (seit 1.1208.0, Patrick 13. Dezember 2026:
// „warum finde ich in der druckeinstellung nicht die drucker, welche ich bei mir auf dem pc
// habe? ich will den AB auswählen können“). Die Druckerliste der Druckeinstellungen kommt vom
// Druck-Rechner im Planbüro; die Drucker des eigenen PCs (z.B. „AB“) kann eine Web-App nicht
// auflisten, die gibt es nur im Druckfenster. Steht ein Formular auf „Druckfenster auf diesem
// Gerät“ und Vorschau „nein“, geht darum gleich das Druckfenster auf. Ein unsichtbarer Rahmen
// statt window.open, weil der Browser ein neues Fenster nach dem Vorbereiten als Popup sperrt;
// iPad und iPhone drucken aus einem Rahmen nicht, dort bleibt die Vorschau.
// fertig (seit 1.1212.0): wird gerufen, wenn das Druckfenster zu ist (für mehrere nacheinander)
export function imRahmenDrucken(html, fertig) {
  const tipp = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (tipp) return false;
  // Im abgelösten Auftragsfenster (eigenes Browserfenster) den Rahmen dort einhängen,
  // sonst geht das Druckfenster im Hauptfenster dahinter auf (Patrick 13. Dezember 2026:
  // „das druckfenster kommt hinter dem auftragsfenster, dass muss direkt nach vorne“)
  let dok = document;
  try { const d = window.__hoferMeldungDok && window.__hoferMeldungDok(); if (d && d.body) dok = d; } catch (e) { /* Hauptfenster */ }
  const r = dok.createElement("iframe");
  r.setAttribute("data-erp-druckrahmen", "");
  r.setAttribute("aria-hidden", "true");
  r.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  // Das Formular druckt sich selbst (setTimeout print) – ohne das Skript hier nachholen
  const mitDruck = /setTimeout\(\(\)=>print\(\)/.test(html) ? html : html.replace("</body>", "<script>setTimeout(()=>print(),400)</script></body>");
  r.srcdoc = mitDruck;
  // Chrome nimmt für den PDF-Namen den Titel des Fensters, nicht den des Rahmens: im Auftrags-
  // fenster stand dann „Auftrag … (Gesamtwert …)“ (Patrick 13. Dezember 2026: „das in der klammer
  // darf nicht stehen“). Während des Druckens trägt das Fenster darum den Titel des Formulars.
  const formTitel = ((mitDruck.match(/<title>([^<]*)<\/title>/i) || [])[1] || "").replace(/&amp;/g, "&").trim();
  const vorherTitel = dok.title;
  let zurueck = () => {};
  if (formTitel) {
    dok.title = formTitel;
    zurueck = () => { if (dok.title === formTitel) dok.title = vorherTitel; zurueck = () => {}; };
    setTimeout(() => zurueck(), 5 * 60 * 1000);
  }
  let einmal = false;
  const durch = () => { zurueck(); if (fertig && !einmal) { einmal = true; fertig(); } };
  r.addEventListener("load", () => { try { r.contentWindow.addEventListener("afterprint", durch); } catch (e) { /* egal */ } });
  dok.body.appendChild(r);
  try { dok.defaultView.focus(); } catch (e) { /* egal */ }
  // Rahmen später wegräumen; print() blockiert, bis das Druckfenster zu ist
  setTimeout(() => { try { r.remove(); } catch (e) { /* egal */ } }, 10 * 60 * 1000);
  if (window.TEST) {
    window.TEST.rahmenDruck = (window.TEST.rahmenDruck || 0) + 1;
    (window.TEST.rahmenTitel = window.TEST.rahmenTitel || []).push(formTitel);
    // Prüfstand: kein echtes Druckfenster, gleich weiter
    if (fertig) setTimeout(durch, 50);
  }
  return true;
}

// Mehrere Formulare je als EIGENER Druckauftrag (seit 1.1212.0, Patrick 13. Dezember 2026: „wenn ich
// alle drucke, geht ein dokument mit dem nahmen 2 rechnungen auf. das ist falsch. es müssen die
// rechnungen separat mit der rechnungsnummer als dateinamen generiert werden“). Der Drucker
// „Rechnungen“ bzw. „Als PDF speichern“ macht so je Rechnung eine Datei mit ihrem Titel
// („Rechnung 2026009634“). Der Browser zeigt je Auftrag ein Druckfenster; das nächste geht auf,
// sobald das vorherige zu ist. iPad/iPhone drucken nicht aus einem Rahmen: dort wie bisher alles
// in einem Fenster.
export async function einzelnDrucken(blaetter, kopien) {
  // Mehrere Exemplare: je Rechnung die Seitenbilder n-mal in einem Druckauftrag
  if (anzahl(kopien) > 1) {
    const neu = [];
    for (const b of blaetter) {
      const seiten = await formularSeiten(b.html);
      const titel = ((b.html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "").replace(/&amp;/g, "&");
      neu.push({ ...b, html: bilderHtml(exemplare(seiten, kopien), titel), seiten });
    }
    if (window.TEST) window.TEST.exemplare = { formulare: neu.length, kopien: anzahl(kopien) };
    blaetter = neu;
  }
  let n = 0;
  for (const b of blaetter) {
    const ok = await new Promise((fertig) => {
      // Sicherheitsnetz: geht afterprint verloren, nach 10 Minuten trotzdem weiter
      const t = setTimeout(() => fertig(true), 10 * 60 * 1000);
      if (!imRahmenDrucken(b.html, () => { clearTimeout(t); fertig(true); })) { clearTimeout(t); fertig(false); }
    });
    if (!ok && !n && blaetter[0].seiten) {
      // iPad/iPhone mit mehreren Exemplaren: alles in einem Fenster
      aufGeraetDrucken("", blaetter.flatMap((x) => exemplare(x.seiten, kopien)), blaetter.length + " Formulare");
      return blaetter.length;
    }
    if (!ok) return n ? n : mehrereAufGeraetDrucken(blaetter, blaetter.length + " Formulare").then(() => blaetter.length);
    n++;
    await new Promise((w) => setTimeout(w, 400));
  }
  return n;
}

// Mehrere Formulare als EIN Druckauftrag im Druckfenster des Browsers (seit 1.1203.0,
// Patrick 12. Dezember 2026: „sobald ich drucke, soll das druckdialogfenster aufgehen, wo
// ich den drucker wählen und die druckereinstellungen anpassen kann“). Jedes Formular wird
// wie für den Pool-Rechner in A4-Seitenbilder zerlegt; so zählt „Seite x / y“ je Rechnung
// und jede Rechnung beginnt auf einer neuen Seite. Das Fenster geht gleich beim Klick auf,
// sonst blockiert der Browser es nach dem Vorbereiten als Popup.
// A4-Seitenbilder als ein Druckblatt (gleicher Aufbau wie mehrereAufGeraetDrucken). Druckt sich
// selbst, sobald alle Bilder geladen sind. titel = Dateiname beim Drucker „AB“ bzw. „Als PDF speichern“.
export function bilderHtml(seiten, titel) {
  return "<!doctype html><html><head><meta charset='utf-8'><title>" + alt.esc(titel || "") + "</title><style>"
    + "@page{size:A4;margin:0}html,body{margin:0;padding:0;background:#fff}"
    + ".s{width:210mm;height:296.5mm;overflow:hidden;break-after:page;page-break-after:always}.s:last-child{break-after:auto;page-break-after:auto}"
    + ".s img{display:block;width:210mm;height:297mm}@media screen{body{background:#e9edf2}.s{margin:10px auto;box-shadow:0 0 6px rgba(0,0,0,.25)}}"
    + "</style></head><body>" + seiten.map((s) => "<div class='s'><img src='" + s.url + "' alt=''></div>").join("")
    + "<script>Promise.all([...document.images].map((i)=>i.complete?1:new Promise((r)=>{i.onload=i.onerror=r}))).then(()=>setTimeout(()=>print(),300))</script></body></html>";
}

export async function mehrereAufGeraetDrucken(blaetter, titel) {
  const w = window.open("", "_blank");
  if (!w) { alt.meldung("Das Druckfenster wurde vom Browser blockiert. Bitte Popups für das HoferTool erlauben.", "warn"); return false; }
  w.document.open();
  w.document.write("<!doctype html><meta charset='utf-8'><title>" + alt.esc(titel) + "</title><p style='font:14px Arial,sans-serif;margin:24px'>"
    + blaetter.length + " Formulare werden vorbereitet …</p>");
  w.document.close();
  try {
    const seiten = [];
    for (const b of blaetter) for (const s of await formularSeiten(b.html)) seiten.push(s);
    if (window.TEST) window.TEST.sammelDruck = { formulare: blaetter.length, seiten: seiten.length };
    const html = "<!doctype html><html><head><meta charset='utf-8'><title>" + alt.esc(titel) + "</title><style>"
      + "@page{size:A4;margin:0}html,body{margin:0;padding:0;background:#fff}"
      + ".s{width:210mm;height:296.5mm;overflow:hidden;break-after:page;page-break-after:always}.s:last-child{break-after:auto;page-break-after:auto}"
      + ".s img{display:block;width:210mm;height:297mm}@media screen{body{background:#e9edf2}.s{margin:10px auto;box-shadow:0 0 6px rgba(0,0,0,.25)}}"
      + "</style></head><body>" + seiten.map((s) => "<div class='s'><img src='" + s.url + "' alt=''></div>").join("")
      + "<script>Promise.all([...document.images].map((i)=>i.complete?1:new Promise((r)=>{i.onload=i.onerror=r}))).then(()=>setTimeout(()=>print(),300))</script></body></html>";
    w.document.open(); w.document.write(html); w.document.close();
    // Bilder erst freigeben, wenn das Druckfenster sicher durch ist
    setTimeout(() => seiten.forEach((s) => URL.revokeObjectURL(s.url)), 10 * 60 * 1000);
    return true;
  } catch (e) {
    try { w.close(); } catch (x) { /* egal */ }
    alt.meldung("Drucken ging nicht: " + ((e && e.message) || e), "fehler");
    return false;
  }
}

// Anzahl Exemplare auch im Druckfenster des Geräts (seit 1.1273.0, Patrick 16. Dezember 2026:
// „ich will bei den druckeinstellungen der formulare anzahl exemplare bestimmen können“). Vorher
// galten die Kopien nur für Drucker des Druck-Rechners; im Druckfenster des Browsers lässt sich
// die Anzahl nicht vorgeben. Darum stehen die Seitenbilder dort n-mal hintereinander im Druckblatt
// (Exemplar für Exemplar, jedes komplett mit allen Seiten und Beilagen).
const anzahl = (n) => Math.max(1, Math.min(20, Number(n) || 1));
export function exemplare(seiten, n) {
  const z = [];
  for (let i = 0; i < anzahl(n); i++) z.push(...seiten);
  return z;
}

async function direktDrucken({ seiten, titel, druck, kopien }) {
  await poolDrucken({ art: "bilder", bilder: seiten.map((s) => s.blob), titel, kopien, fest: { drucker: druck.drucker, fach: druck.fach } });
}

// Einstieg aus formulare.js: html = fertiges Formular, druck = was für diese Person gilt
// extra (seit 1.974.0): async () => [{ blob }] weitere Seiten als Bilder (Beilagen zum Lieferschein)
async function alleSeiten(html, extra) {
  const seiten = await formularSeiten(html);
  if (extra) for (const s of await extra()) seiten.push({ ...s, url: URL.createObjectURL(s.blob), beilage: true });
  return seiten;
}

// Knopf „Vorschau“ neben „Drucken“ (seit 1.1227.0, Patrick 14. Dezember 2026: „kannst du mir in den
// formularen neben dem druckknopf noch ein knopf vorschau machen?“). Läuft über denselben Weg wie
// Drucken, nur kommt immer die Vorschau, auch wenn das Formular sonst direkt auf den Drucker geht.
// Ein zeitlich begrenzter Schalter statt eines neuen Parameters, damit alle Druckwege (Rechnung,
// AB mit Bestellung, Lieferschein …) ohne Umbau mitkommen.
let vorschauZwang = 0;
export async function nurVorschau(fn) {
  vorschauZwang = Date.now() + 60 * 1000;
  try { return await fn(); } finally { vorschauZwang = 0; }
}

export async function formularDrucken({ html: mitKopf, titel, druck, extra, extraDirekt }) {
  if (vorschauZwang > Date.now()) { vorschauZwang = 0; druck = { ...druck, vorschau: true }; }
  // Briefkopf nach den Druckeinstellungen (seit 1.1225.0): „nein“ lässt den blauen Balken weg,
  // sein Platz bleibt frei (vorgedrucktes Briefpapier). Die Vorschau kann es noch umschalten.
  const html = druck.briefkopf === false ? ohneBriefkopf(mitKopf) : mitKopf;
  // Prüfstand: das fertige Formular als Text nachlesen (die Vorschau zeigt nur Bilder)
  if (typeof window !== "undefined" && window.TEST) window.TEST.letztesFormular = html;
  // Externe drucken nie über den Pool-Rechner (poolDruckerName)
  if (alt.istExtern && alt.istExtern()) druck = { ...druck, drucker: "" };
  // Ohne Vorschau, aber mit Drucker: gleich hinschicken. Ohne Drucker kommt
  // immer die Vorschau, weil der Browser ein Druckfenster nach dem Laden der
  // Einstellungen nicht mehr ungefragt öffnen lässt; dort ein Klick auf
  // „Auf diesem Gerät drucken“.
  if (druck.drucker && !druck.vorschau) {
    alt.meldung("Formular wird vorbereitet …");
    try {
      const seiten = await alleSeiten(html, extra);
      await direktDrucken({ seiten, titel, druck, kopien: druck.kopien });
      seiten.forEach((s) => URL.revokeObjectURL(s.url));
    } catch (e) { alt.meldung("Drucken ging nicht: " + ((e && e.message) || e), "fehler"); }
    return;
  }
  // Druckfenster dieses Geräts ohne Vorschau (Drucker des eigenen PCs wählen, z.B. „AB“)
  const mehrere = anzahl(druck.kopien) > 1;
  if (!druck.drucker && druck.vorschau === false && !extra && !mehrere && imRahmenDrucken(html)) return;
  // AB mit angehängter Bestellung (seit 1.1217.0): Formular und Bestellung als Seitenbilder in EINEM
  // Druckauftrag mit dem Titel der AB, damit der Drucker „AB“ (gotomaxx) beides in einer Datei hat
  if (!druck.drucker && druck.vorschau === false && ((extra && extraDirekt) || mehrere)) {
    alt.meldung("Formular wird vorbereitet …");
    const seiten = await alleSeiten(html, extra);
    if (window.TEST) window.TEST.exemplare = { seiten: seiten.length, kopien: anzahl(druck.kopien) };
    if (imRahmenDrucken(bilderHtml(exemplare(seiten, druck.kopien), titel))) {
      setTimeout(() => seiten.forEach((s) => URL.revokeObjectURL(s.url)), 10 * 60 * 1000);
      return;
    }
    seiten.forEach((s) => URL.revokeObjectURL(s.url));
  }
  fensterOeffnen((zu) => <Vorschau zu={zu} html={mitKopf} titel={titel} druck={druck} extra={extra} />);
}

function Vorschau({ zu, html: mitKopf, titel, druck, extra }) {
  // Briefkopf für diesen einen Druck umschalten, Vorgabe aus den Druckeinstellungen
  const [briefkopf, setBriefkopf] = useState(druck.briefkopf !== false);
  const html = briefkopf ? mitKopf : ohneBriefkopf(mitKopf);
  const [seiten, setSeiten] = useState(null);
  const [fehler, setFehler] = useState("");
  const [kopien, setKopien] = useState(druck.kopien || 1);
  const [pool, setPool] = useState(null);
  const [laeuft, setLaeuft] = useState(false);
  useEffect(() => {
    let weg = false, gemacht = null;
    setSeiten(null);
    if (typeof window !== "undefined" && window.TEST) window.TEST.letztesFormular = html;
    alleSeiten(html, extra).then((s) => { gemacht = s; if (!weg) setSeiten(s); else s.forEach((x) => URL.revokeObjectURL(x.url)); },
      (e) => { if (!weg) setFehler((e && e.message) || String(e)); });
    poolDruckLaden().then((k) => { if (!weg) setPool(k); }, () => {});
    return () => { weg = true; if (gemacht) gemacht.forEach((x) => URL.revokeObjectURL(x.url)); };
  }, [html]);
  const drucken = async () => {
    setLaeuft(true);
    try { await direktDrucken({ seiten, titel, druck, kopien }); zu(); }
    catch (e) { alt.meldung("Drucken ging nicht: " + ((e && e.message) || e), "fehler"); setLaeuft(false); }
  };
  const ziel = druck.drucker ? druckerKurz(druck.drucker) + (druck.fach ? ", " + druck.fach : "") : "";
  return (
    <GFenster titel={"Vorschau · " + titel} zu={zu} klasse="erp-vorschau" attr={{ "data-erp-vorschau": "" }}
      fuss={<>
        {!(alt.istExtern && alt.istExtern()) && <button type="button" className="knopf knopf--still" data-erp-vorschau-einst=""
          onClick={() => { zu(); druckEinstellungenOeffnen(); }}>Druckeinstellungen</button>}
        <label className="erp-vorschau__kopien" title="Aus für vorgedrucktes Briefpapier">
          <input type="checkbox" checked={briefkopf} data-erp-vorschau-briefkopf="" onChange={(e) => setBriefkopf(e.target.checked)} />Briefkopf</label>
        <span className="gf-fuss__luecke" />
        <button type="button" className="knopf" data-erp-vorschau-geraet="" disabled={(!!extra || anzahl(kopien) > 1) && !seiten}
          onClick={() => {
            const mehr = anzahl(kopien) > 1;
            if (window.TEST && mehr) window.TEST.exemplare = { seiten: seiten.length, kopien: anzahl(kopien) };
            // Die Vorschau erst schliessen, wenn das Druckfenster zu ist: sie kann im eigenen
            // Browserfenster stehen, und dort hängt der Druckrahmen (1.1318.1)
            aufGeraetDrucken(html, extra || mehr ? exemplare(seiten, kopien) : null, titel, !extra && !mehr ? zu : null);
          }}>Auf diesem Gerät drucken</button>
        <label className="erp-vorschau__kopien" title="Anzahl Exemplare (Vorgabe aus den Druckeinstellungen)">Exemplare
          <input type="number" min="1" max="20" value={kopien} data-erp-vorschau-kopien=""
            onChange={(e) => setKopien(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} /></label>
        {druck.drucker && <button type="button" className="knopf knopf--haupt" data-erp-vorschau-drucken="" data-fokus=""
          disabled={!seiten || laeuft} onClick={drucken}>{laeuft ? "Schickt …" : "Drucken auf " + ziel}</button>}
        <button type="button" className="knopf knopf--still" data-nein="" onClick={zu}>Schliessen</button>
      </>}>
      {druck.drucker && pool && !poolLebt(pool) && <p className="erp-vorschau__warn">Der Druck-Rechner im Büro hat sich länger nicht gemeldet. Der Auftrag wird gedruckt, sobald er wieder läuft.</p>}
      {!druck.drucker && <p className="erp-vorschau__hinweis">Für dieses Formular ist kein Drucker eingestellt, es geht über das Druckfenster dieses Geräts.</p>}
      {fehler ? <p className="erp-vorschau__warn">Vorschau nicht möglich: {fehler}</p>
        : !seiten ? <p data-erp-vorschau-laedt="">Vorschau wird erstellt …</p>
          : <div className="erp-vorschau__seiten" data-erp-vorschau-seiten={seiten.length}>
            {seiten.map((s, i) => <img key={i} src={s.url} alt={"Seite " + (i + 1)} className="erp-vorschau__seite" />)}
          </div>}
    </GFenster>
  );
}
