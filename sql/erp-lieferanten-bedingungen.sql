-- Liefer- und Versandbedingung im Lieferantenstamm (Patrick 11. Dezember 2026: „die Versandbedingungen und
-- Lieferbedingungen ziehst du aktuell noch nicht aus dem Lieferantenstamm oder du hast sie aus gewatec nicht
-- übernommen“). Gebraucht von der Maske „ZA extern anlegen“ und dem Druck der Bestellung.
--
-- Warum leer: der Gewatec-Abgleich hat die Lieferanten ohne Bedingungen angelegt. Im Gewatec-Lieferantenstamm
-- (Export vom 29. November 2026) steht nur bei 10 Lieferanten eine Lieferbedingung (als Nummer), eine
-- Versandbedingung gibt es dort gar nicht. Darum zusätzlich aus der letzten Gewatec-Bestellung beim Lieferanten.
-- Diese Datei
--   1. trägt die Liste der Versandbedingungen ein (gleich wie erp-versandbedingungen.sql, war live noch nicht drin),
--   2. setzt beim Lieferanten die Lieferbedingung aus dem Gewatec-Lieferantenstamm, sonst aus der letzten
--      Gewatec-Bestellung (Zuordnung über gewatec_bedingung),
--   3. setzt die Versandbedingung (Text) aus der letzten Gewatec-Bestellung, soweit das Gewatec-Kürzel
--      einem bekannten Text entspricht (USM, COBI, PODHDP, EMBRU sind unbekannt und bleiben leer).
-- Was beim Lieferanten schon steht, bleibt. Gefahrlos mehrfach ausführbar.

alter table public.erp_bedingungen drop constraint if exists erp_bedingungen_art_check;
alter table public.erp_bedingungen add constraint erp_bedingungen_art_check
  check (art in ('liefer', 'zahlung', 'versand'));

-- seit sql/erp-lieferanten-lieferanschriften.sql (14.12.2026) tragen sie die Gewatec-Kürzel: dann nichts mehr eintragen
insert into public.erp_bedingungen (art, code, text) select * from (values
  ('versand', '03', 'Lieferung überbracht'), ('versand', '04', 'an Blumenhaus, Kyburg'),
  ('versand', '05', 'an Galvano Wullimann, 2545 Selzach'), ('versand', '06', 'an Liechti AG, 3172 Niederwangen'),
  ('versand', '07', 'an WBC Härterei, 8608 Bubikon'), ('versand', '08', 'Lieferung abgeholt'),
  ('versand', '09', 'per Cargo Domicile'), ('versand', '10', 'Per DHL (Kunden Account)'),
  ('versand', '11', 'per DHL Express'), ('versand', '12', 'per FedEX'),
  ('versand', '13', 'per Gondrand AG, Basel'), ('versand', '14', 'per Post'),
  ('versand', '15', 'per Post-Express'), ('versand', '16', 'per Post-Priority'),
  ('versand', '17', 'per TNT'), ('versand', '18', 'per UPS'),
  ('versand', '19', 'per UPS Express'), ('versand', '20', 'per UPS Express Saver'),
  ('versand', '21', 'Post Urgent'), ('versand', '22', 'via E. Egger, St. Gallen'),
  ('versand', '23', 'via Hasler Transporte'), ('versand', '24', 'via LGI Logistics'),
  ('versand', '25', 'via Planzer Trasporti SA, 6934 Bioggio'), ('versand', '26', 'via Schenker Storen, Schönenwerd'),
  ('versand', '27', 'abgeholt per Camion Ferag'), ('versand', '28', 'per SpediFux'),
  ('versand', '29', 'abgeholt'), ('versand', '30', 'per DHL')
) v(art, code, text)
where not exists (select 1 from public.erp_bedingungen b where b.art = 'versand' and b.code = 'LÜ')
on conflict (art, code) do update set text = excluded.text;

-- 2a. Lieferbedingung aus dem Gewatec-Lieferantenstamm (Lieferanten-Code → Gewatec-Nummer)
update public.erp_partner p
set daten = coalesce(p.daten, '{}'::jsonb) || jsonb_build_object('liefer', public.gw_bedingung('liefer', s.gid))
from (values ('20302', '3'), ('20881', '3'), ('20884', '3'), ('20020', '3'), ('20918', '3'), ('20920', '4'),
             ('20132', '3'), ('20921', '6'), ('20924', '4'), ('21805', '3')) as s(nr, gid)
where p.art = 'lieferant' and p.nr = s.nr and coalesce(p.daten->>'liefer', '') = ''
  and public.gw_bedingung('liefer', s.gid) is not null;

-- 2b. sonst aus der letzten Gewatec-Bestellung beim Lieferanten
update public.erp_partner p
set daten = coalesce(p.daten, '{}'::jsonb) || jsonb_build_object('liefer', l.bed)
from (select distinct on (b.partner_id) b.partner_id, public.gw_bedingung('liefer', b.daten->'gewatec'->>'Lieferbedingung') as bed
      from public.erp_belege b
      where b.typ = 'bestellung' and b.daten->'gewatec' ? 'Lieferbedingung'
        and public.gw_bedingung('liefer', b.daten->'gewatec'->>'Lieferbedingung') is not null
      order by b.partner_id, b.datum desc) l
where p.id = l.partner_id and p.art = 'lieferant' and coalesce(p.daten->>'liefer', '') = '';

-- 3. Versandbedingung aus der letzten Gewatec-Bestellung (Gewatec-Kürzel → Text)
update public.erp_partner p
set daten = coalesce(p.daten, '{}'::jsonb) || jsonb_build_object('versand', v.txt)
from (select distinct on (b.partner_id) b.partner_id, k.txt
      from public.erp_belege b
      join (values ('ABG', 'abgeholt'), ('LÜ', 'Lieferung überbracht'), ('SPFUX', 'per SpediFux'), ('POST', 'per Post'),
                   ('WULL', 'an Galvano Wullimann, 2545 Selzach'), ('CDOM', 'per Cargo Domicile'),
                   ('EGGER', 'via E. Egger, St. Gallen')) as k(kz, txt)
        on k.kz = b.daten->'gewatec'->>'Versandbedingungkuerzel'
      where b.typ = 'bestellung'
      order by b.partner_id, b.datum desc) v
where p.id = v.partner_id and p.art = 'lieferant' and coalesce(p.daten->>'versand', '') = '';

notify pgrst, 'reload schema';

select case when (select count(*) from public.erp_bedingungen where art = 'versand') >= 28
  and (select count(*) from public.erp_partner where art = 'lieferant' and coalesce(daten->>'liefer', '') <> '') > 0
  then 'ok' else 'FEHLT' end as probe;
