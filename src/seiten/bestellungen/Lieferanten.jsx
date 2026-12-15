// =================================================================
//  BESTELLUNGEN · Reiter „Lieferanten“
//  Das Fenster zum Anpassen (Adresse, Bestellweg, Mail) ist noch im
//  alten Programm: lieferantDialog.
// =================================================================
import { alt, useDaten, useSpeicherWert } from "../../bruecke.jsx";
import { passtWoerter } from "../../teile/Suchfeld.jsx";
import { Leiste, NeuKnopf, Karte, Logo, Symbolknopf, Zeichen, Leer, Laedt, Fehler } from "./teile.jsx";
import { logoOeffnen } from "./LogoFenster.jsx";
import { kontakteOeffnen, kontakteUebersicht } from "./Kontakte.jsx";

// nurKleider (seit 1.1257.0, Patrick: „mach hier eine separate Lieferantenliste
// nur für Kleider“): dieselbe Liste unter Einstellungen → Arbeitskleider, nur
// Lieferanten mit Vermerk kleider. Keine eigene Tabelle, damit Bestellungen
// weiterlaufen; „Aus Liste nehmen“ löscht nicht, es nimmt nur den Vermerk weg.
export default function Lieferanten({ auffrischen, behaelter, nurKleider }) {
  const best = alt.best;
  const [suche, setSuche] = useSpeicherWert(best, nurKleider ? "bkLiefSuche" : "liefSuche", auffrischen);
  const schreiben = alt.darfSchreiben();
  const { daten: alle, fehler, neu } = useDaten(() => alt.ladeLieferanten(), [auffrischen]);
  const liste = alle && (nurKleider ? alle.filter((l) => l.kleider) : alle);
  const dialog = (l) => alt.lieferantDialog(l, behaelter, nurKleider ? { kleider: true, fertig: neu } : undefined);
  // Kontakte und Besuche je Lieferant (seit 1.371.0); fehlt die Tabelle, bleibt es leer
  const { daten: kontakte, neu: kontakteNeu } = useDaten(() => kontakteUebersicht().catch(() => ({})), [auffrischen]);

  const leiste = <Leiste suchId="lf-suche" suche={suche} setSuche={setSuche}
    platzhalter="Lieferant suchen"
    knopf={schreiben && <>
      {nurKleider && alle && <button className="knopf" id="lf-dazu" onClick={() => kleiderDazu(alle, neu)}>
        Aus Bestellungen hinzufügen</button>}
      <NeuKnopf id="lf-neu" text="Neuer Lieferant" onClick={() => dialog(null)} /></>} />;
  if (fehler && !liste) return <>{leiste}<Fehler fehler={fehler} /></>;
  if (!liste) return <>{leiste}<Laedt /></>;
  const gefiltert = liste.filter((l) => passtWoerter(suche, [l.name, l.email, l.adresse, l.website,
    l.bestellweg === "mail" ? "Bestellung per Mail" : "Über Website"]));

  return (
    <>
      {leiste}
      <Karte titel={nurKleider ? "Lieferanten für Kleider" : "Lieferanten"} zahl={gefiltert.length}>
        {gefiltert.length
          ? <div className="bs-liefliste">
              {gefiltert.map((l) => (
                <div key={l.id} className="bs-lief">
                  {/* Tipp aufs Logo: automatisch, eigenes Bild oder keins */}
                  <Logo lief={l} name={l.name} onClick={schreiben ? () => logoOeffnen(l, neu) : undefined} />
                  <div className="bs-lief__text">
                    <div className="bs-lief__name">{l.website
                      ? <a className="lieferantlink" href={l.website} target="_blank" rel="noopener">
                          {l.name}<Zeichen name="aussen" groesse={13} /></a>
                      : l.name}</div>
                    <div className="bs-lief__info">
                      {l.email && <a href={"mailto:" + l.email}><Zeichen name="mail" groesse={13} />{l.email}</a>}
                      {l.adresse && <span>{String(l.adresse).replace(/\s*\n\s*/g, ", ")}</span>}
                    </div>
                    <KontakteKnopf l={l} je={kontakte && kontakte[l.id]} fertig={kontakteNeu} />
                  </div>
                  <span className={"bs-chip " + (l.bestellweg === "mail" ? "bs-chip--mail" : "bs-chip--still")}>
                    {l.bestellweg === "mail" ? "Bestellung per Mail" : "Über Website"}</span>
                  {schreiben &&
                    <div className="bs-pos__aktionen">
                      <Symbolknopf zeichen="stift" text="Anpassen" data-lf={l.id}
                        onClick={() => dialog(l)} />
                      {nurKleider
                        ? <Symbolknopf zeichen="weg" text="Aus Kleider-Liste nehmen" data-lfraus={l.id}
                            onClick={() => kleiderRaus(l, neu)} />
                        : <Symbolknopf zeichen="muell" text="Löschen" gefahr data-lfweg={l.id}
                            data-name={l.name} onClick={() => loeschen(l, behaelter)} />}
                    </div>}
                </div>
              ))}
            </div>
          : <Leer text={suche.trim()
              ? 'Nichts gefunden zu "' + suche + '".' : nurKleider
                ? "Noch keine Kleider-Lieferanten. Mit „Aus Bestellungen hinzufügen“ oder „Neuer Lieferant“ ergänzen."
                : "Noch keine Lieferanten angelegt."} />}
      </Karte>
    </>
  );
}

