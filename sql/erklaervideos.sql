-- =================================================================
--  ERKLÄRVIDEOS (seit 1.1307.0, Wunsch Patrick 18. Dezember 2026:
--  „bringe beide Videos ins HoferTool bei jeder Anmeldung und auf die
--  Startseite zum Ansehen, bis ‚nicht mehr anzeigen‘ gedrückt wird“)
--
--  Eigene Ablage „erklaervideos“, NICHT öffentlich: Das Repository ist
--  öffentlich und die Technik-Fassung zeigt interne Details. Lesen nur
--  angemeldete eigene Leute (ohne Externe), hochladen und ersetzen nur
--  Admins. Die App holt die Videos mit einer befristeten Adresse.
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('erklaervideos', 'erklaervideos', false, 209715200)
on conflict (id) do update set public = false, file_size_limit = 209715200;

drop policy if exists "erklaervideos lesen" on storage.objects;
create policy "erklaervideos lesen" on storage.objects for select to authenticated
  using (bucket_id = 'erklaervideos' and (select public.darf_lesen()) and not (select public.ist_extern()));

drop policy if exists "erklaervideos hochladen" on storage.objects;
create policy "erklaervideos hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'erklaervideos' and (select public.meine_rolle()) = 'admin');

drop policy if exists "erklaervideos aendern" on storage.objects;
create policy "erklaervideos aendern" on storage.objects for update to authenticated
  using (bucket_id = 'erklaervideos' and (select public.meine_rolle()) = 'admin');

drop policy if exists "erklaervideos loeschen" on storage.objects;
create policy "erklaervideos loeschen" on storage.objects for delete to authenticated
  using (bucket_id = 'erklaervideos' and (select public.meine_rolle()) = 'admin');

notify pgrst, 'reload schema';

select case when exists (select 1 from storage.buckets where id = 'erklaervideos' and not public)
  and (select count(*) from pg_policies where schemaname = 'storage' and policyname like 'erklaervideos %') = 4
  then 'ok' else 'FEHLT' end as probe;
