-- One row for each signed-in pilot. Players read only their own row, and change it only through the functions below.
create table public.players (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default '' check (char_length(name) <= 16),
  jet smallint not null default 0 check (jet between 0 and 19),
  skin smallint not null default 0 check (skin between 0 and 49),
  matches int not null default 0 check (matches >= 0),
  wins int not null default 0 check (wins between 0 and matches),
  kills int not null default 0 check (kills >= 0),
  losses int not null default 0 check (losses >= 0),
  last_match timestamptz
);
alter table public.players enable row level security;
revoke all on public.players from anon, authenticated;
grant select on public.players to authenticated;
create policy "own row" on public.players for select to authenticated using ((select auth.uid()) = id);

create function public.save_pilot(p_name text, p_jet int, p_skin int) returns public.players language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.players;
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into public.players as p (id, name, jet, skin) values (me, p_name, p_jet, p_skin)
  on conflict (id) do update set name = excluded.name, jet = excluded.jet, skin = excluded.skin returning * into r;
  return r;
end $$;

-- adds one finished match; the limits keep a tampered page from writing nonsense
create function public.record_match(p_win boolean, p_kills int, p_losses int) returns public.players language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.players;
begin
  if me is null then raise exception 'not signed in'; end if;
  if p_kills not between 0 and 60 or p_losses not between 0 and 200 then raise exception 'impossible result'; end if;
  insert into public.players (id) values (me) on conflict (id) do nothing;
  update public.players set matches = matches + 1, wins = wins + (coalesce(p_win, false))::int, kills = kills + p_kills, losses = losses + p_losses, last_match = now()
  where id = me and (last_match is null or last_match < now() - interval '15 seconds') returning * into r;
  if r.id is null then raise exception 'too soon'; end if;
  return r;
end $$;

-- removes the account itself; the row above goes with it
create function public.delete_account() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.save_pilot(text, int, int), public.record_match(boolean, int, int), public.delete_account() from public, anon;
grant execute on function public.save_pilot(text, int, int), public.record_match(boolean, int, int), public.delete_account() to authenticated;
