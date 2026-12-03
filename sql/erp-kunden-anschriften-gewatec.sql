-- Adresse, Lieferanschriften und Rechnungsanschriften der Kunden im HOFER-ERP genau wie im Gewatec
-- (Patrick 3. Dezember 2026: „das muss alles wie im gewatec korrekt übereinstimmen“, Beispiel 10825
-- FAULHABER Minimotor Grenchen).
--
-- Im Gewatec hat jeder Kunde
--   - eine Adresse (Reiter „Adresse“) = Anschrift mit korrespondenzanschrift = 1,
--   - Lieferanschriften (Lieferanschrift = 1) und Rechnungsanschriften (Rechnungsanschrift = 1).
-- sql/erp-kunden-stamm-gewatec.sql und sql/erp-kunden-adresse-gewatec.sql hatten als Adresse
-- fälschlich oft die Rechnungsanschrift genommen (die Merker stehen auf „0“, nicht leer), z.B.
-- 10825 Croglio statt Grenchen. Diese Datei setzt alles neu und genau so, wie es im Gewatec steht
-- (auch wo im Gewatec die Strasse in Name 2 steht).
--
-- Adresse: Name 1, Name 2, Name 3, Strasse, PLZ, Ort, Land.
-- Liefer- und Rechnungsanschriften: ersetzt durch die aus dem Gewatec (Werksbezeichnung, Name 1,
-- Name 2 als Zusatz, Name 3, Strasse, PLZ, Ort, Land); die Mailadresse einer ERP-Anschrift bleibt,
-- wenn es eine gleiche Art an gleicher Stelle gab.
-- Alte Werte einmal in daten.vor_anschriften_gewatec. Gefahrlos mehrfach ausführbar.

begin;

create temp table t_an on commit drop as
  select distinct on (r.daten->>'Anschrift', art) r.daten->>'Kundenstamm' ks, (r.daten->>'Anschrift')::int an, art,
    jsonb_build_object(
      'werk', trim(coalesce(r.daten->>'Werksbezeichnung', '')),
      'name', trim(coalesce(r.daten->>'Name1', '')), 'name2', trim(coalesce(r.daten->>'Name2', '')),
      'name3', trim(coalesce(r.daten->>'Name3', '')), 'strasse', trim(coalesce(r.daten->>'Strasse', '')),
      'plz', trim(coalesce(r.daten->>'Haus_PLZ', '')), 'ort', trim(coalesce(r.daten->>'Ort', '')),
      'land', case upper(trim(coalesce(r.daten->>'Land', '')))
        when 'SCHWEIZ' then 'CH' when 'DEUTSCHLAND' then 'D' when 'FRANKREICH' then 'F' when 'OESTERREICH' then 'A'
        when 'VEREINIGTE STAATEN VON AMERIKA' then 'USA' when 'THAILAND' then 'T' when 'UNGARN' then 'H'
        when 'TSCHECHEI' then 'CZ' when 'HONGKONG' then 'HK' when 'SCHWEDEN' then 'S' when 'NIEDERLANDE' then 'NL'
        when 'ITALIEN' then 'I' when 'POLEN' then 'PL' when 'GROSSBRITANNIEN' then 'GB' when 'RUMAENIEN' then 'RO'
        else '' end) a
  from gewatec_roh r
  cross join lateral (values
    (case when r.daten->>'korrespondenzanschrift' = '1' then 'haupt' end),
    (case when r.daten->>'Lieferanschrift' = '1' then 'liefer' end),
    (case when r.daten->>'Rechnungsanschrift' = '1' then 'rechnung' end)) v(art)
  where r.quelle in ('vKundenRechnungsanschrift', 'vKundenLieferanschrift') and v.art is not null
  order by r.daten->>'Anschrift', art, r.quelle;

