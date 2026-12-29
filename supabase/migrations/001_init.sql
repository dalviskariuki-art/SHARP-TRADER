-- ============================================================================
-- DKM Paper Trader — database schema (clean paper-trading simulator)
--
-- Run this once against your OWN Supabase project (SQL editor, or commit it
-- under supabase/migrations and let the Supabase <-> GitHub integration apply).
--
-- Tables
--   profiles        one row per auth user (created by trigger on auth.users)
--   devices         one row per browser/device; the admin approves each device
--   paper_accounts  virtual balance per user (starts at 10,000.00 demo USD)
--   paper_trades    virtual trades, opened/settled only through the RPCs below
--
-- Admin
--   The account with email dalviskariuki@gmail.com is the admin. That rule is
--   enforced here in public.is_admin() and cannot be changed by normal users.
--
-- Safety notes
--   * This is a simulator. There is no payments code, no live market data and
--     no mechanism to force wins or losses — outcomes follow the simulated
--     price the client reports at expiry (paper money only).
--   * Row Level Security is enabled on every table.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- admin check
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and lower(p.email) = 'dalviskariuki@gmail.com'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- ----------------------------------------------------------------------------
-- tables
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_id text not null check (length(device_id) between 8 and 100),
  label text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  unique (user_id, device_id)
);

create index if not exists devices_user_idx on public.devices (user_id);
create index if not exists devices_status_idx on public.devices (status);

create table if not exists public.paper_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  balance_cents bigint not null default 1000000 check (balance_cents >= 0),
  starting_cents bigint not null default 1000000 check (starting_cents >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.paper_trades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  asset text not null check (length(asset) between 1 and 40),
  direction text not null check (direction in ('rise', 'fall')),
  stake_cents bigint not null check (stake_cents > 0),
  entry_price numeric(18, 6) not null check (entry_price > 0),
  exit_price numeric(18, 6) check (exit_price is null or exit_price > 0),
  duration_sec integer not null check (duration_sec between 5 and 3600),
  payout_bps integer not null default 8500 check (payout_bps between 0 and 9500),
  status text not null default 'open' check (status in ('open', 'won', 'lost', 'void')),
  opened_at timestamptz not null default now(),
  expires_at timestamptz not null,
  settled_at timestamptz
);

create index if not exists paper_trades_user_idx on public.paper_trades (user_id, opened_at desc);
create index if not exists paper_trades_open_idx on public.paper_trades (status) where status = 'open';

