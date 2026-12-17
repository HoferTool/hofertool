-- Materialzertifikat im Prüfbericht ansehen (seit 1.1286.0, Wunsch Patrick 17. Dezember 2026:
-- „bei berichten einen zusätzlichen button … für materialzertifikat … dort ansehbar sein und so
-- möglich sein bsp charge nr oder so herauszulesen und beim bericht einzutragen“).
--
-- Die Tabelle material_zertifikate dürfen nur Leute mit ERP-Vermerk lesen. Die Prüfberichte
-- füllt aber jeder aus (ausser Externen und Dienst). Diese Funktion gibt darum nur die
-- Zertifikate heraus, die zu einem Auftrag gehören:
--   p_be_nrn  Bestellnummern, die die App beim Material des Planwand-Auftrags gefunden hat
--   p_fa      FA Nr. des Berichts; dazu kommen die Bestellnummern aus den WE-Chargen
--             (WE-<Bestellnr.>-<Pos>), die im ERP auf diesen FA gebucht sind
-- Nicht für Externe, Dienst und reine HOFERTIME-Konten. Gefahrlos mehrfach ausführbar.

create or replace function public.qs_materialzertifikate(p_be_nrn text[], p_fa text)
returns table (id uuid, be_nr text, pos integer, charge text, name text, url text, erstellt_am timestamptz)
language sql stable security definer set search_path = public
as $$
  with nrn as (
    select unnest(coalesce(p_be_nrn, '{}'::text[])) as nr
    union
    select substring(b.charge from '^WE-(.+)-[0-9]+$')
    from public.erp_bewegungen b
    join public.erp_belege f on f.id = b.beleg_id
    where coalesce(trim(p_fa), '') <> '' and f.typ = 'fertigung' and f.nr = trim(p_fa)
      and b.charge like 'WE-%'
  )
  select z.id, z.be_nr, z.pos, z.charge, z.name, z.url, z.erstellt_am
  from public.material_zertifikate z
  where z.be_nr in (select nr from nrn where nr is not null)
    and public.darf_lesen() and not public.ist_extern() and not public.bin_dienst()
  order by z.erstellt_am desc
  limit 50;
$$;

grant execute on function public.qs_materialzertifikate(text[], text) to authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'qs_materialzertifikate')
       then 'ok' else 'FEHLT' end as probe;
