-- =================================================================
--  CLAUDE-ZUGANG ZUR LIVE-DATENBANK (eigener Server api.hofertool.ch)
--
--  Wozu: Claude soll Daten, Einstellungen und Datenbank-Änderungen
--  selbst machen können, ohne dass Patrick sich anmelden oder SQL
--  auf dem Server einspielen muss.
--
--  Wie: Die Funktion claude_sql(befehl) führt einen SQL-Befehl aus,
--  aber nur, wenn die Anfrage den Kopf "x-claude-schluessel" mit dem
--  richtigen Schlüssel trägt. Den Schlüssel fügt das Netz von Claude
--  selbst an (Netzwerk-Geheimnis in der Claude-Umgebung); Claude sieht
--  ihn nie, er steht in keiner Datei und in keinem Chat.
--  In der Datenbank liegt nur sein Fingerabdruck (sha256).
--
--  Jeder Aufruf landet mit Zeit und Befehl in claude_protokoll
--  (nur Admins lesen).
--
--  Sperren:   update public.claude_zugang set aktiv = false;
--  Neu setzen: skripte/claude-zugang-einrichten.ps1 nochmals ausführen.
--
--  Den Schlüssel selbst trägt dieses Skript NICHT ein, das macht
--  claude-zugang-einrichten.ps1. Läuft gefahrlos mehrfach.
-- =================================================================

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.claude_zugang (
  id bigint generated always as identity primary key,
  schluessel_hash text not null,
  aktiv boolean not null default true,
  angelegt timestamptz not null default now(),
  notiz text
);
alter table public.claude_zugang enable row level security;
-- Keine Regel: über die App kommt niemand an diese Tabelle.
revoke all on public.claude_zugang from anon, authenticated;

create table if not exists public.claude_protokoll (
  id bigint generated always as identity primary key,
  zeit timestamptz not null default now(),
  befehl text not null
);
alter table public.claude_protokoll enable row level security;
revoke all on public.claude_protokoll from anon, authenticated;
grant select on public.claude_protokoll to authenticated;
drop policy if exists "lesen" on public.claude_protokoll;
create policy "lesen" on public.claude_protokoll for select to authenticated
  using ((select public.bin_admin()));

create or replace function public.claude_sql(befehl text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  kopf text := coalesce(
    nullif(current_setting('request.headers', true), '')::json ->> 'x-claude-schluessel', '');
  sauber text := regexp_replace(coalesce(befehl, ''), '[;[:space:]]+$', '');
  zeilen jsonb;
  anzahl bigint;
begin
  -- Ohne gültigen Schlüssel geht nichts; falsche Versuche werden nicht
  -- protokolliert, damit niemand die Festplatte von aussen füllen kann.
  if length(kopf) < 32 or not exists (
       select 1 from public.claude_zugang z
        where z.aktiv
          and z.schluessel_hash = encode(extensions.digest(kopf, 'sha256'), 'hex')) then
    raise exception 'kein Zugang' using errcode = '42501';
  end if;

  insert into public.claude_protokoll (befehl) values (left(sauber, 20000));

  -- Abfragen geben ihre Zeilen als json zurück; alles andere
  -- (Änderungen, ganze Skripte mit mehreren Befehlen) wird einfach
  -- ausgeführt und meldet die Zahl der betroffenen Zeilen.
  begin
    execute format('select coalesce(jsonb_agg(t), ''[]''::jsonb) from (%s) t', sauber)
      into zeilen;
    return jsonb_build_object('zeilen', zeilen);
  exception when syntax_error or feature_not_supported then
    execute sauber;
    get diagnostics anzahl = row_count;
    return jsonb_build_object('betroffen', anzahl);
  end;
end $$;

revoke all on function public.claude_sql(text) from public;
grant execute on function public.claude_sql(text) to anon, authenticated;

notify pgrst, 'reload schema';

select 'claude_sql' as punkt,
       case when exists (select 1 from pg_proc where proname = 'claude_sql') then 'ok' else 'FEHLT' end as ergebnis
union all
select 'claude_zugang',
       case when to_regclass('public.claude_zugang') is not null then 'ok' else 'FEHLT' end
union all
select 'claude_protokoll',
       case when to_regclass('public.claude_protokoll') is not null then 'ok' else 'FEHLT' end;
