-- Test ERP: alte Belege aus dem Gewatec (Verlauf, nur zum Ansehen).
-- Was die Datei tut:
--  * legt die Tabelle erp_belege_gewatec an. Darin steht jede Position aller
--    früheren Gewatec-Belege seit 2016: Bestellungen, Wareneingänge, Aufträge,
--    Lieferscheine, Rechnungen und Gutschriften (Wunsch Patrick 28. November 2026:
--    „es wäre jetzt zeit zum alle bewegungsdaten holen“).
--  * Diese Belege rechnen NIRGENDS mit (kein Bestand, keine offenen Mengen, keine
--    Fibu). Die App zeigt sie nur in den Listen, beim Artikel und beim Partner an
--    und lädt sie erst beim Anzeigen. So bleibt das ERP schnell.
--  * Die Daten selbst kommen nicht von hier (Kunden- und Preisdaten gehören nicht
--    ins Repository), sondern aus den Dateien in der Projektablage.
--  * Lesen nur, wer das Test ERP sieht (erp_darf). Schreiben nur der Server.
-- Gefahrlos mehrfach ausführbar.

create table if not exists public.erp_belege_gewatec (
  gw_key text primary key,          -- z. B. BE123 = Bestellposition 123 im Gewatec
  typ text not null,                -- bestellung, wareneingang, auftrag, lieferschein, rechnung, gutschrift
  nr text,                          -- Belegnummer wie im Gewatec (Wareneingang: Nr. der Bestellung)
  datum date,
  partner_art text,                 -- kunde oder lieferant
  gw_partner integer,
  partner text,                     -- Name aus dem Gewatec
  partner_id uuid references public.erp_partner(id) on delete set null,
  gw_artikel integer,
  artikelcode text,
  artikel_id uuid references public.erp_artikel(id) on delete set null,
  text text,
  menge numeric,
  einheit text,
  preis numeric,
  preis_pro numeric,
  betrag numeric,
  erledigt boolean,
  charge text,
  bezug text,                       -- Auftrag zum Lieferschein, Lieferschein zur Rechnung
  ihre_nr text,                     -- Bestellnr. des Kunden bzw. Bestätigung / LS des Lieferanten
  daten jsonb default '{}'::jsonb
);

create index if not exists erp_bel_gw_artikel on public.erp_belege_gewatec (artikel_id, datum desc);
create index if not exists erp_bel_gw_partner on public.erp_belege_gewatec (partner_id, datum desc);
create index if not exists erp_bel_gw_typ on public.erp_belege_gewatec (typ, datum desc);
create index if not exists erp_bel_gw_nr on public.erp_belege_gewatec (typ, nr);

alter table public.erp_belege_gewatec enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'erp_belege_gewatec' and policyname = 'erp bel gw lesen') then
    create policy "erp bel gw lesen" on public.erp_belege_gewatec
      for select to authenticated using ((select erp_darf()));
  end if;
end $$;

grant select on public.erp_belege_gewatec to authenticated;

notify pgrst, 'reload schema';

select case when to_regclass('public.erp_belege_gewatec') is not null then 'ok' else 'FEHLT' end as probe;
