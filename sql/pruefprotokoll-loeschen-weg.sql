-- =================================================================
--  GELÖSCHTE PRÜFPROTOKOLLE SIND GANZ WEG (seit 1.1188.0)
--
--  Patrick 11. Dezember 2026: „wenn ich als admin prüfberichte lösche, soll
--  es weg (war ein test)“.
--
--  Bisher legte der Verlauf beim Löschen eine ganze Kopie ab („Gelöschte
--  Protokolle“, wiederherstellbar). Jetzt räumt ein zweiter Auslöser nach dem
--  Verlauf (Name „…_weg“ kommt alphabetisch nach „…_verlauf“) alle Einträge
--  dieses Protokolls im Verlauf weg, auch die eben geschriebene Kopie.
--  Löschen dürfen weiterhin nur Admins (bzw. eigenes, eben angelegtes für
--  Rückgängig), Regel „loeschen“ bleibt.
--  Räumt auch die schon gelöschten Kopien weg. Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.pruefprotokoll_verlauf_weg() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.pruefprotokoll_verlauf where protokoll_id = old.id;
  return old;
end $$;

drop trigger if exists pruefprotokoll_weg on public.pruefprotokolle;
create trigger pruefprotokoll_weg after delete on public.pruefprotokolle
  for each row execute function public.pruefprotokoll_verlauf_weg();

-- Schon gelöschte: Kopie und übrige Einträge weg, wenn das Protokoll nicht mehr da ist
delete from public.pruefprotokoll_verlauf v
  where not exists (select 1 from public.pruefprotokolle p where p.id = v.protokoll_id);

notify pgrst, 'reload schema';

select 'Prüfprotokolle ganz löschen' as was,
       case when exists (select 1 from pg_trigger where tgname = 'pruefprotokoll_weg')
             and not exists (select 1 from public.pruefprotokoll_verlauf where was = 'geloescht')
            then 'ok' else 'FEHLT' end as stand;
