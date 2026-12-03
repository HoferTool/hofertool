-- =================================================================
--  HINWEISE AUS DEM ARTIKEL: AKTUELLER INDEX UND RESTE GELÖSCHTER REKLAMATIONEN (1.1053.1)
--
--  Einfach gesagt: Gibt es eine HOCO Nr. mehrmals im ERP (z. B. Index A und B),
--  nahm das Auftragsfenster irgendeinen Eintrag. Jetzt immer den aktuellen
--  (aktiv, höchster Index, zuletzt geändert), gleich wie die App.
--  Dazu werden Punkte aus Reklamationen, die es nicht mehr gibt, aus den
--  Vorschriften aller Artikel entfernt, ebenso ihre Massnahmen (QMS → KVP)
--  und Fertigungshinweise. Alter Stand der Vorschriften in erp_artikel_vs_sicherung.
--  Gefahrlos mehrfach ausführbar, ohne drop.
-- =================================================================
begin;

create or replace function public.artikel_vorschriften(p_hoco text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare vs jsonb; k text; liste jsonb;
begin
  if auth.uid() is null then return null; end if;
  if public.ist_extern() and not public.extern_darf_hoco(p_hoco) then return null; end if;
  select a.daten -> 'vorschriften' into vs from public.erp_artikel a
    where a.art = 'hofer' and a.nr = p_hoco
    order by (a.aktiv is distinct from false) desc, length(coalesce(a.idx, '')) desc,
             coalesce(a.idx, '') desc, a.geaendert_am desc nulls last
    limit 1;
  if vs is null or jsonb_typeof(vs) <> 'object' then return vs; end if;
  -- Punkte aus Reklamationen, die es nicht mehr gibt, nie mehr zeigen
  foreach k in array array['fertigung','pruef','verpackung','liefer'] loop
    if jsonb_typeof(vs -> 'punkte' -> k) = 'array' then
      liste := (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(vs -> 'punkte' -> k) e
                where not (jsonb_typeof(e) = 'object' and coalesce(e ->> 'rk_id', '') <> ''
                  and not exists (select 1 from public.reklamationen x where x.id::text = e ->> 'rk_id')));
      if liste is distinct from vs -> 'punkte' -> k then
        vs := jsonb_set(vs, array['punkte', k], liste);
        vs := jsonb_set(vs, array[k], to_jsonb(coalesce((select string_agg(case when jsonb_typeof(e) = 'string' then e #>> '{}' else e ->> 'text' end, E'\n')
                from jsonb_array_elements(liste) e), '')));
      end if;
    end if;
  end loop;
  return vs;
end $$;
revoke all on function public.artikel_vorschriften(text) from public, anon;
grant execute on function public.artikel_vorschriften(text) to authenticated;

create table if not exists public.erp_artikel_vs_sicherung (
  nr text, vorschriften jsonb, gesichert_am timestamptz default now(), grund text);
alter table public.erp_artikel_vs_sicherung enable row level security;

-- Artikel mit Punkten aus gelöschten Reklamationen
create temp table rk_weg on commit drop as
select distinct a.id
from public.erp_artikel a
cross join lateral (values ('fertigung'), ('pruef'), ('verpackung'), ('liefer')) as b(k)
cross join lateral jsonb_array_elements(case when jsonb_typeof(a.daten -> 'vorschriften' -> 'punkte' -> b.k) = 'array'
  then a.daten -> 'vorschriften' -> 'punkte' -> b.k else '[]'::jsonb end) as p
where a.art = 'hofer' and jsonb_typeof(p) = 'object' and coalesce(p ->> 'rk_id', '') <> ''
  and not exists (select 1 from public.reklamationen r where r.id::text = p ->> 'rk_id');

insert into public.erp_artikel_vs_sicherung (nr, vorschriften, grund)
select a.nr, a.daten -> 'vorschriften', 'vor Aufräumen gelöschter Reklamationen 3.12.2026'
from public.erp_artikel a join rk_weg w on w.id = a.id;

do $d$
declare r record; k text; vs jsonb; liste jsonb; n int := 0;
begin
  for r in select a.id, a.daten from public.erp_artikel a join rk_weg w on w.id = a.id loop
    vs := r.daten -> 'vorschriften';
    foreach k in array array['fertigung','pruef','verpackung','liefer'] loop
      if jsonb_typeof(vs -> 'punkte' -> k) = 'array' then
        liste := (select coalesce(jsonb_agg(e), '[]') from jsonb_array_elements(vs -> 'punkte' -> k) e
                  where not (jsonb_typeof(e) = 'object' and coalesce(e ->> 'rk_id', '') <> ''
                    and not exists (select 1 from public.reklamationen x where x.id::text = e ->> 'rk_id')));
        vs := jsonb_set(vs, array['punkte', k], liste);
        vs := jsonb_set(vs, array[k], to_jsonb(coalesce((select string_agg(case when jsonb_typeof(e) = 'string' then e #>> '{}' else e ->> 'text' end, E'\n')
                from jsonb_array_elements(liste) e), '')));
      end if;
    end loop;
    update public.erp_artikel set daten = jsonb_set(daten, '{vorschriften}', vs) where id = r.id;
    n := n + 1;
  end loop;
  raise notice 'Artikel bereinigt: %', n;
end $d$;

-- Massnahmen gelöschter Reklamationen (QMS → KVP)
delete from public.rk_massnahmen m
where not exists (select 1 from public.reklamationen r where r.id::text = m.rk_id);

-- Fertigungshinweise gelöschter Reklamationen (app_config.qs_massnahmen)
update public.app_config c set wert = (
  select coalesce(jsonb_object_agg(h.key, h.liste), '{}'::jsonb)::text from (
    select e.key, (select jsonb_agg(x) from jsonb_array_elements(e.value) x
                   where coalesce(x ->> 'rk_id', '') = '' or exists (select 1 from public.reklamationen r where r.id::text = x ->> 'rk_id')) as liste
    from jsonb_each(c.wert::jsonb) e where jsonb_typeof(e.value) = 'array') h
  where h.liste is not null)
where c.schluessel = 'qs_massnahmen' and c.wert is not null and c.wert <> '' and left(btrim(c.wert), 1) = '{';

commit;
notify pgrst, 'reload schema';

-- ---------- Probe ----------
select 'Reste gelöschter Reklamationen' as was,
  case when exists (
    select 1 from public.erp_artikel a
    cross join lateral (values ('fertigung'), ('pruef'), ('verpackung'), ('liefer')) as b(k)
    cross join lateral jsonb_array_elements(case when jsonb_typeof(a.daten -> 'vorschriften' -> 'punkte' -> b.k) = 'array'
      then a.daten -> 'vorschriften' -> 'punkte' -> b.k else '[]'::jsonb end) as p
    where a.art = 'hofer' and jsonb_typeof(p) = 'object' and coalesce(p ->> 'rk_id', '') <> ''
      and not exists (select 1 from public.reklamationen r where r.id::text = p ->> 'rk_id'))
  then 'FEHLT' else 'ok' end as stand
union all
select 'HOCO Nr. mehrfach im ERP: ' || count(*), 'ok'
from (select nr from public.erp_artikel where art = 'hofer' group by nr having count(*) > 1) x;
