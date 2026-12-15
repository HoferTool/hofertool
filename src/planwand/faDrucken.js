// =================================================================
//  FA DRUCKEN AUS DER PLANWAND (seit 1.1046.0)
//  Patrick 3. Dezember 2026: „ich will den fa auch als pdf drucken können.
//  einmal in der planwand im auftrag. wenn der knopf fa erstellen nicht
//  vorhanden ist, da schon einer besteht, soll an der stelle fa drucken
//  stehen. struktur gleich wie beim begleitblatt in der logistik, nur mit
//  allen arbeitsgängen“.
//  Das ganze ERP zu laden (allesLaden) wäre für ein Blatt zu viel: hier
//  nur der FA, seine Positionen, Artikel, Rohmaterial, Kunde, verknüpfter
//  Kundenauftrag, ZA-Bestellungen und Buchungen, in der Form, die
//  faDaten() erwartet.
// =================================================================
import { zaZuordnung, zaGehoertZu } from "../daten/za.js";
import { alt } from "../bruecke.jsx";
import { erpBereichDarf } from "../daten/erpRechte.js";

const lesen = async (q, name) => {
  const r = await alt.zeitlimit(q, 15000, name);
  if (r.error) throw r.error;
  return r.data || [];
};

// Alle internen Benutzer und Geräte sehen und drucken FA, Begleitblatt und WBG,
// auch ohne Recht im HOFER-ERP (seit 1.1252.0, Wunsch Patrick 15. Dezember 2026:
// „alle benutzer und geräte müssen fa's / wbgs / begleitblätter etc. drucken und
// anzeigen können“; Externe nicht, Entscheid Patrick gleichentags). Ohne ERP-Recht
// liefert die Datenbank-Funktion fa_druck_daten (sql/fa-druck-alle.sql) genau die
// Zeilen des FA; die Abfragen unten laufen dann gleich, aber auf diesen Zeilen.

function zeilenQuelle(daten) {
  const feld = (z, f) => {
    const m = /^(\w+)->>(\w+)$/.exec(f);
    const v = m ? ((z[m[1]] || {})[m[2]]) : z[f];
    return v == null ? null : String(v);
  };
  return {
    from(tabelle) {
      const regeln = [];
      let grenze = Infinity;
      const q = {
        select() { return q; },
        eq(f, v) { regeln.push((z) => feld(z, f) === String(v)); return q; },
        in(f, liste) { const s = new Set(liste.map(String)); regeln.push((z) => s.has(feld(z, f))); return q; },
        limit(n) { grenze = n; return q; },
        then(ok, nein) {
          const data = (daten[tabelle] || []).filter((z) => regeln.every((r) => r(z))).slice(0, grenze);
          return Promise.resolve({ data, error: null }).then(ok, nein);
        },
      };
      return q;
    },
  };
}

async function quelleFuer(faNr) {
  if (erpBereichDarf("fertigung")) return alt.db;
  const r = await alt.zeitlimit(alt.db.rpc("fa_druck_daten", { p_nr: faNr }), 15000, "FA lesen");
  if (r.error) {
    if (/fa_druck_daten|schema cache|PGRST202/i.test(r.error.message || ""))
      throw new Error("Zum FA anzeigen braucht dieser Benutzer Leserecht im HOFER-ERP (Fertigung).");
    throw r.error;
  }
  return zeilenQuelle(r.data || {});
}

