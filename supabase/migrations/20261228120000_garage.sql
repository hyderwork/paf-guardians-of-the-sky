-- Credits, paints, vinyls, flames and parts of a signed-in pilot. The game checks the content each time it reads it; here it only has to be a small object.
alter table public.players add column garage jsonb check (garage is null or (jsonb_typeof(garage) = 'object' and octet_length(garage::text) <= 3000));

create function public.save_garage(p_garage jsonb) returns public.players language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.players;
begin
  if me is null then raise exception 'not signed in'; end if;
  insert into public.players as p (id, garage) values (me, p_garage) on conflict (id) do update set garage = excluded.garage returning * into r;
  return r;
end $$;
revoke execute on function public.save_garage(jsonb) from public, anon;
grant execute on function public.save_garage(jsonb) to authenticated;
