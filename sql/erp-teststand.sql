-- HOFER-ERP: Teststand merken und zurücksetzen (Wunsch Patrick 29. November 2026: „im hofer erp
-- ACHTUNG seit ERP-Echtstart 16.12.2026: nicht mehr einspielen (hebt die 20:00-Sperre auf), siehe erp-echtstart-teststand-weg.sql
-- testen, aber nichts dauerhaft verändern, da ja gewatec immer aktualisiert … einen button, welcher
-- testbewegungen und änderungen zurücksetzt“).
--
-- erp_teststand_merken()   kopiert die ERP-Tabellen in das Schema erp_teststand (nur Admins).
-- erp_teststand_zuruecksetzen()  stellt die ERP-Tabellen auf diesen Stand zurück: was seither dazukam,
--   wird gelöscht, was gelöscht wurde, kommt wieder, was geändert wurde, wird wie vorher. Danach läuft
--   gleich der Gewatec-Abgleich, damit alles, was seither im Gewatec passiert ist, wieder drin ist
--   (der Lager-Startstand gewatec_lager_stand wird dafür mit zurückgesetzt).
-- Seit 1.967.1 auch die Kalkulationen (Patrick 29. November 2026: „Ja, Kalkulationen auch“).
-- Nicht betroffen: Gewatec-Verlauf, Planwand und alles ausserhalb des HOFER-ERP.
-- Alles in einer Transaktion: klappt ein Schritt nicht, bleibt alles wie es war.
--
-- Gefahrlos mehrfach ausführbar. Die App läuft auch ohne diese Datei (Knopf meldet es dann).

create schema if not exists erp_teststand;
revoke all on schema erp_teststand from anon, authenticated;

-- Tabellen in der Reihenfolge Eltern → Kinder
create or replace function public.erp_teststand_tabellen() returns text[]
language sql immutable as $$
  select array['erp_partner', 'erp_lager', 'erp_bedingungen', 'erp_artikel', 'erp_belege', 'erp_positionen', 'erp_bewegungen', 'gewatec_lager_stand', 'kalk_maschinen', 'kalkulationen']
$$;

create or replace function public.erp_teststand_merken() returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text; anz jsonb := '{}'; n bigint;
begin
  if not (select bin_admin()) then raise exception 'Nur Admins dürfen den Teststand setzen'; end if;
  perform pg_advisory_xact_lock(870011);
  foreach t in array erp_teststand_tabellen() loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop table if exists erp_teststand.%I', t);
    execute format('create table erp_teststand.%I as table public.%I', t, t);
    execute format('select count(*) from erp_teststand.%I', t) into n;
    anz := anz || jsonb_build_object(t, n);
  end loop;
  drop table if exists erp_teststand.app_config;
  create table erp_teststand.app_config as select * from app_config where schluessel = 'erp_nummern';
  insert into app_config (schluessel, wert)
  values ('erp_teststand', jsonb_build_object('am', now(), 'von', (select coalesce(p.full_name, p.email, '') from profiles p where p.id = auth.uid()),
    'zeilen', anz)::text)
  on conflict (schluessel) do update set wert = excluded.wert;
  return jsonb_build_object('am', now(), 'zeilen', anz);
end $$;
revoke execute on function public.erp_teststand_merken() from anon;
grant execute on function public.erp_teststand_merken() to authenticated;

create or replace function public.erp_teststand_zuruecksetzen() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  i int; t text; pk text; spalten text; sp_s text; sp_t text; setz text; n bigint;
  geloescht jsonb := '{}'; wieder jsonb := '{}'; geaendert jsonb := '{}'; gw jsonb;
  liste text[] := erp_teststand_tabellen();
