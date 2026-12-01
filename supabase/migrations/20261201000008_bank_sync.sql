-- Enable Banking sync (CLAUDE.md §6, fase 2)
-- Session ids live in Vault; only the bank-sync Edge Function (service role)
-- can store or read them. The daily job calls the function with a secret
-- kept in Vault as well.

create extension if not exists pg_net;
create extension if not exists pg_cron;

alter table public.accounts add column external_id text;
create unique index accounts_external_idx on public.accounts(household_id, external_id) where external_id is not null;

alter table public.bank_connections
  add column last_synced_at timestamptz,
  add column last_error text,
  add column created_by uuid references auth.users(id) on delete set null;

-- Pending bank authorisations (OAuth "state"), service role only.
create table public.bank_auth_states (
  state text primary key,
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  aspsp_name text not null,
  aspsp_country text not null default 'PT',
  created_at timestamptz not null default now()
);
alter table public.bank_auth_states enable row level security; -- no policies
revoke all on public.bank_auth_states from anon, authenticated;

-- Store an Enable Banking session in Vault and register the connection.
create or replace function public.bank_store_session(
  p_household uuid, p_user uuid, p_aspsp text, p_session_id text, p_valid_until timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret_id uuid;
  conn_id uuid;
begin
  secret_id := vault.create_secret(p_session_id, 'enable_banking_session_' || gen_random_uuid(), 'Enable Banking session for ' || p_aspsp);
  insert into public.bank_connections (household_id, provider, aspsp_name, valid_until, status, vault_secret_id, created_by)
  values (p_household, 'enable_banking', p_aspsp, p_valid_until, 'active', secret_id, p_user)
  returning id into conn_id;
  return conn_id;
end;
$$;

create or replace function public.bank_get_session(p_connection uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret
  from public.bank_connections c
  join vault.decrypted_secrets s on s.id = c.vault_secret_id
  where c.id = p_connection;
$$;

create or replace function public.bank_cron_secret()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'bank_sync_cron_secret';
$$;

revoke execute on function public.bank_store_session(uuid, uuid, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.bank_get_session(uuid) from public, anon, authenticated;
revoke execute on function public.bank_cron_secret() from public, anon, authenticated;
grant execute on function public.bank_store_session(uuid, uuid, text, text, timestamptz) to service_role;
grant execute on function public.bank_get_session(uuid) to service_role;
grant execute on function public.bank_cron_secret() to service_role;

-- Random secret for the daily job (generated here, never leaves the database/Vault).
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'bank_sync_cron_secret', 'Shared secret: pg_cron -> bank-sync');

-- Daily sync at 06:00 UTC (06:00 in Lisbon in winter, 07:00 in summer).
select cron.schedule(
  'bank-sync-daily',
  '0 6 * * *',
  $$
  select net.http_post(
    url := 'https://xpvoafdtmkijyrjtrgen.supabase.co/functions/v1/bank-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', public.bank_cron_secret()),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $$
);
