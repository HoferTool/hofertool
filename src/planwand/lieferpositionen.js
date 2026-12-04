// =================================================================
//  KUNDENAUFTRAG UND LIEFERPOSITIONEN ZUM PLANWAND-AUFTRAG
//  Seit 1.1001.0, Wunsch Patrick 2. Dezember 2026: „aktuell findest du im
//  WBG die Kundenauftragsnummer. Verknüpfe diese in der Planwand mit dem
//  Auftrag auf der Planwand, du hast dort ja die FA Nr. Später wird es über
//  die Verlinkung beim FA erstellen gemacht. … gib in der Planwand unter
//  unseren manuellen Abrufinformationen in einem separaten Feld die
//  Lieferpositionen aus dem Auftrag mit Liefermenge, Datum und Bemerkung an.“
//
//  Weg: Auftrag (jobs.fa_nr) → FA im HOFER-ERP (erp_belege typ fertigung)
//  → daten.kunde_auftrag (wie beim „FA erstellen“ seit 1.1000.0) → Position
//  des Kundenauftrags → daten.abrufe (Lieferplan aus dem Gewatec).
//  Hat der FA noch keine Verknüpfung (FAs aus dem Gewatec), liest die App
//  „Kunden-Auftrag Nr. 2026007016 - 1“ aus der WBG und trägt die
//  Verknüpfung am FA ein, genau so wie „FA erstellen“ es tut. Das geschieht
//  beim Öffnen des Auftragsfensters und im Hintergrund für alle Aufträge
//  der Planwand mit FA Nr. und WBG (einmal je FA). Kein neues SQL nötig.
// =================================================================
import { alt } from "../bruecke.jsx";
import { wbgFelderLesen } from "../daten/waschprog.js";
import { erpBereichDarf, erpDarfSchreiben, gruppenLaden } from "../daten/erpRechte.js";

// ERP-Gruppen nur einmal laden, und nur wer einer Gruppe zugeteilt ist
let gruppenDa = false;
const rechteBereit = () => (gruppenDa || !alt.profil || !(alt.profil.einstellungen || {}).erpGruppe ? Promise.resolve()
  : gruppenLaden().then(() => { gruppenDa = true; }, () => {}));

const lesen = (q, was) => alt.zeitlimit(q, 10000, was).then((r) => { if (r.error) throw r.error; return r.data || []; });

// Kundenauftrag nach Nummer und Position (Position leer = die erste)
async function positionSuchen(nr, pos) {
  const b = (await lesen(alt.db.from("erp_belege").select("id, nr, typ, status, partner_id, daten").eq("typ", "auftrag").eq("nr", nr).limit(1), "Kundenauftrag"))[0];
  if (!b) return null;
  const pl = await lesen(alt.db.from("erp_positionen").select("id, beleg_id, pos, menge, einheit, termin, daten").eq("beleg_id", b.id).order("pos"), "Positionen");
  const p = (pos ? pl.find((x) => String(x.pos) === String(pos)) : null) || (pos ? null : pl[0]);
  return p ? { b, p } : null;
}

// Verknüpfung am FA eintragen wie „FA erstellen“ (bezug_id an Kopf und Position, daten.kunde_auftrag).
// Ohne Schreibrecht in der Fertigung bleibt es beim Anzeigen.
async function verknuepfen(fa, treffer) {
  if (!erpDarfSchreiben("fertigung")) return false;
  const { b, p } = treffer;
  const daten = { ...(fa.daten || {}), kunde_auftrag: { id: b.id, nr: b.nr, pos: p.pos, position_id: p.id,
    ihre_nr: (b.daten || {}).ihre_nr || null, aus_wbg: true } };
  delete daten.kunde_auftrag_wbg;
  const u = await alt.zeitlimit(alt.db.from("erp_belege").update({ daten, bezug_id: b.id }).eq("id", fa.id), 10000, "FA verknüpfen");
  if (u.error) throw u.error;
  fa.daten = daten;
  fa.bezug_id = b.id;
  // Position des FA zeigt auf die Position des Kundenauftrags (nur wo noch nichts steht)
  await alt.db.from("erp_positionen").update({ bezug_id: p.id }).eq("beleg_id", fa.id).is("bezug_id", null);
  return true;
}

// Ohne Treffer merkt sich der FA die gelesene WBG, damit sie nicht immer wieder gelesen wird
async function nichtGefundenMerken(fa, wbgUrl) {
  if (!erpDarfSchreiben("fertigung")) return;
  const daten = { ...(fa.daten || {}), kunde_auftrag_wbg: wbgUrl };
  const u = await alt.db.from("erp_belege").update({ daten }).eq("id", fa.id);
  if (!u.error) fa.daten = daten;
}

const FA_SPALTEN = "id, nr, typ, bezug_id, daten";

