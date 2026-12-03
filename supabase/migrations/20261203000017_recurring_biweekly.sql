-- Subscriptions: detection runs in the app (lib/detect/recurring.ts); this
-- table keeps what the user decided (cancelled / ignored) plus a snapshot.
alter table public.recurring drop constraint if exists recurring_interval_check;
alter table public.recurring add constraint recurring_interval_check check (interval in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'));
