import assert from "node:assert/strict";
import { createDatabase, queryAs, users } from "./database.ts";

const db = await createDatabase();
const GRAND_HALL = 1;
const GARDEN_HALL = 2;

async function addBooking(hall: number, start: string, end: string, guests = 100) {
  const { rows } = await queryAs(
    db,
    "service_role",
    null,
    `insert into public.bookings (hall_id, starts_at, ends_at, guests, customer_name, customer_phone)
     values ($1, $2, $3, $4, 'Test Customer', '+994501234567') returning id`,
    [hall, start, end, guests],
  );
  return rows[0].id as string;
}

function setStatus(id: string, status: string, user = users.STAFF) {
  return queryAs(
    db,
    "authenticated",
    user,
    "update public.bookings set status = $2 where id = $1 returning status, decided_by, decided_at",
    [id, status],
  );
}

const code = (expected: string) => (error: unknown) =>
  (error as { code?: string }).code === expected;
const EXCLUSION_VIOLATION = code("23P01");
const CHECK_VIOLATION = code("23514");
const PERMISSION_DENIED = code("42501");

Deno.test("only one of two overlapping bookings can be confirmed", async () => {
  const first = await addBooking(GRAND_HALL, "2030-06-01T18:00Z", "2030-06-01T23:00Z");
  const second = await addBooking(GRAND_HALL, "2030-06-01T22:00Z", "2030-06-02T02:00Z");
  await setStatus(first, "confirmed");
  await assert.rejects(setStatus(second, "confirmed"), EXCLUSION_VIOLATION);

  // Cancelling the first one frees the hall.
  await setStatus(first, "cancelled");
  assert.equal((await setStatus(second, "confirmed")).rows[0].status, "confirmed");
});

Deno.test("back-to-back bookings and other halls do not conflict", async () => {
  const ids = [
    await addBooking(GRAND_HALL, "2030-07-01T10:00Z", "2030-07-01T15:00Z"),
    await addBooking(GRAND_HALL, "2030-07-01T15:00Z", "2030-07-01T20:00Z"),
    await addBooking(GARDEN_HALL, "2030-07-01T10:00Z", "2030-07-01T15:00Z"),
  ];
  for (const id of ids) {
    assert.equal((await setStatus(id, "confirmed")).rows[0].status, "confirmed");
  }
});

Deno.test("a booking must fit the hall and end after it starts", async () => {
  await assert.rejects(
    addBooking(GARDEN_HALL, "2030-08-01T10:00Z", "2030-08-01T15:00Z", 151),
    CHECK_VIOLATION,
  );
  await assert.rejects(
    addBooking(GARDEN_HALL, "2030-08-01T15:00Z", "2030-08-01T10:00Z"),
    CHECK_VIOLATION,
  );
});

Deno.test("a decision records who made it and when", async () => {
  const id = await addBooking(GRAND_HALL, "2030-09-01T10:00Z", "2030-09-01T15:00Z");
  const [row] = (await setStatus(id, "declined")).rows;
  assert.equal(row.decided_by, users.STAFF);
  assert.ok(row.decided_at);
});

Deno.test("people who are not staff cannot see or change bookings", async () => {
  const id = await addBooking(GRAND_HALL, "2030-10-01T10:00Z", "2030-10-01T15:00Z");
  const read = "select * from public.bookings";
  assert.equal((await queryAs(db, "authenticated", users.VISITOR, read)).rows.length, 0);
  assert.equal((await setStatus(id, "confirmed", users.VISITOR)).rows.length, 0);
  await assert.rejects(queryAs(db, "anon", null, read), PERMISSION_DENIED);
});

Deno.test("staff can change the status and nothing else", async () => {
  await assert.rejects(
    queryAs(db, "authenticated", users.STAFF, "update public.bookings set guests = 1"),
    PERMISSION_DENIED,
  );
  await assert.rejects(
    queryAs(db, "authenticated", users.STAFF, "delete from public.bookings"),
    PERMISSION_DENIED,
  );
});

Deno.test("nobody can make themselves staff through the API", async () => {
  await assert.rejects(
    queryAs(db, "authenticated", users.VISITOR, "insert into public.staff values ($1)", [
      users.VISITOR,
    ]),
    PERMISSION_DENIED,
  );
});

Deno.test("the public calendar shows confirmed times without personal data", async () => {
  const confirmed = await addBooking(GARDEN_HALL, "2030-11-05T10:00Z", "2030-11-05T15:00Z");
  await addBooking(GARDEN_HALL, "2030-11-06T10:00Z", "2030-11-06T15:00Z"); // stays pending
  await setStatus(confirmed, "confirmed");

  const { rows } = await queryAs(
    db,
    "anon",
    null,
    "select * from public.busy_times($1, '2030-11-01Z', '2030-12-01Z')",
    [GARDEN_HALL],
  );
  assert.deepEqual(rows, [{
    starts_at: new Date("2030-11-05T10:00Z"),
    ends_at: new Date("2030-11-05T15:00Z"),
  }]);
});
