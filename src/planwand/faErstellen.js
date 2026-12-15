// =================================================================
//  FA ERSTELLEN AUS DER PLANWAND
//  Seit 1.986.0 (Wunsch Patrick 30. November 2026): „ein Fertigungsauftrag
//  wird zukünftig nicht mehr über den Kundenauftrag angelegt, er wird über
//  die Planwand angelegt“, „im Auftrag (Planungsobjekt) einen Button FA
//  erstellen, die Menge des Planungsobjektes vorgeschlagen, aber
//  überschreibbar; die Infos im FA aus Arbeitsplan, Artikel und
//  Planungsobjekt“. Der Bezug zum Kundenauftrag entsteht erst beim
//  Lieferschein (Bestand je FA, Charge = FA-Nr.).
//
//  Legt den FA im HOFER-ERP an (nächste Nummer aus dem FA-Nummernkreis,
//  Arbeitsplan und Kunde des Artikels mit derselben HOCO Nr., Index aus der
//  WBG, Maschine, Start und Abruf aus dem Auftrag) und schreibt die Nummer
//  als FA Nr. an den Auftrag. Der Auslöser jobs_erp_fa
//  (sql/erp-fa-laufend.sql) findet den FA dann schon und lässt ihn in Ruhe
//  (kein aus_planwand); den Planwand-Stand holt das ERP beim Laden selbst.
//  Lädt nur, was es braucht, nicht das ganze ERP.
// =================================================================
import { alt } from "../bruecke.jsx";
import { einfuegen, loeschen, seitenweise, nummernLaden, naechsteNummer, zahl, erpGeaendert } from "../daten/erp.js";

// Fertig bis: wie der Auslöser, Start plus die Arbeitstage als Kalendertage
function terminAus(auftrag) {
  if (!auftrag.planned_from) return null;
  const t = new Date(auftrag.planned_from + "T12:00:00");
  t.setDate(t.getDate() + Math.ceil((Number(auftrag.planned_days) || 1) * 7 / 5));
  return alt.isoDatum(t);
}

// Offene Kundenaufträge (Positionen) mit diesem Artikel, älteste Fälligkeit zuerst
async function offeneAuftraege(artikelId) {
  try {
    const rp = await alt.zeitlimit(alt.db.from("erp_positionen").select("id, beleg_id, pos, menge, termin, daten").eq("artikel_id", artikelId), 10000, "Positionen");
    const pos = rp.data || [];
    if (!pos.length) return [];
    const rb = await alt.zeitlimit(alt.db.from("erp_belege").select("id, nr, typ, status, partner_id, daten").in("id", [...new Set(pos.map((p) => p.beleg_id))]), 10000, "Aufträge");
    const belege = new Map((rb.data || []).filter((b) => b.typ === "auftrag" && b.status !== "storniert" && b.status !== "abgeschlossen").map((b) => [b.id, b]));
    const pids = [...new Set([...belege.values()].map((b) => b.partner_id).filter(Boolean))];
    const rk = pids.length ? await alt.db.from("erp_partner").select("id, nr, name").in("id", pids) : { data: [] };
    const kunden = new Map((rk.data || []).map((k) => [k.id, k]));
    const datum = (t) => (t ? String(t).slice(0, 10).split("-").reverse().join(".") : "");
    return pos.filter((p) => belege.has(p.beleg_id)).map((p) => {
      const b = belege.get(p.beleg_id);
      const k = kunden.get(b.partner_id);
      // Nächste Fälligkeit aus dem Lieferplan, sonst der Termin der Position
      const naechst = ((p.daten || {}).abrufe || []).filter((x) => !x.erledigt).map((x) => x.termin).filter(Boolean).sort()[0] || p.termin || "";
      return { b, p, termin: naechst,
        text: "Auftrag " + b.nr + " · Pos " + p.pos + (k ? " · " + k.name : "") + " · " + alt.zahlText(Number(p.menge) || 0) + " Stk"
          + (naechst ? " · fällig " + datum(naechst) : "") + ((b.daten || {}).ihre_nr ? " · Best. " + b.daten.ihre_nr : "") };
    }).sort((x, y) => String(x.termin || "9").localeCompare(String(y.termin || "9")));
  } catch (_) { return []; }
}

