-- HOFER-ERP: Kundenbestellungen dauerhaft beim Auftrag (seit 1.1219.0).
-- Was die Datei tut:
--  * legt die Tabelle erp_beleg_dateien an. Jede Zeile ist eine Datei (meist
--    die PDF der Kundenbestellung), die im Auftragsfenster über
--    „📎 Bestellung anhängen“ hineingezogen wurde. So bleibt sie beim Auftrag
--    und lässt sich später wieder öffnen (Wunsch Patrick 13. Dezember 2026).
--  * Die Datei selbst liegt in der Ablage „zeichnungen“ unter erp/bestellungen/.
--  * Lesen und schreiben nur, wer das HOFER-ERP sieht (erp_darf), nie Externe.
-- Gefahrlos mehrfach ausführbar, ohne „drop“.

create table if not exists public.erp_beleg_dateien (
  id uuid primary key default gen_random_uuid(),
  beleg_id uuid not null references public.erp_belege(id) on delete cascade,
  art text not null default 'bestellung',   -- später evtl. weitere Arten
  name text,                                -- Dateiname
  url text not null,
  pfad text,                                -- Pfad in der Ablage
  erstellt_am timestamptz not null default now(),
  erstellt_von text
);

create index if not exists erp_beleg_dateien_beleg on public.erp_beleg_dateien (beleg_id);

alter table public.erp_beleg_dateien enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'erp_beleg_dateien' and policyname = 'erp nur mit vermerk') then
    create policy "erp nur mit vermerk" on public.erp_beleg_dateien
      for all to authenticated using ((select public.erp_darf())) with check ((select public.erp_darf()));
  end if;
end $$;

grant select, insert, update, delete on public.erp_beleg_dateien to authenticated;

notify pgrst, 'reload schema';

select case when to_regclass('public.erp_beleg_dateien') is not null
  and exists (select 1 from pg_policies where tablename = 'erp_beleg_dateien') then 'ok' else 'FEHLT' end as probe;
