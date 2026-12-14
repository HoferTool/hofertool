-- =================================================================
--  ARBEITSKLEIDER: ARTIKEL (Einstellungen → Arbeitskleider → Artikel)
--
--  Wunsch Patrick 14. Dezember 2026: „Bestellnummern ersetzen mit
--  Artikel, Erfassung wie bei Bestellungen im Hofertool“. Je Artikel
--  Nummer, Bezeichnung, zu welchem Kleidungsstück er gehört (stueck,
--  leer = allgemein), Grösse (falls die Nummer je Grösse anders ist),
--  Lieferant, Beschreibung und Archiv (nicht mehr zur Auswahl).
--  Lesen und ändern wie bei berufskleider: alle ausser Externen und Dienst.
--  Am Ende werden die bisherigen Bestellnummern einmal übernommen
--  (nur wenn die Tabelle noch leer ist).
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create table if not exists public.berufskleider_artikel (
  id uuid primary key default gen_random_uuid(),
  nummer text not null default '',
  bezeichnung text not null default '',
  stueck text not null default '',
  groesse text not null default '',
  lieferant text not null default '',
  beschreibung text not null default '',
  archiv boolean not null default false,
  erstellt_am timestamptz not null default now()
);

alter table public.berufskleider_artikel enable row level security;

drop policy if exists "bk artikel lesen" on public.berufskleider_artikel;
create policy "bk artikel lesen" on public.berufskleider_artikel for select to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern())
         and coalesce((select public.meine_rolle()), '') <> 'dienst');
drop policy if exists "bk artikel neu" on public.berufskleider_artikel;
create policy "bk artikel neu" on public.berufskleider_artikel for insert to authenticated
  with check ((select public.darf_lesen()) and not (select public.ist_extern())
              and coalesce((select public.meine_rolle()), '') <> 'dienst');
drop policy if exists "bk artikel aendern" on public.berufskleider_artikel;
create policy "bk artikel aendern" on public.berufskleider_artikel for update to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern())
         and coalesce((select public.meine_rolle()), '') <> 'dienst');
drop policy if exists "bk artikel weg" on public.berufskleider_artikel;
create policy "bk artikel weg" on public.berufskleider_artikel for delete to authenticated
  using ((select public.darf_lesen()) and not (select public.ist_extern())
         and coalesce((select public.meine_rolle()), '') <> 'dienst');

grant select, insert, update, delete on public.berufskleider_artikel to authenticated;
revoke all on public.berufskleider_artikel from anon;

insert into public.berufskleider_artikel (nummer, bezeichnung, stueck, groesse, lieferant, beschreibung, archiv, erstellt_am)
select * from (values
  ('536292', 'Sweatjacke STENSO Remo, navy blau', 'hoodie', '', 'BRW', '', false, now()),
  ('536918', 'Basic Hoody Full Zip CLIQUE 021034 dark navy', 'hoodie', '', 'BRW', '', true, now() + interval '1 ms'),
  ('598368', 'Basic Cardigan CLIQUE 021038 dunkel marine', 'hoodie', '', 'BRW', '', true, now() + interval '2 ms'),
  ('599421', 'Fleecejacke PAYPER Norway navy blau', 'hoodie', '', 'BRW', '', true, now() + interval '3 ms'),
  ('SP439414', 'Shorts PLANAM NORIT kornblumenblau/schwarz', 'shorts', 'XS', 'BRW', '', false, now() + interval '4 ms'),
  ('SP439925', 'Shorts PLANAM NORIT kornblumenblau/schwarz', 'shorts', 'S', 'BRW', '', false, now() + interval '5 ms'),
  ('SP439926', 'Shorts PLANAM NORIT kornblumenblau/schwarz', 'shorts', 'M', 'BRW', '', false, now() + interval '6 ms'),
  ('SP440571', 'Shorts PLANAM NORIT kornblumenblau/schwarz', 'shorts', 'L', 'BRW', '', false, now() + interval '7 ms'),
  ('', 'HOCO Stick', '', '', 'Texova GmbH', 'Fliederweg 17, 4562 Biberist, info@texova.ch', false, now() + interval '8 ms')
) v(nummer, bezeichnung, stueck, groesse, lieferant, beschreibung, archiv, erstellt_am)
where not exists (select 1 from public.berufskleider_artikel);

-- Seit 1.1243.0 (Patrick: „mach die Artikel und Bestellung gleich wie beim
-- Pad Mode“): Verweis auf den Artikel der Bestellungen (articles), damit
-- „Bestellen“ das Fenster „Neue Bestellposition“ mit diesem Artikel öffnet
alter table public.berufskleider_artikel add column if not exists artikel_id uuid;

notify pgrst, 'reload schema';

select case when exists (select 1 from information_schema.tables
  where table_schema = 'public' and table_name = 'berufskleider_artikel') then 'ok' else 'FEHLT' end as berufskleider_artikel;
