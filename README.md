# Venue Booking Backend

A small Supabase backend for wedding halls. Customers request a date, staff confirm or decline it, and the database makes sure a hall can never be booked twice for the same time.

## How it works

```mermaid
sequenceDiagram
  participant C as Customer
  participant R as request-booking
  participant D as Database
  participant S as Staff
  participant X as decide-booking
  C->>R: hall, time, guests, phone
  R->>D: save as pending
  S->>X: confirm
  X->>D: change to confirmed
  D-->>X: refused if the time is taken
  X-->>S: 200 confirmed or 409 already booked
```

## Design decisions

- **The database prevents double booking, not the code.** Checking for a free slot and then saving leaves a gap in which two people can book the same hall. An exclusion constraint closes it. See [`tables.sql`](supabase/migrations/20261219000100_tables.sql).
- **Customer data stays private.** Row level security lets only staff read bookings. The public calendar uses `busy_times`, which returns times and nothing else.
- **Each function gets only the access it needs.** `decide-booking` acts as the signed-in user, so the database decides what they may change. Only `request-booking` uses the secret key, because customers have no account.
- **Times must include an offset.** `18:00` alone means different moments in Baku and Riga, so it is rejected.

## Structure

| Path | What is inside |
| --- | --- |
| `supabase/migrations` | Tables, triggers, access rules and the calendar function |
| `supabase/functions/request-booking` | Public endpoint for customers |
| `supabase/functions/decide-booking` | Endpoint for staff: confirm, decline or cancel |
| `tests` | Tests for the database rules and both functions |

## API

### `POST /functions/v1/request-booking`

```json
{
  "hall_id": 1,
  "starts_at": "2030-06-12T18:00:00+04:00",
  "ends_at": "2030-06-12T23:00:00+04:00",
  "guests": 250,
  "customer_name": "Aysel",
  "customer_phone": "+994 50 123 45 67"
}
```

Returns `201` with the booking id, `400` for bad input or too many guests, and `404` for an unknown hall.

### `POST /functions/v1/decide-booking`

Needs the access token of a signed-in staff member.

```json
{ "booking_id": "7d0c1b5e-3f0a-4b59-9a55-0f4c3a1f2b6d", "decision": "confirm" }
```

`decision` is `confirm`, `decline` or `cancel`. Returns `200`, `409` if the hall is already booked, and `404` if there is no such booking to decide.

### `POST /rest/v1/rpc/busy_times`

```json
{ "hall": 1, "from_time": "2030-06-01T00:00:00Z", "to_time": "2030-07-01T00:00:00Z" }
```

## Run the tests

You only need [Deno](https://deno.com). The tests start Postgres in memory, so there is no Docker and no Supabase account to set up.

```bash
deno task test
```

## Deploy

Create a project on [supabase.com](https://supabase.com), then:

```bash
npx supabase login
npx supabase link
npx supabase db push --include-seed
npx supabase functions deploy
```

To make someone staff, create their user under **Authentication**, then run this in the SQL editor:

```sql
insert into public.staff (user_id)
select id from auth.users where email = 'person@example.com';
```

## Not included yet

`request-booking` is public and has no rate limit or CAPTCHA. Add one before using it on a busy site.
