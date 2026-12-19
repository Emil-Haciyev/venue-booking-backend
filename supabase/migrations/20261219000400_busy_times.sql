-- Lets a public calendar show when a hall is taken. It returns times only, so
-- names and phone numbers never leave the bookings table.
create function public.busy_times(hall bigint, from_time timestamptz, to_time timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select b.starts_at, b.ends_at
  from public.bookings b
  where b.hall_id = hall
    and b.status = 'confirmed'
    and b.starts_at < to_time
    and b.ends_at > from_time
  order by b.starts_at;
$$;

revoke execute on function public.busy_times from public;
grant execute on function public.busy_times to anon, authenticated;
