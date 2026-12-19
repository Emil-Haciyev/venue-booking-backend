import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { json, onlyPost, readObject } from "../_shared/http.ts";
import { validate } from "./validate.ts";

// Postgres error codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
const FOREIGN_KEY_VIOLATION = "23503";
const CHECK_VIOLATION = "23514";

/** A customer asks for a date. The booking stays pending until staff decide. */
export async function requestBooking(req: Request, supabase: SupabaseClient): Promise<Response> {
  const early = onlyPost(req);
  if (early) return early;

  const body = await readObject(req);
  if (!body) return json(400, { error: "Send a JSON object" });

  const result = validate(body);
  if ("error" in result) return json(400, { error: result.error });

  const { data, error } = await supabase
    .from("bookings")
    .insert(result.data)
    .select("id, status")
    .single();

  if (error?.code === FOREIGN_KEY_VIOLATION) return json(404, { error: "Hall not found" });
  if (error?.code === CHECK_VIOLATION) return json(400, { error: "Too many guests for this hall" });
  if (error) {
    console.error("Could not save booking:", error.code, error.message);
    return json(500, { error: "Could not save the booking. Try again later." });
  }
  return json(201, data);
}
