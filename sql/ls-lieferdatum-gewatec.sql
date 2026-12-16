-- =================================================================
--  LIEFERDATUM BEI DEN OFFENEN GEWATEC-LIEFERSCHEINEN
--
--  Patrick 16. Dezember 2026: Lieferscheine werden teils im Voraus
--  erstellt; im HOFER-ERP gibt es seit 1.1260.0 neben dem Erstellungs-
--  datum (Spalte datum) ein Lieferdatum (daten.lieferdatum).
--
--  Im Gewatec ist „Lieferscheindatum“ das eingegebene Lieferdatum (es
--  liegt immer gleich oder nach dem Feld „Lieferdatum“, das dort das
--  Erstellungsdatum ist: gedruckt und übernommen am selben Tag).
--  Der Abgleich hatte datum = Lieferscheindatum gesetzt. Für die noch
--  offenen übernommenen Lieferscheine (2026015485/86: erstellt 14.12.,
--  Lieferung 17.12.) hier beides richtig setzen. Alte, abgeschlossene
--  bleiben, wie sie sind (Lieferdatum = datum).
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

update erp_belege set
    daten = daten || jsonb_build_object('lieferdatum', (daten->'gewatec'->>'Lieferscheindatum')::date::text),
    datum = (daten->'gewatec'->>'Lieferdatum')::date
  where typ = 'lieferschein' and daten ? 'aus_abgleich' and status not in ('storniert', 'abgeschlossen')
    and daten->'gewatec'->>'Lieferdatum' is not null and daten->'gewatec'->>'Lieferscheindatum' is not null
    and not daten ? 'lieferdatum';

-- Probe
select case when count(*) = 0 then 'ok' else 'FEHLT' end as probe
  from erp_belege where typ = 'lieferschein' and daten ? 'aus_abgleich' and status not in ('storniert', 'abgeschlossen')
    and daten->'gewatec'->>'Lieferscheindatum' is not null and not daten ? 'lieferdatum';
