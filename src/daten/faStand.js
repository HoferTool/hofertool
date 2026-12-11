// =================================================================
//  STAND EINES FERTIGUNGSAUFTRAGS JE ARBEITSGANG
//  Seit 1.987.0 (Patrick 30. November 2026): Der FA steht immer im
//  aktuellen Arbeitsgang seines Arbeitsplans und rückt von selbst weiter:
//    Material bereitstellen   seit 1.1074.0, solange die Maschine nach dem Ende des
//                             vorigen Auftrags frei ist und dieser als Nächstes
//                             wartet (job.bereit), bis „Nächster Auftrag richten“;
//                             sonst gilt er als erledigt
//    Maschine einrichten      sobald der Auftrag auf der Planwand startet (Rüsten)
//    Erstteilprüfung          sobald die QS den Prüfbericht startet
//    Drehen komplett          ab der Produktionsfreigabe bis an der Maschine abgemeldet
//    Waschen fettfrei         automatisch nach der Fertigmeldung an der Maschine,
//                             bis Zwischen- oder Endkontrolle gestartet wird
//    Zwischen-/Endkontrolle   Start und Quittieren mit Visum in der QS
//                             (Reiter Prüfberichte, Liste „Kontrollen“)
//    ZA extern                sobald die Bestellung ZA extern zum FA angelegt ist
//                             (Vorab-Bestellung erst mit ihrem Lieferschein),
//                             erledigt mit dem Wareneingang über die volle Menge
//    Versand/Einlagern        erledigt, wenn die volle Menge eingelagert und der FA
//                             abgeschlossen ist (seit 1.987.3 fragt das Einlagern
//                             bei voller Menge nach, es darf auch mehr werden);
//                             dann ist der FA fertig
//  „In der Planwand nicht anzeigen“: bis Drehen komplett zeigt die Planwand
//  den Stand schon selbst. Gerechnet wird nur, gespeichert werden Start und
//  Quittung der Kontrollen (daten.ap[i].begonnen_am / erledigt_am / visum)
//  und von Hand abgehakte Arbeitsgänge.
// =================================================================

// Art eines Arbeitsgangs aus seiner Beschreibung
export function agArt(ag) {
  const t = String((ag && ag.bez) || "").toLowerCase();
  if (ag && ag.extern) return "za";
  if (/material/.test(t)) return "material";
  if (/einricht|rüsten|ruesten/.test(t)) return "einrichten";
  if (/erstteil/.test(t)) return "erstteil";
  if (/zwischenkontroll/.test(t)) return "zwischen";
  if (/endkontroll|schlusskontroll/.test(t)) return "end";
  if (/wasch|reinig/.test(t)) return "waschen";
  if (/versand|einlager|spedition|abpack|verpack/.test(t)) return "versand";
  if (/za extern|zusatz.*extern|extern/.test(t)) return "za";
  if (/dreh|fräs|fraes|schleif|bearbeit/.test(t)) return "drehen";
  return "andere";
}
export const istKontrolle = (art) => art === "zwischen" || art === "end";

