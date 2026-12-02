-- One connection per bank *login* (e.g. Duarte's and Sara's Santander logins),
-- not one per bank. The Edge Function decides which connection a new session
-- replaces (the one whose accounts it covers) and passes it explicitly.

drop function if exists public.bank_store_session(uuid, uuid, text, text, timestamptz);

create or replace function public.bank_store_session(
  p_household uuid, p_user uuid, p_aspsp text, p_session_id text, p_valid_until timestamptz, p_connection uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret_id uuid;
  conn_id uuid;
begin
  if p_connection is not null then
    select c.id, c.vault_secret_id into conn_id, secret_id
    from public.bank_connections c
    where c.id = p_connection and c.household_id = p_household;
  end if;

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

revoke execute on function public.bank_store_session(uuid, uuid, text, text, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.bank_store_session(uuid, uuid, text, text, timestamptz, uuid) to service_role;
