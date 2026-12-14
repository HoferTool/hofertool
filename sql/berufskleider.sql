-- =================================================================
--  ARBEITSKLEIDER (Einstellungen → Arbeitskleider)
--
--  Wunsch Patrick 14. Dezember 2026: „mach bei Einstellungen einen
--  weiteren Reiter mit Arbeitskleidern, welchen jeder sieht und
--  anpassen kann von jedem“. Je Person eine Zeile mit Name und den
--  Grössen, Anzahlen, Artikeln und Bestelldaten als JSON (daten), z. B.
--  {"bund":{"x":true,"g":"46","n":"3"},"hoodie":{"x":true,"g":"L","a":"536292"},
--   "schuhe":{"x":true,"g":"43","d":"2025-06-18"}}; x = Person hat dieses
--  Stück (Häkchen, seit 1.1239.0), a = Art, d = zuletzt bezogen.
--  Lesen und ändern: alle Angemeldeten ausser Externen und Dienst.
--  Die Personendaten stehen nur hier, nie im Repository.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create table if not exists public.berufskleider (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  daten jsonb not null default '{}'::jsonb,
  erstellt_am timestamptz not null default now(),
  geaendert_am timestamptz not null default now(),
  geaendert_von uuid default auth.uid()
);

alter table public.berufskleider enable row level security;

drop policy if exists "berufskleider lesen" on public.berufskleider;
create policy "berufskleider lesen" on public.berufskleider for select to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern())
         and coalesce((select public.meine_rolle()), '') <> 'dienst');

drop policy if exists "berufskleider neu" on public.berufskleider;
create policy "berufskleider neu" on public.berufskleider for insert to authenticated
  with check ((select public.darf_lesen()) and not (select public.ist_extern())
              and coalesce((select public.meine_rolle()), '') <> 'dienst');

drop policy if exists "berufskleider aendern" on public.berufskleider;
create policy "berufskleider aendern" on public.berufskleider for update to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern())
         and coalesce((select public.meine_rolle()), '') <> 'dienst');

drop policy if exists "berufskleider weg" on public.berufskleider;
create policy "berufskleider weg" on public.berufskleider for delete to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern())
         and coalesce((select public.meine_rolle()), '') <> 'dienst');

grant select, insert, update, delete on public.berufskleider to authenticated;
revoke all on public.berufskleider from anon;

-- Wer zuletzt geändert hat, setzt die Datenbank selbst
create or replace function public.berufskleider_stempel() returns trigger
language plpgsql as $$
begin
  new.geaendert_am := now();
  new.geaendert_von := auth.uid();
  return new;
end $$;
drop trigger if exists berufskleider_stempel on public.berufskleider;
create trigger berufskleider_stempel before update on public.berufskleider
  for each row execute function public.berufskleider_stempel();

notify pgrst, 'reload schema';

select case when exists (select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'berufskleider') then 'ok' else 'FEHLT' end as berufskleider;

-- Seit 1.1242.0: Kategorie je Person (QS, Produktion, Logistik, Büro; bis 1.1242.x Mechaniker),
-- Wunsch Patrick 14. Dezember 2026: „mach mal Kategorien für die Leute“
alter table public.berufskleider add column if not exists kategorie text not null default '';
notify pgrst, 'reload schema';
select case when exists (select 1 from information_schema.columns where table_name = 'berufskleider'
  and column_name = 'kategorie') then 'ok' else 'FEHLT' end as kategorie;
update public.berufskleider set kategorie = 'produktion' where kategorie = 'mechaniker';
