-- =================================================================
--  WARENEINGÄNGE AUS DEM GEWATEC AN DEN BESTELLUNGEN (seit 1.1220.0)
--  Patrick 13. Dezember 2026 zur Bestellung 2021005184: „warum sind hier
--  keine lieferungen eingetragen?“
--
--  Was die Datei tut:
--  - Jede Lagerbewegung im Gewatec-Verlauf (erp_bewegungen_gewatec) merkt sich
--    neu ihre Bestellposition (Spalte bestellpos). Für ältere Bewegungen kommt
--    sie aus den Wareneingängen im Gewatec-Verlauf (Schlüssel WE<Lagerbewegung>-…),
--    für neue liefert sie der Takt mit (BestellungsPos in vLagerbewegung).
--  - Die Wareneingänge im Gewatec-Verlauf hatten die verrechnete Menge statt der
--    eingegangenen (2021005184: viermal 75'000 statt 2'470, 1'441, 1'088, 4'955).
--    Sie bekommen die Menge der Lagerbewegung.
--  - gw_bestell_lieferungen() hängt an jede Gewatec-Bestellposition im HOFER-ERP
--    die Eingänge als Liste daten.lieferungen_gw (nr = Lieferschein des Lieferanten,
--    datum, menge, gw = Lagerbewegung). Die App zeigt sie im Lieferplan unter
--    „Lieferungen“ und rechnet sie bei eingegangen/offen mit. Am Lagerbestand ändert
--    sich nichts (der kommt über den Lagerbestand-Abgleich).
--    Als Eingang zählt ein Zugang, der nicht ins „Aussenlager“ geht: bei
--    Fremdleistungen bucht das Gewatec das Wegschicken als Zugang im Aussenlager
--    und den Rücklauf als Abgang dort plus Zugang „ohne Buchung“.
--  - Der Gewatec-Takt ruft sie nach jedem Abgleich über gewatec_fa_buchungen() auf.
--  - Seit 13. Dezember 2026 (Patrick 13. Dezember 2026: „die lieferung mit dem lieferscheineintrag müsste im
--    lieferplan ersichtlich sein“, Rohmaterial läuft ohne Lagerbuchung): Die Lieferungen aus dem Fenster
--    „Bestellung: Lieferplan“ im Gewatec (Ansicht vBestellLieferPosition: Lieferdatum, Liefermenge,
--    LieferscheinNr) merkt sich die Tabelle gewatec_bestell_lieferungen (der Takt lädt offene und neue,
--    einmal alle als „suche_blvoll“). Hat eine Position solche Lieferungen, gelten nur sie; sonst wie
--    bisher die Lagerbewegungen (ältere Daten).
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

alter table public.erp_bewegungen_gewatec add column if not exists bestellpos int;
create index if not exists erp_bew_gw_bestellpos on public.erp_bewegungen_gewatec (bestellpos) where bestellpos is not null;

-- Bestellposition aus den hochgeladenen Lagerbewegungen (letzte 60 Tage)
update public.erp_bewegungen_gewatec g set bestellpos = x.bp
from (select distinct on ((r.daten->>'Lagerbewegung')::int) (r.daten->>'Lagerbewegung')::int lb,
        nullif(nullif(r.daten->>'BestellungsPos', ''), '0')::numeric::int bp
      from public.gewatec_roh r
      where r.quelle = 'vLagerbewegung' and coalesce(r.daten->>'Lagerbewegung', '') ~ '^[0-9]+$'
      order by 1, r.id desc) x
where x.lb = g.gw_id and x.bp is not null and g.bestellpos is distinct from x.bp;

-- … und aus den älteren Wareneingängen (Schlüssel WE<Lagerbewegung>-…, Bestellung + Position → BE<BestellPosition>)
update public.erp_bewegungen_gewatec g set bestellpos = x.bp
from (select distinct on (substring(w.gw_key from '^WE([0-9]+)-')::int)
        substring(w.gw_key from '^WE([0-9]+)-')::int lb, substring(be.gw_key from 3)::int bp
      from public.erp_belege_gewatec w
      join public.erp_belege_gewatec be on be.typ = 'bestellung' and be.nr = w.nr
        and (be.daten->>'pos') = (w.daten->>'pos') and be.gw_key ~ '^BE[0-9]+$'
      where w.typ = 'wareneingang' and w.gw_key ~ '^WE[0-9]+-'
      order by 1) x
where x.lb = g.gw_id and g.bestellpos is null;

-- Wareneingänge im Gewatec-Verlauf: Menge der Lagerbewegung statt der verrechneten
update public.erp_belege_gewatec w
set menge = abs(g.menge),
    betrag = case when w.preis is not null then round(abs(g.menge) * w.preis / coalesce(nullif(w.preis_pro, 0), 1), 2) else w.betrag end
from public.erp_bewegungen_gewatec g
where w.typ = 'wareneingang' and w.gw_key ~ '^WE[0-9]+-'
  and g.gw_id = substring(w.gw_key from '^WE([0-9]+)-')::int
  and g.menge <> 0 and w.menge is distinct from abs(g.menge);

-- Lieferungen der Bestellungen aus dem Gewatec (vBestellLieferPosition), nur der Server schreibt
create table if not exists public.gewatec_bestell_lieferungen (
  gw_id int primary key,          -- BestellLieferposition
  bestellpos int not null,        -- BestellPosition
  datum date,
  menge numeric,
  ls text,
  am timestamptz not null default now()
);
create index if not exists gw_best_lief_pos on public.gewatec_bestell_lieferungen (bestellpos);
alter table public.gewatec_bestell_lieferungen enable row level security;
revoke all on public.gewatec_bestell_lieferungen from anon, authenticated;

create or replace function public.gw_bestell_lieferungen()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int := 0; m int := 0;
begin
  -- Lieferplan-Lieferungen aus dem Gewatec übernehmen (neue dazu, geänderte nachführen)
  with roh as (
    select distinct on ((r.daten->>'BestellLieferposition')::int) r.daten d
    from gewatec_roh r
    where r.quelle in ('vBestellLieferPosition', 'suche_blvoll')
      and coalesce(r.daten->>'BestellLieferposition', '') ~ '^[0-9]+$' and coalesce(r.daten->>'BestellPosition', '') ~ '^[0-9]+$'
    order by (r.daten->>'BestellLieferposition')::int, r.id desc
  ), x as (
    insert into gewatec_bestell_lieferungen as g (gw_id, bestellpos, datum, menge, ls)
    select (d->>'BestellLieferposition')::int, (d->>'BestellPosition')::int, gw_d(d->>'Lieferdatum'),
      trim_scale(gw_n(d->>'Liefermenge')), nullif(trim(coalesce(d->>'LieferscheinNr', '')), '')
    from roh
    on conflict (gw_id) do update set bestellpos = excluded.bestellpos, datum = excluded.datum, menge = excluded.menge,
      ls = excluded.ls, am = now()
    where (g.bestellpos, g.datum, g.menge, g.ls) is distinct from (excluded.bestellpos, excluded.datum, excluded.menge, excluded.ls)
    returning 1)
  select count(*) into m from x;

  with liste as (
    select p.id, p.daten,
      coalesce(
        (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'nr', coalesce(l.ls, ''), 'datum', l.datum::text, 'menge', l.menge, 'gw', l.gw_id)) order by l.datum, l.gw_id)
          from gewatec_bestell_lieferungen l
          where l.bestellpos = (p.daten->'gewatec'->>'BestellPosition')::int and coalesce(l.menge, 0) <> 0),
        (select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
            'nr', coalesce(g.ls_lieferant, ''), 'datum', (g.am at time zone 'Europe/Zurich')::date::text,
            'menge', g.menge, 'gw', g.gw_id)) order by g.am, g.gw_id)
          from erp_bewegungen_gewatec g
          where g.bestellpos = (p.daten->'gewatec'->>'BestellPosition')::int
            and g.menge > 0 and coalesce(g.lagerort, '') <> 'Aussenlager'),
        '[]'::jsonb) neu
    from erp_positionen p
    join erp_belege b on b.id = p.beleg_id and b.typ = 'bestellung'
    where coalesce(p.daten->'gewatec'->>'BestellPosition', '') ~ '^[0-9]+$'
  ), x as (
    update erp_positionen p set daten = coalesce(p.daten, '{}'::jsonb) || jsonb_build_object('lieferungen_gw', l.neu)
    from liste l
    where p.id = l.id and l.neu is distinct from coalesce(l.daten->'lieferungen_gw', '[]'::jsonb)
    returning 1)
  select count(*) into n from x;
  return jsonb_build_object('bestell_lieferungen', n, 'gewatec_lieferplan_lieferungen', m);
end $$;
revoke all on function public.gw_bestell_lieferungen() from public, anon, authenticated;

select public.gw_bestell_lieferungen();

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'gw_bestell_lieferungen')
             and exists (select 1 from information_schema.columns where table_name = 'erp_bewegungen_gewatec' and column_name = 'bestellpos')
             and to_regclass('public.gewatec_bestell_lieferungen') is not null
            then 'ok' else 'FEHLT' end as probe;
