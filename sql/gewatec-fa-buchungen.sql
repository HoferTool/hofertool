-- =================================================================
--  FA-BUCHUNGEN AUS DEM GEWATEC (Wunsch Patrick 9. Dezember 2026:
--  „kannst du aus dem gewatec ziehen, was über die FAs schon gebucht wurde?“)
--
--  Was die Datei tut:
--  - Der Gewatec-Takt lädt neu auch die Lagerbewegungen der letzten
--    60 Tage hoch (gewatec_roh, Ansicht vLagerbewegung).
--  - gewatec_fa_buchungen() trägt sie in den Gewatec-Verlauf
--    erp_bewegungen_gewatec ein (neue dazu, bestehende nachgeführt) und
--    hängt an jede Position eines Fertigungsauftrags im HOFER-ERP die im
--    Gewatec gemachten Fertigmeldungen als Liste daten.fertig_gw
--    (gleiche FA Nr., gleicher Artikel, Zugang, mit Lagerbuchung).
--  - Die App zeigt diese Liste im Fenster „Fertig melden“ unter „Bisher
--    eingebucht“ und zählt sie bei eingebucht/offen mit.
--  - Am Lagerbestand ändert sich NICHTS: der Bestand aus dem Gewatec kommt
--    schon über den Lagerbestand-Abgleich. Darum keine Buchung in
--    erp_bewegungen. Eigene Buchungen im HOFER-ERP bleiben unberührt.
--  - Der Gewatec-Takt ruft die Funktion nach jedem Abgleich auf. Seit 1.1133.2
--    ordnet sie danach auch den Gewatec-Bestand den FAs zu (Charge = FA Nr.,
--    sql/gewatec-bestand-fa-charge.sql).
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

-- Bestellposition im Gewatec (BestellungsPos) je Lagerbewegung, seit 1.1220.0: so findet eine
-- Bestellung im HOFER-ERP ihre Wareneingänge aus dem Gewatec (sql/gewatec-bestell-lieferungen.sql)
alter table public.erp_bewegungen_gewatec add column if not exists bestellpos int;
create index if not exists erp_bew_gw_bestellpos on public.erp_bewegungen_gewatec (bestellpos) where bestellpos is not null;

