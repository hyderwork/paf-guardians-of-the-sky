-- Jets bought for real money. Pilots can only read their own rows. Rows come from the payment service through the function "paddle", which uses the service key;
-- no page and no player can write here.
create table public.purchases (
  txn text primary key check (char_length(txn) <= 64),
  pilot uuid not null references auth.users (id) on delete cascade,
  item text not null check (item ~ '^[a-z0-9]{1,24}$'),
  bought timestamptz not null default now(),
  refunded timestamptz
);
create index purchases_pilot on public.purchases (pilot);
alter table public.purchases enable row level security;
revoke all on public.purchases from anon, authenticated;
grant select on public.purchases to authenticated;
grant select, insert, update on public.purchases to service_role;
create policy "own purchases" on public.purchases for select to authenticated using ((select auth.uid()) = pilot);
