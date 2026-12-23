// =================================================================
//  PAD MODE: PLANER (seit 1.507.0, Wunsch Patrick 12. November 2026:
//  „Dashboard für Planer im Pad Mode, aktuelle wichtige Sachen, Todos wie
//  Probleme (auch eigene Sachen verfassen), Materialbestellungen für die
//  nächsten Aufträge zeigen und nach Lieferant sortieren“). Kachel
//  „Planer“ auf dem Startbild des Pads, nur Admins, nie Externe.
//
//  Links Todo: gemeldete Probleme, fehlendes Material bald, laufend ohne
//  WBG (alles von selbst) und eigene Todos (Tabelle planer_todos). Keine
//  QS-Meldungen (seit 1.529.0, Patrick: „das nervt“), erledigte eigene
//  Todos stehen im Fenster „Abgeschlossen“ neben dem Todo-Titel. Rechts das Material der nächsten Aufträge,
//  nach Lieferant gebündelt (Rechnung in src/daten/planer.js).
// =================================================================
import { istKombi, kombiPlanwand } from "../planwand/kombiTab.js";
import { useEffect, useRef, useState } from "react";
import { passtWoerter } from "../teile/Suchfeld.jsx";
import { alt } from "../bruecke.jsx";
import { padZurueck } from "./Pad.jsx";
import { istPlanerTab, planerEingebettet, planerTabVerlassen, planerSichtbar, planerTabOeffnen, TODOS_FUER_ALLE } from "./planerTab.js";
import { fensterOeffnen } from "../teile/Fenster.jsx";
import { planwandFensterOeffnen } from "./PlanwandFenster.jsx";
import { problemArchivOeffnen, problemArchivSichtbar } from "../planwand/ProblemArchiv.jsx";
import { planerLaden, zuBestellen, wahlSetzen, regelnLaden, regelnSpeichern, lieferbarText, lieferterminIso, lieferantLogoDaten, todoNeu, todoHaken, todoAendern, todoLoeschen, meldungQuittieren, meldungWiederOffen } from "../daten/planer.js";
import { materialAbhoeren } from "../daten/material.js";
import MaterialLieferanten from "../einstellungen/MaterialLieferanten.jsx";
import { Logo } from "../seiten/bestellungen/teile.jsx";

export { planerSichtbar };

// Seit 1.646.0 2, 4 oder 6 Wochen und immer alles, ohne „Nur zu bestellen“ und
// „Auch Vorhandenes“ (Wunsch Patrick 19. November 2026: „mach 2 Wochen, 4, dann 6 …
// einfach alles immer anzeigen“)
const einst = () => {
  const p = alt.pad;
  if (!p.planer) p.planer = { tage: 10, ansicht: "lieferant" };
  // Seit 1.1324.0 Wochen mit Schieber 1 bis 12 (Patrick 23. Dezember 2026: „wochen
  // einstellen mit schieber“); tage = Arbeitstage = Wochen × 5
  if (!(p.planer.tage >= 5 && p.planer.tage <= 60 && p.planer.tage % 5 === 0)) p.planer.tage = 10;
  // ERP-Daten im Planer (Vorschau seit 1.1321.0): Vorgabe an
  if (p.planer.erp === undefined) p.planer.erp = true;
  return p.planer;
};

export async function planerSichtLaden() {
  return { art: "planer", ...(await planerLaden(einst().tage, einst().erp !== false)) };
}

// Den Reiter Planwand im Planer (1.511.0 bis 1.524.x) gibt es seit 1.525.0 nicht mehr (Wunsch
// Patrick 13. November 2026: „beim Dashboard braucht es den Reiter Planwand nicht mehr“); die
// Planwand hat ihren eigenen Vollbild-Tab. Escape geht weiter über den unsichtbaren Knopf mit
// data-padzurueck.
function Zurueck() {
  return <button hidden data-padzurueck="" onClick={verlassenFragen} />;
}

// Aus dem Planer nur nach Rückfrage (seit 1.517.0, Wunsch Patrick 13. November 2026: „wenn man
// aus dem Dashboard will, soll kurz kommen wirklich und dann Enter, nicht dass man aus Versehen
// rausfällt“). Enter bestätigt, weil der Knopf „Verlassen“ den Fokus hat; Escape bleibt drin.
let fragtGerade = false;
async function verlassenFragen() {
  if (fragtGerade) return;
  fragtGerade = true;
  try {
    const ja = await alt.nachfragen({ titel: "Planer wirklich verlassen?", text: "Enter schliesst den Planer, Escape bleibt hier.", bestaetigen: "Verlassen" });
    // Im eigenen Tab (seit 1.521.0) geht der Tab zu, sonst einen Schritt zurück
    if (ja) { if (istPlanerTab()) planerTabVerlassen(); else padZurueck(); }
  } finally { fragtGerade = false; }
}

// Der Planer ist hell, ausser im dunklen Modus (Wunsch Patrick
// 13. November 2026: „hell, nicht so bläulich wie das restliche Pad“)
function useHell() {
  useEffect(() => {
    document.body.classList.add("pl-hell");
    return () => document.body.classList.remove("pl-hell");
  }, []);
}

// Ändert jemand Länge, Form oder Typwerte, rechnet die Liste gleich neu
// (seit 1.654.0, Wunsch Patrick 19. November 2026: „live, ohne neu laden“)
function useMaterialNeu(fn) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    let warte = null;
    const weg = materialAbhoeren(() => { clearTimeout(warte); warte = setTimeout(() => ref.current(), 600); });
    return () => { clearTimeout(warte); weg(); };
  }, []);
}

const TAGE = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const tagText = (iso) => (iso ? TAGE[new Date(iso + "T12:00:00").getDay()] + " " + alt.kurzDatum(iso) : "");
const zahl = (n) => (alt.zahlText ? alt.zahlText(n) : String(n));
const STAND = {
  fehlt: ["fehlt", "rot"], offen: ["offen", "rot"], teil: ["fehlen noch", "orange"], bestellt: ["bestellt", "blau"], da: ["da", "gruen"],
};

export default function Planer({ d, neu, eingebettet = false }) {
  const e = einst();
  const um = (aendern) => { aendern(e); neu(); };
  useHell();
  useMaterialNeu(neu);
  return (
    <>
      {!eingebettet && <Zurueck />}
      <Dashboard d={d} e={e} um={um} neu={neu} />
    </>
  );
}

// Suche im Planer (seit 1.653.0, Wunsch Patrick 19. November 2026: „Suchfunktion
// einbauen, auch per Strg + F“): filtert Todos und Materialliste nach allen
// Wörtern (HOCO Nr., Material, Lieferant, Maschine, Text). Strg + F springt im
// Planer ins Feld statt in die Suche der Planwand, Escape leert es.
function useSucheTaste(ref, setSuche) {
  useEffect(() => {
    const taste = (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === "f") {
        if (document.querySelector(".dialog-huelle")) return;
        ev.preventDefault(); ev.stopPropagation();
        const f = ref.current; if (f) { f.focus(); f.select(); }
      }
      // Escape im Feld leert nur die Suche; vor dem Escape der App, das sonst
      // „Planer verlassen?“ fragt
      if (ev.key === "Escape" && ev.target === ref.current && ref.current.value) {
        ev.preventDefault(); ev.stopPropagation(); setSuche("");
      }
    };
    window.addEventListener("keydown", taste, true);
    return () => window.removeEventListener("keydown", taste, true);
  }, [ref, setSuche]);
}

function zeileFelder(z) {
  return [z.j.job_number, z.j.fa_nr, z.j.material_bez, z.j.material_menge, z.j.material_liefertermin, z.maschine, z.lieferant,
    z.quelle, STAND[z.stand] && STAND[z.stand][0], z.anMaschine ? "jetzt" : tagText(z.start)];
}

