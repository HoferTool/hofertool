-- Restmaterial: von welcher Maschine es kommt (Wunsch Patrick 31. Dezember 2026:
-- „wenn man an der Maschine Restmaterial anmeldet, soll man wissen,
-- welche Maschinen-Nr. es hat, auch nachträglich bei denen, die schon
-- bei Material stehen“).
--
-- Was es macht:
-- 1. Neue Spalte material_posten.maschine (z. B. „115“).
-- 2. Trägt sie bei den schon erfassten Resten nach: ein Rest, der beim
--    Beenden eines Auftrags gebucht wurde, entsteht in derselben Sekunde
--    wie das Ende des Auftrags; daraus kommt die Maschine.
--    Dabei werden „geändert am / von“ nicht verstellt.
-- Gefahrlos mehrfach ausführbar.

alter table public.material_posten add column if not exists maschine text;

alter table public.material_posten disable trigger material_posten_geaendert;

update public.material_posten p
   set maschine = x.nr
  from (
    select p2.id,
           (select coalesce(nullif(m.machine_number, ''), m.name)
              from public.jobs j join public.machines m on m.id = j.machine_id
             where j.ended_at between p2.erstellt_am - interval '1 minute' and p2.erstellt_am + interval '1 minute'
             order by abs(extract(epoch from j.ended_at - p2.erstellt_am))
             limit 1) as nr
      from public.material_posten p2
     where p2.maschine is null
  ) x
 where x.id = p.id and x.nr is not null;

alter table public.material_posten enable trigger material_posten_geaendert;

notify pgrst, 'reload schema';

select case when exists (select 1 from information_schema.columns
                          where table_name = 'material_posten' and column_name = 'maschine')
            then 'ok' else 'FEHLT' end as probe,
       (select count(*) from public.material_posten where maschine is not null) as mit_maschine;
