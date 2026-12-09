-- =================================================================
--  UNTERPOSITIONEN IM AUFTRAG (HOFER-ERP), seit 1.1130.0
--
--  Wunsch Patrick 9. Dezember 2026: „im gewatec haben wir die möglichkeit
--  unterpositionen zu erstellen. z.B. für einmalige werkzeugkosten. diese
--  werden dann aber beim beliefern von mehreren fälligkeit pro
--  auftragsposition nur einmal verrechnet.“
--
--  Was das macht, einfach erklärt:
--  - Die Unterpositionen stehen an der Auftragsposition in
--    erp_positionen.daten.unterpos (Liste: nr, text, menge, preis, pe,
--    art 'einmalig' oder 'einheit', berechnet, gw = Nummer im Gewatec).
--    Keine neue Tabelle, keine neue Spalte.
--  - gewatec_unterpos() hängt die Unterpositionen aus dem Gewatec
--    (gewatec_roh, Ansicht vAuftragsUnterPosition) an die übernommenen
--    Auftragspositionen. Neue kommen dazu, bei bestehenden wird nur
--    „schon verrechnet“ nachgeführt; was im HOFER-ERP geändert oder
--    von Hand dazugefügt wurde, bleibt.
--  - Der Gewatec-Takt ruft die Funktion nach jedem Abgleich auf.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.gewatec_unterpos()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (select gw_darf()) then raise exception 'keine Berechtigung'; end if;
  with gw as (
    select u.daten->>'AuftragsPosition' ap,
      jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
        'gw', u.daten->>'AuftragUnterposition',
        'nr', coalesce(nullif(u.daten->>'AuftragsUnterPosNr', '')::numeric::int, 1),
        'text', nullif(trim(coalesce(u.daten->>'Beschreibung', '')), ''),
        'menge', coalesce(nullif(u.daten->>'Menge', '')::numeric, 1),
        'preis', nullif(u.daten->>'Preis', '')::numeric,
        'pe', coalesce(nullif(nullif(u.daten->>'PreisPro', ''), '0')::numeric, 1),
        'rabatt', nullif(nullif(u.daten->>'Rabatt', '')::numeric, 0),
        -- Berechnungsart 2 = einmalig, 3 = pro gelieferte Einheit (so im Gewatec 2026)
        'art', case when u.daten->>'Berechnungsart' = '2' then 'einmalig' else 'einheit' end,
        'berechnet', u.daten->>'BereitsBerechnet' = '1'))
        order by coalesce(nullif(u.daten->>'AuftragsUnterPosNr', '')::numeric, 1)) liste
    from gewatec_roh u
    where u.quelle = 'vAuftragsUnterPosition' and coalesce(u.daten->>'AuftragsPosition', '') <> ''
    group by 1
  ), neu as (
    select p.id, p.daten,
      -- bestehende Einträge: nur „berechnet“ aus dem Gewatec nachführen
      coalesce((select jsonb_agg(case when e ? 'gw' and exists (select 1 from jsonb_array_elements(g.liste) x
                                         where x->>'gw' = e->>'gw' and (x->>'berechnet')::boolean)
                                      then e || '{"berechnet": true}' else e end)
                from jsonb_array_elements(coalesce(p.daten->'unterpos', '[]')) e), '[]')
      -- dazu die aus dem Gewatec, die noch fehlen
      || coalesce((select jsonb_agg(x) from jsonb_array_elements(g.liste) x
                   where not exists (select 1 from jsonb_array_elements(coalesce(p.daten->'unterpos', '[]')) e
                                     where e->>'gw' = x->>'gw')), '[]') liste
    from erp_positionen p
    join erp_belege b on b.id = p.beleg_id and b.typ = 'auftrag'
    join gw g on g.ap = p.daten->'gewatec'->>'AuftragsPosition'
  ), x as (
    update erp_positionen p set daten = p.daten || jsonb_build_object('unterpos', n2.liste)
    from neu n2
    where p.id = n2.id and n2.liste is distinct from coalesce(n2.daten->'unterpos', '[]')
    returning 1)
  select count(*) into n from x;
  return jsonb_build_object('positionen', n);
end $$;
grant execute on function public.gewatec_unterpos() to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'gewatec_unterpos') then 'ok' else 'FEHLT' end as probe;
