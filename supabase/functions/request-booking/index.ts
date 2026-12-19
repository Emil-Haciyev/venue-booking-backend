import { createClient } from "npm:@supabase/supabase-js@2";
import { apiKey, supabaseUrl } from "../_shared/env.ts";
import { requestBooking } from "./handler.ts";

// The secret key skips row level security, so it stays inside this function.
const supabase = createClient(supabaseUrl(), apiKey("SECRET"), {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) => requestBooking(req, supabase));
