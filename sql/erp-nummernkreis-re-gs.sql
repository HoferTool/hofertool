-- Rechnung und Gutschrift: ein gemeinsamer Nummernkreis (wie im Gewatec)
-- Patrick 13. Dezember 2026: „gutschriften und rechnungen müssen über den selben nummernkreis laufen.
-- gutschrift ist wie eine rechnung“. Die App vergibt die nächste Nummer seit 1.1214.0 über beide Arten
-- (src/daten/erp.js, naechsteBelegNr). Diese Datei sorgt dafür, dass die Datenbank keine Rechnung und
-- Gutschrift mit derselben Nummer mehr zulässt, auch wenn zwei Leute gleichzeitig eine anlegen.
-- Der Gewatec-Abgleich (gw_belege_echt in sql/gewatec-abgleich.sql) prüft seit demselben Tag ebenfalls
-- über beide Arten und übernimmt eine kollidierende Gewatec-Nummer nicht, sondern meldet sie.
-- Gefahrlos mehrfach ausführbar.

create unique index if not exists erp_belege_re_gs_nr on public.erp_belege (nr)
  where typ in ('rechnung', 'gutschrift');

notify pgrst, 'reload schema';

-- Probe
select case when to_regclass('public.erp_belege_re_gs_nr') is not null then 'ok' else 'FEHLT' end as nummernkreis_re_gs;
