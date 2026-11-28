-- Test ERP: doppelte Positionen aus der Gewatec-Übernahme entfernen.
-- Warum: Die Gewatec-Ansicht der Lieferscheinpositionen wiederholt eine Position
-- einmal je Lieferplan-Zeile. Bei der ersten Übernahme kamen darum 978 Lieferschein-
-- und 978 Rechnungspositionen (2026) mehrfach in denselben Beleg, z. B. 14-mal
-- 60'000 Stück. Das verdoppelt Umsatz, gelieferte Mengen und offene Mengen
-- (gefunden beim Bau der Statistik, 28. November 2026).
-- Was die Datei tut:
--  * sichert jede doppelte Position zuerst in erp_positionen_doppelt_sicherung
--    (so lässt sich alles zurückholen),
--  * lässt Verweise (Folgepositionen, Lagerbewegungen) auf die verbleibende zeigen,
--  * löscht dann nur die Wiederholungen. Je Beleg und Gewatec-Position bleibt genau eine.
-- Nur Positionen mit daten.gewatec sind betroffen, im HoferTool erfasste nie.
-- Gefahrlos mehrfach ausführbar.

create table if not exists public.erp_positionen_doppelt_sicherung (like public.erp_positionen including defaults);
alter table public.erp_positionen_doppelt_sicherung add column if not exists gesichert_am timestamptz default now();
alter table public.erp_positionen_doppelt_sicherung enable row level security;

begin;
create temp table doppelt on commit drop as
with x as (
  select p.id, p.beleg_id,
    coalesce(p.daten->'gewatec'->>'RechnungsPosition', p.daten->'gewatec'->>'LieferscheinPosition',
             p.daten->'gewatec'->>'AuftragsPosition', p.daten->'gewatec'->>'BestellPosition') as k
  from public.erp_positionen p where p.daten ? 'gewatec'
), r as (
  select id, beleg_id, k, first_value(id) over (partition by beleg_id, k order by id) as behalten,
         row_number() over (partition by beleg_id, k order by id) as n
  from x where k is not null
)
select id, behalten from r where n > 1;

insert into public.erp_positionen_doppelt_sicherung
  select p.*, now() from public.erp_positionen p join doppelt d on d.id = p.id
  where not exists (select 1 from public.erp_positionen_doppelt_sicherung s where s.id = p.id);

update public.erp_positionen p set bezug_id = d.behalten from doppelt d where p.bezug_id = d.id;
update public.erp_bewegungen b set position_id = d.behalten from doppelt d where b.position_id = d.id;
delete from public.erp_positionen p using doppelt d where p.id = d.id;
commit;

notify pgrst, 'reload schema';

select case when count(*) = 0 then 'ok' else 'FEHLT' end as probe,
  (select count(*) from public.erp_positionen_doppelt_sicherung) as gesichert
from (
  select beleg_id, coalesce(daten->'gewatec'->>'RechnungsPosition', daten->'gewatec'->>'LieferscheinPosition',
         daten->'gewatec'->>'AuftragsPosition', daten->'gewatec'->>'BestellPosition') k
  from public.erp_positionen where daten ? 'gewatec'
  group by 1, 2 having count(*) > 1
) x;
