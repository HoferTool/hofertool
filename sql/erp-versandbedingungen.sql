-- Versandbedingungen als Auswahlliste im HOFER-ERP (Patrick 9. Dezember 2026: „du hast die Liste der
-- Versandbedingungen noch nicht aus dem Gewatec geholt“).
--
-- Die Gewatec-Tabelle tblVersandbedingung darf der Gewatec-Zugang nicht lesen. Dieselben Texte stehen
-- in der WinKalk-Tabelle tblTEXTVERSAND (die Texte bei den Kunden stimmen genau damit überein).
-- Diese Datei
--   1. erlaubt in erp_bedingungen die Art 'versand',
--   2. trägt die 28 Texte ein (Kürzel = Nummer aus WinKalk); schon vorhandene bleiben, Text wird nachgeführt.
-- Auf Belegen und Kunden steht die Versandbedingung weiterhin als Text (daten.versand).
-- Gefahrlos mehrfach ausführbar. Die App läuft auch ohne diese Datei (dann freies Textfeld).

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

notify pgrst, 'reload schema';

select case when (select count(*) from public.erp_bedingungen where art = 'versand') >= 28 then 'ok' else 'FEHLT' end as probe;
