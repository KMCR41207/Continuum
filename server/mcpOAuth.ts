import { readFileSync } from "node:fs";

export const projectPath = /^\/mcp\/projects\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/;
export const scopedCredential = /^ctm_[a-f0-9]{64}$/;
export const metadataPrefix = "/.well-known/oauth-protected-resource";
const readScope = "project:read";
const writeScope = "project:write";

type ProjectGrant = { project_id: string; subject: string; credential: string };
type OAuthConfig = {
  publicOrigin: string;
  issuer: string;
  introspectionUrl: string;
  introspectionClientId: string;
  introspectionSecret: string;
  clientId: string;
  grants: ProjectGrant[];
};

function httpsUrl(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("MCP OAuth URLs must use HTTPS without credentials, query or fragment");
  return url;
}

export function createProjectOAuth(config: OAuthConfig, fetcher = fetch) {
  const origin = httpsUrl(config.publicOrigin);
  httpsUrl(config.issuer);
  httpsUrl(config.introspectionUrl);
  if (origin.pathname !== "/") throw new Error("MCP OAuth public origin cannot contain a path");
  const grants = new Map<string, Map<string, string>>();
  const credentials = new Set<string>();
  if (!Array.isArray(config.grants) || !config.grants.length || config.grants.length > 1000)
    throw new Error("Invalid MCP OAuth grants");
  for (const grant of config.grants) {
    if (!grant || !projectPath.test(`/mcp/projects/${grant.project_id}`) ||
        typeof grant.subject !== "string" || !grant.subject.trim() ||
        typeof grant.credential !== "string" || !scopedCredential.test(grant.credential))
      throw new Error("Invalid MCP OAuth project grant");
    const subjects = grants.get(grant.project_id) ?? new Map<string, string>();
    if (subjects.has(grant.subject) || credentials.has(grant.credential))
      throw new Error("Duplicate MCP OAuth project grant or credential");
    subjects.set(grant.subject, grant.credential);
    grants.set(grant.project_id, subjects);
    credentials.add(grant.credential);
  }
  const resource = (id: string) => `${origin.origin}/mcp/projects/${id}`;
  const formEncode = (value: string) => new URLSearchParams({ value }).toString().slice(6);
  const basic = Buffer.from(
    `${formEncode(config.introspectionClientId)}:${formEncode(config.introspectionSecret)}`,
  ).toString("base64");

  return {
    hasProject: (id: string) => grants.has(id),
    metadata: (id: string) => ({
      resource: resource(id),
      authorization_servers: [config.issuer],
      bearer_methods_supported: ["header"],
      scopes_supported: [readScope, writeScope],
    }),
    challenge: (id: string, invalid = false, write = false) =>
      `Bearer resource_metadata="${origin.origin}${metadataPrefix}/mcp/projects/${id}", scope="${write ? `${readScope} ${writeScope}` : readScope}"` +
      (write ? ', error="insufficient_scope"' : invalid ? ', error="invalid_token"' : ""),
    async authorize(id: string, token: string) {
      const subjects = grants.get(id);
      if (!subjects) return null;
      const response = await fetcher(config.introspectionUrl, {
        method: "POST",
        headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
        body: new URLSearchParams({ token, token_type_hint: "access_token" }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("MCP OAuth introspection unavailable");
      const claims = await response.json();
      if (!claims || typeof claims !== "object" || Array.isArray(claims))
        throw new Error("Invalid MCP OAuth introspection response");
      const now = Date.now() / 1000;
      const audience = Array.isArray(claims.aud) && claims.aud.length === 1 ? claims.aud[0] : claims.aud;
      if (claims.active !== true || claims.iss !== config.issuer || claims.client_id !== config.clientId ||
          audience !== resource(id) || !Number.isSafeInteger(claims.exp) || claims.exp <= now ||
          (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now)) ||
          (claims.token_type !== undefined && !/^Bearer$/i.test(claims.token_type)) ||
          typeof claims.scope !== "string" || typeof claims.sub !== "string") return null;
      const scopes = new Set(claims.scope.split(/ +/));
      const credential = subjects.get(claims.sub);
      return credential && scopes.has(readScope) ? { credential, writing: scopes.has(writeScope) } : null;
    },
    toolMetadata: (readOnly: boolean) => ({
      securitySchemes: [{ type: "oauth2", scopes: readOnly ? [readScope] : [readScope, writeScope] }],
    }),
  };
}

export function loadProjectOAuth(env = process.env) {
  const { MCP_OAUTH_PUBLIC_ORIGIN: publicOrigin, MCP_OAUTH_ISSUER: issuer,
    MCP_OAUTH_INTROSPECTION_URL: introspectionUrl, MCP_OAUTH_INTROSPECTION_CLIENT_ID: introspectionClientId,
    MCP_OAUTH_INTROSPECTION_CLIENT_SECRET: introspectionSecret, MCP_OAUTH_CLIENT_ID: clientId,
    MCP_OAUTH_GRANTS_FILE: grantsFile } = env;
  if (![publicOrigin, issuer, introspectionUrl, introspectionClientId, introspectionSecret, clientId, grantsFile].some(Boolean))
    return undefined;
  if (!publicOrigin || !issuer || !introspectionUrl || !introspectionClientId || !introspectionSecret || !clientId || !grantsFile ||
      env.MCP_ENABLE_PROJECT_LINKS !== "true") throw new Error("Incomplete project MCP OAuth configuration");
  let grants: ProjectGrant[];
  try {
    grants = JSON.parse(readFileSync(grantsFile, "utf8"));
  } catch {
    throw new Error("Could not read MCP OAuth grants file");
  }
  return createProjectOAuth({ publicOrigin, issuer, introspectionUrl, introspectionClientId, introspectionSecret, clientId, grants });
}