create temp table t_neu on commit drop as
  select p.id,
    (select h.a from t_an h where h.ks = p.daten->>'gewatec_id' and h.art = 'haupt' order by h.an limit 1) haupt,
    coalesce((select jsonb_agg(x.e order by x.art, x.an) from (
      select t.art, t.an,
        jsonb_build_object('typ', t.art, 'werk', t.a->>'werk', 'name', t.a->>'name', 'zusatz', t.a->>'name2', 'name3', t.a->>'name3',
          'strasse', t.a->>'strasse', 'plz', t.a->>'plz', 'ort', t.a->>'ort',
          'land', coalesce(nullif(t.a->>'land', ''), p.daten->'adresse'->>'land', 'CH'),
          -- Mail der ERP-Anschrift gleicher Art an gleicher Stelle behalten (im Gewatec nicht in der Ansicht)
          'mail', coalesce((select o->>'mail' from jsonb_array_elements(coalesce(p.daten->'vor_anschriften_gewatec'->'anschriften', p.daten->'anschriften', '[]'::jsonb))
                    with ordinality o(o, i) where o->>'typ' = t.art
                    order by abs(i - row_number() over (partition by t.art order by t.an)) limit 1), '')) e
      from t_an t where t.ks = p.daten->>'gewatec_id' and t.art in ('liefer', 'rechnung')) x), '[]'::jsonb) anschriften
  from erp_partner p
  where p.art = 'kunde' and p.daten ? 'gewatec';

-- Liste der Kunden, deren Adresse sich ändert
select p.nr, p.name,
  concat_ws(' | ', p.daten->'adresse'->>'name1', p.daten->'adresse'->>'name2', p.daten->'adresse'->>'strasse', p.daten->'adresse'->>'plz', p.daten->'adresse'->>'ort') as erp,
  concat_ws(' | ', n.haupt->>'name', n.haupt->>'name2', n.haupt->>'strasse', n.haupt->>'plz', n.haupt->>'ort') as gewatec
from erp_partner p join t_neu n on n.id = p.id
where n.haupt is not null and (
  coalesce(p.daten->'adresse'->>'name1', '') <> n.haupt->>'name' or coalesce(p.daten->'adresse'->>'name2', '') <> n.haupt->>'name2'
  or coalesce(p.daten->'adresse'->>'strasse', '') <> n.haupt->>'strasse' or coalesce(p.daten->'adresse'->>'plz', '') <> n.haupt->>'plz'
  or coalesce(p.daten->'adresse'->>'ort', '') <> n.haupt->>'ort')
order by p.nr;

update erp_partner p set
  daten = jsonb_set(jsonb_set(
      case when p.daten ? 'vor_anschriften_gewatec' then p.daten
        else p.daten || jsonb_build_object('vor_anschriften_gewatec',
          jsonb_build_object('adresse', p.daten->'adresse', 'anschriften', coalesce(p.daten->'anschriften', '[]'::jsonb))) end,
      '{adresse}', coalesce(p.daten->'adresse', '{}'::jsonb) || case when n.haupt is null then '{}'::jsonb else
        jsonb_build_object('name1', n.haupt->>'name', 'name2', n.haupt->>'name2', 'name3', n.haupt->>'name3',
          'strasse', n.haupt->>'strasse', 'plz', n.haupt->>'plz', 'ort', n.haupt->>'ort')
        || case when n.haupt->>'land' <> '' then jsonb_build_object('land', n.haupt->>'land') else '{}'::jsonb end end),
    '{anschriften}', n.anschriften),
  geaendert_am = now()
from t_neu n
where n.id = p.id and (n.haupt is not null or jsonb_array_length(n.anschriften) > 0);

commit;

notify pgrst, 'reload schema';

-- Probe: 10825 hat die Adresse Grenchen wie im Gewatec und die Rechnungsanschrift Croglio
select case when exists (select 1 from erp_partner where nr = '10825' and daten->'adresse'->>'ort' = 'Grenchen'
  and daten->'adresse'->>'name2' = 'Lengnaustrasse 13'
  and daten->'anschriften' @> '[{"typ": "rechnung", "ort": "Croglio"}]' and daten->'anschriften' @> '[{"typ": "liefer", "strasse": "Lengnaustrasse 13"}]')
  then 'ok' else 'FEHLT' end as probe;
