-- ERP-Echtstart (16. Dezember 2026): Testdaten zurücksetzen nur noch bis
-- 15. Dezember 2026, 20:00 Schweizer Zeit (Patrick 15.12.: „nur den testknopf
-- bis 20:00 herstellen“). Danach geben beide Funktionen von selbst nur eine
-- Fehlermeldung, damit niemand echte Belege löscht. Inhalt sonst wie
-- erp-teststand.sql (merken: Admins) und erp-teststand-alle.sql (zurücksetzen:
-- alle mit ERP-Zugang). Gefahrlos mehrfach ausführbar.

create or replace function public.erp_teststand_merken() returns jsonb
language plpgsql security definer set search_path = public as $$
declare t text; anz jsonb := '{}'; n bigint;
begin
  -- Echtstart: ab 15.12.2026 20:00 Schweizer Zeit gesperrt (Patrick: „nur den testknopf bis 20:00 herstellen“)
  if now() >= timestamptz '2026-12-15 20:00:00 Europe/Zurich' then raise exception 'Das ERP läuft echt: Testdaten zurücksetzen ist seit 15.12.2026 20:00 gesperrt.'; end if;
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

CREATE OR REPLACE FUNCTION public.erp_teststand_zuruecksetzen()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  i int; t text; pk text; spalten text; sp_s text; sp_t text; setz text; n bigint;
  geloescht jsonb := '{}'; wieder jsonb := '{}'; geaendert jsonb := '{}'; gw jsonb;
  liste text[] := erp_teststand_tabellen();
begin
  -- Echtstart: ab 15.12.2026 20:00 Schweizer Zeit gesperrt (Patrick: „nur den testknopf bis 20:00 herstellen“)
  if now() >= timestamptz '2026-12-15 20:00:00 Europe/Zurich' then raise exception 'Das ERP läuft echt: Testdaten zurücksetzen ist seit 15.12.2026 20:00 gesperrt.'; end if;
  if not (select erp_darf()) then raise exception 'Nur mit Zugang zum HOFER-ERP'; end if;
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
end $function$;
revoke execute on function public.erp_teststand_zuruecksetzen() from anon;
grant execute on function public.erp_teststand_zuruecksetzen() to authenticated;

notify pgrst, 'reload schema';

select case when (select count(*) from pg_proc where proname in ('erp_teststand_merken','erp_teststand_zuruecksetzen')
  and position('2026-12-15 20:00' in prosrc) > 0) = 2 then 'ok' else 'FEHLT' end as probe;