export async function faLaden(faNr) {
  const db = await quelleFuer(faNr);
  const belege = await lesen(db.from("erp_belege").select("*").eq("typ", "fertigung").eq("nr", faNr).limit(1), "FA lesen");
  const b = belege[0];
  if (!b) return null;
  const pos = await lesen(db.from("erp_positionen").select("*").eq("beleg_id", b.id), "FA-Positionen lesen");
  const artIds = [...new Set(pos.map((p) => p.artikel_id).filter(Boolean))];
  const artikel = artIds.length ? await lesen(db.from("erp_artikel").select("*").in("id", artIds), "Artikel lesen") : [];
  const rohIds = [...new Set(artikel.map((a) => (a.daten || {}).rohmaterial_id).filter(Boolean))];
  if (rohIds.length) artikel.push(...await lesen(db.from("erp_artikel").select("*").in("id", rohIds), "Rohmaterial lesen"));
  const partnerIds = [...new Set([b.partner_id, ...artikel.map((a) => a.kunde_id)].filter(Boolean))];
  const partner = partnerIds.length ? await lesen(db.from("erp_partner").select("*").in("id", partnerIds), "Kunde lesen") : [];
  const ka = (b.daten || {}).kunde_auftrag;
  const auIds = [...new Set([ka && ka.id, b.bezug_id].filter(Boolean))];
  const weitere = auIds.length ? await lesen(db.from("erp_belege").select("*").in("id", auIds), "Kundenauftrag lesen") : [];
  // Bestellungen ZA extern zu diesem FA; ohne Treffer bleibt das Feld leer
  let zaBest = [];
  try {
    zaBest = (await lesen(db.from("erp_belege").select("*").eq("typ", "bestellung").eq("daten->>fa_id", b.id), "Bestellungen lesen"))
      .filter((x) => (x.daten || {}).fa_id === b.id);
    // Seit 1.1185.0 kann der FA auch nur an einer Position stehen (Positionen aus mehreren FAs)
    const ids = new Set(zaBest.map((x) => x.id));
    const posFa = await lesen(db.from("erp_positionen").select("beleg_id").eq("daten->>fa_id", b.id), "Bestellpositionen suchen");
    const dazu = [...new Set(posFa.map((p) => p.beleg_id))].filter((id) => !ids.has(id));
    if (dazu.length) zaBest = zaBest.concat((await lesen(db.from("erp_belege").select("*").in("id", dazu), "Bestellungen lesen"))
      .filter((x) => x.typ === "bestellung" && x.status !== "storniert"));
  } catch (e) { /* ohne Bestellnummern drucken */ }
  const posIds = pos.map((p) => p.id);
  let bewegungen = [];
  try { bewegungen = posIds.length ? await lesen(db.from("erp_bewegungen").select("*").in("position_id", posIds), "Buchungen lesen") : []; }
  catch (e) { /* ohne gemeldete Menge drucken */ }
  // Seit 1.1164.0 für den neuen FA (Aufbau wie im Gewatec): Positionen und Wareneingänge der
  // Bestellungen ZA extern (Stand und Signatur), Position des Kundenauftrags (Liefertermin)
  const zaPos = zaBest.length ? await lesen(db.from("erp_positionen").select("*").in("beleg_id", zaBest.map((x) => x.id)), "Bestellpositionen lesen").catch(() => []) : [];
  if (zaPos.length) {
    try { bewegungen = bewegungen.concat(await lesen(db.from("erp_bewegungen").select("*").in("position_id", zaPos.map((p) => p.id)).eq("art", "eingang"), "Wareneingänge lesen")); }
    catch (e) { /* ohne Wareneingang ZA */ }
  }
  let kaPos = [];
  const kaPosId = (ka && ka.position_id) || (pos.find((p) => p.bezug_id) || {}).bezug_id;
  if (kaPosId) { try { kaPos = await lesen(db.from("erp_positionen").select("*").eq("id", kaPosId), "Auftragsposition lesen"); } catch (e) { /* ohne Liefertermin */ } }
  const alleBelege = [b, ...weitere, ...zaBest];
  pos.sort((x, y) => x.pos - y.pos);
  const posJe = new Map([[b.id, pos]]);
  zaBest.forEach((x) => posJe.set(x.id, zaPos.filter((p) => p.beleg_id === x.id)));
  const allePos = [...pos, ...zaPos, ...kaPos];
  const d = {
    belege: alleBelege, positionen: allePos, bewegungen, artikel, partner,
    belegMap: new Map(alleBelege.map((x) => [x.id, x])),
    artikelMap: new Map(artikel.map((a) => [a.id, a])),
    partnerMap: new Map(partner.map((p) => [p.id, p])),
    posJe,
    posMap: new Map(allePos.map((p) => [p.id, p])),
  };
  return { d, b, kaPos: kaPos[0] || null, zaPos };
}

