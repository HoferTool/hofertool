// Spalten je Liste selbst anordnen und ausblenden, je Person gemerkt und
// damit auf allen Geräten gleich (Wunsch Patrick 9. Dezember 2026: „ich will
// die spalteneinteilung mit benutzermerkung selber anordnen können, in allen
// suchleisten, und bestimmen, welche spalten ich nicht angezeigt haben möchte“).
//
// Eine Spalte erkennt man an ihrem Titel, nicht an der Stelle: so bleibt die
// eigene Reihenfolge, auch wenn eine Liste später eine Spalte dazubekommt
// (neue Spalten erscheinen dort, wo sie vorgesehen sind).
// Gespeichert als Einstellung „spalten.<liste>“ = {"r":[Titel …],"aus":[Titel …],
// "b":{Titel: Breite px}, "bh":{…}}.
//
// Spaltenbreite (seit 1.1145.0, Wunsch Patrick 9. Dezember 2026: „ich will in
// allen suchreitern die spaltenbreite einstellen können, und es soll den
// benutzer merken“): am rechten Rand eines Spaltenkopfs ziehen, Doppelklick
// auf den Rand gibt der Spalte wieder ihre selbstständige Breite. Gemerkt nur
// die Spalten, die man selbst verstellt hat; die anderen richten sich weiter
// nach dem Inhalt. Handy (schmaler Bildschirm) und grosse Bildschirme merken
// getrennt („bh“ bzw. „b“), sonst würden die breiten PC-Spalten auf dem Handy
// die Liste seitlich hinausschieben.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { zellText } from "../../teile/sortieren.js";
import { alt } from "../../bruecke.jsx";

// Kennung je Spalte; Spalten ohne Titel (z. B. Häkchen) bekommen ihre Stelle
export const spaltenIds = (kopf) => kopf.map((k, i) => zellText(k).trim() || "#" + i);

const LEER = { r: [], aus: [], b: {}, bh: {} };
const breiten = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
function lesen(name) {
  const w = alt.einstellungWert ? alt.einstellungWert("spalten." + name, "") : "";
  if (!w) return LEER;
  try {
    const o = typeof w === "string" ? JSON.parse(w) : w;
    return { r: Array.isArray(o.r) ? o.r : [], aus: Array.isArray(o.aus) ? o.aus : [], b: breiten(o.b), bh: breiten(o.bh) };
  } catch (e) { return LEER; }
}

// Schmaler Bildschirm (Handy): eigene Breiten
const SCHMAL = 700;
const istSchmal = () => typeof window !== "undefined" && window.innerWidth < SCHMAL;
const MIN_BREITE = 32;

// Eigene Reihenfolge auf die heutigen Spalten anwenden: bekannte nach der
// gemerkten Reihenfolge, neue gleich hinter ihrem Vorgänger aus der Grundordnung
export function ordnen(ids, r) {
  const liste = r.filter((id, i) => ids.includes(id) && r.indexOf(id) === i);
  ids.forEach((id, i) => {
    if (liste.includes(id)) return;
    let vor = -1;
    for (let j = i - 1; j >= 0; j--) { const p = liste.indexOf(ids[j]); if (p >= 0) { vor = p; break; } }
    liste.splice(vor + 1, 0, id);
  });
  return liste;
}

