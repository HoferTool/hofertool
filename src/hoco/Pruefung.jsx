// =================================================================
//  PRÜFUNG IN DEN STAMMDATEN EINER HOCO NR. (seit 1.779.0, Wunsch Patrick
//  24. November 2026: „was wo gemacht werden muss, wird bei Stammdaten
//  definiert“, „Excel hochladen nur per Stammdaten, neue sollen dort
//  gleich ausgefüllt werden“).
//  Welche Prüfungen nötig sind (Erstteil, Endkontrolle, AQL, LL), die
//  AQL-Vorgabe und die Masse mit Soll und Prüfmittel. Ein Excel-Prüfbericht
//  füllt die Masse nur einmal (im Gerät gelesen, nicht abgelegt), danach
//  gilt, was hier steht. Gespeichert in pruef_stamm (sql/pruef-stamm.sql).
// =================================================================
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { STIL, briefkopf } from "../seiten/qs/achtdBlatt.js";
import { alt } from "../bruecke.jsx";
import {
  ARTEN, aqlZahl, niveauNorm, stammMitMassen, stammSpeichern, excelMasse, zeilenId, toleranz, toleranzText, fehltTabelle, lehrenAus,
  bildVon, massBildHochladen, kopfInStammdaten, pmAnzeige, aqlLlAusErp, aqlAusErp, artenAusErp, zeilenTyp, wieAbschnitt,
} from "../daten/pruefbericht.js";
import { FORM_LAGE } from "../teile/zeichenListe.js";
import { masseInQsOeffnen } from "../seiten/qs/qsSprung.js";
import { pmWaehlen, pmAutomatisch } from "./PmWahl.jsx";
import { useEntwurfZurueck } from "../teile/lokalZurueck.js";
import { ZeichnungKnopf } from "../seiten/qs/zeichnungKnopf.jsx";

const KOPF = [["bezeichnung", "Artikel"], ["zeichnung", "Zeichnung"], ["index", "Index"], ["alltol", "Allg. Toleranz"]];

// modus "stamm" (Stammdaten der HOCO Nr.): nur die Häkchen, welche Prüfungen
// nötig sind, und AQL. modus "qs" (QS → Prüfberichte): die Prüfmasse mit
// Kopf, Blatt und Excel. Seit 1.837.0, Wunsch Patrick 25. November 2026:
// „prüfbericht soll im qs selber bearbeitet werden nicht stammdaten, dort
// soll dan nur hacken gestzet werden was notwenig ist“.
// Seit 1.1091.0 (Patrick 6. Dezember 2026: „ich will das dort gar nicht mehr, will das es aus
// erp ausgelesen wird … fals dort was nicht stimmt ist es im erp zu machen“) keine Häkchen und
// kein Speichern mehr in den Stammdaten: dort steht nur noch, was laut ERP nötig ist, und der
// Knopf zum Prüfbericht. Erstteil und Endkontrolle immer, AQL und LL aus den Vorschriften.
export default function Pruefung(p) {
  return p.modus === "qs" ? <PruefungQs {...p} /> : <PruefungErp hoco={p.hoco} />;
}

function PruefungErp({ hoco }) {
  const [erp, setErp] = useState(null);
  useEffect(() => {
    let weg = false;
    setErp(null);
    Promise.all([aqlLlAusErp([hoco]).catch(() => new Map()), aqlAusErp(hoco).catch(() => null)])
      .then(([m, a]) => { if (!weg) setErp({ ...(m.get(hoco) || {}), wert: a }); });
    return () => { weg = true; };
  }, [hoco]);
  if (alt.istExtern()) return null;
  const arten = erp ? artenAusErp(erp) : null;
  return (
    <section className="karte hocoteil__karte pst" id="pst">
      <div className="karte__kopf"><h2>Prüfung</h2>
        <span className="klein">laut ERP, ändern im ERP-Artikel unter Vorschriften</span>
        <button type="button" className="knopf knopf--klein" id="pst-zu-qs" style={{ marginLeft: "auto" }}
          title="In QS → Prüfberichte den Prüfbericht dieser HOCO Nr. bearbeiten" onClick={() => masseInQsOeffnen(hoco)}>
          📄 Zum Prüfbericht</button></div>
      <p className="pst-erp" data-psterp="">{arten ? arten.map((id) => {
        const a = ARTEN.find((x) => x.id === id);
        const w = id === "aql" && erp.wert && erp.wert.aql != null ? " " + erp.wert.aql + (erp.wert.niveau ? " · Niveau " + erp.wert.niveau : "") : "";
        return a.name + w;
      }).join(" · ") : "Wird geladen …"}</p>
    </section>
  );
}

