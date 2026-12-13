-- =================================================================
--  ROHMATERIAL-EINGANG OHNE LAGERBUCHUNG (seit 1.1221.0)
--  Patrick 13. Dezember 2026: „wir brauchen noch einen button um
--  rohmaterial eingänge zu machen … direkt in der planwand im auftrag,
--  bei den rohmaterial daten … eingabe muss datum menge und ls nummer sein“,
--  „den button soll es auch im erp geben in der bestellung“.
--  Rohmaterial läuft ohne Lagerbuchung.
--
--  Was die Datei tut:
--  - rm_bestellung(nr) gibt die Positionen einer Bestellung (HOFER-ERP)
--    mit ihren bisherigen Eingängen zurück. Auch für Leute ohne ERP-Recht
--    (Planwand), aber nie für Externe.
--  - rm_eingang_buchen(position, datum, menge, ls) hängt an die
--    Bestellposition einen Eingang in daten.eingaenge_rm
--    [{k, datum, menge, ls, von, am}]. Am Lagerbestand ändert sich nichts.
--    Die App zeigt ihn im Lieferplan unter „Lieferungen“ und rechnet ihn
--    bei eingegangen/offen mit.
--  - rm_eingang_loeschen(position, k) nimmt einen falschen Eingang wieder weg.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.rm_darf()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.is_active and not coalesce(p.nur_zeit, false) and p.role is distinct from 'extern'
                   from public.profiles p where p.id = auth.uid()), false);
$$;

create or replace function public.rm_bestellung(p_nr text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not rm_darf() then raise exception 'Kein Recht für Rohmaterial-Eingänge.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'beleg_id', b.id, 'nr', b.nr, 'lieferant', coalesce(pa.name, ''), 'id', p.id, 'pos', p.pos,
        'text', coalesce(nullif(p.text, ''), a.bezeichnung, ''), 'menge', p.menge, 'einheit', coalesce(p.einheit, ''),
        'eingaenge', coalesce(p.daten->'eingaenge_rm', '[]'::jsonb),
        'gewatec', coalesce(p.daten->'lieferungen_gw', '[]'::jsonb),
        'erledigt', coalesce((p.daten->>'erledigt_gewatec')::boolean, false))
      order by b.datum desc nulls last, p.pos)
    from erp_belege b
    join erp_positionen p on p.beleg_id = b.id
    left join erp_artikel a on a.id = p.artikel_id
    left join erp_partner pa on pa.id = b.partner_id
    where b.typ = 'bestellung' and b.nr = trim(p_nr) and coalesce(b.status, '') <> 'storniert'), '[]'::jsonb);
end $$;

create or replace function public.rm_eingang_buchen(p_pos uuid, p_datum date, p_menge numeric, p_ls text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e jsonb; wer text;
begin
  if not rm_darf() then raise exception 'Kein Recht für Rohmaterial-Eingänge.'; end if;
  if p_menge is null or p_menge <= 0 then raise exception 'Menge fehlt.'; end if;
  if p_datum is null then raise exception 'Datum fehlt.'; end if;
  if coalesce(trim(p_ls), '') = '' then raise exception 'LS-Nr. fehlt.'; end if;
  if not exists (select 1 from erp_positionen p join erp_belege b on b.id = p.beleg_id
                 where p.id = p_pos and b.typ = 'bestellung') then
    raise exception 'Bestellposition nicht gefunden.';
  end if;
  select coalesce(nullif(full_name, ''), email, '') into wer from profiles where id = auth.uid();
  e := jsonb_build_object('k', gen_random_uuid()::text, 'datum', p_datum::text, 'menge', p_menge,
                          'ls', trim(p_ls), 'von', coalesce(wer, ''), 'am', now()::text);
  update erp_positionen set daten = coalesce(daten, '{}'::jsonb)
    || jsonb_build_object('eingaenge_rm', coalesce(daten->'eingaenge_rm', '[]'::jsonb) || jsonb_build_array(e))
  where id = p_pos;
  return e;
end $$;

create or replace function public.rm_eingang_loeschen(p_pos uuid, p_k text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not rm_darf() then raise exception 'Kein Recht für Rohmaterial-Eingänge.'; end if;
  update erp_positionen set daten = daten || jsonb_build_object('eingaenge_rm', coalesce((
      select jsonb_agg(x) from jsonb_array_elements(daten->'eingaenge_rm') x where x->>'k' is distinct from p_k), '[]'::jsonb))
  where id = p_pos and daten ? 'eingaenge_rm';
  return found;
end $$;

revoke all on function public.rm_darf() from public, anon;
revoke all on function public.rm_bestellung(text) from public, anon;
revoke all on function public.rm_eingang_buchen(uuid, date, numeric, text) from public, anon;
revoke all on function public.rm_eingang_loeschen(uuid, text) from public, anon;
grant execute on function public.rm_darf() to authenticated;
grant execute on function public.rm_bestellung(text) to authenticated;
grant execute on function public.rm_eingang_buchen(uuid, date, numeric, text) to authenticated;
grant execute on function public.rm_eingang_loeschen(uuid, text) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'rm_eingang_buchen')
             and exists (select 1 from pg_proc where proname = 'rm_bestellung')
            then 'ok' else 'FEHLT' end as probe;