// → { reihe: [Spaltenindex …] (sichtbar, in eigener Reihenfolge), kopfAttr(i), knopf }
// kopfAttr(i) macht einen Spaltenkopf zum Ziehen (PC); knopf ist der kleine
// Kopf ganz rechts, der das Fenster zum Anordnen öffnet (auch für iPad und Handy).
export function useSpalten(name, kopf) {
  const ids = spaltenIds(kopf);
  const schluessel = name || "auto." + ids.slice(0, 4).join("|");
  const [stand, setStand] = useState(() => lesen(schluessel));
  const [offen, setOffen] = useState(null);
  const [zieh, setZieh] = useState(null);
  // Läuft gerade ein Breitenziehen? Dann darf der Kopf nicht als Spalte
  // verschoben werden (beides passiert am Spaltenkopf)
  const breiteZieh = useRef(null);
  const [schmal, setSchmal] = useState(istSchmal);
  useEffect(() => {
    const neu = () => setSchmal(istSchmal());
    window.addEventListener("resize", neu);
    return () => window.removeEventListener("resize", neu);
  }, []);
  // Wechselt die Liste (z. B. Kunden ↔ Lieferanten), gilt deren eigene Einstellung
  const geladen = useRef(schluessel);
  useEffect(() => {
    if (geladen.current !== schluessel) { geladen.current = schluessel; setStand(lesen(schluessel)); }
  }, [schluessel]);

  const ordnung = ordnen(ids, stand.r);
  // Mindestens eine Spalte bleibt sichtbar
  let reiheIds = ordnung.filter((id) => !stand.aus.includes(id));
  if (!reiheIds.length) reiheIds = ordnung.slice(0, 1);
  const reihe = reiheIds.map((id) => ids.indexOf(id));

  const fach = schmal ? "bh" : "b";
  const breiteVon = (id) => { const w = Number((stand[fach] || {})[id]); return w >= MIN_BREITE ? Math.round(w) : null; };

  const ablegen = (neu) => {
    setStand(neu);
    if (!alt.einstellungSetzenWert) return;
    const leer = !neu.r.length && !neu.aus.length && !Object.keys(neu.b || {}).length && !Object.keys(neu.bh || {}).length;
    alt.einstellungSetzenWert("spalten." + schluessel, leer ? "" : JSON.stringify(neu));
  };
  // Neue Breite einer Spalte (null = wieder selbstständig); speichern erst
  // beim Loslassen, damit nicht jede Mausbewegung ans Konto geht
  const breiteSetzen = (id, w, speichern) => {
    const b = { ...(stand[fach] || {}) };
    if (w == null) delete b[id]; else b[id] = Math.max(MIN_BREITE, Math.round(w));
    const neu = { ...stand, [fach]: b };
    if (speichern) ablegen(neu); else setStand(neu);
  };
  const schieben = (id, zuId) => {
    if (!id || id === zuId) return;
    const l = ordnung.filter((x) => x !== id);
    const p = zuId == null ? l.length : l.indexOf(zuId);
    l.splice(p < 0 ? l.length : p, 0, id);
    ablegen({ ...stand, r: l });
  };
  const umschalten = (id) => {
    const aus = stand.aus.includes(id) ? stand.aus.filter((x) => x !== id) : stand.aus.concat([id]);
    if (ids.every((x) => aus.includes(x))) { alt.meldung && alt.meldung("Mindestens eine Spalte bleibt sichtbar.", "warn"); return; }
    ablegen({ ...stand, r: stand.r.length ? stand.r : ordnung, aus });
  };
  // „Zurücksetzen“ setzt Reihenfolge, ausgeblendete Spalten und Breiten zurück
  // (auf PC und Handy)
  const zuruecksetzen = () => ablegen(LEER);
  const geaendert = stand.r.length > 0 || stand.aus.some((x) => ids.includes(x))
    || ids.some((x) => (stand.b || {})[x] != null || (stand.bh || {})[x] != null);

  // Ziehen direkt am Spaltenkopf (Maus); Antippen sortiert weiterhin
  const kopfAttr = (i) => ({
    draggable: true,
    "data-spalte": ids[i],
    "data-breite": breiteVon(ids[i]) || undefined,
    style: breiteVon(ids[i]) ? { width: breiteVon(ids[i]) } : undefined,
    onDragStart: (e) => {
      if (breiteZieh.current) { e.preventDefault(); return; }
      setZieh(ids[i]); try { e.dataTransfer.setData("text/plain", ids[i]); e.dataTransfer.effectAllowed = "move"; } catch (f) { /* alte Browser */ } },
    onDragOver: (e) => { if (zieh) e.preventDefault(); },
    onDrop: (e) => { e.preventDefault(); schieben(zieh, ids[i]); setZieh(null); },
    onDragEnd: () => setZieh(null),
  });

  const knopf = (
    <th className="erp-spalten-kopf" key="__spalten">
      <button type="button" className={"erp-spalten-knopf" + (geaendert ? " erp-spalten-knopf--an" : "")} data-spalten-knopf={schluessel}
        title="Spalten anordnen und ausblenden"
        onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); setOffen(offen ? null : r); }}>⋮</button>
      {offen && createPortal(<SpaltenFenster ort={offen} ordnung={ordnung} aus={stand.aus} zu={() => setOffen(null)}
        schieben={schieben} umschalten={umschalten} zuruecksetzen={zuruecksetzen} geaendert={geaendert} name={schluessel} />, document.body)}
    </th>
  );
  // Griff am rechten Rand eines Spaltenkopfs zum Einstellen der Breite.
  // Zeiger-Ereignisse, damit es mit Maus, Stift und Finger geht.
  const griff = (i) => {
    const id = ids[i];
    const runter = (e) => {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const th = e.currentTarget.closest("th");
      if (!th) return;
      const start = { x: e.clientX, w: th.getBoundingClientRect().width, bewegt: false };
      breiteZieh.current = start;
      const el = e.currentTarget;
      try { el.setPointerCapture(e.pointerId); } catch (f) { /* ältere Browser */ }
      document.body.classList.add("erp-breite-zieht");
      let letzte = start.w;
      const bewegen = (m) => {
        const dx = m.clientX - start.x;
        if (Math.abs(dx) > 2) start.bewegt = true;
        if (!start.bewegt) return;
        letzte = Math.max(MIN_BREITE, start.w + dx);
        breiteSetzen(id, letzte, false);
      };
      const los = () => {
        el.removeEventListener("pointermove", bewegen);
        el.removeEventListener("pointerup", los);
        el.removeEventListener("pointercancel", los);
        document.body.classList.remove("erp-breite-zieht");
        if (start.bewegt) {
          breiteSetzen(id, letzte, true);
          // Der Klick nach dem Ziehen soll die Liste nicht sortieren
          const schlucken = (c) => { c.stopPropagation(); c.preventDefault(); };
          window.addEventListener("click", schlucken, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("click", schlucken, { capture: true }), 80);
        }
        setTimeout(() => { breiteZieh.current = null; }, 0);
      };
      el.addEventListener("pointermove", bewegen);
      el.addEventListener("pointerup", los);
      el.addEventListener("pointercancel", los);
    };
    // Unsichtbarer Platzhalter in Breite der Spalte: „width“ allein ist für
    // Tabellen nur ein Wunsch, auf schmalen Bildschirmen schrumpft der Browser
    // die Spalte sonst wieder zusammen
    const w = breiteVon(id);
    return <>{w ? <span className="erp-breite-platz" style={{ width: Math.max(0, w - 16) }} /> : null}<span className="erp-breite-griff" data-breite-griff={id} aria-hidden="true" title="Ziehen ändert die Breite, Doppelklick stellt sie zurück"
      draggable={false}
      onPointerDown={runter}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => { e.stopPropagation(); e.preventDefault(); breiteSetzen(id, null, true); }} /></>;
  };
  return { reihe, kopfAttr, knopf, griff };
}

