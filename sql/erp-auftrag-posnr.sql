-- Positionsnummern von Gewatec-Aufträgen wiederherstellen (1.1059.1, 4. Dezember 2026).
-- Warum: Beim Speichern eines Auftrags in der App wurden die Positionen bis 1.1059.0
-- neu als 10, 20, 30 nummeriert. Gewatec zählt bei Aufträgen 1, 2, 3; so stand z. B.
-- Auftrag 2026007073 mit nur einer Position auf «Pos. 10».
-- Was: Jede Auftragsposition mit Gewatec-Nummer (daten.gewatec.AuftragsPosNr) bekommt
-- diese Nummer zurück. Mehrfach ausführbar; ändert nur, was abweicht.
update public.erp_positionen p
   set pos = (p.daten->'gewatec'->>'AuftragsPosNr')::int
  from public.erp_belege b
 where b.id = p.beleg_id and b.typ = 'auftrag'
   and coalesce(p.daten->'gewatec'->>'AuftragsPosNr', '') ~ '^[0-9]+$'
   and p.pos is distinct from (p.daten->'gewatec'->>'AuftragsPosNr')::int;

notify pgrst, 'reload schema';

-- Probe: ok, wenn keine Auftragsposition mehr von der Gewatec-Nummer abweicht
select case when count(*) = 0 then 'ok' else 'FEHLT: ' || count(*) end as probe
  from public.erp_positionen p join public.erp_belege b on b.id = p.beleg_id
 where b.typ = 'auftrag' and coalesce(p.daten->'gewatec'->>'AuftragsPosNr', '') ~ '^[0-9]+$'
   and p.pos is distinct from (p.daten->'gewatec'->>'AuftragsPosNr')::int;
