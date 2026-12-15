-- =================================================================
--  GEWATEC-ABGLEICH STOPPEN (Echtstart 16. Dezember 2026, 05:00)
--
--  Wunsch Patrick 15. Dezember 2026: "bis heute abend 20:00 muss er noch
--  laufen", ab dem Echtstart darf der Gewatec nichts mehr ins HOFER-ERP
--  schreiben.
--
--  Zwei Sperren:
--  1. gewatec-takt.ps1 startet ab 15.12.2026 20:00 (Ortszeit PC) keinen
--     Lauf mehr.
--  2. Hier in der Datenbank als Rückfall: alle Gewatec-Funktionen
--     (gewatec_hochladen, gewatec_abgleich, _reklamation, _fa_buchungen,
--     _unterpos, _geprueft, _fehler) fragen gw_darf(); ab dem Zeitpunkt in
--     app_config "gewatec_stopp" sagt gw_darf() nein. 20:30 statt 20:00,
--     damit ein Lauf, der kurz vor 20:00 begann, noch fertig wird.
--
--  Wieder einschalten (falls je nötig): den Eintrag "gewatec_stopp" löschen
--  oder ein späteres Datum setzen.
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

insert into public.app_config (schluessel, wert)
values ('gewatec_stopp', '2026-12-15T20:30:00+01:00')
on conflict (schluessel) do nothing;

create or replace function public.gw_darf() returns boolean
language sql stable security definer set search_path = public as $$
  select (coalesce((select bin_dienst()), false) or coalesce((select erp_darf()), false))
     and not coalesce(
       (select now() >= wert::timestamptz from app_config
         where schluessel = 'gewatec_stopp' and wert ~ '^\d{4}-\d\d-\d\d'),
       false)
$$;

notify pgrst, 'reload schema';

-- Probe
select case when exists (select 1 from app_config where schluessel = 'gewatec_stopp')
             and pg_get_functiondef('public.gw_darf()'::regprocedure) like '%gewatec_stopp%'
       then 'ok' else 'FEHLT' end as probe;
