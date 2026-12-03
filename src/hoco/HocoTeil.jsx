// =================================================================
//  EIN HOCO-TEIL
//  Stammdaten mit Zeichnung, je Maschinentyp Einrichtblatt und Stückzeit („Produktionsanlage“) und die FA Nummern
//  mit ihren Anhängen (WBG, Werkzeugwechsel).
// =================================================================
import { useEffect, useState } from "react";
import { laengeFehlt, laengeVersuchen, materialTeilGeaendert } from "../daten/material.js";
import { alt, useDaten } from "../bruecke.jsx";
import { teilLaden, pdfHochladen } from "./daten.js";
import { dokZeigen } from "../teile/DokAbruf.jsx";
import { einrichtblattAppOeffnen } from "../einrichtblatt/Blatt.jsx";
import { protokollWwZeigen } from "../pad/Werkzeugwechsel.jsx";
import Pruefung from "./Pruefung.jsx";
import { QS_NEU, stammLaden, stammSpeichern } from "../daten/pruefbericht.js";
import { stueckzeitText, stueckzeitFragen, stueckzeitSetzen, laengeText, laengeSetzen, artInfoFragen }
  from "../daten/stueckzahl.js";
import { hocoNachErp, erpWert, gleichText, erpArtikelAnlegen } from "../daten/hocoErp.js";
import { erpZugang, erpDarfSchreiben } from "../daten/erpRechte.js";

const sicher = (name) => name.replace(/[^A-Za-z0-9.\-]/g, "_");

