-- =================================================================
-- Stempel-Panel ohne Saldo (1.1306.0, Wunsch Patrick 18. Dezember 2026:
-- „Panel Eingang soll man von allen nur Kommen und Gehen machen und
-- sehen können“).
-- Die App fragt den Saldo am Panel nicht mehr ab. Damit auch niemand ihn
-- am Panel-Konto vorbei über die Datenbank holt, darf die Funktion
-- zeit_panel_saldo nicht mehr aufgerufen werden. Die Funktion bleibt
-- stehen (zurück mit: grant execute … to authenticated).
-- Gefahrlos mehrfach ausführbar.
-- =================================================================
revoke execute on function public.zeit_panel_saldo(uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';

-- Probe: ok, wenn angemeldete Konten die Funktion nicht mehr aufrufen dürfen
select case when has_function_privilege('authenticated', 'public.zeit_panel_saldo(uuid)', 'execute')
  then 'FEHLT' else 'ok' end as panel_ohne_saldo;
