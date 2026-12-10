-- Prüfmittel: Zertifikate (Kalibrier- und Prüfdokumente) aus dem Gewatec (seit 1.1176.0).
-- Was die Datei tut:
--  * legt die Tabelle pruefmittel_zertifikate an. Jede Zeile ist eine Datei
--    (meist ein gescanntes PDF), die im Gewatec an einem Prüfmittel hängt
--    (Module „Prüfmittelverwaltung“ und „Prüfmittelüberwachung“).
--  * Schlüssel ist die Prüfmittel-Nr. (pm_nr, z. B. 05.8609) wie in pruefmittel.nr,
--    nicht die Zeile: so bleibt die Zuordnung, auch wenn ein Prüfmittel neu
--    angelegt wird. doku = laufende Nummer des Dokuments im Gewatec (einmalig).
--  * Die Datei liegt in der Ablage „zeichnungen“ unter gewatec-fa/pm-…
--  * Lesen dürfen alle, die die Prüfmittelverwaltung sehen (nicht Externe,
--    nicht Dienst); Admins dürfen ändern und löschen; das Konto des
--    Gewatec-Abgleichs (Dienst) darf nur lesen und eintragen.
-- Gefahrlos mehrfach ausführbar.

create table if not exists public.pruefmittel_zertifikate (
  id uuid primary key default gen_random_uuid(),
  pm_nr text not null,                 -- Prüfmittel-Nr. wie pruefmittel.nr
  doku text unique,                    -- Dokument-Nr. im Gewatec
  art text,                            -- Dokumentart im Gewatec (z. B. Prüfdokumente)
  name text,                           -- Anzeigename
  url text not null,
  pfad text,                           -- Pfad in der Ablage
  datum timestamptz,                   -- Datum im Gewatec
  gueltig_bis date,
  notiz text,
  erstellt_am timestamptz not null default now(),
  erstellt_von text
);

create index if not exists pm_zert_nr on public.pruefmittel_zertifikate (pm_nr);

alter table public.pruefmittel_zertifikate enable row level security;

drop policy if exists "pm zert lesen" on public.pruefmittel_zertifikate;
create policy "pm zert lesen" on public.pruefmittel_zertifikate for select to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern()));

drop policy if exists "pm zert admin" on public.pruefmittel_zertifikate;
create policy "pm zert admin" on public.pruefmittel_zertifikate for all to authenticated
  using ((select public.bin_admin())) with check ((select public.bin_admin()));

drop policy if exists "pm zert dienst eintragen" on public.pruefmittel_zertifikate;
create policy "pm zert dienst eintragen" on public.pruefmittel_zertifikate for insert to authenticated
  with check ((select public.bin_dienst()) and erstellt_von = 'Gewatec');

grant select, insert, update, delete on public.pruefmittel_zertifikate to authenticated;

notify pgrst, 'reload schema';

select case when to_regclass('public.pruefmittel_zertifikate') is not null
  and (select count(*) from pg_policies where tablename = 'pruefmittel_zertifikate') = 3 then 'ok' else 'FEHLT' end as probe;
