-- Helpers live in a schema that the API does not expose.
create schema if not exists private;

-- A check constraint cannot read another table, so a trigger compares guests
-- with the capacity of the hall.
create function private.check_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.guests > (select capacity from public.halls where id = new.hall_id) then
    raise exception 'Too many guests for this hall' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger check_capacity
before insert or update of hall_id, guests on public.bookings
for each row execute function private.check_capacity();

-- Record who changed the status and when.
create function private.record_decision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.decided_at := now();
  new.decided_by := (select auth.uid());
  return new;
end;
$$;

create trigger record_decision
before update of status on public.bookings
for each row when (old.status is distinct from new.status)
execute function private.record_decision();
