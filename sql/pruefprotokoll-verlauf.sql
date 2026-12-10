-- =================================================================
--  ÄNDERUNGSVERLAUF DER PRÜFPROTOKOLLE (seit 1.1179.0)
--
--  Patrick 10. Dezember 2026 (Prüfung „Prüfberichte auf Vollständigkeit“):
--  abgeschlossene Prüfprotokolle sollen auditfest sein. Was nach dem
--  Abschliessen passiert, schreibt die Datenbank selbst mit: wer, wann,
--  alt → neu, auch Wieder-Öffnen und Löschen. Löschen nur noch für Admins.
--
--  - Tabelle pruefprotokoll_verlauf: nur lesen (wie die Protokolle), niemand
--    kann darin schreiben, ändern oder löschen ausser der Datenbank selbst.
--  - Trigger an pruefprotokolle:
--      abgeschlossen      Protokoll wird abgeschlossen (auch beim Anlegen)
--      geoeffnet          „Wieder bearbeiten“ oder Rückgängig; merkt den
--                         abgeschlossenen Stand
--      wieder_abgeschlossen  erneut abgeschlossen, mit allen Änderungen
--                         seit dem Öffnen (alt → neu)
--      geaendert          Änderung an einem abgeschlossenen Protokoll
--                         (z. B. FA zugewiesen, Keyence-Bericht angefügt)
--      geloescht          Protokoll gelöscht, mit dem ganzen letzten Stand
--    Arbeiten an einem offenen Protokoll (alle 0.8 s gespeichert) schreibt
--    nichts, das zählt erst beim Abschliessen als Änderung.
--  - Löschen: Admins; sonst nur, wer es selbst in den letzten 15 Minuten
--    angelegt hat (Rückgängig von „Neues Protokoll“ / „im alten System“).
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create table if not exists public.pruefprotokoll_verlauf (
  id            bigint generated always as identity primary key,
  protokoll_id  uuid not null,
  hoco_nr       text,
  fa_nr         text,
  was           text not null,
  am            timestamptz not null default now(),
  von           uuid default auth.uid(),
  von_name      text,
  aenderungen   jsonb not null default '[]'::jsonb,
  stand         jsonb
);
create index if not exists pruefprotokoll_verlauf_prot on public.pruefprotokoll_verlauf (protokoll_id, am);
alter table public.pruefprotokoll_verlauf enable row level security;

drop policy if exists "lesen" on public.pruefprotokoll_verlauf;
create policy "lesen" on public.pruefprotokoll_verlauf for select to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern()));
revoke insert, update, delete on public.pruefprotokoll_verlauf from authenticated, anon;
grant select on public.pruefprotokoll_verlauf to authenticated;

-- Lange Werte (Masse-Liste, Keyence-Anhang) nur als Hinweis, damit der Verlauf klein bleibt
create or replace function public.pp_kurz(v jsonb) returns jsonb
language sql immutable as $$
  select case when v is null then null
              when length(v::text) > 400 then to_jsonb('(' || length(v::text) || ' Zeichen)')
              else v end
$$;

-- Unterschiede zweier Stände (Zeilen als jsonb): [{feld, alt, neu}]
create or replace function public.pp_unterschiede(a jsonb, b jsonb) returns jsonb
language plpgsql immutable as $$
declare
  aus jsonb := '[]'::jsonb;
  f text;
  wa jsonb := case when jsonb_typeof(a->'werte') = 'object' then a->'werte' else '{}'::jsonb end;
  wb jsonb := case when jsonb_typeof(b->'werte') = 'object' then b->'werte' else '{}'::jsonb end;
  ka jsonb := case when jsonb_typeof(a->'kopf') = 'object' then a->'kopf' else '{}'::jsonb end;
  kb jsonb := case when jsonb_typeof(b->'kopf') = 'object' then b->'kopf' else '{}'::jsonb end;
begin
  foreach f in array array['hoco_nr', 'fa_nr', 'job_id', 'entscheid', 'visum', 'datum', 'bemerkung'] loop
    if (a->f) is distinct from (b->f) then
      aus := aus || jsonb_build_array(jsonb_build_object('feld', f, 'alt', a->f, 'neu', b->f));
    end if;
  end loop;
  for f in select k from jsonb_object_keys(wa) k union select k from jsonb_object_keys(wb) k loop
    if (wa->f) is distinct from (wb->f) then
      aus := aus || jsonb_build_array(jsonb_build_object('feld', 'werte.' || f, 'alt', public.pp_kurz(wa->f), 'neu', public.pp_kurz(wb->f)));
    end if;
  end loop;
  -- Der Abschluss (Datum, Name, Visum) steht als eigener Eintrag, nicht als Änderung
  for f in select k from jsonb_object_keys(ka) k union select k from jsonb_object_keys(kb) k loop
    if f <> 'abschluss' and (ka->f) is distinct from (kb->f) then
      aus := aus || jsonb_build_array(jsonb_build_object('feld', 'kopf.' || f, 'alt', public.pp_kurz(ka->f), 'neu', public.pp_kurz(kb->f)));
    end if;
  end loop;
  return aus;
