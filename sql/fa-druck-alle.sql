-- =================================================================
--  FA, Begleitblatt und WBG für alle internen Benutzer und Geräte
--  (Wunsch Patrick 15. Dezember 2026: „alle benutzer und geräte müssen
--  fa's / wbgs / begleitblätter etc. drucken und anzeigen können“)
--
--  Die ERP-Tabellen bleiben wie sie sind (nur mit ERP-Recht lesbar).
--  Diese Funktion gibt genau die Zeilen heraus, die ein FA-Blatt braucht:
--  FA, Positionen, Artikel samt Rohmaterial, Kunde, Kundenauftrag,
--  Bestellungen ZA extern und Buchungen. Externe (Zurbrügg) und
--  Dienstkonten bekommen nichts (Entscheid Patrick 15. Dezember 2026).
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.fa_druck_daten(p_nr text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  fa public.erp_belege;
  pos_ids uuid[];
  art_ids uuid[];
  roh_ids uuid[];
  beleg_ids uuid[];
  za_ids uuid[];
  zapos_ids uuid[];
  ka_pos uuid;
begin
  if not (select public.darf_lesen()) or coalesce((select public.meine_rolle()), '') in ('extern', 'dienst') then
    raise exception 'kein Zugang';
  end if;
  select * into fa from public.erp_belege where typ = 'fertigung' and nr = p_nr limit 1;
  if fa.id is null then return null; end if;

  select coalesce(array_agg(id), '{}'), coalesce(array_agg(distinct artikel_id) filter (where artikel_id is not null), '{}')
    into pos_ids, art_ids from public.erp_positionen where beleg_id = fa.id;
  select coalesce(array_agg(distinct (daten->>'rohmaterial_id')::uuid), '{}') into roh_ids
    from public.erp_artikel where id = any(art_ids) and coalesce(daten->>'rohmaterial_id', '') ~ '^[0-9a-f-]{36}$';

  -- Bestellungen ZA extern: am Beleg oder an einer Position
  select coalesce(array_agg(distinct id), '{}') into za_ids from (
    select id from public.erp_belege where typ = 'bestellung' and daten->>'fa_id' = fa.id::text
    union select beleg_id from public.erp_positionen where daten->>'fa_id' = fa.id::text
  ) x;
  select coalesce(array_agg(id), '{}') into zapos_ids from public.erp_positionen where beleg_id = any(za_ids);

  -- Kundenauftrag und seine Position (Liefertermin)
  beleg_ids := array_remove(array[fa.id, fa.bezug_id,
    case when coalesce(fa.daten->'kunde_auftrag'->>'id', '') ~ '^[0-9a-f-]{36}$' then (fa.daten->'kunde_auftrag'->>'id')::uuid end], null) || za_ids;
  ka_pos := case when coalesce(fa.daten->'kunde_auftrag'->>'position_id', '') ~ '^[0-9a-f-]{36}$'
    then (fa.daten->'kunde_auftrag'->>'position_id')::uuid end;
  if ka_pos is null then
    select bezug_id into ka_pos from public.erp_positionen where beleg_id = fa.id and bezug_id is not null order by pos limit 1;
  end if;

  return jsonb_build_object(
    'erp_belege', coalesce((select jsonb_agg(to_jsonb(b)) from public.erp_belege b where b.id = any(beleg_ids)), '[]'),
    'erp_positionen', coalesce((select jsonb_agg(to_jsonb(p)) from public.erp_positionen p
        where p.beleg_id = fa.id or p.id = any(zapos_ids) or p.id = ka_pos or p.daten->>'fa_id' = fa.id::text), '[]'),
    'erp_artikel', coalesce((select jsonb_agg(to_jsonb(a)) from public.erp_artikel a where a.id = any(art_ids || roh_ids)), '[]'),
    'erp_partner', coalesce((select jsonb_agg(to_jsonb(k)) from public.erp_partner k
        where k.id = fa.partner_id or k.id in (select kunde_id from public.erp_artikel where id = any(art_ids || roh_ids))), '[]'),
    'erp_bewegungen', coalesce((select jsonb_agg(to_jsonb(w)) from public.erp_bewegungen w
        where w.position_id = any(pos_ids) or (w.position_id = any(zapos_ids) and w.art = 'eingang')), '[]')
  );
end;
$$;

revoke all on function public.fa_druck_daten(text) from public, anon;
grant execute on function public.fa_druck_daten(text) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'fa_druck_daten') then 'ok' else 'FEHLT' end as probe;
