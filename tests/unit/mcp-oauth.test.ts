import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { once } from "node:events";
import { AgentError } from "../../server/gateway";
import { createMcpHttpServer } from "../../server/http";
import { createProjectOAuth, loadProjectOAuth, metadataPrefix } from "../../server/mcpOAuth";

const project = "61f136d9-ad64-4047-80ae-743267b0cb4a";
const other = "61f136d9-ad64-4047-80ae-743267b0cb4b";
const origin = "https://mcp.example.test";
const issuer = "https://auth.example.test/continuum";
const path = `/mcp/projects/${project}`;
const credential = `ctm_${"a".repeat(64)}`;
const config = {
  publicOrigin: origin, issuer, clientId: "chatgpt-staging",
  introspectionUrl: `${issuer}/introspect`, introspectionClientId: "resource-server",
  introspectionSecret: "fixture", grants: [{ project_id: project, subject: "qa-subject", credential }],
};
const active = () => ({
  active: true, iss: issuer, sub: "qa-subject", client_id: config.clientId, aud: `${origin}${path}`,
  exp: Math.floor(Date.now() / 1000) + 60, scope: "project:read project:write", token_type: "Bearer",
});

describe("project OAuth over MCP HTTP", () => {
  const introspect = vi.fn<typeof fetch>();
  let revoked: boolean;
  const operation = vi.fn(async (op: string, args?: Record<string, unknown>) => {
    if (revoked) throw new AgentError("Revoked", "device_revoked");
    if (op === "test_connection") return { retrieval: true, global_access: false, project_ids: [project] };
    return { project_id: args?.project_id, persisted: true, revision: 1 };
  });
  const gateway = vi.fn(() => operation);
  let server: ReturnType<typeof createMcpHttpServer>;
  let base: string;
  let endpoint: string;
  let client: Client | undefined;

  beforeEach(async () => {
    revoked = false;
    introspect.mockReset().mockImplementation(async () => Response.json(active()));
    gateway.mockClear();
    operation.mockClear();
    server = createMcpHttpServer({ gateway, projectLinks: true, oauth: createProjectOAuth(config, introspect) });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    base = `http://127.0.0.1:${address.port}`;
    endpoint = `${base}${path}`;
  });
  afterEach(async () => {
    try { await client?.close(); } finally {
      client = undefined;
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });

  async function connect(token = "oauth-test-token") {
    client = new Client({ name: "test", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    return client;
  }

  it("advertises only the canonical configured project resource", async () => {
    const response = await fetch(endpoint);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain(`resource_metadata="${origin}${metadataPrefix}${path}"`);
    expect(await (await fetch(`${base}${metadataPrefix}${path}`)).json()).toMatchObject({
      resource: `${origin}${path}`, authorization_servers: [issuer],
      scopes_supported: ["project:read", "project:write"],
    });
    expect((await fetch(`${base}${metadataPrefix}/mcp/projects/${other}`)).status).toBe(404);
    expect(gateway).not.toHaveBeenCalled();
  });

  it.each([
    { active: false }, { iss: "https://wrong.example.test" }, { client_id: "other" },
    { sub: "other" }, { aud: `${origin}/mcp/projects/${other}` },
    { aud: [`${origin}${path}`, issuer] }, { exp: 1 }, { nbf: Number.MAX_SAFE_INTEGER },
    { scope: "project:write" }, { token_type: "refresh_token" },
  ])("rejects an invalid issuer response without calling storage (%j)", async claims => {
    introspect.mockResolvedValueOnce(Response.json({ ...active(), ...claims }));
    const response = await fetch(endpoint, { headers: { Authorization: "Bearer oauth-test-token" } });
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain('error="invalid_token"');
    expect(gateway).not.toHaveBeenCalled();
  });

  it("declares scopes and passes only the mapped credential and project to storage", async () => {
    const connected = await connect();
    const { tools } = await connected.listTools();
    expect(tools.find(tool => tool.name === "get_conversation")?._meta?.securitySchemes)
      .toEqual([{ type: "oauth2", scopes: ["project:read"] }]);
    expect(tools.find(tool => tool.name === "publish_progress")?._meta?.securitySchemes)
      .toEqual([{ type: "oauth2", scopes: ["project:read", "project:write"] }]);
    const args = { project_id: project };
    expect((await connected.callTool({ name: "publish_progress", arguments: args })).isError).not.toBe(true);
    expect((await connected.callTool({ name: "get_project_state", arguments: { project_id: other } })).isError).toBe(true);
    expect(gateway).toHaveBeenCalledWith(credential);
    expect(operation).toHaveBeenCalledWith("publish_progress", args);
    expect(operation).not.toHaveBeenCalledWith("get_project_state", { project_id: other });
    const [url, request] = introspect.mock.calls[0];
    expect(url).toBe(config.introspectionUrl);
    expect(request).toMatchObject({ method: "POST", redirect: "error" });
    expect((request?.body as URLSearchParams).get("token")).toBe("oauth-test-token");
  });

  it("allows read access and challenges for write access before invoking storage", async () => {
    introspect.mockImplementation(async () => Response.json({ ...active(), scope: "project:read" }));
    const connected = await connect();
    expect((await connected.callTool({ name: "get_project_state", arguments: { project_id: project } })).isError).not.toBe(true);
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: "Bearer oauth-test-token", "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "publish_progress" } }),
    });
    expect(response.status).toBe(403);
    expect(response.headers.get("www-authenticate")).toContain('error="insufficient_scope"');
    expect(operation).not.toHaveBeenCalledWith("publish_progress", expect.anything());
  });

  it("retains fixed credentials and rechecks the mapped credential after revocation", async () => {
    await connect(credential);
    expect(introspect).not.toHaveBeenCalled();
    revoked = true;
    expect((await fetch(endpoint, { headers: { Authorization: "Bearer oauth-test-token" } })).status).toBe(401);
    expect(gateway).toHaveBeenLastCalledWith(credential);
  });

  it("reports issuer downtime without trying storage or the legacy endpoint", async () => {
    introspect.mockRejectedValueOnce(new Error("unavailable"));
    const headers = { Authorization: "Bearer oauth-test-token" };
    expect((await fetch(endpoint, { headers })).status).toBe(503);
    expect((await fetch(`${base}/mcp`, { headers })).status).toBe(401);
    expect(introspect).toHaveBeenCalledTimes(1);
    expect(gateway).not.toHaveBeenCalled();
  });
});

it("fails closed on partial configuration or a credential reused between identities", () => {
  expect(loadProjectOAuth({})).toBeUndefined();
  expect(() => loadProjectOAuth({ MCP_OAUTH_ISSUER: issuer })).toThrow("Incomplete");
  expect(() => createProjectOAuth({
    ...config, grants: [...config.grants, { project_id: other, subject: "another", credential }],
  })).toThrow("Duplicate");
});