// Gibt die neue FA Nr. zurück oder null (abgebrochen oder Fehler)
export async function faAusPlanwand(auftrag, idx) {
  const hoco = String(auftrag.job_number || "").trim();
  if (!hoco) { alt.meldung("Der Auftrag hat keine HOCO Nr.", "warn"); return null; }
  if (auftrag.fa_nr) { alt.meldung("Der Auftrag hat schon die FA Nr. " + auftrag.fa_nr + ".", "warn"); return null; }

  let artikel;
  try {
    const r = await alt.zeitlimit(alt.db.from("erp_artikel").select("*").eq("art", "hofer").eq("nr", hoco).limit(5), 10000, "Artikel lesen");
    if (r.error) throw r.error;
    artikel = (r.data || [])[0];
  } catch (e) {
    alt.meldung("Artikel nicht lesbar: " + ((e && e.message) || e), "fehler");
    return null;
  }
  if (!artikel) {
    alt.meldung("Zu " + hoco + " gibt es im HOFER-ERP keinen Artikel. Zuerst den Artikel mit Arbeitsplan anlegen.", "warn");
    return null;
  }
  const ap = artikel.arbeitsplan || [];
  // Offene Kundenaufträge mit diesem Artikel zur Wahl (seit 1.1000.0, Patrick 2. Dezember 2026: „beim
  // Erstellen des FA soll ein Auswahlfenster über die offenen Aufträge aufgehen und mit dem Auftrag
  // verlinkt werden können … wenn kein Auftrag verlinkt wird, gilt es als Lager-FA ohne Kundenauftrag“)
  const auftraege = await offeneAuftraege(artikel.id);
  const w = await alt.dialogFelder({
    titel: "FA erstellen · " + hoco, bestaetigen: "FA erstellen",
    text: (ap.length ? "Der FA übernimmt den Arbeitsplan des Artikels (" + ap.length + " Arbeitsgänge)" : "Der Artikel hat noch keinen Arbeitsplan")
      + (idx ? ", Index " + idx : "") + ". Die FA Nr. kommt aus dem Nummernkreis und steht danach am Auftrag.",
    felder: [{ name: "menge", label: "Menge", wert: auftrag.target_quantity ? String(auftrag.target_quantity) : "", dezimal: true, pflicht: true },
      { name: "kauf", label: "Kundenauftrag", wert: "",
        auswahl: [["", "– ohne: Lager-FA –"], ...auftraege.map((x) => [x.p.id, x.text])] }],
  });
  if (!w) return null;
  const menge = zahl(w.menge);
  if (!(menge > 0)) { alt.meldung("Bitte eine Menge über 0 eingeben.", "warn"); return null; }
  // Danach der Arbeitsplan zum Anpassen (seit 1.1250.0, Patrick 15. Dezember 2026: „wenn man auf fa
  // erstellen drückt, egal wo, soll noch ein fenster mit dem arbeitsplan aufgehen“)
  const { arbeitsplanAnpassen, apGeaendert, apInsArtikel } = await import("./FaArbeitsplan.jsx");
  const apWahl = await arbeitsplanAnpassen({ titel: "Arbeitsplan für den FA · " + hoco,
    text: alt.zahlText(menge) + " Stk" + (idx ? ", Index " + idx : "") + ". Arbeitsgänge prüfen und bei Bedarf anpassen, dann „FA erstellen“.", ap });
  if (!apWahl) return null;
  const apFa = apWahl.ap;
  // Gewählt „auch im Artikel“ und geändert: zuerst den Artikel, dann gilt für den FA wieder der Artikel
  const apEigen = apGeaendert(ap, apFa) && !(apWahl.imArtikel && await apInsArtikel(artikel, apFa));

  const kauf = auftraege.find((x) => String(x.p.id) === String(w.kauf)) || null;
  let kopf = null;
  try {
    const [nrn, nummern] = await Promise.all([
      seitenweise("erp_belege", "nr", (q) => q.eq("typ", "fertigung")),
      nummernLaden().catch(() => ({})),
    ]);
    const nr = naechsteNummer(nummern, "fertigung", nrn.map((x) => x.nr));
    const m = (alt.prod.maschinen || []).find((x) => x.id === auftrag.machine_id) || {};
    kopf = await einfuegen("erp_belege", { typ: "fertigung", nr, partner_id: (kauf && kauf.b.partner_id) || artikel.kunde_id || null, art: "einzel", status: "offen",
      bezug_id: kauf ? kauf.b.id : null,
      datum: alt.isoDatum(new Date()), daten: {
        // Verknüpfter Kundenauftrag für WBG und Begleitblatt, sonst Lager-FA
        ...(kauf ? { kunde_auftrag: { id: kauf.b.id, nr: kauf.b.nr, pos: kauf.p.pos, position_id: kauf.p.id, ihre_nr: (kauf.b.daten || {}).ihre_nr || null } }
          : { lager_fa: true }),
        ap: apFa.map((x) => ({ ...x, erledigt_am: null })),
        // Von Hand angepasst: der FA behält seinen eigenen Arbeitsplan (apZusammen in faDrucken.js)
        ...(apEigen ? { ap_angepasst: true } : {}),
        // Nicht „aus_planwand“: sonst schlösse der Auslöser jobs_erp_fa den FA, sobald der Auftrag auf
        // der Planwand fertig ist. Fertig ist er erst mit der vollen Menge eingelagert (1.987.0).
        aus_knopf: true,
        planwand: { job_id: auftrag.id, artikel_id: artikel.id, maschine: m.name || null, maschine_nr: m.machine_number || null,
          stand: auftrag.plan_status || null, start: auftrag.planned_from || null, tage: auftrag.planned_days || null,
          abruf: auftrag.abruf_info || null, material: auftrag.material_bez || null },
      } });
    await einfuegen("erp_positionen", { beleg_id: kopf.id, pos: 10, artikel_id: artikel.id, menge, einheit: artikel.einheit || "Stk",
      termin: terminAus(auftrag), bezug_id: kauf ? kauf.p.id : null, daten: { idx: idx || artikel.idx || "" } });
    const u = await alt.zeitlimit(alt.db.from("jobs").update({ fa_nr: nr, fa_erstellt: true }).eq("id", auftrag.id), 10000, "FA Nr. speichern");
    if (u.error) throw u.error;
    alt.merkeSchritt("FA Nr. " + nr, [alt.rueckSetz("jobs", { fa_nr: null, fa_erstellt: false }, { id: auftrag.id })]);
    auftrag.fa_nr = nr;
    auftrag.fa_erstellt = true;
    // Offenes HOFER-ERP in einem anderen Fenster lädt neu, damit der FA gleich in der Liste steht
    erpGeaendert("fertigung");
    alt.meldung("FA " + nr + " erstellt" + (kauf ? ", verknüpft mit Auftrag " + kauf.b.nr + "." : " als Lager-FA."), "gut");
    // Gleich die WBG dazu (seit 1.1250.0, Patrick 15. Dezember 2026: „sobald der fa erstellt ist, soll
    // gleich mit dem fa der warenbegleitschein erstellt werden“); ein Fehler dort lässt den FA stehen
    try { await (await import("./faDrucken.js")).wbgZumFa(nr); } catch (_) { /* Meldung kommt von dort */ }
    return nr;
  } catch (e) {
    // Halb angelegt nützt niemandem: den FA wieder wegnehmen
    if (kopf) { try { await loeschen("erp_belege", kopf.id); } catch (_) { /* bleibt im ERP sichtbar */ } }
    const t = String((e && e.message) || e);
    alt.meldung("FA nicht erstellt: " + t, "fehler");
    try { alt.fehlerMerken && alt.fehlerMerken("FA aus Planwand", t); } catch (_) { /* nur Protokoll */ }
    return null;
  }
}