const agSchluessel = (x) => String((x && (x.ag_code || x.code)) || "").trim().toUpperCase() || String((x && x.bez) || "").trim().toLowerCase();
export function apZusammen(faAp, artAp) {
  if (!artAp.length) return faAp;
  if (!faAp.length) return artAp.map((x) => ({ ...x }));
  const frei = faAp.map((x, i) => i);
  const raus = artAp.map((x) => {
    const k = agSchluessel(x);
    const n = frei.findIndex((i) => agSchluessel(faAp[i]) === k || String(faAp[i].bez || "").trim().toLowerCase() === String(x.bez || "").trim().toLowerCase());
    if (n < 0) return { ...x };
    const i = frei.splice(n, 1)[0];
    // Position immer aus dem Arbeitsplan, damit die Nummern der Reihe nach stimmen
    return { ...x, ...faAp[i], pos: x.pos || faAp[i].pos };
  });
  return raus.concat(frei.map((i) => faAp[i]));
}

// Alles für Kopf, Stand und Signaturen des neuen FA (seit 1.1164.0). Fehlt etwas (Rechte,
// Tabelle), druckt der FA ohne diesen Teil.
async function faZusatz(geladen, f) {
  const db = alt.db;
  const { d, b } = geladen;
  const nr = String(b.nr);
  const pw = (b.daten && b.daten.planwand) || {};
  const versuch = async (fn, leer) => { try { return await fn(); } catch (e) { return leer; } };
  const [{ faStandAus, faPlanwandLaden }, { faSignaturen }, mat] = await Promise.all([
    import("../daten/faStand.js"), import("../daten/faSignatur.js"), import("../daten/material.js")]);
  // Auftrag der Planwand: zuerst der beim FA vermerkte, sonst über die FA Nr.
  const jobs = await versuch(() => lesen(db.from("jobs").select("*").eq("fa_nr", nr), "Planwand lesen"), []);
  const job = jobs.find((j) => j.id === pw.job_id) || jobs.find((j) => j.plan_status !== "fertig") || jobs[0] || null;
  const pl = await versuch(() => faPlanwandLaden(db, [nr]), {});
  d.jobJeFa = pl.jobJeFa; d.erstteilJeFa = pl.erstteilJeFa;
  // Struktur des Arbeitsplans übernehmen (Patrick 10. Dezember 2026: „denk dran, dass wir jetzt im
  // arbeitsplan maschine einrichten verwenden nach materialbereitstellen, also übernimm die struktur
  // des arbeitsplanes“): Reihenfolge und Arbeitsgänge aus dem Artikel, Angaben und Erledigt-Vermerke
  // aus dem FA (gleicher AG-Code bzw. gleiche Beschreibung). Arbeitsgänge nur im FA kommen ans Ende.
  // Beim Erstellen von Hand angepasst (seit 1.1250.0): dann gilt nur der Arbeitsplan des FA
  const ap = (b.daten || {}).ap_angepasst ? ((b.daten || {}).ap || [])
    : apZusammen((b.daten || {}).ap || [], (f.a && f.a.arbeitsplan) || []);
  const bAp = { ...b, daten: { ...(b.daten || {}), ap } };
  f.alleAg = ap.map((x, i) => ({ ...x, pos: x.pos || (i + 1) * 10, _i: i }));
  const stand = faStandAus(d, bAp);
  const verlauf = job ? await versuch(() => lesen(db.from("auftrag_zustand_verlauf").select("von, nach, wer, am").eq("job_id", job.id), "Verlauf lesen"), []) : [];
  const stueckZeilen = job ? await versuch(() => lesen(db.from("production_records").select("quantity").eq("job_id", job.id), "Stückzahl lesen"), []) : [];
  const stueck = stueckZeilen.reduce((m, x) => Math.max(m, Number(x.quantity) || 0), 0);
  const prot = (await versuch(() => lesen(db.from("pruefprotokolle").select("kopf, entscheid, visum, abgeschlossen_am, erstellt_am, erstellt_von, geaendert_von").eq("fa_nr", nr), "Prüfprotokolle lesen"), []))
    .filter((p) => (p.kopf || {}).art === "erstteil")
    .sort((x, y) => (y.entscheid === "freigabe") - (x.entscheid === "freigabe") || String(x.erstellt_am).localeCompare(String(y.erstellt_am)));
  const posIds = new Set((d.posJe.get(b.id) || []).map((p) => p.id));
  const einlagerungen = d.bewegungen.filter((x) => x.art === "fertig" && posIds.has(x.position_id)).map((x) => ({ am: x.am, von: x.von }));
  (d.posJe.get(b.id) || []).forEach((p) => ((p.daten || {}).fertig_gw || []).forEach((g) => einlagerungen.push({ am: g.am, wer: g.wer })));
  const zaEingaenge = [];
  // Nur Positionen dieses FA (seit 1.1185.0 kann eine Bestellung Positionen mehrerer FAs haben)
  d.belege.filter((x) => x.typ === "bestellung").forEach((be) => (d.posJe.get(be.id) || []).filter((p) => zaGehoertZu(be, p, b)).forEach((p) =>
    d.bewegungen.filter((x) => x.position_id === p.id && x.art === "eingang")
      .forEach((x) => zaEingaenge.push({ ag_pos: zaZuordnung(be, p).ag_pos, am: x.am, von: x.von }))));
  // Namen zu den Personen-IDs
  const ids = [...new Set([...verlauf.map((x) => x.wer), job && job.ended_by, ...prot.flatMap((p) => [p.erstellt_von, p.geaendert_von]),
    ...einlagerungen.map((x) => x.von), ...zaEingaenge.map((x) => x.von),
    ...stand.ap.flatMap((x) => [x.erledigt_von, x.begonnen_von])].filter((x) => x && /^[0-9a-f-]{36}$/i.test(x)))];
  const namen = new Map();
  if (ids.length) (await versuch(() => lesen(db.from("profiles").select("id, full_name, initialen").in("id", ids), "Namen lesen"), []))
    .forEach((p) => namen.set(p.id, p.full_name || p.initialen || ""));
  f.sig = faSignaturen(stand, { verlauf, job, erstteil: prot[0] || null, stueck, einlagerungen, zaEingaenge,
    name: (id) => (id ? namen.get(id) || (/^[0-9a-f-]{36}$/i.test(id) ? "" : id) : "") });
  f.stand = stand;
  f.pw = pw;
  f.bemerkung = String(((b.daten || {}).text) || ((b.daten || {}).bemerkung) || "");
  f.job = job;
  f.kaPos = geladen.kaPos;
  const kunde = d.partnerMap.get(b.partner_id) || (f.a && d.partnerMap.get(f.a.kunde_id)) || null;
  f.kundeCode = kunde ? kunde.nr || "" : "";
  const ka = (b.daten || {}).kunde_auftrag;
  const au = (ka && d.belegMap.get(ka.id)) || (b.bezug_id && d.belegMap.get(b.bezug_id)) || null;
  f.bestellDatum = (au && ((au.daten || {}).bestelldatum || (au.daten || {}).bestell_datum)) || "";
  f.kAuftragKurz = au ? au.nr + (ka && ka.pos ? " - " + ka.pos : "") : "";
  // Materialbedarf: kg je Teil aus dem Artikel, sonst aus dem Gewatec-Arbeitsplan (Menge je „ProTeile“)
  const ad = f.ad || {};
  const gw = ad.gewatec_arbeitsplan || {};
  let kgTeil = Number(ad.materialbedarf) || 0;
  if (!kgTeil && Number(gw.Menge) > 0 && /kg/i.test(gw.kuerzel || "kg")) kgTeil = Number(gw.Menge) / (Number(gw.ProTeile) || 1);
  const roh = ad.rohmaterial_id ? d.artikelMap.get(ad.rohmaterial_id) : null;
  const rohText = String((roh && roh.daten && roh.daten.text) || "");
  const stangeMm = Number((/stangenl[äa]nge\s*(\d+)/i.exec(rohText) || [])[1]) || 3000;
  const kgm = mat.kgJeMeter(f.material || (job && job.material_bez) || "");
  const kg = kgTeil * (Number(f.menge) || 0);
  f.bedarf = kg > 0 ? { kg, m: kgm ? kg / kgm : null, stangen: kgm ? kg / kgm * 1000 / stangeMm : null } : null;
  f.rohZeilen = rohText.split("\n").map((x) => x.trim()).filter(Boolean);
}

