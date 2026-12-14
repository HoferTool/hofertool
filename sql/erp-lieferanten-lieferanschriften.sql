-- Lieferanschriften der Lieferanten und alle Versandbedingungen wie im Gewatec
-- (Patrick 14. Dezember 2026: „du hast die lieferanschiften bei den lieferanten nicht von gewatec
-- übernommen“, „die versnadbedingunegn sind auch nicht alle da“, Bildschirmfoto mit 35 Versandbedingungen).
--
-- Lieferanschriften: Im Gewatec hat ein Lieferant eigene Lieferanschriften (wohin er liefern soll, z. B.
-- Steeltec → Prexa zum Schleifen, → Strausak, → Zurbrügg). Sie stehen in der Ansicht vKundenLieferanschrift
-- (ohne Kundenstamm, Lieferanschrift = 1), dort fehlt aber der Lieferant. Welchem Lieferanten eine Anschrift
-- gehört, sieht man an den Bestellungen: in vBestellung steht sie als BestellAnschrift bei genau einem
-- Lieferanten (geprüft am ganzen Export vom 29. November 2026: jede nur bei einem). Die Zuordnung liegt in
-- gewatec_lieferanschrift_lieferant: einmal aus dem ganzen Export (unten), danach nimmt der stündliche
-- Abgleich neue aus den hochgeladenen Bestellungen dazu (gewatec_lieferanschriften(), aufgerufen von
-- skripte/gewatec-takt.ps1 nach dem Abgleich).
-- Im ERP: daten.anschriften mit typ 'liefer' und gw_anschrift = Gewatec-Nummer. Von Hand im HOFER-ERP
-- angelegte Anschriften (ohne gw_anschrift) bleiben, die Mailadresse einer übernommenen bleibt auch.
-- Anschriften, die nie in einer Bestellung vorkamen, lassen sich keinem Lieferanten zuordnen und fehlen.
--
-- Versandbedingungen: die Gewatec-Tabelle tblVersandbedingung darf der Gewatec-Zugang nicht lesen, darum
-- die 35 aus Patricks Bildschirmfoto mit Kürzel und Beschreibung. Die bisherigen mit Nummern (03, 05 …)
-- bekommen das Gewatec-Kürzel; die vier, die es im Gewatec nicht gibt (04, 08, 10, 23), bleiben.
-- Gespeichert wird in Belegen und Partnern der Text; wo er sich ändert (per TNT), wird er nachgeführt.
-- Neue Kürzel aus Gewatec-Bestellungen kommen im Abgleich dazu (Text = Kürzel, bis jemand ihn ändert).
--
-- Gefahrlos mehrfach ausführbar. Die App läuft auch ohne diese Datei.

create table if not exists public.gewatec_lieferanschrift_lieferant (
  anschrift text primary key,          -- Gewatec-Anschrift der Lieferanschrift
  lieferant_anschrift text not null    -- Gewatec-Anschrift des Lieferanten (→ gewatec_anschrift_lieferant)
);
alter table public.gewatec_lieferanschrift_lieferant enable row level security;
revoke all on public.gewatec_lieferanschrift_lieferant from anon, authenticated;

-- aus dem ganzen Gewatec-Export vom 29. November 2026 (BestellAnschrift → Anschrift des Lieferanten)
insert into public.gewatec_lieferanschrift_lieferant (anschrift, lieferant_anschrift) values
  ('427', '134'), ('437', '436'), ('442', '12'), ('455', '158'), ('529', '136'), ('537', '135'),
  ('543', '190'), ('559', '137'), ('588', '158'), ('625', '167'), ('688', '137'), ('696', '135'),
  ('702', '135'), ('704', '135'), ('705', '137'), ('706', '12'), ('707', '12'), ('712', '158'),
  ('716', '175'), ('718', '12'), ('719', '136'), ('726', '134'), ('745', '139'), ('750', '175'),
  ('790', '137'), ('795', '587'), ('802', '134'), ('838', '135'), ('853', '12'), ('881', '190')
