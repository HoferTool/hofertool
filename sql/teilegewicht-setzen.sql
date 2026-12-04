-- =================================================================
--  TEILEGEWICHT NACHTRAGEN (1.1065.0, Wunsch Patrick 4. Dezember 2026)
--  Fehlt im ERP-Artikel (Hofer-Teil) das Teilegewicht, fragt die App bei
--  Erstteilprüfung, Zwischen- und Endkontrolle, Lieferschein und ZA extern
--  danach. Damit auch QS und Logistik ohne ERP-Recht „Artikel“ speichern
--  können, schreibt diese Funktion NUR ein noch leeres Gewicht
--  (erp_artikel.daten.gewicht in kg/Stk). Ein bestehendes Gewicht ändert
--  weiterhin nur das Artikelfenster mit ERP-Recht.
--  Gefahrlos mehrfach ausführbar. Antwort der Funktion: ok, schon,
--  verboten, ungueltig, fehlt.
-- =================================================================

create or replace function public.artikel_gewicht_setzen(p_id uuid, p_kg numeric)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_alt text;
begin
  if (select auth.uid()) is null or (select public.ist_extern())
     or coalesce((select public.meine_rolle()), '') = 'dienst' then
    return 'verboten';
  end if;
  if p_kg is null or p_kg <= 0 or p_kg > 1000 then return 'ungueltig'; end if;
  select daten->>'gewicht' into v_alt from public.erp_artikel where id = p_id and art = 'hofer';
  if not found then return 'fehlt'; end if;
  -- schon ein Gewicht da: nichts überschreiben
  if v_alt ~ '^\s*[0-9]*[.]?[0-9]+\s*$' and v_alt::numeric > 0 then return 'schon'; end if;
  update public.erp_artikel
     set daten = coalesce(daten, '{}'::jsonb) || jsonb_build_object('gewicht', round(p_kg, 6)),
         geaendert_am = now()
   where id = p_id;
  return 'ok';
end $$;

revoke all on function public.artikel_gewicht_setzen(uuid, numeric) from public, anon;
grant execute on function public.artikel_gewicht_setzen(uuid, numeric) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'artikel_gewicht_setzen')
  then 'ok' else 'FEHLT' end as teilegewicht_setzen;
