-- Row Level Security (CLAUDE.md §5)
-- Everything is shared inside the household. Access also requires a session
-- that passed 2FA (aal2): without TOTP the database returns nothing.

create or replace function public.my_household_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.household_id
  from public.members m
  where m.user_id = (select auth.uid())
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2';
$$;

revoke all on function public.my_household_ids() from public, anon;
grant execute on function public.my_household_ids() to authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'accounts','categories','areas','category_rules','import_batches','transactions',
    'budgets','recurring','goals','loans','alerts','insights','suggestions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format($p$
      create policy household_rw on public.%I
        for all to authenticated
        using (household_id in (select public.my_household_ids()))
        with check (household_id in (select public.my_household_ids()))
    $p$, t);
  end loop;
end $$;

-- Households & members: read-only from the app (managed by the auth trigger).
alter table public.households enable row level security;
create policy household_read on public.households
  for select to authenticated
  using (id in (select public.my_household_ids()));

alter table public.members enable row level security;
create policy members_read on public.members
  for select to authenticated
  using (household_id in (select public.my_household_ids()));
create policy members_update_self on public.members
  for update to authenticated
  using (user_id = (select auth.uid()) and household_id in (select public.my_household_ids()))
  with check (user_id = (select auth.uid()));

-- Bank connections: the app may read status; only server code (service role)
-- writes. Tokens are in Vault, referenced by vault_secret_id.
alter table public.bank_connections enable row level security;
create policy bank_connections_read on public.bank_connections
  for select to authenticated
  using (household_id in (select public.my_household_ids()));

-- Push subscriptions: each member manages their own devices.
alter table public.push_subscriptions enable row level security;
create policy push_own on public.push_subscriptions
  for all to authenticated
  using (member_id in (select id from public.members where user_id = (select auth.uid())))
  with check (
    member_id in (select id from public.members where user_id = (select auth.uid()))
    and household_id in (select public.my_household_ids())
  );

-- Anonymous users get nothing.
revoke all on all tables in schema public from anon;
