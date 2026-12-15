-- =================================================================
--  REKLAMATIONEN AUS DEM GEWATEC (1.1247.0)
--
--  Wunsch Patrick 15. Dezember 2026: „die daten aus dem reklamations-
--  management von gewatec ins hofer erp übernehmen. sie können alle als
--  abgeschlossen übernommen werden.“ Einen Export gibt es nicht, und die
--  Reklamationstabellen des Gewatec sind über ODBC nicht lesbar. Lesbar
--  sind nur die angehängten Dokumente (vDokuSuche, Quellmodul 6001
--  „Reklamation“): Reklamations-Nr., Artikel (= HOCO Nr.), Kunde bzw.
--  Lieferant, Datum, Bearbeiter und die PDFs selbst.
--
--  gewatec_reklamation(p) legt je Gewatec-Nummer eine abgeschlossene
--  Reklamation an (nr = Gewatec-Nummer, z. B. 20160006, Spalte gw_nr)
--  und hängt die Datei an, wenn sie noch fehlt (Schlüssel gw_doku).
--  Von Hand Geändertes bleibt: es füllt nur leere Felder.
--  Aufgerufen vom Gewatec-Takt (skripte/gewatec-takt.ps1).
--  Läuft gefahrlos mehrfach. Am Ende Probe ok / FEHLT.
-- =================================================================

alter table public.reklamationen add column if not exists gw_nr text;
create unique index if not exists reklamationen_gw_nr on public.reklamationen (gw_nr) where gw_nr is not null;

create or replace function public.gewatec_reklamation_intern(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_nr   text := nullif(trim(p->>'nr'), '');
  v_art  text := case when p->>'art' = 'lieferant' then 'lieferant' else 'kunde' end;
  v_pnr  text := nullif(trim(p->>'partner_nr'), '');
  v_hoco text := nullif(trim(p->>'hoco'), '');
  v_teil text := nullif(trim(p->>'teil'), '');
  v_tag  date := nullif(left(p->>'datum', 10), '')::date;
  v_name text;
  v_d    jsonb := p->'datei';
  r      public.reklamationen;
begin
  if v_nr is null then return 'ohne Nr'; end if;
  -- ohne Kunde: Vorsilbe der HOCO Nr. ist die Kunden-Nr. (10007-0333 → 10007)
  if v_pnr is null and v_art = 'kunde' and v_hoco ~ '^[0-9]{5}-' then v_pnr := left(v_hoco, 5); end if;
  -- Name aus den Stammdaten (gleiche Nummer wie im Gewatec), sonst die Nummer
  if v_pnr is not null then
    select name into v_name from erp_partner where nr = v_pnr and art = v_art order by aktiv desc limit 1;
    if v_name is null then select name into v_name from erp_partner where nr = v_pnr order by aktiv desc limit 1; end if;
  end if;
  if v_teil is null and v_hoco is not null then
    select bezeichnung into v_teil from erp_artikel where nr = v_hoco and coalesce(bezeichnung, '') <> '' limit 1;
  end if;

  select * into r from reklamationen where gw_nr = v_nr;
  if not found then
    insert into reklamationen (nr, gw_nr, art, partner, eingang, hoco_nr, teil, fehler, status,
                               abgeschlossen_am, erstellt_am, erstellt_von, bemerkung, kopf)
    values (
      case when exists (select 1 from reklamationen where nr = v_nr) then 'GW-' || v_nr else v_nr end,
      v_nr, v_art, coalesce(v_name, v_pnr), coalesce(v_tag, current_date), v_hoco, v_teil,
      'Aus dem Gewatec übernommen, Inhalt siehe angehängte Dokumente.', 'abgeschlossen',
      coalesce(v_tag::timestamptz, now()), coalesce(v_tag::timestamptz + interval '8 hours', now()), null,
      'Gewatec-Reklamation ' || v_nr || ' (Übernahme 15.12.2026)',
      case when nullif(p->>'bearbeiter', '') is not null then jsonb_build_object('bearbeiter', p->>'bearbeiter') else '{}'::jsonb end)
    returning * into r;
  else
    update reklamationen set
      partner  = coalesce(partner, v_name, v_pnr),
      hoco_nr  = coalesce(hoco_nr, v_hoco),
      teil     = coalesce(teil, v_teil),
      eingang  = case when v_tag is not null and v_tag < eingang then v_tag else eingang end
    where id = r.id returning * into r;
  end if;

  if v_d is not null and jsonb_typeof(v_d) = 'object' and coalesce(v_d->>'gw_doku', '') <> ''
     and not exists (select 1 from jsonb_array_elements(r.dateien) x where x->>'gw_doku' = v_d->>'gw_doku') then
    update reklamationen set dateien = dateien || jsonb_build_array(v_d) where id = r.id;
  end if;
  return r.nr;
end $$;
-- Die innere Fassung prüft nichts und ist für niemanden aufrufbar (nur für die
-- Datenbank selbst, z. B. die erste Übernahme aus dem Export vom 29.11.2026)
revoke all on function public.gewatec_reklamation_intern(jsonb) from public, anon, authenticated;

create or replace function public.gewatec_reklamation(p jsonb)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not (select gw_darf()) then raise exception 'keine Berechtigung'; end if;
  return gewatec_reklamation_intern(p);
end $$;
revoke all on function public.gewatec_reklamation(jsonb) from public, anon;
grant execute on function public.gewatec_reklamation(jsonb) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from information_schema.columns where table_name = 'reklamationen' and column_name = 'gw_nr')
             and exists (select 1 from pg_proc where proname = 'gewatec_reklamation')
       then 'ok' else 'FEHLT' end as probe;
