import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { json, onlyPost, readObject } from "../_shared/http.ts";

const EXCLUSION_VIOLATION = "23P01";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const DECISIONS = new Map([
  ["confirm", { from: "pending", to: "confirmed" }],
  ["decline", { from: "pending", to: "declined" }],
  ["cancel", { from: "confirmed", to: "cancelled" }],
]);

/** Staff confirm, decline or cancel a booking. */
export async function decideBooking(req: Request, supabase: SupabaseClient): Promise<Response> {
  const early = onlyPost(req);
  if (early) return early;

  const body = await readObject(req);
  if (!body) return json(400, { error: "Send a JSON object" });

  const { booking_id: id, decision } = body;
  const change = typeof decision === "string" ? DECISIONS.get(decision) : undefined;
  if (typeof id !== "string" || !UUID.test(id)) {
    return json(400, { error: "booking_id must be a booking id" });
  }
  if (!change) return json(400, { error: "decision must be confirm, decline or cancel" });

  // Matching the old status as well means two people cannot decide the same booking.
  const { data, error } = await supabase
    .from("bookings")
    .update({ status: change.to })
    .eq("id", id)
    .eq("status", change.from)
    .select("id, status")
    .maybeSingle();

  if (error?.code === EXCLUSION_VIOLATION) {
    return json(409, { error: "This hall is already booked at that time" });
  }
  if (error) {
    console.error("Could not update booking:", error.code, error.message);
    return json(500, { error: "Could not update the booking. Try again later." });
  }
  // Row level security hides bookings from people who are not staff, so they get this too.
  if (!data) return json(404, { error: `No ${change.from} booking found with this id` });
  return json(200, data);
}
