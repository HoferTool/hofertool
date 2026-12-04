-- Vargus-Gewindeplatten: Sorte (Beschichtung) wieder an die Artikelnummer haengen.
-- Beim Anlegen am 29.10.2026 wurde die Sorte (VM7, VTX, VK2) weggelassen,
-- z. B. "2ER 0.5 ISO" statt "2ER 0.5 ISO VM7". Sorten aus der Werkzeugliste
-- der Einrichtblaetter. 2ER 0.5 ISO gibt es in VM7 und VTX: der bestehende
-- Artikel wird VM7 (Bestellungen bleiben dort), VTX kommt neu dazu.
-- Gefahrlos mehrfach ausfuehrbar: was schon eine Sorte hat, bleibt.
begin;

create temp table vargus_sorte (alt text, sorte text) on commit drop;
insert into vargus_sorte values
  ('2ER 0.40 ISO','VK2'), ('2ER 0.45 ISO','VM7'), ('2ER 0.5 ISO','VM7'),
  ('2ER 0.7 ISO','VM7'),  ('2ER 0.75 ISO','VTX'), ('2ER 0.8 ISO','VM7'),
  ('2ER 1.0 ISO','VM7'),  ('2ER 1.25 ISO','VTX'), ('3ER 0.5 ISO','VM7'),
  ('3ER 0.75 ISO','VM7'), ('3ER 1.0 ISO','VM7'),  ('3ER 1.25 ISO','VM7'),
  ('3ER 1.5 ISO','VM7'),  ('3ER 14 W','VM7'),     ('16ER 1.0 ISO','VM7');

-- Zuerst die zweite Sorte von 2ER 0.5 ISO als Kopie anlegen (solange der alte Name noch da ist)
insert into articles (article_number, name, description, unit, min_stock, supplier_id, is_active, spezial)
select '2ER 0.5 ISO VTX', a.name, 'Wendeplatte P 0.50, Sorte VTX', a.unit, 0, a.supplier_id, true, a.spezial
from articles a join suppliers s on s.id = a.supplier_id
where s.name ilike '%vargus%' and a.article_number in ('2ER 0.5 ISO', '2ER 0.5 ISO VM7')
  and not exists (select 1 from articles x where x.article_number = '2ER 0.5 ISO VTX')
limit 1;

-- Sorte anhaengen, Beschreibung ergaenzen
update articles a
set article_number = v.alt || ' ' || v.sorte,
    description = coalesce(nullif(a.description, ''), 'Wendeplatte') || ', Sorte ' || v.sorte,
    updated_at = now()
from vargus_sorte v, suppliers s
where s.id = a.supplier_id and s.name ilike '%vargus%' and a.article_number = v.alt;

notify pgrst, 'reload schema';

-- Probe
select case when count(*) filter (where a.article_number ~ ' (VM7|VTX|VK2)$') >= 16
             and count(*) filter (where a.article_number ~ '^(2|3|16)ER .*(ISO|W)$') = 0
            then 'ok' else 'FEHLT' end as probe,
       string_agg(a.article_number, ' | ' order by a.article_number) as vargus_platten
from articles a join suppliers s on s.id = a.supplier_id
where s.name ilike '%vargus%' and a.article_number ~ '^(2|3|16)ER';

commit;
