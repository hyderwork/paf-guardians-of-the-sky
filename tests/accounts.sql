-- Checks the account rules on a plain Postgres that imitates Supabase's roles. Run by tests/accounts-sql.sh
create role anon nologin; create role authenticated nologin; create schema auth; create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$; grant usage on schema auth, public to anon, authenticated; grant execute on function auth.uid() to anon, authenticated;
insert into auth.users values ('00000000-0000-0000-0000-00000000000a', 'a@x'), ('00000000-0000-0000-0000-00000000000b', 'b@x');
\i supabase/migrations/20261228000000_players.sql
\i supabase/migrations/20261228120000_garage.sql
create function public.t(label text, who text, role_ text, q text, want text) returns text language plpgsql as $$ declare got text; begin perform set_config('test.uid', who, true); execute 'set local role ' || role_; begin execute q into got; exception when others then got := 'ERR'; end; reset role; return case when coalesce(got, 'none') = want then 'ok   ' else 'FAIL ' end || label || '  ' || coalesce(got, 'none'); end $$;
\set A '\'00000000-0000-0000-0000-00000000000a\''
\set B '\'00000000-0000-0000-0000-00000000000b\''
select t('pilot saves a profile', :A, 'authenticated', $$select name from public.save_pilot('Ali', 2, 1)$$, 'Ali');
select t('pilot adds a match', :A, 'authenticated', $$select matches || ' ' || wins || ' ' || kills || ' ' || losses from public.record_match(true, 6, 2)$$, '1 1 6 2');
select t('no second match at once', :A, 'authenticated', $$select kills from public.record_match(true, 6, 2)$$, 'ERR');
select t('pilot reads the own row', :A, 'authenticated', $$select kills from public.players$$, '6');
select t('others see nothing', :B, 'authenticated', $$select count(*) from public.players$$, '0');
select t('guests cannot read', '', 'anon', $$select count(*) from public.players$$, 'ERR');
select t('guests cannot save', '', 'anon', $$select name from public.save_pilot('X', 0, 0)$$, 'ERR');
select t('no direct change of the table', :A, 'authenticated', $$update public.players set kills = 9999 returning kills$$, 'ERR');
select t('no direct insert', :B, 'authenticated', $$insert into public.players (id, kills) values ('00000000-0000-0000-0000-00000000000b', 5) returning kills$$, 'ERR');
select t('no impossible kills', :B, 'authenticated', $$select kills from public.record_match(true, 5000, 0)$$, 'ERR');
select t('no negative losses', :B, 'authenticated', $$select kills from public.record_match(true, 1, -5)$$, 'ERR');
select t('no long names', :B, 'authenticated', $$select name from public.save_pilot(repeat('x', 40), 0, 0)$$, 'ERR');
select t('first match without a profile', :B, 'authenticated', $$select matches from public.record_match(false, 0, 3)$$, '1');
select t('pilot saves the hangar', :A, 'authenticated', $$select garage->>'earned' || ' ' || name || ' ' || kills from public.save_garage('{"v":1,"earned":1900}')$$, '1900 Ali 6');
select t('a hangar has to be an object', :A, 'authenticated', $$select name from public.save_garage('[1,2]')$$, 'ERR');
select t('no huge hangar', :A, 'authenticated', $$select name from public.save_garage(jsonb_build_object('x', repeat('y', 5000)))$$, 'ERR');
select t('guests cannot save a hangar', '', 'anon', $$select name from public.save_garage('{}')$$, 'ERR');
select t('pilot deletes the account', :A, 'authenticated', $$select 'done' from public.delete_account()$$, 'done');
select 'ok   account and row are gone' where not exists (select 1 from auth.users where id = :A) and not exists (select 1 from public.players where id = :A);
select 'ok   the other pilot is untouched' where exists (select 1 from public.players where id = :B);
