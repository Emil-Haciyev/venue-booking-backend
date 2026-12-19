import assert from "node:assert/strict";
import { createClient } from "npm:@supabase/supabase-js@2";
import { decideBooking } from "../supabase/functions/decide-booking/handler.ts";
import { requestBooking } from "../supabase/functions/request-booking/handler.ts";
import { validate } from "../supabase/functions/request-booking/validate.ts";

const ID = "7d0c1b5e-3f0a-4b59-9a55-0f4c3a1f2b6d";
const BOOKING = {
  hall_id: 1,
  starts_at: "2030-06-12T18:00:00+04:00",
  ends_at: "2030-06-12T23:00:00+04:00",
  guests: 250,
  customer_name: "Aysel Məmmədova",
  customer_phone: "+994 50 123 45 67",
};

/** A real Supabase client whose network calls get a prepared answer. */
function fakeSupabase(status: number, answer: unknown) {
  const calls: Request[] = [];
  const client = createClient("http://supabase.test", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        calls.push(new Request(input, init));
        return Promise.resolve(Response.json(answer, { status }));
      },
    },
  });
  return { client, calls };
}

function post(body: unknown) {
  return new Request("http://functions.test", {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

Deno.test("request-booking saves a cleaned booking", async () => {
  const { client, calls } = fakeSupabase(201, { id: ID, status: "pending" });
  const response = await requestBooking(post({ ...BOOKING, status: "confirmed" }), client);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: ID, status: "pending" });

  // The time is stored in UTC, and a status sent by the customer is ignored.
  assert.deepEqual(await calls[0].json(), {
    ...BOOKING,
    starts_at: "2030-06-12T14:00:00.000Z",
    ends_at: "2030-06-12T19:00:00.000Z",
    customer_phone: "+994501234567",
  });
});

Deno.test("request-booking explains database errors", async () => {
  for (const [code, status] of [["23503", 404], ["23514", 400], ["XX000", 500]] as const) {
    const { client } = fakeSupabase(400, { code, message: "internal detail" });
    const response = await requestBooking(post(BOOKING), client);
    assert.equal(response.status, status);
    assert.ok(!(await response.text()).includes("internal detail"));
  }
});

Deno.test("bad requests never reach the database", async () => {
  const { client, calls } = fakeSupabase(200, {});
  for (const body of ["not json", "[]", "null", {}]) {
    assert.equal((await requestBooking(post(body), client)).status, 400);
    assert.equal((await decideBooking(post(body), client)).status, 400);
  }
  for (const decision of ["approve", "constructor", 1]) {
    assert.equal((await decideBooking(post({ booking_id: ID, decision }), client)).status, 400);
  }
  const get = new Request("http://functions.test");
  assert.equal((await requestBooking(get, client)).status, 405);
  assert.equal(calls.length, 0);
});

Deno.test("browsers may call the functions from another site", async () => {
  const { client } = fakeSupabase(200, {});
  const options = new Request("http://functions.test", { method: "OPTIONS" });
  const response = await requestBooking(options, client);
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
});

Deno.test("validate rejects bad input", () => {
  const now = new Date("2030-01-01T00:00:00Z");
  const bad = {
    hall_id: ["1", 0, 1.5],
    guests: [0, -5, "20", 10_001],
    starts_at: ["tomorrow", "2030-06-12T18:00:00", "2030-13-12T18:00:00Z", "2029-06-12T18:00:00Z"],
    ends_at: ["2030-06-12T17:00:00+04:00", "2030-06-14T18:00:00+04:00", null],
    customer_name: ["", " A ", 5],
    customer_phone: ["12", "call me", null],
  };
  assert.ok("data" in validate(BOOKING, now));
  for (const [field, values] of Object.entries(bad)) {
    for (const value of values) {
      assert.ok("error" in validate({ ...BOOKING, [field]: value }, now), `${field}: ${value}`);
    }
  }
});

Deno.test("decide-booking only changes a booking with the expected status", async () => {
  const { client, calls } = fakeSupabase(200, [{ id: ID, status: "confirmed" }]);
  const response = await decideBooking(post({ booking_id: ID, decision: "confirm" }), client);
  assert.equal(response.status, 200);
  const { searchParams } = new URL(calls[0].url);
  assert.equal(searchParams.get("id"), `eq.${ID}`);
  assert.equal(searchParams.get("status"), "eq.pending");
  assert.deepEqual(await calls[0].json(), { status: "confirmed" });
});

Deno.test("decide-booking reports a taken hall and a missing booking", async () => {
  const request = () => post({ booking_id: ID, decision: "confirm" });
  const taken = fakeSupabase(409, { code: "23P01", message: "conflict" });
  assert.equal((await decideBooking(request(), taken.client)).status, 409);
  const missing = fakeSupabase(200, []);
  assert.equal((await decideBooking(request(), missing.client)).status, 404);
});
