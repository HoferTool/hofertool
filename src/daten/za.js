// Zuordnung Bestellung ZA extern → FA und Arbeitsgang (klein, damit QS und FA-Stand es ohne das ERP laden)

// FA und Arbeitsgang einer Position einer Bestellung ZA extern. Seit 1.1185.0 kann eine Bestellung
// Positionen aus mehreren FAs haben (Positionen hinzufügen): dann stehen FA und Arbeitsgang an der
// Position (daten.fa_id, fa_nr, ag_pos), sonst gilt der Kopf wie bisher.
export function zaZuordnung(b, p) {
  const k = (b && b.daten) || {}, q = (p && p.daten) || {};
  if (q.fa_id || q.fa_nr) return { fa_id: q.fa_id || null, fa_nr: q.fa_nr ? String(q.fa_nr) : "", ag_pos: q.ag_pos ?? k.ag_pos ?? null };
  return { fa_id: k.fa_id || null, fa_nr: k.fa_nr ? String(k.fa_nr) : "", ag_pos: k.ag_pos ?? q.ag_pos ?? null };
}
// Gehört Position p der Bestellung b zum FA fa?
export const zaGehoertZu = (b, p, fa) => {
  const z = zaZuordnung(b, p);
  return (z.fa_id && z.fa_id === fa.id) || (!!z.fa_nr && z.fa_nr === String(fa.nr));
};