on conflict (anschrift) do nothing;

-- Versandbedingungen: bisherige Nummern → Gewatec-Kürzel
update public.erp_bedingungen b set code = m.kz
from (values ('03', 'LÜ'), ('05', 'WULL'), ('06', 'LIECHT'), ('07', 'WBC'), ('09', 'CDOM'), ('11', 'DHL EXP'),
             ('12', 'FEDEX'), ('13', 'GONDR'), ('14', 'POST'), ('15', 'POSTEXP'), ('16', 'POSTPRIO'), ('17', 'TNT'),
             ('18', 'UPS'), ('19', 'UPS EXP'), ('20', 'UPS EXPS'), ('21', 'POSTURG'), ('22', 'EGGER'), ('24', 'LGI'),
             ('25', 'PLANZER'), ('26', 'Schenker'), ('27', 'Ferag'), ('28', 'SPFUX'), ('29', 'ABG'), ('30', 'DHL')) m(alt, kz)
where b.art = 'versand' and b.code = m.alt
  and not exists (select 1 from public.erp_bedingungen x where x.art = 'versand' and x.code = m.kz);

-- Texte, die sich ändern, in Partnern und Belegen nachführen (gespeichert wird der Text)
update public.erp_partner set daten = daten || jsonb_build_object('versand', 'per TNT economy express')
where daten->>'versand' = 'per TNT';
update public.erp_belege set daten = daten || jsonb_build_object('versand', 'per TNT economy express')
where daten->>'versand' = 'per TNT';

insert into public.erp_bedingungen (art, code, text) values
  ('versand', 'ABG', 'abgeholt'), ('versand', 'ABGKU', 'abgeholt im Auftrag Kunde'),
  ('versand', 'CDOM', 'per Cargo Domicile'), ('versand', 'COBI', 'an Cobianchi AG-3672 Oberdiessbach'),
  ('versand', 'DHL', 'per DHL'), ('versand', 'DHL EXP', 'per DHL Express'),
  ('versand', 'EGGER', 'via E. Egger, St. Gallen'), ('versand', 'EMBRU', 'an: Embru Werke AG - 8630 Rüti ZH'),
  ('versand', 'FEDEX', 'per FedEX'), ('versand', 'Ferag', 'abgeholt per Camion Ferag'),
  ('versand', 'GONDR', 'per Gondrand AG, Basel'), ('versand', 'LGI', 'via LGI Logistics'),
  ('versand', 'LIECHT', 'an Liechti AG, 3172 Niederwangen'), ('versand', 'LÜ', 'Lieferung überbracht'),
  ('versand', 'MICHEL', 'an Adrian Michel AG - 5046 Schmiedrued-Walde'),
  ('versand', 'PLANZER', 'via Planzer Trasporti SA, 6934 Bioggio'), ('versand', 'PODHDP', 'per Post/DHL/DPD'),
  ('versand', 'POST', 'per Post'), ('versand', 'POSTEXP', 'per Post-Express'),
  ('versand', 'POSTPRIO', 'per Post-Priority'), ('versand', 'POSTURG', 'Post Urgent'),
  ('versand', 'RERO', 'an RERO Waldenburg'), ('versand', 'Schenker', 'via Schenker Storen, Schönenwerd'),
  ('versand', 'SCHM', 'an:Härterei Schmid AG-4657 Dulliken'), ('versand', 'SPFUX', 'per SpediFux'),
  ('versand', 'TECHNOLAC', 'an Technolac, Riedmatt 6, 6373 Ennetbürgen'), ('versand', 'TNT', 'per TNT economy express'),
  ('versand', 'Tribo', 'per Cargo Domicile an Tribo Tech AG'), ('versand', 'UPS', 'per UPS'),
  ('versand', 'UPS EXP', 'per UPS Express'), ('versand', 'UPS EXPS', 'per UPS Express Saver'),
  ('versand', 'UPS STAND', 'per UPS Standard'), ('versand', 'USM', 'Lieferung an USM Münsingen'),
  ('versand', 'WBC', 'an WBC Härterei, 8608 Bubikon'), ('versand', 'WULL', 'an Galvano Wullimann, 2545 Selzach')
