-- =================================================================
--  GEMELDETE STÜCKZEITEN
--  Die Stückzeit je HOCO Nr. und Maschinentyp steht in hoco_type_data
--  und wird bei jeder Meldung überschrieben. Damit die Kalkulation
--  zeigen kann, was auf den Maschinen bisher gemeldet wurde (Wunsch
--  Patrick 10. Dezember 2026), kommt jede Meldung zusätzlich als Zeile
--  in stueckzeit_meldungen: wann, welche Maschine, welcher FA, wie viele
--  Sekunden. Quelle: 'beenden' (Auftrag beenden), 'pad' (Art. Info im
--  Pad), 'bisher' (einmal aus dem Stand vor dieser Tabelle nachgetragen,
--  Maschine und FA dann vom passendsten Auftrag).
--  Lesen alle ausser Externen und Dienst, schreiben wer schreiben darf.
--  Mehrfach ausführbar.
-- =================================================================

create table if not exists public.stueckzeit_meldungen (
  id         bigint generated always as identity primary key,
  hoco_nr    text not null,
  type_id    uuid,
  machine_id uuid,
  job_id     uuid,
  fa_nr      text,
  sekunden   numeric not null,
  quelle     text not null default 'beenden',
  wer        uuid default auth.uid(),
  am         timestamptz not null default now()
);
create index if not exists stueckzeit_meldungen_hoco on public.stueckzeit_meldungen (hoco_nr, am);

alter table public.stueckzeit_meldungen enable row level security;
drop policy if exists "stueckzeit_meldungen lesen" on public.stueckzeit_meldungen;
create policy "stueckzeit_meldungen lesen" on public.stueckzeit_meldungen for select to authenticated
  using ((select darf_lesen()) and not (select ist_extern()) and not (select bin_dienst()));
drop policy if exists "stueckzeit_meldungen anlegen" on public.stueckzeit_meldungen;
create policy "stueckzeit_meldungen anlegen" on public.stueckzeit_meldungen for insert to authenticated
  with check ((select darf_schreiben()) and not (select ist_extern()));

-- Einmal nachtragen: der heutige Stand als erste Meldung, Maschine und FA
-- vom Auftrag dieser HOCO Nr. auf diesem Typ, der zeitlich am nächsten liegt
insert into public.stueckzeit_meldungen (hoco_nr, type_id, machine_id, job_id, fa_nr, sekunden, quelle, wer, am)
  select h.hoco_nr, h.type_id, j.machine_id, j.id, j.fa_nr, h.stueckzeit_s, 'bisher', null,
         coalesce(h.updated_at, now())
  from public.hoco_type_data h
  left join lateral (
    select jj.id, jj.machine_id, jj.fa_nr
    from public.jobs jj join public.machines m on m.id = jj.machine_id
    where jj.job_number = h.hoco_nr and m.type_id = h.type_id
    order by abs(extract(epoch from coalesce(jj.ended_at, jj.started_at, jj.created_at) - coalesce(h.updated_at, now())))
    limit 1
  ) j on true
  where h.stueckzeit_s is not null and h.stueckzeit_s > 0
    and not exists (select 1 from public.stueckzeit_meldungen s where s.hoco_nr = h.hoco_nr and s.type_id = h.type_id);

notify pgrst, 'reload schema';

-- Probe
select case when exists (select 1 from information_schema.tables where table_name = 'stueckzeit_meldungen')
  then 'ok' else 'FEHLT' end as probe;
