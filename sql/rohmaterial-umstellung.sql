-- Rohmaterial auf die echten Gewatec-Artikel umstellen (Patrick 11. Dezember 2026:
-- „der rohmaterial artikelstamm aus gewatec ist nicht richtig übernommen, solche
-- artikelnummern wie 1.4301 rd 006 mm h8 gibt es im gewatec nicht“).
--
-- Ursache: am 26. November 2026 wurden aus den frei getippten Materialtexten der
-- Planwand 76 Rohmaterial-Artikel angelegt (daten.aus_planwand = true), z. B.
-- „1.4301 rd 006 mm h8“. Im Gewatec heisst derselbe Artikel „X5CrNi18-10 rd 006 mm h8“.
-- Kein Beleg, keine Bewegung, kein Zertifikat und kein Hofer-Artikel zeigt per Id
-- auf sie; sie sind nur doppelt in den Auswahllisten.
--
-- Was diese Datei tut (mehrfach ausführbar):
--   1. Tabelle rohmaterial_umstellung: jede Textänderung (Planwand, HOCO) mit altem
--      und neuem Wert, damit man sie zurückholen kann.
--   2. Die 76 erfundenen Artikel als Kopie in rohmaterial_umstellung (tabelle
--      'erp_artikel', alt = ganze Zeile) und dann löschen, aber nur, wenn nichts
--      per Id auf sie zeigt.
-- Die Texte selbst (Planwand-Material, HOCO-Material) stellt Claude mit dem
-- Zuordner (Gewatec-Artikel je Werkstoff, Form, Durchmesser, Toleranz) einzeln um;
-- die Daten stehen nur in der Datenbank.

create table if not exists public.rohmaterial_umstellung (
  id bigserial primary key,
  tabelle text not null,
  schluessel text not null,
  spalte text not null,
  alt text,
  neu text,
  am timestamptz not null default now()
);
alter table public.rohmaterial_umstellung enable row level security;
drop policy if exists rohmaterial_umstellung_lesen on public.rohmaterial_umstellung;
create policy rohmaterial_umstellung_lesen on public.rohmaterial_umstellung for select using ((select bin_admin()));

insert into public.rohmaterial_umstellung (tabelle, schluessel, spalte, alt)
select 'erp_artikel', a.id::text, 'zeile', to_jsonb(a)::text
from public.erp_artikel a
where a.art = 'rohmaterial' and a.daten->>'aus_planwand' = 'true'
  and not exists (select 1 from public.rohmaterial_umstellung u where u.tabelle = 'erp_artikel' and u.schluessel = a.id::text);

delete from public.erp_artikel a
where a.art = 'rohmaterial' and a.daten->>'aus_planwand' = 'true'
  and not exists (select 1 from public.erp_positionen p where p.artikel_id = a.id)
  and not exists (select 1 from public.erp_bewegungen b where b.artikel_id = a.id)
  and not exists (select 1 from public.material_zertifikate z where z.artikel_id = a.id)
  and not exists (select 1 from public.erp_artikel h where h.daten->>'rohmaterial_id' = a.id::text);

notify pgrst, 'reload schema';

select case when (select count(*) from public.erp_artikel where art = 'rohmaterial' and daten->>'aus_planwand' = 'true') = 0
            then 'ok' else 'FEHLT' end as probe;
