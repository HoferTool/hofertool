-- =================================================================
--  SICHERHEIT DEZEMBER 2026 (Sicherheitsbericht, Wunsch Patrick 11.12.2026)
--
--  Was das macht, einfach erklärt:
--  1. Wer sich selbst ein Konto anlegt (die Anmeldung war offen), bekommt
--     ein INAKTIVES Profil ohne Rechte. Neue Konten aus Supabase Studio
--     schaltet Patrick unter Einstellungen → Nutzer mit „Aktivieren“ frei.
--     HOFERTIME-Konten (Server-Funktion zeit-konto) setzen sich selbst aktiv.
--  2. Inaktive Konten sehen und ändern in keiner Tabelle und keiner Ablage
--     mehr etwas (restriktive Regel „nur aktive konten“), ausser ihr eigenes
--     Profil. Vorher konnte jedes angemeldete Konto z. B. alle Profile,
--     Dokumente und Pad-Skizzen lesen.
--  3. Ablagen (zeichnungen, profilbilder, kontrolle, chat, notizbuecher)
--     lassen sich ohne Anmeldung nicht mehr auflisten. Öffentliche Links
--     (…/object/public/…) gehen weiter, die prüfen keine Regel.
--  4. Fünf Server-Funktionen, die jeder ohne Anmeldung aufrufen konnte,
--     sind nur noch intern aufrufbar (von anderen Funktionen und Auslösern).
--  5. Externe: quality_reports und wash_containers gesperrt, die
--     Einrichtblatt-Tabellen nur noch ansehen (Knopf „Einrichtblatt“ in der
--     Produktion bleibt), nicht mehr ändern.
--
--  Gefahrlos mehrfach ausführbar. Am Ende eine Probe mit ok / FEHLT.
-- =================================================================

-- ---------- 1. Neue Konten inaktiv ----------
create or replace function public.neuer_benutzer()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  -- Inaktiv und ohne Schreibrolle: Freischalten macht ein Admin in der App
  insert into public.profiles (id, email, full_name, role, is_active)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
          'mitarbeiter', false)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ---------- 2. Nur aktive Konten ----------
create or replace function public.konto_aktiv()
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and is_active = true);
$$;
revoke execute on function public.konto_aktiv() from public, anon;
grant execute on function public.konto_aktiv() to authenticated;

do $$
declare t text;
begin
  for t in select tablename from pg_tables
           where schemaname = 'public' and rowsecurity and tablename <> 'profiles'
  loop
    execute format('drop policy if exists "nur aktive konten" on public.%I', t);
    execute format('create policy "nur aktive konten" on public.%I as restrictive for all to authenticated '
                   'using ((select public.konto_aktiv())) with check ((select public.konto_aktiv()))', t);
  end loop;
end $$;

-- Das eigene Profil bleibt lesbar, damit die App „Konto deaktiviert“ melden kann
drop policy if exists "nur aktive konten" on public.profiles;
create policy "nur aktive konten" on public.profiles as restrictive for all to authenticated
  using ((select public.konto_aktiv()) or id = (select auth.uid()))
  with check ((select public.konto_aktiv()));

drop policy if exists "nur aktive konten" on storage.objects;
create policy "nur aktive konten" on storage.objects as restrictive for all to authenticated
  using ((select public.konto_aktiv())) with check ((select public.konto_aktiv()));

-- ---------- 3. Ablagen nicht mehr ohne Anmeldung auflisten ----------
drop policy if exists "ablagen lesen" on storage.objects;
drop policy if exists "bilder lesen" on storage.objects;
drop policy if exists "chat lesen" on storage.objects;
drop policy if exists "kontrolle bilder lesen" on storage.objects;
drop policy if exists "notizbuecher lesen" on storage.objects;
drop policy if exists "zeichnungen lesen" on storage.objects;
drop policy if exists "oeffentliche ablagen lesen" on storage.objects;
create policy "oeffentliche ablagen lesen" on storage.objects for select to authenticated
  using (bucket_id = any (array['zeichnungen', 'profilbilder', 'kontrolle', 'chat', 'notizbuecher']));

-- ---------- 4. Server-Funktionen nur intern ----------
revoke execute on function public.erp_artikel_import(text) from public, anon, authenticated;
revoke execute on function public.sicherung_fehlende_einfuegen(uuid, text, regclass) from public, anon, authenticated;
revoke execute on function public.eb_artikel_nachziehen(uuid[]) from public, anon, authenticated;
revoke execute on function public.eb_artikel_nachziehen(uuid[], text) from public, anon, authenticated;
revoke execute on function public.gw_bedingungen_fuellen(jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.sicherung_tabellenliste() from public, anon, authenticated;

-- ---------- 5. Externe ----------
do $$
declare t text;
begin
  foreach t in array array['quality_reports', 'wash_containers'] loop
    execute format('drop policy if exists "extern gesperrt" on public.%I', t);
    execute format('create policy "extern gesperrt" on public.%I as restrictive for all to authenticated '
                   'using (not (select public.ist_extern())) with check (not (select public.ist_extern()))', t);
  end loop;
  foreach t in array array['einrichtblatt_app', 'setup_snapshots', 'setup_sheet_paths', 'eb_bilder', 'eb_spezial', 'artikel_bild'] loop
    execute format('drop policy if exists "extern nur ansehen anlegen" on public.%I', t);
    execute format('drop policy if exists "extern nur ansehen aendern" on public.%I', t);
    execute format('drop policy if exists "extern nur ansehen loeschen" on public.%I', t);
    execute format('create policy "extern nur ansehen anlegen" on public.%I as restrictive for insert to authenticated '
                   'with check (not (select public.ist_extern()))', t);
    execute format('create policy "extern nur ansehen aendern" on public.%I as restrictive for update to authenticated '
                   'using (not (select public.ist_extern())) with check (not (select public.ist_extern()))', t);
    execute format('create policy "extern nur ansehen loeschen" on public.%I as restrictive for delete to authenticated '
                   'using (not (select public.ist_extern()))', t);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ---------- Probe ----------
select
  case when (select count(*) from pg_tables t where schemaname = 'public' and rowsecurity
              and not exists (select 1 from pg_policies p where p.schemaname = 'public'
                              and p.tablename = t.tablename and p.policyname = 'nur aktive konten')) = 0
        and exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'nur aktive konten')
        and not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                        and cmd = 'SELECT' and 'public' = any (roles))
        and not has_function_privilege('anon', 'public.erp_artikel_import(text)', 'execute')
        and not has_function_privilege('anon', 'public.sicherung_tabellenliste()', 'execute')
        and exists (select 1 from pg_policies where tablename = 'wash_containers' and policyname = 'extern gesperrt')
       then 'ok' else 'FEHLT' end as probe;
