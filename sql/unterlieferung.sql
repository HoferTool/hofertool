-- =================================================================
--  WARENEINGANG MIT UNTERLIEFERUNG ABSCHLIESSEN (seit 1.1270.0)
--  Patrick 16. Dezember 2026: „wenn die menge kleiner ist als die
--  sollmenge, soll gefragt werden was mit dem rest ist … teillieferung
--  … oder abschliessen, dann wird mit unterlieferung abgeschlossen“.
--
--  Was die Datei tut:
--  - rm_pos_abschliessen(position) setzt an einer Bestellposition den
--    Vermerk daten.erledigt_unter = {am, von}: nichts mehr offen.
--    Ist danach keine Position der Bestellung mehr offen, wird die
--    Bestellung abgeschlossen. Gibt true zurück, wenn die Bestellung
--    abgeschlossen wurde. Für den Rohmaterial-Eingang aus der Planwand
--    (gleiche Rechte wie rm_eingang_buchen, nie Externe).
--  - rm_eingang_loeschen nimmt beim Löschen eines Eingangs auch den
--    Abschluss mit Unterlieferung weg und setzt eine abgeschlossene
--    Bestellung wieder auf offen (der Rest ist dann wieder offen).
--  - rm_bestellung meldet zusätzlich „unter“ und zählt erledigt_unter
--    als erledigt.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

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
        'unter', coalesce(p.daten ? 'erledigt_unter', false),
        'erledigt', coalesce((p.daten->>'erledigt_gewatec')::boolean, false) or coalesce(p.daten ? 'erledigt_unter', false))
      order by b.datum desc nulls last, p.pos)
    from erp_belege b
    join erp_positionen p on p.beleg_id = b.id
    left join erp_artikel a on a.id = p.artikel_id
    left join erp_partner pa on pa.id = b.partner_id
    where b.typ = 'bestellung' and b.nr = trim(p_nr) and coalesce(b.status, '') <> 'storniert'), '[]'::jsonb);
end $$;

create or replace function public.rm_pos_abschliessen(p_pos uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare wer text; bid uuid; offen int;
begin
  if not rm_darf() then raise exception 'Kein Recht für Rohmaterial-Eingänge.'; end if;
  select p.beleg_id into bid from erp_positionen p join erp_belege b on b.id = p.beleg_id
    where p.id = p_pos and b.typ = 'bestellung';
  if bid is null then raise exception 'Bestellposition nicht gefunden.'; end if;
  select coalesce(nullif(full_name, ''), email, '') into wer from profiles where id = auth.uid();
  update erp_positionen set daten = coalesce(daten, '{}'::jsonb)
    || jsonb_build_object('erledigt_unter', jsonb_build_object('am', now()::text, 'von', coalesce(wer, '')))
  where id = p_pos;
  -- Noch offene Positionen: weder erledigt noch voll eingegangen (Lagerbuchungen, Rohmaterial-Eingänge, Gewatec)
  select count(*) into offen from erp_positionen p
  where p.beleg_id = bid and (p.artikel_id is not null or coalesce(p.menge, 0) <> 0)
    and not coalesce(p.daten ? 'erledigt_unter', false)
    and not coalesce((p.daten->>'erledigt_gewatec')::boolean, false)
    and coalesce((select sum(abs(m.menge)) from erp_bewegungen m where m.position_id = p.id and m.art = 'eingang'), 0)
      + coalesce((select sum((x->>'menge')::numeric) from jsonb_array_elements(coalesce(p.daten->'eingaenge_rm', '[]'::jsonb)) x), 0)
      + coalesce((select sum((x->>'menge')::numeric) from jsonb_array_elements(coalesce(p.daten->'lieferungen_gw', '[]'::jsonb)) x), 0)
      < coalesce(p.menge, 0) - 0.000001;
  if offen = 0 then
    update erp_belege set status = 'abgeschlossen' where id = bid and coalesce(status, 'offen') not in ('abgeschlossen', 'storniert');
    return found;
  end if;
  return false;
end $$;

create or replace function public.rm_eingang_loeschen(p_pos uuid, p_k text)
returns boolean language plpgsql security definer set search_path = public as $$
declare unter boolean; weg boolean;
begin
  if not rm_darf() then raise exception 'Kein Recht für Rohmaterial-Eingänge.'; end if;
  select coalesce(daten ? 'erledigt_unter', false) into unter from erp_positionen where id = p_pos;
  update erp_positionen set daten = (daten - 'erledigt_unter') || jsonb_build_object('eingaenge_rm', coalesce((
      select jsonb_agg(x) from jsonb_array_elements(daten->'eingaenge_rm') x where x->>'k' is distinct from p_k), '[]'::jsonb))
  where id = p_pos and daten ? 'eingaenge_rm';
  weg := found;
  if weg and unter then
    update erp_belege set status = 'offen' where status = 'abgeschlossen'
      and id = (select beleg_id from erp_positionen where id = p_pos);
  end if;
  return weg;
end $$;

revoke all on function public.rm_pos_abschliessen(uuid) from public, anon;
grant execute on function public.rm_pos_abschliessen(uuid) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'rm_pos_abschliessen')
            then 'ok' else 'FEHLT' end as probe;