end $$;

create or replace function public.pruefprotokoll_verlauf_schreiben() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  name text;
  a jsonb;
  b jsonb;
  vorher jsonb;
  diff jsonb;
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
  -- UPDATE
  if old.abgeschlossen_am is null and new.abgeschlossen_am is null then return new; end if;
  a := to_jsonb(old) - 'geaendert_am' - 'geaendert_von' - 'abgeschlossen_am';
  b := to_jsonb(new) - 'geaendert_am' - 'geaendert_von' - 'abgeschlossen_am';
  if old.abgeschlossen_am is not null and new.abgeschlossen_am is null then
    insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, aenderungen, stand)
      values (new.id, new.hoco_nr, new.fa_nr, 'geoeffnet', name, public.pp_unterschiede(a, b), to_jsonb(old));
  elsif old.abgeschlossen_am is null then
    -- Abgeschlossen: war es schon einmal zu, die Änderungen seit dem letzten Öffnen
    select v.stand into vorher from public.pruefprotokoll_verlauf v
      where v.protokoll_id = new.id and v.was = 'geoeffnet' order by v.am desc, v.id desc limit 1;
    if vorher is null then
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name)
        values (new.id, new.hoco_nr, new.fa_nr, 'abgeschlossen', name);
    else
      diff := public.pp_unterschiede(vorher - 'geaendert_am' - 'geaendert_von' - 'abgeschlossen_am', b);
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, aenderungen)
        values (new.id, new.hoco_nr, new.fa_nr, 'wieder_abgeschlossen', name, diff);
    end if;
  else
    diff := public.pp_unterschiede(a, b);
    if old.abgeschlossen_am is distinct from new.abgeschlossen_am then
      diff := diff || jsonb_build_array(jsonb_build_object('feld', 'abgeschlossen_am', 'alt', to_jsonb(old.abgeschlossen_am), 'neu', to_jsonb(new.abgeschlossen_am)));
    end if;
    if jsonb_array_length(diff) > 0 then
      insert into public.pruefprotokoll_verlauf (protokoll_id, hoco_nr, fa_nr, was, von_name, aenderungen)
        values (new.id, new.hoco_nr, new.fa_nr, 'geaendert', name, diff);
    end if;
  end if;
  return new;
end $$;

drop trigger if exists pruefprotokoll_verlauf on public.pruefprotokolle;
create trigger pruefprotokoll_verlauf after insert or update or delete on public.pruefprotokolle
  for each row execute function public.pruefprotokoll_verlauf_schreiben();

-- Löschen nur noch für Admins (bzw. eigenes, eben angelegtes für Rückgängig)
drop policy if exists "schreiben" on public.pruefprotokolle;
drop policy if exists "anlegen" on public.pruefprotokolle;
drop policy if exists "aendern" on public.pruefprotokolle;
drop policy if exists "loeschen" on public.pruefprotokolle;
create policy "anlegen" on public.pruefprotokolle for insert to authenticated
  with check ((select public.darf_schreiben()) and not (select public.ist_extern()));
create policy "aendern" on public.pruefprotokolle for update to authenticated
  using ((select public.darf_schreiben()) and not (select public.ist_extern()))
  with check ((select public.darf_schreiben()) and not (select public.ist_extern()));
create policy "loeschen" on public.pruefprotokolle for delete to authenticated
  using ((select public.bin_admin())
         or ((select public.darf_schreiben()) and not (select public.ist_extern())
             and erstellt_von = (select auth.uid()) and erstellt_am > now() - interval '15 minutes'));

notify pgrst, 'reload schema';

select 'Verlauf Prüfprotokolle' as was,
       case when exists (select 1 from pg_trigger where tgname = 'pruefprotokoll_verlauf')
             and exists (select 1 from pg_policies where tablename = 'pruefprotokolle' and policyname = 'loeschen')
             and not exists (select 1 from pg_policies where tablename = 'pruefprotokolle' and policyname = 'schreiben')
            then 'ok' else 'FEHLT' end as stand;
