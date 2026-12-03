// =================================================================
//  ABGLEICH HOCO NR. ↔ ERP-ARTIKEL (seit 1.1050.0, Patrick 3. Dezember
//  2026, Variante A: „zuerst die Liste der Abweichungen, dann ist das ERP
//  führend“). Zeigt je HOCO Nr. die Angaben (Artikel, Zeichnung, Index,
//  Material), die im Fenster HOCO Nr. anders stehen als im ERP-Artikel.
//  Je Zeile oder für alle sichtbaren wählt man, welcher Wert gilt.
//  Einseitig leere Felder lassen sich mit einem Knopf ergänzen.
// =================================================================
import { useEffect, useState } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { Tabelle, Suche, passt } from "./teile.jsx";
import { schreibenPruefen } from "../../daten/erpRechte.js";
import { GLEICHE_FELDER, feldName, abweichungen, hocoTeileLesen, abweichungLoesen, laengenAusErp, laengeAusErpSetzen } from "../../daten/hocoErp.js";

export function hocoAbgleichOeffnen(neu) {
  fensterOeffnen((zu) => <HocoAbgleich neu={neu} zu={zu} />);
}

const ART_TEXT = { beide: "verschieden", nur_hoco: "nur HoferTool", nur_erp: "nur ERP" };

// ERP-Artikel frisch lesen (Hofer und Rohmaterial), damit die Liste den
// Stand nach jeder Wahl zeigt
async function erpArtikelLesen() {
  const alle = [];
  for (let ab = 0; ab < 100000; ab += 1000) {
    const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("id, art, nr, idx, bezeichnung, zeichnung, daten")
      .in("art", ["hofer", "rohmaterial"]).order("id").range(ab, ab + 999), 15000, "ERP-Artikel lesen");
    if (r.error) throw r.error;
    alle.push(...(r.data || []));
    if ((r.data || []).length < 1000) break;
  }
  return alle;
}

