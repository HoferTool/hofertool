-- =================================================================
--  HOFER-ERP: BENUTZERGRUPPEN MIT LESEN UND SCHREIBEN  (seit 1.969.0)
--
--  Wunsch Patrick 29. November 2026: „eine Benutzereinstellung, wo ich
--  festlegen kann, welcher Benutzer im ERP auf was Zugriff hat“, „es soll
--  auch zwischen Schreiben und Lesen unterschieden werden, ich will
--  Benutzergruppen erstellen können“, „die Benutzereinstellungen sehe nur ich“.
--
--  Was diese Datei macht:
--  1. Die Vermerke erpSehen, erpGruppe und kalkulationSehen am Konto ändert
--     nur noch Patrick (über seine Kennung). Ändert sonst jemand seine
--     eigenen Einstellungen, bleiben diese still, wie sie waren. Vorher
--     hätte sich jede Person diese Vermerke selbst setzen können.
--     qmSehen, empfangSehen, reihenSehen ändern nur Admins.
--  2. Die Gruppen (app_config „erp_gruppen“) ändert nur Patrick.
--  3. Funktion erp_recht(bereich): 'schreiben', 'lesen' oder leer.
--  4. Schreiben in die ERP-Tabellen und in die Kalkulation nur mit
--     „Schreiben“ im passenden Bereich (zusätzliche Regel, „restrictive“).
--     Lesen bleibt wie bisher bei erp_darf() bzw. kalkulation_darf().
--  Admins dürfen alles. Ohne Gruppe darf eine Person mit ERP-Zugriff alles
--  (wie vor 1.969.0). Der Server (Gewatec-Abgleich) ist nicht betroffen.
--  Gefahrlos mehrfach ausführbar, ohne „drop“. Am Ende eine Probe mit ok/FEHLT.
-- =================================================================

-- ---------- 1. Vermerke am Konto schützen ----------
create or replace function public.profil_erp_rechte_schutz()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  k text;
  alt_e jsonb := coalesce(old.einstellungen, '{}'::jsonb);
  neu_e jsonb := coalesce(new.einstellungen, '{}'::jsonb);
  patrick boolean := auth.uid() = '38ab42d6-da0b-48bc-a71a-8fe305843aa4'::uuid;
begin
  if auth.uid() is null then return new; end if;
  foreach k in array array['erpSehen', 'erpGruppe', 'erpBereiche', 'kalkulationSehen', 'qmSehen', 'empfangSehen', 'reihenSehen'] loop
    if (neu_e -> k) is distinct from (alt_e -> k) then
      if (k in ('erpSehen', 'erpGruppe', 'erpBereiche', 'kalkulationSehen') and not patrick)
         or (k in ('qmSehen', 'empfangSehen', 'reihenSehen') and not public.bin_admin()) then
        -- alten Wert behalten statt Fehler: so scheitert das Speichern der
        -- eigenen Einstellungen nie an einer älteren Kopie im Browser
        if alt_e ? k then neu_e := jsonb_set(neu_e, array[k], alt_e -> k);
        else neu_e := neu_e - k; end if;
      end if;
    end if;
  end loop;
  new.einstellungen := neu_e;
  return new;
end $$;

create or replace trigger trg_profil_erp_rechte before update of einstellungen on public.profiles
  for each row execute function public.profil_erp_rechte_schutz();

-- ---------- 2. Gruppen nur Patrick ----------
create or replace function public.erp_gruppen_schutz()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or auth.uid() = '38ab42d6-da0b-48bc-a71a-8fe305843aa4'::uuid then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if (tg_op <> 'INSERT' and old.schluessel = 'erp_gruppen') or (tg_op <> 'DELETE' and new.schluessel = 'erp_gruppen') then
    raise exception 'Die ERP-Benutzergruppen ändert nur Patrick';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

create or replace trigger trg_erp_gruppen_schutz before insert or update or delete on public.app_config
  for each row execute function public.erp_gruppen_schutz();