function PruefungQs({ hoco, darf, modus = "qs", zurueck, zurueckText = "← Prüfberichte" }) {
  const qs = modus === "qs";
  const [st, setSt] = useState(null);      // gespeicherter bzw. geladener Stand
  const [w, setW] = useState(null);        // Arbeitsstand
  const [fehler, setFehler] = useState("");
  const [laeuft, setLaeuft] = useState(false);
  const datei = useRef(null);
  const neuFokus = useRef(null);
  const schreibt = darf && alt.darfSchreiben() && !alt.istExtern();

  const laden = () => stammMitMassen(hoco).then((s) => {
    const x = s || { hoco_nr: hoco, arten: [], aql: null, niveau: null, zeilen: [], kopf: {}, aus: "neu" };
    setSt(x); setW({ arten: x.arten || [], aql: x.aql ?? "", niveau: x.niveau || "", zeilen: x.zeilen || [], kopf: x.kopf || {} });
    setFehler("");
  }, (f) => setFehler(fehltTabelle(f) ? "Die Datenbank kennt die Prüfung noch nicht (sql/pruef-stamm.sql fehlt)." : alt.fehlertext(f)));
  useEffect(() => { laden(); }, [hoco]);

  if (alt.istExtern()) return null;
  if (fehler) return <section className="karte hocoteil__karte"><div className="karte__kopf"><h2>Prüfung</h2></div><p className="hinweis">{fehler}</p></section>;
  if (!w) return <section className="karte hocoteil__karte"><div className="karte__kopf"><h2>Prüfung</h2></div><p className="klein">Wird geladen …</p></section>;

  // AQL und Niveau lassen sich in beiden Ansichten ändern (seit 1.981.0)
  const vergl = (x) => (qs ? { zeilen: x.zeilen || [], kopf: x.kopf || {}, aql: String(x.aql ?? ""), niveau: x.niveau || "" }
    : { arten: x.arten || [], aql: String(x.aql ?? ""), niveau: x.niveau || "" });
  const geaendert = JSON.stringify(vergl(w)) !== JSON.stringify(vergl(st)) || (qs && st.aus === "excel");
  const zeileSetzen = (id, n, v) => setW((x) => ({ ...x, zeilen: x.zeilen.map((z) => (z.id === id ? { ...z, [n]: v } : z)) }));
  const zeileWeg = (id) => setW((x) => ({ ...x, zeilen: x.zeilen.filter((z) => z.id !== id) }));
  // Markierte Zeilen im Masse-Blatt leeren oder löschen (seit 1.786.0)
  const zeilenLeeren = (ids) => setW((x) => ({ ...x, zeilen: x.zeilen.map((z) => (!ids.has(z.id) ? z
    : "abschnitt" in z ? { ...z, abschnitt: "" } : { ...z, nr: "", soll: "", pm: "", ll: false, aql: false, pm_nr: null, pm_id: null, pm_ids: null, pm_art: null, tol_min: undefined, tol_max: undefined })) }));
  const zeilenWeg = (ids) => setW((x) => ({ ...x, zeilen: x.zeilen.filter((z) => !ids.has(z.id)) }));
  // bei = Index, vor dem eingefügt wird (leer = ans Ende)
  const zeileDazu = (abschnitt, bei) => setW((x) => {
    const nrn = x.zeilen.map((z) => parseInt(z.nr, 10)).filter((v) => !isNaN(v));
    const z = abschnitt ? { abschnitt: "Neuer Abschnitt" } : { nr: String((nrn.length ? Math.max(...nrn) : 0) + 1), soll: "", pm: "" };
    const neu = { ...z, id: zeilenId(x.zeilen, z) };
    const l = [...x.zeilen]; l.splice(bei == null ? l.length : bei, 0, neu);
    neuFokus.current = neu.id;
    return { ...x, zeilen: l };
  });
  const ordnen = (ids, vor) => setW((x) => ({ ...x, zeilen: zeilenOrdnen(x.zeilen, ids, vor) }));
  const schieben = (i, d) => setW((x) => {
    const z = [...x.zeilen]; const j = i + d;
    if (j < 0 || j >= z.length) return x;
    [z[i], z[j]] = [z[j], z[i]];
    return { ...x, zeilen: z };
  });

  const excelEinlesen = async (liste) => {
    if (!liste.length) return;
    if (w.zeilen.length) {
      const ok = await alt.nachfragen({ titel: "Masse ersetzen?", text: "Die " + w.zeilen.length + " Zeilen hier werden durch die Masse aus dem Excel ersetzt.", bestaetigen: "Ersetzen" });
      if (!ok) return;
    }
    setLaeuft(true);
    try {
      const v = await excelMasse(liste);
      if (!v.zeilen.length) { alt.meldung("Im Excel keine Masse gefunden (Zeile „Nr. | Soll“ fehlt).", "warn"); return; }
      setW((x) => ({ ...x, zeilen: v.zeilen, kopf: { ...v.kopf, ...Object.fromEntries(Object.entries(x.kopf).filter(([, y]) => y)) } }));
      alt.meldung(v.zeilen.filter((z) => !z.abschnitt).length + " Masse eingelesen. Bitte prüfen und speichern.", "gut");
    } catch (f) { alt.meldung("Excel nicht lesbar: " + alt.fehlertext(f), "fehler"); }
    finally { setLaeuft(false); }
  };

  const speichern = async () => {
    setLaeuft(true);
    try {
      // jede Ansicht schreibt nur ihren Teil, damit sie sich nicht überschreiben
      // Artikel, Zeichnung, Index mit den Stammdaten abgleichen (Index nur nach Rückfrage)
      const kopf = qs ? await kopfInStammdaten(hoco, w.kopf) : w.kopf;
      const aqlNiveau = { aql: aqlZahl(w.aql), niveau: niveauNorm(w.niveau) };
      const felder = qs ? { zeilen: w.zeilen, kopf, ...aqlNiveau } : { arten: w.arten, ...aqlNiveau };
      await stammSpeichern(hoco, felder);
      alt.meldung("Prüfung gespeichert", "gut");
      setSt({ ...st, ...felder, aus: "stamm" });
      setW({ ...w, ...(qs ? { kopf } : {}), aql: felder.aql ?? "", niveau: felder.niveau || "" });
      return true;
    } catch (f) { alt.meldung(fehltTabelle(f) ? "sql/pruef-stamm.sql fehlt noch." : alt.fehlertext(f), "fehler"); return false; }
    finally { setLaeuft(false); }
  };

  const lehren = lehrenAus({ zeilen: w.zeilen });

  // Keine Zwischenseite „Prüfmasse“ mehr (seit 1.1022.0, Patrick 2. Dezember 2026:
  // „meiner meinung nach sollte es diese ansicht gar nicht geben“): QS zeigt gleich
  // das bearbeitbare Masse-Blatt. AQL, Prüfniveau, der Excel-Hinweis und die
  // benötigten Lehren stehen oben im Blatt; Schliessen führt zurück (zurueck).
  // AQL und Prüfniveau seit 1.1029.0 nicht mehr im Blatt (Patrick 2. Dezember 2026:
  // „steht da was wegen aql, soll weg, das kommt dan später“). Die Werte bleiben in
  // den Stammdaten und werden beim Speichern unverändert mitgegeben.
  const zusatz = (
    <div className="pst-blattzusatz" data-pstzusatz="">
      {st.aus === "excel" ? <p className="hinweis">Diese Masse kommen aus einem früher abgelegten Excel. Bitte prüfen und speichern, danach gilt nur noch, was hier steht.</p> : null}
      {lehren.lehren.length ? <p className="klein" data-pstlehren="">Benötigte Lehren: {lehren.lehren.map((l) => l.name + " " + l.mass).join(" · ")}</p> : null}
    </div>
  );
  return (
    <section className="pst" id="pst">
      {createPortal(<MasseBlatt w={w} hoco={hoco} schreibt={schreibt} kopfSetzen={(k, x) => setW((y) => ({ ...y, kopf: { ...y.kopf, [k]: x } }))} zeileSetzen={zeileSetzen} zeileWeg={zeileWeg} zeilenLeeren={zeilenLeeren} zeilenWeg={zeilenWeg} zeileDazu={zeileDazu}
        schieben={schieben} ordnen={ordnen} neuFokus={neuFokus} geaendert={geaendert} laeuft={laeuft} speichern={speichern} standSetzen={setW}
        extra={<ZeichnungKnopf hoco={hoco} />} zusatz={zusatz} zuText="Die Änderungen gehen verloren, wenn du jetzt schliesst." zu={() => (zurueck ? zurueck() : null)} />, document.body)}
    </section>
  );
}