export async function faDruckenAusPlanwand(faNr) {
  const nr = String(faNr || "").trim();
  if (!nr) return;
  let geladen;
  try { geladen = await faLaden(nr); }
  catch (e) { alt.meldung("FA nicht lesbar: " + ((e && e.message) || e), "fehler"); return; }
  if (!geladen) { alt.meldung("Den FA " + nr + " gibt es im HOFER-ERP nicht (vielleicht ein FA aus dem Gewatec).", "warn"); return; }
  const [{ faBlattDrucken }, { faDaten }] = await Promise.all([import("../seiten/erp/formulare.js"), import("../seiten/erp/faDaten.js")]);
  let f;
  try { f = faDaten(geladen.d, geladen.b); await faZusatz(geladen, f); }
  catch (e) { alt.meldung("FA drucken ging nicht: " + ((e && e.message) || e), "fehler"); return; }
  await faBlattDrucken(geladen.d, geladen.b, f);
}

// Begleitblatt und WBG aus dem FA, gleich wie im HOFER-ERP, für alle internen
// Benutzer (seit 1.1252.0). Gibt false zurück, wenn es den FA im ERP nicht gibt.
async function faHolen(faNr) {
  const nr = String(faNr || "").trim();
  if (!nr) return null;
  try { return await faLaden(nr); }
  catch (e) { alt.meldung("FA nicht lesbar: " + ((e && e.message) || e), "fehler"); return null; }
}

