// Spalten je Liste selbst anordnen und ausblenden, je Person gemerkt und
// damit auf allen Geräten gleich (Wunsch Patrick 9. Dezember 2026: „ich will
// die spalteneinteilung mit benutzermerkung selber anordnen können, in allen
// suchleisten, und bestimmen, welche spalten ich nicht angezeigt haben möchte“).
//
// Eine Spalte erkennt man an ihrem Titel, nicht an der Stelle: so bleibt die
// eigene Reihenfolge, auch wenn eine Liste später eine Spalte dazubekommt
// (neue Spalten erscheinen dort, wo sie vorgesehen sind).
// Gespeichert als Einstellung „spalten.<liste>“ = {"r":[Titel …],"aus":[Titel …]}.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { zellText } from "../../teile/sortieren.js";
import { alt } from "../../bruecke.jsx";

// Kennung je Spalte; Spalten ohne Titel (z. B. Häkchen) bekommen ihre Stelle
export const spaltenIds = (kopf) => kopf.map((k, i) => zellText(k).trim() || "#" + i);

function lesen(name) {
  const w = alt.einstellungWert ? alt.einstellungWert("spalten." + name, "") : "";
  if (!w) return { r: [], aus: [] };
  try {
    const o = typeof w === "string" ? JSON.parse(w) : w;
    return { r: Array.isArray(o.r) ? o.r : [], aus: Array.isArray(o.aus) ? o.aus : [] };
  } catch (e) { return { r: [], aus: [] }; }
}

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

  const ablegen = (neu) => {
    setStand(neu);
    if (!alt.einstellungSetzenWert) return;
    alt.einstellungSetzenWert("spalten." + schluessel, neu.r.length || neu.aus.length ? JSON.stringify(neu) : "");
  };
  const schieben = (id, zuId) => {
    if (!id || id === zuId) return;
    const l = ordnung.filter((x) => x !== id);
    const p = zuId == null ? l.length : l.indexOf(zuId);
    l.splice(p < 0 ? l.length : p, 0, id);
    ablegen({ r: l, aus: stand.aus });
  };
  const umschalten = (id) => {
    const aus = stand.aus.includes(id) ? stand.aus.filter((x) => x !== id) : stand.aus.concat([id]);
    if (ids.every((x) => aus.includes(x))) { alt.meldung && alt.meldung("Mindestens eine Spalte bleibt sichtbar.", "warn"); return; }
    ablegen({ r: stand.r.length ? stand.r : ordnung, aus });
  };
  const zuruecksetzen = () => ablegen({ r: [], aus: [] });
  const geaendert = stand.r.length > 0 || stand.aus.some((x) => ids.includes(x));

  // Ziehen direkt am Spaltenkopf (Maus); Antippen sortiert weiterhin
  const kopfAttr = (i) => ({
    draggable: true,
    "data-spalte": ids[i],
    onDragStart: (e) => { setZieh(ids[i]); try { e.dataTransfer.setData("text/plain", ids[i]); e.dataTransfer.effectAllowed = "move"; } catch (f) { /* alte Browser */ } },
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
  return { reihe, kopfAttr, knopf };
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
      <div className="erp-spalten-fenster__titel">Spalten <small>ziehen oder ▲▼ zum Anordnen</small></div>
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
