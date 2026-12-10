-- Materialzertifikate aus dem Gewatec (10. Dezember 2026)
-- Der Gewatec-Abgleich lädt Dateien mit "überschreiben, falls vorhanden" hoch.
-- Für den Ordner gewatec-fa/ in der Ablage "zeichnungen" fehlte die Erlaubnis zum
-- Überschreiben; so blieb das erste Zertifikat hängen und alle weiteren kamen nie.
-- Gefahrlos mehrfach ausführbar.

drop policy if exists "gewatec ablage aendern" on storage.objects;
create policy "gewatec ablage aendern" on storage.objects for update to authenticated
  using (bucket_id = 'zeichnungen' and (storage.foldername(name))[1] = 'gewatec-fa' and (select darf_lesen()))
  with check (bucket_id = 'zeichnungen' and (storage.foldername(name))[1] = 'gewatec-fa' and (select darf_lesen()));

-- Der Abgleich läuft mit dem Dienst-Konto (Rolle "dienst"), das kein ERP-Recht hat.
-- Es darf darum Zertifikate lesen (Stand prüfen) und neue eintragen, aber nichts ändern oder löschen.
drop policy if exists "dienst zertifikate lesen" on public.material_zertifikate;
create policy "dienst zertifikate lesen" on public.material_zertifikate for select to authenticated
  using ((select bin_dienst()));
drop policy if exists "dienst zertifikate eintragen" on public.material_zertifikate;
create policy "dienst zertifikate eintragen" on public.material_zertifikate for insert to authenticated
  with check ((select bin_dienst()) and erstellt_von = 'Gewatec');

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
  and policyname = 'gewatec ablage aendern')
  and exists (select 1 from pg_policies where tablename = 'material_zertifikate' and policyname = 'dienst zertifikate eintragen') then 'ok' else 'FEHLT' end as probe;