export async function begleitblattAusPlanwand(faNr) {
  const geladen = await faHolen(faNr);
  if (!geladen) { alt.meldung("Den FA " + String(faNr || "").trim() + " gibt es im HOFER-ERP nicht.", "warn"); return; }
  const [{ begleitblattDrucken }, { faDaten }] = await Promise.all([import("../seiten/erp/formulare.js"), import("../seiten/erp/faDaten.js")]);
  begleitblattDrucken(geladen.d, geladen.b, faDaten(geladen.d, geladen.b));
}

export async function wbgAusFa(faNr) {
  const geladen = await faHolen(faNr);
  if (!geladen) return false;
  (await import("../seiten/erp/wbg.jsx")).wbgZeigen(geladen.d, geladen.b);
  return true;
}

// WBG gleich beim Erstellen des FA (seit 1.1250.0, Patrick 15. Dezember 2026: „sobald der fa erstellt
// ist, soll gleich mit dem fa der warenbegleitschein erstellt werden“). Legt sie wie „Beim Auftrag
// ablegen“ beim Auftrag der Planwand ab (Dokumente, Art wbg). Steht der FA noch an keinem Auftrag
// (FA aus dem Kundenauftrag im ERP), geht die WBG im Betrachter auf, zum Drucken oder später Ablegen.
export async function wbgZumFa(faNr) {
  const nr = String(faNr || "").trim();
  if (!nr) return;
  let geladen;
  try { geladen = await faLaden(nr); }
  catch (e) { alt.meldung("WBG nicht erstellt: " + ((e && e.message) || e), "fehler"); return; }
  if (!geladen) return;
  const wbg = await import("../seiten/erp/wbg.jsx");
  let f;
  try { f = (await import("../seiten/erp/faDaten.js")).faDaten(geladen.d, geladen.b); }
  catch (e) { alt.meldung("WBG nicht erstellt: " + ((e && e.message) || e), "fehler"); return; }
  if (!f.hoco) return;
  // Nur an den Auftrag mit genau dieser FA Nr.; sonst nähme das Ablegen irgendeinen offenen Auftrag
  // derselben HOCO Nr. ohne FA Nr. (dokZielSuchen), das wäre ohne Hinschauen zu unsicher
  let jobDa = false;
  try { jobDa = (await lesen(alt.db.from("jobs").select("id").eq("fa_nr", nr).limit(1), "Auftrag suchen")).length > 0; }
  catch (_) { jobDa = false; }
  if (!jobDa) { wbg.wbgZeigen(geladen.d, geladen.b); return; }
  try {
    const datei = new File([wbg.wbgPdf(f)], wbg.wbgDateiname(f), { type: "application/pdf" });
    const z = alt.dokErkennen(datei.name, []);
    await alt.dokHochladen(datei, { ...z, art: "wbg", fa: f.nr, hoco: f.hoco }, "erp");
    alt.meldung("FA " + nr + " erstellt, WBG beim Auftrag abgelegt.", "gut");
  } catch (e) {
    wbg.wbgZeigen(geladen.d, geladen.b);
  }
}
