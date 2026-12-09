-- HOFER-ERP: alte Fertigungsaufträge aus dem Gewatec mit ihrer Maschine (seit 1.1158.0, 9. Dezember 2026).
-- Was die Datei tut:
--  * legt die Ansicht erp_fa_gewatec an: je Gewatec-FA (Nr. aus den Lagerbewegungen erp_bewegungen_gewatec)
--    der gefertigte Artikel, Index, Menge, erste und letzte Buchung und die Maschine.
--  * Die Maschine kommt von der Planwand (Tabelle jobs, seit März 2022): zuerst ein Planwand-Auftrag mit
--    genau dieser FA-Nr., sonst der letzte Planwand-Auftrag desselben Artikels, der vor der Fertigmeldung
--    begann und nicht mehr als 60 Tage vor der ersten Buchung endete. FAs vor 2022 bleiben ohne Maschine.
--  * Nur eine Ansicht: sie rechnet bei jedem Lesen neu und schreibt nichts, die Planwand bleibt unverändert.
--    Lesen nur, wer das ERP sieht (Regeln der Tabellen gelten, security_invoker).
--  * Die Umsatzentwicklung (src/seiten/erp/Statistik.jsx) ordnet damit Gewatec-Umsätze der Maschine zu.
-- Gefahrlos mehrfach ausführbar.

create index if not exists erp_bew_gw_fa on public.erp_bewegungen_gewatec (fa) where coalesce(fa, '') <> '';

create or replace view public.erp_fa_gewatec with (security_invoker = true) as
with b as (
  select fa, artikelcode, max(artikel_id::text) as artikel_id,
         sum(menge) filter (where menge > 0) as plus,
         min(am)::date as erste,
         max(am) filter (where menge > 0) as letzte_ts,
         max(idx) filter (where menge > 0) as idx
  from public.erp_bewegungen_gewatec
  where coalesce(fa, '') <> ''
  group by fa, artikelcode
), f as (
  -- gefertigter Artikel = der mit der grössten Zugangsmenge (Material-Abbuchungen haben andere Artikel)
  select distinct on (fa) fa, artikelcode, artikel_id::uuid as artikel_id, idx, plus as menge,
         letzte_ts::date as letzte, min(erste) over (partition by fa) as erste
  from b
  order by fa, (plus is null), plus desc nulls last
)
select f.fa, f.artikelcode, f.artikel_id, f.idx, f.menge, f.erste, f.letzte,
       coalesce(d.id, a.id) as job_id,
       m.machine_number as maschine_nr, m.name as maschine,
       (d.id is not null) as direkt
from f
left join public.jobs d on d.fa_nr = f.fa
left join lateral (
  select j.id, j.machine_id from public.jobs j
  where j.job_number = f.artikelcode
    and j.planned_from <= coalesce(f.letzte, f.erste) + 14
    and coalesce(j.ended_at::date, j.planned_from + greatest(coalesce(j.planned_days, 1), 1)::int) >= f.erste - 60
  order by j.planned_from desc
  limit 1
) a on d.id is null
left join public.machines m on m.id = coalesce(d.machine_id, a.machine_id);

grant select on public.erp_fa_gewatec to authenticated;
revoke all on public.erp_fa_gewatec from anon;

notify pgrst, 'reload schema';

select case when to_regclass('public.erp_fa_gewatec') is not null then 'ok' else 'FEHLT' end as probe;
