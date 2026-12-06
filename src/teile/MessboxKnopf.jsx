// Messmittel-Leiste links neben dem Prüfprotokoll: Messbox (Metro Mux4)
// verbinden und das Messmittel wählen, ganz ohne Winmux (seit 1.1098.0).
// Seit 1.1099.0 (Patrick 6. Dezember 2026: „Alle Messmittel raus … die
// Funktion immer links neben Blatt einblenden, ohne Dropdown, sollen alle
// dort aufgelistet sein“) eine feste Liste statt Auswahlfeld.
// Nur in Chrome/Edge am PC, das iPad kann keine USB-Box lesen.
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { hatSerial, messboxAbo, messboxZustand, messboxStill, messboxVerbinden, messboxTrennen,
  geraetWaehlen, jetztMessen, namenLesen, namenAblegen, kanalName, ohneFeldMelden } from "./messbox.js";

export default function MessboxLeiste() {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!hatSerial()) return undefined;
    const weg = messboxAbo(() => setN((n) => n + 1));
    ohneFeldMelden((r) => alt.meldung(kanalName(r.kanal) + ": " + r.wert + " – zuerst ein Messfeld antippen.", "warn"));
    messboxStill();
    return () => { weg(); };
  }, []);
  if (!hatSerial()) return null;
  const z = messboxZustand();
  const an = z.zustand === "an";

  const benennen = async () => {
    const namen = namenLesen();
    const e = await alt.dialogFelder({
      titel: "Messmittel an der Messbox", bestaetigen: "Speichern",
      felder: [1, 2, 3, 4].map((k) => ({ name: "k" + k, label: "Anschluss " + k, wert: namen[k] || "" })),
    });
    if (!e) return;
    namenAblegen({ 1: e.k1 || "", 2: e.k2 || "", 3: e.k3 || "", 4: e.k4 || "" });
  };
  const letzter = z.letzter && Date.now() - z.letzter.zeit < 60000 ? z.letzter : null;

  return (
    // Hülle hält den Platz im Raster; die Leiste selbst bleibt beim Rollen
    // stehen (fixed, waagrecht an der Stelle der Hülle), weil „sticky“ hier
    // wegen des rollenden body nicht greift.
    <div className="mbx-platz"><aside className="mbx-leiste" id="mbx-leiste">
      <div className="mbx-titel">{an ? <span className="mbx-punkt" title="Messbox verbunden" /> : null}Messmittel
        <button type="button" className="mbx-klein" title="Messmittel an den Anschlüssen benennen" onClick={benennen}>⚙</button></div>
      {[1, 2, 3, 4].map((k) => (
        <button key={k} type="button" data-mbx={k} disabled={!an}
          className={"mbx-geraet" + (an && z.wahl === String(k) ? " mbx-geraet--an" : "")}
          onClick={() => geraetWaehlen(String(k))}>
          <b>{k}</b> {kanalName(k)}
        </button>
      ))}
      {an ? <>
        <button type="button" className="knopf knopf--klein" id="mbx-messen" onClick={() => jetztMessen()}>Messen</button>
        {letzter ? <div className="klein" id="mbx-letzter">{kanalName(letzter.kanal)}: <b>{letzter.wert}</b></div> : null}
        <button type="button" className="mbx-klein mbx-trennen" title="Messbox trennen (z. B. um Winmux zu nutzen)" onClick={() => messboxTrennen()}>Trennen</button>
      </> : <button type="button" className="knopf knopf--klein" id="mbx-verbinden"
        title="Messbox (Metro Mux4) direkt verbinden, ohne Winmux" onClick={() => messboxVerbinden()}>📏 Verbinden</button>}
      {z.text ? <div className="klein mbx-fehler" id="mbx-text">{z.text}</div> : null}
    </aside></div>
  );
}