// Kontaktpersonen und Besuche (Wunsch Patrick 3. November 2026)
function KontakteKnopf({ l, je, fertig }) {
  const k = (je && je.kontakte) || 0;
  const teile = [k ? k + (k === 1 ? " Kontakt" : " Kontakte") : "Kontakte"];
  if (je && je.letzter) teile.push("letzter Besuch " + je.letzter.split("-").reverse().join("."));
  return (
    <button type="button" className={"bs-lief__kontakte" + (k || (je && je.besuche) ? " bs-lief__kontakte--da" : "")}
      data-lfkontakte={l.id} onClick={() => kontakteOeffnen(l, fertig)}>
      <Zeichen name="person" groesse={13} />{teile.join(" · ")}</button>
  );
}

// Vermerk „Kleider“ setzen bzw. wegnehmen; Zurück mit Strg + Z
async function kleiderVermerk(l, wert) {
  const { data, error } = await alt.db.from("suppliers").update({ kleider: wert }).eq("id", l.id).select("id");
  if (error) {
    alt.meldung(/kleider/i.test(error.message || "")
      ? "In der Datenbank fehlt noch sql/lieferanten-kleider.sql." : alt.fehlertext(error), "fehler");
    return false;
  }
  if (!(data || []).length) { alt.meldung("Nichts geändert. Vermutlich fehlen die Rechte in der Datenbank.", "fehler"); return false; }
  alt.merkeSchritt((wert ? "Kleider-Lieferant " : "Aus Kleider-Liste: ") + l.name,
    [alt.rueckSetz("suppliers", { kleider: !wert }, { id: l.id })]);
  return true;
}

async function kleiderDazu(alle, fertig) {
  const uebrig = alle.filter((l) => !l.kleider);
  if (!uebrig.length) { alt.meldung("Alle Lieferanten stehen schon in der Kleider-Liste."); return; }
  const w = await alt.dialogFelder({
    titel: "Lieferant aus Bestellungen hinzufügen",
    felder: [{ name: "id", label: "Lieferant", pflicht: true, wert: "",
      auswahl: [["", "– wählen –"], ...uebrig.map((l) => [l.id, l.name])] }],
    bestaetigen: "Hinzufügen" });
  const l = w && uebrig.find((x) => x.id === w.id);
  if (!l) return;
  if (await kleiderVermerk(l, true)) { alt.meldung(l.name + " ist jetzt Kleider-Lieferant.", "gut"); fertig(); }
}

async function kleiderRaus(l, fertig) {
  if (!await alt.nachfragen({ titel: "Aus Kleider-Liste nehmen?",
    text: '"' + l.name + '" bleibt bei den Bestellungen, steht aber nicht mehr bei den Arbeitskleidern.',
    bestaetigen: "Herausnehmen" })) return;
  if (await kleiderVermerk(l, false)) { alt.meldung("Herausgenommen.", "gut"); fertig(); }
}

async function loeschen(l, behaelter) {
  const ok = await alt.nachfragen({
    titel: "Lieferant löschen",
    text: '"' + l.name + '" wird gelöscht. Artikel und Bestellungen '
        + "bleiben, sie haben danach keinen Lieferanten mehr.",
    bestaetigen: "Löschen", gefahr: true });
  if (!ok) return;

  // Verweise lösen, damit das Löschen nicht scheitert
  const db = alt.db;
  const vorher = await alt.rueckSichern("suppliers", { id: l.id });
  const artikel = (await alt.rueckSichern("articles", { supplier_id: l.id })).map((x) => x.id);
  const positionen = (await alt.rueckSichern("order_items", { supplier_id: l.id })).map((x) => x.id);
  await db.from("articles").update({ supplier_id: null }).eq("supplier_id", l.id);
  await db.from("order_items").update({ supplier_id: null }).eq("supplier_id", l.id);

  const r = await db.from("suppliers").delete().eq("id", l.id).select();
  if (r.error) alt.meldung(alt.fehlertext(r.error), "fehler");
  else if ((r.data || []).length === 0)
    alt.meldung("Nichts gelöscht. Vermutlich fehlen die Rechte in der Datenbank.", "fehler");
  else {
    // Zurück: erst der Lieferant, dann die Verweise wieder auf ihn
    alt.merkeSchritt("Löschen von " + l.name, [alt.rueckRein("suppliers", vorher)]
      .concat([alt.rueckSetz("articles", { supplier_id: l.id }, { id: artikel }),
        alt.rueckSetz("order_items", { supplier_id: l.id }, { id: positionen })]));
    alt.meldung("Lieferant gelöscht.");
  }
  alt.seiteBestellungen(behaelter);
}
