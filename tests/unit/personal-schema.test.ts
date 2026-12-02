import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { readFile, readdir } from "node:fs/promises";

it("installs the complete personal database schema and protects its compatibility RPC", async () => {
  const pg = await PGlite.create({ extensions: { vector } });
  try {
    await pg.exec(
      "create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;",
    );
    const dir = new URL("../../supabase/migrations/", import.meta.url);
    for (const file of (await readdir(dir))
      .filter((name) => name.endsWith(".sql"))
      .sort())
      await pg.exec(await readFile(new URL(file, dir), "utf8"));
    await expect(
      pg.query("select public.personal_storage_status()"),
    ).rejects.toThrow("Authentication required");
    await pg.exec(
      "select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',false); set role authenticated;",
    );
    const result = await pg.query<{ status: { schema_version: number; compatible: boolean; missing_rpcs: string[]; unsafe_tables: string[] } }>(
      "select public.personal_storage_status() status",
    );
    expect(result.rows[0].status.schema_version).toBe(20);
    expect(result.rows[0].status).toMatchObject({ compatible: true, missing_rpcs: [], unsafe_tables: [] });
    await pg.exec("reset role; alter table public.devices disable row level security; set role authenticated;");
    const unsafe = await pg.query<{ status: { compatible: boolean; unsafe_tables: string[] } }>("select public.personal_storage_status() status");
    expect(unsafe.rows[0].status.compatible).toBe(false);
    expect(unsafe.rows[0].status.unsafe_tables).toContain("devices");
    await pg.exec("reset role; set role anon;");
    await expect(
      pg.query("select public.personal_storage_status()"),
    ).rejects.toThrow(/permission denied/);
  } finally {
    await pg.close();
  }
}, 30_000);
