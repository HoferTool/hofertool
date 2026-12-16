-- =================================================================
--  FA NICHT MEHR ABSCHLIESSEN, NUR WEIL DIE PLANWAND „FERTIG“ SAGT
--  (Patrick 16. Dezember 2026: „warum ist der abgeschlossen? im gewatec
--  sind noch 4688 stk. zum einlagern.“)
--
--  Bisher schloss der Auslöser jobs_erp_fa (sql/erp-fa-laufend.sql) den
--  Fertigungsauftrag im HOFER-ERP, sobald der Auftrag auf der Planwand
--  fertig war. „Fertig“ auf der Planwand heisst aber nur: die Maschine ist
--  durch. Eingelagert (fertig gemeldet) ist dann oft erst ein Teil.
--
--  Neu: Planwand „fertig“ schliesst den FA nur noch, wenn die ganze Menge
--  schon fertig gemeldet ist (eigene Einbuchungen im HOFER-ERP plus die
--  Fertigmeldungen aus dem Gewatec, daten.fertig_gw). Sonst bleibt er offen,
--  bis jemand im Fenster „Fertig melden“ abschliesst. Neue FAs aus der
--  Planwand beginnen immer offen.
--
--  Dazu einmalig: die FAs, die so zu früh abgeschlossen wurden und noch
--  laufen (Planwand fertig seit 25.11.2026, weniger als 90 % fertig
--  gemeldet), wieder öffnen.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.erp_fa_ganz_gemeldet(fa uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(bool_and(
           coalesce((select sum(abs(m.menge)) from erp_bewegungen m where m.position_id = p.id and m.art = 'fertig'), 0)
         + coalesce((select sum((x->>'menge')::numeric) from jsonb_array_elements(
             case when jsonb_typeof(p.daten->'fertig_gw') = 'array' then p.daten->'fertig_gw' else '[]'::jsonb end) x), 0)
         >= coalesce(p.menge, 0) - 1e-9), false)
  from erp_positionen p where p.beleg_id = fa
$$;

create or replace function public.erp_fa_aus_job() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a record; m record; bid uuid; b record;
begin
  if coalesce(new.fa_nr, '') !~ '^20\d{8}$' then return new; end if;
    if tg_op = 'UPDATE' and (old.fa_nr, old.job_number, old.plan_status, old.machine_id, old.planned_from, old.planned_days, old.ended_at)
     is not distinct from (new.fa_nr, new.job_number, new.plan_status, new.machine_id, new.planned_from, new.planned_days, new.ended_at) then
    return new;
  end if;
  begin
    select name, machine_number into m from machines where id = new.machine_id;
    select * into b from erp_belege where typ = 'fertigung' and nr = new.fa_nr;
    if found then
      if (b.daten->>'aus_planwand') = 'true' then
        update erp_belege set
          daten = jsonb_set(daten, '{planwand}', coalesce(daten->'planwand', '{}'::jsonb) || jsonb_build_object(
            'job_id', new.id, 'maschine', m.name, 'maschine_nr', m.machine_number, 'stand', new.plan_status,
            'start', new.planned_from, 'tage', new.planned_days, 'beendet', new.ended_at)),
          status = case when new.plan_status = 'fertig' and status = 'offen' and erp_fa_ganz_gemeldet(b.id)
                        then 'abgeschlossen' else status end,
          geaendert_am = now()
        where id = b.id;
      end if;
      return new;
    end if;
    select * into a from erp_artikel a0 where a0.art = 'hofer' and a0.nr = new.job_number
      order by (a0.idx = new.wbg_index) desc, (jsonb_array_length(coalesce(a0.arbeitsplan, '[]'::jsonb)) > 0) desc,
               a0.aktiv desc, a0.geaendert_am desc nulls last
      limit 1;
    if not found then return new; end if;
    insert into erp_belege (typ, nr, partner_id, art, status, datum, daten)
    values ('fertigung', new.fa_nr, a.kunde_id, 'einzel',
      'offen',
      coalesce(new.planned_from, new.started_at::date, current_date),
      jsonb_build_object(
        'ap', coalesce((select jsonb_agg(x || jsonb_build_object('erledigt_am', 'null'::jsonb))
               from jsonb_array_elements(coalesce(a.arbeitsplan, '[]'::jsonb)) x), '[]'::jsonb),
        'aus_planwand', true,
        'planwand', jsonb_build_object('job_id', new.id, 'artikel_id', a.id, 'maschine', m.name, 'maschine_nr', m.machine_number,
          'stand', new.plan_status, 'start', new.planned_from, 'tage', new.planned_days, 'beendet', new.ended_at)))
    returning id into bid;
    insert into erp_positionen (beleg_id, pos, artikel_id, menge, einheit, termin, daten)
    values (bid, 10, a.id, coalesce(new.target_quantity, 0), coalesce(a.einheit, 'Stk'),
      case when new.planned_from is not null then new.planned_from + ceil(coalesce(new.planned_days, 1) * 7.0 / 5)::int end,
      jsonb_build_object('idx', case when coalesce(new.wbg_index, '') not in ('', '-', '?') then new.wbg_index else coalesce(a.idx, '') end));
  exception when others then
    raise warning 'erp_fa_aus_job: %', sqlerrm;
  end;
  return new;
end $$;

create or replace trigger jobs_erp_fa
  after insert or update of fa_nr, job_number, plan_status, machine_id, planned_from, planned_days, ended_at on public.jobs
  for each row execute function public.erp_fa_aus_job();

-- Einmalige Korrektur (läuft beim zweiten Mal ins Leere, weil dann schon offen)
update erp_belege b set status = 'offen', geaendert_am = now()
where b.typ = 'fertigung' and b.status = 'abgeschlossen' and (b.daten->>'aus_planwand') = 'true'
  and (b.daten->'planwand'->>'stand') = 'fertig'
  and (b.daten->'planwand'->>'beendet') >= '2026-11-25'
  and abs(extract(epoch from (b.geaendert_am - (b.daten->'planwand'->>'beendet')::timestamptz))) < 5
  and exists (select 1 from erp_positionen p where p.beleg_id = b.id and coalesce(p.menge, 0) > 0
    and coalesce((select sum(abs(m.menge)) from erp_bewegungen m where m.position_id = p.id and m.art = 'fertig'), 0)
      + coalesce((select sum((x->>'menge')::numeric) from jsonb_array_elements(
          case when jsonb_typeof(p.daten->'fertig_gw') = 'array' then p.daten->'fertig_gw' else '[]'::jsonb end) x), 0)
      < 0.9 * p.menge);

notify pgrst, 'reload schema';

select case when pg_get_functiondef('public.erp_fa_aus_job'::regproc) like '%erp_fa_ganz_gemeldet%'
  and exists (select 1 from pg_trigger where tgname = 'jobs_erp_fa') then 'ok' else 'FEHLT' end as probe;
