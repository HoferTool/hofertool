-- =================================================================
--  WICHTELN IM PAUSENRAUM (seit 1.1229.0, Dezember 2026)
--
--  Das Drehrad im Pausenraum zeigt die Vornamen aller Personen mit
--  HOFERTIME-Konto (zeit_personen.erfasst). Die Tabelle dürfen sonst nur
--  Zeit-Admins lesen; diese Funktion gibt darum nur die Vornamen heraus,
--  sonst nichts, und nur an angemeldete Konten mit Leserecht, nicht an
--  Externe.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.wichtel_namen()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select distinct split_part(trim(p.full_name), ' ', 1) as vorname
  from public.zeit_personen z
  join public.profiles p on p.id = z.person_id
  where z.erfasst = true
    and coalesce(trim(p.full_name), '') <> ''
    and (select public.darf_lesen())
    and not coalesce((select public.ist_extern()), false)
  order by 1;
$$;

revoke all on function public.wichtel_namen() from public, anon;
grant execute on function public.wichtel_namen() to authenticated;

notify pgrst, 'reload schema';

-- Probe
select case when exists (select 1 from pg_proc where proname = 'wichtel_namen')
  then 'ok' else 'FEHLT' end as wichtel_namen;