// Kleines Fenster unter dem Knopf: Häkchen = sichtbar, ▲▼ oder Ziehen = Reihenfolge
function SpaltenFenster({ ort, ordnung, aus, zu, schieben, umschalten, zuruecksetzen, geaendert, name }) {
  const ref = useRef(null);
  const [zieh, setZieh] = useState(null);
  useEffect(() => {
    const weg = (e) => { if (ref.current && !ref.current.contains(e.target) && !(e.target.closest && e.target.closest(".erp-spalten-knopf"))) zu(); };
    // Escape schliesst nur dieses Fenster, nicht das Fenster darunter
    const taste = (e) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); zu(); } };
    document.addEventListener("pointerdown", weg, true);
    window.addEventListener("keydown", taste, true);
    return () => { document.removeEventListener("pointerdown", weg, true); window.removeEventListener("keydown", taste, true); };
  }, [zu]);
  // Nie breiter als der Bildschirm und nie über den Rand hinaus
  const breite = Math.min(280, window.innerWidth - 16);
  const links = Math.max(8, Math.min(ort.right - breite, window.innerWidth - breite - 8));
  // Wenig Platz unter dem Knopf: Fenster nach oben aufgehen lassen
  const hoch = Math.min(480, 90 + ordnung.length * 34);
  const unten = window.innerHeight - ort.bottom - 12;
  const oben = unten >= Math.min(hoch, 320) || ort.top < unten ? ort.bottom + 4 : Math.max(8, ort.top - 4 - Math.min(hoch, ort.top - 12));
  const titel = (id) => (id[0] === "#" ? "(ohne Titel)" : id);
  return (
    <div className="erp-spalten-fenster" ref={ref} data-spalten-fenster={name} style={{ left: links, top: oben, width: breite, maxHeight: window.innerHeight - oben - 8 }}>
      <div className="erp-spalten-fenster__titel">Spalten <small>ziehen oder ▲▼ zum Anordnen · Breite: am Rand des Spaltenkopfs ziehen</small></div>
      <ul>
        {ordnung.map((id, i) => (
          <li key={id} draggable data-spalte-eintrag={id} className={zieh === id ? "zieht" : ""}
            onDragStart={(e) => { setZieh(id); try { e.dataTransfer.setData("text/plain", id); } catch (f) { /* alte Browser */ } }}
            onDragOver={(e) => { if (zieh) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); schieben(zieh, id); setZieh(null); }}
            onDragEnd={() => setZieh(null)}>
            <span className="erp-spalten-griff" aria-hidden="true">⠿</span>
            <label><input type="checkbox" checked={!aus.includes(id)} onChange={() => umschalten(id)} /> <span>{titel(id)}</span></label>
            <button type="button" title="Nach vorne" disabled={i === 0} onClick={() => schieben(id, ordnung[i - 1])}>▲</button>
            <button type="button" title="Nach hinten" disabled={i === ordnung.length - 1} onClick={() => schieben(id, i + 2 < ordnung.length ? ordnung[i + 2] : null)}>▼</button>
          </li>))}
      </ul>
      <div className="erp-spalten-fenster__fuss">
        <button type="button" className="knopf" disabled={!geaendert} data-spalten-zurueck onClick={zuruecksetzen}>Zurücksetzen</button>
        <button type="button" className="knopf knopf--haupt" onClick={zu}>Fertig</button>
      </div>
    </div>
  );
}