-- ---------- 3. Recht je Bereich ----------
create or replace function public.erp_recht(p_bereich text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when p.role = 'admin' then 'schreiben'
    when p.role in ('extern', 'dienst') or not coalesce((p.einstellungen->>'erpSehen')::boolean, false) then null
    when p.einstellungen->>'erpGruppe' is null then 'schreiben'
    else (select g->'rechte'->>p_bereich
            from public.app_config c, jsonb_array_elements(case when c.wert ~ '^\s*\[' then c.wert::jsonb else '[]'::jsonb end) g
           where c.schluessel = 'erp_gruppen' and g->>'id' = p.einstellungen->>'erpGruppe' limit 1)
  end
  from public.profiles p where p.id = auth.uid();
$$;
revoke all on function public.erp_recht(text) from public, anon;
grant execute on function public.erp_recht(text) to authenticated;

-- Schreibt die Person in einem der Bereiche?
create or replace function public.erp_schreibt(p_bereiche text[])
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(bool_or(public.erp_recht(b) = 'schreiben'), false) from unnest(p_bereiche) b;
$$;
revoke all on function public.erp_schreibt(text[]) from public, anon;
grant execute on function public.erp_schreibt(text[]) to authenticated;

-- Bereich eines Belegs nach seiner Art
create or replace function public.erp_beleg_bereich(p_typ text)
returns text language sql immutable as $$
  select case p_typ when 'proforma' then 'auftrag' when 'gutschrift' then 'rechnung' else coalesce(p_typ, 'auftrag') end;
$$;

-- ---------- 4. Schreiben nur mit „Schreiben“ ----------
do $$
declare
  t text; b text; regel text;
  liste text[][] := array[
    ['erp_partner',    'array[''stamm'']'],
    ['erp_bedingungen','array[''stamm'']'],
    ['erp_lager',      'array[''stamm'',''logistik'',''bestellung'',''lieferschein'',''fertigung'']'],
    ['erp_artikel',    'array[''artikel'',''stamm'',''kalk'']'],
    ['erp_bewegungen', 'array[''logistik'',''bestellung'',''lieferschein'',''fertigung'',''auftrag'']'],
    ['kalkulationen',  'array[''kalk'']'],
    ['kalk_maschinen', 'array[''kalk'']']];
  i int;
begin
  for i in 1 .. array_length(liste, 1) loop
    t := liste[i][1]; b := liste[i][2];
    if to_regclass('public.' || t) is null then continue; end if;
    foreach regel in array array['insert', 'update', 'delete'] loop
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'erp schreiben ' || regel) then
        execute format('create policy %I on public.%I as restrictive for %s to authenticated %s',
          'erp schreiben ' || regel, t, regel,
          case regel when 'insert' then format('with check ((select public.erp_schreibt(%s)))', b)
                     else format('using ((select public.erp_schreibt(%s)))', b) end);
      end if;
    end loop;
  end loop;
  -- Belege nach ihrer Art, Positionen nach der Art ihres Belegs
  if to_regclass('public.erp_belege') is not null then
    foreach regel in array array['insert', 'update', 'delete'] loop
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'erp_belege' and policyname = 'erp schreiben ' || regel) then
        execute format('create policy %I on public.erp_belege as restrictive for %s to authenticated %s', 'erp schreiben ' || regel, regel,
          case regel when 'insert' then 'with check (public.erp_recht(public.erp_beleg_bereich(typ)) = ''schreiben'')'
                     else 'using (public.erp_recht(public.erp_beleg_bereich(typ)) = ''schreiben'')' end);
      end if;
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'erp_positionen' and policyname = 'erp schreiben ' || regel) then
        execute format('create policy %I on public.erp_positionen as restrictive for %s to authenticated %s', 'erp schreiben ' || regel, regel,
          case regel when 'insert' then 'with check (public.erp_recht(public.erp_beleg_bereich((select x.typ from public.erp_belege x where x.id = beleg_id))) = ''schreiben'')'
                     else 'using (public.erp_recht(public.erp_beleg_bereich((select x.typ from public.erp_belege x where x.id = beleg_id))) = ''schreiben'')' end);
      end if;
    end loop;
  end if;
end $$;

notify pgrst, 'reload schema';

-- ---------- Probe ----------
select was, case when da then 'ok' else 'FEHLT' end as stand from (values
  ('Schutz der Vermerke', exists (select 1 from pg_trigger where tgname = 'trg_profil_erp_rechte')),
  ('Schutz der Gruppen', exists (select 1 from pg_trigger where tgname = 'trg_erp_gruppen_schutz')),
  ('Funktion erp_recht', exists (select 1 from pg_proc where proname = 'erp_recht')),
  ('Regeln Schreiben', (select count(*) from pg_policies where policyname like 'erp schreiben %') >= 24)
) v(was, da);
