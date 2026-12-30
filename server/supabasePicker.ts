import { createHash, randomBytes } from "node:crypto";
import { validateStorageConnection } from "../src/lib/storageConnection.ts";

const api = "https://api.supabase.com/v1";
class ProviderError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Supabase request failed");
    this.status = status;
  }
}
const nonce = () => randomBytes(32).toString("base64url");
type Grant = { owner: string; origin: string; expires: number } & (
  | { verifier: string; projectRef?: string }
  | { access: string; refs: Set<string> }
);

export function createSupabasePicker(env: NodeJS.ProcessEnv, request = fetch) {
  const grants = new Map<string, Grant>();
  const expired = { status: 400, data: { error: "Authorization expired. Connect Supabase again." } };
  function retain(id: string, grant: Grant) {
    grants.set(id, grant);
    setTimeout(() => grants.delete(id), grant.expires - Date.now()).unref();
  }
  async function json(path: string, options: RequestInit) {
    const response = await request(api + path, {
      ...options, redirect: "error", signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      // Never log response bodies, authorization headers, or OAuth codes.
      console.warn("Supabase storage picker", path === "/oauth/token" ? "authorize" :
        path.endsWith("/api-keys?reveal=false") ? "keys" : "list", response.status);
      throw new ProviderError(response.status);
    }
    return response.json();
  }
  return async (owner: string, origin: string, body: Record<string, unknown>) => {
    const client = env.SUPABASE_MANAGEMENT_CLIENT_ID?.trim();
    const secret = env.SUPABASE_MANAGEMENT_CLIENT_SECRET?.trim();
    if (!origin || !env.APP_ORIGIN?.split(",").some(o => o.trim() === origin) ||
        !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
      return { status: 403, data: { error: "Website origin denied." } };
    if (!client || !secret || grants.size >= 500)
      return { status: 503, data: { error: "Supabase project selection is unavailable. Use manual setup." } };
    const redirect_uri = origin + "/storage";
    if (body.action === "start") {
      const projectRef = body.projectRef;
      if (projectRef !== undefined && (typeof projectRef !== "string" ||
          !/^[a-z0-9]{20}$/.test(projectRef) || env.SUPABASE_URL?.replace(/\/$/, "") === "https://" + projectRef + ".supabase.co"))
        return {status:400,data:{error:"Choose a personal project in your Supabase dashboard."}};
      const state = "ctm-picker-" + nonce();
      const verifier = nonce();
      retain(state, { owner, origin, verifier, projectRef, expires: Date.now() + 600000 });
      const query = new URLSearchParams({
        client_id: client, response_type: "code", state, redirect_uri,
        code_challenge: createHash("sha256").update(verifier).digest("base64url"),
        code_challenge_method: "S256",
      });
      if (projectRef) query.set("project_ref", projectRef);
      return { status: 200, data: { authorize: api + "/oauth/authorize?" + query, state } };
    }
    const id = String(body.state);
    const grant = grants.get(id);
    if (!grant || grant.owner !== owner || grant.origin !== origin || grant.expires <= Date.now()) return expired;
    grants.delete(id);
    let failure = "Supabase could not verify the authorization. Reconnect and check the OAuth app credentials and callback URL.";
    try {
      if (body.action === "list" && "verifier" in grant && typeof body.code === "string" && body.code) {
        const token = await json("/oauth/token", {
          method: "POST",
          headers: { Authorization: "Basic " + Buffer.from(client + ":" + secret).toString("base64") },
          body: new URLSearchParams({ grant_type: "authorization_code", code: body.code,
            redirect_uri, code_verifier: grant.verifier }),
        });
        const access = token.access_token;
        if (!access || typeof access !== "string") throw Error();
        const scopes = typeof token.scope === "string" ? token.scope.split(/[\s,]+/) :
          Array.isArray(token.scope) ? token.scope : null;
        if (scopes && !scopes.includes("all") && (!scopes.includes("projects:read") || !scopes.includes("secrets:read"))) {
          return { status: 403, data: { error: "Supabase did not grant the required access. Ask the Continuum operator to check Projects Read and Secrets Read. You can enter public settings manually below." } };
        }
        failure = "Could not load projects. Check your connection and try again, or use manual setup below.";
        const allowed = Array.isArray(token.project_refs) ? new Set(token.project_refs) : null;
        const requested = grant.projectRef;
        const denied = {status:403,data:{error:"Supabase did not allow access to this project. Choose the organization that owns it or enter its public settings manually."}};
        if (requested && allowed && !allowed.has(requested)) return denied;
        const options = { headers: { Authorization: "Bearer " + access } };
        let rows;
        try {
          rows = await json("/projects", options);
        } catch (error) {
          if (!(error instanceof ProviderError) || error.status !== 403) throw error;
          // A dashboard link is a hint only. Require a successful provider lookup.
          const slug = token.organization_slug;
          if (requested) {
            rows = [await json("/projects/" + requested, options)];
          } else if (typeof slug === "string" && /^[a-zA-Z0-9_-]+$/.test(slug)) {
            rows = await json("/organizations/" + slug + "/projects", options);
          } else if (allowed && allowed.size <= 10) {
            const refs = [...allowed].filter((ref): ref is string =>
              typeof ref === "string" && /^[a-z0-9]{20}$/.test(ref));
            rows = await Promise.all(refs.map(ref => json("/projects/" + ref, options)));
          } else {
            return { status: 403, data: { error: "Supabase signed you in but denied the project list. Check that you chose the organization that owns your project. If you did, ask the Continuum operator to verify Projects Read and Secrets Read, or continue with your project URL and public key below." } };
          }
        }
        if (!Array.isArray(rows)) rows = rows?.projects;
        if (!Array.isArray(rows)) throw Error("Unexpected project list");
        const projects: { ref: string; name: string; region: string }[] = [];
        for (const row of rows) {
          const ref = row?.ref ?? row?.id;
          if ((requested && requested !== ref) || (allowed && !allowed.has(ref))) continue;
          if (typeof ref !== "string" || !/^[a-z0-9]{20}$/.test(ref) ||
              env.SUPABASE_URL?.replace(/\/$/, "") === "https://" + ref + ".supabase.co") continue;
          projects.push({ ref, name: String(row.name), region: String(row.region ?? "") });
        }
        if (requested && !projects.length) return denied;
        const handle = nonce();
        if (projects.length) retain(handle, { owner, origin, access, expires: Date.now() + 300000,
          refs: new Set(projects.map(p => p.ref)) });
        return { status: 200, data: { projects, handle } };
      }
      if (body.action === "select" && "refs" in grant && typeof body.ref === "string" && grant.refs.has(body.ref)) {
        failure = "Supabase could not retrieve this project's API keys. Check Secrets Read access and reconnect.";
        const keys = await json("/projects/" + body.ref + "/api-keys?reveal=false", {
          headers: { Authorization: "Bearer " + grant.access },
        });
        failure = "This project has no usable public key. Check its publishable or legacy anon key in Supabase, then reconnect.";
        const key = keys.find((k: any) => k.type === "publishable" && /^sb_publishable_[A-Za-z0-9_-]+$/.test(k.api_key))
          ?? keys.find((k: any) => k.name === "anon" && k.api_key?.startsWith("eyJ"));
        const connection = validateStorageConnection("https://" + body.ref + ".supabase.co", key?.api_key ?? "");
        return { status: 200, data: connection };
      }
      return expired;
    } catch (error) {
      if (error instanceof ProviderError) {
        if (error.status === 429) failure = "Supabase is receiving too many requests. Wait a few minutes before reconnecting.";
        if (error.status === 401) failure = "Supabase authorization expired. Connect again.";
        if (error.status === 403 && body.action === "list")
          failure = "Supabase declined project access. Check the selected organization or enter public settings manually.";
      }
      return { status: 502, data: { error: failure } };
    }
  };
}
