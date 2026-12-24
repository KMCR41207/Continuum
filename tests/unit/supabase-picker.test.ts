import { expect, it, vi } from "vitest";
import { createSupabasePicker } from "../../server/supabasePicker";

const origin = "https://app.example.test";
const ref = "abcdefghijklmnopqrst";
const env = { APP_ORIGIN: origin, SUPABASE_MANAGEMENT_CLIENT_ID: "fixture",
  SUPABASE_MANAGEMENT_CLIENT_SECRET: "fixture-only" };

async function deniedList(token: Record<string, unknown>, projectRef?: string) {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({access_token:"fixture", ...token}))
    .mockResolvedValueOnce(new Response(null,{status:403}))
    .mockResolvedValueOnce(Response.json({ref,name:"My storage"}));
  const pick = createSupabasePicker(env, request);
  const start = await pick("owner",origin,{action:"start",projectRef});
  if (!("authorize" in start.data) || !start.data.authorize) throw Error("Missing consent");
  const url = new URL(start.data.authorize);
  const result = await pick("owner",origin,{action:"list",state:url.searchParams.get("state"),code:"approved"});
  return {url,result,request};
}

it("recovers from denied listing using a verified dashboard project", async () => {
  const {url,result,request} = await deniedList({project_refs:null},ref);
  expect(url.searchParams.get("project_ref")).toBe(ref);
  expect(request.mock.calls[2][0]).toBe("https://api.supabase.com/v1/projects/"+ref);
  expect(result.data).toMatchObject({projects:[{ref,name:"My storage"}]});
});

it("never looks up a requested project outside the grant", async () => {
  const {result,request} = await deniedList({project_refs:["bbbbbbbbbbbbbbbbbbbb"]},ref);
  expect(result.status).toBe(403);
  expect(request).toHaveBeenCalledTimes(1);
});

it("explains missing scopes before requesting projects", async () => {
  for(const scope of [[], "", "projects:read"]) {
    const {result,request} = await deniedList({scope});
    expect(result.status).toBe(403);
    expect(request).toHaveBeenCalledTimes(1);
  }
});

async function authorize(keys: unknown[]) {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ access_token: "private-access", refresh_token: "private-refresh" }))
    .mockResolvedValueOnce(Response.json([{ id: ref, name: "Storage", region: "test", password: "private" }]))
    .mockResolvedValueOnce(Response.json(keys));
  const pick = createSupabasePicker(env, request);
  const start = await pick("owner", origin, { action: "start" });
  if (!("authorize" in start.data) || !start.data.authorize) throw Error("Missing consent URL");
  const query = new URL(start.data.authorize).searchParams;
  expect(query.get("code_challenge_method")).toBe("S256");
  expect(query.get("redirect_uri")).toBe(origin + "/storage");
  const callback = { action: "list", state: query.get("state"), code: "approved" };
  expect((await pick("other", origin, callback)).status).toBe(400);
  const list = await pick("owner", origin, callback);
  expect((await pick("owner", origin, callback)).status).toBe(400);
  expect(list.data).toEqual({ projects: [{ ref, name: "Storage", region: "test" }], handle: expect.any(String) });
  if (!("handle" in list.data)) throw Error("Missing handle");
  return { pick, request, select: { action: "select", state: list.data.handle, ref } };
}

it("keeps management credentials server-side and allows one selection", async () => {
  const {pick, request, select} = await authorize([
    { type: "secret", api_key: "private" }, { type: "publishable", api_key: "sb_publishable_example" },
  ]);
  expect((await pick("other", origin, select)).status).toBe(400);
  expect((await pick("owner", origin, select)).data).toEqual({
    url: "https://" + ref + ".supabase.co", key: "sb_publishable_example",
  });
  expect(request.mock.calls[2][0]).toBe("https://api.supabase.com/v1/projects/" + ref + "/api-keys?reveal=false");
  expect((await pick("owner", origin, select)).status).toBe(400);
});

it("denies an unlisted project before requesting its keys", async () => {
  const {pick, request, select} = await authorize([]);
  expect((await pick("owner", origin, {...select, ref:"anotherproject"})).status).toBe(400);
  expect(request).toHaveBeenCalledTimes(2);
});

it("fails closed when only private keys exist", async () => {
  const {pick, select} = await authorize([{ type: "secret", api_key: "private" }]);
  expect((await pick("owner", origin, select)).status).toBe(502);
});
