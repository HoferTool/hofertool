-- HOFERTIME: Spätschicht-Gutschrift einzelner Tage löschen (1.862.0)
-- Wunsch Patrick 29. November 2026: „Ein Spätschicht-Eintrag soll auch
-- gelöscht werden können.“ Die Gutschrift wird nie gespeichert, sondern
-- immer neu gerechnet. Darum merkt sich die Person hier die Tage, an denen
-- die Gutschrift nicht gelten soll (Liste von Daten wie "2026-11-27").
-- Ändern darf das nur der Admin von HOFERTIME (bestehende Regel
-- „zeitpersonen admin“). Gefahrlos mehrfach ausführbar.

alter table public.zeit_personen add column if not exists spaet_aus jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';

select case when exists (select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'zeit_personen' and column_name = 'spaet_aus')
  then 'ok' else 'FEHLT' end as spaet_aus;
