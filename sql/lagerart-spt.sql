-- Lagerart SPT (Patrick 17. Dezember 2026: „de lagerart gibt es im hofer erp nicht. lege eine lagerart,
-- aber Bezeichnung SPT an und verschiebe das dorthin. Lager platz muss folgend sein Pal.3/ Spez.Material“).
--
-- Was es macht:
-- 1. Legt den Platz „SPT · Pal.3/ Spez.Material“ an.
-- 2. Der Gewatec-Abgleich bucht Hofer + Co Artikel vom Gewatec-Lagerort STR (Strausak) künftig auf die
--    Lagerart SPT, Platz aus der Bemerkung; vorher landeten sie als Rohmaterial (RM · STR).
--    Rohmaterial auf STR bleibt RM · STR.
-- 3. Legt die Buchungen von 10332-0259 auf RM · STR (239 Stk, Charge 2026008599, Index C; alle vom
--    Gewatec-Abgleich) auf den neuen Platz und merkt ihn beim Gewatec-Stand, damit spätere Änderungen
--    dort ankommen.
-- Mehrfach ausführbar: jeder Schritt prüft, ob er schon gemacht ist.

insert into erp_lager (lagerart, platz) values ('SPT', 'Pal.3/ Spez.Material') on conflict (lagerart, platz) do nothing;

do $$
declare
  def text := pg_get_functiondef('public.gewatec_abgleich()'::regprocedure);
  anker text := 'where coalesce(n.rest, 0) <> coalesce(s.rest, 0) or s.lb is null;';
  neu text := anker || '
    -- STR (Strausak) bei Hofer + Co Artikeln = Lagerart SPT, Platz aus der Bemerkung (Patrick 17. Dezember 2026)
    insert into erp_lager (lagerart, platz)
      select distinct ''SPT'', coalesce(t.bemerkung, '''') from t_ld t
      where t.lager_id is null and t.kuerzel = ''STR''
        and exists (select 1 from erp_artikel a where a.daten->>''gewatec_id'' = t.gw_artikel and a.art = ''hofer'')
    on conflict (lagerart, platz) do nothing;
    update t_ld set lager_id = (select l.id from erp_lager l where l.lagerart = ''SPT'' and l.platz = coalesce(t_ld.bemerkung, '''') limit 1)
      where lager_id is null and kuerzel = ''STR''
        and exists (select 1 from erp_artikel a where a.daten->>''gewatec_id'' = t_ld.gw_artikel and a.art = ''hofer'');';
begin
  if position('''SPT''' in def) > 0 then return; end if;
  if position(anker in def) = 0 then raise exception 'Stelle in gewatec_abgleich nicht gefunden'; end if;
  execute replace(def, anker, neu);
end $$;

do $$
declare
  v_alt uuid; v_neu uuid; v_art uuid;
begin
  select id into v_alt from erp_lager where lagerart = 'RM' and platz = 'STR';
  select id into v_neu from erp_lager where lagerart = 'SPT' and platz = 'Pal.3/ Spez.Material';
  select id into v_art from erp_artikel where nr = '10332-0259' and art = 'hofer';
  if v_alt is null or v_neu is null or v_art is null then return; end if;
  -- Die Buchungen auf RM · STR stammen alle vom Gewatec-Abgleich (falsche Zuordnung). Sie werden auf
  -- den neuen Platz gelegt statt umgebucht, damit die FA-Chargen-Zuordnung (gw_bestand_fa_charge)
  -- Bestand und Gewatec-Buchungen am selben Platz sieht.
  update erp_bewegungen set lager_id = v_neu
    where artikel_id = v_art and lager_id = v_alt;
  update gewatec_lager_stand set lager_id = v_neu
    where lb = '6601' and kuerzel = 'STR' and lager_id is distinct from v_neu;
end $$;

notify pgrst, 'reload schema';

-- Probe
select case when position('''SPT''' in pg_get_functiondef('public.gewatec_abgleich()'::regprocedure)) > 0
  and (select coalesce(sum(b.menge), 0) from erp_bewegungen b join erp_lager l on l.id = b.lager_id
       join erp_artikel a on a.id = b.artikel_id where a.nr = '10332-0259' and l.lagerart = 'RM') = 0
  then 'ok' else 'FEHLT' end as probe;