export default function HocoTeil({ t, darf, zurueck, nachAenderung }) {
  const { daten, neu } = useDaten(() => teilLaden(t, darf), [t]);
  const [pdfStand, setPdfStand] = useState("");
  // Kopf des Prüfberichts (Allg. Toleranz) für die Angaben oben, seit 1.938.0
  const [pstKopf, setPstKopf] = useState(null);
  useEffect(() => {
    let weg = false;
    if (QS_NEU && !alt.istExtern()) stammLaden(t.hoco_nr).then((x) => { if (!weg) setPstKopf((x && x.kopf) || {}); }, () => {});
    return () => { weg = true; };
  }, [t.hoco_nr]);
  // Der ERP-Artikel zur HOCO Nr. (seit 1.1050.0, Patrick 3. Dezember 2026, Variante A):
  // er ist führend für Artikel, Zeichnung, Index und Material. undefined = noch
  // nicht gelesen, null = keiner (oder kein Recht, das ERP zu lesen).
  const [erp, setErp] = useState(undefined);
  const [erpStand, setErpStand] = useState(0);
  useEffect(() => {
    let weg = false;
    if (!erpZugang(alt.profil)) { setErp(null); return undefined; }
    (async () => {
      const r = await alt.db.from("erp_artikel").select("*").eq("art", "hofer").eq("nr", t.hoco_nr).limit(1);
      const a = !r.error && (r.data || [])[0];
      if (!a) { if (!weg) setErp(null); return; }
      let roh = null;
      if ((a.daten || {}).rohmaterial_id) {
        const q = await alt.db.from("erp_artikel").select("nr").eq("id", a.daten.rohmaterial_id).maybeSingle();
        roh = (q && q.data) || null;
      }
      if (!weg) setErp({ a, roh });
    })().catch(() => { if (!weg) setErp(null); });
    return () => { weg = true; };
  }, [t, erpStand]);
  const erpAnders = (feld, wert) => {
    if (!erp) return null;
    const e = gleichText(erpWert(erp.a, feld, erp.roh));
    if (!e || e === gleichText(wert)) return null;
    return <small className="hocoteil__erp" data-hoco-erp-anders={feld} title="Im ERP-Artikel steht etwas anderes. Abgleich: ERP → Stammdaten → Artikel → Abgleich mit HOCO Nr.">ERP: {e}</small>;
  };
  const erpAnlegen = async () => {
    try { await erpArtikelAnlegen(t); alt.meldung("ERP-Artikel " + t.hoco_nr + " angelegt.", "gut"); setErpStand((x) => x + 1); }
    catch (f) { alt.meldung(alt.fehlertext(f), "fehler"); }
  };
  const { meldung, fehlertext } = alt;
  const db = alt.db;
  // Nach einer Änderung an den Stammdaten die ganze Liste frisch. Das
  // Teil kommt dabei als neues Objekt und lädt sich darum selbst neu.
  const fertig = (text) => { meldung(text); nachAenderung(); };
  const fehler = (f) => meldung(fehlertext(f), "fehler");

  // Fehlt die Länge, still im Einrichtblatt nachsehen (Wunsch Patrick
  // 15. Oktober 2026: „soll überall versuchen“)
  useEffect(() => {
    if (darf && !alt.istExtern() && "teil_laenge_mm" in t && laengeFehlt(t))
      laengeVersuchen(t.hoco_nr).then((g) => { if (g) nachAenderung(); }).catch(() => {});
  }, [t]);

  if (!daten) return <div className="laedt">Wird geladen …</div>;
  const { faListe, vomAuftrag, typenGenutzt } = daten;

  const zeichnungWaehlen = async (e) => {
    const datei = (e.target.files || [])[0];
    if (!datei) return;
    setPdfStand("Zeichnung wird hochgeladen …");
    try {
      const adresse = await pdfHochladen("hoco/" + sicher(t.hoco_nr) + "-" + Date.now() + ".pdf", datei);
      const u = await db.from("hoco_parts").update({ zeichnung_url: adresse }).eq("hoco_nr", t.hoco_nr);
      if (u.error) throw u.error;
      setPdfStand("");
      fertig("Zeichnung hinterlegt.");
    } catch (f) { setPdfStand("Hochladen fehlgeschlagen: " + (f.message || f)); }
  };

  // Hängt an einem Auftrag schon eine Zeichnung, lässt sie sich mit
  // einem Klick übernehmen, statt sie neu zu suchen
  const zeichnungVomAuftrag = async () => {
    const { error } = await db.from("hoco_parts").update({ zeichnung_url: vomAuftrag }).eq("hoco_nr", t.hoco_nr);
    if (error) fehler(error); else fertig("Zeichnung übernommen.");
  };

  const blattAnsehen = async (typId) => {
    try { await alt.einrichtblattPdfOeffnen(t.hoco_nr, typId, t.hoco_nr); } catch (f) { fehler(f); }
  };
  const blattHinterlegen = async (typId) => {
    const adresse = await alt.blattPdfWaehlen();
    if (!adresse) return;
    try { await alt.blattPdfAnHoco(t.hoco_nr, typId, adresse); fertig("Einrichtblatt für " + t.hoco_nr + " hinterlegt."); }
    catch (f) { fehler(f); }
  };
  // Stückzeit in Sekunden je Maschinentyp (Wunsch 8. Oktober 2026)
  const zeitBearbeiten = async (e) => {
    const s = await stueckzeitFragen("Stückzeit " + String(e.name).replace(/_\d+$/, ""), "Sekunden pro Stück für " + t.hoco_nr + ":", e.zeit);
    if (s === null) return;
    try { await stueckzeitSetzen(t.hoco_nr, e.typId, s || null); meldung(s ? "Stückzeit gespeichert." : "Stückzeit entfernt."); neu(); }
    catch (f) { fehler(f); }
  };
  // Länge des Fertigteils (Wunsch Patrick 15. Oktober 2026): die zuletzt
  // erfasste steht hier bei den Stammdaten, ändern wie im Pad
  const mitLaenge = !alt.istExtern() && "teil_laenge_mm" in t;
  const laengeBearbeiten = async () => {
    const w = await artInfoFragen({ titel: "Länge " + t.hoco_nr, mitLaenge: true,
      laenge: { mm: t.teil_laenge_mm ? Number(t.teil_laenge_mm) : null, sicher: !!t.teil_mass_bestaetigt } });
    if (!w || !w.laenge) return;
    try { await laengeSetzen(t.hoco_nr, w.laenge, "von Hand"); fertig("Länge gespeichert."); }
    catch (f) { fehler(f); }
  };
  // Index von Hand (seit 1.841.0, Wunsch Patrick 25. November 2026: „alles
  // muss einen Index haben, wenn keiner da ist, soll es leer sein und man
  // gibt ihn an“): in den Stammdaten bzw. je FA Nr. am Auftrag, mit Rückgängig
  // Artikel, Zeichnung und Allg. Toleranz wie im Prüfbericht-Kopf (seit 1.938.0, Patrick
  // 27. November 2026: „die Sachen, die oben stehen, sollen so in Stammdaten eingebaut werden“).
  // Artikel und Zeichnung stehen in hoco_parts, der Prüfbericht liest sie von dort.
  const angabeAendern = async (feld, label, jetzt) => {
    const w = await alt.dialogFelder({ titel: label + " " + t.hoco_nr,
      felder: [{ name: "v", label, wert: jetzt || "" }], bestaetigen: "Speichern" });
    if (!w) return;
    const neu = String(w.v || "").trim() || null;
    try {
      if (feld === "alltol") {
        const k = { ...(pstKopf || {}), alltol: neu || "" };
        await stammSpeichern(t.hoco_nr, { kopf: k });
        setPstKopf(k);
        fertig("Allg. Toleranz gespeichert.");
        return;
      }
      const u = await db.from("hoco_parts").update({ [feld]: neu }).eq("hoco_nr", t.hoco_nr);
      if (u.error) throw u.error;
      alt.merkeSchritt(label + " " + t.hoco_nr, [alt.rueckSetz("hoco_parts", { [feld]: t[feld] || null }, { hoco_nr: t.hoco_nr })]);
      // Materialmengen gleich neu rechnen (Regel „Materialmengen live“)
      if (feld === "material") materialTeilGeaendert(t.hoco_nr, { material: neu });
      // Auch in den ERP-Artikel (führend), damit beide gleich bleiben
      const imErp = await hocoNachErp(t.hoco_nr, feld, neu);
      fertig(label + " gespeichert" + (imErp ? ", auch im ERP-Artikel." : "."));
    } catch (f) { fehler(f); }
  };
  const indexStamm = async (jetzt) => {
    const w = await alt.dialogFelder({ titel: "Index " + t.hoco_nr,
      felder: [{ name: "idx", label: "Index (leer = noch keiner)", wert: jetzt || "" }], bestaetigen: "Speichern" });
    if (!w) return;
    const neuIdx = String(w.idx || "").trim() || null;
    try {
      const u = await db.from("hoco_parts").update({ index_nr: neuIdx }).eq("hoco_nr", t.hoco_nr);
      if (u.error) throw u.error;
      alt.merkeSchritt("Index " + t.hoco_nr, [alt.rueckSetz("hoco_parts", { index_nr: t.index_nr || null }, { hoco_nr: t.hoco_nr })]);
      const imErp = neuIdx ? await hocoNachErp(t.hoco_nr, "index_nr", neuIdx) : false;
      fertig("Index gespeichert" + (imErp ? ", auch im ERP-Artikel." : "."));
    } catch (f) { fehler(f); }
  };
  const indexFa = async (x) => {
    const jetzt = x.wbg_index && x.wbg_index !== "?" && x.wbg_index !== "-" ? x.wbg_index : "";
    const w = await alt.dialogFelder({ titel: "Index FA " + (x.fa_nr || ""),
      felder: [{ name: "idx", label: "Index (leer = noch keiner)", wert: jetzt }], bestaetigen: "Speichern" });
    if (!w) return;
    const neuIdx = String(w.idx || "").trim() || "-";
    try {
      const u = await db.from("jobs").update({ wbg_index: neuIdx }).eq("id", x.id);
      if (u.error) throw u.error;
      alt.merkeSchritt("Index FA " + (x.fa_nr || ""), [alt.rueckSetz("jobs", { wbg_index: x.wbg_index || null }, { id: x.id })]);
      fertig("Index gespeichert.");
    } catch (f) { fehler(f); }
  };
  // Eine Rückfrage, mit Rückgängig; die Aufgabe holt beim nächsten
  // Durchlauf die nächste Excel-Datei aus dem Ordner, wenn es eine gibt
  const blattEntfernen = async (typId) => {
    try { if (await alt.einrichtblattEntfernen(t.hoco_nr, typId)) fertig("Einrichtblatt entfernt."); }
    catch (f) { fehler(f); }
  };

  // Das Warenbegleitblatt gehört zum einzelnen Durchlauf, also je FA Nr. ein eigenes
  const wbgWaehlen = async (auftragId, e) => {
    const datei = (e.target.files || [])[0];
    if (!datei) return;
    meldung("WBG wird hochgeladen …");
    try {
      const adresse = await pdfHochladen("wbg/" + Date.now() + "-" + datei.name.replace(/[^a-zA-Z0-9.\-]/g, "_"), datei);
      const u = await db.from("jobs").update({ wbg_url: adresse }).eq("id", auftragId);
      if (u.error) throw u.error;
      meldung("WBG hinterlegt.");
      neu();
    } catch (f) { fehler(f); }
  };

  const bearbeiten = async () => { if (await alt.hocoDialog(t)) nachAenderung(); };
  const leer = <span className="gedaempft">—</span>;

  // Zustand als farbige Marke, wie die Zeichen auf der Planwand
  const zustand = (x) => {
    const z = x.plan_status || "geplant";
    return <span className={"hocoteil__zustand hocoteil__zustand--" + z}>
      {(alt.PLANSTATUS[z] || {}).name || ""}</span>;
  };

  // Gestaltung (Wunsch Patrick 14. Oktober 2026: „sieht tot aus, kann
  // farbiger sein“, dann „alles als Knopf, nicht Text zum Anklicken, und
  // weniger Themenfarbe, aber schon ein bisschen“): Kopf leicht getönt mit
  // Strich in der Themenfarbe, alles Anklickbare als Knopf, Einrichtblatt
  // und Zustand als farbige Marken.
  return (
    <div className="hocoteil">
      <button className="knopf knopf--klein" id="hoco-zurueck" onClick={zurueck}>‹ alle HOCO Nr.</button>
      <section className="karte hocoteil__kopf">
        <div className="karte__kopf">
          <div className="hocoteil__titel">
            <small>HOCO Nr.</small>
            <h2 className="hoco-teilnr">{t.hoco_nr}</h2>
          </div>
          {darf && <div className="karte__aktionen">
            {/* Ohne ERP-Artikel: gleich anlegen, mit den Angaben von hier */}
            {erp === null && (erpDarfSchreiben("artikel") || erpDarfSchreiben("stamm")) && <button className="knopf knopf--klein" id="hoco-erp-anlegen" onClick={erpAnlegen}>Im ERP anlegen</button>}
            <button className="knopf knopf--klein" id="hoco-bearb" onClick={bearbeiten}>Bearbeiten</button></div>}
        </div>
        {/* „Allgemeine Infos“ ist weg (Wunsch 5. Oktober 2026), die Spalte bleibt */}
        {/* Die Artikelbezeichnung ebenso (Wunsch 8. Oktober 2026) */}
        <div className="hocoteil__angaben">
          {!alt.istExtern() && [["bezeichnung", "Artikel", t.bezeichnung], ["zeichnungs_nr", "Zeichnung", t.zeichnungs_nr],
            ...(QS_NEU ? [["alltol", "Allg. Toleranz", (pstKopf || {}).alltol]] : [])].map(([f, l, v]) => (
            <span className="hocoteil__angabe" key={f} data-hocoangabe={f}><small>{l}</small>
              {darf ? <button className="knopf knopf--klein" onClick={() => angabeAendern(f, l, v)}>{v || "eintragen"}</button> : <b>{v || "—"}</b>}
              {erpAnders(f, v)}</span>))}
          {/* Material bearbeitbar (seit 1.967.6, Patrick 29. November 2026:
              „kann das immer noch nicht bearbeiten“); vorher nur Text */}
          <span className="hocoteil__angabe" data-hocoangabe="material"><small>Material</small>
            {darf && !alt.istExtern() ? <button className="knopf knopf--klein" id="hoco-material-knopf" onClick={() => angabeAendern("material", "Material", t.material)}>{t.material || "eintragen"}</button>
              : <b>{t.material || "—"}</b>}{erpAnders("material", t.material)}</span>
          {mitLaenge && <span className="hocoteil__angabe" data-hocolaenge={t.teil_laenge_mm || ""}>
            <small>Länge</small>
            {darf
              ? <button className="knopf knopf--klein" onClick={laengeBearbeiten}>
                  {t.teil_laenge_mm ? laengeText(t.teil_laenge_mm) + (t.teil_mass_bestaetigt ? "" : " · prüfen") : "eintragen"}</button>
              : <b>{t.teil_laenge_mm ? laengeText(t.teil_laenge_mm) : "—"}</b>}</span>}
          {/* Index aus der WBG des jüngsten Auftrags (seit 1.829.0, Wunsch
              Patrick 25. November 2026): gleiche HOCO Nr., anderer Index ist
              nicht dasselbe Teil */}
          {(() => {
            const vomFa = (faListe.find((x) => x.wbg_index && x.wbg_index !== "?") || {}).wbg_index;
            const idx = (t.index_nr || "").trim() || (vomFa && vomFa !== "-" ? vomFa : "");
            const alle = [...new Set(faListe.map((x) => x.wbg_index).filter((x) => x && x !== "?" && x !== "-"))];
            if (alt.istExtern()) return null;
            return <span className="hocoteil__angabe" id="hoco-index" data-hocoindex={idx}>
              <small>Index</small>
              {darf
                ? <button className="knopf knopf--klein" id="hoco-index-knopf" onClick={() => indexStamm(idx)}>{idx || "eintragen"}</button>
                : <b>{idx}</b>}
              {alle.length > 1 && <small> früher: {alle.filter((x) => x !== idx).join(", ")}</small>}
              {erpAnders("index_nr", idx)}</span>;
          })()}
          <span className="hocoteil__angabe"><small>Maschinentypen</small><b>{typenGenutzt.length}</b></span>
          <span className="hocoteil__angabe"><small>FA Nummern</small><b>{faListe.length}</b></span>
        </div>
        <div className="pdfreihe hocoteil__pdf">
          {/* Schaut dabei im Zeichnungs-Ordner nach Neuerem, auch ohne Zeichnung */}
          <button className="knopf knopf--klein hocoteil__haupt" data-zeichnung={t.zeichnung_url || ""}
            onClick={() => dokZeigen({ art: "zeichnung", titel: "Zeichnung " + t.hoco_nr, adresse: t.zeichnung_url,
              hoco: t.hoco_nr, neu: () => nachAenderung() })}>Zeichnung ansehen</button>
          {darf && <label className="knopf knopf--klein bildknopf">
            {t.zeichnung_url ? "Zeichnung ersetzen" : "Zeichnung wählen"}
            <input type="file" id="hoco-pdf" accept="application/pdf" hidden onChange={zeichnungWaehlen} /></label>}
          {darf && !t.zeichnung_url && vomAuftrag && <button className="knopf knopf--klein"
            data-zvonauftrag={vomAuftrag} onClick={zeichnungVomAuftrag}>Zeichnung vom Auftrag übernehmen</button>}
        </div>
        {darf && <span className="feldhinweis" id="hoco-pdfstand">{pdfStand}</span>}
      </section>

      <section className="karte hocoteil__karte">
        <div className="karte__kopf"><h2>Produktionsanlage</h2><span className="klein">je Maschinentyp</span></div>
        {typenGenutzt.length
          ? <table className="tabelle hocoteil__tabelle">
              <thead><tr><th>Maschinentyp</th><th>Maschinen</th><th>Einrichtblatt</th><th>Stückzeit</th><th /></tr></thead>
              <tbody>{typenGenutzt.map((e) => (
                <tr key={e.typId}>
                  {/* Ohne die Nummer hinten („SB-16C_113“ → „SB-16C“), sie steht
                      ohnehin bei den Maschinen (Wunsch Patrick 5. November 2026:
                      „bei dem Typ auch nicht das Prg Nr“), wie im Einrichtblatt */}
                  <td><strong>{String(e.name).replace(/_\d+$/, "")}</strong></td>
                  <td>{e.maschinen.length
                    ? <span className="hocoteil__maschinen">{e.maschinen.map((m) =>
                        <span key={m} className="hocoteil__maschine">{m}</span>)}</span>
                    : "—"}</td>
                  <td>{e.app ? <span className="hocoteil__marke hocoteil__marke--gut" data-blatt-app="">
                      {e.app.gut ? "in der App · EB OK" : "in der App · noch nicht bestätigt"}</span>
                    : e.eigenes ? <span className="hocoteil__marke hocoteil__marke--gut">eigenes hinterlegt</span>
                    : e.material ? <span className="hocoteil__marke hocoteil__marke--thema" data-blatt-material="">Blatt {e.material}</span>
                    : e.vorlage ? <span className="hocoteil__marke hocoteil__marke--thema">Vorlage vom Typ</span>
                    : <span className="hocoteil__marke hocoteil__marke--leer">noch keines</span>}</td>
                  <td className="nowrap">{darf
                    ? <button className={"knopf knopf--klein" + (e.zeit ? "" : " hocoteil__fehlt")}
                        data-stueckzeit={e.typId} onClick={() => zeitBearbeiten(e)}>
                        {e.zeit ? stueckzeitText(e.zeit) : "eintragen"}</button>
                    : (e.zeit ? <span className="hocoteil__marke hocoteil__marke--thema">{stueckzeitText(e.zeit)}</span> : leer)}</td>
                  <td className="rechts nowrap">
                    {e.app && !alt.istExtern() && <><button className="knopf knopf--klein hocoteil__haupt" data-blatt-app-auf={e.typId}
                      onClick={() => einrichtblattAppOeffnen(t.hoco_nr, e.typId)}>Ansehen</button>{" "}</>}
                    {(!e.app || alt.istExtern()) && (e.eigenes || e.vorlage || e.material || e.app) && <><button className="knopf knopf--klein hocoteil__haupt" data-blatt-typ={e.typId}
                      onClick={() => blattAnsehen(e.typId)}>Ansehen</button>{" "}</>}
                    {/* Ohne Blatt gleich ein neues in der App, auch von einem anderen
                        übernommen (Wunsch Patrick 29. Oktober 2026) */}
                    {!e.app && !e.eigenes && !e.vorlage && !e.material && darf && !alt.istExtern() && <><button className="knopf knopf--klein" data-blatt-neu={e.typId}
                      onClick={() => einrichtblattAppOeffnen(t.hoco_nr, e.typId)}>Neu in der App</button>{" "}</>}
                    {darf && <button className="knopf knopf--klein" data-blatt-pdf={e.typId} data-ablegen=""
                      onClick={() => blattHinterlegen(e.typId)}>{e.eigenes ? "Ersetzen" : "Datei hinterlegen"}</button>}
                    {darf && e.eigenes && <>{" "}<button className="knopf knopf--klein knopf--gefahr-leise" data-blatt-weg={e.typId}
                      onClick={() => blattEntfernen(e.typId)}>Entfernen</button></>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          : <p className="hinweis">Diese Nummer ist noch auf keiner Maschine gelaufen. Ein Einrichtblatt
              hinterlegst du je Maschinentyp — entweder als Vorlage beim Typ oder hier für genau dieses Teil.</p>}
      </section>

      {QS_NEU && <Pruefung hoco={t.hoco_nr} darf={darf} />}
      {/* „Gelaufen auf“ ist weg (Wunsch 8. Oktober 2026) */}
      {faListe.length > 0 && <section className="karte hocoteil__karte">
        <div className="karte__kopf"><h2>FA Nummern</h2><span className="marke">{faListe.length}</span></div>
        <table className="tabelle hocoteil__tabelle hocoteil__fa"><tbody>{faListe.map((x) => (
          <tr key={x.id}>
            <td><strong>{x.fa_nr}</strong></td>
            <td className="klein">{x.planned_from ? alt.kurzDatum(x.planned_from) : ""}</td>
            <td className="klein" data-faindex={x.wbg_index || ""}>{(() => {
              const fi = x.wbg_index && x.wbg_index !== "?" && x.wbg_index !== "-" ? x.wbg_index : "";
              return darf
                ? <button className="knopf knopf--klein" data-faindex-knopf={x.id} onClick={() => indexFa(x)}>{fi ? "Index " + fi : "Index eintragen"}</button>
                : (fi ? "Index " + fi : "");
            })()}</td>
            {/* Die Anhänge des Auftrags: das Warenbegleitblatt gehört zum
                Durchlauf, ist also je FA Nr. ein anderes. Die Zeichnung
                steht hier nicht mehr, sie gilt für die ganze HOCO Nr. und
                steht oben (Wunsch Patrick 14. Oktober 2026). Das Protokoll
                der Werkzeugwechsel heisst kurz „Protokoll WW“ (ebenso). */}
            <td className="nowrap">
              <span className="hocoteil__anhaenge">
                <button className="knopf knopf--klein hocoteil__anhang hocoteil__anhang--wbg" data-fadatei={x.wbg_url || ""}
                  onClick={() => dokZeigen({ art: "wbg", titel: "WBG " + x.fa_nr, adresse: x.wbg_url, hoco: t.hoco_nr,
                    auftragId: x.id, fa: x.fa_nr, neu: () => neu() })}>WBG</button>
                {x.hatWw && <button className="knopf knopf--klein hocoteil__anhang hocoteil__anhang--wz" data-fadatei={x.wz_historie_url || "ww"}
                  onClick={() => protokollWwZeigen(x.id)}>Protokoll WW</button>}
                {darf && <label className="knopf knopf--klein bildknopf">{x.wbg_url ? "WBG ersetzen" : "WBG wählen"}
                  <input type="file" accept="application/pdf" hidden data-wbgauftrag={x.id}
                    onChange={(e) => wbgWaehlen(x.id, e)} /></label>}
              </span>
            </td>
            <td className="rechts">{zustand(x)}</td>
          </tr>
        ))}</tbody></table>
      </section>}
    </div>
  );
}
