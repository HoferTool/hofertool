-- =================================================================
--  TESTARTIKEL FÜR PP QS (3. Dezember 2026, Wunsch Patrick: „test art
--  bei PP QS, welches alles hat, also auch AQL und LL nötig und End,
--  Zwischen und Erstteil auch, soll aber um 2:00 raus aus App“)
--
--  Legt an:
--    HOCO Nr. 99999-0001 „TEST PP QS“ (hoco_parts)
--    Prüfmasse in pruef_stamm: 8 Masse, Arten Erstteil, Endkontrolle
--      (dort Zwischen- oder Endkontrolle wählbar), AQL 1.0 / Niveau II,
--      LL; zwei Masse mit AQL-, zwei mit LL-Häkchen; ein Abschnitt
--      „nach dem Härten“, den PP QS weglässt
--    Auftrag 99999-0001 (FA TEST-PPQS) auf Rüsten auf einer freien
--      Maschine, damit im Pad die Kachel PP QS erscheint
--
--  Räumt alles von selbst weg am 3. Dezember 2026 um 02:00 Schweizer
--  Zeit (01:00 UTC) über einen einmaligen pg_cron-Auftrag: Auftrag,
--  Prüfmasse, Artikel und alles, was in irgendeiner Tabelle an diesem
--  Auftrag oder dieser HOCO Nr. hängt (PP QS, Prüfprotokolle, Meldungen,
--  Zustandsverlauf …). Von Hand sofort weg: unten Teil 3 allein ausführen.
--
--  Gefahrlos mehrfach ausführbar. Am Ende eine Probe mit ok / FEHLT.
-- =================================================================

-- ---------- Teil 1: Artikel, Prüfmasse, Auftrag ----------
insert into public.hoco_parts (hoco_nr, bezeichnung, material)
values ('99999-0001', 'TEST PP QS (wird um 02:00 gelöscht)', '1.4305')
on conflict (hoco_nr) do update set bezeichnung = excluded.bezeichnung;

insert into public.pruef_stamm (hoco_nr, arten, aql, niveau, kopf, zeilen)
values ('99999-0001', '["erstteil","endkontrolle","aql","ll"]'::jsonb, 1.0, 'II',
  '{"artikel":"TEST PP QS","zeichnung":"TEST-001","index":"A"}'::jsonb,
  '[
    {"abschnitt":"Drehen"},
    {"id":"n1","nr":"1","soll":"Ø 8 h7","pm":"Mikrometer","aql":true,"ll":true},
    {"id":"n2","nr":"2","soll":"24.5 ±0.05","pm":"Messschieber","aql":true},
    {"id":"n3","nr":"3","soll":"Ø 5 ±0.02","pm":"Mikrometer","ll":true},
    {"id":"n4","nr":"4","soll":"M6","pm":"Gewindelehrring M6"},
    {"id":"n5","nr":"5","soll":"0.5x45°","pm":"Sicht"},
    {"abschnitt":"Fräsen"},
    {"id":"n6","nr":"6","soll":"SW 10 -0.1","pm":"Messschieber"},
    {"id":"n7","nr":"7","soll":"Ra 0.8","pm":"Rauheitsmessgerät"},
    {"abschnitt":"Masse nach dem Härten","nach":true},
    {"id":"n8","nr":"8","soll":"HRC 58 - 62","pm":"Härteprüfer"}
  ]'::jsonb)
on conflict (hoco_nr) do update set arten = excluded.arten, aql = excluded.aql,
  niveau = excluded.niveau, kopf = excluded.kopf, zeilen = excluded.zeilen;

do $$
declare m uuid;
begin
  if exists (select 1 from public.jobs where job_number = '99999-0001' and ended_at is null) then
    update public.jobs set plan_status = 'ruesten' where job_number = '99999-0001' and ended_at is null;
    return;
  end if;
  -- freie Maschine: aktiv, nicht im Park Extern, ohne Auftrag auf Rüsten oder Läuft
  select ma.id into m
    from public.machines ma
    left join public.machine_parks p on p.id = ma.park_id
   where coalesce(ma.is_active, true)
     and coalesce(p.name, '') not ilike '%extern%'
     and not exists (select 1 from public.jobs j where j.machine_id = ma.id and j.ended_at is null
                       and j.plan_status in ('ruesten', 'laeuft'))
   order by p.sort_order nulls last, ma.sort_order nulls last
   limit 1;
  if m is null then raise exception 'Keine freie Maschine gefunden'; end if;
  insert into public.jobs (job_number, machine_id, planned_from, planned_days, plan_status,
                           target_quantity, fa_nr, material_bez, abruf_info, plan_note)
  values ('99999-0001', m, current_date, 1, 'ruesten', 500, 'TEST-PPQS', '1.4305 Ø 10',
          'TEST', 'TEST PP QS, wird um 02:00 gelöscht');
end $$;

-- ---------- Teil 2: um 02:00 Schweizer Zeit von selbst weg ----------
create extension if not exists pg_cron;

select cron.unschedule(jobid) from cron.job where jobname = 'test-ppqs-weg';
select cron.schedule('test-ppqs-weg', '0 1 3 12 *', $weg$
do $$
declare t record; ids uuid[];
begin
  select array_agg(id) into ids from public.jobs where job_number = '99999-0001';
  for t in select c.table_name, c.column_name from information_schema.columns c
             join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
            where c.table_schema = 'public' and tb.table_type = 'BASE TABLE'
              and c.column_name in ('job_id', 'hoco_nr')
              and c.table_name not in ('jobs', 'hoco_parts')
  loop
    if t.column_name = 'job_id' then
      if ids is not null then
        execute format('delete from public.%I where job_id::text = any ($1)', t.table_name) using ids::text[];
      end if;
    else
      execute format('delete from public.%I where hoco_nr::text = %L', t.table_name, '99999-0001');
    end if;
  end loop;
  delete from public.jobs where job_number = '99999-0001';
  delete from public.hoco_parts where hoco_nr = '99999-0001';
end $$;
select cron.unschedule('test-ppqs-weg');
$weg$);

notify pgrst, 'reload schema';

-- ---------- Probe ----------
select 'Artikel 99999-0001' as was, case when exists (select 1 from public.hoco_parts where hoco_nr = '99999-0001') then 'ok' else 'FEHLT' end as stand
union all
select 'Prüfmasse', case when exists (select 1 from public.pruef_stamm where hoco_nr = '99999-0001') then 'ok' else 'FEHLT' end
union all
select 'Auftrag auf Rüsten: ' || coalesce((select ma.name from public.jobs j join public.machines ma on ma.id = j.machine_id
          where j.job_number = '99999-0001' and j.ended_at is null limit 1), '?'),
       case when exists (select 1 from public.jobs where job_number = '99999-0001' and plan_status = 'ruesten') then 'ok' else 'FEHLT' end
union all
select 'Tabelle prod_selbstpruefung (sonst zuerst sql/prod-selbstpruefung.sql)',
       case when to_regclass('public.prod_selbstpruefung') is not null then 'ok' else 'FEHLT' end
union all
select 'Löschen um 02:00 geplant', case when exists (select 1 from cron.job where jobname = 'test-ppqs-weg') then 'ok' else 'FEHLT' end;

-- ---------- Teil 3: von Hand sofort weg (nur bei Bedarf markieren und ausführen) ----------
-- select cron.unschedule('test-ppqs-weg');
-- (dann den do-Block aus Teil 2 zwischen $weg$ … $weg$ ohne die letzte Zeile ausführen)
