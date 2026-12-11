import { createServer, type IncomingMessage, type RequestListener } from "node:http";
import { createServer as createHttpsServer, type ServerOptions } from "node:https";
import { readFileSync } from "node:fs";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/server";
import { pathToFileURL } from "node:url";
import { createMemoryServer } from "./mcp.ts";
import { AgentError, createGateway, type AgentCall } from "./gateway.ts";
import { loadProjectOAuth, metadataPrefix, projectPath, scopedCredential } from "./mcpOAuth.ts";

const readOperations = new Set([
  "test_connection", "get_project_state", "get_project_updates", "get_project_context",
  "search_conversations", "get_conversation", "search_memory", "recall_memory", "get_recent_context",
]);
export async function readBody(req: IncomingMessage, limit = 2_100_000) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error("Request exceeds limit");
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}
export function createMcpHttpServer(
  options: {
    gateway?: (token: string) => AgentCall;
    allowedHosts?: string[];
    allowedOrigins?: string[];
    rateLimit?: number;
    projectLinks?: boolean;
    oauth?: ReturnType<typeof loadProjectOAuth>;
    tls?: ServerOptions;
  } = {},
) {
  const buckets = new Map<string, { count: number; until: number }>();
  const listener: RequestListener = async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const host = req.headers.host || "";
    if (options.allowedHosts?.length && !options.allowedHosts.includes(host)) {
      res.writeHead(403).end();
      return;
    }
    const origin = req.headers.origin;
    if (origin && !options.allowedOrigins?.includes(origin)) {
      res.writeHead(403).end();
      return;
    }
    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    const ip = req.socket.remoteAddress || "unknown";
    const now = Date.now();
    for (const [key, b] of buckets) if (b.until < now) buckets.delete(key);
    const bucket = buckets.get(ip) || { count: 0, until: now + 60000 };
    bucket.count++;
    buckets.set(ip, bucket);
    if (bucket.count > (options.rateLimit ?? 180) || buckets.size > 10000) {
      res.setHeader("Retry-After", "60");
      res.writeHead(429).end();
      return;
    }
    if (req.url === "/health") {
      res
        .writeHead(200, { "Content-Type": "application/json" })
        .end(JSON.stringify({ service: "continuum-mcp", status: "running" }));
      return;
    }
    if (req.method === "GET" && options.projectLinks && options.oauth && req.url?.startsWith(metadataPrefix)) {
      const id = req.url.slice(metadataPrefix.length).match(projectPath)?.[1];
      if (id && options.oauth.hasProject(id)) {
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(options.oauth.metadata(id)));
        return;
      }
    }
    const projectId = options.projectLinks ? req.url?.match(projectPath)?.[1] : undefined;
    if (req.url !== "/mcp" && !projectId) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST, GET, DELETE");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "authorization,content-type,mcp-protocol-version,mcp-session-id",
      );
      res.writeHead(204).end();
      return;
    }
    const oauth = projectId && options.oauth?.hasProject(projectId) ? options.oauth : undefined;
    const bearer = req.headers.authorization?.match(/^Bearer ([a-z0-9._~+\/=-]{1,8192})$/i)?.[1];
    let token = bearer && scopedCredential.test(bearer) ? bearer : undefined;
    let oauthWriting: boolean | undefined;
    if (!token && oauth && projectId && bearer) {
      try {
        const authorization = await oauth.authorize(projectId, bearer);
        token = authorization?.credential;
        oauthWriting = authorization?.writing;
      } catch {
        res.writeHead(503, { "Retry-After": "5" }).end();
        return;
      }
    }
    if (!token) {
      res.setHeader("WWW-Authenticate", oauth && projectId
        ? oauth.challenge(projectId, req.headers.authorization !== undefined)
        : 'Bearer realm="Continuum"');
      res.writeHead(401).end();
      return;
    }
    let call: AgentCall;
    try {
      if (options.gateway) call = options.gateway(token);
      else if (projectId) {
        const { CONTINUUM_SUPABASE_URL, CONTINUUM_SUPABASE_KEY } = process.env;
        call = createGateway({ CONTINUUM_SUPABASE_URL, CONTINUUM_SUPABASE_KEY, CONTINUUM_TOKEN: token });
      } else call = createGateway({ ...process.env, CONTINUUM_TOKEN: token });
    } catch {
      res
        .writeHead(503)
        .end(JSON.stringify({ error: "MCP backend configuration required" }));
      return;
    }
    try {
      const permissions = await call("test_connection", projectId ? { project_id: projectId } : undefined) as {
        retrieval?: boolean;
        global_access?: boolean;
        project_ids?: string[];
      };
      if (projectId && (permissions?.retrieval !== true || permissions.global_access !== false ||
          !Array.isArray(permissions.project_ids) || permissions.project_ids.length !== 1 ||
          permissions.project_ids[0] !== projectId)) {
        res.writeHead(403).end();
        return;
      }
    } catch (error) {
      if (oauth && projectId && oauthWriting !== undefined)
        res.setHeader("WWW-Authenticate", oauth.challenge(projectId, true));
      res.writeHead(projectId && error instanceof AgentError && error.code === "forbidden" ? 403 : 401).end();
      return;
    }
    const scopedCall: AgentCall = (operation, args = {}) => {
      if (oauthWriting === false && !readOperations.has(operation))
        throw new AgentError("Project write authorization is required", "forbidden");
      if (projectId && args.project_id !== undefined && args.project_id !== projectId)
        throw new AgentError("Project permission denied", "forbidden");
      return call(operation, projectId ? { ...args, project_id: projectId } : args);
    };
    const server = createMemoryServer(scopedCall, Boolean(projectId), oauth?.toolMetadata);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
      maxRequestBodySize: 2_100_000,
    });
    try {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers))
        if (typeof v === "string") headers.set(k, v);
      const body = req.method === "POST" ? await readBody(req) : undefined;
      if (body && oauthWriting === false && oauth && projectId) {
        const message = JSON.parse(body.toString("utf8"));
        if (message?.method === "tools/call" && typeof message.params?.name === "string" &&
            !readOperations.has(message.params.name)) {
          res.writeHead(403, { "WWW-Authenticate": oauth.challenge(projectId, false, true) }).end();
          return;
        }
      }
      await server.connect(transport);
      const response = await transport.handleRequest(
        new Request(`http://localhost/mcp`, {
          method: req.method,
          headers,
          body: body ? new Uint8Array(body) : undefined,
        }),
      );
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.writeHead(response.status);
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(400);
      res.end(JSON.stringify({ error: "Invalid or oversized MCP request" }));
    } finally {
      await server.close();
    }
  };
  return options.tls ? createHttpsServer(options.tls, listener) : createServer(listener);
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const port = Number(process.env.MCP_PORT || 3100);
  const host = process.env.MCP_BIND || "127.0.0.1";
  const allowedHosts = (
    process.env.MCP_ALLOWED_HOSTS || `localhost:${port},127.0.0.1:${port}`
  ).split(",");
  const certFile = process.env.MCP_TLS_CERT_FILE;
  const keyFile = process.env.MCP_TLS_KEY_FILE;
  if (Boolean(certFile) !== Boolean(keyFile)) throw new Error("Both MCP TLS files are required");
  const tls = certFile && keyFile ? { cert: readFileSync(certFile), key: readFileSync(keyFile) } : undefined;
  const server = createMcpHttpServer({
    allowedHosts,
    projectLinks: process.env.MCP_ENABLE_PROJECT_LINKS === "true",
    allowedOrigins: (process.env.APP_ORIGIN || "").split(",").filter(Boolean),
    oauth: loadProjectOAuth(),
    tls,
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.listen(port, host, () =>
    console.error(
      `Continuum MCP listening on ${tls ? "https" : "http"}://${host}:${port}`,
    ),
  );
}
