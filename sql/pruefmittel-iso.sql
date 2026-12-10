-- =================================================================
--  PRÜFMITTEL NACH ISO 9001 (7.1.5), Wunsch Patrick 10. Dezember 2026
--
--  1) pruefmittel_pruefungen: ein Eintrag je Prüfung / Kalibrierung mit
--     Datum, wer (Person oder Labor), Ergebnis i.O. / n.i.O., Messwerte,
--     Zertifikat. Ein i.O. setzt „Zuletzt geprüft“ und die Einsatztage
--     zurück, ein n.i.O. sperrt das Prüfmittel sofort (nio_seit).
--  2) pruefmittel_einsatz: wann ein Prüfmittel an welcher Maschine und an
--     welchem Auftrag war (schreibt die Datenbank selbst). Daraus zeigt
--     pruefmittel_betroffen(pruefung) bei n.i.O. die Aufträge seit der
--     letzten i.O.-Prüfung; pruefmittel_nio_entscheide hält je Auftrag
--     „unkritisch“ oder „nachprüfen / Kunde informieren“ mit Begründung fest.
--  3) Ausscheiden statt Löschen: Datum, Grund, „ersetzt durch“.
--  4) pruefmittel_anweisungen: Prüfanweisung je Typ (womit / wie).
--  Gesperrte mit n.i.O. werden nicht mehr ausgebucht.
--  Sehen und ändern alle ausser Externen und Dienst (wie die Prüfmittel).
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

alter table public.pruefmittel add column if not exists nio_seit date;
alter table public.pruefmittel add column if not exists ausgeschieden_am date;
alter table public.pruefmittel add column if not exists ausgeschieden_grund text;
alter table public.pruefmittel add column if not exists ersetzt_durch text;

-- Wer darf: wie bei den Prüfmitteln
create or replace function public.pm_darf()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.darf_lesen(), false) and not coalesce(public.ist_extern(), false)
    and not coalesce(public.bin_dienst(), false);
$$;
grant execute on function public.pm_darf() to authenticated;

-- ---------- 1) Prüfprotokoll ----------
create table if not exists public.pruefmittel_pruefungen (
  id uuid primary key default gen_random_uuid(),
  pruefmittel_id uuid not null references public.pruefmittel(id) on delete cascade,
  am date not null default current_date,
  wo text not null default 'intern',          -- intern / extern
  pruefer text,                               -- Person oder Labor
  ergebnis text not null default 'io',        -- io / nio
  messwerte jsonb not null default '[]'::jsonb, -- [{merkmal, soll, ist}]
  bemerkung text,
  zertifikat_url text,
  zertifikat_name text,
  seit_io date,                               -- letzte i.O.-Prüfung davor (für n.i.O.)
  erstellt_am timestamptz not null default now(),
  erstellt_von uuid default auth.uid()
);
create index if not exists pruefmittel_pruefungen_pm on public.pruefmittel_pruefungen (pruefmittel_id, am desc);

create or replace function public.pruefmittel_pruefung_vor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.seit_io is null then
    select letzte_pruefung into new.seit_io from public.pruefmittel where id = new.pruefmittel_id;
  end if;
  return new;
end $$;

create or replace function public.pruefmittel_pruefung_nach()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ergebnis = 'nio' then
    update public.pruefmittel set nio_seit = new.am,
      status = case when status = 'weg' then status else 'gesperrt' end
      where id = new.pruefmittel_id;
  else
    -- nur eine neuere Prüfung setzt zurück (nachgetragene ältere nicht)
    update public.pruefmittel set
      letzte_pruefung = new.am, einsatz_tage = 0,
      zaehlt_seit = case when zaehlt_seit is not null then now() end,
      status = case when nio_seit is not null and status = 'gesperrt' then 'aktiv' else status end,
      nio_seit = null
      where id = new.pruefmittel_id and (letzte_pruefung is null or letzte_pruefung <= new.am);
  end if;
  return new;
end $$;

drop trigger if exists pruefmittel_pruefung_vor on public.pruefmittel_pruefungen;
create trigger pruefmittel_pruefung_vor before insert on public.pruefmittel_pruefungen
  for each row execute function public.pruefmittel_pruefung_vor();
drop trigger if exists pruefmittel_pruefung_nach on public.pruefmittel_pruefungen;
create trigger pruefmittel_pruefung_nach after insert on public.pruefmittel_pruefungen
  for each row execute function public.pruefmittel_pruefung_nach();

-- ---------- 2) Einsatz an Maschinen und Aufträgen ----------
create table if not exists public.pruefmittel_einsatz (
  id uuid primary key default gen_random_uuid(),
  pruefmittel_id uuid not null references public.pruefmittel(id) on delete cascade,
  machine_id uuid,
  job_id uuid,
  von timestamptz not null default now(),
  bis timestamptz
);
create index if not exists pruefmittel_einsatz_pm on public.pruefmittel_einsatz (pruefmittel_id, von desc);