on conflict (art, code) do update set text = excluded.text;

-- Versandbedingung beim Lieferanten aus der letzten Gewatec-Bestellung, wo noch leer (bisher fehlten
-- USM, COBI, PODHDP, EMBRU, siehe sql/erp-lieferanten-bedingungen.sql)
update public.erp_partner p
set daten = coalesce(p.daten, '{}'::jsonb) || jsonb_build_object('versand', v.txt)
from (select distinct on (b.partner_id) b.partner_id, k.text txt
      from public.erp_belege b
      join public.erp_bedingungen k on k.art = 'versand' and k.code = b.daten->'gewatec'->>'Versandbedingungkuerzel'
      where b.typ = 'bestellung'
      order by b.partner_id, b.datum desc) v
where p.id = v.partner_id and p.art = 'lieferant' and coalesce(p.daten->>'versand', '') = '';

-- Abgleich: neue Zuordnungen, neue Versand-Kürzel, Lieferanschriften der Lieferanten neu aus dem Gewatec
-- Läuft im stündlichen Abgleich mit: gewatec_fa_buchungen() ruft sie am Ende auf (wie gw_bestell_lieferungen),
-- darum braucht skripte/gewatec-takt.ps1 keine Änderung.
create or replace function public.gw_lieferanschriften() returns jsonb
language plpgsql security definer set search_path = public as $$
declare n_zu int; n_vs int; n_p int;
begin

  insert into gewatec_lieferanschrift_lieferant (anschrift, lieferant_anschrift)
    select distinct on (daten->>'BestellAnschrift') daten->>'BestellAnschrift', daten->>'Anschrift'
    from gewatec_roh
    where quelle = 'vBestellung' and coalesce(daten->>'BestellAnschrift', '') <> '' and coalesce(daten->>'Anschrift', '') <> ''
    order by daten->>'BestellAnschrift', gw_d(daten->>'Bestelldatum') desc nulls last
  on conflict (anschrift) do nothing;
  get diagnostics n_zu = row_count;

  -- Versand-Kürzel, die es im HOFER-ERP noch nicht gibt (der Text steht im Gewatec nicht lesbar)
  insert into erp_bedingungen (art, code, text)
    select distinct 'versand', trim(daten->>'Versandbedingungkuerzel'), trim(daten->>'Versandbedingungkuerzel')
    from gewatec_roh where quelle = 'vBestellung' and coalesce(trim(daten->>'Versandbedingungkuerzel'), '') <> ''
  on conflict (art, code) do nothing;
  get diagnostics n_vs = row_count;

  with an as (
    select distinct on (r.daten->>'Anschrift') r.daten->>'Anschrift' an, m.lieferant gid,
      jsonb_build_object('typ', 'liefer', 'gw_anschrift', r.daten->>'Anschrift',
        'werk', trim(coalesce(r.daten->>'Werksbezeichnung', '')),
        'name', trim(coalesce(r.daten->>'Name1', '')), 'zusatz', trim(coalesce(r.daten->>'Name2', '')),
        'name3', trim(coalesce(r.daten->>'Name3', '')), 'strasse', trim(coalesce(r.daten->>'Strasse', '')),
        'plz', trim(coalesce(r.daten->>'Haus_PLZ', '')), 'ort', trim(coalesce(r.daten->>'Ort', '')),
        'land', case upper(trim(coalesce(r.daten->>'Land', '')))
          when 'SCHWEIZ' then 'CH' when 'DEUTSCHLAND' then 'D' when 'FRANKREICH' then 'F' when 'OESTERREICH' then 'A'
          when 'ITALIEN' then 'I' when 'GROSSBRITANNIEN' then 'GB' when 'VEREINIGTE STAATEN VON AMERIKA' then 'USA'
          when '' then 'CH' else upper(trim(r.daten->>'Land')) end) a
    from gewatec_roh r
    join gewatec_lieferanschrift_lieferant z on z.anschrift = r.daten->>'Anschrift'
    join gewatec_anschrift_lieferant m on m.anschrift = z.lieferant_anschrift
    where r.quelle in ('vKundenLieferanschrift', 'vKundenRechnungsanschrift') and coalesce(r.daten->>'Kundenstamm', '') = ''
    order by r.daten->>'Anschrift', r.quelle
  ), neu as (
    select p.id,
      -- von Hand angelegte und Rechnungsanschriften bleiben, die aus dem Gewatec kommen neu
      coalesce((select jsonb_agg(o order by i) from jsonb_array_elements(coalesce(p.daten->'anschriften', '[]'::jsonb))
                with ordinality x(o, i) where not (o ? 'gw_anschrift')), '[]'::jsonb)
      || coalesce((select jsonb_agg(a.a || jsonb_build_object('mail', coalesce((select o->>'mail' from jsonb_array_elements(coalesce(p.daten->'anschriften', '[]'::jsonb)) o
                      where o->>'gw_anschrift' = a.an limit 1), '')) order by a.an::int)
                   from an a where a.gid = p.daten->>'gewatec_id'), '[]'::jsonb) anschriften
    from erp_partner p
    where p.art = 'lieferant' and coalesce(p.daten->>'gewatec_id', '') <> ''
  )
  update erp_partner p set daten = p.daten || jsonb_build_object('anschriften', n.anschriften), geaendert_am = now()
  from neu n
  where n.id = p.id and coalesce(p.daten->'anschriften', '[]'::jsonb) is distinct from n.anschriften;
  get diagnostics n_p = row_count;

  return jsonb_build_object('zuordnungen_neu', n_zu, 'versand_neu', n_vs, 'lieferanten_geaendert', n_p);