begin
  if not (select bin_admin()) then raise exception 'Nur Admins dürfen zurücksetzen'; end if;
  if to_regclass('erp_teststand.erp_belege') is null then raise exception 'Es ist noch kein Teststand gemerkt'; end if;
  perform pg_advisory_xact_lock(870011);

  -- 1. Neues seit dem Teststand löschen, Kinder zuerst (Verweise darauf werden dabei leer und in 3. wiederhergestellt)
  for i in reverse array_length(liste, 1) .. 1 loop
    t := liste[i];
    if to_regclass('public.' || t) is null or to_regclass('erp_teststand.' || t) is null then continue; end if;
    select a.attname into pk from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = x.indkey[0]
      where x.indrelid = ('public.' || t)::regclass and x.indisprimary;
    if pk is null then continue; end if;
    execute format('delete from public.%I t where not exists (select 1 from erp_teststand.%I s where s.%I = t.%I)', t, t, pk, pk);
    get diagnostics n = row_count; if n > 0 then geloescht := geloescht || jsonb_build_object(t, n); end if;
  end loop;

  -- 2. Gelöschtes wieder einfügen, Eltern zuerst; 3. Geändertes zurückstellen
  foreach t in array liste loop
    if to_regclass('public.' || t) is null or to_regclass('erp_teststand.' || t) is null then continue; end if;
    select a.attname into pk from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = x.indkey[0]
      where x.indrelid = ('public.' || t)::regclass and x.indisprimary;
    if pk is null then continue; end if;
    -- nur Spalten, die es in beiden gibt (später neu dazugekommene Spalten bleiben, wie sie sind)
    select string_agg(format('%I', c.attname), ', ' order by c.attnum),
           string_agg(format('s.%I', c.attname), ', ' order by c.attnum),
           string_agg(format('t.%I', c.attname), ', ' order by c.attnum),
           string_agg(format('%I = s.%I', c.attname, c.attname), ', ' order by c.attnum)
      into spalten, sp_s, sp_t, setz
      from pg_attribute c
      where c.attrelid = ('erp_teststand.' || t)::regclass and c.attnum > 0 and not c.attisdropped
        and exists (select 1 from pg_attribute d where d.attrelid = ('public.' || t)::regclass and d.attname = c.attname
                    and d.attnum > 0 and not d.attisdropped and d.attgenerated = '');
    execute format('insert into public.%I (%s) select %s from erp_teststand.%I s where not exists (select 1 from public.%I t where t.%I = s.%I)',
      t, spalten, sp_s, t, t, pk, pk);
    get diagnostics n = row_count; if n > 0 then wieder := wieder || jsonb_build_object(t, n); end if;
    execute format('update public.%I t set %s from erp_teststand.%I s where s.%I = t.%I and row(%s) is distinct from row(%s)',
      t, setz, t, pk, pk, sp_s, sp_t);
    get diagnostics n = row_count; if n > 0 then geaendert := geaendert || jsonb_build_object(t, n); end if;
  end loop;

  -- Belegnummern wie beim Teststand
  if to_regclass('erp_teststand.app_config') is not null then
    insert into app_config (schluessel, wert) select schluessel, wert from erp_teststand.app_config
    on conflict (schluessel) do update set wert = excluded.wert;
  end if;

  -- Was seither im Gewatec passiert ist, gleich wieder übernehmen
  gw := null;
  if to_regprocedure('public.gewatec_abgleich()') is not null and exists (select 1 from gewatec_roh limit 1) then
    begin
      gw := gewatec_abgleich() -> 'zahlen';
    exception when others then
      gw := jsonb_build_object('fehler', sqlerrm);
    end;
  end if;

  insert into app_config (schluessel, wert)
  values ('erp_teststand_zurueck', jsonb_build_object('am', now(), 'geloescht', geloescht, 'wieder', wieder, 'geaendert', geaendert, 'gewatec', gw)::text)
  on conflict (schluessel) do update set wert = excluded.wert;
  return jsonb_build_object('geloescht', geloescht, 'wieder', wieder, 'geaendert', geaendert, 'gewatec', gw);
end $$;
revoke execute on function public.erp_teststand_zuruecksetzen() from anon;
grant execute on function public.erp_teststand_zuruecksetzen() to authenticated;

notify pgrst, 'reload schema';

-- Probe
select case when to_regprocedure('public.erp_teststand_merken()') is not null
  and to_regprocedure('public.erp_teststand_zuruecksetzen()') is not null then 'ok' else 'FEHLT' end as probe;
