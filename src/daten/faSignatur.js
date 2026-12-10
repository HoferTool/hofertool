// =================================================================
//  ELEKTRONISCHE SIGNATUREN JE ARBEITSGANG IM FA (seit 1.1164.0)
//  Patrick 10. Dezember 2026: „in der spalte datum visum sollen
//  elektronische signaturen zu sehen sein, nach abschluss der
//  arbeitsgänge. bei drehen komplett dort auch die gemeldete stückzahl“.
//  Nur gerechnet, nichts gespeichert: wer und wann kommt aus dem, was
//  beim Abschluss ohnehin festgehalten wird:
//    von Hand abgehakt / Kontrolle quittiert   daten.ap[i].erledigt_am, erledigt_von, visum
//    Material bereitstellen                    erster Wechsel auf Rüsten (auftrag_zustand_verlauf)
//    Maschine einrichten                       Start des Erstteil-Protokolls, sonst Wechsel Rüsten → läuft
//    Erstteilprüfung                           Freigabe im Erstteil-Protokoll, sonst Wechsel auf läuft
//    Drehen komplett                           Wechsel auf fertig (an der Maschine abgemeldet)
//                                              + höchste gemeldete Stückzahl (production_records)
//    Waschen fettfrei                          Start der folgenden Kontrolle
//    ZA extern                                 letzter Wareneingang der Bestellung ZA extern
//    Versand/Einlagern                         letzte Einlagerung (Fertigmeldung)
//  Ohne Angaben steht nur „erledigt“.
// =================================================================

const erster = (liste, f) => (liste || []).filter(f).sort((a, b) => String(a.am).localeCompare(String(b.am)))[0] || null;
const letzter = (liste, f) => (liste || []).filter(f).sort((a, b) => String(b.am).localeCompare(String(a.am)))[0] || null;

// q: { verlauf [{von, nach, wer, am}], job {ended_at, ended_by}, erstteil {erstellt_am, erstellt_von,
//      abgeschlossen_am, entscheid, visum, geaendert_von}, stueck, einlagerungen [{am, von, wer}],
//      zaEingaenge [{ag_pos, am, von}], name(id) → Text }
// stand: Ergebnis von faStandRechnen. Gibt je Arbeitsgang { fertig, wer, am, stueck, bisher } zurück.
export function faSignaturen(stand, q) {
  const name = q.name || ((x) => x || "");
  const v = q.verlauf || [];
  const et = q.erstteil || null;
  const s = (wer, am) => ({ wer: wer || "", am: am || null });
  const ausVerlauf = (x) => (x ? s(name(x.wer), x.am) : null);
  const ap = (stand && stand.ap) || [];
  return ap.map((ag, i) => {
    let sig = null;
    if (ag.fertig) {
      if (ag.erledigt_am) sig = s(ag.visum || name(ag.erledigt_von), ag.erledigt_am);
      else if (ag.art === "material") sig = ausVerlauf(erster(v, (x) => x.nach === "ruesten") || erster(v, (x) => x.nach === "laeuft"));
      else if (ag.art === "einrichten") sig = et && et.erstellt_am ? s(name(et.erstellt_von), et.erstellt_am)
        : ausVerlauf(erster(v, (x) => x.von === "ruesten") || erster(v, (x) => x.nach === "laeuft"));
      else if (ag.art === "erstteil") sig = et && et.abgeschlossen_am && et.entscheid === "freigabe"
        ? s(et.visum || name(et.geaendert_von || et.erstellt_von), et.abgeschlossen_am)
        : ausVerlauf(erster(v, (x) => x.nach === "laeuft"));
      else if (ag.art === "drehen") {
        sig = ausVerlauf(letzter(v, (x) => x.nach === "fertig"));
        if (!sig && q.job && q.job.ended_at) sig = s(name(q.job.ended_by), q.job.ended_at);
      } else if (ag.art === "waschen") {
        const k = ap.slice(i + 1).find((x) => (x.art === "zwischen" || x.art === "end") && (x.begonnen_am || x.erledigt_am));
        if (k) sig = s(name(k.begonnen_von) || (k.begonnen_am ? "" : k.visum), k.begonnen_am || k.erledigt_am);
      } else if (ag.art === "za") {
        const e = letzter(q.zaEingaenge, (x) => x.ag_pos == null || Number(x.ag_pos) === Number(ag.pos));
        if (e) sig = s(name(e.von) || e.wer, e.am);
      } else if (ag.art === "versand") {
        const e = letzter(q.einlagerungen, () => true);
        if (e) sig = s(name(e.von) || e.wer, e.am);
      }
    }
    const stueck = ag.art === "drehen" && Number(q.stueck) > 0 ? Number(q.stueck) : 0;
    return { fertig: !!ag.fertig, wer: (sig && sig.wer) || "", am: (sig && sig.am) || null, stueck,
      // Läuft das Drehen noch, steht die bisher gemeldete Zahl ohne Signatur
      bisher: !ag.fertig && stueck > 0 };
  });
}
