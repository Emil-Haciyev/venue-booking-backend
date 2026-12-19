-- Lets one constraint compare a plain column (hall_id) and a time range together.
create extension if not exists btree_gist with schema extensions;

create type public.booking_status as enum ('pending', 'confirmed', 'declined', 'cancelled');

create table public.halls (
  id bigint generated always as identity primary key,
  name text not null unique,
  capacity integer not null check (capacity > 0)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  hall_id bigint not null references public.halls (id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  guests integer not null check (guests > 0),
  customer_name text not null check (char_length(customer_name) between 2 and 100),
  customer_phone text not null check (customer_phone ~ '^\+?[0-9]{7,15}$'),
  status public.booking_status not null default 'pending',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,

  constraint ends_after_start check (ends_at > starts_at),
  constraint at_most_one_day check (ends_at <= starts_at + interval '24 hours'),

  -- Two confirmed bookings can never overlap in the same hall, even when two
  -- people confirm at the same moment. Pending requests may overlap.
  constraint no_double_booking exclude using gist (
    hall_id with =,
    tstzrange(starts_at, ends_at) with &&
  ) where (status = 'confirmed')
);

create index bookings_hall_time on public.bookings (hall_id, starts_at);
