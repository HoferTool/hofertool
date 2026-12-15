-- Sammelrechnung bei den Kunden aus dem Gewatec nachtragen (Patrick 15. Dezember 2026:
-- „setze den haken überall, wo jemals eine sammelrechnung gemacht wurde“).
--
-- Im Gewatec steht die Einstellung im Reiter Parameter des Kunden (Tabelle für uns gesperrt),
-- darum fehlte sie beim Übernehmen des Kundenstamms. Hier gilt: ein Kunde, der im Gewatec je
-- eine Rechnung über mehr als einen Lieferschein bekam (Gewatec-Export vom 29.11.2026 und
-- gewatec_roh), bekommt im HOFER-ERP „Sammelrechnung“ (erp_partner.daten.sammel = true).
-- Gesetzte Haken werden nie entfernt. Gefahrlos mehrfach ausführbar. Die App läuft auch ohne.

update erp_partner p set
  daten = p.daten || jsonb_build_object('sammel', true, 'sammel_aus_gewatec', '2026-12-15'),
  geaendert_am = now()
where p.art = 'kunde'
  and not coalesce((p.daten->>'sammel')::boolean, false)
  and (p.daten->>'gewatec_id' in ('3','4','7','8','9','10','13','18','19','20','21','23','24','25','26','27','30','35','36','37','41','42','44','49','53','54','57','61','62','64','66','67','76','78','83','93','96','99','103','108','111','112','116','117','118','122','128','133','145','147','149','158','165','170','172','174','181','184','187','188','202','207','230','234')
    or p.daten->>'gewatec_id' in (
      select k.daten->>'Kundenstamm' from gewatec_roh pos
      join gewatec_roh k on k.quelle = 'vRechnungskopf' and k.daten->>'Rechnungskopf' = pos.daten->>'Rechnungskopf'
      where pos.quelle = 'vRechnungsposition' and coalesce(pos.daten->>'LSID', '') <> ''
      group by k.daten->>'Rechnungskopf', k.daten->>'Kundenstamm'
      having count(distinct pos.daten->>'LSID') > 1));

notify pgrst, 'reload schema';

-- Probe: wie viele Kunden haben jetzt Sammelrechnung
select case when count(*) > 0 then 'ok' else 'FEHLT' end probe, count(*) kunden
from erp_partner where art = 'kunde' and coalesce((daten->>'sammel')::boolean, false);
