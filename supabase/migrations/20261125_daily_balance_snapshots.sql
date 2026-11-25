-- Daily Genel Bilanço Snapshot table (TSİ 22:30 Vercel Cron + Manual snapshots)
create table if not exists public.daily_balance_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  snapshot_date date not null,
  taken_at timestamptz not null default now(),
  source text not null default 'cron' check (source in ('cron', 'manual')),
  month_key text not null,
  overall_net numeric(14, 2) not null default 0,
  total_assets_and_income numeric(14, 2) not null default 0,
  portfolio_value numeric(14, 2) not null default 0,
  monthly_income_value numeric(14, 2) not null default 0,
  pending_future_income numeric(14, 2) not null default 0,
  total_all_debts numeric(14, 2) not null default 0,
  remaining_debt numeric(14, 2) not null default 0,
  unpaid_recurring_this_month numeric(14, 2) not null default 0,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, snapshot_date)
);

create index if not exists idx_daily_balance_snapshots_user_date
  on public.daily_balance_snapshots (user_id, snapshot_date desc);

alter table public.daily_balance_snapshots enable row level security;

drop policy if exists "Users can view own daily snapshots" on public.daily_balance_snapshots;
create policy "Users can view own daily snapshots"
  on public.daily_balance_snapshots for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own daily snapshots" on public.daily_balance_snapshots;
create policy "Users can insert own daily snapshots"
  on public.daily_balance_snapshots for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own daily snapshots" on public.daily_balance_snapshots;
create policy "Users can update own daily snapshots"
  on public.daily_balance_snapshots for update
  using (auth.uid() = user_id);

drop policy if exists "Users can delete own daily snapshots" on public.daily_balance_snapshots;
create policy "Users can delete own daily snapshots"
  on public.daily_balance_snapshots for delete
  using (auth.uid() = user_id);
