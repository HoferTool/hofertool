-- ERP-Echtstart (16. Dezember 2026, 1.1251.0): Testdaten zurücksetzen sperren.
-- Ab dem Echtstart sind alle ERP-Belege echt. Die Server-Funktionen zum Merken
-- und Zurücksetzen des Teststands würden sonst echte Belege löschen, auch wenn
-- ein Gerät noch die alte Fassung mit dem Knopf zeigt. Darum antworten beide
-- nur noch mit einer Fehlermeldung. Gefahrlos mehrfach ausführbar.
-- ACHTUNG: sql/erp-teststand.sql und sql/erp-teststand-alle.sql nie mehr einspielen.

create or replace function public.erp_teststand_merken() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'Das ERP läuft seit dem 16. Dezember 2026 echt: Teststand gibt es nicht mehr.';
end $$;

create or replace function public.erp_teststand_zuruecksetzen() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  raise exception 'Das ERP läuft seit dem 16. Dezember 2026 echt: Testdaten zurücksetzen ist gesperrt.';
end $$;

notify pgrst, 'reload schema';

select case when position('gesperrt' in prosrc) > 0 then 'ok' else 'FEHLT' end as probe
from pg_proc where proname = 'erp_teststand_zuruecksetzen';
