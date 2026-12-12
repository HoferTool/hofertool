-- HOFER-ERP: Lieferantenprotokolle ZA extern (seit 1.1186.0).
-- Was die Datei tut:
--  * legt die Tabelle za_protokolle an. Jede Zeile ist ein eingescanntes
--    Protokoll eines Lieferanten (z. B. Schichtdicken), das in der Spedition
--    zusammen mit dem FA-Begleitblatt eingescannt wurde und im Ordner
--    „Lieferantenprotokolle ZA Extern“ liegt (Wunsch Patrick 11. Dezember 2026).
--  * Das Programm za-protokolle.ps1 (Aufgabe HoferTool) lädt neue Dateien
--    hoch und trägt sie hier ein (zustand „neu“). Die App liest danach den
--    QR-Code bzw. die FA- oder Bestellnummer auf dem Begleitblatt und weist
--    das Protokoll der Bestellung ZA extern und dem FA zu.
--  * Lesen und ändern nur, wer das HOFER-ERP sieht (erp_darf), nie Externe;
--    das Dienstkonto darf nur lesen und neue Zeilen eintragen.
-- Gefahrlos mehrfach ausführbar.

create table if not exists public.za_protokolle (
  id uuid primary key default gen_random_uuid(),
  kennung text not null,               -- Dateiname|Grösse|Änderungszeit im Ordner, gegen doppeltes Hochladen
  name text,                           -- Dateiname
  url text not null,
  pfad text,                           -- Pfad in der Ablage „zeichnungen“
  zustand text not null default 'neu', -- neu | zugewiesen | unklar
  erkannt text,                        -- qr | text | hand
  fa_nr text,
  be_nr text,                          -- Bestellung ZA extern
  beleg_id uuid references public.erp_belege(id) on delete set null,
  begleit_seite integer,               -- Seite mit dem Begleitblatt (1 = erste), geht nicht zum Kunden
  notiz text,
  geaendert_von text,
  geaendert_am timestamptz,
  erstellt_am timestamptz not null default now(),
  erstellt_von text
);

create unique index if not exists za_protokolle_kennung on public.za_protokolle (kennung);
create index if not exists za_protokolle_fa on public.za_protokolle (fa_nr);
create index if not exists za_protokolle_be on public.za_protokolle (be_nr);

alter table public.za_protokolle enable row level security;
drop policy if exists "erp nur mit vermerk" on public.za_protokolle;
create policy "erp nur mit vermerk" on public.za_protokolle
  for all to authenticated using ((select public.erp_darf())) with check ((select public.erp_darf()));
drop policy if exists "dienst lesen" on public.za_protokolle;
create policy "dienst lesen" on public.za_protokolle
  for select to authenticated using ((select public.bin_dienst()));
drop policy if exists "dienst eintragen" on public.za_protokolle;
create policy "dienst eintragen" on public.za_protokolle
  for insert to authenticated with check ((select public.bin_dienst()) and zustand = 'neu');
drop policy if exists "nur aktive konten" on public.za_protokolle;
create policy "nur aktive konten" on public.za_protokolle as restrictive for all to authenticated
  using ((select public.konto_aktiv())) with check ((select public.konto_aktiv()));

grant select, insert, update, delete on public.za_protokolle to authenticated;

notify pgrst, 'reload schema';

select case when to_regclass('public.za_protokolle') is not null
  and (select count(*) from pg_policies where tablename = 'za_protokolle') = 4 then 'ok' else 'FEHLT' end as probe;

-- Nachtrag 12.12.2026: das Dienstkonto darf in app_config nur bestimmte Stand-Schlüssel schreiben.
-- Ohne diese Regel kam der Stand des Ordners (za_protokoll_status) nie an.
drop policy if exists "dienst meldet za protokolle" on public.app_config;
create policy "dienst meldet za protokolle" on public.app_config
  for all to authenticated
  using ((schluessel = 'za_protokoll_status' or schluessel like 'za_protokoll_suche:%') and (select public.bin_dienst()))
  with check ((schluessel = 'za_protokoll_status' or schluessel like 'za_protokoll_suche:%') and (select public.bin_dienst()));
notify pgrst, 'reload schema';
select case when exists (select 1 from pg_policies where tablename = 'app_config' and policyname = 'dienst meldet za protokolle')
  then 'ok' else 'FEHLT' end as probe_stand;