// Breite der Todo-Spalte mit Ziehen (seit 1.1324.0, Patrick 23. Dezember 2026:
// „todos breite einstellbar mit drücken und ziehen“), je Gerät gemerkt
const BREITE_SCHL = "hofer.planer.todoBreite";
function Dashboard({ d, e, um, neu }) {
  const plRef = useRef(null);
  const [breite, setBreite] = useState(() => { const n = Number(localStorage.getItem(BREITE_SCHL)); return n >= 200 ? n : null; });
  const breiteSetzen = (n) => { setBreite(n); try { if (n) localStorage.setItem(BREITE_SCHL, String(n)); else localStorage.removeItem(BREITE_SCHL); } catch (f) { /* egal */ } };
  const trennerZiehen = (ev) => {
    const pl = plRef.current;
    if (!pl) return;
    ev.preventDefault();
    const links = pl.getBoundingClientRect().left + 16;
    const max = pl.getBoundingClientRect().width - 420;
    const bewegen = (m) => breiteSetzen(Math.round(Math.max(200, Math.min(max, m.clientX - links - 7))));
    const los = () => { window.removeEventListener("pointermove", bewegen); window.removeEventListener("pointerup", los); document.body.classList.remove("pl-zieht"); };
    document.body.classList.add("pl-zieht");
    window.addEventListener("pointermove", bewegen);
    window.addEventListener("pointerup", los);
  };
  const [suche, setSuche] = useState("");
  const ref = useRef(null);
  useSucheTaste(ref, setSuche);
  return (
    <>
      <div className="pl-suche">
        <input ref={ref} id="pl-suche" type="search" value={suche} placeholder="Suchen: HOCO Nr., Material, Lieferant, Maschine … (Strg + F)"
          data-ohne-leiste="" onChange={(ev) => setSuche(ev.target.value)} />
        {suche && <button className="pl-knopf" id="pl-suche-weg" onClick={() => { setSuche(""); ref.current && ref.current.focus(); }}>✕ Leeren</button>}
      </div>
      <div className="pl" id="pad-planer" ref={plRef} style={breite ? { gridTemplateColumns: breite + "px 1fr" } : undefined}>
        <Todos d={d} neu={neu} suche={suche} />
        <section className="pl-karte pl-material">
          <span className="pl-trenner" id="pl-trenner" title="Ziehen: Todo breiter oder schmaler (Doppelklick: zurück)"
            onPointerDown={trennerZiehen} onDoubleClick={() => breiteSetzen(null)} />
          <div className="pl-kopf">
            <h2>Material für die nächsten Aufträge</h2>
            <button className="pl-knopf" id="pl-lieferanten" onClick={() => lieferantenFenster(neu)}>⚙ Lieferanten</button>
            <MatErledigtKnopf d={d} neu={neu} />
            <button className={"pl-knopf" + (e.erp !== false ? " pl-knopf--an" : "")} id="pl-erp"
              title="Stand, Termine und Kundentermine aus dem HOFER-ERP (Vorschau)"
              onClick={() => um((x) => { x.erp = x.erp === false; })}>ERP {e.erp !== false ? "an" : "aus"}</button>
          </div>
          {d.erp && d.erp.fehler && <p className="pl-erp-hinweis" id="pl-erp-fehler">ERP nicht erreichbar: {d.erp.fehler}. Der Planer zeigt den Stand aus den Aufträgen.</p>}
          <Material d={d} e={e} neu={neu} suche={suche} wochen={<WochenSchieber tage={e.tage} setzen={(t) => um((x) => { x.tage = t; })} />} />
        </section>
      </div>
    </>
  );
}

function lieferantenFenster(neu) {
  fensterOeffnen((zu) => (
    <div className="dialog dialog--breit pl-lf">
      <div className="dialog__kopf"><h2>Material-Lieferanten</h2>
        <button className="dialog__schliessen-inline" title="Schliessen" onClick={zu}>✕</button></div>
      <MaterialLieferanten nachSpeichern={() => { zu(); neu(); }} />
    </div>
  ));
}

// ---------- Todo ----------

