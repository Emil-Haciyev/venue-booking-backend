import { createClient } from "npm:@supabase/supabase-js@2";
import { apiKey, supabaseUrl } from "../_shared/env.ts";
import { decideBooking } from "./handler.ts";

Deno.serve((req) => {
  // Act as the signed-in user, so row level security decides what they may change.
  const supabase = createClient(supabaseUrl(), apiKey("PUBLISHABLE"), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return decideBooking(req, supabase);
});
