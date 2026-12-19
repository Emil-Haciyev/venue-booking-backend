import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";

const STAFF = "00000000-0000-0000-0000-000000000001";
const VISITOR = "00000000-0000-0000-0000-000000000002";
export const users = { STAFF, VISITOR };

// The few parts of Supabase that the migrations rely on.
const SUPABASE_BASICS = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema extensions;
  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.user_id', true), '')::uuid $$;
`;

/** Start an empty in-memory Postgres and apply every migration in order. */
export async function createDatabase(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { btree_gist } });
  await db.exec(SUPABASE_BASICS);

  const folder = new URL("../supabase/migrations/", import.meta.url);
  const files = [...Deno.readDirSync(folder)].map((file) => file.name).sort();
  for (const file of files) await db.exec(Deno.readTextFileSync(new URL(file, folder)));
  await db.exec(Deno.readTextFileSync(new URL("../supabase/seed.sql", import.meta.url)));

  await db.query("insert into auth.users values ($1), ($2)", [STAFF, VISITOR]);
  await db.query("insert into public.staff values ($1)", [STAFF]);
  return db;
}

/** Run one query the way the Supabase API would: with a role and a signed-in user. */
export function queryAs(
  db: PGlite,
  role: "anon" | "authenticated" | "service_role",
  user: string | null,
  sql: string,
  params: unknown[] = [],
) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('test.user_id', $1, true)", [user ?? ""]);
    await tx.exec(`set local role ${role}`);
    return await tx.query<Record<string, unknown>>(sql, params);
  });
}
