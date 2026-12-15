-- =================================================================
--  LIEFERANTEN FÜR ARBEITSKLEIDER (Einstellungen → Arbeitskleider →
--  Lieferanten)
--
--  Wunsch Patrick 15. Dezember 2026: „mach hier eine separate
--  Lieferantenliste nur für Kleider“. Keine eigene Tabelle: die
--  Lieferanten bleiben in suppliers (sonst gingen die Bestellungen
--  nicht mehr), sie bekommen nur den Vermerk kleider = true.
--  Die Lieferanten, die heute schon bei Kleider-Artikeln stehen,
--  werden einmal vermerkt.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

alter table public.suppliers add column if not exists kleider boolean not null default false;

update public.suppliers s set kleider = true
 where not s.kleider
   and exists (select 1 from public.berufskleider_artikel b
                where lower(trim(b.lieferant)) = lower(trim(s.name)));

notify pgrst, 'reload schema';

-- Probe
select case when exists (select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'suppliers' and column_name = 'kleider')
  then 'ok' else 'FEHLT' end as probe;
