-- =================================================================
--  LIEFERSCHEIN IM GEWATEC GELÖSCHT / UMGEHÄNGT: HOFER-ERP BEREINIGEN
--
--  Patrick 16. Dezember 2026: Lieferschein 2026015488 (Faulhaber, 2'000 Stk
--  10844-0057) stand im HOFER-ERP unter Rechnungen → Verrechnen, obwohl er
--  im Gewatec „gestern vor 20:00“ verrechnet wurde.
--
--  Ursache: Im Gewatec wurde LS 2026015488 am 15.12. nach dem Abgleich um
--  15:24 gelöscht und seine Position (mit zwei weiteren) in LS 2026015487
--  eingefügt, dann zusammen auf RE 2026009638 verrechnet. Der Abgleich legte
--  Belege nur neu an: einen gelöschten Gewatec-Lieferschein liess er offen
--  stehen, und Positionen, die später zu einem schon übernommenen Lieferschein
--  dazukamen, übernahm er nicht. Seit dem Echtstart (gewatec-stopp.sql)
--  läuft der Abgleich nicht mehr, darum hier einmalig von Hand.
--
--  1. LS 2026015488 → storniert, ohne Verknüpfung zum Auftrag (sonst zählte
--     die Lieferung im Lieferplan doppelt)
--  2. LS 2026015487 bekommt die Positionen 5, 6, 7 wie im Gewatec
--  3. RE 2026009638 Pos. 5–7 zeigen auf diese Lieferschein-Positionen
--  4. veraltete Verlaufszeile LS17966 weg
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

-- 1. Gelöschter Gewatec-Lieferschein
update erp_positionen p set daten = (p.daten - 'auftrag_offen')
    || jsonb_build_object('auftrag_offen_alt', p.daten->>'auftrag_offen')
  from erp_belege b
  where b.id = p.beleg_id and b.typ = 'lieferschein' and b.nr = '2026015488' and b.daten ? 'aus_abgleich'
    and p.daten ? 'auftrag_offen';
update erp_belege b set status = 'storniert',
    daten = b.daten || jsonb_build_object('verlauf', true, 'storno_grund',
      'Im Gewatec gelöscht, Position in LS 2026015487 übernommen und mit RE 2026009638 verrechnet (Bereinigung 16.12.2026)'),
    geaendert_am = now()
  where b.typ = 'lieferschein' and b.nr = '2026015488' and b.daten ? 'aus_abgleich' and b.status <> 'storniert';

-- 2. Fehlende Positionen in LS 2026015487 (gleiche Regeln wie gw_belege_echt)
insert into erp_positionen (beleg_id, pos, artikel_id, text, menge, einheit, preis, bezug_id, daten)
select b.id, coalesce((v.daten->>'pos')::int, 1), v.artikel_id, v.text, coalesce(v.menge, 0), coalesce(nullif(v.einheit, ''), 'Stk'), v.preis,
  case when ab.status is distinct from 'offen' then ap.id end,
  jsonb_strip_nulls(jsonb_build_object('pe', coalesce(v.preis_pro, 1), 'idx', coalesce(ap.daten->>'idx', nullif(trim(r.daten->>'Zeichnungsindex'), ''), ar.idx, ''),
    'charge', nullif(v.charge, ''), 'gewatec', r.daten, 'auftrag_offen', case when ab.status = 'offen' then ap.id::text end))
from erp_belege b
join erp_belege_gewatec v on v.typ = 'lieferschein' and v.nr = b.nr
left join lateral (select x.daten from gewatec_roh x where x.quelle = 'vLieferscheinPosition'
                   and 'LS' || (x.daten->>'LieferscheinPosition') = v.gw_key order by x.id desc limit 1) r on true
left join lateral (select q.id, q.daten, q.beleg_id from erp_positionen q join erp_belege qb on qb.id = q.beleg_id and qb.typ = 'auftrag'
                   where q.daten->'gewatec'->>'AuftragsPosition' = r.daten->>'AuftragsPosition' limit 1) ap on true
left join erp_belege ab on ab.id = ap.beleg_id
left join erp_artikel ar on ar.id = v.artikel_id
where b.typ = 'lieferschein' and b.nr = '2026015487' and b.daten ? 'aus_abgleich'
  and v.gw_key in ('LS17967', 'LS17968', 'LS17969')
  and not exists (select 1 from erp_positionen q where q.beleg_id = b.id and q.pos = coalesce((v.daten->>'pos')::int, 1));

-- 3. Rechnungspositionen verknüpfen
update erp_positionen rp set bezug_id = lp.id
  from erp_belege rb, erp_belege lb, erp_positionen lp
  where rb.id = rp.beleg_id and rb.typ = 'rechnung' and rb.nr = '2026009638' and rp.bezug_id is null
    and lb.typ = 'lieferschein' and lb.nr = rp.daten->'gewatec'->>'LSID' and lp.beleg_id = lb.id
    and lp.pos::numeric = gw_n(rp.daten->'gewatec'->>'LSPosNr');

-- 4. Verlauf: Position des gelöschten Lieferscheins
delete from erp_belege_gewatec where gw_key = 'LS17966' and nr = '2026015488';

notify pgrst, 'reload schema';

-- Probe
select case when
  (select status from erp_belege where typ = 'lieferschein' and nr = '2026015488') = 'storniert'
  and (select count(*) from erp_positionen p join erp_belege b on b.id = p.beleg_id where b.typ = 'lieferschein' and b.nr = '2026015487') = 7
  and (select count(*) from erp_positionen p join erp_belege b on b.id = p.beleg_id where b.typ = 'rechnung' and b.nr = '2026009638' and p.bezug_id is null) = 0
  then 'ok' else 'FEHLT' end as probe;
