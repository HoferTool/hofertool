// =================================================================
//  FORTSCHRITT
//  Wie stehen die Aufträge zeitlich? Für jeden laufenden Auftrag
//  wird verglichen, wie viel bis heute hätte fertig sein sollen und
//  wie viel es wirklich ist (alt.fortschrittRechnen, das auch der
//  Pad Mode braucht). Die Abweichung in Stück wird über die
//  Tagesleistung in Tage umgerechnet.
//
//  Aufträge und Parks kommen aus den Grunddaten der Produktion
//  (plan.auftraege, prod.parks), damit nichts doppelt geladen wird.
// =================================================================
import { useEffect, useRef, useState } from "react";
import { alt, useGemerkt } from "../../bruecke.jsx";

// Die Auswahl bleibt beim Seitenwechsel stehen
const gemerkt = { park: "alle", nur: "alle" };

const NUR = [["alle", "Alle Maschinen"], ["verzug", "Nur im Verzug"], ["vorsprung", "Nur voraus"]];

const tagText = (t) => (t > 0 ? "+" : "") + t.toFixed(1).replace(".", ",") + " Tage";

function Balken({ tage, schlimmste }) {
  const breite = (Math.min(1, Math.abs(tage) / schlimmste) * 100).toFixed(1) + "%";
  const minus = tage < 0;
  return (
    <div className="fo-balken">
      <div className="fo-balken__links">
        {minus && <span className="fo-stab fo-stab--minus" style={{ width: breite }} />}
      </div>
      <div className="fo-balken__mitte" />
      <div className="fo-balken__rechts">
        {!minus && <span className="fo-stab fo-stab--plus" style={{ width: breite }} />}
      </div>
    </div>
  );
}