end $$;
revoke all on function public.gw_lieferanschriften() from public, anon, authenticated;

-- gewatec_fa_buchungen() wie in sql/gewatec-fa-buchungen.sql, am Ende zusätzlich gw_lieferanschriften()
create or replace function public.gewatec_fa_buchungen() returns jsonb
language plpgsql security definer set search_path = public as $function$
declare erg jsonb;
begin
  if not (select gw_darf()) then raise exception 'keine Berechtigung'; end if;
  erg := gw_fa_buchungen_rechnen();
  if exists (select 1 from pg_proc where proname = 'gw_bestand_fa_charge') then
    erg := erg || gw_bestand_fa_charge();
  end if;
  if exists (select 1 from pg_proc where proname = 'gw_bestell_lieferungen') then
    erg := erg || gw_bestell_lieferungen();
  end if;
  if exists (select 1 from pg_proc where proname = 'gw_lieferanschriften') then
    erg := erg || gw_lieferanschriften();
  end if;
  return erg;
end $function$;

-- gleich einmal laufen lassen
select public.gw_lieferanschriften() as ergebnis;

notify pgrst, 'reload schema';

-- Probe: Steeltec hat die Lieferanschrift Prexa (442), alle 35 Versandbedingungen sind da
select case when exists (select 1 from erp_partner where art = 'lieferant' and nr = '20384'
    and daten->'anschriften' @> '[{"typ": "liefer", "gw_anschrift": "442"}]')
  and (select count(*) from erp_bedingungen where art = 'versand' and code in ('ABG','ABGKU','CDOM','COBI','DHL','DHL EXP','EGGER',
    'EMBRU','FEDEX','Ferag','GONDR','LGI','LIECHT','LÜ','MICHEL','PLANZER','PODHDP','POST','POSTEXP','POSTPRIO','POSTURG','RERO',
    'Schenker','SCHM','SPFUX','TECHNOLAC','TNT','Tribo','UPS','UPS EXP','UPS EXPS','UPS STAND','USM','WBC','WULL')) = 35
  then 'ok' else 'FEHLT' end as probe;
