-- =================================================================
--  SPERRE ABGESCHLOSSENER PRÜFPROTOKOLLE (seit 1.1180.0)
--
--  Patrick 11. Dezember 2026: „wenn ein bericht abgeschlossen wird, soll man
--  es nicht ändern können, wen trotzdem, dan muess dokumentiert werden warum,
--  dan möglich, bei berichten, bei denen die produktion durch ist, soll es gar
--  nicht möglich sein dort was zu ändern“.
--
--  - Ein abgeschlossenes Protokoll lässt sich nur noch ändern (auch wieder
--    öffnen, FA ändern, Keyence anfügen), wenn die App einen neuen Grund in
--    kopf.aenderung_grund = { text, am } mitschickt. Der Grund steht im
--    Änderungsverlauf (Spalte grund).
--  - Ist die Produktion des Auftrags durch (Auftrag auf „fertig“), ist ein abgeschlossenes Protokoll endgültig: keine Änderung
--    mehr, auch nicht mit Grund. (Löschen bleibt Admins, steht im Verlauf.)
--  - Ausnahme für Rückgängig: wer es selbst eben (15 Minuten) zuletzt
--    geändert oder abgeschlossen hat, darf das ohne Grund zurücknehmen,
--    solange die Produktion nicht durch ist.
--  Braucht sql/pruefprotokoll-verlauf.sql. Gefahrlos mehrfach ausführbar.
-- =================================================================

alter table public.pruefprotokoll_verlauf add column if not exists grund text;

-- Produktion durch? Auftrag auf „fertig“; über job_id, sonst über die FA Nr.
create or replace function public.pruefprotokoll_produktion_durch(p_job uuid, p_fa text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_job is not null then exists (select 1 from public.jobs j where j.id = p_job and j.plan_status = 'fertig')
    when coalesce(trim(p_fa), '') <> '' then exists (select 1 from public.jobs j where j.fa_nr = trim(p_fa) and j.plan_status = 'fertig')
      and not exists (select 1 from public.jobs j where j.fa_nr = trim(p_fa) and j.plan_status is distinct from 'fertig')
    else false end
$$;
grant execute on function public.pruefprotokoll_produktion_durch(uuid, text) to authenticated;

create or replace function public.pruefprotokoll_sperre() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  a jsonb; b jsonb; g text;
begin
  if old.abgeschlossen_am is null then return new; end if;
  a := to_jsonb(old) - 'geaendert_am' - 'geaendert_von';
  b := to_jsonb(new) - 'geaendert_am' - 'geaendert_von';
  if a = b then return new; end if;   -- nichts geändert (Speichern mit gleichem Stand)
  if public.pruefprotokoll_produktion_durch(old.job_id, old.fa_nr) then
    raise exception 'Prüfprotokoll gesperrt: die Produktion ist abgeschlossen, der Bericht ist endgültig.'
      using errcode = 'P0001';
  end if;
  g := trim(coalesce(new.kopf->'aenderung_grund'->>'text', ''));
  if g <> '' and (new.kopf->'aenderung_grund') is distinct from (old.kopf->'aenderung_grund') then
    return new;
  end if;
  if old.geaendert_von = auth.uid() and old.geaendert_am > now() - interval '15 minutes' then
    return new;
  end if;
  raise exception 'Prüfprotokoll ist abgeschlossen: Änderung nur mit Grund.' using errcode = 'P0001';
end $$;

drop trigger if exists pruefprotokoll_sperre on public.pruefprotokolle;
create trigger pruefprotokoll_sperre before update on public.pruefprotokolle
  for each row execute function public.pruefprotokoll_sperre();

-- Der Verlauf nimmt den Grund mit; der Grund selbst zählt nicht als Änderung
create or replace function public.pruefprotokoll_verlauf_schreiben() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  name text;
  a jsonb;
  b jsonb;
  vorher jsonb;
  diff jsonb;
  g text;
begin
  select coalesce(nullif(p.full_name, ''), p.email) into name from public.profiles p where p.id = auth.uid();
  if tg_op = 'DELETE' then
    insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, stand)
      values (old.id, old.hoco_nr, old.fa_nr, 'geloescht', name, to_jsonb(old));
    return old;
  end if;
  if tg_op = 'INSERT' then
    if new.abgeschlossen_am is not null then
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name)
        values (new.id, new.hoco_nr, new.fa_nr, 'abgeschlossen', name);
    end if;
    return new;
  end if;
  if old.abgeschlossen_am is null and new.abgeschlossen_am is null then return new; end if;
  g := case when (new.kopf->'aenderung_grund') is distinct from (old.kopf->'aenderung_grund')
            then nullif(trim(coalesce(new.kopf->'aenderung_grund'->>'text', '')), '') end;
  a := jsonb_set(to_jsonb(old) - 'geaendert_am' - 'geaendert_von' - 'abgeschlossen_am', '{kopf}', coalesce(old.kopf, '{}'::jsonb) - 'aenderung_grund');
  b := jsonb_set(to_jsonb(new) - 'geaendert_am' - 'geaendert_von' - 'abgeschlossen_am', '{kopf}', coalesce(new.kopf, '{}'::jsonb) - 'aenderung_grund');
  if old.abgeschlossen_am is not null and new.abgeschlossen_am is null then
    insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, aenderungen, stand, grund)
      values (new.id, new.hoco_nr, new.fa_nr, 'geoeffnet', name, public.pp_unterschiede(a, b), to_jsonb(old), g);
  elsif old.abgeschlossen_am is null then
    select v.stand into vorher from public.pruefprotokoll_verlauf v
      where v.protokoll_id = new.id and v.was = 'geoeffnet' order by v.am desc, v.id desc limit 1;
    if vorher is null then
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name)
        values (new.id, new.hoco_nr, new.fa_nr, 'abgeschlossen', name);
    else
      vorher := jsonb_set(vorher - 'geaendert_am' - 'geaendert_von' - 'abgeschlossen_am', '{kopf}', coalesce(vorher->'kopf', '{}'::jsonb) - 'aenderung_grund');
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, aenderungen)
        values (new.id, new.hoco_nr, new.fa_nr, 'wieder_abgeschlossen', name, public.pp_unterschiede(vorher, b));
    end if;
  else
    diff := public.pp_unterschiede(a, b);
    if old.abgeschlossen_am is distinct from new.abgeschlossen_am then
      diff := diff || jsonb_build_array(jsonb_build_object('feld', 'abgeschlossen_am', 'alt', to_jsonb(old.abgeschlossen_am), 'neu', to_jsonb(new.abgeschlossen_am)));
    end if;
    if jsonb_array_length(diff) > 0 then
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, aenderungen, grund)
        values (new.id, new.hoco_nr, new.fa_nr, 'geaendert', name, diff, g);
    end if;
  end if;
  return new;
end $$;

notify pgrst, 'reload schema';

select 'Sperre Prüfprotokolle' as was,
       case when exists (select 1 from pg_trigger where tgname = 'pruefprotokoll_sperre')
             and exists (select 1 from information_schema.columns where table_name = 'pruefprotokoll_verlauf' and column_name = 'grund')
            then 'ok' else 'FEHLT' end as stand;
