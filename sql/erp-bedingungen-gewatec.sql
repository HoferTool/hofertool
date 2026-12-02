-- Liefer- und Zahlungsbedingung für Belege aus dem Gewatec (Patrick 2. Dezember 2026:
-- „warum sind hier die liefer und zahlungsbedingungen nicht übernommen“, Auftrag 2026006820).
--
-- Warum leer: der Gewatec-Abgleich legt Aufträge ohne Bedingungen an. Im Gewatec stehen sie
-- im Auftragskopf nur als Nummer (z. B. Lieferbedingung 3, Zahlungsbedingung 9); die Texte
-- dazu darf der Gewatec-Zugang nicht lesen.
--
-- Diese Datei
--   1. legt die Zuordnung Gewatec-Nummer → Kürzel im HOFER-ERP an (gewatec_bedingung). Sie
--      stammt aus dem Kundenstamm (Gewatec-Nummer beim Kunden ↔ übernommene Bedingung im
--      HOFER-ERP), den Kürzeln der Gewatec-Bestellungen und den Fälligkeiten der Rechnungen;
--   2. füllt beim Anlegen eines Belegs aus dem Gewatec (daten.gewatec) leere Bedingungen:
--      zuerst aus dem Gewatec-Beleg, sonst aus dem Kunden-Stamm (Trigger);
--   3. trägt sie bei allen schon übernommenen Belegen nach, wo sie noch leer sind.
-- Was jemand im HOFER-ERP schon gewählt hat, bleibt.
--
-- Gefahrlos mehrfach ausführbar. Die App läuft auch ohne diese Datei.

create table if not exists public.gewatec_bedingung (
  art text not null check (art in ('liefer', 'zahlung')),
  gewatec_id text not null,
  code text not null,
  primary key (art, gewatec_id)
);
alter table public.gewatec_bedingung enable row level security;
revoke all on public.gewatec_bedingung from anon, authenticated;

insert into public.gewatec_bedingung (art, gewatec_id, code) values
  ('liefer', '3', 'EXW D'), ('liefer', '4', 'EXW E'), ('liefer', '5', 'FD'), ('liefer', '6', 'F'),
  ('liefer', '8', 'FCAL'), ('liefer', '10', 'ABH'), ('liefer', '13', 'SPFUX'), ('liefer', '18', 'EXWEXV'),
  ('liefer', '20', 'EXWIV'), ('liefer', '21', 'FDZ'), ('liefer', '22', 'FDIV'), ('liefer', '23', 'FDIVT'),
  ('liefer', '24', 'FRHIVTZ'), ('liefer', '25', 'EXWSPEZ'), ('liefer', '26', 'DDP'), ('liefer', '27', 'LIECHTI'),
  ('liefer', '32', 'SCHM'),
  ('zahlung', '4', '10230'), ('zahlung', '6', '10330'), ('zahlung', '7', '15245'), ('zahlung', '9', '14230'),
  ('zahlung', '11', '30360'), ('zahlung', '12', '30260'), ('zahlung', '13', '60290'), ('zahlung', '16', '10'),
  ('zahlung', '17', '15'), ('zahlung', '18', '30'), ('zahlung', '19', '60'), ('zahlung', '22', 'VOR'),
  ('zahlung', '25', '30day'), ('zahlung', '26', '30245'), ('zahlung', '27', '10260'), ('zahlung', '28', '14360'),
  ('zahlung', '29', '14330260'), ('zahlung', '30', '20445')
on conflict (art, gewatec_id) do update set code = excluded.code;

-- Bedingung (id in erp_bedingungen) zur Gewatec-Nummer, sonst null
create or replace function public.gw_bedingung(p_art text, p_gid text) returns text
language sql stable security definer set search_path = public as $$
  select b.id::text from gewatec_bedingung g
  join erp_bedingungen b on b.art = g.art and b.code = g.code
  where g.art = p_art and g.gewatec_id = nullif(p_gid, '') limit 1;
$$;

-- Leere Bedingungen eines Gewatec-Belegs füllen: Gewatec-Beleg, sonst Kunden-Stamm
create or replace function public.gw_bedingungen_fuellen(p_daten jsonb, p_partner uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pd jsonb := coalesce((select daten from erp_partner where id = p_partner), '{}'::jsonb);
  w text;
begin
  if coalesce(p_daten->>'liefer', '') = '' then
    w := coalesce(gw_bedingung('liefer', p_daten->'gewatec'->>'Lieferbedingung'), nullif(pd->>'liefer', ''));
    if w is not null then p_daten := p_daten || jsonb_build_object('liefer', w); end if;
  end if;
  if coalesce(p_daten->>'zahlung', '') = '' then
    w := coalesce(gw_bedingung('zahlung', p_daten->'gewatec'->>'Zahlungsbedingung'), nullif(pd->>'zahlung', ''));
    if w is not null then p_daten := p_daten || jsonb_build_object('zahlung', w); end if;
  end if;
  return p_daten;
end $$;

create or replace function public.gw_belege_bedingungen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.daten ? 'gewatec' then
    new.daten := gw_bedingungen_fuellen(new.daten, new.partner_id);
  end if;
  return new;
end $$;

-- Trigger nur anlegen, wenn er fehlt (ohne drop)
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'erp_belege_gw_bedingungen') then
    create trigger erp_belege_gw_bedingungen before insert on public.erp_belege
      for each row execute function public.gw_belege_bedingungen();
  end if;
end $$;

-- Bestehende Belege aus dem Gewatec nachtragen
update public.erp_belege b
set daten = public.gw_bedingungen_fuellen(b.daten, b.partner_id)
where b.daten ? 'gewatec'
  and (coalesce(b.daten->>'liefer', '') = '' or coalesce(b.daten->>'zahlung', '') = '')
  and public.gw_bedingungen_fuellen(b.daten, b.partner_id) is distinct from b.daten;

notify pgrst, 'reload schema';

-- Probe: offene Aufträge aus dem Gewatec ohne Bedingung (sollte 0 sein)
select case when count(*) = 0 then 'ok' else 'FEHLT: ' || count(*) || ' offene Gewatec-Aufträge ohne Bedingung' end as probe
from public.erp_belege
where typ = 'auftrag' and status = 'offen' and daten ? 'gewatec'
  and (coalesce(daten->>'liefer', '') = '' or coalesce(daten->>'zahlung', '') = '');
