/** Supabase provides these variables to every Edge Function. */
export function supabaseUrl(): string {
  return Deno.env.get("SUPABASE_URL")!;
}

export function apiKey(kind: "PUBLISHABLE" | "SECRET"): string {
  return JSON.parse(Deno.env.get(`SUPABASE_${kind}_KEYS`)!).default;
}