-- ----------------------------------------------------------------------------
-- new auth user -> profile + demo account
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;

  insert into public.paper_accounts (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill any accounts that already exist in auth.users (first run on a
-- project that already has users). Harmless when there are none.
insert into public.profiles (id, email, full_name)
select u.id, lower(coalesce(u.email, '')), coalesce(u.raw_user_meta_data ->> 'full_name', '')
from auth.users u
on conflict (id) do nothing;

insert into public.paper_accounts (user_id)
select p.id from public.profiles p
on conflict (user_id) do nothing;

-- ----------------------------------------------------------------------------
-- row level security
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.devices enable row level security;
alter table public.paper_accounts enable row level security;
alter table public.paper_trades enable row level security;

-- profiles: read your own row; admins read every row. No client-side writes
-- (rows are created by the trigger only, so nobody can edit emails or roles).
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated
  using (id = auth.uid());

drop policy if exists "profiles_select_admin" on public.profiles;
create policy "profiles_select_admin" on public.profiles
  for select to authenticated
  using (public.is_admin());

-- devices: users see their own devices and can register a new one as 'pending'.
-- Only the admin can approve, reject or revoke.
drop policy if exists "devices_select_own" on public.devices;
create policy "devices_select_own" on public.devices
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "devices_insert_own" on public.devices;
create policy "devices_insert_own" on public.devices
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');

drop policy if exists "devices_select_admin" on public.devices;
create policy "devices_select_admin" on public.devices
  for select to authenticated
  using (public.is_admin());

drop policy if exists "devices_update_admin" on public.devices;
create policy "devices_update_admin" on public.devices
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- paper_accounts: read your own (and admins read all). Balances change only
-- through the security-definer functions below.
drop policy if exists "accounts_select_own" on public.paper_accounts;
create policy "accounts_select_own" on public.paper_accounts
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "accounts_select_admin" on public.paper_accounts;
create policy "accounts_select_admin" on public.paper_accounts
  for select to authenticated
  using (public.is_admin());

-- paper_trades: read your own; writes go through the RPCs below.
drop policy if exists "trades_select_own" on public.paper_trades;
create policy "trades_select_own" on public.paper_trades
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "trades_select_admin" on public.paper_trades;
create policy "trades_select_admin" on public.paper_trades
  for select to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- open a paper trade
--   deducts the virtual stake from the caller's demo balance and records the
--   trade. Requires an approved device for the caller.
-- ----------------------------------------------------------------------------
create or replace function public.paper_trade_open(
  p_device_id text,
  p_asset text,
  p_direction text,
  p_stake_cents bigint,
  p_duration_sec integer,
  p_entry_price numeric
)
returns public.paper_trades
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_balance bigint;
  v_trade public.paper_trades;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if not exists (
    select 1
    from public.devices d
    where d.user_id = v_uid
      and d.device_id = p_device_id
      and d.status = 'approved'
  ) then
    raise exception 'device_not_approved';
  end if;

  if p_asset is null or length(p_asset) < 1 or length(p_asset) > 40 then
    raise exception 'bad_asset';
  end if;
  if p_direction is null or p_direction not in ('rise', 'fall') then
    raise exception 'bad_direction';
  end if;
  if p_duration_sec is null or p_duration_sec < 5 or p_duration_sec > 3600 then
    raise exception 'bad_duration';
  end if;
  if p_stake_cents is null or p_stake_cents < 100 then
    raise exception 'bad_stake';
  end if;
  if p_entry_price is null or p_entry_price <= 0 then
    raise exception 'bad_price';
  end if;

  p_entry_price := round(p_entry_price, 6);

  select a.balance_cents
    into v_balance
  from public.paper_accounts a
  where a.user_id = v_uid
  for update;

  if not found then
    raise exception 'no_account';
  end if;
  if v_balance < p_stake_cents then
    raise exception 'insufficient_balance';
  end if;

  update public.paper_accounts
     set balance_cents = balance_cents - p_stake_cents,
         updated_at = now()
   where user_id = v_uid;

  insert into public.paper_trades
    (user_id, asset, direction, stake_cents, entry_price, duration_sec, expires_at)
  values
    (v_uid, p_asset, p_direction, p_stake_cents, p_entry_price, p_duration_sec,
     now() + make_interval(secs => p_duration_sec))
  returning * into v_trade;

  return v_trade;
end;
$$;

revoke all on function public.paper_trade_open(text, text, text, bigint, integer, numeric) from public;
grant execute on function public.paper_trade_open(text, text, text, bigint, integer, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- settle a paper trade (after expiry)
--   rise wins if exit > entry, fall wins if exit < entry; a tie refunds the
--   stake. Winning trades credit stake + payout_bps profit; losing trades
--   credit nothing (the stake was already deducted when the trade opened).
-- ----------------------------------------------------------------------------
create or replace function public.paper_trade_settle(
  p_trade_id uuid,
  p_device_id text,
  p_exit_price numeric
)
returns public.paper_trades
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trade public.paper_trades;
  v_status text;
  v_credit bigint := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  if not exists (
    select 1
    from public.devices d
    where d.user_id = v_uid
      and d.device_id = p_device_id
      and d.status = 'approved'
  ) then
    raise exception 'device_not_approved';
  end if;

  select *
    into v_trade
  from public.paper_trades t
  where t.id = p_trade_id
    and t.user_id = v_uid
  for update;

  if not found then
    raise exception 'trade_not_found';
  end if;
  if v_trade.status <> 'open' then
    raise exception 'trade_already_settled';
  end if;
  if now() < v_trade.expires_at then
    raise exception 'trade_not_expired';
  end if;
  if p_exit_price is null or p_exit_price <= 0 then
    raise exception 'bad_price';
  end if;

  p_exit_price := round(p_exit_price, 6);

  if p_exit_price = v_trade.entry_price then
    v_status := 'void';
    v_credit := v_trade.stake_cents;
  elsif (v_trade.direction = 'rise' and p_exit_price > v_trade.entry_price)
     or (v_trade.direction = 'fall' and p_exit_price < v_trade.entry_price) then
    v_status := 'won';
    v_credit := v_trade.stake_cents + floor(v_trade.stake_cents::numeric * v_trade.payout_bps / 10000)::bigint;
  else
    v_status := 'lost';
    v_credit := 0;
  end if;

  update public.paper_trades
     set status = v_status,
         exit_price = p_exit_price,
         settled_at = now()
   where id = v_trade.id
  returning * into v_trade;

  if v_credit > 0 then
    update public.paper_accounts
       set balance_cents = balance_cents + v_credit,
           updated_at = now()
     where user_id = v_uid;
  end if;

  return v_trade;
end;
$$;

revoke all on function public.paper_trade_settle(uuid, text, numeric) from public;
grant execute on function public.paper_trade_settle(uuid, text, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- admin: reset a user's demo balance back to the starting amount
-- ----------------------------------------------------------------------------
create or replace function public.admin_reset_demo_balance(p_user_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_balance bigint;
begin
  if not public.is_admin() then
    raise exception 'not_admin';
  end if;

  update public.paper_accounts
     set balance_cents = starting_cents,
         updated_at = now()
   where user_id = p_user_id
  returning balance_cents into v_balance;

  if v_balance is null then
    raise exception 'account_not_found';
  end if;

  return v_balance;
end;
$$;

revoke all on function public.admin_reset_demo_balance(uuid) from public;
grant execute on function public.admin_reset_demo_balance(uuid) to authenticated;
