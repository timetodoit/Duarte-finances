-- Auth (CLAUDE.md §5): only allow-listed emails can sign up.
-- The list lives in the database (the "Before User Created" hook runs inside
-- Postgres, so it can't read Vercel env vars). Fill it with:
--   insert into public.allowed_emails (email, display_name) values ('…', 'Duarte');

create table public.allowed_emails (
  email text primary key check (email = lower(email)),
  display_name text not null,
  created_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security; -- no policies: invisible to the app
revoke all on public.allowed_emails from anon, authenticated;

-- Hook: Authentication → Hooks → "Before User Created" → public.hook_before_user_created
create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  user_email text := lower(event -> 'user' ->> 'email');
begin
  if user_email is not null and exists (select 1 from public.allowed_emails where email = user_email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 403, 'message', 'Email não autorizado.'));
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant select on public.allowed_emails to supabase_auth_admin;
revoke execute on function public.hook_before_user_created(jsonb) from public, anon, authenticated;

-- New allow-listed user → member of the (single) household.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid;
  name text;
begin
  select ae.display_name into name from public.allowed_emails ae where ae.email = lower(new.email);
  if name is null then
    return new; -- not allow-listed (the hook should already have blocked it)
  end if;
  select h.id into hh from public.households h order by h.created_at limit 1;
  insert into public.members (household_id, user_id, display_name)
  values (hh, new.id, name)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
