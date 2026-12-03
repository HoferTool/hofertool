// =================================================================
//  QMS-Lieferantenbewertung aus dem HOFER-ERP (seit 1.1044.0, Patrick
//  3. Dezember 2026: „die lieferantenbewertung kommt dann jetzt nicht mehr
//  aus dem gewatec“). Holt die Lieferanten mit ihrer Kategorie
//  (erp_partner.daten.lb) und zählt die Bestellungen des Jahres aus
//  erp_belege und den übernommenen Gewatec-Bestellungen
//  (erp_belege_gewatec). Rechnung in src/daten/lieferantenListe.js.
// =================================================================
import { alt } from "../../bruecke.jsx";
import { lbKat, lbKatUebernahme, lbBestellungenZaehlen, lbErpListe } from "../../daten/lieferantenListe.js";

export async function erpLieferanten() {
  const { data, error } = await alt.db.from("erp_partner").select("id, art, nr, name, gruppe, aktiv, daten").eq("art", "lieferant");
  if (error) throw error;
  return data || [];
}

// Alle Zeilen holen, der Server gibt höchstens 1'000 je Anfrage
async function alleSeiten(abfrage) {
  const z = [];
  for (let ab = 0; ab < 50000; ab += 1000) {
    const { data, error } = await abfrage().range(ab, ab + 999);
    if (error) throw error;
    z.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return z;
}

export async function bestellungenImJahr(jahr) {
  const von = jahr + "-01-01", bis = jahr + "-12-31";
  const eigene = await alleSeiten(() => alt.db.from("erp_belege").select("nr, partner_id").eq("typ", "bestellung").gte("datum", von).lte("datum", bis).order("nr"));
  let gw = [];
  try {
    gw = await alleSeiten(() => alt.db.from("erp_belege_gewatec").select("nr, partner_id").eq("typ", "bestellung").gte("datum", von).lte("datum", bis).order("gw_key"));
  } catch (x) {
    // Tabelle fehlt (SQL nicht eingespielt): dann nur die eigenen Bestellungen
    alt.fehlerMerken("Lieferantenbewertung: Gewatec-Bestellungen", String((x && x.message) || x));
  }
  return lbBestellungenZaehlen([...eigene, ...gw]);
}

export async function erpListe(jahr, partner) {
  const p = partner || await erpLieferanten();
  return lbErpListe(p, await bestellungenImJahr(jahr), jahr);
}

// Kategorie eines Lieferanten im ERP setzen (nur daten.lb, sonst nichts)
export async function kategorieSetzen(p, kat, aus) {
  const { data, error } = await alt.db.from("erp_partner").select("daten").eq("id", p.id);
  if (error) throw error;
  const d0 = (data && data[0] && data[0].daten) || p.daten || {};
  const daten = { ...d0, lb: { kat, aus: aus || "von Hand", am: new Date().toISOString().slice(0, 10) } };
  const r = await alt.db.from("erp_partner").update({ daten, geaendert_am: new Date().toISOString() }).eq("id", p.id);
  if (r.error) throw r.error;
  p.daten = daten;
}

// Einmal: Lieferanten ohne Kategorie bekommen die bisherige Einteilung
// (Gewatec-Haken „Bewertung“ = A, letzte Auswahl der Bewertung = B, sonst C).
export async function kategorienUebernehmen(partner, letzteAuswahl) {
  const ohne = partner.filter((p) => !lbKat(p));
  let n = 0;
  for (const p of ohne) {
    const u = lbKatUebernahme(p, letzteAuswahl);
    await kategorieSetzen(p, u.kat, u.aus);
    n++;
  }
  return n;
}
