-- =================================================================
--  DRUCKEINSTELLUNGEN DES ERP FÜR ALLE MIT ERP-ZUGANG (seit 1.1209.1)
--  Patrick 13. Dezember 2026: „nein das müssen alle sehen“ (Knopf
--  Druckeinstellungen neben Drucken). Bisher schrieben nur Admins
--  app_config „erp_druck“; jetzt alle, die das ERP sehen (erp_darf()).
--  Gefahrlos mehrfach ausführbar.
-- =================================================================
drop policy if exists "erp druck alle" on public.app_config;
create policy "erp druck alle" on public.app_config for all to authenticated
  using (schluessel = 'erp_druck' and (select erp_darf()))
  with check (schluessel = 'erp_druck' and (select erp_darf()));

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_policies where tablename = 'app_config' and policyname = 'erp druck alle')
  then 'ok' else 'FEHLT' end as probe;