function HocoAbgleich({ neu, zu }) {
  const [liste, setListe] = useState(null);
  // HOCO Nr. ohne Länge, deren ERP-Text eine hat (Patrick 3. Dezember 2026)
  const [laengen, setLaengen] = useState([]);
  const [fehler, setFehler] = useState("");
  const [feld, setFeld] = useState("");
  const [art, setArt] = useState("");
  const [suche, setSuche] = useState("");
  const [laeuft, setLaeuft] = useState("");
  const laden = async () => {
    try {
      const [teile, artikel] = await Promise.all([hocoTeileLesen(), erpArtikelLesen()]);
      setListe(abweichungen(teile, artikel));
      setLaengen(laengenAusErp(teile, artikel));
      setFehler("");
    } catch (f) { setFehler(alt.fehlertext(f)); }
  };
  useEffect(() => { laden(); }, []);

  const sichtbar = (liste || []).filter((x) => (!feld || x.feld === feld) && (!art || x.art === art)
    && passt(suche, [x.nr, x.hoco, x.erp].join(" ")));

  // Mehrere Zeilen auf einmal; ein Rückgängig-Schritt für alles
  const loesen = async (zeilen, gilt) => {
    if (!zeilen.length) return;
    if (zeilen.length > 1) {
      const ok = await alt.nachfragen({ titel: "Abgleich",
        text: alt.zahlText(zeilen.length) + " Angaben: " + (gilt === "erp" ? "der Wert aus dem ERP" : "der Wert aus dem HoferTool") + " gilt. Weiter?",
        bestaetigen: "Übernehmen" });
      if (!ok) return;
    }
    const schritte = [];
    let fehlt = 0;
    try {
      if (zeilen.some((x) => gilt === "hoco" || x.feld === "index_nr")) await schreibenPruefen(["artikel", "stamm"]);
      for (let i = 0; i < zeilen.length; i++) {
        setLaeuft((i + 1) + " / " + zeilen.length);
        try { await abweichungLoesen(zeilen[i], gilt, schritte); } catch (f) { fehlt++; alt.fehlerMerken("HOCO-ERP-Abgleich " + zeilen[i].nr, alt.fehlertext(f)); }
      }
    } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
    setLaeuft("");
    if (schritte.length) alt.merkeSchritt("Abgleich HOCO Nr. / ERP", schritte);
    alt.meldung(fehlt ? alt.zahlText(zeilen.length - fehlt) + " übernommen, " + fehlt + " nicht (siehe Fehlerprotokoll)."
      : alt.zahlText(zeilen.length) + " übernommen.", fehlt ? "warn" : "gut");
    await laden();
    if (neu) neu();
  };
  // Einseitig leere Felder: die leere Seite bekommt den Wert der anderen
  const leereErgaenzen = async () => {
    const zeilen = sichtbar.filter((x) => x.art !== "beide");
    if (!zeilen.length) return;
    const ok = await alt.nachfragen({ titel: "Leere Felder ergänzen",
      text: alt.zahlText(zeilen.length) + " leere Angaben mit dem Wert der anderen Seite füllen? Bestehende Werte bleiben.",
      bestaetigen: "Ergänzen" });
    if (!ok) return;
    const schritte = [];
    try { await schreibenPruefen(["artikel", "stamm"]); } catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); return; }
    for (let i = 0; i < zeilen.length; i++) {
      setLaeuft((i + 1) + " / " + zeilen.length);
      try { await abweichungLoesen(zeilen[i], zeilen[i].art === "nur_erp" ? "erp" : "hoco", schritte); }
      catch (f) { alt.fehlerMerken("HOCO-ERP-Abgleich " + zeilen[i].nr, alt.fehlertext(f)); }
    }
    setLaeuft("");
    if (schritte.length) alt.merkeSchritt("Leere Felder HOCO Nr. / ERP", schritte);
    alt.meldung(alt.zahlText(schritte.length) + " ergänzt.", "gut");
    await laden();
    if (neu) neu();
  };

  const laengenUebernehmen = async () => {
    const ok = await alt.nachfragen({ titel: "Länge aus dem ERP",
      text: alt.zahlText(laengen.length) + " HOCO Nr. ohne Länge bekommen die Länge aus dem Text ihres ERP-Artikels. Sie stehen danach auf „prüfen“. Vorhandene Längen bleiben.",
      bestaetigen: "Übernehmen" });
    if (!ok) return;
    let n = 0;
    for (let i = 0; i < laengen.length; i++) {
      setLaeuft((i + 1) + " / " + laengen.length);
      try { if (await laengeAusErpSetzen(laengen[i])) n++; } catch (f) { alt.fehlerMerken("Länge aus ERP " + laengen[i].nr, alt.fehlertext(f)); }
    }
    setLaeuft("");
    alt.meldung(alt.zahlText(n) + " Längen eingetragen.", "gut");
    await laden();
  };

  const zaehl = (f, a) => (liste || []).filter((x) => (!f || x.feld === f) && (!a || x.art === a)).length;
  return (
    <div className="dialog erp-fenster erp-fenster--gross hoco-abgleich" role="dialog" data-hoco-abgleich="">
      <h2>Abgleich HOCO Nr. ↔ ERP-Artikel</h2>
      <p className="klein">Diese Angaben stehen im Fenster HOCO Nr. anders als im ERP-Artikel. Wähle je Zeile, welcher Wert gilt.
        Ab jetzt ist der ERP-Artikel führend, Änderungen gehen auf beide Seiten. Länge, Maschinentypen und Stückzeit gibt es nur im HoferTool, sie bleiben dort.</p>
      {fehler && <div className="karte karte--fehler"><p>{fehler}</p></div>}
      {!liste && !fehler && <div className="laedt">Wird geladen …</div>}
      {liste && (liste.mehrfach || []).length > 0 && <div className="karte karte--warnung hoco-abgleich__laenge" data-abgleich-mehrfach={liste.mehrfach.length}>
        <p><b>Mehrfach im ERP:</b> {alt.zahlText(liste.mehrfach.length)} HOCO Nr. haben im ERP mehr als einen Artikel (alter Stand: ein Artikel je Index).
          Pro HOCO Nr. darf es nur einen geben. Diese Nummern stehen darum nicht in der Liste unten, bis sie zusammengelegt sind
          (Datei <code>sql/erp-artikel-je-hoco.sql</code>: behält je HOCO Nr. einen Artikel, die anderen Indexe kommen in seinen Verlauf, Lager und Belege zeigen danach auf ihn).</p>
        <p className="klein">{liste.mehrfach.slice(0, 12).map((x) => x.nr + " (" + x.indexe.join(", ") + ")").join(" · ")}{liste.mehrfach.length > 12 ? " …" : ""}</p>
      </div>}
      {liste && laengen.length > 0 && <div className="karte hoco-abgleich__laenge" data-abgleich-laengen={laengen.length}>
        <p><b>Länge:</b> {alt.zahlText(laengen.length)} HOCO Nr. haben noch keine Länge, im Text ihres ERP-Artikels steht aber eine
          {" "}(z. B. {laengen.slice(0, 3).map((x) => x.nr + " → " + String(x.laenge).replace(".", ".") + " mm").join(", ")}).</p>
        <button className="knopf knopf--klein knopf--haupt" data-abgleich-laengen-knopf="" disabled={!!laeuft} onClick={laengenUebernehmen}>
          Längen übernehmen ({alt.zahlText(laengen.length)})</button>
      </div>}
      {liste && <>
        <div className="mat-kopf">
          <button className={"knopf knopf--klein" + (!feld ? " knopf--haupt" : "")} onClick={() => setFeld("")}>Alle ({zaehl("", "")})</button>
          {GLEICHE_FELDER.map(([f, n]) => <button key={f} data-abgleich-feld={f} className={"knopf knopf--klein" + (feld === f ? " knopf--haupt" : "")}
            onClick={() => setFeld(f)}>{n} ({zaehl(f, "")})</button>)}
        </div>
        <div className="mat-kopf">
          {[["", "alle"], ["beide", "verschieden"], ["nur_hoco", "nur HoferTool"], ["nur_erp", "nur ERP"]].map(([a, n]) =>
            <button key={a} data-abgleich-art={a} className={"knopf knopf--klein" + (art === a ? " knopf--haupt" : "")}
              onClick={() => setArt(a)}>{n} ({zaehl(feld, a)})</button>)}
          <Suche wert={suche} setzen={setSuche} platzhalter="HOCO Nr. oder Wert …" />
        </div>
        <div className="mat-kopf">
          <span className="klein">{alt.zahlText(sichtbar.length)} sichtbar{laeuft ? " · läuft " + laeuft : ""}</span>
          <button className="knopf knopf--klein" data-abgleich-leer="" disabled={!!laeuft || !sichtbar.some((x) => x.art !== "beide")}
            onClick={leereErgaenzen}>Leere Felder ergänzen ({sichtbar.filter((x) => x.art !== "beide").length})</button>
          <button className="knopf knopf--klein" data-abgleich-alle="hoco" disabled={!!laeuft || !sichtbar.length}
            onClick={() => loesen(sichtbar, "hoco")}>Alle sichtbaren: HoferTool gilt</button>
          <button className="knopf knopf--klein" data-abgleich-alle="erp" disabled={!!laeuft || !sichtbar.length}
            onClick={() => loesen(sichtbar, "erp")}>Alle sichtbaren: ERP gilt</button>
        </div>
        <Tabelle leer="Keine Abweichungen, alles gleich." kopf={["HOCO Nr.", "Angabe", "Art", "Im HoferTool", "Im ERP", ""]}
          zeilen={sichtbar.slice(0, 500).map((x) => ({ key: x.nr + x.feld,
            zellen: [<b>{x.nr}</b>, feldName(x.feld), ART_TEXT[x.art], x.hoco || <span className="gedaempft">leer</span>,
              x.erp || <span className="gedaempft">leer</span>,
              <span className="hoco-abgleich__knoepfe">
                <button className="knopf knopf--klein" data-abgleich-gilt="hoco" disabled={!!laeuft || !x.hoco} onClick={() => loesen([x], "hoco")}>HoferTool gilt</button>
                <button className="knopf knopf--klein" data-abgleich-gilt="erp" disabled={!!laeuft || !x.erp} onClick={() => loesen([x], "erp")}>ERP gilt</button>
              </span>] }))} />
        {sichtbar.length > 500 && <p className="klein">Die ersten 500 von {alt.zahlText(sichtbar.length)}, mit Suche oder Filter eingrenzen.</p>}
      </>}
      <div className="dialog__knoepfe">
        <button className="knopf" onClick={zu}>Schliessen</button>
      </div>
    </div>
  );
}
