-- Hausanschrift der Kunden im HOFER-ERP wie im Gewatec (Patrick 3. Dezember 2026, Ferag Polska 10878:
-- „strasse und plz? gibt es noch andere mit diesem problem?“). Bei der ersten Übernahme sind bei
-- manchen Kunden die Felder verrutscht (z.B. „44-240 Zory“ in Name 2, „Rybnicka 129“ im Ort,
-- Strasse und PLZ leer).
--
-- Setzt Name 1, Name 2, Strasse, PLZ und Ort aus der Gewatec-Hauptanschrift (wie
-- sql/erp-kunden-stamm-gewatec.sql). Das Land bleibt (im ERP als Kürzel).
-- Die alten Werte bleiben in daten.vor_adresse_gewatec (einmal, beim ersten Lauf).
-- Zuerst eine Liste der Kunden, die sich ändern. Gefahrlos mehrfach ausführbar.

begin;

create temp table t_haupt on commit drop as
  select distinct on (r.daten->>'Kundenstamm') r.daten->>'Kundenstamm' ks,
    jsonb_build_object('name1', trim(coalesce(r.daten->>'Name1', '')), 'name2', trim(coalesce(r.daten->>'Name2', '')),
      'strasse', trim(coalesce(r.daten->>'Strasse', '')), 'plz', trim(coalesce(r.daten->>'Haus_PLZ', '')),
      'ort', trim(coalesce(r.daten->>'Ort', ''))) a
  from gewatec_roh r
  where r.quelle = 'vKundenRechnungsanschrift'
  order by r.daten->>'Kundenstamm',
    (coalesce(r.daten->>'Lieferanschrift', '') = '' and coalesce(r.daten->>'Rechnungsanschrift', '') = '') desc,
    (r.daten->>'Rechnungsanschrift' = '1') desc, (r.daten->>'Anschrift')::int;

-- Liste: welche Kunden haben eine andere Strasse, PLZ oder einen anderen Ort als im Gewatec
select p.nr, p.name,
  concat_ws(' | ', p.daten->'adresse'->>'strasse', p.daten->'adresse'->>'plz', p.daten->'adresse'->>'ort') as erp,
  concat_ws(' | ', h.a->>'strasse', h.a->>'plz', h.a->>'ort') as gewatec
from erp_partner p join t_haupt h on h.ks = p.daten->>'gewatec_id'
where p.art = 'kunde' and p.daten ? 'gewatec'
  and (coalesce(p.daten->'adresse'->>'strasse', '') <> h.a->>'strasse' or coalesce(p.daten->'adresse'->>'plz', '') <> h.a->>'plz'
    or coalesce(p.daten->'adresse'->>'ort', '') <> h.a->>'ort')
order by p.nr;

update erp_partner p set
  daten = jsonb_set(
    case when p.daten ? 'vor_adresse_gewatec' then p.daten
      else p.daten || jsonb_build_object('vor_adresse_gewatec', coalesce(p.daten->'adresse', '{}'::jsonb)) end,
    '{adresse}', coalesce(p.daten->'adresse', '{}'::jsonb) || h.a),
  geaendert_am = now()
from t_haupt h
where h.ks = p.daten->>'gewatec_id' and p.art = 'kunde' and p.daten ? 'gewatec'
  and (coalesce(p.daten->'adresse', '{}'::jsonb) || h.a) is distinct from p.daten->'adresse';

commit;

notify pgrst, 'reload schema';

-- Probe: Ferag Polska hat Strasse, PLZ und Ort wie im Gewatec
select case when exists (select 1 from erp_partner where nr = '10878' and daten->'adresse'->>'plz' = '44-240'
  and daten->'adresse'->>'ort' = 'Zory' and daten->'adresse'->>'strasse' = 'Rybnicka 129') then 'ok' else 'FEHLT' end as probe;
