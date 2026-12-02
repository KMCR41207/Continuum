// Shared PGlite harness for database tests: Supabase-like roles, auth.uid(),
// and every migration in order. Not a test file itself (no .test suffix).
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { readFile, readdir } from "node:fs/promises";

export const users = {
  owner: "11111111-1111-4111-8111-111111111111",
  member: "22222222-2222-4222-8222-222222222222",
  outsider: "33333333-3333-4333-8333-333333333333",
};

export async function createDatabase() {
  const pg = await PGlite.create({ extensions: { vector } });
  await pg.exec(
    "create role anon;create role authenticated;create role service_role bypassrls;create schema auth;" +
      "create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to authenticated,service_role;grant execute on function auth.uid() to authenticated,service_role;",
  );
  await pg.query(
    "insert into auth.users values($1,'owner@example.test',now()),($2,'member@example.test',now()),($3,'outsider@example.test',now())",
    [users.owner, users.member, users.outsider],
  );
  const root = new URL("../../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(root)).filter((f) => f.endsWith(".sql")).sort())
    await pg.exec(await readFile(new URL(file, root), "utf8"));

  const as = async (id: string) => {
    await pg.exec("reset role");
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    await pg.exec("set role authenticated");
  };
  const asAgent = async () => {
    await pg.exec("reset role");
    await pg.query("select set_config('request.jwt.claim.sub','',false)");
    await pg.exec("set role anon");
  };
  const asAdmin = () => pg.exec("reset role");
  const rpc = async <T = any>(name: string, args: unknown[] = []): Promise<T> =>
    (await pg.query<{ r: T }>(`select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) r`, args)).rows[0].r;

  /** Owner workspace with one project and member added as editor. */
  async function workspace(name = "Tests") {
    await as(users.owner);
    const w = await rpc<string>("create_workspace", [name]);
    const p = (await pg.query<{ id: string }>("insert into public.projects(workspace_id,name) values($1,'Atlas') returning id", [w])).rows[0].id;
    await asAdmin();
    await pg.query("insert into public.workspace_members(workspace_id,user_id,role) values($1,$2,'editor') on conflict do nothing", [w, users.member]);
    await as(users.owner);
    return { w, p };
  }
  async function connection(w: string, provider: string, permissions: Record<string, unknown>) {
    await as(users.owner);
    return rpc<{ id: string; token: string }>("configure_connection", [w, null, provider, provider, JSON.stringify(permissions), false, false]);
  }
  async function importConversation(w: string, p: string | null, input: unknown) {
    await as(users.owner);
    return rpc<{ id: string; duplicate: boolean; proposals: number }>("import_conversation", [w, p, JSON.stringify(input), "ignored", null]);
  }
  return { pg, as, asAgent, asAdmin, rpc, workspace, connection, importConversation };
}
export type Database = Awaited<ReturnType<typeof createDatabase>>;
