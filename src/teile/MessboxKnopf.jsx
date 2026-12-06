// Messbox (Metro Mux4) im Prüfprotokoll: verbinden, Gerät wählen, messen.
// Ganz ohne Winmux (seit 1.1098.0). Nur in Chrome/Edge am PC sichtbar,
// das iPad kann keine USB-Box lesen.
import { useEffect, useState } from "react";
import { alt } from "../bruecke.jsx";
import { hatSerial, messboxAbo, messboxZustand, messboxStill, messboxVerbinden, messboxTrennen,
  geraetWaehlen, jetztMessen, namenLesen, namenAblegen, kanalName, ohneFeldMelden } from "./messbox.js";

export default function MessboxKnopf() {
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
  const namen = z.namen;

  const benennen = async () => {
    const e = await alt.dialogFelder({
      titel: "Messbox: Messmittel an den Anschlüssen", bestaetigen: "Speichern",
      felder: [1, 2, 3, 4].map((k) => ({ name: "k" + k, label: "Anschluss " + k, wert: namen[k] || "" })),
    });
    if (!e) return;
    namenAblegen({ 1: e.k1 || "", 2: e.k2 || "", 3: e.k3 || "", 4: e.k4 || "" });
  };

  if (z.zustand !== "an") {
    return (
      <span className="mbx">
        <button type="button" className="knopf knopf--klein" id="mbx-verbinden"
          title="Messbox (Metro Mux4) direkt verbinden, ohne Winmux"
          onClick={() => messboxVerbinden()}>📏 Messbox verbinden</button>
        {z.text ? <span className="klein mbx-fehler" id="mbx-text">{z.text}</span> : null}
      </span>
    );
  }
  const letzter = z.letzter && Date.now() - z.letzter.zeit < 60000 ? z.letzter : null;
  return (
    <span className="mbx">
      <span className="mbx-punkt" title="Messbox verbunden" />
      <select className="mbx-wahl" id="mbx-wahl" value={z.wahl} title="Welches Messmittel? „Alle“: jedes sendet mit seiner Taste. Mit einem gewählten Gerät misst auch das Fusspedal."
        onChange={(e) => geraetWaehlen(e.target.value)}>
        <option value="alle">Alle Messmittel</option>
        {[1, 2, 3, 4].map((k) => <option key={k} value={String(k)}>{k} · {kanalName(k)}</option>)}
      </select>
      {z.wahl !== "alle" ? <button type="button" className="knopf knopf--klein" id="mbx-messen" onClick={() => jetztMessen()}>Messen</button> : null}
      <button type="button" className="knopf knopf--klein" title="Messmittel an den Anschlüssen benennen" onClick={benennen}>⚙</button>
      <button type="button" className="knopf knopf--klein" title="Messbox trennen (z. B. um Winmux zu nutzen)" onClick={() => messboxTrennen()}>✕</button>
      {letzter ? <span className="klein" id="mbx-letzter">{kanalName(letzter.kanal)}: {letzter.wert}</span> : null}
      {z.text ? <span className="klein mbx-fehler" id="mbx-text">{z.text}</span> : null}
    </span>
  );
}