// info: { job, erstteil: { begonnen, freigabe }, za: [{ ag_pos, vorab, ls, menge, eingang }],
//         eingelagert, menge }
// Gibt { started, i, ap: [{ ...ag, art, fertig, auto, laeuft }], text, fertig } zurück.
export function faStandRechnen(fa, info) {
  const ap = ((fa && fa.daten) || {}).ap || [];
  const job = info.job || null;
  const ps = job ? job.plan_status : (((fa && fa.daten) || {}).planwand || {}).stand;
  const nachRuesten = ps === "laeuft" || ps === "fertig";
  // Nächster auf einer freien Maschine, noch nicht gerichtet (seit 1.1074.0)
  const wartet = !!(job && job.bereit && (ps || "geplant") === "geplant");
  const erst = info.erstteil || {};
  const menge = Number(info.menge) || 0;
  const eingelagert = Number(info.eingelagert) || 0;
  const voll = menge > 0 && eingelagert >= menge - 1e-9;
  const zu = !!fa && fa.status === "abgeschlossen";
  const zaJe = (ag) => (info.za || []).filter((z) => z.ag_pos == null || Number(z.ag_pos) === Number(ag.pos));
  // Wurde eine spätere Kontrolle schon gestartet? Dann ist Waschen vorbei.
  // Langläufer mit Teileinlagerung (Patrick 30. November 2026: „dann ist der Status immer im Drehen
  // komplett, bis Endkontrolle oder der FA über die volle Menge eingelagert ist“)
  const langlaeufer = eingelagert > 0 && !voll;
  const endGestartet = ap.some((x) => agArt(x) === "end" && (x.begonnen_am || x.erledigt_am));
  const kontrolleSpaeter = (i) => ap.slice(i + 1).some((x) => istKontrolle(agArt(x)) && (x.begonnen_am || x.erledigt_am));
  const liste = ap.map((ag, i) => {
    const art = agArt(ag);
    let fertig = !!ag.erledigt_am, auto = false, laeuft = false;
    if (!fertig) {
      if (art === "material") { fertig = !wartet; auto = fertig; laeuft = wartet; }
      else if (art === "einrichten") { fertig = nachRuesten || !!erst.begonnen || !!erst.freigabe; auto = fertig; }
      else if (art === "erstteil") { fertig = !!erst.freigabe || nachRuesten; auto = fertig; laeuft = !fertig && !!erst.begonnen; }
      else if (art === "drehen") { fertig = langlaeufer ? endGestartet : ps === "fertig"; auto = fertig; }
      else if (art === "waschen") { fertig = kontrolleSpaeter(i); auto = fertig; }
      else if (istKontrolle(art)) { laeuft = !!ag.begonnen_am; }
      else if (art === "za") {
        const z = zaJe(ag).filter((x) => !x.vorab || x.ls);
        const soll = z.reduce((s, x) => s + (Number(x.menge) || 0), 0);
        const ein = z.reduce((s, x) => s + (Number(x.eingang) || 0), 0);
        laeuft = z.length > 0;
        fertig = laeuft && soll > 0 && ein >= soll - 1e-9; auto = fertig;
      } else if (art === "versand") { fertig = zu; auto = fertig; }
    }
    return { ...ag, art, fertig, auto, laeuft };
  });
  // Volle Menge eingelagert: alles davor gilt als erledigt
  // Volle Menge eingelagert: alles vor Versand/Einlagern gilt als erledigt; der FA bleibt dort, bis
  // er abgeschlossen ist (Patrick 1. Dezember 2026: „es soll gefragt werden, ob der Auftrag
  // abgeschlossen werden soll, es kann auch sein, dass wir mehr herstellen als geplant“)
  if (voll || zu) liste.forEach((x) => { if (!x.fertig && (zu || x.art !== "versand")) { x.fertig = true; x.auto = true; } });
  // Langläufer: ist die Endkontrolle gestartet, gilt alles davor als erledigt
  if (langlaeufer && endGestartet) {
    const e = liste.findIndex((x) => x.art === "end" && (x.begonnen_am || x.erledigt_am));
    liste.forEach((x, n) => { if (n < e && !x.fertig) { x.fertig = true; x.auto = true; } });
  }
  const started = !!(wartet || ps === "ruesten" || nachRuesten || erst.begonnen || liste.some((x) => x.erledigt_am || x.begonnen_am) || eingelagert > 0);
  const i = started ? liste.findIndex((x) => !x.fertig) : -1;
  const fertig = liste.length > 0 ? liste.every((x) => x.fertig) : zu;
  const text = fertig ? "fertig" : !started ? "offen" : i >= 0 ? (liste[i].bez || "Arbeitsgang " + (liste[i].pos || i + 1)) : "in Arbeit";
  // Langläufer (Patrick 30. November 2026: „laufend über FA eingelagert und geliefert“): Teilmengen
  // sind jederzeit erlaubt, der Stand zeigt sie nur dazu; Endkontrolle einmal am Schluss
  const teil = !voll && eingelagert > 0 ? eingelagert : 0;
  return { started, i, ap: liste, text, fertig, eingelagert, menge, teil };
}

// Bestellungen ZA extern eines FA (Bestellungen mit daten.fremdleistung und fa_id)
export function zaInfo(d, fa) {
  const aus = [];
  for (const b of d.belege) {
    const k = b.daten || {};
    if (b.typ !== "bestellung" || !k.fremdleistung || b.status === "storniert") continue;
    // Seit 1.1184.0 kann FA und Arbeitsgang an der Position stehen (Positionen aus mehreren FAs)
    for (const p of d.posJe.get(b.id) || []) {
      const q = p.daten || {};
      const pf = q.fa_id || q.fa_nr ? { id: q.fa_id, nr: q.fa_nr } : { id: k.fa_id, nr: k.fa_nr };
      if (pf.id !== fa.id && !(pf.nr && String(pf.nr) === String(fa.nr))) continue;
      const eingang = d.bewegungen.filter((x) => x.position_id === p.id && x.art === "eingang").reduce((s, x) => s + (Number(x.menge) || 0), 0);
      aus.push({ ag_pos: (q.fa_id || q.fa_nr ? q.ag_pos : k.ag_pos) ?? q.ag_pos ?? null, vorab: !!k.vorab, ls: !!k.lieferschein_am, menge: Number(p.menge) || 0, eingang });
    }
  }
  return aus;
}

