-- =================================================================
--  MASSNAHMEN AUS REKLAMATIONEN IN DER PRODUKTION (1.1043.0,
--  Wunsch Patrick 3. Dezember 2026)
--  Die D5-Punkte einer Reklamation stehen in den Vorschriften des
--  Artikels. Beim nächsten FA dieses Artikels:
--    Maschine einrichten  Pad Mode blinkt, bis „zur Kenntnis genommen“
--    Erstteilprüfung      Frage „Fehler behoben?“
--    Endkontrolle         Frage „Massnahme über die Gesamtmenge wirksam?“
--  Danach ist die Massnahme abgeschlossen und erscheint nur noch als Hinweis.
--
--    rk_massnahmen   eine Zeile je Massnahme (HOCO Nr., Reklamation, Text)
--      bereich   fertigung | pruef | verpackung | liefer
--      status    offen | kenntnis | behoben | wirksam
--      verlauf   jsonb, Liste der Schritte { schritt, ja, fa_nr, wer, am, bemerkung }
--
--  artikel_vorschriften(hoco)  liefert die Vorschriften des Artikels auch
--  an Pad und Externe, die das ERP sonst nicht lesen dürfen.
--
--  Externe (Patrick 3. Dezember 2026: „ja“) sehen und quittieren nur
--  Massnahmen zu Artikeln, die auf ihren eigenen Maschinen laufen.
--
--  Gefahrlos mehrfach ausführbar, ohne drop. Am Ende eine Probe mit ok / FEHLT.
-- =================================================================

create table if not exists public.rk_massnahmen (
  id            uuid primary key default gen_random_uuid(),
  hoco_nr       text not null,
  rk_id         text not null,
  rk_nr         text,
  bereich       text not null default 'fertigung',
  text          text not null,
  status        text not null default 'offen',
  verlauf       jsonb not null default '[]'::jsonb,
  erstellt_am   timestamptz not null default now(),
  geaendert_am  timestamptz not null default now(),
  geaendert_von uuid default auth.uid(),
  unique (hoco_nr, rk_id, text)
);
create index if not exists rk_massnahmen_hoco on public.rk_massnahmen (hoco_nr);
alter table public.rk_massnahmen enable row level security;

-- Externe: nur HOCO Nr., die auf einer ihrer Maschinen geplant sind
create or replace function public.extern_darf_hoco(p_hoco text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.jobs j
    where j.job_number = p_hoco and public.extern_darf_maschine(j.machine_id));
$$;
revoke all on function public.extern_darf_hoco(text) from public, anon;
grant execute on function public.extern_darf_hoco(text) to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'rk_massnahmen' and policyname = 'lesen') then
    create policy "lesen" on public.rk_massnahmen for select to authenticated
      using ((select public.darf_lesen()) and (not (select public.ist_extern()) or public.extern_darf_hoco(hoco_nr)));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'rk_massnahmen' and policyname = 'anlegen') then
    create policy "anlegen" on public.rk_massnahmen for insert to authenticated
      with check (((select public.darf_schreiben()) and not (select public.ist_extern()))
        or ((select public.ist_extern()) and public.extern_darf_hoco(hoco_nr)));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'rk_massnahmen' and policyname = 'aendern') then
    create policy "aendern" on public.rk_massnahmen for update to authenticated
      using (((select public.darf_schreiben()) and not (select public.ist_extern()))
        or ((select public.ist_extern()) and public.extern_darf_hoco(hoco_nr)))
      with check (((select public.darf_schreiben()) and not (select public.ist_extern()))
        or ((select public.ist_extern()) and public.extern_darf_hoco(hoco_nr)));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'rk_massnahmen' and policyname = 'loeschen') then
    create policy "loeschen" on public.rk_massnahmen for delete to authenticated
      using ((select public.darf_schreiben()) and not (select public.ist_extern()));
  end if;
end $$;

create or replace function public.rk_massnahmen_stempel() returns trigger
language plpgsql as $$
begin
  new.geaendert_am := now();
  new.geaendert_von := auth.uid();
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'rk_massnahmen_stempel') then
    create trigger rk_massnahmen_stempel before update on public.rk_massnahmen
      for each row execute function public.rk_massnahmen_stempel();
  end if;
end $$;

grant select, insert, update, delete on public.rk_massnahmen to authenticated;

-- Vorschriften eines Artikels für Pad Mode und Externe (nur lesen)
create or replace function public.artikel_vorschriften(p_hoco text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return null; end if;
  if public.ist_extern() and not public.extern_darf_hoco(p_hoco) then return null; end if;
  return (select a.daten -> 'vorschriften' from public.erp_artikel a
    where a.art = 'hofer' and a.nr = p_hoco limit 1);
end $$;
revoke all on function public.artikel_vorschriften(text) from public, anon;
grant execute on function public.artikel_vorschriften(text) to authenticated;

-- Schon übernommene D5-Punkte (seit 1.1042.0) als offene Massnahmen nachtragen
insert into public.rk_massnahmen (hoco_nr, rk_id, rk_nr, bereich, text)
select a.nr, p ->> 'rk_id', p ->> 'rk_nr', b.k, p ->> 'text'
from public.erp_artikel a
cross join lateral (values ('fertigung'), ('pruef'), ('verpackung'), ('liefer')) as b(k)
cross join lateral jsonb_array_elements(coalesce(a.daten -> 'vorschriften' -> 'punkte' -> b.k, '[]'::jsonb)) as p
where a.art = 'hofer' and jsonb_typeof(p) = 'object'
  and coalesce(p ->> 'rk_id', '') <> '' and coalesce(trim(p ->> 'text'), '') <> ''
on conflict (hoco_nr, rk_id, text) do nothing;

notify pgrst, 'reload schema';

-- ---------- Probe ----------
select 'Tabelle rk_massnahmen' as was,
       case when exists (select 1 from pg_policies where tablename = 'rk_massnahmen' and policyname = 'aendern')
            then 'ok' else 'FEHLT' end as stand
union all
select 'Funktion artikel_vorschriften',
       case when exists (select 1 from pg_proc where proname = 'artikel_vorschriften') then 'ok' else 'FEHLT' end;
