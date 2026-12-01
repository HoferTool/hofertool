-- =================================================================
--  Übernommene Gewatec-Kalkulationen: Stückzahleinheit (1.999.1)
--  Patrick 1. Dezember 2026, Kalkulation 20267585: „da ist ein Fehler“.
--  WinKalk gibt Materialeinsatz und Preise je Stückzahleinheit an
--  (oft 100 Stk). Die Übernahme las sie als „je Stück“: Material war
--  100-mal zu teuer und der Angebotspreis galt pro Stück statt pro 100.
--
--  Dieses Skript korrigiert die schon übernommenen Kalkulationen:
--   - Preis pro = Stückzahleinheit (nur wo noch „Stk“ steht)
--   - Materialeinsatz ÷ Stückzahleinheit (nur wo er noch genau dem
--     Gewatec-Wert entspricht, also nicht von Hand geändert wurde)
--  Mehrfach ausführbar: beim zweiten Mal passt nichts mehr.
--  Die Übernahme neuer Kalkulationen rechnet seit sql/gewatec-abgleich.sql
--  (Fassung 1.999.1) selbst richtig; jenes Skript auch neu einspielen.
-- =================================================================
with x as (
  select k.id,
    case k.winkalk->'kopf'->>'Stueckzahleinheit' when '100' then 100 when '1000' then 1000 end as se,
    nullif(k.winkalk->'kopf'->>'MaterialEinsatz', '') as roh
  from kalkulationen k
  where k.winkalk->'kopf'->>'Stueckzahleinheit' in ('100', '1000')
    and coalesce(k.daten->'preis'->>'pe', '') in ('', '1')
)
update kalkulationen k set
  daten = jsonb_set(
    jsonb_set(k.daten, '{preis,pe}', to_jsonb(x.se::text), true),
    '{material,einsatz}',
    to_jsonb(case
      when x.roh ~ '^-?[0-9]+(\.[0-9]+)?$' and coalesce(k.daten->'material'->>'einsatz', '') ~ '^-?[0-9]+(\.[0-9]+)?$'
        and (k.daten->'material'->>'einsatz')::numeric = x.roh::numeric
      then rtrim(rtrim(round(x.roh::numeric / x.se, 6)::text, '0'), '.')
      else coalesce(k.daten->'material'->>'einsatz', '') end), true),
  vorschau = case when jsonb_typeof(k.vorschau) = 'object' then k.vorschau || jsonb_build_object('pe', x.se) else k.vorschau end
from x where k.id = x.id;

notify pgrst, 'reload schema';

-- Probe: keine übernommene Kalkulation mit Stückzahleinheit 100/1000 mehr mit „Preis pro Stk“
select case when count(*) = 0 then 'ok' else 'FEHLT: ' || count(*) || ' Kalkulationen' end as probe
from kalkulationen
where winkalk->'kopf'->>'Stueckzahleinheit' in ('100', '1000') and coalesce(daten->'preis'->>'pe', '') in ('', '1');
