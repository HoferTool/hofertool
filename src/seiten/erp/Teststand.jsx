// HOFER-ERP: Teststand merken und zurücksetzen (Wunsch Patrick 29. November 2026:
// „im hofer erp testen, aber nichts dauerhaft verändern, da ja gewatec immer
// aktualisiert … button, welcher testbewegungen und änderungen zurücksetzt“).
// Die Arbeit macht der Server (sql/erp-teststand.sql); merken nur Admins, zurücksetzen alle mit ERP-Zugang (sql/erp-teststand-alle.sql). Nach dem
// Zurücksetzen läuft gleich der Gewatec-Abgleich, damit nichts aus dem Gewatec fehlt.
import { useState, useEffect } from "react";
import { alt } from "../../bruecke.jsx";
import { fensterOeffnen } from "../../teile/Fenster.jsx";
import { GFenster } from "./Stamm.jsx";

export function teststandOeffnen() {
  fensterOeffnen((zu) => <Teststand zu={zu} />);
}

const NAMEN = { erp_partner: "Kunden/Lieferanten", erp_lager: "Lagerplätze", erp_bedingungen: "Bedingungen", erp_artikel: "Artikel",
  erp_belege: "Belege", erp_positionen: "Positionen", erp_bewegungen: "Lagerbewegungen", gewatec_lager_stand: "Gewatec-Lagerstand", kalkulationen: "Kalkulationen", kalk_maschinen: "Kalkulations-Maschinen" };
const liste = (o) => Object.entries(o || {}).filter(([k]) => k !== "gewatec_lager_stand").map(([k, n]) => (NAMEN[k] || k) + " " + n).join(", ");
const zeit = (t) => new Date(t).toLocaleString("de-CH", { weekday: "short", day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
const ohneSql = (e) => /erp_teststand|function|schema cache/i.test(String(e?.message || e)) ? "Der Knopf geht erst nach dem nächsten Server-Update." : String(e?.message || e);

function Teststand({ zu }) {
  const [stand, setStand] = useState(undefined);
  const [zurueck, setZurueck] = useState(null);
  const [laeuft, setLaeuft] = useState("");
  const laden = async () => {
    const r = await alt.db.from("app_config").select("schluessel,wert").in("schluessel", ["erp_teststand", "erp_teststand_zurueck"]);
    const m = {};
    ((r && r.data) || []).forEach((z) => { try { m[z.schluessel] = JSON.parse(z.wert); } catch { /* leer lassen */ } });
    setStand(m.erp_teststand || null); setZurueck(m.erp_teststand_zurueck || null);
  };
  useEffect(() => { laden(); }, []);

  const merken = async () => {
    if (stand && !await alt.nachfragen({ titel: "Teststand neu merken?", text: "Der bisherige Teststand vom " + zeit(stand.am)
      + " wird ersetzt. Ab jetzt setzt der Knopf auf den heutigen Stand zurück.", bestaetigen: "Neu merken" })) return;
    setLaeuft("merken");
    try {
      const { error } = await alt.zeitlimit(alt.db.rpc("erp_teststand_merken"), 120000, "Teststand merken");
      if (error) throw error;
      alt.meldung("Teststand gemerkt. Jetzt kannst du testen.", "gut");
      window.dispatchEvent(new Event("hofer-erp-teststand"));
      await laden();
    } catch (e) { alt.meldung(ohneSql(e), "fehler"); }
    setLaeuft("");
  };
  const zuruecksetzen = async () => {
    if (!await alt.nachfragen({ titel: "Testdaten zurücksetzen?", text: "Alles, was seit dem " + zeit(stand.am)
      + " im HOFER-ERP angelegt, geändert oder gelöscht wurde, wird rückgängig gemacht. Danach wird gleich mit dem Gewatec abgeglichen.",
      bestaetigen: "Zurücksetzen", gefahr: true })) return;
    setLaeuft("zurueck");
    try {
      const { data, error } = await alt.zeitlimit(alt.db.rpc("erp_teststand_zuruecksetzen"), 300000, "Zurücksetzen");
      if (error) throw error;
      const teile = [liste(data?.geloescht) && "gelöscht: " + liste(data.geloescht), liste(data?.wieder) && "wiederhergestellt: " + liste(data.wieder),
        liste(data?.geaendert) && "zurückgestellt: " + liste(data.geaendert)].filter(Boolean);
      alt.meldung("Zurückgesetzt. " + (teile.join(" · ") || "Es gab nichts zurückzusetzen."), "gut");
      window.dispatchEvent(new Event("hofer-erp-neu"));
      await laden();
    } catch (e) { alt.meldung(ohneSql(e), "fehler"); }
    setLaeuft("");
  };

  return (
    <GFenster titel="Teststand" zu={zu} attr={{ "data-erp-teststand": "" }}
      fuss={<><span className="gf-fuss__luecke" /><button className="knopf knopf--still" data-nein="" onClick={zu}>Schliessen</button></>}>
      <div className="erp-teststand">
        <p>Zum Testen im HOFER-ERP: Zuerst den Stand merken, dann testen. Der Knopf „Zurücksetzen“ macht danach alles rückgängig,
          was im HOFER-ERP angelegt, geändert oder gelöscht wurde (Artikel, Kunden, Lieferanten, Belege, Lagerbewegungen,
          Kalkulationen, Belegnummern). Was inzwischen im Gewatec dazukam, wird gleich danach wieder übernommen.</p>
        <p className="erp-teststand__klein">Nicht betroffen: Planwand und alles ausserhalb des HOFER-ERP.</p>
        {stand === undefined ? <p>Lädt …</p> : stand
          ? <p data-erp-teststand-am="">Gemerkter Stand: <b>{zeit(stand.am)}</b>{stand.von ? " (" + stand.von + ")" : ""}</p>
          : <p><b>Noch kein Stand gemerkt.</b></p>}
        {zurueck && <p className="erp-teststand__klein">Zuletzt zurückgesetzt: {zeit(zurueck.am)}</p>}
        <div className="erp-teststand__knoepfe">
          {/* Den Stand merken (und damit festlegen, wohin alle zurücksetzen) nur Admins;
              zurücksetzen dürfen seit 1.1136.0 alle mit ERP-Zugang (Patrick 9. Dezember 2026) */}
          {alt.istAdmin && alt.istAdmin() && <button type="button" className="knopf" data-erp-teststand-merken="" disabled={!!laeuft} onClick={merken}>
            {laeuft === "merken" ? "Merkt …" : stand ? "Stand neu merken" : "Stand jetzt merken"}</button>}
          <button type="button" className="knopf knopf--gefahr" data-erp-teststand-zurueck="" disabled={!!laeuft || !stand} onClick={zuruecksetzen}>
            {laeuft === "zurueck" ? "Setzt zurück …" : "Auf gemerkten Stand zurücksetzen"}</button>
        </div>
      </div>
    </GFenster>
  );
}
