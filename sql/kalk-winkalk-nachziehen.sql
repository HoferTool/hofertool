-- =================================================================
--  KALKULATIONEN AUS WINKALK NACHZIEHEN (1.1127.2, 8. Dezember 2026)
--  Patrick: 20267598 zeigt andere Herstellkosten als WinKalk. Grund: WinKalk
--  hat die Kalkulation nach der Übernahme geändert; der Abgleich übernahm bisher
--  nur neue Kalkulationen. Jetzt zieht er geänderte nach, wenn niemand sie im
--  HOFER-ERP gespeichert hat. Gefahrlos mehrfach ausführbar.
-- =================================================================
-- ---------- In WinKalk geänderte Kalkulationen nachziehen (seit 1.1127.2) ----------
-- WinKalk ändert eine Kalkulation manchmal, ohne die Speicherzeit nachzuführen (20267598: Herstellkosten
-- 164.36 bei der Übernahme, später 161.91). Unterscheidet sich die WinKalk-Fassung von der übernommenen
-- und hat niemand die Kalkulation im HOFER-ERP gespeichert, wird sie neu übernommen; die App baut sie
-- beim Öffnen genau nach (winkalkBau.js, winkalkStand fehlt dann wieder).
create or replace function public.gw_kalk_nachziehen() returns jsonb language plpgsql as $function$
declare r record; d jsonb; liste jsonb := '[]'::jsonb;
begin
  for r in select k.id, k.nr, k.winkalk, k.geaendert_am, k.geaendert_von from kalkulationen k
      where k.nr in (select distinct daten->>'Kalkulationsnummer' from gewatec_roh where quelle = 'tblKLKKopf') loop
    if not (r.geaendert_von is null or to_char(r.geaendert_am at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS') = r.winkalk->'kopf'->>'SaveDateTime') then continue; end if;
    d := gw_kalk_bauen(r.nr);
    if d is null or d->'winkalk' = r.winkalk then continue; end if;
    update kalkulationen set daten = d - 'winkalk', winkalk = d->'winkalk', kunde = d->'kopf'->>'kunde', artikel = d->'kopf'->>'artikel',
      vorschau = jsonb_build_object('mengen', coalesce((select jsonb_agg((s->>'menge')::numeric order by o) from jsonb_array_elements(d->'staffeln') with ordinality t(s, o)
                where coalesce(nullif(s->>'menge', ''), '0')::numeric > 0), '[]'::jsonb),
        'preis', nullif(d->'staffeln'->0->>'angebot', '')::numeric, 'waehrung', 'CHF', 'pe', coalesce(nullif(d->'preis'->>'pe', '')::int, 1))
      where id = r.id;
    liste := liste || to_jsonb(r.nr);
  end loop;
  return liste;
end $function$;

create or replace function public.gewatec_abgleich() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  z jsonb := '{}'::jsonb; n int; hinweise text[] := '{}'; v_nr text; d jsonb; k jsonb; dt timestamptz;
  liste jsonb; det jsonb := '{}'::jsonb; kalk_neu jsonb := '[]'::jsonb; mit_lf boolean;
begin
  if not (select gw_darf()) then raise exception 'keine Berechtigung'; end if;
  -- nie gleichzeitig mit dem Zurücksetzen des Teststands (sql/erp-teststand.sql)
  perform pg_advisory_xact_lock(870011);

  -- Gewatec-Anschrift → Kunde bzw. Lieferant
  create temp table t_kunde on commit drop as
    select distinct on (a) a, ks from (
      select daten->>'Anschrift' a, daten->>'Kundenstamm' ks, 1 o from gewatec_roh where quelle = 'vKundenRechnungsanschrift'
      union all select daten->>'Anschrift', daten->>'Kundenstamm', 2 from gewatec_roh where quelle = 'vKundenLieferanschrift') x
    where a is not null order by a, o;
  insert into gewatec_anschrift_lieferant (anschrift, lieferant)
    select distinct on (daten->>'Anschrift') daten->>'Anschrift', daten->>'lieferantenstamm' from gewatec_roh
    where quelle = 'vReEingangBe' and coalesce(daten->>'Anschrift', '') <> '' and coalesce(daten->>'lieferantenstamm', '') <> ''
    order by daten->>'Anschrift'
  on conflict (anschrift) do update set lieferant = excluded.lieferant;

  -- 1. Neue Artikel
  with x as (insert into erp_artikel (art, nr, idx, bezeichnung, zeichnung, einheit, aktiv, kunde_id, daten)
  select case when r.daten->>'Typtext' = 'Material' then 'rohmaterial' else 'hofer' end,
    trim(r.daten->>'Code'),
    case when r.daten->>'Typtext' = 'Material' then '' else coalesce(trim(r.daten->>'Zeichnungsindex'), '') end,
    nullif(trim(r.daten->>'Matchcode'), ''), nullif(trim(r.daten->>'Zeichnung'), ''),
    case when r.daten->>'Typtext' = 'Material' then 'kg' else 'Stk' end, true,
    (select p.id from erp_partner p where p.art = 'kunde' and p.daten->>'gewatec_id' = r.daten->>'Kundenstamm' limit 1),
    jsonb_strip_nulls(jsonb_build_object('gewatec_id', r.daten->>'ArtikelID', 'gewatec', r.daten,
      'gruppe', nullif(r.daten->>'Gkuerzel', ''), 'aus_gewatec_import', true, 'aus_abgleich', current_date::text,
      case when r.daten->>'Typtext' = 'Material' then 'werkstoff' else 'ident' end, nullif(trim(r.daten->>'IdentNr'), '')))
  from gewatec_roh r
  where r.quelle = 'vArtikel' and coalesce(r.daten->>'Inaktiv', '0') <> '1' and coalesce(trim(r.daten->>'Code'), '') <> ''
    and not exists (select 1 from erp_artikel a where a.daten->>'gewatec_id' = r.daten->>'ArtikelID')
    and not exists (select 1 from erp_artikel a where a.nr = trim(r.daten->>'Code')
      and coalesce(a.idx, '') = case when r.daten->>'Typtext' = 'Material' then '' else coalesce(trim(r.daten->>'Zeichnungsindex'), '') end)
    returning nr || case when bezeichnung is distinct from nr then coalesce(' · ' || bezeichnung, '') else '' end as e)
  select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
  z := z || jsonb_build_object('artikel_neu', n); if n > 0 then det := det || jsonb_build_object('artikel_neu', liste); end if;

  -- 2. Kundenaufträge: Fälligkeiten je Auftragsposition, die noch offene Fälligkeiten hat.
  -- Seit 1.1070.0 (Patrick 4. Dezember 2026 beim Vergleich von 2026006819: „es müssen alle daten drin sein
  -- inkl. lieferungen“, „ich denke das ist über all so“) mit den im Gewatec schon erledigten Fälligkeiten
  -- (erledigt, geliefert = Faelligkeitsmenge, die Gewatec-Menge darauf) und den Lieferungen (daten.lieferungen_gw).
  -- Menge der Position = alle Fälligkeiten wie im Gewatec („Fälligkeiten 1'000“), nicht mehr nur die offenen.
  -- Die erledigten kommen erst, seit gewatec-takt.ps1 sie mitschickt; vorher blieb alles wie bisher.
  create temp table t_f on commit drop as
    select daten->>'Auftragsposition' ap, gw_d(daten->>'Faelligkeitsdatum') t,
      trim_scale(coalesce(gw_n(daten->>'AngezeigteMenge'), gw_n(daten->>'Faelligkeitsmenge'), 0)) m,
      coalesce(daten->>'Bemerkung', '') bem,
      coalesce(daten->>'Erledigt', '0') = '1' erl,
      trim_scale(coalesce(gw_n(daten->>'Faelligkeitsmenge'), gw_n(daten->>'AngezeigteMenge'), 0)) gm,
      gw_n(daten->>'FaelligkeitsNr') fnr,
      (coalesce(daten->>'Erledigt', '0') <> '1'
       and (daten->>'Abruf' = '1' or to_char(gw_d(daten->>'Faelligkeitsdatum'), 'MM-DD') = '12-31')) ab
    from (select distinct on (daten->>'Faelligkeitsposition') daten from gewatec_roh
          where quelle = 'vFaelligkeitsposition' and daten->>'Aktuell' = '1'
          order by daten->>'Faelligkeitsposition', id desc) x;
  -- nur Positionen mit mindestens einer offenen Fälligkeit (ganz erledigte: unten erledigt_gewatec)
  delete from t_f f where not exists (select 1 from t_f o where o.ap = f.ap and not o.erl);
  -- Lieferungen je Auftragsposition (gewatec-takt.ps1 schickt sie als „lieferplan_lieferungen“ mit
  -- Lieferschein-Nr. aus dem Kopf). Die Ansicht wiederholt Positionen je Lieferplan: nur einmal.
  mit_lf := exists (select 1 from gewatec_roh where quelle = 'lieferplan_lieferungen');
  create temp table t_lf on commit drop as
    select ap, jsonb_agg(jsonb_strip_nulls(jsonb_build_object('nr', nr, 'pos', pos, 'datum', datum::text,
        'menge', case when rueck then -abs(menge) else menge end, 'rueck', case when rueck then true end)) order by datum, nr, pos) lieferungen
    from (select distinct on (daten->>'LieferscheinPosition') daten->>'AuftragsPosition' ap,
            nullif(trim(daten->>'LieferscheinIDIntern'), '') nr, gw_n(daten->>'LieferscheinPosNr')::int pos,
            coalesce(gw_d(daten->>'Lieferdatum'), gw_d(daten->>'Lieferscheindatum')) datum,
            trim_scale(coalesce(gw_n(daten->>'Liefermenge'), gw_n(daten->>'Menge'), 0)) menge,
            coalesce(daten->>'Ruecklieferung', '0') = '1' rueck
          from gewatec_roh where quelle = 'lieferplan_lieferungen'
          order by daten->>'LieferscheinPosition', id desc) x
    group by ap;
  create temp table t_ap on commit drop as
    select f.ap,
      jsonb_agg(case when f.ab then jsonb_build_object('kw', '', 'bis', f.t::text, 'abruf', true, 'menge', f.m, 'termin', '', 'bemerkung', f.bem)
        else jsonb_build_object('kw', to_char(f.t, 'IW/IY'), 'menge', f.m, 'termin', f.t::text, 'bemerkung', f.bem)
             || case when f.erl then jsonb_build_object('erledigt', true, 'geliefert', f.gm) else '{}'::jsonb end
        end order by f.ab, f.t, f.fnr) abrufe,
      sum(f.m) menge, coalesce(min(f.t) filter (where not f.ab and not f.erl), min(f.t) filter (where not f.erl)) termin, bool_or(f.ab) rahmen,
      case when mit_lf then coalesce((select l.lieferungen from t_lf l where l.ap = f.ap), '[]'::jsonb) end lieferungen
    from t_f f group by f.ap;

  if (select count(*) from t_ap) < 50 then
    hinweise := hinweise || 'Aufträge übersprungen: zu wenige offene Fälligkeiten geliefert'::text;
  else
    -- offene Positionen nachführen (nicht, wenn im HOFER-ERP schon selbst geliefert wurde)
    with x as (update erp_positionen p set menge = a.menge, termin = a.termin, termin_kw = to_char(a.termin, 'IW/IY'),
      daten = (p.daten - 'erledigt_gewatec') || jsonb_build_object('abrufe', a.abrufe)
              || case when a.lieferungen is not null then jsonb_build_object('lieferungen_gw', a.lieferungen) else '{}'::jsonb end
    from t_ap a, erp_belege b
    where b.id = p.beleg_id and b.typ = 'auftrag' and b.daten ? 'gewatec' and p.daten->'gewatec'->>'AuftragsPosition' = a.ap
      and not exists (select 1 from erp_positionen q join erp_belege qb on qb.id = q.beleg_id where q.bezug_id = p.id and not qb.daten ? 'gewatec' and qb.typ <> 'fertigung')
      and (p.menge is distinct from a.menge or p.termin is distinct from a.termin or p.daten->'abrufe' is distinct from a.abrufe
           or (a.lieferungen is not null and p.daten->'lieferungen_gw' is distinct from a.lieferungen)
           or p.daten ? 'erledigt_gewatec')
      returning b.nr || ' Pos. ' || p.pos as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('auftragspositionen_nachgefuehrt', n); if n > 0 then det := det || jsonb_build_object('auftragspositionen_nachgefuehrt', liste); end if;
    -- im Gewatec erledigte Positionen: keine offenen Termine mehr und als erledigt markiert. Vorher blieben
    -- Menge und Termin stehen und zählten im Auftragsbestand weiter, solange der Auftrag noch andere offene
    -- Positionen hatte (Patrick 1. Dezember 2026: 1'000 CHF Differenz im Dezember, 2026007102 Pos. 5)
    update erp_positionen p set daten = (p.daten - 'abrufe') || '{"erledigt_gewatec": true}'::jsonb
    from erp_belege b
    where b.id = p.beleg_id and b.typ = 'auftrag' and b.status = 'offen' and b.daten ? 'gewatec'
      and (p.daten ? 'abrufe' or not p.daten ? 'erledigt_gewatec')
      and p.daten->'gewatec' ? 'AuftragsPosition' and not exists (select 1 from t_ap a where a.ap = p.daten->'gewatec'->>'AuftragsPosition')
      and not exists (select 1 from erp_positionen q join erp_belege qb on qb.id = q.beleg_id where q.bezug_id = p.id and not qb.daten ? 'gewatec' and qb.typ <> 'fertigung');
    with x as (update erp_belege b set status = 'abgeschlossen', daten = b.daten || '{"verlauf": true}'::jsonb, geaendert_am = now()
    where b.typ = 'auftrag' and b.status = 'offen' and b.daten ? 'gewatec'
      and exists (select 1 from erp_positionen p where p.beleg_id = b.id and p.daten->'gewatec' ? 'AuftragsPosition')
      and not exists (select 1 from erp_positionen p join t_ap a on a.ap = p.daten->'gewatec'->>'AuftragsPosition' where p.beleg_id = b.id)
      and not exists (select 1 from erp_positionen p join erp_positionen q on q.bezug_id = p.id join erp_belege qb on qb.id = q.beleg_id
                      where p.beleg_id = b.id and not qb.daten ? 'gewatec' and qb.typ <> 'fertigung')
      returning b.nr as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('auftraege_abgeschlossen', n); if n > 0 then det := det || jsonb_build_object('auftraege_abgeschlossen', liste); end if;
    update erp_belege b set status = 'offen', daten = b.daten - 'verlauf', geaendert_am = now()
    where b.typ = 'auftrag' and b.status = 'abgeschlossen' and b.daten ? 'gewatec'
      and exists (select 1 from erp_positionen p join t_ap a on a.ap = p.daten->'gewatec'->>'AuftragsPosition' where p.beleg_id = b.id);

    -- neue Aufträge mit offenen Positionen
    create temp table t_au on commit drop as
      select distinct on (p.daten->>'AuftragsIDIntern') p.daten->>'AuftragsIDIntern' nr, p.daten pd,
        (select r.daten from gewatec_roh r where r.quelle = 'vAuftrag' and r.daten->>'Auftrag' = p.daten->>'Auftrag' limit 1) kd
      from gewatec_roh p
      where p.quelle = 'vAuftragsPosition' and exists (select 1 from t_ap a where a.ap = p.daten->>'AuftragsPosition')
        and not exists (select 1 from erp_belege b where b.typ = 'auftrag' and b.nr = p.daten->>'AuftragsIDIntern')
      order by p.daten->>'AuftragsIDIntern', gw_n(p.daten->>'AuftragsPosNr');
    with x as (insert into erp_belege (typ, nr, partner_id, art, status, datum, daten)
    select 'auftrag', t.nr,
      (select pa.id from erp_partner pa join t_kunde k on k.ks = pa.daten->>'gewatec_id'
        where pa.art = 'kunde' and k.a = coalesce(t.kd->>'Anschrift', t.pd->>'Anschrift') limit 1),
      case when exists (select 1 from gewatec_roh p join t_ap a on a.ap = p.daten->>'AuftragsPosition'
                        where p.quelle = 'vAuftragsPosition' and p.daten->>'AuftragsIDIntern' = t.nr and a.rahmen) then 'rahmen' else 'einzel' end,
      'offen', coalesce(gw_d(t.kd->>'Auftragsdatum'), gw_d(t.pd->>'Auftragsdatum'), current_date),
      jsonb_strip_nulls(jsonb_build_object('gewatec', coalesce(t.kd, '{}'::jsonb), 'ihre_nr', nullif(t.pd->>'BestellNr', ''),
        'ihre_datum', gw_d(t.pd->>'BestellDatum')::text, 'zeichen', nullif(t.pd->>'BestellZeichen', ''),
        'aus_abgleich', current_date::text,
        'anschrift', (select jsonb_build_object('name', l.daten->>'Name1', 'strasse', l.daten->>'Strasse', 'plz', l.daten->>'Haus_PLZ', 'ort', l.daten->>'Ort')
                      from gewatec_roh l where l.quelle = 'vKundenLieferanschrift'
                        and l.daten->>'Anschrift' = coalesce(t.kd->>'VersandAnschrift', t.pd->>'VersandAnschrift') limit 1)))
    from t_au t
      returning nr as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('auftraege_neu', n); if n > 0 then det := det || jsonb_build_object('auftraege_neu', liste); end if;
    insert into erp_positionen (beleg_id, pos, artikel_id, text, menge, einheit, preis, termin, termin_kw, daten)
    select b.id, coalesce(gw_n(p.daten->>'AuftragsPosNr')::int, 1),
      (select a.id from erp_artikel a where a.daten->>'gewatec_id' = p.daten->>'ArtikelID' limit 1),
      p.daten->>'Beschreibung', coalesce(o.menge, trim_scale(gw_n(p.daten->>'Menge'))), coalesce(nullif(p.daten->>'kuerzel', ''), 'Stk'),
      gw_n(p.daten->>'Preis'), o.termin, to_char(o.termin, 'IW/IY'),
      jsonb_strip_nulls(jsonb_build_object('pe', gw_pe(p.daten->>'PreisPro'), 'idx', coalesce(p.daten->>'Zeichnungsindex', ''),
        'abrufe', o.abrufe, 'lieferungen_gw', o.lieferungen, 'gewatec', p.daten))
    from gewatec_roh p
    join t_au t on t.nr = p.daten->>'AuftragsIDIntern'
    join erp_belege b on b.typ = 'auftrag' and b.nr = t.nr
    left join t_ap o on o.ap = p.daten->>'AuftragsPosition'
    where p.quelle = 'vAuftragsPosition'
      and not exists (select 1 from erp_positionen q where q.beleg_id = b.id and q.daten->'gewatec'->>'AuftragsPosition' = p.daten->>'AuftragsPosition');
  end if;

  -- 3. Offene Bestellungen, Einzel- und Rahmenbestellungen (Wunsch Patrick 2. Dezember 2026: „bestellungen welche
  --    im gewatec offen sind als richtige bestellungen übernehmen“, „dort gibt es auch rahmenbestellungen und
  --    einzelbestellungen“).
  --    Offen = Position nicht erledigt, Bestellung nicht deaktiviert, und es kommt noch etwas:
  --    - mit offenen Liefertermin(en): offene Menge = Summe der offenen Termine. Ein Termin „auf Abruf“
  --      (Abruf = 1 oder 31.12.) macht daraus eine Rahmenbestellung mit Lieferplan, wie bei den Aufträgen.
  --    - ohne offenen Termin: bestellte Menge minus Wareneingänge im Gewatec (erp_belege_gewatec).
  --      Die Liefermenge im Gewatec ist nicht die gelieferte Menge (sie steht meist gleich der Menge),
  --      darum nahm die frühere Regel „Liefermenge < Menge“ fast keine Rohmaterial-Bestellung mit.
  --    Die Position bekommt als Menge die noch offene Menge, die ursprüngliche steht in daten.bestellt.
  create temp table t_bf on commit drop as
    select daten->>'BestellPosition' bp, gw_d(daten->>'Faelligkeitsdatum') t,
      trim_scale(coalesce(gw_n(daten->>'AngezeigteMenge'), gw_n(daten->>'Faelligkeitsmenge'), 0)) m,
      coalesce(daten->>'Bemerkung', '') bem,
      (daten->>'Abruf' = '1' or to_char(gw_d(daten->>'Faelligkeitsdatum'), 'MM-DD') = '12-31') ab
    from (select distinct on (daten->>'BestellFaelligkeitspos') daten from gewatec_roh
          where quelle = 'vBestellLieferFaelligkeit' and daten->>'Aktuell' = '1' and coalesce(daten->>'Erledigt', '0') = '0'
          order by daten->>'BestellFaelligkeitspos', am desc) x;
  create temp table t_bfa on commit drop as
    select bp,
      jsonb_agg(case when ab then jsonb_build_object('kw', '', 'bis', t::text, 'abruf', true, 'menge', m, 'termin', '', 'bemerkung', bem)
        else jsonb_build_object('kw', to_char(t, 'IW/IY'), 'menge', m, 'termin', t::text, 'bemerkung', bem) end order by ab, t) abrufe,
      sum(m) menge, coalesce(min(t) filter (where not ab), min(t)) termin, bool_or(ab) rahmen
    from t_bf where m > 0 group by bp;
  create temp table t_bp on commit drop as
    select p.d, p.artikel_id, p.idx, p.einheit, p.fremd, p.kd, p.datum,
      trim_scale(coalesce(f.menge, greatest(gw_n(p.d->>'Menge') - coalesce(w.da, 0), 0))) offen,
      coalesce(f.abrufe, '[]'::jsonb) abrufe, f.termin, coalesce(f.rahmen, false) rahmen, f.bp is not null mit_termin
    from (select distinct on (r.daten->>'BestellPosition') r.daten d, a.id artikel_id, a.idx, a.einheit, a.art = 'hofer' fremd,
            k.daten kd, gw_d(k.daten->>'Bestelldatum') datum
          from gewatec_roh r join erp_artikel a on a.daten->>'gewatec_id' = r.daten->>'ArtikelID'
          left join gewatec_roh k on k.quelle = 'vBestellung' and k.daten->>'Bestellung' = r.daten->>'Bestellung'
          where r.quelle = 'vBestellPosition' and r.daten->>'Erledigt' = '0' and coalesce(k.daten->>'Deaktiv', '0') = '0'
          order by r.daten->>'BestellPosition', r.am desc, k.am desc) p
    left join t_bfa f on f.bp = p.d->>'BestellPosition'
    left join lateral (select sum(v.menge) da from erp_belege_gewatec v
       where v.typ = 'wareneingang' and v.nr = p.d->>'BestellIDIntern'
         and (v.daten->>'pos')::numeric = gw_n(p.d->>'BestellPosNr')
         -- nur echte Eingänge mit Lagerbuchung: Zeilen „WE-<hash>“ ohne Datum kamen aus der Verlaufs-Übernahme
         -- (vReEingangBe ohne Lagerbewegung, Menge = Bestellmenge) und hätten offene Bestellungen als geliefert gezählt
         and v.gw_key not like 'WE-%' and v.datum is not null) w on true;
  delete from t_bp where offen <= 0;
  if (select count(*) from t_bp) < 5 then
    hinweise := hinweise || 'Bestellungen übersprungen: zu wenige offene Bestellpositionen geliefert'::text;
  else
    -- neue Bestellungen: alle offenen der letzten 12 Monate und ältere, die noch einen offenen Liefertermin haben.
    -- Ältere ohne Termin und ohne Wareneingang (vor allem 2022/2023) sind im Gewatec nur nie abgeschlossen worden.
    with x as (insert into erp_belege (typ, nr, partner_id, art, status, datum, daten)
    select distinct on (p.d->>'BestellIDIntern') 'bestellung', p.d->>'BestellIDIntern',
      (select pa.id from erp_partner pa join gewatec_anschrift_lieferant m on m.lieferant = pa.daten->>'gewatec_id'
        where pa.art = 'lieferant' and m.anschrift = coalesce(p.kd->>'Anschrift', p.d->>'Anschrift') limit 1),
      case when exists (select 1 from t_bp r where r.rahmen and r.d->>'BestellIDIntern' = p.d->>'BestellIDIntern') then 'rahmen' else 'einzel' end,
      'offen', coalesce(p.datum, current_date),
      jsonb_strip_nulls(jsonb_build_object('quelle', 'Gewatec-Abgleich ' || to_char(current_date, 'DD.MM.YYYY'),
        'fremdleistung', case when exists (select 1 from t_bp f where f.fremd and f.d->>'BestellIDIntern' = p.d->>'BestellIDIntern') then true end,
        'gewatec', coalesce(p.kd, '{}'::jsonb), 'zeichen', p.kd->>'UnsereZeichen'))
    from t_bp p
    where exists (select 1 from t_bp r where r.d->>'BestellIDIntern' = p.d->>'BestellIDIntern'
                  and (r.mit_termin or coalesce(r.datum, current_date) >= current_date - 365))
      and not exists (select 1 from erp_belege b where b.typ = 'bestellung' and b.nr = p.d->>'BestellIDIntern')
    order by p.d->>'BestellIDIntern'
      returning nr as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('bestellungen_neu', n); if n > 0 then det := det || jsonb_build_object('bestellungen_neu', liste); end if;
    insert into erp_positionen (beleg_id, pos, artikel_id, text, menge, einheit, preis, termin, termin_kw, daten)
    select b.id, coalesce(gw_n(p.d->>'BestellPosNr')::int, 1) * 10, p.artikel_id, p.d->>'artikelcode',
      p.offen, coalesce(nullif(p.d->>'lieferkuerzel', ''), p.einheit, 'Stk'), gw_n(p.d->>'Preis'),
      p.termin, to_char(p.termin, 'IW/IY'),
      jsonb_build_object('pe', coalesce(gw_n(p.d->>'PEinheit'), 1), 'idx', coalesce(p.idx, ''), 'abrufe', p.abrufe,
        'gewatec', p.d, 'bestellt', trim_scale(gw_n(p.d->>'Menge')), 'geliefert_gewatec', 0)
        || case when p.fremd then '{"fremdleistung": true}'::jsonb else '{}'::jsonb end
    from t_bp p
    join erp_belege b on b.typ = 'bestellung' and b.nr = p.d->>'BestellIDIntern' and b.daten ? 'gewatec'
    where not exists (select 1 from erp_positionen q where q.beleg_id = b.id and q.pos = coalesce(gw_n(p.d->>'BestellPosNr')::int, 1) * 10);
    -- offene Gewatec-Positionen nachführen (Menge, Termin, Lieferplan), solange im HOFER-ERP noch nichts eingebucht ist
    with x as (update erp_positionen p set menge = o.offen, termin = o.termin, termin_kw = to_char(o.termin, 'IW/IY'),
      daten = p.daten || jsonb_build_object('abrufe', o.abrufe)
    from t_bp o, erp_belege b
    where b.id = p.beleg_id and b.typ = 'bestellung' and b.status = 'offen' and b.daten ? 'gewatec'
      and p.daten->'gewatec'->>'BestellPosition' = o.d->>'BestellPosition'
      and not exists (select 1 from erp_bewegungen m where m.position_id = p.id)
      and (p.menge is distinct from o.offen or p.termin is distinct from o.termin
           or coalesce(p.daten->'abrufe', '[]'::jsonb) is distinct from o.abrufe)
      returning b.nr || ' Pos. ' || p.pos as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('bestellpositionen_nachgefuehrt', n); if n > 0 then det := det || jsonb_build_object('bestellpositionen_nachgefuehrt', liste); end if;
    -- Rahmen oder Einzel nach dem Gewatec
    update erp_belege b set art = case when exists (select 1 from t_bp o where o.rahmen and o.d->>'BestellIDIntern' = b.nr) then 'rahmen' else 'einzel' end,
      geaendert_am = now()
    where b.typ = 'bestellung' and b.status = 'offen' and b.daten ? 'gewatec'
      and exists (select 1 from t_bp o where o.d->>'BestellIDIntern' = b.nr)
      and b.art is distinct from case when exists (select 1 from t_bp o where o.rahmen and o.d->>'BestellIDIntern' = b.nr) then 'rahmen' else 'einzel' end;
    -- im Gewatec erledigt → abgeschlossen
    with x as (update erp_belege b set status = 'abgeschlossen', geaendert_am = now()
    where b.typ = 'bestellung' and b.status = 'offen' and b.daten ? 'gewatec'
      and exists (select 1 from erp_positionen p where p.beleg_id = b.id and p.daten->'gewatec' ? 'BestellPosition')
      and not exists (select 1 from erp_positionen p join t_bp o on o.d->>'BestellPosition' = p.daten->'gewatec'->>'BestellPosition' where p.beleg_id = b.id)
      returning b.nr as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('bestellungen_abgeschlossen', n); if n > 0 then det := det || jsonb_build_object('bestellungen_abgeschlossen', liste); end if;
  end if;

  -- 4. Lagerbestand: nur der Unterschied zum letzten Gewatec-Stand wird gebucht
  create temp table t_lb on commit drop as
    select daten->>'Lagerbestand' lb, daten->>'ArtikelID' gw_artikel, gw_n(daten->>'Rest') rest, daten->>'kuerzel' kuerzel,
      nullif(trim(daten->>'Bemerkung'), '') bemerkung, coalesce(daten->>'Zeichnungsindex', '') idx
    from gewatec_roh where quelle = 'vLagerbestand' and coalesce(gw_n(daten->>'Rest'), 0) > 0;
  if (select count(*) from t_lb) < 100 then
    hinweise := hinweise || 'Lager übersprungen: zu wenige Lagerbestände geliefert'::text;
  elsif not exists (select 1 from gewatec_lager_stand) then
    -- ohne früheren Stand nichts buchen, nur merken
    insert into gewatec_lager_stand (lb, gw_artikel, rest, kuerzel, bemerkung, idx) select lb, gw_artikel, rest, kuerzel, bemerkung, idx from t_lb;
    hinweise := hinweise || 'Lager: erster Stand gemerkt, noch nichts gebucht'::text;
  else
    -- Lagerplatz wie bei der Übernahme: Rohmaterial nach Lagerort, Fertigteile nach Bemerkung
    create temp table t_ld on commit drop as
      select coalesce(n.lb, s.lb) lb, coalesce(n.gw_artikel, s.gw_artikel) gw_artikel, coalesce(n.rest, 0) - coalesce(s.rest, 0) delta,
        coalesce(n.kuerzel, s.kuerzel) kuerzel, coalesce(n.bemerkung, s.bemerkung) bemerkung, coalesce(n.idx, s.idx, '') idx, s.lager_id
      from t_lb n full join gewatec_lager_stand s on s.lb = n.lb
      where coalesce(n.rest, 0) <> coalesce(s.rest, 0) or s.lb is null;
    update t_ld set lager_id = (
      select l.id from erp_lager l
      where l.lagerart = case t_ld.kuerzel when 'FL' then 'FL' when 'HFL' then 'HFL' when 'Reserviert' then 'FL' when 'Sperrlager' then 'SPL' else 'RM' end
        and (case when t_ld.kuerzel in ('FL', 'HFL', 'Reserviert', 'Sperrlager') then l.platz = t_ld.bemerkung else l.platz = t_ld.kuerzel end)
      limit 1) where lager_id is null;
    update t_ld set lager_id = (select l.id from erp_lager l where l.lagerart = case t_ld.kuerzel when 'HFL' then 'HFL' when 'Sperrlager' then 'SPL'
        when 'FL' then 'FL' when 'Reserviert' then 'FL' else 'RM' end
      order by (l.platz in ('Allgemein', t_ld.kuerzel)) desc, l.platz limit 1) where lager_id is null;
    with x as (insert into erp_bewegungen (artikel_id, lager_id, charge, menge, art, herkunft, notiz, am, idx)
    select a.id, t.lager_id, 'GEWATEC', t.delta, 'korrektur', 'Gewatec Abgleich',
      'Abgleich mit Gewatec' || coalesce(' · ' || t.bemerkung, ''), now(), t.idx
    from t_ld t join lateral (select id from erp_artikel a where a.daten->>'gewatec_id' = t.gw_artikel limit 1) a on true
    where t.delta <> 0 and t.lager_id is not null
      returning coalesce((select a2.nr from erp_artikel a2 where a2.id = artikel_id), '?') || ' ' || case when menge > 0 then '+' else '' end || trim_scale(menge) as e)
    select count(*), coalesce(jsonb_agg(x.e), '[]') into n, liste from x;
    z := z || jsonb_build_object('lagerbuchungen', n); if n > 0 then det := det || jsonb_build_object('lagerbuchungen', liste); end if;
    delete from gewatec_lager_stand s where not exists (select 1 from t_lb n where n.lb = s.lb);
    insert into gewatec_lager_stand (lb, gw_artikel, rest, kuerzel, bemerkung, idx, lager_id)
    select n.lb, n.gw_artikel, n.rest, n.kuerzel, n.bemerkung, n.idx, (select t.lager_id from t_ld t where t.lb = n.lb) from t_lb n
    on conflict (lb) do update set rest = excluded.rest, kuerzel = excluded.kuerzel, bemerkung = excluded.bemerkung, idx = excluded.idx,
      lager_id = coalesce(excluded.lager_id, gewatec_lager_stand.lager_id);
  end if;

  -- 5. Gewatec-Verlauf (wie gewatec/belege-verlauf.py vom 28. November 2026)
  create temp table t_v (like erp_belege_gewatec including defaults) on commit drop;
  -- Bestellungen
  insert into t_v (gw_key, typ, nr, datum, partner_art, gw_partner, gw_artikel, text, menge, einheit, preis, preis_pro, betrag, erledigt, charge, bezug, ihre_nr, daten)
  select 'BE' || (p.daten->>'BestellPosition'), 'bestellung', p.daten->>'BestellIDIntern', gw_d(k.daten->>'Bestelldatum'), 'lieferant',
    (select m.lieferant::int from gewatec_anschrift_lieferant m where m.anschrift = coalesce(k.daten->>'Anschrift', p.daten->>'Anschrift')),
    gw_n(p.daten->>'ArtikelID')::int, trim(p.daten->>'Beschreibung'), gw_n(p.daten->>'Menge'), trim(p.daten->>'kuerzel'),
    gw_n(p.daten->>'Preis'), gw_pe(p.daten->>'PreisPro'),
    round(gw_n(p.daten->>'Menge') * gw_n(p.daten->>'Preis') / gw_pe(p.daten->>'PreisPro'), 2), p.daten->>'Erledigt' = '1',
    coalesce(trim(p.daten->>'ChargeIntern'), ''), '', coalesce(trim(p.daten->>'Bestaetigungsnr'), ''),
    jsonb_strip_nulls(jsonb_build_object('pos', gw_n(p.daten->>'BestellPosNr')::int, 'geliefert', gw_n(p.daten->>'Liefermenge'),
      'bestaetigt', gw_d(p.daten->>'Bestaetigungsdatum'), 'zeichnung_idx', nullif(trim(p.daten->>'Zeichnungsindex'), '')))
  from gewatec_roh p left join gewatec_roh k on k.quelle = 'vBestellung' and k.daten->>'Bestellung' = p.daten->>'Bestellung'
  where p.quelle = 'vBestellPosition';
  -- Wareneingänge
  insert into t_v (gw_key, typ, nr, datum, partner_art, gw_partner, gw_artikel, text, menge, einheit, preis, preis_pro, betrag, charge, bezug, ihre_nr, daten)
  select distinct on (w.daten) 'WE' || (w.daten->>'lagerbewegung') || '-' || left(md5(w.daten::text), 12), 'wareneingang', w.daten->>'BestellIDIntern',
    coalesce(gw_d(w.daten->>'buchung'), gw_d(w.daten->>'lieferscheindatumlieferant')), 'lieferant', gw_n(w.daten->>'lieferantenstamm')::int,
    gw_n(w.daten->>'ArtikelID')::int, trim(w.daten->>'BestellposTextZeile1'), gw_n(w.daten->>'BuchungsMenge'),
    coalesce((select v.einheit from erp_belege_gewatec v where v.typ = 'bestellung' and v.nr = w.daten->>'BestellIDIntern' limit 1), ''),
    gw_n(w.daten->>'Preis'), gw_pe(w.daten->>'PPro'),
    round(gw_n(w.daten->>'BuchungsMenge') * gw_n(w.daten->>'Preis') / gw_pe(w.daten->>'PPro'), 2), '', w.daten->>'BestellIDIntern',
    coalesce(trim(w.daten->>'lieferscheinnrlieferant'), ''),
    jsonb_strip_nulls(jsonb_build_object('pos', gw_n(w.daten->>'BestellPosNr')::int, 'ls_datum', gw_d(w.daten->>'lieferscheindatumlieferant'),
      'bemerkung', nullif(trim(w.daten->>'Bemerkung'), '')))
  from gewatec_roh w where w.quelle = 'vReEingangBe' and coalesce(w.daten->>'lagerbewegung', '') <> '';
  -- Aufträge
  insert into t_v (gw_key, typ, nr, datum, partner_art, gw_partner, gw_artikel, text, menge, einheit, preis, preis_pro, betrag, charge, bezug, ihre_nr, daten)
  select 'AU' || (p.daten->>'AuftragsPosition'), 'auftrag', p.daten->>'AuftragsIDIntern', gw_d(p.daten->>'Auftragsdatum'), 'kunde',
    (select k.ks::int from t_kunde k where k.a = p.daten->>'Anschrift'), gw_n(p.daten->>'ArtikelID')::int, trim(p.daten->>'Beschreibung'),
    gw_n(p.daten->>'Menge'), trim(p.daten->>'kuerzel'), gw_n(p.daten->>'Preis'), gw_pe(p.daten->>'PreisPro'), gw_n(p.daten->>'summe'),
    coalesce(trim(p.daten->>'ChargeExtern'), ''), '', coalesce(trim(p.daten->>'BestellNr'), ''),
    jsonb_strip_nulls(jsonb_build_object('pos', gw_n(p.daten->>'AuftragsPosNr')::int, 'bestelldatum', gw_d(p.daten->>'BestellDatum')))
  from gewatec_roh p where p.quelle = 'vAuftragsPosition';
  -- Lieferscheine (die Ansicht wiederholt Positionen je Lieferplan: nur einmal)
  -- Seit 29.11.2026 mit Preis und Betrag aus der Auftragsposition und erledigt = verrechnet: nicht erledigt
  -- ist eine Position ohne Faktura-Datum, deren Kopf nicht „ohne Berechnung“ ist. So rechnet auch die
  -- Gewatec-Umsatzentwicklung „Umsatz (geliefert)“ (Liefermenge × Preis / Preiseinheit, geprüft: Nov. 2'059.72).
  insert into t_v (gw_key, typ, nr, datum, partner_art, gw_partner, gw_artikel, text, menge, einheit, preis, preis_pro, betrag, erledigt, charge, bezug, ihre_nr, daten)
  select distinct on (p.daten->>'LieferscheinPosition') 'LS' || (p.daten->>'LieferscheinPosition'), 'lieferschein', k.daten->>'LieferscheinIDIntern',
    gw_d(k.daten->>'Lieferscheindatum'), 'kunde', gw_n(k.daten->>'Kundenstamm')::int, gw_n(p.daten->>'ArtikelID')::int, trim(p.daten->>'Beschreibung'),
    gw_n(p.daten->>'Menge'),
    coalesce(ap.daten->>'kuerzel', (select v.einheit from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition')), ''),
    coalesce(gw_n(ap.daten->>'Preis'), (select v.preis from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition'))),
    (case when ap.daten is not null then gw_pe(ap.daten->>'PreisPro') else (select v.preis_pro from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition')) end),
    round(coalesce(gw_n(p.daten->>'Liefermenge'), gw_n(p.daten->>'Menge'), 0)
      * coalesce(gw_n(ap.daten->>'Preis'), (select v.preis from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition')), 0)
      / coalesce(case when ap.daten is not null then gw_pe(ap.daten->>'PreisPro') else (select v.preis_pro from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition')) end, 1), 2),
    coalesce(p.daten->>'FaktuDatum', '') <> '' or coalesce(k.daten->>'OhneBerechnung', '0') = '1',
    coalesce(trim(p.daten->>'Chargennummer'), ''),
    coalesce(au.daten->>'AuftragsIDIntern', ap.daten->>'AuftragsIDIntern', (select v.nr from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition')), ''),
    coalesce(ap.daten->>'BestellNr', (select v.ihre_nr from erp_belege_gewatec v where v.gw_key = 'AU' || (p.daten->>'AuftragsPosition')), ''),
    jsonb_strip_nulls(jsonb_build_object('pos', gw_n(p.daten->>'LieferscheinPosNr')::int, 'faktu', gw_d(p.daten->>'FaktuDatum'),
      'ohne_berechnung', case when k.daten->>'OhneBerechnung' = '1' then true end))
  from gewatec_roh p
  join gewatec_roh k on k.quelle = 'vLieferscheinKopf' and k.daten->>'Lieferscheinkopf' = p.daten->>'Lieferscheinkopf'
  left join gewatec_roh ap on ap.quelle = 'vAuftragsPosition' and ap.daten->>'AuftragsPosition' = p.daten->>'AuftragsPosition'
  left join gewatec_roh au on au.quelle = 'vAuftrag' and au.daten->>'Auftrag' = p.daten->>'Auftrag'
  where p.quelle = 'vLieferscheinPosition'
  order by p.daten->>'LieferscheinPosition';
  -- Rechnungen und Gutschriften
  insert into t_v (gw_key, typ, nr, datum, partner_art, gw_partner, gw_artikel, text, menge, einheit, preis, preis_pro, betrag, bezug, ihre_nr, daten)
  select 'RE' || (p.daten->>'RechnungsPosition'), case when k.daten->>'Gutschrift' = '1' then 'gutschrift' else 'rechnung' end,
    coalesce(nullif(p.daten->>'RechnungsIDIntern', ''), k.daten->>'RechnungsIDIntern'), gw_d(k.daten->>'Rechnungsdatum'), 'kunde',
    gw_n(k.daten->>'Kundenstamm')::int, gw_n(p.daten->>'ArtikelID')::int, trim(p.daten->>'Beschreibung'), gw_n(p.daten->>'Menge'),
    trim(p.daten->>'Kuerzel'), gw_n(p.daten->>'Preis'), gw_pe(p.daten->>'PreisPro'), gw_n(p.daten->>'kundensumme'),
    coalesce(p.daten->>'LSID', ''), coalesce(trim(p.daten->>'Bestellnr'), ''),
    jsonb_strip_nulls(jsonb_build_object('pos', gw_n(p.daten->>'RechnungsPosNr')::int, 'auftrag', nullif(trim(p.daten->>'ABID'), ''),
      'storniert', case when p.daten->>'Storniert' = '1' or k.daten->>'Storniert' = '1' then true end))
  from gewatec_roh p join gewatec_roh k on k.quelle = 'vRechnungskopf' and k.daten->>'Rechnungskopf' = p.daten->>'Rechnungskopf'
  where p.quelle = 'vRechnungsposition';
  -- Porto und Verpackung stehen im Rechnungskopf
  insert into t_v (gw_key, typ, nr, datum, partner_art, gw_partner, text, menge, einheit, preis, preis_pro, betrag, daten)
  select 'RK' || (k.daten->>'Rechnungskopf'), case when k.daten->>'Gutschrift' = '1' then 'gutschrift' else 'rechnung' end,
    k.daten->>'RechnungsIDIntern', gw_d(k.daten->>'Rechnungsdatum'), 'kunde', gw_n(k.daten->>'Kundenstamm')::int, 'Porto und Verpackung', 1, '',
    coalesce(gw_n(k.daten->>'hausporto'), 0) + coalesce(gw_n(k.daten->>'hausverpackung'), 0), 1,
    coalesce(gw_n(k.daten->>'hausporto'), 0) + coalesce(gw_n(k.daten->>'hausverpackung'), 0), '{"pos": 999, "nebenkosten": true}'::jsonb
  from gewatec_roh k where k.quelle = 'vRechnungskopf' and coalesce(k.daten->>'Storniert', '0') <> '1'
    and coalesce(gw_n(k.daten->>'hausporto'), 0) + coalesce(gw_n(k.daten->>'hausverpackung'), 0) <> 0;

  update t_v v set partner = coalesce(p.name, ''), partner_id = p.id from erp_partner p
   where p.art = v.partner_art and p.daten->>'gewatec_id' = v.gw_partner::text;
  update t_v v set artikel_id = a.id, artikelcode = a.nr from erp_artikel a where a.daten->>'gewatec_id' = v.gw_artikel::text;
  -- ein Wareneingang mit geänderten Angaben bekommt einen neuen Schlüssel: den alten entfernen
  delete from erp_belege_gewatec g using t_v v
   where v.typ = 'wareneingang' and g.typ = 'wareneingang' and g.gw_key <> v.gw_key
     and split_part(g.gw_key, '-', 1) = split_part(v.gw_key, '-', 1)
     and not exists (select 1 from t_v v2 where v2.gw_key = g.gw_key);
  insert into erp_belege_gewatec (gw_key, typ, nr, datum, partner_art, gw_partner, partner, partner_id, gw_artikel, artikelcode, artikel_id,
    text, menge, einheit, preis, preis_pro, betrag, erledigt, charge, bezug, ihre_nr, daten)
  select distinct on (gw_key) gw_key, typ, coalesce(nr, ''), datum, partner_art, gw_partner, coalesce(partner, ''), partner_id, gw_artikel,
    coalesce(artikelcode, ''), artikel_id, coalesce(text, ''), menge, coalesce(einheit, ''), preis, preis_pro, betrag, erledigt,
    coalesce(charge, ''), coalesce(bezug, ''), coalesce(ihre_nr, ''), coalesce(daten, '{}'::jsonb)
  from t_v where gw_key is not null order by gw_key
  on conflict (gw_key) do update set typ = excluded.typ, nr = excluded.nr, datum = excluded.datum, partner_art = excluded.partner_art,
    gw_partner = excluded.gw_partner, partner = excluded.partner, partner_id = excluded.partner_id, gw_artikel = excluded.gw_artikel,
    artikelcode = excluded.artikelcode, artikel_id = excluded.artikel_id, text = excluded.text, menge = excluded.menge,
    einheit = excluded.einheit, preis = excluded.preis, preis_pro = excluded.preis_pro, betrag = excluded.betrag,
    erledigt = excluded.erledigt, charge = excluded.charge, bezug = excluded.bezug, ihre_nr = excluded.ihre_nr, daten = excluded.daten
  where (erp_belege_gewatec.*) is distinct from (excluded.*);
  get diagnostics n = row_count; z := z || jsonb_build_object('verlauf_geaendert', n);

  -- 5b. Neue Lieferscheine, Rechnungen und Gutschriften als echte Belege (seit 3. Dezember 2026, gw_belege_echt)
  d := gw_belege_echt();
  z := z || (d->'zahlen'); det := det || (d->'details');
  hinweise := hinweise || array(select jsonb_array_elements_text(d->'hinweise'));

  -- 6. Neue Kalkulationen
  for v_nr in select distinct r.daten->>'Kalkulationsnummer' from gewatec_roh r where r.quelle = 'tblKLKKopf'
      and not exists (select 1 from kalkulationen x where x.nr = r.daten->>'Kalkulationsnummer') loop
    d := gw_kalk_bauen(v_nr);
    if d is null then continue; end if;
    k := d->'winkalk'->'kopf';
    begin dt := coalesce(nullif(k->>'SaveDateTime', '')::timestamptz, nullif(k->>'UnserErstellungsdatum', '')::timestamptz, now());
    exception when others then dt := now(); end;
    insert into kalkulationen (nr, kunde, artikel, daten, winkalk, vorschau, erstellt_am, geaendert_am)
    values (v_nr, d->'kopf'->>'kunde', d->'kopf'->>'artikel', d - 'winkalk', d->'winkalk',
      jsonb_build_object('mengen', coalesce((select jsonb_agg((s->>'menge')::numeric order by o) from jsonb_array_elements(d->'staffeln') with ordinality t(s, o)
                where coalesce(nullif(s->>'menge', ''), '0')::numeric > 0), '[]'::jsonb),
        'preis', nullif(d->'staffeln'->0->>'angebot', '')::numeric, 'waehrung', 'CHF', 'pe', coalesce(nullif(d->'preis'->>'pe', '')::int, 1)), dt, dt);
    z := z || jsonb_build_object('kalkulationen_neu', coalesce((z->>'kalkulationen_neu')::int, 0) + 1);
    kalk_neu := kalk_neu || to_jsonb(v_nr);
  end loop;

  -- 6b. In WinKalk geänderte Kalkulationen nachziehen
  liste := gw_kalk_nachziehen();
  if jsonb_array_length(liste) > 0 then
    z := z || jsonb_build_object('kalkulationen_geaendert', jsonb_array_length(liste));
    det := det || jsonb_build_object('kalkulationen_geaendert', liste);
  end if;

  z := jsonb_build_object('am', now(), 'ok', true, 'zahlen', z, 'hinweise', to_jsonb(hinweise),
    'geliefert', (select jsonb_object_agg(x.quelle, x.anz) from (select quelle, count(*) anz from gewatec_roh group by quelle) x));
  if jsonb_array_length(kalk_neu) > 0 then det := det || jsonb_build_object('kalkulationen_neu', kalk_neu); end if;
  insert into app_config (schluessel, wert) values ('gewatec_abgleich', z::text)
  on conflict (schluessel) do update set wert = excluded.wert;
  -- Liste „Letzte Aktualisierungen“ im HOFER-ERP: nur Läufe, die etwas geändert haben
  -- (Festplatte schonen: kein Eintrag alle 15 Minuten ohne Änderung)
  if det <> '{}'::jsonb or (z->'zahlen'->>'verlauf_geaendert')::int > 0 then
    insert into gewatec_abgleich_log (ok, zahlen, details, hinweise) values (true, z->'zahlen', det, to_jsonb(hinweise));
  end if;
  return z;
end $$;

notify pgrst, 'reload schema';
select case when exists (select 1 from pg_proc where proname = 'gw_kalk_nachziehen') then 'ok' else 'FEHLT' end as probe;
