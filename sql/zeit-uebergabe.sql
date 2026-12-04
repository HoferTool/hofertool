-- =================================================================
--  HOFERTIME aus dem HoferTool gleich angemeldet öffnen (1.1085.0)
--  Wunsch Patrick 4. Dezember 2026: „wenn man per hofertool auf time
--  geht soll man gleich auch angemeldet sein wie bei erp“.
--
--  Was es macht: Wer im HoferTool angemeldet ist und auf TIME drückt,
--  bekommt hier einen einmaligen Anmelde-Schlüssel nur für sich selbst
--  (gleiche Art wie bei der PIN-Anmeldung). HOFERTIME tauscht ihn sofort
--  gegen eine eigene Sitzung. So bleiben die beiden Anmeldungen getrennt
--  (Abmelden in HOFERTIME meldet das HoferTool nicht ab). Niemand kommt
--  so in ein fremdes Konto: der Schlüssel gilt nur für die Person, die
--  schon angemeldet ist. Am Stempel-Terminal nimmt HOFERTIME ihn nie an.
--
--  Mehrfach ausführbar. Ohne dieses SQL geht TIME wie bisher auf und
--  fragt nach der Anmeldung.
-- =================================================================

create or replace function public.zeit_uebergabe()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ich uuid := auth.uid();
  mail text;
  h text;
begin
  if ich is null then
    raise exception 'nicht angemeldet';
  end if;
  select u.email into mail
    from auth.users u
   where u.id = ich
     and u.deleted_at is null
     and (u.banned_until is null or u.banned_until < now());
  if mail is null then
    raise exception 'kein Konto';
  end if;
  -- Externe, Dienstkonto und deaktivierte Konten nie
  if exists (select 1 from public.profiles p
              where p.id = ich and (p.is_active = false or p.role in ('extern', 'dienst'))) then
    raise exception 'nicht erlaubt';
  end if;
  -- Zufälliger Schlüssel, nur einmal gültig (Anmeldedienst löscht ihn beim Eintauschen)
  h := encode(sha224(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8')), 'hex');
  delete from auth.one_time_tokens where user_id = ich and token_type = 'recovery_token';
  insert into auth.one_time_tokens (id, user_id, token_type, token_hash, relates_to)
    values (gen_random_uuid(), ich, 'recovery_token', h, lower(mail));
  update auth.users set recovery_token = h, recovery_sent_at = now() where id = ich;
  return h;
end
$$;

revoke all on function public.zeit_uebergabe() from public;
revoke all on function public.zeit_uebergabe() from anon;
grant execute on function public.zeit_uebergabe() to authenticated;

notify pgrst, 'reload schema';

-- Probe: ok oder FEHLT
select case when exists (select 1 from pg_proc where proname = 'zeit_uebergabe'
                          and pronamespace = 'public'::regnamespace)
            then 'ok' else 'FEHLT' end as zeit_uebergabe;
