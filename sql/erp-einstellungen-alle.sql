-- =================================================================
--  ERP-EINSTELLUNGEN FÜR ALLE MIT ERP-ZUGANG (seit 1.1210.0)
--  Patrick 13. Dezember 2026: „bis auf die benutzerrechte, müssen alle
--  benutzer alle einstellungen machen können“.
--  Bisher schrieben nur Admins diese Einträge in app_config:
--    formulare    = Formular-Designer (Texte der Belege)
--    erp_nummern  = Nummernkreise
--    erp_budget   = Umsatz-Budget in der Statistik
--  Jetzt alle, die das ERP sehen (erp_darf(), nie Externe).
--  Ausnahme bleibt: erp_gruppen (Benutzerrechte) und erp_teststand (merken).
--  Druckeinstellungen (erp_druck) sind schon offen (sql/erp-druck-alle.sql).
--  Gefahrlos mehrfach ausführbar.
-- =================================================================
drop policy if exists "erp einstellungen alle" on public.app_config;
create policy "erp einstellungen alle" on public.app_config for all to authenticated
  using (schluessel in ('formulare', 'erp_nummern', 'erp_budget') and (select erp_darf()))
  with check (schluessel in ('formulare', 'erp_nummern', 'erp_budget') and (select erp_darf()));

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_policies where tablename = 'app_config' and policyname = 'erp einstellungen alle')
  then 'ok' else 'FEHLT' end as probe;
