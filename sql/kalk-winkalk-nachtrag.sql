-- =================================================================
--  KALKULATION: WINKALK-ÜBERNAHME VOLLSTÄNDIG (1.1123.0, 8. Dezember 2026)
--
--  Patrick: Kalkulation 20267595 rechnete im HOFER-ERP tiefere
--  Herstellkosten als WinKalk. Bei der Übernahme fehlten:
--    - Material-Gemeinkosten pauschal (je Staffel)
--    - FGK pauschal und Werkzeugverschleiss je Arbeitsgang
--    - die Laufzeit Std/Tag aus Schichtmodell und Auslastung
--  Dazu rechnete die Kontrolle die Stückzeit mit 0 statt 64 CHF/h und
--  die Spedition das Rüsten mit 0 statt 64 CHF/h (Werte aus WinKalk).
--  Diese Datei: Helfer, neue Übernahme gw_kalk_bauen, Stundensätze.
--  Die bestehenden Kalkulationen hat Claude stückweise nachgezogen.
--  Gefahrlos mehrfach ausführbar.
-- =================================================================
-- Laufzeit Std/Tag aus dem WinKalk-Stundensatz fix (seit 1.1123.0): WinKalk speichert je Staffel den
-- fixen Maschinenstundensatz seines Schichtmodells samt Auslastung (z. B. „122 1-4h“ mit 10 % = 297.62 CHF/h,
-- „122 10-14h“ = 29.76 CHF/h). Die HOFER-ERP-Maschine rechnet fix = Fixkosten im Jahr / (Tage × Laufzeit),
-- also Laufzeit = Fixkosten im Jahr / Tage / Satz (wie stundensatz() in kalkulation.js). Leer bei Maschinen von Hand.
create or replace function public.gw_lauf_aus_satz(p_masch uuid, p_fix numeric) returns text language plpgsql stable as $function$
declare d jsonb; wert numeric; fj numeric; tage numeric; lt numeric;
begin
  if p_masch is null or coalesce(p_fix, 0) <= 0 then return ''; end if;
  select daten into d from kalk_maschinen where id = p_masch;
  if d is null or coalesce(d->>'modus', '') = 'hand' then return ''; end if;
  tage := coalesce(gw_n(d->>'tage'), 0);
  if tage <= 0 then return ''; end if;
  wert := coalesce(gw_n(d->>'anschaffung'), 0) * coalesce(gw_n(d->>'wbf'), 1);
  fj := case when coalesce(gw_n(d->>'nd'), 0) > 0 then wert / gw_n(d->>'nd') else 0 end
      + wert / 2 * coalesce(gw_n(d->>'zins'), 0) / 100
      + coalesce(gw_n(d->>'m2'), 0) * coalesce(gw_n(d->>'miete'), 0)
      + coalesce(gw_n(d->>'lohn'), 0) * coalesce(gw_n(d->>'az'), 0) * tage * coalesce(gw_n(d->>'lohnAnteil'), 100) / 100;
  lt := round(fj / tage / p_fix, 2);
  if lt <= 0 or lt > 24 then return ''; end if;
  return gw_z(lt::text);
end $function$;

-- ---------- Kalkulation aus WinKalk bauen (wie beim ersten Import am 25. November 2026) ----------
create or replace function public.gw_kalk_bauen(p_nr text) returns jsonb language plpgsql as $function$
declare
  k jsonb; z jsonb; st jsonb; avgs jsonb; n int; s jsonb; staffeln jsonb := '[]'; ags jsonb := '[]';
  a jsonb; i int; key text; mid uuid; typ text; m1 text; multi boolean; ext boolean;
  ag jsonb; sv jsonb; je text; f numeric; g numeric; te text; er text; fo text; rf numeric; se numeric;
