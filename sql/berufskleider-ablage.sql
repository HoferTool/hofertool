-- =================================================================
--  ARBEITSKLEIDER: EIGENE ABLAGE FÜR KLEIDER-ARTIKEL
--
--  Wunsch Patrick 14. Dezember 2026: „Kleider-Artikel sollen eine
--  eigene Ablage haben und nicht mit den Werkzeugen zusammen sein.
--  Erfassen und Bestellen soll aber gleich sein wie bei den Werkzeugen.“
--
--  1. articles.kleider: true = Arbeitskleid. Diese Artikel erscheinen nur
--     unter Einstellungen → Arbeitskleider, nicht bei den Werkzeugen
--     (Bestellungen → Artikel, Suche beim Bestellen und im Einrichtblatt).
--     Bestellt werden sie wie Werkzeuge (Bestellungen → Offen).
--  2. Die Ansicht artikel_uebersicht bekommt die Spalte kleider.
--  3. Die bisherigen Kleider-Artikel (berufskleider_artikel ohne
--     Verbindung, mit Lieferant) werden einmal als Artikel angelegt; ein
--     Lieferant, den es noch nicht gibt, wird angelegt. Ohne Lieferant
--     bleibt er offen und wird beim ersten Bestellen verbunden.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

alter table public.articles add column if not exists kleider boolean not null default false;

create or replace view public.artikel_uebersicht as
 SELECT a.id,
    a.article_number,
    a.name,
    a.description,
    a.unit,
    a.min_stock,
    a.is_active,
    a.supplier_id,
    s.name AS supplier_name,
    s.website AS supplier_website,
    (COALESCE(sum(b.quantity), (0)::bigint))::integer AS gesamtbestand,
    (COALESCE(sum(b.quantity), (0)::bigint) < a.min_stock) AS unter_mindestbestand,
    jsonb_array_length(a.foto_bilder) AS foto_anzahl,
    a.spezial,
    a.kleider
   FROM ((articles a
     LEFT JOIN suppliers s ON ((s.id = a.supplier_id)))
     LEFT JOIN stock_balances b ON ((b.article_id = a.id)))
  GROUP BY a.id, s.name, s.website;

insert into public.suppliers (name)
select distinct k.lieferant from public.berufskleider_artikel k
where k.artikel_id is null and k.lieferant <> ''
  and not exists (select 1 from public.suppliers s where lower(s.name) = lower(k.lieferant));

do $$
declare k record; neu uuid;
begin
  for k in select * from public.berufskleider_artikel where artikel_id is null and lieferant <> '' loop
    insert into public.articles (article_number, name, description, supplier_id, kleider)
    values (coalesce(nullif(k.nummer, ''), '–'), k.bezeichnung, nullif(k.beschreibung, ''),
            (select id from public.suppliers s where lower(s.name) = lower(k.lieferant) order by created_at limit 1),
            true)
    returning id into neu;
    update public.berufskleider_artikel set artikel_id = neu where id = k.id;
  end loop;
end $$;

-- Was schon mit Arbeitskleidern verbunden ist, gehört zu den Kleidern
update public.articles set kleider = true
where id in (select artikel_id from public.berufskleider_artikel where artikel_id is not null) and not kleider;

notify pgrst, 'reload schema';

select case when exists (select 1 from information_schema.columns where table_name = 'artikel_uebersicht'
  and column_name = 'kleider') then 'ok' else 'FEHLT' end as kleider;

-- Seit 1.1244.0: Musterbild je Kleider-Artikel (verkleinertes JPEG als
-- data:-Adresse), Patrick: „Musterbild zu den Sweatjacken“
alter table public.berufskleider_artikel add column if not exists bild text;
notify pgrst, 'reload schema';

-- Seit 1.1245.0: Preis je Kleider-Artikel (CHF), Patrick: „wo kann ich die
-- Daten der Artikel bearbeiten, Preis, Lieferant etc.?“
alter table public.berufskleider_artikel add column if not exists preis numeric(10,2);
notify pgrst, 'reload schema';
select case when exists (select 1 from information_schema.columns where table_name = 'berufskleider_artikel'
  and column_name = 'preis') then 'ok' else 'FEHLT' end as preis;