-- Status-Regeln und Einsatz bei jeder Änderung
create or replace function public.pruefmittel_iso_vor()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'weg' and coalesce(old.status, '') <> 'weg' and new.ausgeschieden_am is null then
    new.ausgeschieden_am := current_date;
  end if;
  if coalesce(new.status, 'aktiv') <> 'weg' and old.status = 'weg' then
    new.ausgeschieden_am := null;
  end if;
  -- von Hand wieder „In Gebrauch“: Sperre wegen n.i.O. ist aufgehoben
  if new.status = 'aktiv' and old.status = 'gesperrt' then new.nio_seit := null; end if;
  return new;
end $$;

create or replace function public.pruefmittel_einsatz_merken()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.machine_id is not distinct from old.machine_id
     and new.job_id is not distinct from old.job_id then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    update public.pruefmittel_einsatz set bis = now() where pruefmittel_id = new.id and bis is null;
  end if;
  if new.machine_id is not null or new.job_id is not null then
    insert into public.pruefmittel_einsatz (pruefmittel_id, machine_id, job_id)
      values (new.id, new.machine_id, new.job_id);
  end if;
  return new;
end $$;

drop trigger if exists pruefmittel_iso_vor on public.pruefmittel;
create trigger pruefmittel_iso_vor before update on public.pruefmittel
  for each row execute function public.pruefmittel_iso_vor();
drop trigger if exists pruefmittel_einsatz_ins on public.pruefmittel;
create trigger pruefmittel_einsatz_ins after insert on public.pruefmittel
  for each row execute function public.pruefmittel_einsatz_merken();
drop trigger if exists pruefmittel_einsatz_upd on public.pruefmittel;
create trigger pruefmittel_einsatz_upd after update on public.pruefmittel
  for each row execute function public.pruefmittel_einsatz_merken();

-- Was jetzt schon an einer Maschine / einem Auftrag ist, einmal übernehmen
insert into public.pruefmittel_einsatz (pruefmittel_id, machine_id, job_id, von)
  select p.id, p.machine_id, p.job_id, coalesce(p.seit, now()) from public.pruefmittel p
  where (p.machine_id is not null or p.job_id is not null)
    and not exists (select 1 from public.pruefmittel_einsatz e where e.pruefmittel_id = p.id);

-- ---------- n.i.O.: betroffene Aufträge ----------
create table if not exists public.pruefmittel_nio_entscheide (
  id uuid primary key default gen_random_uuid(),
  pruefung_id uuid not null references public.pruefmittel_pruefungen(id) on delete cascade,
  job_id uuid not null,
  entscheid text not null,                    -- unkritisch / nachpruefen
  begruendung text,
  am timestamptz not null default now(),
  von uuid default auth.uid(),
  unique (pruefung_id, job_id)
);

-- Aufträge, bei denen das Prüfmittel seit der letzten i.O.-Prüfung im Einsatz war:
-- direkt am Auftrag ausgebucht, oder an der Maschine, während dort ein Auftrag lief.
create or replace function public.pruefmittel_betroffen(p_pruefung uuid)
returns table (job_id uuid, job_number text, fa_nr text, hoco text, kunde text, maschine text,
               von timestamptz, bis timestamptz, direkt boolean)
language sql stable security definer set search_path = public as $$
  with pr as (
    select pruefmittel_id, coalesce(seit_io::timestamptz, '-infinity'::timestamptz) as ab, erstellt_am
    from public.pruefmittel_pruefungen where id = p_pruefung and public.pm_darf()
  ), e as (
    select x.* from public.pruefmittel_einsatz x, pr
    where x.pruefmittel_id = pr.pruefmittel_id and coalesce(x.bis, 'infinity') >= pr.ab and x.von <= pr.erstellt_am
  ), treffer as (
    select j.id, true as direkt from e join public.jobs j on j.id = e.job_id
    union all
    select j.id, false from e join public.jobs j on j.machine_id = e.machine_id and e.job_id is null, pr
    where coalesce(j.started_at, j.planned_from::timestamptz, j.created_at) <= least(coalesce(e.bis, 'infinity'), pr.erstellt_am)
      and coalesce(j.ended_at, (j.planned_to + 1)::timestamptz, 'infinity') >= greatest(e.von, pr.ab)
      and coalesce(j.plan_status, '') in ('laeuft', 'fertig', 'ruesten', 'unterbrochen', 'pause')
  )
  select j.id, j.job_number::text, j.fa_nr::text, j.part_number::text, j.customer_number::text,
         trim(coalesce(m.machine_number, '') || ' ' || coalesce(m.name, '')),
         j.started_at, j.ended_at, bool_or(t.direkt)
  from treffer t join public.jobs j on j.id = t.id left join public.machines m on m.id = j.machine_id
  group by j.id, m.machine_number, m.name
  order by coalesce(j.started_at, j.planned_from::timestamptz) desc nulls last;