// ---------- Masse-Blatt: A4 hochkant wie das Prüfprotokoll, eine Zeile je Mass ----------
// Wunsch Patrick 24. November 2026: „wie ein A4 aufgehen … nicht per Tabelle
// direkt … automatisch auf einer weiteren Seite, wenn es mehr sind … Abschnitte“.
// Seiten nach Anzahl Zeilen: Seite 1 hat den Briefkopf und weniger Platz.
const JE_SEITE_1 = 20, JE_SEITE = 28;
function seitenTeilen(zeilen) {
  const s = [[]];
  zeilen.forEach((z, i) => {
    const max = s.length === 1 ? JE_SEITE_1 : JE_SEITE;
    // Abschnitt nicht allein unten auf einer Seite stehen lassen
    const voll = s[s.length - 1].length >= max || (z.abschnitt && s[s.length - 1].length >= max - 1);
    if (voll) s.push([]);
    s[s.length - 1].push({ z, i });
  });
  return s;
}

// Markierte Zeilen (ids) als Block vor die Zeile „vor“ setzen, ohne „vor“ ans Ende
// (seit 1.1013.0, Zeilen am Nummernfeld ziehen). Reihenfolge im Block bleibt.
export function zeilenOrdnen(zeilen, ids, vor) {
  const block = zeilen.filter((z) => ids.has(z.id));
  if (!block.length || ids.has(vor)) return zeilen;
  const rest = zeilen.filter((z) => !ids.has(z.id));
  const i = vor == null ? rest.length : rest.findIndex((z) => z.id === vor);
  if (i < 0) return zeilen;
  rest.splice(i, 0, ...block);
  return rest;
}

// Die eigentlichen Arten der Form- und Lagetoleranzen (Geradheit bis Gesamtlauf), ohne
// Zusätze wie Ⓜ, ° oder ⌀: nur diese ersetzen einander beim Typ ändern
const ARTEN_GDT = new Set(FORM_LAGE.slice(0, FORM_LAGE.findIndex(([z]) => z === "Ⓜ")).map(([z]) => z));
const ARTEN_RE = new RegExp("[" + [...ARTEN_GDT].join("").replace(/[\]\\^-]/g, "\\$&") + "]");

