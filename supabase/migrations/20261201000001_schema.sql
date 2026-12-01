-- Finanças da Casa — schema (CLAUDE.md §4)
-- Money: numeric(12,2), never float. Dates: date (accounting day, Europe/Lisbon).

create extension if not exists pgcrypto;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Households & members ------------------------------------------------------

create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null,
  notify boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index members_household_idx on public.members(household_id);

-- Banks & accounts ----------------------------------------------------------

create table public.bank_connections (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  provider text not null check (provider in ('enable_banking', 'csv')),
  aspsp_name text,
  session_id text,
  valid_until timestamptz,
  status text not null default 'active' check (status in ('active', 'expiring', 'expired', 'revoked', 'error')),
  vault_secret_id uuid, -- token lives in Vault, never in plain text
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index bank_connections_household_idx on public.bank_connections(household_id);

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  connection_id uuid references public.bank_connections(id) on delete set null,
  name text not null,
  bank_name text,
  iban_last4 text check (iban_last4 ~ '^[0-9]{4}$'),
  type text not null default 'checking' check (type in ('checking', 'savings', 'card', 'other')),
  currency text not null default 'EUR',
  balance numeric(12,2),
  balance_at date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index accounts_household_idx on public.accounts(household_id);

-- Classification ------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  slug text not null, -- stable key for seed rules and code
  name text not null,
  parent_id uuid references public.categories(id) on delete set null,
  kind text not null check (kind in ('expense', 'income', 'transfer')),
  icon text,
  color text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, slug)
);
create index categories_parent_idx on public.categories(parent_id);

create table public.areas (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  slug text not null,
  name text not null,
  icon text,
  color text,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, slug)
);

create table public.category_rules (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  match_field text not null default 'merchant' check (match_field in ('merchant', 'description_raw')),
  match_type text not null default 'contains' check (match_type in ('contains', 'regex', 'equals')),
  pattern text not null,
  category_id uuid references public.categories(id) on delete cascade,
  area_id uuid references public.areas(id) on delete cascade,
  priority int not null default 10, -- higher wins
  source text not null default 'user' check (source in ('user', 'claude_approved', 'seed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (category_id is not null or area_id is not null)
);
create index category_rules_household_idx on public.category_rules(household_id, priority desc);

-- Transactions --------------------------------------------------------------

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  source text not null default 'csv' check (source in ('csv', 'enable_banking')),
  file_name text,
  rows_total int not null default 0,
  rows_new int not null default 0,
  rows_dup int not null default 0,
  rows_error int not null default 0,
  created_by uuid references auth.users(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  booked_at date not null,
  amount numeric(12,2) not null, -- negative = money out
  description_raw text not null,
  merchant text not null,
  category_id uuid references public.categories(id) on delete set null,
  area_id uuid references public.areas(id) on delete set null,
  categorised_by text check (categorised_by in ('rule', 'user', 'claude')),
  external_id text,
  hash text not null,
  import_batch_id uuid references public.import_batches(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, hash)
);
create index transactions_household_date_idx on public.transactions(household_id, booked_at desc);
create index transactions_category_idx on public.transactions(category_id);
create index transactions_area_idx on public.transactions(area_id);
create index transactions_uncategorised_idx on public.transactions(household_id) where category_id is null;
create unique index transactions_external_idx on public.transactions(account_id, external_id) where external_id is not null;

-- Planning (v2) -------------------------------------------------------------

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  scope text not null check (scope in ('category', 'area')),
  category_id uuid references public.categories(id) on delete cascade,
  area_id uuid references public.areas(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  period text not null default 'month' check (period in ('month')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'category' and category_id is not null) or (scope = 'area' and area_id is not null))
);

create table public.recurring (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  merchant text not null,
  avg_amount numeric(12,2),
  last_amount numeric(12,2),
  interval text not null check (interval in ('weekly', 'monthly', 'quarterly', 'yearly')),
  next_expected date,
  status text not null default 'active' check (status in ('active', 'cancelled', 'ignored')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, merchant)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  target_amount numeric(12,2) not null,
  current_amount numeric(12,2) not null default 0,
  target_date date,
  area_id uuid references public.areas(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name text not null,
  principal numeric(12,2) not null,
  outstanding numeric(12,2),
  rate numeric(6,4),
  spread numeric(6,4),
  euribor_index text,
  installment numeric(12,2),
  start_date date,
  end_date date,
  area_id uuid references public.areas(id) on delete set null,
  match_pattern text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Alerts, Claude output, push -----------------------------------------------

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  type text not null check (type in ('unusual', 'duplicate', 'budget', 'price_increase', 'bank_expiring')),
  transaction_id uuid references public.transactions(id) on delete cascade,
  payload jsonb not null default '{}',
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index alerts_unseen_idx on public.alerts(household_id) where seen_at is null;

create table public.insights (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  kind text not null check (kind in ('weekly', 'monthly')),
  period_start date not null,
  period_end date not null,
  title text not null,
  body_md text not null,
  highlights jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.suggestions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  transaction_id uuid references public.transactions(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  area_id uuid references public.areas(id) on delete cascade,
  rule_pattern text,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers on every table
do $$
declare t text;
begin
  foreach t in array array[
    'households','members','bank_connections','accounts','categories','areas','category_rules',
    'import_batches','transactions','budgets','recurring','goals','loans','alerts','insights',
    'suggestions','push_subscriptions'
  ] loop
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;