$$;
grant execute on function public.pruefmittel_betroffen(uuid) to authenticated;

-- ---------- 4) Prüfanweisung je Typ ----------
create table if not exists public.pruefmittel_anweisungen (
  typ text primary key,
  text text not null default '',
  geaendert_am timestamptz not null default now(),
  geaendert_von uuid default auth.uid()
);

-- ---------- Regeln ----------
alter table public.pruefmittel_pruefungen enable row level security;
alter table public.pruefmittel_einsatz enable row level security;
alter table public.pruefmittel_nio_entscheide enable row level security;
alter table public.pruefmittel_anweisungen enable row level security;

drop policy if exists "pm pruefungen" on public.pruefmittel_pruefungen;
create policy "pm pruefungen" on public.pruefmittel_pruefungen for all to authenticated
  using ((select public.pm_darf())) with check ((select public.pm_darf()));
drop policy if exists "pm einsatz lesen" on public.pruefmittel_einsatz;
create policy "pm einsatz lesen" on public.pruefmittel_einsatz for select to authenticated
  using ((select public.pm_darf()));
drop policy if exists "pm nio entscheide" on public.pruefmittel_nio_entscheide;
create policy "pm nio entscheide" on public.pruefmittel_nio_entscheide for all to authenticated
  using ((select public.pm_darf())) with check ((select public.pm_darf()));
drop policy if exists "pm anweisungen" on public.pruefmittel_anweisungen;
create policy "pm anweisungen" on public.pruefmittel_anweisungen for all to authenticated
  using ((select public.pm_darf())) with check ((select public.pm_darf()));

grant select, insert, update, delete on public.pruefmittel_pruefungen, public.pruefmittel_nio_entscheide,
  public.pruefmittel_anweisungen to authenticated;
grant select on public.pruefmittel_einsatz to authenticated;

-- ---------- Gesperrt wegen n.i.O.: nicht mehr ausbuchen ----------
create or replace function public.pruefmittel_ausbuchen(p_job uuid, p_ids uuid[])
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  j record;
  n integer;
begin
  if not (public.darf_schreiben() and not public.ist_extern() and not public.bin_dienst()) then
    raise exception 'keine Berechtigung';
  end if;
  select id, machine_id, plan_status into j from public.jobs where id = p_job;
  if j.id is null or j.machine_id is null then return 0; end if;
  update public.pruefmittel set
    ort_art = 'maschine', machine_id = j.machine_id, job_id = j.id,
    zaehlt_seit = case when j.plan_status = 'laeuft' then now() else zaehlt_seit end
  where id = any(p_ids) and ort_art = 'schrank' and coalesce(status, 'aktiv') in ('aktiv', 'gesperrt')
    and nio_seit is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.pruefmittel_schrank_lesen()
returns table (id uuid, nr text, bezeichnung text, mass text, hoco text, status text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nr::text, p.bezeichnung::text, p.mass::text, p.hoco::text, p.status::text
  from public.pruefmittel p
  where p.ort_art = 'schrank' and p.nio_seit is null
    and public.darf_schreiben() and not public.ist_extern() and not public.bin_dienst();
$$;

create or replace function public.pruefmittel_suchen_lesen()
returns table (id uuid, nr text, bezeichnung text, typ text, mass text, nennmass text, messbereich text,
               hoco text, status text, ort_art text, machine_id uuid, job_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.nr::text, p.bezeichnung::text, p.typ::text, p.mass::text, p.nennmass::text,
         p.messbereich::text, p.hoco::text, p.status::text, p.ort_art::text, p.machine_id, p.job_id
  from public.pruefmittel p
  where p.nio_seit is null and auth.uid() is not null and not public.ist_extern() and not public.bin_dienst();
$$;

notify pgrst, 'reload schema';

select case when to_regclass('public.pruefmittel_pruefungen') is not null
  and to_regclass('public.pruefmittel_einsatz') is not null
  and to_regclass('public.pruefmittel_nio_entscheide') is not null
  and to_regclass('public.pruefmittel_anweisungen') is not null
  and exists (select 1 from information_schema.columns where table_name = 'pruefmittel' and column_name = 'ersetzt_durch')
  and exists (select 1 from pg_proc where proname = 'pruefmittel_betroffen')
  then 'ok' else 'FEHLT' end as probe;
