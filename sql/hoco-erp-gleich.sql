-- =================================================================
--  HOCO NR. UND ERP-ARTIKEL GLEICH HALTEN (1.1050.0, Wunsch Patrick
--  3. Dezember 2026, Variante A)
--
--  Was es macht, einfach gesagt:
--  Artikel, Zeichnungs-Nr., Index und Material stehen an zwei Orten:
--  im Fenster HOCO Nr. (Tabelle hoco_parts) und im ERP-Artikel
--  (Tabelle erp_artikel, Art „hofer“). Ab jetzt ändert eine Änderung
--  auf der einen Seite die andere gleich mit. Der ERP-Artikel ist
--  führend. Leere Werte im ERP überschreiben nichts im HoferTool.
--  Länge, Maschinentypen, Stückzeit und die Zeichnung als PDF gibt es
--  nur in hoco_parts, die werden nicht angefasst.
--
--  Die App läuft auch ohne dieses SQL (sie führt dann die Änderungen
--  aus dem Fenster HOCO Nr. und aus dem ERP-Artikel selbst nach).
--  Mit dem SQL gilt es auch für alles andere, das hoco_parts ändert
--  (Einrichtblatt, Bearbeiten-Fenster, Skripte).
--
--  Gefahrlos mehrfach ausführbar, ohne drop. Am Ende eine Probe mit ok / FEHLT.
-- =================================================================

-- ERP → HoferTool
create or replace function public.erp_artikel_nach_hoco()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  mat text;
  new_bez text; new_zei text; new_idx text;
  mat_geaendert boolean;
begin
  -- Nur die erste Stufe: so prallt eine Änderung nicht hin und her
  if pg_trigger_depth() > 1 or new.art is distinct from 'hofer' then
    return new;
  end if;
  -- Nur was sich am ERP-Artikel wirklich geändert hat (oder beim Anlegen),
  -- sonst würde jedes Speichern (z. B. ein Preis) alle vier Angaben drüberschreiben
  if tg_op = 'UPDATE' then
    if new.bezeichnung is not distinct from old.bezeichnung then new_bez := null; else new_bez := new.bezeichnung; end if;
    if new.zeichnung   is not distinct from old.zeichnung   then new_zei := null; else new_zei := new.zeichnung; end if;
    if new.idx         is not distinct from old.idx         then new_idx := null; else new_idx := new.idx; end if;
    mat_geaendert := (new.daten ->> 'material') is distinct from (old.daten ->> 'material')
      or (new.daten ->> 'rohmaterial_id') is distinct from (old.daten ->> 'rohmaterial_id');
  else
    new_bez := new.bezeichnung; new_zei := new.zeichnung; new_idx := new.idx; mat_geaendert := true;
  end if;
  if mat_geaendert then
    select r.nr into mat from erp_artikel r where r.id::text = new.daten ->> 'rohmaterial_id';
    mat := nullif(btrim(coalesce(mat, new.daten ->> 'material', '')), '');
  end if;
  update hoco_parts h set
    bezeichnung   = coalesce(nullif(btrim(coalesce(new_bez, '')), ''), h.bezeichnung),
    zeichnungs_nr = coalesce(nullif(btrim(coalesce(new_zei, '')), ''), h.zeichnungs_nr),
    index_nr      = coalesce(nullif(btrim(coalesce(new_idx, '')), ''), h.index_nr),
    material      = coalesce(mat, h.material)
  where h.hoco_nr = new.nr
    and (   (nullif(btrim(coalesce(new_bez, '')), '') is not null and h.bezeichnung   is distinct from btrim(new_bez))
         or (nullif(btrim(coalesce(new_zei, '')), '')   is not null and h.zeichnungs_nr is distinct from btrim(new_zei))
         or (nullif(btrim(coalesce(new_idx, '')), '')         is not null and h.index_nr      is distinct from btrim(new_idx))
         or (mat is not null and h.material is distinct from mat));
  return new;
end;
$$;

-- HoferTool → ERP
create or replace function public.hoco_parts_nach_erp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  a erp_artikel;
  d jsonb;
  roh_id uuid;
  aenderung boolean := false;
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;
  select * into a from erp_artikel where art = 'hofer' and nr = new.hoco_nr limit 1;
  if not found then
    return new;
  end if;
  d := coalesce(a.daten, '{}'::jsonb);
  if new.bezeichnung is distinct from old.bezeichnung
     and nullif(btrim(coalesce(new.bezeichnung, '')), '') is distinct from nullif(btrim(coalesce(a.bezeichnung, '')), '') then
    a.bezeichnung := nullif(btrim(coalesce(new.bezeichnung, '')), ''); aenderung := true;
  end if;
  if new.zeichnungs_nr is distinct from old.zeichnungs_nr
     and nullif(btrim(coalesce(new.zeichnungs_nr, '')), '') is distinct from nullif(btrim(coalesce(a.zeichnung, '')), '') then
    a.zeichnung := nullif(btrim(coalesce(new.zeichnungs_nr, '')), ''); aenderung := true;
  end if;
  -- Index: nie leeren; der alte kommt wie bei „Neuer Index“ in den Verlauf
  if new.index_nr is distinct from old.index_nr
     and nullif(btrim(coalesce(new.index_nr, '')), '') is not null
     and btrim(new.index_nr) is distinct from coalesce(a.idx, '') then
    if coalesce(a.idx, '') <> '' then
      d := jsonb_set(d, '{indexe}', coalesce(d -> 'indexe', '[]'::jsonb)
        || jsonb_build_array(jsonb_build_object('idx', a.idx, 'bis', to_char(current_date, 'YYYY-MM-DD'), 'notiz', 'aus HOCO Nr.')));
    end if;
    a.idx := btrim(new.index_nr); aenderung := true;
  end if;
  if new.material is distinct from old.material
     and nullif(btrim(coalesce(new.material, '')), '') is distinct from nullif(btrim(coalesce(d ->> 'material', '')), '') then
    select r.id into roh_id from erp_artikel r where r.art = 'rohmaterial' and r.nr = btrim(coalesce(new.material, '')) limit 1;
    d := jsonb_set(d, '{material}', to_jsonb(btrim(coalesce(new.material, ''))));
    d := jsonb_set(d, '{rohmaterial_id}', coalesce(to_jsonb(roh_id), 'null'::jsonb));
    aenderung := true;
  end if;
  if aenderung then
    update erp_artikel set bezeichnung = a.bezeichnung, zeichnung = a.zeichnung, idx = coalesce(a.idx, ''),
      daten = d, geaendert_am = now()
    where id = a.id;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'erp_artikel_hoco_gleich') then
    create trigger erp_artikel_hoco_gleich after insert or update on public.erp_artikel
      for each row execute function public.erp_artikel_nach_hoco();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'hoco_parts_erp_gleich') then
    create trigger hoco_parts_erp_gleich after update of bezeichnung, zeichnungs_nr, index_nr, material on public.hoco_parts
      for each row execute function public.hoco_parts_nach_erp();
  end if;
end $$;

notify pgrst, 'reload schema';

-- Probe
select case when (select count(*) from pg_trigger where tgname in ('erp_artikel_hoco_gleich', 'hoco_parts_erp_gleich')) = 2
  then 'ok' else 'FEHLT' end as hoco_erp_gleich;