// Stand eines FA aus den geladenen ERP-Daten (allesLaden holt dazu die
// Aufträge der Planwand und die Erstteil-Protokolle der offenen FAs)
export function faStandAus(d, fa) {
  const pos = d.posJe.get(fa.id) || [];
  const ids = new Set(pos.map((p) => p.id));
  const eingelagert = d.bewegungen.filter((x) => x.art === "fertig" && (ids.has(x.position_id) || (!x.position_id && x.beleg_id === fa.id)))
    .reduce((s, x) => s + (Number(x.menge) || 0), 0);
  const menge = pos.reduce((s, p) => s + (Number(p.menge) || 0), 0);
  const nr = String(fa.nr);
  return faStandRechnen(fa, { job: (d.jobJeFa && d.jobJeFa.get(nr)) || null, erstteil: (d.erstteilJeFa && d.erstteilJeFa.get(nr)) || {},
    za: zaInfo(d, fa), eingelagert, menge });
}

// Aufträge der Planwand und Erstteil-Protokolle zu FA-Nummern holen.
// db: alt.db; gibt { jobJeFa, erstteilJeFa } zurück, bei Fehlern leer.
export async function faPlanwandLaden(db, nrn) {
  const jobJeFa = new Map(), erstteilJeFa = new Map();
  const liste = [...new Set((nrn || []).map(String).filter(Boolean))];
  for (let i = 0; i < liste.length; i += 150) {
    const teil = liste.slice(i, i + 150);
    try {
      const r = await db.from("jobs").select("id, fa_nr, job_number, plan_status, machine_id, target_quantity").in("fa_nr", teil);
      (r.data || []).forEach((j) => { if (!jobJeFa.has(String(j.fa_nr)) || j.plan_status !== "fertig") jobJeFa.set(String(j.fa_nr), j); });
    } catch (_) { /* ohne Planwand-Stand */ }
    try {
      const r = await db.from("pruefprotokolle").select("fa_nr, kopf, abgeschlossen_am, entscheid").in("fa_nr", teil);
      (r.data || []).filter((p) => (p.kopf || {}).art === "erstteil").forEach((p) => {
        const k = String(p.fa_nr).trim();
        const e = erstteilJeFa.get(k) || { begonnen: false, freigabe: false };
        e.begonnen = true;
        if (p.abgeschlossen_am && p.entscheid === "freigabe") e.freigabe = true;
        erstteilJeFa.set(k, e);
      });
    } catch (_) { /* ohne QS-Stand */ }
  }
  await bereitMarkieren(db, [...jobJeFa.values()]);
  return { jobJeFa, erstteilJeFa };
}

// Ist ein geplanter Auftrag der nächste auf einer freien Maschine (dort läuft
// und rüstet nichts)? Dann steht sein FA bei „Material bereitstellen“
// (seit 1.1074.0, Patrick 4. Dezember 2026). Setzt job.bereit.
export async function bereitMarkieren(db, jobs) {
  const geplant = (jobs || []).filter((j) => j && j.machine_id && (j.plan_status || "geplant") === "geplant");
  const ids = [...new Set(geplant.map((j) => j.machine_id))];
  if (!ids.length) return;
  try {
    const r = await db.from("jobs").select("id, machine_id, plan_status, planned_from").in("machine_id", ids).is("ended_at", null);
    const je = new Map();
    (r.data || []).forEach((x) => { if (!je.has(x.machine_id)) je.set(x.machine_id, []); je.get(x.machine_id).push(x); });
    geplant.forEach((j) => {
      const liste = je.get(j.machine_id) || [];
      if (liste.some((x) => x.plan_status === "laeuft" || x.plan_status === "ruesten")) return;
      const erster = liste.filter((x) => x.planned_from && x.plan_status !== "fertig")
        .sort((a, b) => String(a.planned_from).localeCompare(String(b.planned_from)))[0];
      if (erster && erster.id === j.id) j.bereit = true;
    });
  } catch (_) { /* ohne „bereit“ */ }
}
