-- Trigger function: never callable through the API.
revoke execute on function public.handle_new_user() from public, anon, authenticated;
-- my_household_ids() stays executable by authenticated on purpose (RLS helper; returns only the caller's household).
