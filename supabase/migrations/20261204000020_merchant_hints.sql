-- Merchant hints: who an unclear bank name most likely is ("PJBHOBBYSPZ" ->
-- Super-Hobby, a model-kit shop). Written by Claude (this session, later the
-- weekly check-up); shown when categorising. Never applied automatically.

create table public.merchant_hints (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  pattern text not null,              -- substring of the normalised merchant (uppercase, no accents)
  title text not null,                -- "Super-Hobby (loja online de modelismo)"
  body text,                          -- short explanation, pt-PT
  category_id uuid references public.categories(id) on delete set null,
  area_id uuid references public.areas(id) on delete set null,
  confidence text not null default 'medium' check (confidence in ('high', 'medium', 'low')),
  source text not null default 'claude' check (source in ('claude', 'user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (household_id, pattern)
);

create trigger set_updated_at before update on public.merchant_hints
  for each row execute function public.set_updated_at();

alter table public.merchant_hints enable row level security;
create policy household_rw on public.merchant_hints
  for all to authenticated
  using (household_id in (select public.my_household_ids()))
  with check (household_id in (select public.my_household_ids()));
