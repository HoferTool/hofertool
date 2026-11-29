-- HOFER-ERP: Materialzertifikate an Bestellungen (seit 1.970.0).
-- Was die Datei tut:
--  * legt die Tabelle material_zertifikate an. Jede Zeile ist eine Datei
--    (meist PDF), die an einer Rohmaterial-Bestellung hängt. Der Schlüssel ist
--    die Bestellnummer (be_nr, z. B. 2025007893), nicht die Zeile der Bestellung:
--    dieselbe Nummer steht beim Material des Auftrags auf der Planwand. So
--    findet die App das Zertifikat auch beim Fertigungsauftrag und beim Artikel
--    (Wunsch Patrick 29. November 2026: „durchgängig auf den artikel und fa“),
--    auch für alte Bestellungen, die nur im Gewatec-Verlauf stehen.
--  * Die Datei selbst liegt in der Ablage „zeichnungen“ unter erp/zertifikate/.
--  * Lesen und schreiben nur, wer das HOFER-ERP sieht (erp_darf), nie Externe.
-- Gefahrlos mehrfach ausführbar, ohne „drop“.

create table if not exists public.material_zertifikate (
  id uuid primary key default gen_random_uuid(),
  be_nr text not null,                 -- Bestellnummer wie im ERP / Gewatec
  pos integer,                         -- Bestellposition, leer = ganze Bestellung
  beleg_id uuid references public.erp_belege(id) on delete set null,
  artikel_id uuid references public.erp_artikel(id) on delete set null,  -- Rohmaterial
  charge text,                         -- Schmelze / Charge laut Zertifikat (frei)
  name text,                           -- Dateiname
  url text not null,
  pfad text,                           -- Pfad in der Ablage, zum Löschen
  notiz text,
  erstellt_am timestamptz not null default now(),
  erstellt_von text
);

create index if not exists material_zert_be_nr on public.material_zertifikate (be_nr);
create index if not exists material_zert_artikel on public.material_zertifikate (artikel_id);

alter table public.material_zertifikate enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'material_zertifikate' and policyname = 'erp nur mit vermerk') then
    create policy "erp nur mit vermerk" on public.material_zertifikate
      for all to authenticated using ((select public.erp_darf())) with check ((select public.erp_darf()));
  end if;
end $$;

grant select, insert, update, delete on public.material_zertifikate to authenticated;

notify pgrst, 'reload schema';

select case when to_regclass('public.material_zertifikate') is not null
  and exists (select 1 from pg_policies where tablename = 'material_zertifikate') then 'ok' else 'FEHLT' end as probe;
