-- Kundenstamm im HOFER-ERP wie im Gewatec (Patrick 3. Dezember 2026, Fibu-Export-Vergleich:
-- „die stammdaten in den kundenstämmen stimmen nicht genau überein“).
--
-- Was falsch war:
--   - Matchcode: im ERP stand Name 1 oder Name 2 der Anschrift (z.B. 10844 „Antriebssysteme“
--     statt „Dr. Fritz Faulhaber“, 10858 „Messko GmbH“ statt „Messko“). Der Fibu-Export
--     schreibt aber wie Gewatec den Matchcode in die Adresse von Infoniqa.
--   - Name 1 gab es im ERP nicht getrennt vom Matchcode; Name 2 war teils der Matchcode.
--   - Währung stand bei allen Kunden auf CHF. Im Gewatec hat z.B. Faulhaber DE Euro
--     (KundenWaehrung 2 = EUR, 3 = CHF, 5 = USD), darum Konto 1105 im Export.
--
-- Diese Datei
--   1. setzt den Matchcode (erp_partner.name) auf den Gewatec-Matchcode (daten.gewatec.Matchcode),
--   2. setzt Name 1, Name 2 (daten.adresse.name1/name2) aus der Hauptanschrift im Gewatec,
--   3. setzt die Währung aus der letzten Gewatec-Rechnung, sonst aus dem letzten Auftrag.
-- Die alten Werte bleiben in daten.vor_stamm_gewatec (einmal, beim ersten Lauf).
-- Nur Kunden mit Gewatec-Herkunft. Gefahrlos mehrfach ausführbar. Die App läuft auch ohne.

with haupt as (
  select distinct on (r.daten->>'Kundenstamm') r.daten->>'Kundenstamm' ks,
    trim(coalesce(r.daten->>'Name1', '')) n1, trim(coalesce(r.daten->>'Name2', '')) n2
  from gewatec_roh r
  where r.quelle = 'vKundenRechnungsanschrift'
  order by r.daten->>'Kundenstamm',
    -- zuerst die Hauptanschrift (weder Liefer- noch Rechnungsanschrift), dann die Rechnungsanschrift
    (coalesce(r.daten->>'Lieferanschrift', '') = '' and coalesce(r.daten->>'Rechnungsanschrift', '') = '') desc,
    (r.daten->>'Rechnungsanschrift' = '1') desc, (r.daten->>'Anschrift')::int
), waehrung as (
  select ks, case w when '2' then 'EUR' when '3' then 'CHF' when '5' then 'USD' end w from (
    select distinct on (ks) ks, w from (
      select r.daten->>'Kundenstamm' ks, r.daten->>'KundenWaehrung' w, r.daten->>'Rechnungsdatum' d, 1 o
        from gewatec_roh r where r.quelle = 'vRechnungskopf' and coalesce(r.daten->>'KundenWaehrung', '') <> ''
      union all
      select k.ks, a.daten->>'Waehrung', a.daten->>'Auftragsdatum', 2
        from gewatec_roh a
        join (select distinct daten->>'Anschrift' an, daten->>'Kundenstamm' ks from gewatec_roh
              where quelle in ('vKundenRechnungsanschrift', 'vKundenLieferanschrift')) k on k.an = a.daten->>'Anschrift'
        where a.quelle = 'vAuftrag' and coalesce(a.daten->>'Waehrung', '') <> ''
    ) x order by ks, o, d desc
  ) y
), neu as (
  select p.id,
    coalesce(nullif(trim(p.daten->'gewatec'->>'Matchcode'), ''), p.name) name,
    h.n1, h.n2, w.w
  from erp_partner p
  left join haupt h on h.ks = p.daten->>'gewatec_id'
  left join waehrung w on w.ks = p.daten->>'gewatec_id'
  where p.art = 'kunde' and p.daten ? 'gewatec'
)
update erp_partner p set
  name = n.name,
  daten = jsonb_set(jsonb_set(
      case when p.daten ? 'vor_stamm_gewatec' then p.daten
        else p.daten || jsonb_build_object('vor_stamm_gewatec', jsonb_build_object('name', p.name,
          'name2', p.daten->'adresse'->>'name2', 'waehrung', p.daten->>'waehrung')) end,
      '{adresse}', coalesce(p.daten->'adresse', '{}'::jsonb)
        || case when n.n1 is not null then jsonb_build_object('name1', n.n1, 'name2', n.n2) else '{}'::jsonb end),
    '{waehrung}', to_jsonb(coalesce(n.w, p.daten->>'waehrung', 'CHF'))),
  geaendert_am = now()
from neu n
where n.id = p.id
  and (p.name is distinct from n.name
    or (n.n1 is not null and (p.daten->'adresse'->>'name1' is distinct from n.n1 or p.daten->'adresse'->>'name2' is distinct from n.n2))
    or (n.w is not null and p.daten->>'waehrung' is distinct from n.w));

notify pgrst, 'reload schema';

-- Probe: Faulhaber DE hat Matchcode „Dr. Fritz Faulhaber“ und Euro
select case when exists (select 1 from erp_partner where nr = '10844' and name = 'Dr. Fritz Faulhaber' and daten->>'waehrung' = 'EUR')
  then 'ok' else 'FEHLT' end as probe;