export default function Fortschritt({ neuLaden }) {
  const [park, setPark] = useState(gemerkt.park);
  const [nur, setNur] = useState(gemerkt.nur);
  useGemerkt(gemerkt, { park, nur });

  // Das Auftragsfenster frischt nach dem Speichern sonst die Planwand
  // auf. Hier soll stattdessen der Fortschritt neu laden.
  const ziel = useRef(null);
  useEffect(() => {
    const el = ziel.current;
    if (el) el.nachPlanAenderung = () => { if (el.isConnected) neuLaden(); };
  }, [neuLaden]);

  const auftraege = alt.plan.auftraege || [];
  const parks = alt.prod.parks || [];
  const parkPlatz = (id) => (parks.findIndex((p) => p.id === id) + 1) || 99;
  const heute = alt.isoDatum(new Date());

  // Eine Zeile je Maschine (seit 1.1287.0, Patrick 17. Dezember 2026:
  // „nicht alle Maschinen drauf, z. B. 2. Hanwha fehlt … Macodel ist 2x
  // drauf“). Vorher war es eine Zeile je Auftrag: Maschinen ohne laufenden
  // Auftrag oder ohne Fertigungsmenge fehlten, und eine Maschine mit einem
  // laufenden und einem überfälligen geplanten Auftrag stand doppelt da.
  // Jetzt zählt je Maschine der laufende Auftrag (sonst der rüstende, sonst
  // der älteste überfällige); überfällige dahinter stehen klein darunter.
  const zeilen = (alt.prod.maschinen || [])
    .filter((m) => park === "alle" || m.park_id === park)
    .map((m) => {
      const offen = auftraege.filter((j) => j.machine_id === m.id && !j.ended_at
        && j.plan_status !== "fertig");
      const nachStart = (a, c) => String(a.planned_from || "").localeCompare(String(c.planned_from || ""));
      const laeuft = offen.filter((j) => j.plan_status === "laeuft").sort(nachStart);
      const ruesten = offen.filter((j) => j.plan_status === "ruesten").sort(nachStart);
      const ueberfaellig = offen.filter((j) => j.plan_status !== "laeuft" && j.plan_status !== "ruesten"
        && j.planned_from && j.planned_from < heute).sort(nachStart);
      const j = laeuft[0] || ruesten[0] || ueberfaellig[0] || null;
      const r = j ? alt.fortschrittRechnen(j) : null;
      const warten = ueberfaellig.filter((w) => w !== j);
      return { m, j, r, warten };
    })
    .filter((x) => nur === "alle"
      || (nur === "verzug" && x.r && x.r.tage < -0.5)
      || (nur === "vorsprung" && x.r && x.r.tage > 0.5))
    // Reihenfolge der Planwand: erst der Park, dann die Maschine
    .sort((a, c) => (parkPlatz(a.m.park_id) - parkPlatz(c.m.park_id))
      || ((Number(a.m.sort_order) || 0) - (Number(c.m.sort_order) || 0))
      || String(a.m.name || "").localeCompare(String(c.m.name || ""), "de"));

  const mitWert = zeilen.filter((x) => x.r);
  const schlimmste = Math.max(2, ...mitWert.map((x) => Math.abs(x.r.tage)));
  const imVerzug = mitWert.filter((x) => x.r.tage < -0.5).length;
  const imPlan = mitWert.filter((x) => Math.abs(x.r.tage) <= 0.5).length;
  const voraus = mitWert.filter((x) => x.r.tage > 0.5).length;

  // Was steht bei einer Maschine ohne Rechnung?
  const ohneText = (j) => !j ? "kein Auftrag offen"
    : (j.plan_status === "ruesten" ? "wird gerüstet"
      : (j.plan_status === "laeuft" ? "läuft, ohne Fertigungsmenge im Auftrag" : "noch nicht fällig"));

  return (
    <div ref={ziel} className="react-seite">
      <div className="fo-zahlen">
        <div className="fo-zahl fo-zahl--minus"><span>{imVerzug}</span>im Verzug</div>
        <div className="fo-zahl"><span>{imPlan}</span>im Plan</div>
        <div className="fo-zahl fo-zahl--plus"><span>{voraus}</span>voraus</div>
      </div>

      <div className="fo-filter">
        <select id="fo-park" value={park} onChange={(e) => setPark(e.target.value)}>
          <option value="alle">Alle Parks</option>
          {parks.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select id="fo-nur" value={nur} onChange={(e) => setNur(e.target.value)}>
          {NUR.map(([w, t]) => <option key={w} value={w}>{t}</option>)}
        </select>
      </div>

      {zeilen.length
        ? <section className="karte">
            <div className="fo-kopf"><span>Maschine / Auftrag</span>
              <span className="fo-kopf__mitte">Verzug ← im Plan → Vorsprung</span>
              <span className="rechts">Tage</span></div>
            {zeilen.map(({ m, j, r, warten }) => (
              <div key={m.id} className={"fo-zeile" + (r ? "" : " fo-zeile--leer")}
                data-fomaschine={m.machine_number || m.id} data-fojob={j ? j.id : undefined}
                onClick={() => { if (j) alt.planAuftragDialog(j, ziel.current); }}>
                <div className="fo-wer">
                  <span>{m.machine_number && <b className="fo-mnr">{m.machine_number}</b>} {m.name || ""}</span>
                  <span className="klein">
                    {j && <strong>{j.job_number || ""}</strong>}
                    {j && r && (r.art === "nichtgestartet"
                      ? (j.plan_status === "ruesten" ? " · wird gerüstet" : " · noch nicht gestartet")
                      : " · " + alt.zahlText(j.stand || 0) + " von "
                        + alt.zahlText(j.target_quantity || 0) + " Stück")}
                    {!r && <>{j ? " · " : ""}{ohneText(j)}</>}
                  </span>
                  {warten.length > 0 && <span className="klein fo-warten">
                    wartet: {warten.map((w) => (w.job_number || "") + " (Start "
                      + alt.kurzDatum(w.planned_from) + ")").join(", ")}</span>}
                </div>
                {r ? <Balken tage={r.tage} schlimmste={schlimmste} /> : <div className="fo-balken" />}
                {r ? <div className={"fo-tage" + (r.tage < -0.5 ? " fo-tage--minus"
                  : (r.tage > 0.5 ? " fo-tage--plus" : ""))}>
                  {tagText(r.tage)}
                  {r.art === "laeuft" && !!r.stueck &&
                    <span className="klein">{(r.stueck > 0 ? "+" : "") + alt.zahlText(r.stueck)} Stk</span>}
                </div> : <div className="fo-tage">–</div>}
              </div>
            ))}
          </section>
        : <p className="hinweis">Keine Maschine in dieser Auswahl.</p>}

      <p className="klein">Gerechnet wird aus Fertigungsmenge und geplanten Tagen die
        Tagesleistung. Daraus ergibt sich, wie viele Stück bis heute fertig sein
        sollten. Die Abweichung wird über dieselbe Tagesleistung in Tage
        umgerechnet. Ging ein Auftrag früher los als geplant, zählt der echte
        Start. Ist auf einer Maschine nichts am Laufen, zählt ein überfälliger
        Auftrag mit den vergangenen Arbeitstagen als Verzug; wartet er hinter
        einem laufenden, steht er nur klein darunter.</p>
    </div>
  );
}
