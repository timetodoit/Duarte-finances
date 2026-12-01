-- The auth hook runs as supabase_auth_admin, which is subject to RLS:
-- without a policy it saw zero allowed emails and rejected everyone.
create policy auth_admin_read on public.allowed_emails
  as permissive for select
  to supabase_auth_admin
  using (true);