begin
  select daten into k from gewatec_roh where quelle='tblKLKKopf' and daten->>'Kalkulationsnummer'=p_nr limit 1;
  if k is null then return null; end if;
  -- Stückzahleinheit (1, 100 oder 1000): WinKalk gibt Preise und Materialeinsatz je diese Menge an
  -- (Kalkulation 20267585: 0.45 kg je 100 Stk, Angebotspreis 238 je 100 Stk). Seit 1.999.1 wird der
  -- Einsatz auf ein Stück umgerechnet und die Preiseinheit übernommen (Patrick 1. Dezember 2026).
  se := case coalesce(k->>'Stueckzahleinheit','1') when '100' then 100 when '1000' then 1000 else 1 end;
  select daten into z from gewatec_roh where quelle='tblKLKStaffelZusatz' and daten->>'Kalkulationsnummer'=p_nr limit 1;
  n := greatest(coalesce(nullif(k->>'Staffeln','')::int,1),1);
  select coalesce(jsonb_agg(daten order by (daten->>'StaffelNummer')::int),'[]') into st from gewatec_roh
    where quelle='tblKLKStaffel' and daten->>'Kalkulationsnummer'=p_nr and (daten->>'StaffelNummer')::int <= n;
  select coalesce(jsonb_agg(daten order by (daten->>'Nummer')::int),'[]') into avgs from gewatec_roh
    where quelle='tblKLKAVG' and daten->>'Kalkulationsnummer'=p_nr;
  n := jsonb_array_length(st);
  for i in 0..n-1 loop
    s := st->i;
    staffeln := staffeln || jsonb_build_array(jsonb_build_object(
      'menge', gw_z(s->>'Stueckzahl'), 'lose', gw_z(s->>'FertigungsLose'), 'lieferlose', gw_z(s->>'LieferLose'),
      'angebot', gw_z(s->>'Angebotspreis'), 'ag', '{}'::jsonb,
      -- Material-GK pauschal und Materialpreis je Staffel wie im WinKalk (seit 1.1123.0; vorher fehlte
      -- die pauschale Material-GK ganz, Kalkulation 20267595: 150 CHF)
      'mat', jsonb_strip_nulls(jsonb_build_object('gkPausch', nullif(gw_z(s->>'MaterialkostenGemPauschal'), ''),
        'preis', case when gw_n(s->>'Materialpreis') is distinct from gw_n(st->0->>'Materialpreis') then nullif(gw_z(s->>'Materialpreis'), '') end)),
      'preis', jsonb_build_object(
        'gewinn', gw_z(s->>'GewinnProzent'), 'skonto', gw_z(s->>'SkontoProzent'), 'prov', gw_z(s->>'ProvisionProzent'),
        'vwgk', gw_z(s->>'VwVtGemeinkostenProzent'), 'zinsPct', gw_z(s->>'Verzinsung'), 'zinsMonate', gw_z(s->>'Monate'),
        'transPausch', gw_z(s->>'FrachtPauschal'), 'transPct', gw_z(s->>'FrachtProzent'), 'transport', gw_z(s->>'FrachtPro'),
        'verpPausch', gw_z(s->>'VerpackPauschal'), 'verpPct', gw_z(s->>'VerpackProzent'), 'verpackung', gw_z(s->>'VerpackPro'),
        'sek', '', 'eil', '', 'rabatt', '', 'eilArt', 'pauschal', 'rundung', '0.01', 'waehrung', 'CHF')));
  end loop;
  if n = 0 then
    staffeln := jsonb_build_array(jsonb_build_object('menge','','lose','1','lieferlose','1','angebot','','ag','{}'::jsonb,'preis','{}'::jsonb));
  end if;
  for a in select * from jsonb_array_elements(avgs) loop
    if coalesce(a->>'Deaktiviert','0') <> '0' then continue; end if;
    key := 'w' || (a->>'Nummer');
    typ := nullif(a->>'MaschinenTyp1',''); m1 := nullif(a->>'Maschine1','');
    mid := null;
    if typ is not null then select id into mid from kalk_maschinen where lower(name)=lower(typ) limit 1; end if;
    if mid is null and typ is not null then select id into mid from kalk_maschinen where lower(trim(split_part(name,' (',1)))=lower(trim(typ)) limit 1; end if;
    if mid is null and typ is not null then select id into mid from kalk_maschinen where lower(replace(split_part(name,' (',1),'-',''))=lower(replace(trim(typ),'-','')) limit 1; end if;
    if mid is null and substring(coalesce(m1,'') from '^\s*(\d{3})') is not null then
      select id into mid from kalk_maschinen km where exists (
        select 1 from regexp_matches(coalesce(substring(km.name from '\((.*)\)'),''), '(\d{3})(?:[–-](\d{3}))?', 'g') r
        where substring(m1 from '^\s*(\d{3})')::int between r[1]::int and coalesce(r[2], r[1])::int) limit 1;
    end if;
    if mid is null and m1 = '1000' then select id into mid from kalk_maschinen where id = '62afb8c9-1a6a-4ca8-8d2a-61b7a98302ae'; end if;
    if mid is null and m1 = '1002' then select id into mid from kalk_maschinen where id = '0ab6bd7f-ce5f-46a9-8ae1-b48f594ef39a'; end if;
    if mid is null and m1 = '1003' then select id into mid from kalk_maschinen where id = '32cba0fd-024d-44ed-9443-16b4a999a22a'; end if;
    ext := mid is null and coalesce(nullif(a->>'Kostensatz1',''),'0')::numeric > 0;
    if ext then
      je := case a->>'KostensatzEinheit' when '0' then 'kg' when '3' then '100stk' when '4' then '1000stk' else 'stk' end;
      ag := jsonb_build_object('key',key,'art','extern','bez',coalesce(nullif(a->>'Beschreibung',''),a->>'Arbeitsvorgang',''),
        'extern', gw_z(a->>'Kostensatz1'), 'je', je, 'posten', gw_z(a->>'Postensatz'), 'postenBis', gw_z(a->>'PostensatzBis'));
      for i in 1..n loop
        if i > 5 then exit; end if;
        sv := jsonb_build_object('extern', gw_z(a->>('Kostensatz'||i)));
        staffeln := jsonb_set(staffeln, array[(i-1)::text,'ag',key], sv);
      end loop;
    else
      multi := coalesce(a->>'Multimaschinell','0') = '1';
      for i in 1..least(n,5) loop
        if coalesce(a->>('Stueckzeit'||i),'')<>coalesce(a->>'Stueckzeit1','') or coalesce(a->>('Ruestzeit'||i),'')<>coalesce(a->>'Ruestzeit1','')
          or coalesce(a->>('RuestzeitFolgeruesten'||i),'')<>coalesce(a->>'RuestzeitFolgeruesten1','')
          or coalesce(a->>('FertigungsGKProz'||i),'')<>coalesce(a->>'FertigungsGKProz1','')
          or coalesce(a->>('stAuslastung'||i),'')<>coalesce(a->>'stAuslastung1','')
          or coalesce(a->>('MaschinenStundenSatz_fix'||i),'')<>coalesce(a->>'MaschinenStundenSatz_fix1','')
          or coalesce(a->>('FertigungsGKPausch'||i),'')<>coalesce(a->>'FertigungsGKPausch1','')
          or coalesce(a->>('WerkzeugkostenVerschleiss'||i),'')<>coalesce(a->>'WerkzeugkostenVerschleiss1','') then multi := true; end if;
      end loop;
      for i in 1..greatest(least(n,5),1) loop
        f := case coalesce(a->>('Stueckzeiteinheit'||i),'0') when '1' then 60 when '2' then 3600 else 1 end;
        g := nullif(coalesce(nullif(a->>('StueckzeitPro'||i),''),'1')::numeric,0);
        rf := case coalesce(a->>('RuestzeitEinheit'||i),'2') when '1' then 1/60.0 when '0' then 1/3600.0 else 1 end;
        te := gw_z(round(coalesce(nullif(a->>('Stueckzeit'||i),''),'0')::numeric * f / coalesce(g,1), 4)::text);
        er := gw_z(round(coalesce(nullif(a->>('Ruestzeit'||i),''),'0')::numeric * rf, 4)::text);
        fo := gw_z(round(coalesce(nullif(a->>('RuestzeitFolgeruesten'||i),''),'0')::numeric * rf, 4)::text);
        -- Seit 1.1123.0 auch Werkzeugverschleiss (CHF/Stk, je Stückzahleinheit im WinKalk), FGK pauschal und die
        -- Laufzeit aus dem fixen Stundensatz (Schichtmodell und Auslastung); vorher fehlten alle drei
        sv := jsonb_build_object('te',te,'erst',er,'folge',fo,'fgk',gw_z(a->>('FertigungsGKProz'||i)),
          'laufTag', coalesce(nullif(gw_lauf_aus_satz(mid, gw_n(a->>('MaschinenStundenSatz_fix'||i))), ''), gw_z(a->>('stAuslastung'||i))),
          'werkz', case when coalesce(a->>('WerkzeugkostenVerschleissVerrechnen'||i),'1') = '0' then ''
                   else gw_z(round(coalesce(gw_n(a->>('WerkzeugkostenVerschleiss'||i)),0) / se, 6)::text) end,
          'fgkPausch', gw_z(a->>('FertigungsGKPausch'||i)));
        if i = 1 then
          ag := jsonb_build_object('key',key,'art','intern','bez',coalesce(nullif(a->>'Beschreibung',''),a->>'Arbeitsvorgang',''),
            'masch', coalesce(mid::text,''), 'multi', multi) || sv;
        end if;
        if multi and n >= i then staffeln := jsonb_set(staffeln, array[(i-1)::text,'ag',key], sv); end if;
      end loop;
    end if;
    ags := ags || jsonb_build_array(ag);
  end loop;
  return jsonb_build_object(
    'kopf', jsonb_build_object('kunde',coalesce(k->>'Name1',''),'zusatz',coalesce(k->>'Name2',''),'strasse',coalesce(k->>'Strasse',''),
      'land',coalesce(k->>'Land',''),'plz',coalesce(k->>'Postleitzahl',''),'ort',coalesce(k->>'Ort',''),'artikel',coalesce(k->>'Artikel',''),
      'zeichnung',coalesce(k->>'ArtikelZeichnung',''),'index',coalesce(k->>'Zeichnungsindex',''),'ident',coalesce(k->>'ArtikelNummer',''),
      'bezeichnung',coalesce(k->>'ArtTextZeile1',''),'anfrage',coalesce(k->>'AnfrageNummer',''),'zeichen',coalesce(k->>'AnfrageZeichen',''),
      'notizen', coalesce((select string_agg(daten->>'Kommentar', E'\n' order by gw_n(daten->>'LfdNrKommentar')) from gewatec_roh
                  where quelle='tblKLKKommentar' and daten->>'Kalkulationsnummer'=p_nr), ''),
      'zusatzinfo', coalesce((select string_agg(daten->>'Text', E'\n' order by gw_n(daten->>'Nummer')) from gewatec_roh
                  where quelle='tblKLKTexte' and daten->>'Kalkulationsnummer'=p_nr), '')),
    'staffeln', staffeln,
    'material', jsonb_build_object('bez',coalesce(nullif(k->>'MaterialCode',''),k->>'MatTextZeile1',''),'nr','',
      'preis', gw_z(st->0->>'Materialpreis'),'gk','','gkPausch','','modus','hand','einsatz',gw_z(round(coalesce(nullif(k->>'MaterialEinsatz','')::numeric,0) / se, 6)::text),
      'd','','dichte','','stange','','rest','','laenge','','ausschuss',''),
    'ags', ags,
    'preis', jsonb_build_object('rundung','0.01','waehrung','CHF','eilArt','pauschal','pe',se::int::text),
    'angebot', jsonb_build_object('lieferzeit',coalesce(k->>'Lieferzeit',''),'lieferbed','','versand','','zahlung','','gueltig',''),
    'winkalk', jsonb_build_object('kopf',k,'staffeln',st,'avg',avgs,'zusatz',z));
end $function$;

-- Stundensätze wie im WinKalk: Kontrolle 64 CHF/h auch für die Stückzeit, Spedition rüstet mit 64 CHF/h
update kalk_maschinen set daten = daten || '{"fix":"64"}'::jsonb
  where id = '62afb8c9-1a6a-4ca8-8d2a-61b7a98302ae' and coalesce(nullif(daten->>'fix', ''), '0')::numeric = 0;
update kalk_maschinen set daten = daten || '{"ruest":"64"}'::jsonb
  where id = '32cba0fd-024d-44ed-9443-16b4a999a22a' and coalesce(nullif(daten->>'ruest', ''), '0')::numeric = 0;

notify pgrst, 'reload schema';

-- Probe: Kalkulation 20267595 hat die Material-GK pauschal 150 und Versand FGK pauschal 10
select case when (gw_kalk_bauen('20267595')->'staffeln'->0->'mat'->>'gkPausch') = '150'
  or not exists (select 1 from gewatec_roh where quelle = 'tblKLKKopf' and daten->>'Kalkulationsnummer' = '20267595')
  then 'ok' else 'FEHLT' end as probe;
