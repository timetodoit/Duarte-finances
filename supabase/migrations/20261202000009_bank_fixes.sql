-- Fixes after the first real bank connection:
-- 1. ON CONFLICT (household_id, external_id) needs a full unique constraint,
--    not a partial index (NULLs stay distinct, so manual accounts are fine).
-- 2. A new authorisation for the same bank replaces the session of the
--    existing connection instead of adding another one.
-- 3. Removing a connection also deletes its Vault secret.

drop index if exists public.accounts_external_idx;
alter table public.accounts add constraint accounts_household_external_key unique (household_id, external_id);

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
  select c.id, c.vault_secret_id into conn_id, secret_id
  from public.bank_connections c
  where c.household_id = p_household and c.provider = 'enable_banking' and c.aspsp_name = p_aspsp
  order by c.created_at desc
  limit 1;

  if conn_id is not null and secret_id is not null then
    perform vault.update_secret(secret_id, p_session_id);
    update public.bank_connections
      set valid_until = p_valid_until, status = 'active', last_error = null
      where id = conn_id;
    return conn_id;
  end if;

  secret_id := vault.create_secret(p_session_id, 'enable_banking_session_' || gen_random_uuid(), 'Enable Banking session for ' || p_aspsp);
  insert into public.bank_connections (household_id, provider, aspsp_name, valid_until, status, vault_secret_id, created_by)
  values (p_household, 'enable_banking', p_aspsp, p_valid_until, 'active', secret_id, p_user)
  returning id into conn_id;
  return conn_id;
end;
$$;

create or replace function public.bank_delete_connection(p_connection uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret_id uuid;
begin
  select vault_secret_id into secret_id from public.bank_connections where id = p_connection;
  delete from public.bank_connections where id = p_connection; -- accounts keep their movements (connection_id -> null)
  if secret_id is not null then
    delete from vault.secrets where id = secret_id;
  end if;
end;
$$;

revoke execute on function public.bank_delete_connection(uuid) from public, anon, authenticated;
grant execute on function public.bank_delete_connection(uuid) to service_role;

-- Clean up the duplicate created by the failed first attempt (keep the newest).
select public.bank_delete_connection(c.id)
from public.bank_connections c
where c.provider = 'enable_banking'
  and exists (
    select 1 from public.bank_connections n
    where n.household_id = c.household_id and n.aspsp_name = c.aspsp_name and n.created_at > c.created_at
  );
delete from public.bank_auth_states where created_at < now() - interval '1 hour';
