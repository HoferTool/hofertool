-- =================================================================
--  PROD-SELBSTPRÜFUNG „PP QS“ (1.1024.0, Wunsch Patrick 2. Dezember 2026)
--  Bevor die Produktion die Erstteile zur QS bringt, misst sie selbst
--  ein ganzes Teil. Früher auf einem Papierprotokoll, jetzt im Pad als
--  Abhakliste: jedes Mass i.O. abhaken, nur bei einer Abweichung den
--  gemessenen Wert eintippen, am Schluss Kürzel als Visum.
--
--    prod_selbstpruefung   eine Zeile je Auftrag (job_id)
--      werte   jsonb  { "<Zeilen-Id>": { "ok": true } | { "ist": "24.41" } }
--      visum   Kürzel, wer gemessen hat; erledigt_am, wann abgeschlossen
--
--  Lesen: alle, die lesen dürfen, ausser Externen. Ändern: wer
--  Schreibrecht hat (Pad-Gerätekonto, Mechaniker, Admins), nicht Externe.
--
--  Gefahrlos mehrfach ausführbar, ohne drop. Am Ende eine Probe mit ok / FEHLT.
-- =================================================================

create table if not exists public.prod_selbstpruefung (
  id            uuid primary key default gen_random_uuid(),
  job_id        uuid not null unique,
  hoco_nr       text,
  fa_nr         text,
  machine_id    uuid,
  werte         jsonb not null default '{}'::jsonb,
  visum         text,
  erledigt_am   timestamptz,
  erstellt_am   timestamptz not null default now(),
  geaendert_am  timestamptz not null default now(),
  geaendert_von uuid default auth.uid()
);
create index if not exists prod_selbstpruefung_hoco on public.prod_selbstpruefung (hoco_nr);
alter table public.prod_selbstpruefung enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'prod_selbstpruefung' and policyname = 'lesen') then
    create policy "lesen" on public.prod_selbstpruefung for select to authenticated
      using ((select public.darf_lesen()) and not (select public.ist_extern()));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'prod_selbstpruefung' and policyname = 'schreiben') then
    create policy "schreiben" on public.prod_selbstpruefung for all to authenticated
      using ((select public.darf_schreiben()) and not (select public.ist_extern()))
      with check ((select public.darf_schreiben()) and not (select public.ist_extern()));
  end if;
end $$;

-- Wann und wer zuletzt geändert, setzt die Datenbank
create or replace function public.prod_selbstpruefung_stempel() returns trigger
language plpgsql as $$
begin
  new.geaendert_am := now();
  new.geaendert_von := auth.uid();
  return new;
end $$;
do $$ begin
  if not exists (select 1 from pg_trigger where tgname = 'prod_selbstpruefung_stempel') then
    create trigger prod_selbstpruefung_stempel before update on public.prod_selbstpruefung
      for each row execute function public.prod_selbstpruefung_stempel();
  end if;
end $$;

grant select, insert, update, delete on public.prod_selbstpruefung to authenticated;

notify pgrst, 'reload schema';

-- ---------- Probe ----------
select 'Tabelle prod_selbstpruefung' as was,
       case when exists (select 1 from pg_policies where tablename = 'prod_selbstpruefung' and policyname = 'schreiben')
            then 'ok' else 'FEHLT' end as stand;
