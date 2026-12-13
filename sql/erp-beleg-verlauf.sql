-- =================================================================
--  HOFER-ERP: WER HAT DEN BELEG ERSTELLT, WER HAT WAS GEÄNDERT
--
--  Wunsch Patrick 13. Dezember 2026: „ich will irgendwo in den
--  Formularen sehen, wer der Ersteller ist und wer was bearbeitet hat.“
--
--  1. Tabelle erp_beleg_verlauf: je Änderung an einem Beleg oder an
--     seinen Positionen eine Zeile (wann, wer, was, alter und neuer
--     Wert). Die Datenbank schreibt sie selbst (Auslöser), darum fehlt
--     keine Änderung, egal von wo sie kommt. Unveränderte Felder
--     (z. B. Speichern ohne Änderung) schreiben nichts.
--  2. app_config 'gewatec_personal': Gewatec-Personalnummer → Name,
--     damit bei alten Gewatec-Belegen der Ersteller aus dem Gewatec
--     steht (Nummern aus den Gewatec-Kalkulationen abgeleitet).
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create table if not exists public.erp_beleg_verlauf (
  id bigserial primary key,
  beleg_id uuid not null,
  am timestamptz not null default now(),
  von uuid default auth.uid(),
  von_name text,
  was text not null,          -- beleg_neu, beleg, beleg_weg, pos_neu, pos, pos_weg
  pos int,                    -- Positionsnummer bei Positionen
  felder jsonb                -- {"feld": ["alt", "neu"], …}
);
create index if not exists erp_beleg_verlauf_beleg on public.erp_beleg_verlauf (beleg_id, am);

alter table public.erp_beleg_verlauf enable row level security;
drop policy if exists "erp verlauf lesen" on public.erp_beleg_verlauf;
create policy "erp verlauf lesen" on public.erp_beleg_verlauf for select to authenticated
  using ((select public.erp_darf()));
-- Schreiben nur über den Auslöser (security definer), nie direkt
revoke insert, update, delete on public.erp_beleg_verlauf from authenticated, anon;
grant select on public.erp_beleg_verlauf to authenticated;

-- Unterschiede zweier Zeilen; daten (jsonb) je Schlüssel, damit man
-- sieht, ob z. B. „Ihre Bestellung“ oder der Lieferplan geändert hat.
-- Werte gekürzt, damit die Festplatte geschont bleibt.
create or replace function public.erp_verlauf_diff(a jsonb, b jsonb)
returns jsonb language sql immutable as $$
  with k as (
    select key from (select jsonb_object_keys(coalesce(a, '{}')) key union select jsonb_object_keys(coalesce(b, '{}'))) x
    where key not in ('geaendert_am', 'erstellt_am', 'erstellt_von', 'id', 'beleg_id', 'daten')
  ), d as (
    select key, a -> key va, b -> key vb from k
    union all
    select 'daten.' || key, coalesce(a -> 'daten', '{}') -> key, coalesce(b -> 'daten', '{}') -> key
    from (select jsonb_object_keys(coalesce(a -> 'daten', '{}')) key
          union select jsonb_object_keys(coalesce(b -> 'daten', '{}'))) y
    where key not in ('gewatec')
  )
  select coalesce(jsonb_object_agg(key, jsonb_build_array(left(va #>> '{}', 300), left(vb #>> '{}', 300))), '{}')
  from d where va is distinct from vb
    and not (coalesce(va, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb) and coalesce(vb, 'null'::jsonb) in ('null'::jsonb, '""'::jsonb));
$$;

create or replace function public.erp_verlauf_schreiben()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  f jsonb; art text; bid uuid; nr int; name text;
begin
  if tg_table_name = 'erp_belege' then
    art := case tg_op when 'INSERT' then 'beleg_neu' when 'DELETE' then 'beleg_weg' else 'beleg' end;
    bid := case when tg_op = 'DELETE' then old.id else new.id end;
  else
    art := case tg_op when 'INSERT' then 'pos_neu' when 'DELETE' then 'pos_weg' else 'pos' end;
    bid := case when tg_op = 'DELETE' then old.beleg_id else new.beleg_id end;
    nr := case when tg_op = 'DELETE' then old.pos else new.pos end;
  end if;
  if tg_op = 'UPDATE' then
    f := public.erp_verlauf_diff(to_jsonb(old), to_jsonb(new));
    if f = '{}'::jsonb then return new; end if;
  elsif tg_op = 'DELETE' and tg_table_name = 'erp_positionen' then
    f := jsonb_build_object('text', left(coalesce(old.text, ''), 300), 'menge', old.menge);
  elsif tg_op = 'INSERT' and tg_table_name = 'erp_positionen' then
    -- Neue Positionen eines neuen Belegs stehen schon im „erstellt“, nicht noch einmal
    if exists (select 1 from public.erp_beleg_verlauf v where v.beleg_id = bid and v.was = 'beleg_neu'
               and v.am > now() - interval '2 minutes' and v.von is not distinct from auth.uid()) then
      return new;
    end if;
    f := jsonb_build_object('text', left(coalesce(new.text, ''), 300), 'menge', new.menge);
  end if;
  select coalesce(nullif(p.full_name, ''), p.email) into name from public.profiles p where p.id = auth.uid();
  insert into public.erp_beleg_verlauf (beleg_id, von, von_name, was, pos, felder)
  values (bid, auth.uid(), name, art, nr, f);
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists erp_belege_verlauf on public.erp_belege;
create trigger erp_belege_verlauf after insert or update or delete on public.erp_belege
  for each row execute function public.erp_verlauf_schreiben();
drop trigger if exists erp_positionen_verlauf on public.erp_positionen;
create trigger erp_positionen_verlauf after insert or update or delete on public.erp_positionen
  for each row execute function public.erp_verlauf_schreiben();

-- Gewatec-Personalnummer → Name, abgeleitet aus den Gewatec-Kalkulationen (SachbearbAInc ↔ häufigster
-- UnserSachbearbeiter, „Nachname, Vorname“ → „Vorname Nachname“). Namen stehen so nur in der Datenbank,
-- nicht im Repository. Nur ergänzen, wenn noch nicht da: von Hand Geändertes bleibt.
insert into public.app_config (schluessel, wert)
select 'gewatec_personal', coalesce(jsonb_object_agg(nr, name), '{}')::text from (
  select distinct on (nr) nr, case when s like '%,%' then trim(split_part(s, ',', 2)) || ' ' || trim(split_part(s, ',', 1)) else s end as name
  from (select daten->>'SachbearbAInc' nr, daten->>'UnserSachbearbeiter' s, count(*) n from public.imp_roh
        where quelle = 'tblKLKKopf' and coalesce(daten->>'SachbearbAInc', '') <> '' and coalesce(daten->>'UnserSachbearbeiter', '') <> ''
        group by 1, 2) x
  order by nr, n desc) y
where not exists (select 1 from public.app_config where schluessel = 'gewatec_personal');

notify pgrst, 'reload schema';

select case when to_regclass('public.erp_beleg_verlauf') is not null
  and exists (select 1 from pg_trigger where tgname = 'erp_belege_verlauf')
  and exists (select 1 from pg_trigger where tgname = 'erp_positionen_verlauf')
  and exists (select 1 from public.app_config where schluessel = 'gewatec_personal')
  then 'ok' else 'FEHLT' end as probe;
