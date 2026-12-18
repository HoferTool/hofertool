-- =================================================================
--  WICHTELN: PERSONEN AUSNEHMEN (Wunsch Patrick 18. Dezember 2026)
--
--  Wer in einem Jahr nicht mitmacht (2026: Ledion), steht in
--  wichtel_ohne. Diese Person bekommt keine Geschenknummer und steht
--  nicht im Drehrad. Die Nummern gehen dann von 1 bis Anzahl
--  Mitmachende. Ändert sich die Liste, mit
--    delete from wichtel_nummern where jahr = 2026;
--  neu verteilen (passiert beim nächsten Abruf von selbst).
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create table if not exists public.wichtel_ohne (
  jahr int not null,
  person_id uuid not null references public.profiles(id) on delete cascade,
  primary key (jahr, person_id)
);
alter table public.wichtel_ohne enable row level security;
revoke all on public.wichtel_ohne from anon, authenticated;

-- Wer mitmacht: HOFERTIME-Konto und nicht ausgenommen
create or replace function public.wichtel_dabei(p_jahr int, p_person uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from zeit_personen z where z.person_id = p_person and z.erfasst = true)
     and not exists (select 1 from wichtel_ohne o where o.jahr = p_jahr and o.person_id = p_person);
$$;
revoke all on function public.wichtel_dabei(int, uuid) from public, anon, authenticated;

create or replace function public.wichtel_verteilen(p_jahr int)
returns void language plpgsql security definer set search_path = public as $$
declare r record; frei int[]; n int;
begin
  perform pg_advisory_xact_lock(hashtext('wichtel_verteilen'));
  select count(*) into n from zeit_personen z where z.erfasst = true and wichtel_dabei(p_jahr, z.person_id);
  for r in select z.person_id from zeit_personen z
           where z.erfasst = true and wichtel_dabei(p_jahr, z.person_id)
             and not exists (select 1 from wichtel_nummern w where w.jahr = p_jahr and w.person_id = z.person_id)
           order by random() loop
    select array_agg(g order by random()) into frei
      from generate_series(1, n) g
      where g not in (select nummer from wichtel_nummern where jahr = p_jahr);
    insert into wichtel_nummern (jahr, person_id, nummer)
      values (p_jahr, r.person_id, coalesce(frei[1], (select coalesce(max(nummer), 0) + 1 from wichtel_nummern where jahr = p_jahr)));
  end loop;
end $$;
revoke all on function public.wichtel_verteilen(int) from public, anon, authenticated;

-- Eigene Nummer: Ausgenommene bekommen keine (HOFERTIME zeigt dann nichts)
create or replace function public.wichtel_meine_nummer()
returns int language plpgsql security definer set search_path = public as $$
declare j int := extract(year from now() at time zone 'Europe/Zurich'); nr int;
begin
  if not wichtel_dabei(j, auth.uid()) then return null; end if;
  perform wichtel_verteilen(j);
  select nummer into nr from wichtel_nummern where jahr = j and person_id = auth.uid();
  return nr;
end $$;
revoke all on function public.wichtel_meine_nummer() from public, anon;
grant execute on function public.wichtel_meine_nummer() to authenticated;

-- Drehrad: nur Mitmachende
create or replace function public.wichtel_namen()
returns setof text language sql stable security definer set search_path = public as $$
  select distinct split_part(trim(p.full_name), ' ', 1) as vorname
  from public.zeit_personen z
  join public.profiles p on p.id = z.person_id
  where z.erfasst = true
    and public.wichtel_dabei(extract(year from now() at time zone 'Europe/Zurich')::int, z.person_id)
    and coalesce(trim(p.full_name), '') <> ''
    and (select public.darf_lesen())
    and not coalesce((select public.ist_extern()), false)
  order by 1;
$$;
revoke all on function public.wichtel_namen() from public, anon;
grant execute on function public.wichtel_namen() to authenticated;

-- 2026: Ledion macht nicht mit; Michel am 18.12. nach der Verteilung
-- herausgenommen (seine Nummer 3 bleibt leer, die übrigen behalten ihre)
insert into wichtel_ohne (jahr, person_id)
  select 2026, p.id from profiles p where trim(p.full_name) in ('Ledion Latifi', 'Michel Bolinger')
  on conflict do nothing;
delete from wichtel_nummern w using wichtel_ohne o
  where w.jahr = o.jahr and w.person_id = o.person_id;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'wichtel_dabei')
  and exists (select 1 from wichtel_ohne where jahr = 2026) then 'ok' else 'FEHLT' end as wichtel_ohne;