create or replace function public.gw_fa_buchungen_rechnen()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_bew int := 0; n_pos int := 0;
begin
  -- 1. Gewatec-Verlauf nachführen (Zeit im Gewatec ist Schweizer Ortszeit;
  --    BuchungsArt 1 = Zugang, 2 = Abgang, wie im Verlauf mit Vorzeichen)
  with roh as (
    select distinct on ((r.daten->>'Lagerbewegung')::int) r.daten d
    from gewatec_roh r
    where r.quelle = 'vLagerbewegung' and coalesce(r.daten->>'Lagerbewegung', '') ~ '^[0-9]+$'
    order by (r.daten->>'Lagerbewegung')::int, r.id desc
  ), art as (
    select distinct on (a.daten->'gewatec'->>'ArtikelID') a.daten->'gewatec'->>'ArtikelID' gw, a.id
    from erp_artikel a where a.daten->'gewatec' ? 'ArtikelID'
  ), kd as (
    select distinct on (p.daten->'gewatec'->>'Kundenstamm') p.daten->'gewatec'->>'Kundenstamm' gw, p.name
    from erp_partner p where p.art = 'kunde' and p.daten->'gewatec' ? 'Kundenstamm'
  ), lf as (
    select distinct on (p.daten->'gewatec'->>'Lieferantenstamm') p.daten->'gewatec'->>'Lieferantenstamm' gw, p.name
    from erp_partner p where p.art = 'lieferant' and p.daten->'gewatec' ? 'Lieferantenstamm'
  ), neu as (
    select (d->>'Lagerbewegung')::int gw_id,
      art.id artikel_id,
      nullif(d->>'ArtikelID', '')::numeric::int gw_artikel,
      nullif(d->>'artikelcode', '') artikelcode,
      (nullif(d->>'Buchung', '')::timestamp at time zone 'Europe/Zurich') am,
      coalesce(nullif(d->>'BuchungsMenge', '')::numeric, 0) * case when d->>'BuchungsArt' = '2' then -1 else 1 end menge,
      nullif(d->>'kuerzel', '') einheit,
      nullif(d->>'lagerortkuerzel', '') lagerort,
      nullif(d->>'EndLOrtKuerzel', '') endlager,
      nullif(d->>'ZeichnungsIndex', '') idx,
      nullif(d->>'chargennummer', '') charge,
      nullif(d->>'FertigungsID', '') fa,
      nullif(d->>'lieferscheinidintern', '') ls_intern,
      kd.name kunde,
      lf.name lieferant,
      nullif(d->>'LieferscheinNrLieferant', '') ls_lieferant,
      nullif(trim(coalesce(d->>'Bemerkung', '')), '') bemerkung,
      nullif(d->>'Username', '') wer,
      coalesce(d->>'ohneBuchung', '0') = '1' ohne_buchung,
      nullif(nullif(d->>'BestellungsPos', ''), '0')::numeric::int bestellpos
    from roh
    left join art on art.gw = roh.d->>'ArtikelID'
    left join kd on kd.gw = coalesce(nullif(roh.d->>'Kundenstamm', ''), roh.d->>'kdstamm')
    left join lf on lf.gw = roh.d->>'Lieferantenstamm'
  ), x as (
    insert into erp_bewegungen_gewatec as g (gw_id, artikel_id, gw_artikel, artikelcode, am, menge, einheit, lagerort,
      endlager, idx, charge, fa, ls_intern, kunde, lieferant, ls_lieferant, bemerkung, wer, ohne_buchung, bestellpos)
    select gw_id, artikel_id, gw_artikel, artikelcode, am, menge, einheit, lagerort,
      endlager, idx, charge, fa, ls_intern, kunde, lieferant, ls_lieferant, bemerkung, wer, ohne_buchung, bestellpos from neu
    on conflict (gw_id) do update set
      artikel_id = coalesce(excluded.artikel_id, g.artikel_id), am = excluded.am, menge = excluded.menge,
      lagerort = excluded.lagerort, endlager = excluded.endlager, idx = excluded.idx, charge = excluded.charge,
      fa = excluded.fa, bemerkung = excluded.bemerkung, ohne_buchung = excluded.ohne_buchung,
      ls_lieferant = coalesce(excluded.ls_lieferant, g.ls_lieferant), lieferant = coalesce(excluded.lieferant, g.lieferant),
      bestellpos = coalesce(excluded.bestellpos, g.bestellpos)
    where (g.am, g.menge, g.lagerort, g.endlager, g.idx, g.charge, g.fa, g.bemerkung, g.ohne_buchung, g.artikel_id,
           g.ls_lieferant, g.lieferant, g.bestellpos)
      is distinct from (excluded.am, excluded.menge, excluded.lagerort, excluded.endlager, excluded.idx,
                        excluded.charge, excluded.fa, excluded.bemerkung, excluded.ohne_buchung, coalesce(excluded.artikel_id, g.artikel_id),
                        coalesce(excluded.ls_lieferant, g.ls_lieferant), coalesce(excluded.lieferant, g.lieferant),
                        coalesce(excluded.bestellpos, g.bestellpos))
    returning 1)
  select count(*) into n_bew from x;

  -- 2. Fertigmeldungen je FA-Position: Zugang des eigenen Artikels mit dieser FA Nr.
  --    „ohne Buchung“ lassen wir weg: das sind im Gewatec Vormeldungen, die danach
  --    nochmals richtig gebucht werden (z. B. FA 2026008487: 183 ohne, dann 183 ins FL)
  with liste as (
    select p.id, p.daten,
      coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'gw', g.gw_id, 'am', g.am, 'menge', g.menge, 'lager', g.lagerort, 'idx', g.idx,
          'charge', g.charge, 'wer', g.wer)) order by g.am, g.gw_id)
        from erp_bewegungen_gewatec g
        where g.fa = b.nr and g.artikel_id = p.artikel_id and g.menge > 0 and not g.ohne_buchung), '[]'::jsonb) neu
    from erp_positionen p
    join erp_belege b on b.id = p.beleg_id and b.typ = 'fertigung'
    where p.artikel_id is not null
  ), x as (
    update erp_positionen p set daten = coalesce(p.daten, '{}'::jsonb) || jsonb_build_object('fertig_gw', l.neu)
    from liste l
    where p.id = l.id and l.neu is distinct from coalesce(l.daten->'fertig_gw', '[]'::jsonb)
    returning 1)
  select count(*) into n_pos from x;

  return jsonb_build_object('bewegungen', n_bew, 'fa_positionen', n_pos);
end $$;
revoke all on function public.gw_fa_buchungen_rechnen() from public, anon, authenticated;

-- Aufruf vom Gewatec-Takt (Dienstkonto)
create or replace function public.gewatec_fa_buchungen()
returns jsonb language plpgsql security definer set search_path = public as $$
declare erg jsonb;
begin
  if not (select gw_darf()) then raise exception 'keine Berechtigung'; end if;
  erg := gw_fa_buchungen_rechnen();
  -- danach den Gewatec-Bestand den FAs zuordnen (sql/gewatec-bestand-fa-charge.sql, seit 1.1133.2);
  -- fehlt die Funktion noch, bleibt es bei den FA-Buchungen
  if exists (select 1 from pg_proc where proname = 'gw_bestand_fa_charge') then
    erg := erg || gw_bestand_fa_charge();
  end if;
  -- und die Wareneingänge an die Bestellungen hängen (sql/gewatec-bestell-lieferungen.sql, seit 1.1220.0)
  if exists (select 1 from pg_proc where proname = 'gw_bestell_lieferungen') then
    erg := erg || gw_bestell_lieferungen();
  end if;
  -- und die Lieferanschriften der Lieferanten und neue Versand-Kürzel (sql/erp-lieferanten-lieferanschriften.sql, seit 1.1230.0)
  if exists (select 1 from pg_proc where proname = 'gw_lieferanschriften') then
    erg := erg || gw_lieferanschriften();
  end if;
  return erg;
end $$;
revoke all on function public.gewatec_fa_buchungen() from public, anon;
grant execute on function public.gewatec_fa_buchungen() to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'gewatec_fa_buchungen')
             and exists (select 1 from pg_proc where proname = 'gw_fa_buchungen_rechnen') then 'ok' else 'FEHLT' end as probe;
