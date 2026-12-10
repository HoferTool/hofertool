-- =================================================================
--  GEWATEC-BESTAND DEN FAs ZUORDNEN (Charge = FA Nr.)
--  Wunsch Patrick 9. Dezember 2026: „dann kannst du doch die einlagerungen
--  über den fa zuordnen und die charge füllen oder?“
--
--  Der Lagerbestand aus dem Gewatec steht im HOFER-ERP bisher unter der
--  Charge „GEWATEC“ (Lagerbestand-Abgleich). Das Gewatec führt am Bestand
--  keinen FA, wohl aber an jeder Einlagerung (vLagerbewegung.FertigungsID).
--
--  gw_bestand_fa_charge() verteilt darum je Hofer-Artikel, Index und
--  Lagerplatz den Gewatec-Bestand auf die FAs, und zwar wie im Lager
--  üblich nach „zuerst rein, zuerst raus“: was noch daliegt, stammt aus den
--  NEUSTEN Einlagerungen. Die neuste FA-Einlagerung bekommt so viel, wie sie
--  hatte, dann die nächstältere usw.; was übrig bleibt (z. B. Bestand ohne
--  FA), bleibt Charge „GEWATEC“.
--
--  Gebucht wird nur der Unterschied zum letzten Stand als Korrektur am
--  selben Platz (herkunft „Gewatec FA“, je Paar minus/plus, Summe immer 0).
--  Die Menge am Lager ändert sich also nie. Läuft nach jedem Gewatec-Abgleich
--  (aus gewatec_fa_buchungen) und hält die Zuordnung so aktuell. Buchungen,
--  die im HOFER-ERP selbst gemacht wurden, werden nicht angefasst.
--
--  Gefahrlos mehrfach ausführbar.
-- =================================================================

create or replace function public.gw_bestand_fa_charge()
returns jsonb language plpgsql security definer set search_path = public as $$
declare gr record; f record; rest numeric; nimm numeric; n int := 0;
begin
  -- Bestand im Bereich dieser Zuordnung: Charge GEWATEC und frühere Zuordnungen
  create temp table if not exists t_fc_bal (artikel_id uuid, idx text, lager_id uuid, charge text, menge numeric) on commit drop;
  truncate t_fc_bal;
  insert into t_fc_bal
    select m.artikel_id, coalesce(m.idx, ''), m.lager_id, m.charge, sum(m.menge)
    from erp_bewegungen m join erp_artikel a on a.id = m.artikel_id and a.art = 'hofer'
    where m.charge = 'GEWATEC' or m.herkunft = 'Gewatec FA'
    group by 1, 2, 3, 4;

  -- FA-Einlagerungen aus dem Gewatec je Artikel und Index (Kapazität), neuste zuerst
  create temp table if not exists t_fc_fa (artikel_id uuid, idx text, fa text, menge numeric, zuletzt timestamptz, frei numeric) on commit drop;
  truncate t_fc_fa;
  insert into t_fc_fa
    select g.artikel_id, upper(coalesce(g.idx, '')), g.fa, sum(g.menge), max(g.am), sum(g.menge)
    from erp_bewegungen_gewatec g
    where g.fa <> '' and g.menge > 0 and not g.ohne_buchung and g.artikel_id is not null
      and g.artikel_id in (select distinct artikel_id from t_fc_bal)
    group by 1, 2, 3;

  create temp table if not exists t_fc_soll (artikel_id uuid, idx text, lager_id uuid, charge text, menge numeric) on commit drop;
  truncate t_fc_soll;

  -- je Artikel, Index, Platz verteilen (Plätze mit mehr Bestand zuerst)
  for gr in select artikel_id, idx, lager_id, sum(menge) total from t_fc_bal
           group by 1, 2, 3 having sum(menge) > 0 order by 1, 4 desc loop
    rest := gr.total;
    for f in select ctid, fa, frei from t_fc_fa
             where artikel_id = gr.artikel_id and frei > 0
               and (idx = upper(gr.idx) or gr.idx = '' or gr.idx = '--')
             order by zuletzt desc loop
      exit when rest <= 0;
      nimm := least(rest, f.frei);
      insert into t_fc_soll values (gr.artikel_id, gr.idx, gr.lager_id, f.fa, nimm);
      update t_fc_fa set frei = frei - nimm where ctid = f.ctid;
      rest := rest - nimm;
    end loop;
    if rest <> 0 then insert into t_fc_soll values (gr.artikel_id, gr.idx, gr.lager_id, 'GEWATEC', rest); end if;
  end loop;

  -- Unterschied buchen (Soll minus Ist je Charge)
  with d as (
    select coalesce(s.artikel_id, b.artikel_id) artikel_id, coalesce(s.idx, b.idx) idx, coalesce(s.lager_id, b.lager_id) lager_id,
      coalesce(s.charge, b.charge) charge, coalesce(s.menge, 0) - coalesce(b.menge, 0) delta
    from (select artikel_id, idx, lager_id, charge, sum(menge) menge from t_fc_soll group by 1, 2, 3, 4) s
    full join t_fc_bal b on b.artikel_id = s.artikel_id and b.idx = s.idx and b.lager_id is not distinct from s.lager_id and b.charge = s.charge
    -- Gruppen mit negativem Bestand lassen wir, wie sie sind. Gruppen mit Summe 0 werden dagegen
    -- glattgestellt: der Lagerbestand-Abgleich bucht Abgänge immer auf Charge GEWATEC, auch wenn der
    -- Bestand schon einer FA-Charge zugeordnet war; dann stand am Platz GEWATEC −239 und FA +239
    -- (10332-0259, Patrick 10. Dezember 2026: „wie kann am lager und lagerbestand unterschiedlich sein?“)
    where exists (select 1 from t_fc_bal x where x.artikel_id = coalesce(s.artikel_id, b.artikel_id) and x.idx = coalesce(s.idx, b.idx)
                    and x.lager_id is not distinct from coalesce(s.lager_id, b.lager_id)
                  group by x.artikel_id having sum(x.menge) >= 0)
  ), x as (
    insert into erp_bewegungen (artikel_id, lager_id, charge, menge, art, herkunft, notiz, am, idx)
    select artikel_id, lager_id, charge, delta, 'korrektur', 'Gewatec FA',
      case when charge = 'GEWATEC' then 'Charge aus Gewatec-FA zugeordnet' else 'Charge = FA ' || charge || ' (Einlagerung im Gewatec)' end,
      now(), idx
    from d where abs(delta) > 1e-9
    returning 1)
  select count(*) into n from x;
  return jsonb_build_object('charge_buchungen', n);
end $$;
revoke all on function public.gw_bestand_fa_charge() from public, anon, authenticated;

notify pgrst, 'reload schema';

select case when exists (select 1 from pg_proc where proname = 'gw_bestand_fa_charge') then 'ok' else 'FEHLT' end as probe;
