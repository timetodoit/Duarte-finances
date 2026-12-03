-- Enable Banking account uids change per session/login; this stable identity
-- (identification_hash or a hash of the IBAN) recognises the same account.
alter table public.accounts add column if not exists bank_identity text;