// Auch für die Vorlage in QS → Prüfberichte gebraucht (seit 1.872.0), dort
// mit eigenem Titel und Knopf Drucken (titel, weiterText, label, extra, zuText).
export function MasseBlatt({ w, hoco, schreibt: darf, kopfSetzen, zeileSetzen, zeileWeg, zeilenLeeren, zeilenWeg, zeileDazu, schieben, ordnen, neuFokus, geaendert, laeuft, speichern, zu, titel, weiterText, label, extra, zuText, standSetzen, zusatz }) {
  const huelle = useRef(null);
  // Strg + Z nimmt im Masse-Blatt jeden Schritt zurück (Abschnitt dazu,
  // Zeile gelöscht, verschoben …), solange nicht gespeichert (seit 1.967.5,
  // Patrick 29. November 2026: „aus Versehen einen Abschnitt hinzugefügt,
  // kann es per Strg + Z nicht rückgängig machen“).
  useEntwurfZurueck(w, (s) => standSetzen(s), !!(darf && standSetzen && w), (t) => alt.meldung && alt.meldung(t));
  // Vorschau (seit 1.943.0, Wunsch Patrick 27. November 2026): zeigt das Blatt ohne
  // Bearbeiten-Knöpfe, so wie das Prüfprotokoll später aussieht
  const [vorschau, setVorschau] = useState(false);
  const schreibt = darf && !vorschau;
  // Zeilen markieren wie in Excel (seit 1.786.0, Wunsch Patrick 24. November
  // 2026: „ganze Bereiche markieren, zum Beispiel leeren“): Zeilenkopf links
  // antippen, ziehen oder mit Shift erweitern, Strg einzeln dazu
  const [mark, setMark] = useState(() => new Set());
  const anker = useRef(null);
  const zieht = useRef(false);
  const idx = (id) => w.zeilen.findIndex((z) => z.id === id);
  const bereich = (a, b) => {
    const [i, j] = [idx(a), idx(b)].sort((x, y) => x - y);
    return new Set(w.zeilen.slice(i, j + 1).map((z) => z.id));
  };
  // Ganze Zeilen ziehen (seit 1.1013.0, Patrick 2. Dezember 2026: „es fehlt die
  // Option, eine ganze Zeile zu packen und zu verschieben“). Seit 1.1023.0 mit
  // einem Griff links an jeder Zeile (Patrick: „so einen Klotz links, man greift
  // es und zieht es, soll auch wirklich mitkommen, dass man sieht, in welche
  // Lücke es geht“): Während des Ziehens steht die Zeile schon an der neuen
  // Stelle, die anderen rücken zur Seite. Ist die Zeile markiert, kommen alle
  // markierten mit. Die Pfeile ↑ ↓ oben sind dafür weg.
  const packt = useRef(null);
  const [zug, setZug] = useState(null); // { ids, vor } während des Ziehens
  const griffDown = (id) => (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!ordnen) return;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const ids = mark.has(id) ? new Set([...mark].filter((m) => idx(m) >= 0)) : new Set([id]);
    if (!mark.has(id)) { setMark(new Set([id])); anker.current = id; }
    const rest = w.zeilen.filter((z) => !ids.has(z.id));
    const erste = w.zeilen.findIndex((z) => ids.has(z.id));
    const vor = (w.zeilen.slice(erste).find((z) => !ids.has(z.id)) || {}).id ?? null;
    packt.current = { ids, rest, vor, start: vor, y: e.clientY, los: false };
  };
  const kopfDown = (id) => (e) => {
    e.preventDefault();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (e.shiftKey && anker.current && idx(anker.current) >= 0) setMark(bereich(anker.current, id));
    else if (e.ctrlKey || e.metaKey) { setMark((m) => { const n = new Set(m); n.has(id) ? n.delete(id) : n.add(id); return n; }); anker.current = id; }
    else { anker.current = id; setMark(new Set([id])); }
    zieht.current = true;
  };
  useEffect(() => {
    const bewegt = (e) => {
      const p = packt.current;
      if (p) {
        if (!p.los && Math.abs(e.clientY - p.y) < 4) return;
        if (!p.los) { p.los = true; document.body.classList.add("pst-zieht"); setZug({ ids: p.ids, vor: p.vor }); }
        const tr = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-pstblatt] tr[data-pstzeile]");
        if (!tr) return;
        const zid = tr.getAttribute("data-pstzeile");
        if (p.ids.has(zid)) return; // über der gezogenen Zeile selbst: bleibt
        const r = tr.getBoundingClientRect();
        const k = p.rest.findIndex((z) => z.id === zid);
        if (k < 0) return;
        const vor = e.clientY < r.top + r.height / 2 ? zid : (p.rest[k + 1] || {}).id ?? null;
        if (vor !== p.vor) { p.vor = vor; setZug({ ids: p.ids, vor }); }
        return;
      }
      if (!zieht.current || !anker.current) return;
      const tr = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("tr[data-pstzeile]");
      if (tr) setMark(bereich(anker.current, tr.getAttribute("data-pstzeile")));
    };
    const los = () => {
      zieht.current = false;
      const p = packt.current; packt.current = null;
      if (!p) return;
      document.body.classList.remove("pst-zieht");
      setZug(null);
      if (p.los && p.vor !== p.start) ordnen(p.ids, p.vor);
    };
    window.addEventListener("pointermove", bewegt); window.addEventListener("pointerup", los);
    return () => { window.removeEventListener("pointermove", bewegt); window.removeEventListener("pointerup", los); };
  });
  // Nur ein Fenster, das über dem Blatt liegt (später angehängt), zählt;
  // das Fenster der Stammdaten darunter ist auch eine .dialog-huelle, sonst
  // schloss Escape statt des Blatts gleich die ganzen Stammdaten.
  const dialogDarueber = () => [...document.querySelectorAll(".dialog-huelle")].some((d) =>
    huelle.current && !d.contains(huelle.current) && (huelle.current.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING));
  const markiert = [...mark].filter((id) => idx(id) >= 0);
  const zugKlasse = (id) => (zug && zug.ids.has(id) ? " pst-gepackt" : "");
  const leeren = () => { if (markiert.length) zeilenLeeren(new Set(markiert)); };
  const loeschen = async () => {
    if (!markiert.length) return;
    const ok = await alt.nachfragen({ titel: "Zeilen löschen", text: markiert.length + (markiert.length === 1 ? " Zeile löschen?" : " Zeilen löschen?"), bestaetigen: "Löschen" });
    if (!ok) return;
    zeilenWeg(new Set(markiert)); setMark(new Set());
  };
  useEffect(() => {
    const t = (e) => {
      if (!markiert.length || dialogDarueber()) return;
      const imFeld = e.target && e.target.closest && e.target.closest("input, textarea, select, [contenteditable]");
      if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); setMark(new Set()); return; }
      if (imFeld || !schreibt) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); leeren(); }
    };
    window.addEventListener("keydown", t, true);
    return () => window.removeEventListener("keydown", t, true);
  });
  // Kein Knopf Speichern mehr: Schliessen speichert (seit 1.1029.0, Patrick
  // 3. Dezember 2026: „aufheben button weg und so das man wegklickt es aufhebt“).
  // Klappt das Speichern nicht (Fehler, Rückfrage abgebrochen), bleibt das Blatt offen.
  const zuFragen = async () => {
    if (laeuft) return;
    if (geaendert && darf) {
      const ok = await speichern();
      if (ok === false) return;
    }
    zu();
  };
  useEffect(() => {
    const t = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || dialogDarueber()) return;
      e.preventDefault(); e.stopImmediatePropagation();
      // Erst die Markierung aufheben, erst das nächste Escape schliesst
      if (markiert.length) { setMark(new Set()); return; }
      zuFragen();
    };
    window.addEventListener("keydown", t, true);
    return () => window.removeEventListener("keydown", t, true);
  });
  useEffect(() => {
    if (!neuFokus.current || !huelle.current) return;
    const el = huelle.current.querySelector('[data-pstfokus="' + neuFokus.current + '"]');
    neuFokus.current = null;
    if (el) { el.focus(); if (el.value === "Neuer Abschnitt") el.select(); el.scrollIntoView({ block: "nearest" }); }
  });
  // Zeichen und Form- und Lagetoleranzen ins zuletzt angetippte Feld Soll
  // (seit 1.867.0, Wunsch Patrick 26. November 2026: „die form und lage
  // toleranzen … als symbol einfügbar“)
  const sollFeld = useRef(null);
  // Typ eines Masses ändern (seit 1.1102.0, Patrick 7. Dezember 2026: „man soll den
  // typ auch ändern können, also anklicken und typ links anklicken, ohne dropdown
  // sondern eine auflistung“): Die Form- und Lagetoleranzen stehen links offen als
  // Liste. Steht im Soll schon eine (z. B. ○), ersetzt ein Tipp sie durch die neue,
  // sonst kommt sie an die Stelle des Zeigers. Sind Zeilen markiert (Nummer links),
  // gilt es für alle markierten Masse.
  const zeichenEinsetzen = (zeichen) => {
    const art = ARTEN_GDT.has(zeichen);
    const marks = markiert.filter((id) => { const z = w.zeilen[idx(id)]; return z && !("abschnitt" in z); });
    const el = sollFeld.current;
    const feldDa = el && el.isConnected && !el.disabled;
    if (!feldDa || (marks.length && !marks.includes(el.getAttribute("data-pstfokus")))) {
      if (!marks.length) { alt.meldung("Zuerst ins Feld Soll tippen oder Zeilen markieren.", "warn"); return; }
      for (const id of marks) {
        const z = w.zeilen[idx(id)];
        const alt0 = String(z.soll || "");
        zeileSetzen(id, "soll", art && ARTEN_RE.test(alt0) ? alt0.replace(ARTEN_RE, zeichen) : zeichen + (alt0 ? " " + alt0 : ""));
      }
      return;
    }
    const id = el.getAttribute("data-pstfokus");
    if (art && ARTEN_RE.test(el.value)) {
      const pos = el.value.search(ARTEN_RE);
      zeileSetzen(id, "soll", el.value.replace(ARTEN_RE, zeichen));
      requestAnimationFrame(() => { try { el.focus(); el.setSelectionRange(pos + 1, pos + 1); } catch (_) { /* egal */ } });
      return;
    }
    const a = el.selectionStart ?? el.value.length, b = el.selectionEnd ?? a;
    const neu = el.value.slice(0, a) + zeichen + el.value.slice(b);
    zeileSetzen(id, "soll", neu);
    requestAnimationFrame(() => { try { el.focus(); el.setSelectionRange(a + zeichen.length, a + zeichen.length); } catch (_) { /* egal */ } });
  };
  // Mass ↔ Abschnitt (seit 1.1102.0, Patrick: „prüfmasse (angeblich prüfmasse) zu
  // abschnitt wechseln, wie Schnitt … oder Ansicht …“): gilt für die markierten
  // Zeilen, sonst für die Zeile, in der man zuletzt getippt hat.
  const [aktiv, setAktiv] = useState(null);
  const typMerk = useRef(new Map());
  const ziel = markiert.length ? markiert : aktiv && idx(aktiv) >= 0 ? [aktiv] : [];
  const zielTyp = ziel.length && ziel.every((id) => "abschnitt" in w.zeilen[idx(id)]) ? "abschnitt"
    : ziel.length && ziel.every((id) => !("abschnitt" in w.zeilen[idx(id)])) ? "mass" : null;
  const typSetzen = (typ) => {
    if (!ziel.length) { alt.meldung("Zuerst eine Zeile antippen oder markieren.", "warn"); return; }
    if (!standSetzen) return;
    const ids = new Set(ziel);
    standSetzen((x) => ({ ...x, zeilen: zeilenTyp(x.zeilen, ids, typ, typMerk.current) }));
  };
  const vermutet = w.zeilen.filter((z) => !("abschnitt" in z) && !z.pm && !bildVon(z) && wieAbschnitt(z.soll));
  const vermuteteUmwandeln = () => {
    const ids = new Set(vermutet.map((z) => z.id));
    standSetzen((x) => ({ ...x, zeilen: zeilenTyp(x.zeilen, ids, "abschnitt", typMerk.current) }));
  };
  // Lehren, die nur als Text dastehen, beim Öffnen gleich mit dem passenden Mittel der
  // Verwaltung verbinden (seit 1.939.0); was nicht passt, bleibt zum Wählen von Hand
  useEffect(() => {
    if (!schreibt) return;
    let weg = false;
    pmAutomatisch(w.zeilen, hoco).then((l) => {
      if (weg || !l.length) return;
      for (const { id, felder } of l) for (const [k, v] of Object.entries(felder)) zeileSetzen(id, k, v);
      alt.meldung(l.length + " Prüfmittel automatisch aus der Verwaltung gewählt. Bitte prüfen und speichern.", "gut");
    }, () => {});
    return () => { weg = true; };
  }, []);
  // Prüfmittel/Hinweis über ein kleines Fenster wählen (seit 1.897.0)
  const pmFenster = async (z) => {
    if (!schreibt) return;
    const r = await pmWaehlen(z, hoco);
    if (r) for (const [k, v] of Object.entries(r)) zeileSetzen(z.id, k, v);
  };
  // Bild je Mass: aus dem Excel gelesen, hochgeladen oder mit Strg + V
  const [laedt, setLaedt] = useState(null);
  const bildSetzen = async (id, datei) => {
    if (!datei || !/^image\//.test(datei.type || "")) { alt.meldung("Nur Bilder gehen hier.", "warn"); return; }
    setLaedt(id);
    try {
      const url = await massBildHochladen(hoco, datei);
      zeileSetzen(id, "_bild", null); zeileSetzen(id, "_bildUrl", null); zeileSetzen(id, "bild", url);
    } catch (f) { alt.meldung("Bild liess sich nicht hochladen: " + ((f && f.message) || f), "fehler"); }
    setLaedt(null);
  };
  const bildWeg = (id) => { zeileSetzen(id, "bild", ""); zeileSetzen(id, "_bild", null); zeileSetzen(id, "_bildUrl", null); };
  const bildWaehlen = (id) => {
    const inp = document.createElement("input");
    inp.type = "file"; inp.accept = "image/*";
    inp.onchange = () => bildSetzen(id, inp.files && inp.files[0]);
    inp.click();
  };
  const einfuegen = (id) => (e) => {
    const f = [...((e.clipboardData && e.clipboardData.files) || [])].find((x) => /^image\//.test(x.type));
    if (!f) return;
    e.preventDefault();
    bildSetzen(id, f);
  };
  const seiten = seitenTeilen(zug ? zeilenOrdnen(w.zeilen, zug.ids, zug.vor) : w.zeilen);
  const v = w.kopf || {};
  const enter = (i) => (e) => { if (e.key === "Enter") { e.preventDefault(); zeileDazu(false, i + 1); } };
  return (
    <div className={"pst-blattfenster" + (vorschau ? " pst-vorschau" : "")} ref={huelle} data-pstblatt="">
      {/* Obere Leiste wie beim Einrichtblatt (seit 1.943.0, Patrick 27. November 2026:
          „oben die weisse Bar anpassen … ähnlich wie bei EB“): dunkel, Titel links,
          Knöpfe rechts */}
      <div className="pst-blattleiste betrachter__kopf">
        <span className="betrachter__titel">{label || "Prüfprotokoll-Vorlage " + hoco}
          <span className="pst-leiste-info">{w.zeilen.filter((z) => !z.abschnitt).length} Masse · {seiten.length} {seiten.length === 1 ? "Seite" : "Seiten"}{vorschau ? " · Vorschau" : ""}</span></span>
        <div className="betrachter__knoepfe pst-leiste-knoepfe">
          {darf ? <button type="button" className={"knopf knopf--klein" + (vorschau ? " pst-vorschau-an" : "")} id="pst-vorschau"
            title={vorschau ? "Zurück zum Bearbeiten" : "So sieht das Prüfprotokoll aus"} onClick={() => { setMark(new Set()); setVorschau((x) => !x); }}>
            {vorschau ? "✎ Bearbeiten" : "👁 Vorschau"}</button> : null}
          {extra || null}
          {darf ? <>
            {geaendert ? <span className="pst-leiste-hinweis">Wird beim Schliessen gespeichert</span> : null}
          </> : null}
          <button type="button" className="knopf knopf--klein" id="pst-blatt-zu" onClick={zuFragen}>Schliessen</button>
        </div>
      </div>
      {/* Seit 1.938.0 sieht die Vorlage aus wie das Prüfprotokoll beim Ausfüllen, nur
          bearbeitbar (Patrick 27. November 2026: „die Vorlage zum Bearbeiten soll genau
          gleich anzeigen wie wenn man es ausfüllt“). Teil 1–5, FA, Maschine, Entscheid usw.
          stehen grau da, ausgefüllt werden sie erst im Protokoll. */}
      {/* Werkzeuge und Hinweise links neben dem Blatt statt oben im Blatt (seit 1.1029.0,
          Patrick 3. Dezember 2026: „du hast ja links und rechts eine Menge Platz neben
          dem Blatt … nicht zu viele Sachen duplizieren, so einfach wie möglich“).
          Rechts bleibt frei für die Knöpfe je Zeile; oben nur Titel, Vorschau,
          Prüfmasse OK und Schliessen. Auf schmalen Bildschirmen als Streifen oben. */}
      <div className="pst-rumpf">
      {(schreibt || (zusatz && !vorschau)) ? (
        <aside className="pst-seitenleiste" data-pstseitenleiste="">
          {schreibt ? <div className="pst-seitenleiste__gruppe">
              <span className="pst-zeichen" data-pstzeichen="">
                {["Ø", "±"].map((z) => <button key={z} type="button" className="knopf knopf--klein" data-pstzeichen-knopf={z}
                  title={z + " einfügen"} onMouseDown={(e) => e.preventDefault()} onClick={() => zeichenEinsetzen(z)}>{z}</button>)}
              </span>
              {standSetzen ? <div className="pst-typ" data-psttyp="">
                <small>Typ der Zeile{ziel.length > 1 ? " (" + ziel.length + " markiert)" : ""}</small>
                <div className="pst-typ__knoepfe">
                  {[["mass", "Mass"], ["abschnitt", "Abschnitt"]].map(([k, t]) => <button key={k} type="button" data-psttyp-knopf={k}
                    className={"knopf knopf--klein" + (zielTyp === k ? " pst-typ--an" : "")} disabled={!ziel.length}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => typSetzen(k)}>{t}</button>)}
                </div>
              </div> : null}
              {standSetzen && vermutet.length ? <button type="button" className="knopf knopf--klein pst-vermutet" data-pstvermutet=""
                title={vermutet.map((z) => z.soll).join(", ")} onClick={vermuteteUmwandeln}>
                {vermutet.length === 1 ? "„" + vermutet[0].soll + "“ ist wohl ein Abschnitt: umwandeln" : vermutet.length + " Zeilen wie „" + vermutet[0].soll + "“ sind wohl Abschnitte: umwandeln"}</button> : null}
              <div className="pst-formlage" data-pstformlage="">
                <small>Form und Lage (antippen = einsetzen bzw. ersetzen)</small>
                <div className="pst-formlage__liste">
                  {FORM_LAGE.map(([z, titel]) => <button key={z} type="button" title={titel} aria-label={titel} data-formlage-knopf={z}
                    onMouseDown={(e) => e.preventDefault()} onClick={() => zeichenEinsetzen(z)}><span className="gdt">{z}</span></button>)}
                </div>
              </div>
              <button type="button" className="knopf knopf--klein" id="pst-mass-neu" onClick={() => zeileDazu(false)}>+ Mass</button>
              <button type="button" className="knopf knopf--klein" id="pst-abschnitt-neu" onClick={() => zeileDazu(true)}>+ Abschnitt</button>
              {markiert.length ? <span className="pst-markleiste" data-pstmarkleiste="">
                <b>{markiert.length} {markiert.length === 1 ? "Zeile" : "Zeilen"} markiert</b>
                <button type="button" className="knopf knopf--klein" data-pstabschnittdavor="" title="Abschnitt vor der markierten Zeile einfügen"
                  onClick={() => { const i = Math.min(...markiert.map(idx)); setMark(new Set()); zeileDazu(true, i); }}>§ davor</button>
                <button type="button" className="knopf knopf--klein" id="pst-mark-leeren" onClick={leeren}>Leeren</button>
                <button type="button" className="knopf knopf--klein" id="pst-mark-weg" onClick={loeschen}>Löschen</button>
                <button type="button" className="knopf knopf--klein" onClick={() => setMark(new Set())}>Aufheben</button>
              </span> : null}
          </div> : null}
          {zusatz && !vorschau ? zusatz : null}
        </aside>
      ) : null}
      <div className="pst-seiten">
        {seiten.map((seite, n) => (
          <div className="pb-blatt pst-a4 hell-bleibt" key={n} data-pstseite={n + 1}>
            {n === 0 ? <>
              <div className="rkpdf pb-briefkopf" dangerouslySetInnerHTML={{ __html: "<style>" + STIL + "</style>" + briefkopf() }} />
              <h2 className="pb-blatt__titel">Prüfprotokoll</h2>
              <div className="pb-kopf pst-kopfraster">
                <div><small>HOCO Nr.</small><b>{hoco}</b></div>
                {KOPF.map(([k, t]) => <div key={k}><small>{t}</small>{kopfSetzen && schreibt
                  ? <input className="pst-kopffeld" data-pstkopffeld={k} value={v[k] || ""} placeholder="–" onChange={(e) => kopfSetzen(k, e.target.value)} />
                  : <b>{v[k] || "–"}</b>}</div>)}
                <div className="pst-grau"><small>Material</small><b>vom Auftrag</b></div>
                <div className="pst-grau"><small>Bestellte Menge</small><b>vom Auftrag</b></div>
              </div>
              <div className="pb-felder pst-grau"><label>FA Nr.<input disabled /></label><label className="pb-felder__rechts">Maschine<select disabled><option>vom Auftrag</option></select></label></div>
            </> : <p className="klein pst-a4-weiter">{weiterText || "Prüfprotokoll " + hoco + " · Fortsetzung"}</p>}
            <table className="pb-tabelle pst-a4-tabelle pst-wie-protokoll">
              <thead><tr>{schreibt ? <th className="pst-c-kopf" title="Zeilen markieren: Nummer antippen, ziehen, Shift oder Strg. Am Griff packen verschiebt die Zeile." /> : null}<th className="pst-c-nr">Nr.</th><th className="pst-c-soll">Soll</th>
                {[1, 2, 3, 4, 5].map((t) => <th key={t} className="pst-c-teil">Teil {t}</th>)}
                <th>Prüfmittel/Hinweis</th>{vorschau ? null : <><th className="pst-c-ll" title="Kommt auf die Langläufer-Liste">LL</th><th className="pst-c-ll pst-c-aql" title="Wird bei der AQL-Prüfung gemessen (ohne Häkchen: alle Masse)">AQL</th></>}</tr></thead>
              <tbody>
                {seite.map(({ z, i }) => "abschnitt" in z ? (
                  <tr key={z.id} className={"pst-abschnitt pb-abschnitt" + (mark.has(z.id) ? " pst-markiert" : "") + (aktiv === z.id && schreibt ? " pst-aktiv" : "") + zugKlasse(z.id)} data-pstzeile={z.id} onFocus={() => setAktiv(z.id)}>
                    {schreibt ? <td className="pst-c-kopf" data-pstkopf={z.id} onPointerDown={kopfDown(z.id)}>{ordnen ? <span className="pst-griff" data-pstgriff={z.id} title="Packen und ziehen zum Verschieben" onPointerDown={griffDown(z.id)} /> : null}<span className="pst-kopfnr">{i + 1}</span></td> : null}
                    <td colSpan={vorschau ? 8 : 10}><input data-pstfokus={z.id} value={z.abschnitt} placeholder="Name des Abschnitts, z.B. Aussendurchmesser" disabled={!schreibt}
                      onChange={(e) => zeileSetzen(z.id, "abschnitt", e.target.value)} onKeyDown={enter(i)} /></td>
                  </tr>
                ) : (
                  <tr key={z.id} className={(mark.has(z.id) ? "pst-markiert" : "") + (aktiv === z.id && schreibt ? " pst-aktiv" : "") + zugKlasse(z.id)} data-pstzeile={z.id} onFocus={() => setAktiv(z.id)}>
                    {schreibt ? <td className="pst-c-kopf" data-pstkopf={z.id} onPointerDown={kopfDown(z.id)}>{ordnen ? <span className="pst-griff" data-pstgriff={z.id} title="Packen und ziehen zum Verschieben" onPointerDown={griffDown(z.id)} /> : null}<span className="pst-kopfnr">{i + 1}</span></td> : null}
                    <td className="pst-c-nr"><input value={z.nr || ""} disabled={!schreibt} onChange={(e) => zeileSetzen(z.id, "nr", e.target.value)} /></td>
                    <td className="pst-c-soll"><div className="pst-sollzelle">
                      {bildVon(z) ? <img className="pst-massbild" src={bildVon(z)} alt="Mass" data-pstbild={z.id}
                        onClick={() => alt.betrachter && alt.betrachter(bildVon(z), "Mass " + (z.nr || ""), false)} /> : null}
                      <input data-pstfokus={z.id} className="pst-soll" value={z.soll || ""} disabled={!schreibt} placeholder={bildVon(z) ? "Soll (frei)" : "z.B. Ø 6.00 ±0.02"}
                        onFocus={(e) => { sollFeld.current = e.target; }}
                        onChange={(e) => zeileSetzen(z.id, "soll", e.target.value)} />
                      {schreibt && bildVon(z) ? (laedt === z.id ? <span className="klein">…</span>
                        : <button type="button" className="pst-bildknopf" title="Bild entfernen" data-pstbildweg={z.id} onClick={() => bildWeg(z.id)}>✕</button>) : null}
                    </div>
                    {vorschau || (!String(z.soll || "").trim() && z.tol_min == null && z.tol_max == null) ? null : (() => { const t = toleranz(z.soll);
                      // Min und Max klein unter dem Soll, wie gerechnet; was man ändert, gilt (tolVon)
                      const feld = (k, auto) => <input className="pst-tol" data-psttol={z.id + ":" + k} inputMode="decimal" disabled={!schreibt}
                        value={z["tol_" + k] !== undefined && z["tol_" + k] !== null ? z["tol_" + k] : auto === null || auto === undefined ? "" : String(auto)}
                        placeholder={k === "min" ? "Min" : "Max"} title={k === "min" ? "Kleinstes Mass" : "Grösstes Mass"}
                        onChange={(e) => zeileSetzen(z.id, "tol_" + k, e.target.value)} />;
                      return <span className="pst-tolfelder" title="Toleranz: kleinstes und grösstes Mass">{feld("min", t ? t.min : null)}<span>–</span>{feld("max", t ? t.max : null)}</span>; })()}
                    </td>
                    {[0, 1, 2, 3, 4].map((t) => <td key={t} className="pst-c-teil"><span className="pst-teilfeld" /></td>)}
                    <td><input className="pst-pm" data-pstpm={z.id} readOnly value={pmAnzeige(z)} disabled={!schreibt} placeholder={schreibt ? "wählen …" : ""}
                      title="Antippen: Prüfmittel, Prüfstifte oder Hinweis wählen"
                      onClick={() => pmFenster(z)} onKeyDown={(e) => { if (e.key === " " || e.key === "F2") { e.preventDefault(); pmFenster(z); } else enter(i)(e); }} /></td>
                    {/* Vorschau wirklich wie das Protokoll (1.1013.0, Patrick: „Max und Min
                        sieht man dort ja gar nicht“): ohne Min/Max, LL und AQL */}
                    {vorschau ? null : <><td className="pst-c-ll"><input type="checkbox" checked={!!z.ll} disabled={!schreibt} onChange={() => zeileSetzen(z.id, "ll", !z.ll)} /></td>
                    <td className="pst-c-ll pst-c-aql"><input type="checkbox" data-pstaql={z.id} checked={!!z.aql} disabled={!schreibt} onChange={() => zeileSetzen(z.id, "aql", !z.aql)} />
                      {/* Rechts neben dem Blatt: abhaken (i.O./n.i.O.) oder Zahl messen (seit 1.1102.0,
                          Patrick 7. Dezember 2026: „bei Vorlage entscheiden, ob das Messmasse sind oder
                          welche man mit OK oder NIO macht … eine leere Box zum Abhaken und 123“) */}
                      <span className="pst-art" data-pstmessart={z.id} title="Im Protokoll: abhaken (i.O./n.i.O.) oder Zahl eintragen">
                        <button type="button" className={z.art === "io" ? "an" : ""} data-pstmessart-knopf="io" disabled={!schreibt} title="Abhaken: i.O. / n.i.O."
                          onMouseDown={(e) => e.preventDefault()} onClick={() => zeileSetzen(z.id, "art", "io")}>☐</button>
                        <button type="button" className={z.art !== "io" ? "an" : ""} data-pstmessart-knopf="zahl" disabled={!schreibt} title="Zahl messen"
                          onMouseDown={(e) => e.preventDefault()} onClick={() => zeileSetzen(z.id, "art", "zahl")}>123</button>
                      </span></td></>}
                  </tr>
                ))}
              </tbody>
            </table>
            {!w.zeilen.length ? <p className="hinweis">Noch keine Masse. Mit „+ Mass“ beginnen, Prüfmittel/Hinweis antippen zum Wählen, Enter dort gibt die nächste Zeile.</p> : null}
            {n === seiten.length - 1 ? <div className="pst-grau pst-fuss-vorschau">
              <div className="pb-entscheid"><b>Prüf-Entscheid</b>{["Freigabe", "Nacharbeit / Sortieren", "Neuanfertigung"].map((x) => <label key={x} className="pb-wahl"><input type="radio" disabled /> {x}</label>)}</div>
              <label className="pst-fuss-feld">Bemerkung<textarea disabled rows={2} /></label>
              <div className="pst-fuss-zeile"><label>Datum<input disabled /></label><label>Visum<input disabled /></label></div>
            </div> : null}
            <p className="pst-a4-fuss klein">Seite {n + 1} von {seiten.length}</p>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