// Kundenauftrag zum FA: aus der Verknüpfung, sonst aus der WBG (und dann verknüpfen)
async function trefferFuerFa(fa, wbgUrl, { schreiben }) {
  const k = (fa && fa.daten && fa.daten.kunde_auftrag) || null;
  if (k && k.nr) {
    const t = k.position_id
      ? await (async () => {
        const p = (await lesen(alt.db.from("erp_positionen").select("id, beleg_id, pos, menge, einheit, termin, daten").eq("id", k.position_id).limit(1), "Position"))[0];
        if (!p) return null;
        const b = (await lesen(alt.db.from("erp_belege").select("id, nr, typ, status, partner_id, daten").eq("id", p.beleg_id).limit(1), "Kundenauftrag"))[0];
        return b ? { b, p } : null;
      })()
      : null;
    return t || positionSuchen(k.nr, k.pos);
  }
  if (fa && fa.daten && fa.daten.lager_fa) return { lager: true };
  if (!wbgUrl) return null;
  const w = await wbgFelderLesen(wbgUrl);
  if (!w || !w.kauf) {
    if (w && fa && schreiben) await nichtGefundenMerken(fa, wbgUrl).catch(() => {});
    return null;
  }
  const [nr, pos] = w.kauf.split("|");
  const t = await positionSuchen(nr, pos);
  if (fa && schreiben) {
    if (t) await verknuepfen(fa, t).catch((e) => alt.fehlerMerken && alt.fehlerMerken("FA mit Kundenauftrag verknüpfen", String((e && e.message) || e)));
    else await nichtGefundenMerken(fa, wbgUrl).catch(() => {});
  }
  return t || { nurWbg: { nr, pos } };
}

// Für das Auftragsfenster: { b, p, kunde } | { lager } | { nurWbg } | { keinRecht } | null
export async function lieferpositionenLaden(auftrag) {
  if (!auftrag || alt.istExtern()) return { keinRecht: true };
  await rechteBereit();
  if (!erpBereichDarf("auftrag") && !erpBereichDarf("fertigung")) return { keinRecht: true };
  const faNr = String(auftrag.fa_nr || "").trim();
  if (!faNr && !auftrag.wbg_url) return null;
  const fa = faNr ? (await lesen(alt.db.from("erp_belege").select(FA_SPALTEN).eq("typ", "fertigung").eq("nr", faNr).limit(1), "FA"))[0] || null : null;
  const t = await trefferFuerFa(fa, auftrag.wbg_url, { schreiben: true });
  if (t && t.b && t.b.partner_id) {
    const k = (await lesen(alt.db.from("erp_partner").select("id, nr, name").eq("id", t.b.partner_id).limit(1), "Kunde"))[0];
    t.kunde = k || null;
  }
  return t;
}

// Lieferplan einer Position: die Abrufe, sonst die Position selbst als eine Lieferung
export function lieferZeilen(p) {
  const ab = ((p && p.daten) || {}).abrufe || [];
  // erledigt: im Gewatec schon geliefert (seit 1.1070.0 kommen auch diese mit)
  const zeilen = ab.length ? ab.map((x) => ({ menge: Number(x.menge) || 0, termin: x.termin || "", kw: x.kw || "", bemerkung: x.bemerkung || "", erledigt: !!x.erledigt }))
    : [{ menge: Number(p && p.menge) || 0, termin: (p && p.termin) || "", kw: "", bemerkung: "" }];
  return zeilen.sort((a, b) => String(a.termin || "9").localeCompare(String(b.termin || "9")));
}

// ---------- Im Hintergrund: alle Planwand-Aufträge mit FA Nr. und WBG einmal verknüpfen ----------
const JE_DURCHGANG = 25;
let laeuft = false;

function darfHintergrund() {
  if (!alt.db || !alt.profil || alt.istExtern() || !erpDarfSchreiben("fertigung")) return false;
  if (document.body.classList.contains("pad-offen")) return false;
  return window.innerWidth >= 900 && !/iPad|iPhone|Android/i.test(navigator.userAgent);
}

export async function verknuepfenDurchgang() {
  if (laeuft) return 0;
  laeuft = true;
  let n = 0;
  try {
    await rechteBereit();
    if (!darfHintergrund()) return 0;
    const jobs = await lesen(alt.db.from("jobs").select("id, fa_nr, wbg_url").not("fa_nr", "is", null).not("wbg_url", "is", null)
      .order("planned_from", { ascending: false }).limit(400), "Aufträge");
    const jeFa = new Map();
    jobs.forEach((j) => { const nr = String(j.fa_nr || "").trim(); if (nr && !jeFa.has(nr)) jeFa.set(nr, j); });
    if (!jeFa.size) return 0;
    const nrn = [...jeFa.keys()];
    const fas = [];
    for (let i = 0; i < nrn.length; i += 100) {
      fas.push(...await lesen(alt.db.from("erp_belege").select(FA_SPALTEN).eq("typ", "fertigung").in("nr", nrn.slice(i, i + 100)), "FAs"));
    }
    const offen = fas.filter((fa) => {
      const d = fa.daten || {};
      const j = jeFa.get(fa.nr);
      return !d.kunde_auftrag && !d.lager_fa && j && d.kunde_auftrag_wbg !== j.wbg_url;
    }).slice(0, JE_DURCHGANG);
    for (const fa of offen) {
      if (!darfHintergrund()) break;
      const t = await trefferFuerFa(fa, jeFa.get(fa.nr).wbg_url, { schreiben: true }).catch(() => null);
      if (t && t.b) n++;
      await new Promise((res) => setTimeout(res, 300));
    }
  } catch (f) {
    console.warn("Kundenauftrag aus WBG:", f);
  } finally { laeuft = false; }
  return n;
}

let takt = null;
export function kundenAuftragWaechter() {
  if (takt) return;
  if (window.TEST) { window.TEST.kundenAuftragVerknuepfen = () => verknuepfenDurchgang(); return; }
  takt = setInterval(() => { verknuepfenDurchgang().catch(() => {}); }, 5 * 60000);
  setTimeout(() => { verknuepfenDurchgang().catch(() => {}); }, 90000);
}
