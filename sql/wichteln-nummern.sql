-- =================================================================
--  WICHTEL-NUMMERN (seit 1.1235.0, Wunsch Patrick 14. Dezember 2026)
--
--  Jede Person mit HOFERTIME-Konto bekommt eine geheime Geschenknummer
--  (1 bis Anzahl Personen, zufällig verteilt). Sie sieht in HOFERTIME
--  unter „🎁 Wichteln“ nur ihre eigene Nummer, klebt sie aufs Geschenk.
--  Niemand sonst kann die Nummern lesen (Tabelle ohne Leserecht, nur die
--  Funktionen unten). Das Drehrad im Pausenraum fragt wichtel_geschenk:
--  die gibt eine freie Nummer zurück, aber nie die eigene der gezogenen
--  Person, und lässt am Schluss niemanden mit dem eigenen Geschenk übrig.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create table if not exists public.wichtel_nummern (
  jahr int not null,
  person_id uuid not null references public.profiles(id) on delete cascade,
  nummer int not null,
  vergeben_am timestamptz not null default now(),
  primary key (jahr, person_id),
  unique (jahr, nummer)
);
alter table public.wichtel_nummern enable row level security;
revoke all on public.wichtel_nummern from anon, authenticated;

-- Allen HOFERTIME-Personen ohne Nummer eine freie zufällige geben
create or replace function public.wichtel_verteilen(p_jahr int)
returns void language plpgsql security definer set search_path = public as $$
declare r record; frei int[]; n int;
begin
  perform pg_advisory_xact_lock(hashtext('wichtel_verteilen'));
  select count(*) into n from zeit_personen where erfasst = true;
  for r in select z.person_id from zeit_personen z
           where z.erfasst = true
             and not exists (select 1 from wichtel_nummern w where w.jahr = p_jahr and w.person_id = z.person_id)
           order by random() loop
    -- Zuerst eine freie Nummer von 1 bis Anzahl Personen, sonst die nächste
    select array_agg(g order by random()) into frei
      from generate_series(1, n) g
      where g not in (select nummer from wichtel_nummern where jahr = p_jahr);
    insert into wichtel_nummern (jahr, person_id, nummer)
      values (p_jahr, r.person_id, coalesce(frei[1], (select coalesce(max(nummer), 0) + 1 from wichtel_nummern where jahr = p_jahr)));
  end loop;
end $$;
revoke all on function public.wichtel_verteilen(int) from public, anon, authenticated;

-- Die eigene Nummer (nur für sich selbst)
create or replace function public.wichtel_meine_nummer()
returns int language plpgsql security definer set search_path = public as $$
declare j int := extract(year from now() at time zone 'Europe/Zurich'); nr int;
begin
  if not exists (select 1 from zeit_personen where person_id = auth.uid() and erfasst = true) then return null; end if;
  perform wichtel_verteilen(j);
  select nummer into nr from wichtel_nummern where jahr = j and person_id = auth.uid();
  return nr;
end $$;
revoke all on function public.wichtel_meine_nummer() from public, anon;
grant execute on function public.wichtel_meine_nummer() to authenticated;

-- Fürs Drehrad: Geschenknummer für die gezogene Person (Vorname).
-- p_vergeben: schon verteilte Nummern, p_weg: Vornamen, die fehlen (ihr
-- Geschenk liegt nicht auf dem Tisch), p_offen: Vornamen noch im Rad.
create or replace function public.wichtel_geschenk(p_vorname text, p_vergeben int[], p_weg text[], p_offen text[])
returns int language plpgsql security definer set search_path = public as $$
declare j int := extract(year from now() at time zone 'Europe/Zurich');
  eigen int; andere_eigen int; frei int[]; rest text[]; nr int;
begin
  if not (select darf_lesen()) or coalesce((select ist_extern()), false) then return null; end if;
  perform wichtel_verteilen(j);
  select w.nummer into eigen from wichtel_nummern w join profiles p on p.id = w.person_id
    where w.jahr = j and split_part(trim(p.full_name), ' ', 1) = p_vorname limit 1;
  select array_agg(w.nummer) into frei from wichtel_nummern w join profiles p on p.id = w.person_id
    where w.jahr = j
      and not (w.nummer = any(coalesce(p_vergeben, '{}')))
      and not (split_part(trim(p.full_name), ' ', 1) = any(coalesce(p_weg, '{}')));
  if frei is null then return null; end if;
  rest := array(select x from unnest(coalesce(p_offen, '{}')) x where x <> p_vorname);
  -- Bleibt nach dieser Ziehung genau eine Person übrig und liegt ihr eigenes
  -- Geschenk noch da, bekommt die gezogene Person genau dieses
  if array_length(rest, 1) = 1 then
    select w.nummer into andere_eigen from wichtel_nummern w join profiles p on p.id = w.person_id
      where w.jahr = j and split_part(trim(p.full_name), ' ', 1) = rest[1] limit 1;
    if andere_eigen = any(frei) and andere_eigen is distinct from eigen then return andere_eigen; end if;
  end if;
  select g into nr from unnest(frei) g where g is distinct from eigen order by random() limit 1;
  return coalesce(nr, frei[1]);
end $$;
revoke all on function public.wichtel_geschenk(text, int[], text[], text[]) from public, anon;
grant execute on function public.wichtel_geschenk(text, int[], text[], text[]) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'wichtel_geschenk')
  and exists (select 1 from pg_proc where proname = 'wichtel_meine_nummer') then 'ok' else 'FEHLT' end as wichtel_nummern;