function Todos({ d, neu, titel, oeffnen = planwandZeigen, titelKlick, suche = "" }) {
  // Alle ausser Externen haben die Todos (seit 1.707.0, Wunsch Patrick
  // 22. November 2026); Meldungen quittieren und „läuft ohne WBG“ nur Admins
  // Seit 1.711.0 sehen Nicht-Admins dort nur Todos, keine Probleme und
  // Meldungen (Wunsch Patrick 22. November 2026: „dort nur eigene Todos“)
  const admin = alt.istAdmin();
  const heute = d.heute;
  const bald = alt.plusTage(heute, 7);
  const posten = [];
  for (const j of admin ? d.offen : []) {
    if (String(j.problem || "").trim()) posten.push({ k: "p" + j.id, art: "problem", rot: true, sort: "0" + (j.problem_at || ""),
      titel: (j.maschine_nr ? j.maschine_nr + " · " : "") + j.problem,
      unter: [j.job_number, j.problem_at ? alt.datumZeitKurz(j.problem_at) : "", j.problem_von].filter(Boolean).join(" · "),
      haken: () => alt.problemQuittieren(j, null, neu), auf: () => oeffnen(j) });
  }
  // Meldungen von selbst lassen sich quittieren (seit 1.643.0), dann
  // stehen sie nur noch im Fenster „Abgeschlossen“
  const quitt = d.quittiert || {};
  const offeneIds = new Set(d.offen.map((j) => String(j.id)));
  const quittieren = (k, titel, unter) => async () => {
    try { await meldungQuittieren(k, titel, unter, offeneIds); neu(); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  for (const z of admin ? d.zeilen : []) {
    if (!(zuBestellen(z) || z.liefertSpaet) || (z.start > bald && !z.zuSpaet)) continue;
    const k = "m" + z.j.id;
    if (quitt[k] || quitt["z" + z.j.id]) continue;
    const titelM = (z.liefertSpaet ? "Liefertermin nach Start" : "Material " + (z.stand === "offen" ? "offen" : z.stand === "teil" ? "reicht nicht" : "fehlt"))
      + ": Start " + tagText(z.start) + (z.maschine ? " auf " + z.maschine : "");
    const unterM = [z.j.job_number, z.j.material_bez, z.stand === "offen" ? "„" + z.j.material_menge + "“" : "", z.stand === "teil" ? "fehlen noch " + zahl(z.fehltKg) + " kg" : "",
      z.liefertSpaet ? "geliefert " + (z.j.material_liefertermin || (z.erp && z.erp.termin ? alt.kurzDatum(z.erp.termin) + " (ERP)" : "?")) : z.zuSpaet ? "kommt zu spät" : ""].filter(Boolean).join(" · ");
    posten.push({ k, art: "m", rot: z.zuSpaet, sort: "2" + z.start, titel: titelM, unter: unterM,
      haken: quittieren(k, titelM, unterM), auf: () => oeffnen(z.j) });
  }
  // Kundentermine aus dem ERP (Vorschau seit 1.1321.0): Ende auf der Planwand
  // nach der nächsten offenen Fälligkeit des Kunden
  const kundeSpaet = admin && d.erp && d.erp.kunde ? d.erp.kunde.filter((x) => x.spaet) : [];
  for (const x of kundeSpaet) {
    const k = "k" + x.j.id;
    if (quitt[k]) continue;
    const titelK = "Kundentermin " + (x.kw ? "KW " + x.kw + " (" + tagText(x.termin) + ")" : tagText(x.termin))
      + ", Planwand fertig " + tagText(x.ende);
    const unterK = [x.j.job_number, x.j.maschine_nr || (d.nrVon || {})[x.j.machine_id] || "", x.kunde, zahl(x.menge) + " Stk", "AB " + x.nr,
      x.vorbei ? "Termin vorbei" : ""].filter(Boolean).join(" · ");
    posten.push({ k, art: "kunde", rot: true, sort: "1" + x.termin, titel: titelK, unter: unterK,
      haken: quittieren(k, titelK, unterK), auf: () => oeffnen(x.j) });
  }
  for (const j of admin ? d.offen : []) {
    if (j.plan_status !== "laeuft" || j.wbg_url) continue;
    const k = "w" + j.id;
    if (quitt[k]) continue;
    const titelW = (j.maschine_nr ? j.maschine_nr + " " : "") + "läuft ohne WBG";
    posten.push({ k, art: "wbg", sort: "3" + j.job_number, titel: titelW, unter: j.job_number,
      haken: quittieren(k, titelW, j.job_number), auf: () => oeffnen(j) });
  }
  // Wer was sieht, steht in `sicht` (seit 1.707.0): nur ich, für alle oder
  // alle Admins; die Datenbank filtert ebenso
  const sichtbar = (d.todos || []).filter(todoSichtbar);
  // Erledigtes steht nicht mehr in der Liste, nur im Fenster „Abgeschlossen“
  // (seit 1.529.0, Wunsch Patrick 13. November 2026)
  const erledigt = sichtbar.filter((t) => t.erledigt_am);
  const nQuitt = Object.keys(d.quittiert || {}).filter((k) => k[0] !== "z" && offeneIds.has(k.slice(1))).length;
  const eigene = sichtbar.filter((t) => !t.erledigt_am);
  eigene.sort((a, b) => String(a.faellig || "9").localeCompare(String(b.faellig || "9")));
  for (const t of eigene) {
    const spaet = !t.erledigt_am && t.faellig && t.faellig <= heute;
    posten.push({ k: "e" + t.id, art: "eigen", erledigt: !!t.erledigt_am, rot: spaet, sort: "4",
      titel: t.text,
      unter: t.erledigt_am ? "erledigt " + alt.datumZeitKurz(t.erledigt_am) + (t.erledigt_von ? " · " + t.erledigt_von : "")
        : [t.faellig ? "fällig " + tagText(t.faellig) : "", sichtText(t), t.erstellt_von === alt.meineProfilId() ? "" : t.erstellt_name].filter(Boolean).join(" · "),
      haken: async () => { try { await todoHaken(t, !t.erledigt_am); neu(); } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); } },
      auf: () => todoBearbeiten(t, neu), weg: todoDarfWeg(t) ? () => todoWeg(t, neu) : null });
  }
  // Gemeldete Probleme zuerst, gleich darunter die eigenen, dann was von
  // selbst kommt (Patrick 13. November 2026: „eigene sollen gleich unter
  // den gemeldeten kommen“)
  const RANG = { problem: 0, kunde: 1, eigen: 2, m: 3, wbg: 4 };
  posten.sort((a, b) => RANG[a.art] - RANG[b.art] || a.sort.localeCompare(b.sort));
  const alle = posten.length;
  if (suche.trim()) posten.splice(0, posten.length, ...posten.filter((p) => passtWoerter(suche, [p.titel, p.unter])));
  const offen = posten.filter((p) => !p.erledigt).length;
  const z = {
    prob: posten.filter((p) => p.art === "problem").length,
    mat: d.zeilen.filter(zuBestellen).length,
    spaet: d.zeilen.filter((x) => x.zuSpaet).length,
    kunde: kundeSpaet.length,
  };
  const mitKunde = admin && d.erp && !d.erp.fehler && Array.isArray(d.erp.kunde);
  return (
    <div className="pl-links">
      {admin && <div className={"pl-zahlen" + (mitKunde ? " pl-zahlen--4" : "")}>
        <div className="pl-zahl"><span>Probleme offen</span><b className={z.prob ? "pl-rot" : ""}>{z.prob}</b></div>
        <div className="pl-zahl"><span>Material fehlt</span><b className={z.mat ? "pl-gelb" : ""}>{z.mat}</b></div>
        <div className="pl-zahl"><span>Kommt zu spät</span><b className={z.spaet ? "pl-rot" : ""}>{z.spaet}</b></div>
        {mitKunde && <div className="pl-zahl" id="pl-zahl-kunde"><span>Kundentermin in Gefahr</span><b className={z.kunde ? "pl-rot" : ""}>{z.kunde}</b></div>}
      </div>}
      <section className="pl-karte pl-todo">
        <div className="pl-kopf">
          {titelKlick
            ? <h2><button className="pl-titelknopf" id="nav-todo-dashboard" title="Planer-Dashboard öffnen (eigener Tab)"
                onClick={titelKlick}>{titel || "Todo"} {offen > 0 && <span className="pl-anzahl">{offen}</span>} <span className="pl-titelpfeil" aria-hidden="true">↗</span></button></h2>
            : <h2>{titel || "Todo"} {offen > 0 && <span className="pl-anzahl">{offen}</span>}</h2>}
          <span className="pl-gruppe">
            <button className="pl-knopf" id="pl-abgeschlossen" title="Erledigte Todos und quittierte Meldungen ansehen oder wieder öffnen"
              onClick={() => abgeschlossenFenster(d, neu)}>✓ Abgeschlossen{erledigt.length + nQuitt > 0 ? " (" + (erledigt.length + nQuitt) + ")" : ""}</button>
            {d.todos !== null && <button className="pl-plus" id="pl-todo-neu" title="Eigenes Todo" onClick={() => todoBearbeiten(null, neu)}>+</button>}
          </span>
        </div>
        <div className="pl-liste">
          {!posten.length && <p className="pl-leer">{alle ? "Nichts gefunden für „" + suche.trim() + "“." : "Nichts zu tun. 🎉"}</p>}
          {posten.map((p) => (
            <div key={p.k} className={"pl-todo__eintrag" + (p.rot ? " pl-todo__eintrag--rot" : "") + (p.erledigt ? " pl-todo__eintrag--erledigt" : "")}
              data-pltodo={p.art}>
              {p.haken ? <button className="pl-haken" aria-label="Erledigt" onClick={p.haken} />
                : <span className="pl-haken pl-haken--leer" />}
              <button className="pl-todo__text" onClick={p.auf || p.haken}>
                <span className="pl-todo__titel"><span className={"pl-schild pl-schild--" + p.art}>
                  {{ problem: "PROBLEM", kunde: "KUNDE", m: "M", wbg: "WBG", eigen: "EIGEN" }[p.art]}</span>{p.titel}</span>
                {p.unter && <span className="pl-todo__unter">{p.unter}</span>}
              </button>
              {p.weg && <button className="pl-todo__weg" data-pltodoweg="" title="Todo löschen" aria-label="Todo löschen"
                onClick={p.weg}>✕</button>}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

// Erledigte eigene Todos zum Nachschauen oder Rückgängig machen, neuste
// zuoberst (seit 1.529.0, Wunsch Patrick 13. November 2026). Das Fenster
// lädt selbst neu, damit es nach dem Wieder-Öffnen stimmt.
function abgeschlossenFenster(d, neu) {
  const offeneIds = new Set(d.offen.map((j) => String(j.id)));
  const q = Object.entries(d.quittiert || {}).filter(([k]) => k[0] !== "z" && offeneIds.has(k.slice(1))).map(([k, v]) => ({ k, ...v }));
  fensterOeffnen((zu) => <Abgeschlossen start={d.todos} quitt={q} zu={zu} neu={neu} />);
}

function Abgeschlossen({ start, quitt: quittStart, zu, neu }) {
  const [todos, setTodos] = useState(start || []);
  const [quitt, setQuitt] = useState(quittStart || []);
  const meldungOffen = async (m) => {
    try { await meldungWiederOffen(m.k); setQuitt((x) => x.filter((y) => y.k !== m.k)); neu(); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  const liste = todos.filter((t) => t.erledigt_am && todoSichtbar(t))
    .sort((a, b) => String(b.erledigt_am).localeCompare(String(a.erledigt_am)));
  const wiederOffen = async (t) => {
    try {
      await todoHaken(t, false);
      setTodos((x) => x.map((y) => (y.id === t.id ? { ...y, erledigt_am: null, erledigt_von: null } : y)));
      neu();
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  return (
    <div className="dialog dialog--breit pl-abg" id="pl-abg">
      <div className="dialog__kopf"><h2>Abgeschlossen</h2>
        {/* Erledigte Probleme der Aufträge (Archiv seit 1.634.0) stehen seit
            1.645.0 nur noch hier, nicht mehr als Knopf auf der Planwand
            (Wunsch Patrick 19. November 2026). Im Planer-Tab zum Balken über
            das Planwand-Fenster, sonst auf die Planwand. */}
        {problemArchivSichtbar() && <button className="knopf knopf--klein pl-abg__probleme" id="pl-abg-probleme"
          onClick={() => { zu(); problemArchivOeffnen(null, (istPlanerTab() || planerEingebettet()) ? (j) => planwandZeigen(j) : null); }}>
          ⚠ Erledigte Probleme</button>}
        <button className="dialog__schliessen-inline" title="Schliessen" onClick={zu}>✕</button></div>
      <div className="pl-abg__liste">
        {!liste.length && !quitt.length && <p className="pl-abg__leer">Noch nichts abgeschlossen.</p>}
        {[...quitt].sort((a, b) => String(b.am).localeCompare(String(a.am))).map((m) => (
          <div key={m.k} className="pl-abg__zeile" data-plabgmeldung={m.k}>
            <span className="pl-abg__text">
              <b><span className={"pl-schild pl-schild--" + (m.k[0] === "w" ? "wbg" : "m")}>{m.k[0] === "w" ? "WBG" : "M"}</span>{m.titel}</b>
              <small>{[m.unter, "quittiert " + (m.am ? alt.datumZeitKurz(m.am) : ""), m.von].filter(Boolean).join(" · ")}</small>
            </span>
            <button className="knopf knopf--still" data-plmeldungwieder={m.k} onClick={() => meldungOffen(m)}>↶ Wieder offen</button>
          </div>
        ))}
        {liste.map((t) => (
          <div key={t.id} className="pl-abg__zeile" data-plabg={t.id}>
            <span className="pl-abg__text">
              <b>{t.text}</b>
              <small>{["erledigt " + alt.datumZeitKurz(t.erledigt_am), t.erledigt_von,
                sichtText(t)].filter(Boolean).join(" · ")}</small>
            </span>
            <button className="knopf knopf--still" data-plwieder={t.id} onClick={() => wiederOffen(t)}>↶ Wieder offen</button>
            {todoDarfWeg(t) && <button className="pl-todo__weg" data-plabgweg={t.id} title="Todo löschen" aria-label="Todo löschen"
              onClick={() => todoWeg(t, () => { setTodos((x) => x.filter((y) => y.id !== t.id)); neu(); })}>✕</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

// Eigenes Todo löschen mit dem ✕ am Eintrag, eine Rückfrage, mit
// Rückgängig (seit 1.573.0, Wunsch Patrick 16. November 2026: „man soll
// todos auch löschen können“; vorher nur über leeren Text, was die
// Pflicht im Feld verhinderte)
// Sicht eines Todos: ich, alle oder admins (ältere nur mit fuer_alle)
function todoSicht(t) { return t.sicht || (t.fuer_alle === false ? "ich" : "admins"); }
function todoSichtbar(t) {
  const s = todoSicht(t);
  return t.erstellt_von === alt.meineProfilId() || s === "alle" || (s === "admins" && alt.istAdmin());
}
function sichtText(t) { return { ich: "nur für mich", alle: "für alle", admins: "alle Admins" }[todoSicht(t)]; }
function todoDarfWeg(t) { return alt.istAdmin() || t.erstellt_von === alt.meineProfilId(); }

async function todoWeg(t, neu) {
  if (!(await alt.nachfragen({ titel: "Todo löschen?", text: t.text, bestaetigen: "Löschen", gefahr: true }))) return;
  try { await todoLoeschen(t); alt.meldung("Todo gelöscht.", "gut"); neu(); }
  catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

async function todoBearbeiten(t, neu) {
  const w = await alt.dialogFelder({
    titel: t ? "Todo ändern" : "Neues Todo",
    felder: [
      { name: "text", label: "Was ist zu tun?", typ: "textarea", wert: t ? t.text : "", pflicht: true },
      { name: "faellig", label: "Fällig am (freiwillig)", typ: "date", wert: t ? t.faellig || "" : "" },
      // Neue Todos sind zuerst nur für mich; seit 1.707.0 auch für alle,
      // Admins dazu „Alle Admins“ (Wunsch Patrick 22. November 2026)
      { name: "sicht", label: "Wer sieht es?", auswahl: [["ich", "Nur für mich"], ...(TODOS_FUER_ALLE || (t && todoSicht(t) === "alle") ? [["alle", "Für alle"]] : []),
        ...(alt.istAdmin() || (t && todoSicht(t) === "admins") ? [["admins", "Alle Admins"]] : [])],
        wert: t ? todoSicht(t) : "ich" },
    ],
    bestaetigen: "Speichern",
  });
  if (!w) return;
  if (t && !String(w.text || "").trim()) {
    if (await alt.nachfragen({ titel: "Todo löschen?", text: t.text, bestaetigen: "Löschen", gefahr: true })) {
      try { await todoLoeschen(t); neu(); } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
    }
    return;
  }
  try {
    const sicht = w.sicht || "ich";
    if (t) await todoAendern(t, { text: w.text.trim(), faellig: w.faellig || null, sicht, fuer_alle: sicht !== "ich" });
    else await todoNeu(w.text.trim(), w.faellig, sicht);
    neu();
  } catch (f) {
    alt.meldung(/planer_todos|schema cache|does not exist/i.test(f.message || "")
      ? "Eigene Todos brauchen zuerst sql/planer-todos.sql." : alt.fehlertext(f), "fehler");
  }
}

// Links zur Planwand öffnen im Planer-Tab die normale Planwand im Tab, aus
// dem der Planer kam, beim Balken mit Auftragsfenster, statt die Planwand
// als Fenster über dem Planer (seit 1.648.0, Wunsch Patrick 19. November
// 2026: „soll nicht Planwand nochmal aufmachen, sondern die normale“).
// Fehlt dieser Tab, geht ein Tab mit der Planwand auf.
function planwandZeigen(j) {
  // Im gemeinsamen Tab der Admins (seit 1.700.0) zur Planwand im selben Tab
  if (istKombi()) { kombiPlanwand(j.id); return; }
  // Als Seite im neuen Look (seit 1.736.0): zur Planwand in diesem Tab
  if (planerEingebettet() && /^#\/?planer(\/|$)/.test(location.hash)) {
    location.hash = "#/planwand";
    setTimeout(() => alt.balkenZeigen && alt.balkenZeigen(j.id), 400);
    return;
  }
  if (!istPlanerTab()) { planwandFensterOeffnen(j); return; }
  let w = null;
  try {
    const o = window.opener;
    if (o && !o.closed && o.hoferBalkenZeigen) {
      if (!o.name) o.name = "hofer-haupt";
      w = window.open("", o.name) || o;
    }
  } catch (f) { w = null; }
  if (!w) w = window.open("", "hofer-haupt");
  if (!w) { alt.meldung("Der Browser hat den Tab gesperrt. Bitte Pop-ups für das HoferTool erlauben.", "warn"); return; }
  try { w.focus(); } catch (f) { /* egal */ }
  // Nur markieren, kein Auftragsfenster (seit 1.1322.0)
  const los = () => { try { if (w.hoferBalkenZeigen) { w.hoferBalkenZeigen(j.id, true); return true; } } catch (f) { /* lädt noch */ } return false; };
  if (los()) return;
  try {
    if (!w.location.href || w.location.href === "about:blank") w.location.href = location.href.split("#")[0] + "#/planwand";
  } catch (f) { /* egal */ }
  let n = 0;
  const t = setInterval(() => { if (los() || ++n > 120) clearInterval(t); }, 250);
}

// ---------- Material ----------

// Materialliste neu (seit 1.1322.0, Patrick 23. Dezember 2026: „so unübersichtlich,
// soll stehen wenn ein Material bestellt wurde, auf wann, und wenn nicht bestellt,
// dann wie dringend, und kategorisieren welcher Lieferant“). Drei Reiter:
//   Zu bestellen: je Lieferant, die dringendsten zuerst, mit „bestellen bis“
//   Bestellt: je Lieferant, mit Bestell-Nr., Menge, Liefertermin und ob rechtzeitig
//   Da: nur zum Nachschauen
const art = (z) => (zuBestellen(z) ? "bestellen" : z.stand === "bestellt" ? "bestellt" : "da");

// Arbeitstage von a bis b (b später = positiv), ohne Wochenenden
function werktageBis(a, b) {
  if (!a || !b) return null;
  const v = new Date(a + "T12:00:00"), z = new Date(b + "T12:00:00");
  const schritt = z >= v ? 1 : -1;
  let n = 0;
  while (alt.isoDatum(v) !== alt.isoDatum(z) && Math.abs(n) < 400) { v.setDate(v.getDate() + schritt); if (v.getDay() % 6) n += schritt; }
  return n;
}

// Wie dringend: [Stufe, Text, spätestens bestellen am]. Mit Lieferzeit: Puffer
// zwischen Ankunft (heute bestellt) und Start; ohne: Arbeitstage bis zum Start
function dringlichkeit(z, l, heute) {
  if (z.anMaschine) return [0, "reicht nicht, läuft schon", null];
  if (z.zuSpaet) return [0, "zu spät, sofort bestellen", null];
  const tage = l && l.tage !== null && l.tage !== undefined ? l.tage : null;
  const bis = tage !== null && alt.arbeitstagePlus ? alt.arbeitstagePlus(z.start, -(tage + 1)) : null;
  const puffer = z.ankunft ? werktageBis(z.ankunft.da, z.start) : werktageBis(heute, z.start);
  const grenze = tage !== null ? [1, 4] : [3, 8];
  if (puffer !== null && puffer <= grenze[0]) return [1, "heute bestellen", bis];
  if (puffer !== null && puffer <= grenze[1]) return [2, "diese Woche", bis];
  return [3, "hat Zeit", bis];
}
const DRING_TON = ["rot", "orange", "gelb", "grau"];

// Eine Tabelle wie die Listen im HOFER-ERP (seit 1.1323.0, Patrick 23. Dezember 2026:
// „zu bestellen, bestellt und schon da sind Zustände, soll alles auf einen Blick
// ersichtlich sein … passe an wie es im ERP dargestellt ist, aber etwas einfacher“).
// Jede Zeile ein Auftrag, Spalte Zustand vorne; oben Knöpfe je Lieferant zum
// Bestellen. Spaltenkopf antippen sortiert.
const ZUSTAND_RANG = { bestellen: 0, bestellt: 1, da: 2 };
const SPALTEN = [
  ["zustand", "Zustand"], ["start", "Start"], ["hoco", "HOCO Nr."], ["mat", "Material"],
  ["menge", "Menge"], ["lief", "Lieferant"], ["termin", "Termin"], ["x", ""],
];

// Zeitraum mit Schieber 1 bis 12 Wochen; lädt erst, wenn der Schieber kurz ruht
function WochenSchieber({ tage, setzen }) {
  const [w, setW] = useState(Math.round(tage / 5));
  useEffect(() => { setW(Math.round(tage / 5)); }, [tage]);
  useEffect(() => {
    if (w * 5 === tage) return undefined;
    const t = setTimeout(() => setzen(w * 5), 450);
    return () => clearTimeout(t);
  }, [w]);
  return (
    <label className="pl-schieber" id="pl-wochen">
      <span>Nächste <b data-plwochen={w}>{w} {w === 1 ? "Woche" : "Wochen"}</b></span>
      <input type="range" min="1" max="12" step="1" value={w} data-plzeit="" aria-label="Wochen"
        onChange={(ev) => setW(Number(ev.target.value))} />
    </label>
  );
}

function Material({ d, e, neu, suche = "", wochen = null }) {
  const quitt = d.quittiert || {};
  const [sort, setSort] = useState({ k: "zustand", ab: false });
  const vonName = Object.fromEntries(d.lieferanten.map((l) => [l.name, l]));
  const alle = d.zeilen.filter((z) => !quitt["z" + z.j.id] && passtWoerter(suche, zeileFelder(z)));
  // Die Knöpfe Alle / Zu bestellen / Bestellt / Schon da sind seit 1.1324.0 weg (Patrick:
  // „anderes Zeug dort zum Filtern weg, braucht's nicht“): immer alles, Zustand als Spalte
  const filter = "alle";
  const zahlen = { alle: alle.length, bestellen: 0, bestellt: 0, da: 0 };
  alle.forEach((z) => { zahlen[art(z)]++; });
  // Nach Lieferant filtern (seit 1.1324.0): Auswahl oder Tipp auf den Lieferanten oben
  const liefVon = (z) => z.lieferant || (z.erp && z.erp.lieferant) || "";
  const lieferantenDa = [...new Set(alle.map(liefVon).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
  const lf = e.matLief && (e.matLief === "__ohne" || lieferantenDa.includes(e.matLief)) ? e.matLief : "";
  const passtLief = (z) => !lf || (lf === "__ohne" ? !liefVon(z) : liefVon(z) === lf);
  const zeilen = alle.filter((z) => (filter === "alle" || art(z) === filter) && passtLief(z)).map((z) => {
    const a = art(z);
    const dr = a === "bestellen" ? dringlichkeit(z, vonName[z.lieferant], d.heute) : null;
    return { z, a, dr, t: a === "bestellt" ? termin(z) : dr && dr[2] ? (dr[2] < d.heute ? d.heute : dr[2]) : "9999" };
  });
  const wert = (x, k) => ({
    zustand: ZUSTAND_RANG[x.a] * 10 + (x.dr ? x.dr[0] : 0) + "|" + x.z.start,
    start: x.z.start, masch: String(x.z.maschine || ""), hoco: x.z.j.job_number, mat: x.z.j.material_bez || "",
    menge: String(x.z.bedarf ? x.z.bedarf.kg : 0).padStart(8, "0"), lief: x.z.lieferant || "~", best: String(x.z.j.material_menge || ""),
    termin: x.t, x: "",
  })[k];
  zeilen.sort((p, q) => {
    const v = String(wert(p, sort.k)).localeCompare(String(wert(q, sort.k)), "de", { numeric: true });
    return (sort.ab ? -v : v) || p.z.start.localeCompare(q.z.start);
  });
  // Zu bestellen je Lieferant: Knöpfe über der Tabelle
  const jeLief = new Map();
  for (const z of alle) if (art(z) === "bestellen" && z.lieferant && passtLief(z)) { if (!jeLief.has(z.lieferant)) jeLief.set(z.lieferant, []); jeLief.get(z.lieferant).push(z); }
  const kopfKlick = (k) => setSort((s0) => ({ k, ab: s0.k === k ? !s0.ab : false }));
  return (
    <>
      <div className="pl-filter">
        {wochen}
        <select className="pl-liefwahl" id="pl-liefwahl" value={lf} aria-label="Lieferant"
          onChange={(ev) => { e.matLief = ev.target.value; neu(); }}>
          <option value="">Alle Lieferanten</option>
          {lieferantenDa.map((n) => <option key={n} value={n}>{n}</option>)}
          <option value="__ohne">Ohne Lieferant</option>
        </select>
      </div>
      {jeLief.size > 0 && filter !== "bestellt" && filter !== "da" && <div className="pl-bestellleiste" data-plbestellleiste="">
        <span className="pl-bestellleiste__titel">Bestellen bei:</span>
        {[...jeLief.entries()].sort((a, b) => a[0].localeCompare(b[0], "de")).map(([name, liste]) => {
          const l = vonName[name];
          const kg = liste.reduce((s0, z) => s0 + (z.stand === "teil" ? z.fehltKg || 0 : z.bedarf ? z.bedarf.kg : 0), 0);
          const an = liste.find((z) => z.ankunft);
          return (
            <span key={name} className="pl-bestelllief" data-pllieferant={name}>
              <span className="pl-lief__logo"><Logo lief={lieferantLogoDaten(l || { name })} name={name} /></span>
              <span className="pl-bestelllief__text"><b><button className="pl-liefname" title="Nur diesen Lieferanten zeigen"
                onClick={() => { e.matLief = lf === name ? "" : name; neu(); }}>{name}</button></b>
                <small>{liste.length} {liste.length === 1 ? "Pos." : "Pos."}{kg ? " · ca. " + zahl(Math.round(kg)) + " kg" : ""}{an ? " · heute bestellt: da " + tagText(an.ankunft.da) : l && l.tage == null ? " · Lieferzeit ?" : ""}</small></span>
              <button className="pl-knopf pl-knopf--klein" data-plkopieren={name} title="Liste kopieren" onClick={() => listeKopieren(name, liste)}>⧉</button>
              {d.erp && d.erp.daten && <button className="pl-knopf pl-knopf--klein pl-knopf--erp" data-plerpbestellen={name}
                title="Bestellung im HOFER-ERP vorbereiten (gespeichert wird erst mit Speichern)" onClick={() => erpBestellen(name, liste, d, neu)}>🛒 Bestellen</button>}
            </span>
          );
        })}
      </div>}
      {!zeilen.length
        ? <p className="pl-leer" data-plsuche-leer={suche.trim() ? "" : undefined}>{suche.trim() ? "Kein Material gefunden für „" + suche.trim() + "“." : "Nichts bis " + tagText(d.bis) + "."}</p>
        : <div className="pl-tab-huelle">
          <table className="pl-tab">
            <thead><tr>{SPALTEN.map(([k, t]) => (
              <th key={k} className={"pl-tab__" + k + (t ? " pl-tab__sort" : "")} onClick={t ? () => kopfKlick(k) : undefined}>
                {t}{sort.k === k ? (sort.ab ? " ▼" : " ▲") : ""}</th>))}</tr></thead>
            <tbody>{zeilen.map((x) => <MatZeile key={x.z.j.id} x={x} d={d} neu={neu} />)}</tbody>
          </table>
        </div>}
    </>
  );
}

const ZUSTAND_TEXT = { bestellen: "Zu bestellen", bestellt: "Bestellt", da: "Da" };
function MatZeile({ x, d, neu }) {
  const { z, a, dr, t } = x;
  const farbe = alt.auftragFarbe ? alt.auftragFarbe(z.j, z.j.material_bez) : null;
  const erp = z.erp && !z.erp.fehlt && !z.erp.vorschlag ? z.erp : null;
  const nrn = String(z.j.material_menge || "").match(/20\d{8}/g) || [];
  const spaet = a === "bestellt" && (z.liefertSpaet || (t !== "9999" && t > z.start && !z.anMaschine));
  const ton = a === "da" ? "gruen" : a === "bestellt" ? (spaet ? "rot" : "blau") : DRING_TON[dr ? dr[0] : 3];
  const unter = a === "bestellen" ? (dr ? dr[1] : "") : a === "bestellt" ? (spaet ? "kommt nach Start!" : "") : (erp && erp.ganz ? "eingegangen" : "");
  let menge = z.stand === "teil" ? "noch " + zahl(z.fehltKg) + " kg" : z.bedarf ? (z.bedarf.sicher ? "" : "ca. ") + zahl(z.bedarf.kg) + " kg" : "–";
  if (a === "bestellt" && erp && erp.menge) menge = (erp.eingang > 0 ? zahl(Math.round(erp.eingang)) + "/" : "") + zahl(Math.round(erp.menge)) + " " + (erp.einheit || "kg");
  return (
    <tr className={"pl-tab__zeile pl-tab__zeile--" + a + (ton === "rot" ? " pl-tab__zeile--rot" : "")} data-plzeile={z.j.job_number} data-plzustand={a}
      data-pldring={dr ? dr[0] : undefined}>
      <td><span className={"pl-chip pl-chip--" + ton}>{ZUSTAND_TEXT[a]}</span>{unter && <small className="pl-tab__unter">{unter}</small>}</td>
      <td className={"pl-tab__nw" + (z.zuSpaet ? " pl-rot" : "")}>{z.anMaschine ? "jetzt" : tagText(z.start)}</td>
      <td className="pl-tab__nw"><button className="pl-hoco" title="Auf der Planwand zeigen" onClick={() => planwandZeigen(z.j)}>{z.j.job_number}</button>
        {z.maschine && <small className="pl-tab__unter">{z.maschine}</small>}</td>
      <td className="pl-tab__mat"><span className="pl-mat"><i className="pl-punkt" style={{ background: farbe ? farbe.hex : "#667" }} /><span>{z.j.material_bez}
        {z.rest.length > 0 && a === "bestellen" && <small className="pl-rest">Rest im Haus: {z.rest.map((p) => (p.menge ? zahl(p.menge) + " " + (p.einheit || "kg") : "") + (p.ort ? " " + p.ort : "")).join(", ")}</small>}
        {z.erp && z.erp.vorschlag && <small className="pl-erp pl-erp--gelb" data-plerp="vorschlag">Im ERP offen: {z.erp.vorschlag.map((v) => v.nr + " " + v.lieferant).join("; ")}</small>}
        {z.stand === "offen" && <small className="pl-text">„{z.j.material_menge}“</small>}</span></span></td>
      <td className="pl-tab__nw">{menge}</td>
      <td>{a === "bestellen" ? <LieferantWahl z={z} d={d} neu={neu} /> : (z.lieferant || (erp && erp.lieferant) || "")}
        {nrn.length > 0 && a !== "bestellen" && <small className="pl-tab__unter">{nrn.join(", ")}{z.erp && z.erp.fehlt ? " · nicht im ERP" : ""}{erp && erp.rahmen ? " · Rahmen" : ""}</small>}</td>
      <td className={"pl-tab__nw" + (spaet || (dr && dr[0] === 0) ? " pl-rot" : "")} data-plerp={a === "bestellt" && erp ? "bestellt" : a === "da" && erp && erp.ganz ? "da" : undefined}>
        {a === "bestellt" ? (t === "9999" ? "–" : "kommt " + alt.kurzDatum(t)) : a === "bestellen" ? (dr && dr[0] === 0 ? "sofort" : t !== "9999" ? "bis " + alt.kurzDatum(t) : "") : ""}</td>
      <td><button className="pl-haken" data-plzerledigt={z.j.id} title="Erledigt, anders geregelt: aus der Liste nehmen" aria-label="Erledigt"
        onClick={() => positionErledigt(z, d, neu)} /></td>
    </tr>
  );
}

// Liefertermin: aus dem ERP, sonst aus dem Feld im Auftrag
function termin(z) {
  if (z.erp && z.erp.termin) return z.erp.termin;
  const t = z.j.material_liefertermin ? lieferterminIso(z.j.material_liefertermin) : null;
  return t || "9999";
}

function bedarfText(z) {
  if (!z.bedarf) return z.ohneBedarf || "–";
  return (z.bedarf.sicher ? "" : "ca. ") + zahl(z.bedarf.kg) + " kg · " + z.bedarf.stangen + " St.";
}

async function listeKopieren(name, zeilen) {
  const text = name + "\n" + zeilen.map((z) => "- " + z.j.material_bez + ": " + (z.stand === "teil" ? "noch " + zahl(z.fehltKg) + " kg" : bedarfText(z)) + " (für " + z.j.job_number + ", Start " + alt.kurzDatum(z.start) + ")").join("\n");
  try { await navigator.clipboard.writeText(text); alt.meldung("Liste kopiert.", "gut"); }
  catch (f) { alt.meldung("Kopieren ging nicht.", "warn"); }
}

// Bestellung im HOFER-ERP vorbereiten (Vorschau seit 1.1321.0): öffnet das
// Fenster der ERP-Bestellung mit Lieferant, Rohmaterial-Artikeln, Mengen und
// Termin (ein Arbeitstag vor dem Start). Gespeichert wird erst mit Speichern
// im Fenster; bis zum Echtstart steht sie nur im HOFER-ERP, nicht im Gewatec.
async function erpBestellen(name, zeilen, d, neu) {
  try {
    alt.meldung("HOFER-ERP wird geladen …");
    const [{ allesLaden }, { belegOeffnen }, { partnerFuer }] = await Promise.all([
      import("../daten/erp.js"), import("../seiten/erp/Belege.jsx"), import("../daten/planerErp.js")]);
    const e = await allesLaden();
    const p = partnerFuer(name, d.erp.daten, d.erp.gelernt || {});
    const heute = d.heute;
    const je = new Map();
    for (const z of zeilen) {
      const kg = z.stand === "teil" ? z.fehltKg : z.bedarf ? z.bedarf.kg : 0;
      const vor = alt.arbeitstagePlus ? alt.arbeitstagePlus(z.start, -1) : z.start;
      const termin = vor < heute ? heute : vor;
      const k = z.erpArtikel ? z.erpArtikel.id : "t" + z.j.material_bez;
      const alt0 = je.get(k);
      if (alt0) { alt0.menge = (Number(alt0.menge) || 0) + (kg || 0); if (termin < alt0.termin) alt0.termin = termin; alt0.fuer.push(z.j.job_number); continue; }
      je.set(k, { artikel_id: z.erpArtikel ? z.erpArtikel.id : "", text: z.erpArtikel ? "" : z.j.material_bez, menge: kg || "", einheit: "kg",
        preis: "", termin, termin_kw: "", fuer: [z.j.job_number] });
    }
    // Für welche Aufträge steht nicht in der Position: die Bemerkung käme mit auf die Bestellung an den Lieferanten
    const positionen = [...je.values()].map(({ fuer, ...x }) => ({ ...x, menge: x.menge ? Math.ceil(x.menge) : "", daten: {} }));
    belegOeffnen(e, () => neu(), null, { typ: "bestellung", partner_id: p ? p.id : "", art: "einzel", status: "offen", datum: heute,
      daten: { bestellart: "rohmaterial" }, positionen });
    if (!p) alt.meldung("Lieferant „" + name + "“ im ERP nicht gefunden, bitte im Fenster wählen.", "warn");
    const ohne = zeilen.filter((z) => !z.erpArtikel).length;
    if (ohne) alt.meldung(ohne + " Material ohne ERP-Artikel, steht als Text in der Bestellung.", "warn");
  } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

// Einzelne Positionen der Materialliste abhaken (seit 1.647.0, Wunsch Patrick
// 19. November 2026: „bei Lieferanten einzelne Pos wegmachen, weil man es
// anders geregelt hat“). Gemeinsam für alle Admins in app_config.planer_quittiert
// unter „z<Auftrag>“; die Meldung „Material fehlt“ im Todo fällt damit auch weg.
// Oben „✓ Erledigte (n)“ zeigt sie mit „Wieder offen“. Ist der Auftrag nicht
// mehr offen, räumt das nächste Abhaken den Eintrag weg.
function zTexte(z) {
  return [(z.j.job_number || "") + " · " + (z.j.material_bez || ""),
    ["Start " + (z.anMaschine ? "jetzt" : tagText(z.start)), z.maschine, z.lieferant, bedarfText(z)].filter(Boolean).join(" · ")];
}
async function positionErledigt(z, d, neu) {
  const [titel, unter] = zTexte(z);
  const k = "z" + z.j.id;
  try {
    await meldungQuittieren(k, titel, unter, new Set(d.offen.map((j) => String(j.id))));
    alt.meldung("Position erledigt: " + z.j.job_number + ". Wieder holen unter „✓ Erledigte“.", "gut");
    neu();
  } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
}

function matErledigte(d) {
  const offeneIds = new Set(d.offen.map((j) => String(j.id)));
  return Object.entries(d.quittiert || {}).filter(([k]) => k[0] === "z" && offeneIds.has(k.slice(1)))
    .map(([k, v]) => ({ k, ...v }));
}

function MatErledigtKnopf({ d, neu }) {
  const n = matErledigte(d).length;
  return <button className="pl-knopf" id="pl-mat-erledigt" title="Abgehakte Positionen ansehen oder wieder öffnen"
    onClick={() => fensterOeffnen((zu) => <MatErledigt start={matErledigte(d)} zu={zu} neu={neu} />)}>✓ Erledigte ({n})</button>;
}

function MatErledigt({ start, zu, neu }) {
  const [liste, setListe] = useState(start);
  const wieder = async (m) => {
    try { await meldungWiederOffen(m.k); setListe((x) => x.filter((y) => y.k !== m.k)); neu(); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  return (
    <div className="dialog dialog--breit pl-abg" id="pl-mat-erl">
      <div className="dialog__kopf"><h2>Erledigte Positionen</h2>
        <button className="dialog__schliessen-inline" title="Schliessen" onClick={zu}>✕</button></div>
      <div className="pl-abg__liste">
        {!liste.length && <p className="pl-abg__leer">Keine erledigten Positionen.</p>}
        {[...liste].sort((a, b) => String(b.am).localeCompare(String(a.am))).map((m) => (
          <div key={m.k} className="pl-abg__zeile" data-plmaterl={m.k.slice(1)}>
            <span className="pl-abg__text">
              <b>{m.titel}</b>
              <small>{[m.unter, "erledigt " + (m.am ? alt.datumZeitKurz(m.am) : ""), m.von].filter(Boolean).join(" · ")}</small>
            </span>
            <button className="knopf knopf--still" data-plmatwieder={m.k.slice(1)} onClick={() => wieder(m)}>↶ Wieder offen</button>
          </div>
        ))}
      </div>
    </div>
  );
}

// Regel je Material: „muss bei“ und „kann auch bei“ (nur Info), vorgefüllt
// mit dem Material ohne Toleranz; der Planer kürzt es selbst, etwa auf
// „Messing Rohr“, damit es für jede Dimension gilt
// Tipp aufs Lieferantenfeld öffnet direkt die Regel für das Material (seit 1.516.0, Wunsch
// Patrick 13. November 2026): oben „Immer dort bestellen“ mit allen Lieferanten, darunter
// „Kann dort bestellt werden“: jede Wahl im Auswahlmenü kommt als Schild ins Feld, dann die
// nächste wählen und so weiter. Ohne Regel vorgefüllt mit dem Vorschlag aus dem Verlauf.
function regelFenster(z, d, neu) {
  fensterOeffnen((zu) => <RegelFenster z={z} d={d} neu={neu} zu={zu} />);
}

const materialOhneToleranz = (bez) => String(bez || "").replace(/\s*\|\s*$/, "")
  .replace(/\b[hgfk]\d{1,2}\b/i, "").replace(/\s+/g, " ").trim();

function RegelFenster({ z, d, neu, zu }) {
  const vorher = z.regel;
  const namen = d.lieferanten.map((l) => l.name);
  const [material, setMaterial] = useState(vorher ? vorher.material : materialOhneToleranz(z.j.material_bez));
  const [muss, setMuss] = useState(vorher ? vorher.muss || "" : (z.lieferant || ""));
  const [kann, setKann] = useState(vorher ? (vorher.kann || []).filter((k) => k !== vorher.muss)
    : z.kandidaten.map((k) => k.name).filter((n) => n !== z.lieferant));
  const [laeuft, setLaeuft] = useState(false);
  const anzahl = Object.fromEntries(z.kandidaten.map((k) => [k.name, k]));
  const mitZahl = (n) => n + (anzahl[n] ? " (" + anzahl[n].anzahl + "× bestellt)" : "");
  const frei = namen.filter((n) => n !== muss && !kann.includes(n));

  const speichern = async (weg) => {
    if (!weg && !material.trim()) { alt.meldung("Material eintragen.", "warn"); return; }
    setLaeuft(true);
    try {
      const alle = (await regelnLaden()).filter((r) => !(vorher && r.material === vorher.material) && r.material !== material.trim());
      if (!weg) alle.push({ material: material.trim(), muss, kann: kann.filter((k) => k !== muss) });
      await regelnSpeichern(alle);
      // Eine frühere Wahl von Hand für diesen Auftrag würde die Regel verdecken
      if (z.quelle === "gewaehlt") await wahlSetzen(z.j.id, null);
      alt.meldung(weg ? "Regel gelöscht." : "Regel gespeichert.", "gut");
      zu(); neu();
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); setLaeuft(false); }
  };

  return (
    <div className="dialog pl-rf" id="pl-regelfenster">
      <div className="dialog__kopf"><h2>Lieferant für {z.j.material_bez}</h2>
        <button className="dialog__schliessen-inline" title="Schliessen" onClick={zu}>✕</button></div>
      <label className="pl-rf__feld">
        <span>Material</span>
        <input type="text" value={material} onChange={(ev) => setMaterial(ev.target.value)} data-plrfmaterial="" />
        <small>Gilt für jedes Material, in dem alle Wörter vorkommen: „Messing Rohr“ für jedes Messing-Rohr, „ETG“ für alles mit ETG.</small>
      </label>
      <label className="pl-rf__feld">
        <span>Immer dort bestellen</span>
        <select value={muss} onChange={(ev) => { const n = ev.target.value; setMuss(n); setKann((k) => k.filter((x) => x !== n)); }}
          data-plrfmuss="">
          <option value="">– keiner –</option>
          {namen.map((n) => <option key={n} value={n}>{mitZahl(n)}</option>)}
        </select>
      </label>
      <div className="pl-rf__feld">
        <span>Kann dort bestellt werden <small>(nur Info)</small></span>
        <div className="pl-rf__schilder" data-plrfkann="">
          {kann.length === 0 && <em>noch keiner</em>}
          {kann.map((n) => (
            <span key={n} className="pl-rf__schild">{mitZahl(n)}
              <button title="Entfernen" onClick={() => setKann((k) => k.filter((x) => x !== n))}>✕</button></span>
          ))}
        </div>
        {frei.length > 0 && (
          <select value="" onChange={(ev) => { const n = ev.target.value; if (n) setKann((k) => [...k, n]); }} data-plrfdazu="">
            <option value="">+ Lieferant hinzufügen …</option>
            {frei.map((n) => <option key={n} value={n}>{mitZahl(n)}</option>)}
          </select>
        )}
      </div>
      <div className="dialog__knoepfe">
        {vorher && <button className="knopf knopf--gefahr-leise" disabled={laeuft} onClick={() => speichern(true)} data-plrfweg="">Regel löschen</button>}
        <button className="knopf knopf--still" onClick={zu}>Abbrechen</button>
        <button className="knopf knopf--haupt" disabled={laeuft} onClick={() => speichern(false)} data-plrfspeichern="">Speichern</button>
      </div>
    </div>
  );
}

function LieferantWahl({ z, d, neu }) {
  const waehlen = () => regelFenster(z, d, neu);
  return (
    <button className={"pl-lwahl" + (z.quelle === "gewaehlt" ? " pl-lwahl--fest" : "")} data-pllwahl={z.j.job_number} onClick={waehlen}
      title="Lieferant festlegen">
      {z.lieferant ? (z.quelle === "gewaehlt" ? "✓ " : z.quelle === "regel" ? "📌 " : "") + z.lieferant : "Lieferant wählen"}
      {z.auch.length > 0 && <small> auch: {z.auch.join(", ")}</small>}
      {z.kann.length > 0 && <small className="pl-kann" data-plkann=""> kann auch: {z.kann.join(", ")}</small>}
    </button>
  );
}

// ---------- Todo in der Seitenleiste ----------
// Dieselbe Todo-Liste wie im Planer, unten in der Seitenleiste unter den
// Menüpunkten (seit 1.536.0, Wunsch Patrick 13. November 2026: „diesen Teil
// beim Reiter unten, dass es dort aufgelistet wird bei Admins“). Nur Admins,
// nie Externe; lädt still alle drei Minuten neu, solange der Tab sichtbar ist.
async function nurTodosLaden() {
  const { data, error } = await alt.db.from("planer_todos").select("*").order("erstellt_am");
  return { heute: alt.isoDatum(new Date()), offen: [], zeilen: [], quittiert: {}, todos: error ? null : data || [] };
}

export function NavTodos({ id = "nav-todo" } = {}) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let weg = false, laeuft = false;
    const laden = async () => {
      if (laeuft || document.hidden) return;
      laeuft = true;
      // Nicht-Admins brauchen nur ihre Todos (seit 1.711.0), nicht den ganzen Planer
      try { const x = alt.istAdmin() ? await planerLaden(10) : await nurTodosLaden(); if (!weg) setD(x); }
      catch (f) { /* still: die Leiste ist nur eine Hilfe */ }
      finally { laeuft = false; }
    };
    laden();
    const uhr = setInterval(laden, 180000);
    const sicht = () => { if (!document.hidden) laden(); };
    document.addEventListener("visibilitychange", sicht);
    window.addEventListener("hofer-planer-neu", laden);
    const matWeg = materialAbhoeren(laden);
    return () => { weg = true; clearInterval(uhr); document.removeEventListener("visibilitychange", sicht);
      window.removeEventListener("hofer-planer-neu", laden); matWeg(); };
  }, []);
  if (!d) return null;
  const neu = () => window.dispatchEvent(new Event("hofer-planer-neu"));
  // Antippen springt zur Planwand beim Balken statt der schmalen Pad-Planwand
  // (seit 1.556.1, Patrick 15. November 2026: „soll zur Planwand gehen und
  // nicht so komisch öffnen“)
  const oeffnen = (j) => alt.balkenZeigen(j.id);
  return <div className="nav-todo" id={id}><Todos d={d} neu={neu} titel="Meine Todo’s" oeffnen={oeffnen} titelKlick={alt.istAdmin() ? planerTabOeffnen : null} /></div>;
}
