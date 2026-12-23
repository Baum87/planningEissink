-- ============================================================
-- 025_audit_log_beveiliging_bewaartermijn.sql
--
-- 1. Beveiliging: ingelogde gebruikers konden via de API zelf
--    (nep)regels in audit_log schrijven (policy audit_log_insert
--    uit 002 + insert-grant uit 006). Dat is niet nodig: de
--    audit-triggers (016) draaien als SECURITY DEFINER en schrijven
--    als eigenaar van de tabel, buiten RLS en grants om.
--    De app zelf schrijft nergens rechtstreeks naar audit_log.
--
-- 2. Privacy (AVG): bewaartermijn van 12 maanden voor audit_log,
--    zoals vermeld in de privacyverklaring. Deze migratie maakt
--    alleen de opschoonfunctie aan — er wordt NIETS verwijderd
--    totdat de functie wordt aangeroepen of ingepland (zie onderaan).
--
-- Raakt geen bestaande data. Veilig om meerdere keren uit te voeren.
-- Uitvoeren in: Supabase → SQL Editor
-- ============================================================

-- ─── 1. Schrijfrechten voor gebruikers intrekken ─────────────

drop policy if exists "audit_log_insert" on audit_log;
revoke insert on public.audit_log from authenticated;
revoke insert on public.audit_log from anon;

-- ─── 2. Opschoonfunctie (bewaartermijn 12 maanden) ───────────

create or replace function opschonen_audit_log()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  aantal integer;
begin
  delete from public.audit_log
  where created_at < now() - interval '12 months';
  get diagnostics aantal = row_count;
  return aantal;
end;
$$;

-- Alleen de database zelf (cron / SQL Editor) mag opschonen.
revoke execute on function opschonen_audit_log() from public;
revoke execute on function opschonen_audit_log() from anon;
revoke execute on function opschonen_audit_log() from authenticated;

-- ─── Validatie ────────────────────────────────────────────────
-- Verwacht: 0 rijen (insert-policy is weg)
select policyname from pg_policies
where tablename = 'audit_log' and cmd = 'INSERT';

-- Verwacht: false
select has_table_privilege('authenticated', 'public.audit_log', 'INSERT') as authenticated_mag_inserten;

-- Ter controle: hoeveel regels zouden nu worden opgeschoond (verwijdert niets)
select count(*) as ouder_dan_12_maanden
from audit_log
where created_at < now() - interval '12 months';

-- ─── Inplannen (handmatig, eenmalig) ─────────────────────────
-- Zet in Supabase → Database → Extensions de extensie pg_cron aan
-- en voer daarna uit om elke nacht om 03:00 op te schonen:
--
--   select cron.schedule(
--     'opschonen-audit-log',
--     '0 3 * * *',
--     $$ select public.opschonen_audit_log(); $$
--   );
