-- Who may do what:
--   anyone          read halls
--   staff           read bookings and change their status
--   edge functions  add bookings (service_role)

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- security definer, because users cannot read the staff table themselves.
create function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()));
$$;

grant usage on schema private to authenticated;
revoke execute on function private.is_staff() from public;
grant execute on function private.is_staff() to authenticated;

alter table public.halls enable row level security;
alter table public.bookings enable row level security;
alter table public.staff enable row level security;

-- Start from nothing, then grant only what each role needs.
revoke all on public.halls, public.bookings, public.staff from anon, authenticated, service_role;
grant select on public.halls to anon, authenticated, service_role;
grant select, update (status) on public.bookings to authenticated;
grant select, insert on public.bookings to service_role;

create policy "Anyone can see halls"
on public.halls for select
to anon, authenticated
using (true);

create policy "Staff can see bookings"
on public.bookings for select
to authenticated
using ((select private.is_staff()));

create policy "Staff can change bookings"
on public.bookings for update
to authenticated
using ((select private.is_staff()))
with check ((select private.is_staff()));
