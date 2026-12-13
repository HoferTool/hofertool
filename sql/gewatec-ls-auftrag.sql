-- Gewatec-Lieferscheine wieder mit ihrem Auftrag verbinden (1.1206.0, 13. Dezember 2026)
-- Patrick: „warum haben die lieferscheine aus gewatec keine bestellnummer, auftragsnummer etc.?“
-- Die Lieferscheine aus dem Gewatec hängen über ihre Positionen am Auftrag (bezug_id, bei noch offenem
-- Auftrag daten.auftrag_offen). Rund 530 zeigten auf Auftragspositionen, die es nicht mehr gibt (die Aufträge
-- kamen später neu aus dem Gewatec-Abgleich). Darum fehlten auf Lieferschein und Rechnung Auftragsbestätigung
-- und „Ihre Bestellung“. Diese Funktion sucht die Auftragsposition über die Gewatec-Nummer
-- (gewatec.AuftragsPosition) neu und verbindet:
--   Auftrag offen       → daten.auftrag_offen (ohne bezug_id, damit die offene Menge nicht doppelt sinkt)
--   Auftrag sonst       → bezug_id
-- Der Gewatec-Abgleich (gw_belege_echt) ruft sie bei jedem Lauf auf. Gefahrlos mehrfach.
create or replace function public.gw_ls_auftrag_verknuepfen() returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0; m int;
begin
  -- 1. Verbindung zeigt ins Leere: Auftragsposition über die Gewatec-Nummer neu suchen (Hash-Join statt
  --    Unterabfrage je Zeile, sonst läuft es in die Zeitgrenze)
  with aq as (
    select distinct on (q.daten->'gewatec'->>'AuftragsPosition') q.daten->'gewatec'->>'AuftragsPosition' gap, q.id, qb.status
    from erp_positionen q join erp_belege qb on qb.id = q.beleg_id and qb.typ = 'auftrag'
    where coalesce(q.daten->'gewatec'->>'AuftragsPosition', '') <> ''
    order by q.daten->'gewatec'->>'AuftragsPosition', qb.datum desc),
  l as (
    select p.id, aq.id ap, aq.status
    from erp_positionen p join erp_belege b on b.id = p.beleg_id and b.typ = 'lieferschein' and b.daten ? 'gewatec'
    join aq on aq.gap = p.daten->'gewatec'->>'AuftragsPosition'
    left join erp_positionen z1 on z1.id = p.bezug_id
    left join erp_positionen z2 on z2.id = nullif(p.daten->>'auftrag_offen', '')::uuid
    where z1.id is null and z2.id is null)
  update erp_positionen p set
      bezug_id = case when l.status = 'offen' then null else l.ap end,
      daten = case when l.status = 'offen' then p.daten || jsonb_build_object('auftrag_offen', l.ap::text)
                   else p.daten - 'auftrag_offen' end
    from l where p.id = l.id;
  get diagnostics m = row_count; n := n + m;
  -- 2. Auftrag inzwischen abgeschlossen: fest mit der Auftragsposition verbinden
  update erp_positionen p set bezug_id = (p.daten->>'auftrag_offen')::uuid, daten = p.daten - 'auftrag_offen'
    from erp_belege b, erp_positionen ap, erp_belege ab
    where b.id = p.beleg_id and b.typ = 'lieferschein' and b.daten ? 'gewatec' and p.daten ? 'auftrag_offen' and p.bezug_id is null
      and ap.id = (p.daten->>'auftrag_offen')::uuid and ab.id = ap.beleg_id and ab.status <> 'offen';
  get diagnostics m = row_count; n := n + m;
  return n;
end $$;
revoke execute on function public.gw_ls_auftrag_verknuepfen() from public, anon, authenticated;

select public.gw_ls_auftrag_verknuepfen() as neu_verbunden;

notify pgrst, 'reload schema';

-- Probe: Gewatec-Lieferscheinpositionen, deren Auftrag es gibt, die aber nirgends hinzeigen
with aq as (select distinct q.daten->'gewatec'->>'AuftragsPosition' gap from erp_positionen q
            join erp_belege qb on qb.id = q.beleg_id and qb.typ = 'auftrag')
select case when count(*) = 0 then 'ok' else 'FEHLT ' || count(*) end as probe
from erp_positionen p join erp_belege b on b.id = p.beleg_id and b.typ = 'lieferschein' and b.daten ? 'gewatec'
join aq on aq.gap = p.daten->'gewatec'->>'AuftragsPosition'
left join erp_positionen z1 on z1.id = p.bezug_id
left join erp_positionen z2 on z2.id = nullif(p.daten->>'auftrag_offen', '')::uuid
where z1.id is null and z2.id is null;
