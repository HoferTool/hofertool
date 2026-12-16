-- Gewatec-Abgleich: Lagerplatz der Fertigteile aus der Bestands-Bemerkung, nie mehr „Allgemein“
-- (Patrick 16. Dezember 2026: „warum Lagerplatz Allgemein ?????“, Gewatec zeigt bei 10000-0355 „A-G 11“).
--
-- Bisher suchte der Abgleich den Platz der Bemerkung nur unter den schon vorhandenen Plätzen; gab es ihn
-- noch nicht, landete der Bestand auf „FL Allgemein“. Neu:
--   1. fehlt der Platz, wird er angelegt (Lagerart + Bemerkung),
--   2. ohne Bemerkung kommt der Bestand auf die Lagerart ohne Platz (wie Einlagern ohne Lagerplatz, 1.1265.0),
--   3. was schon auf „Allgemein“ liegt, wird auf den richtigen Platz bzw. „ohne Platz“ verschoben.
-- Gefahrlos mehrfach ausführbar.

-- Lagerarten ohne Platz
insert into public.erp_lager (lagerart, platz) values ('FL', ''), ('HFL', ''), ('SPL', '')
on conflict (lagerart, platz) do nothing;

-- 1. + 2. Abgleich-Funktion anpassen (nur die Stelle der Platzwahl, der Rest bleibt wie er ist)
do $$
declare
  def text := pg_get_functiondef('public.gewatec_abgleich()'::regprocedure);
  alt_fb text := 'order by (l.platz in (''Allgemein'', t_ld.kuerzel)) desc, l.platz limit 1) where lager_id is null;';
  neu_fb text := 'order by (l.platz in ('''', t_ld.kuerzel)) desc, l.platz limit 1) where lager_id is null;';
  vor text := '    update t_ld set lager_id = (select l.id from erp_lager l where l.lagerart = case t_ld.kuerzel when ''HFL'' then ''HFL'' when ''Sperrlager'' then ''SPL''';
  neu_platz text := '    -- Platz aus der Bemerkung anlegen, wenn es ihn noch nicht gibt (seit 16. Dezember 2026)
    insert into erp_lager (lagerart, platz)
      select distinct case kuerzel when ''HFL'' then ''HFL'' when ''Sperrlager'' then ''SPL'' else ''FL'' end, bemerkung from t_ld
      where lager_id is null and kuerzel in (''FL'', ''HFL'', ''Reserviert'', ''Sperrlager'') and bemerkung is not null
    on conflict (lagerart, platz) do nothing;
    update t_ld set lager_id = (select l.id from erp_lager l where l.lagerart = case t_ld.kuerzel when ''HFL'' then ''HFL''
        when ''Sperrlager'' then ''SPL'' else ''FL'' end and l.platz = t_ld.bemerkung limit 1)
      where lager_id is null and kuerzel in (''FL'', ''HFL'', ''Reserviert'', ''Sperrlager'') and bemerkung is not null;
';
begin
  if position('Platz aus der Bemerkung anlegen' in def) = 0 then
    if position(vor in def) = 0 or position(alt_fb in def) = 0 then
      raise exception 'gewatec_abgleich: Stelle für die Platzwahl nicht gefunden';
    end if;
    def := replace(def, vor, neu_platz || vor);
    def := replace(def, alt_fb, neu_fb);
    execute def;
  end if;
end $$;

-- 3. Bestand auf „Allgemein“ verschieben: Platz aus der Bemerkung im Gewatec, sonst ohne Platz
do $$
declare r record; ziel uuid;
begin
  for r in
    select b.artikel_id, l.id lager_id, l.lagerart,
      (select s.bemerkung from gewatec_lager_stand s join erp_artikel a on a.daten->>'gewatec_id' = s.gw_artikel
        where a.id = b.artikel_id and s.lager_id = l.id and s.bemerkung is not null limit 1) bemerkung
    from erp_bewegungen b join erp_lager l on l.id = b.lager_id
    where l.platz = 'Allgemein' and l.lagerart in ('FL', 'HFL', 'SPL')
    group by b.artikel_id, l.id, l.lagerart
  loop
    insert into erp_lager (lagerart, platz) values (r.lagerart, coalesce(r.bemerkung, '')) on conflict (lagerart, platz) do nothing;
    select id into ziel from erp_lager where lagerart = r.lagerart and platz = coalesce(r.bemerkung, '');
    update erp_bewegungen set lager_id = ziel where artikel_id = r.artikel_id and lager_id = r.lager_id;
    update gewatec_lager_stand s set lager_id = ziel from erp_artikel a
      where a.id = r.artikel_id and a.daten->>'gewatec_id' = s.gw_artikel and s.lager_id = r.lager_id;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- Probe
select case when position('Platz aus der Bemerkung anlegen' in pg_get_functiondef('public.gewatec_abgleich()'::regprocedure)) > 0
  and not exists (select 1 from erp_bewegungen b join erp_lager l on l.id = b.lager_id where l.platz = 'Allgemein' and l.lagerart in ('FL', 'HFL', 'SPL'))
  then 'ok' else 'FEHLT' end as probe;
