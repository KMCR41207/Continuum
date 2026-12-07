import type { SupabaseClient } from "@supabase/supabase-js";
import {
  readRuntimePair,
  runtimeRequest,
  forgetRuntimePair,
} from "./runtimeStorage";
export function runtimeSelected() {
  if (typeof sessionStorage === "undefined") return false;
  return ["continuum-runtime-pair-v1", "continuum-local-pair"].some(
    (k) =>
      sessionStorage.getItem(k) !== null || localStorage.getItem(k) !== null,
  );
}
function pair() {
  const value = readRuntimePair();
  if (!value)
    throw Error(
      "Runtime selection is invalid. Reconnect in Storage setup; no other provider was selected.",
    );
  return value;
}
const call = (op: string, args: Record<string, unknown> = {}) =>
  runtimeRequest(pair(), op, args);
async function result(fn: () => Promise<any>) {
  try {
    return { data: await fn(), error: null };
  } catch (e) {
    return {
      data: null,
      error: {
        message:
          e instanceof Error ? e.message : "Selected runtime unavailable",
      },
    };
  }
}
const rows = (table: string) =>
  call("workspace_read", { table }) as Promise<any[]>;
class RuntimeQuery {
  filters: Record<string, unknown> = {};
  values: any;
  action = "select";
  one = false;
  count = false;
  head = false;
  maximum = 1000;
  ordering = "created_at";
  ascending = true;
  constructor(readonly table: string) {}
  select(_columns?: string, options?: { count?: string; head?: boolean }) {
    this.count = Boolean(options?.count);
    this.head = Boolean(options?.head);
    return this;
  }
  eq(key: string, value: unknown) {
    this.filters[key] = value;
    return this;
  }
  in(key: string, value: unknown[]) {
    this.filters[key] = value;
    return this;
  }
  order(key: string, options?: { ascending?: boolean }) {
    this.ordering = key;
    this.ascending = options?.ascending ?? true;
    return this;
  }
  limit(n: number) {
    this.maximum = n;
    return this;
  }
  update(value: unknown) {
    this.action = "update";
    this.values = value;
    return this;
  }
  insert(value: unknown) {
    this.action = "insert";
    this.values = value;
    return this;
  }
  delete() {
    this.action = "delete";
    return this;
  }
  single() {
    this.one = true;
    return this;
  }
  maybeSingle() {
    this.one = true;
    return this;
  }
  then(resolve: (value: any) => unknown, reject?: (error: unknown) => unknown) {
    return this.execute().then(resolve, reject);
  }
  async execute() {
    let count = 0;
    const r = await result(async () => {
      let selected = (await rows(this.table)).filter((row) =>
        Object.entries(this.filters).every(([k, v]) =>
          k === "projects.workspace_id"
            ? v === pair().project_id
            : Array.isArray(v)
              ? v.includes(row[k])
              : row[k] === v,
        ),
      );
      count = selected.length;
      if (this.action !== "select") {
        if (selected.length !== 1)
          throw Error("Select one unchanged record before modifying it");
        const row = selected[0];
        if (
          this.action === "delete" &&
          ["memories", "conversations", "project_files"].includes(this.table)
        ) {
          await call("delete_record", { id: row.id });
          selected = [];
        } else if (this.table === "memories" && this.action === "update") {
          const changes = this.values;
          if (
            (changes.category && changes.category !== row.category) ||
            (changes.sensitivity && changes.sensitivity !== row.sensitivity)
          )
            throw Error(
              "This runtime does not support changing memory category or sensitivity yet",
            );
          if (changes.content !== undefined && changes.content !== row.content)
            await call("update_memory", {
              id: row.id,
              version: row.version,
              content: changes.content,
            });
          if (changes.status) {
            if (!["active", "rejected"].includes(changes.status))
              throw Error("This memory state is unavailable for this provider");
            await call("review_memory", {
              id: row.id,
              status: changes.status === "active" ? "approved" : "rejected",
            });
          }
          selected = (await rows(this.table)).filter((x) => x.id === row.id);
        } else
          throw Error(
            "This edit is unavailable for the selected runtime. Existing content was preserved.",
          );
      }
      selected.sort(
        (a, b) =>
          String(a[this.ordering] ?? "").localeCompare(
            String(b[this.ordering] ?? ""),
            undefined,
            { numeric: true },
          ) * (this.ascending ? 1 : -1),
      );
      return this.head
        ? null
        : this.one
          ? (selected[0] ?? null)
          : selected.slice(0, this.maximum);
    });
    return { ...r, count: this.count ? count : null };
  }
}
async function rpc(name: string, args: Record<string, any> = {}) {
  const current = pair();
  if (
    (args.p_workspace && args.p_workspace !== current.project_id) ||
    (args.p_project && args.p_project !== current.project_id)
  )
    throw Error("Project access denied");
  if (name === "import_conversation") {
    const saved = await call("capture_conversation", {
      conversation: args.p_input,
    });
    return { ...saved, proposals: 0 };
  }
  if (name === "search_memories") {
    const all = (await rows("memories")).filter(
      (m) =>
        (args.p_status === "all" || m.status === (args.p_status ?? "active")) &&
        (!args.p_category || m.category === args.p_category) &&
        (!args.p_query ||
          m.content.toLowerCase().includes(String(args.p_query).toLowerCase())),
    );
    return {
      items: all.slice(args.p_offset ?? 0, (args.p_offset ?? 0) + 15),
      total: all.length,
    };
  }
  if (name === "memory_platforms" || name === "memory_conflict_candidates")
    return [];
  if (name === "workspace_usage") {
    const [memories, conversations, metrics] = await Promise.all([
      rows("memories"),
      rows("conversations"),
      rows("runtime_metrics"),
    ]);
    return {
      plan: current.provider,
      billing_status: "not-applicable",
      limits: {},
      memories: memories.filter((m) => m.status === "active").length,
      pending: memories.filter((m) => m.status === "pending").length,
      conversations: conversations.length,
      projects: 1,
      connections: metrics[0].connections,
      verified_agents: 0,
      requests_30d: null,
      jobs: 0,
      stored_text_bytes: metrics[0].stored_text_bytes,
      last_successful_sync: null,
    };
  }
  if (name === "get_activity_summary") {
    const updates = await rows("project_updates"),
      counts: Record<string, number> = {};
    for (const u of updates) {
      const days=Number(args.p_days??30);if(!Number.isInteger(days)||days<1||days>365)throw Error('Invalid activity range');if(Date.parse(u.created_at)<Date.now()-days*86400000)continue;
      const date = u.created_at.slice(0, 10);
      counts[date] = (counts[date] ?? 0) + 1;
    }
    return {
      daily_counts: Object.entries(counts).map(([date, count]) => ({
        date,
        count,
      })),
      by_agent: [],
      recent_lookups: [],
      total: Object.values(counts).reduce((sum,n)=>sum+n,0),
    };
  }
  if (name === "export_workspace") return call("export_project");
  if (name === "get_project_state" || name === "get_project_updates")
    return call(name, args);
  throw Error(
    `The selected ${current.provider} runtime does not support ${name}. No hosted fallback was used.`,
  );
}
/** Adapts the existing dashboard to an authenticated project capability, not a hosted account. */
export const runtimeBackend = {
  from: (table: string) => new RuntimeQuery(table),
  rpc: (name: string, args?: Record<string, unknown>) =>
    result(() => rpc(name, args)),
  auth: {
    getSession: () =>
      result(async () => {
        const p = pair();
        await call("status");
        return {
          session: {
            access_token: p.token,
            user: {
              id: p.project_id,
              email: "",
              user_metadata: {
                full_name:
                  p.provider === "drive"
                    ? "Google Drive runtime"
                    : "Local SQLite runtime",
              },
            },
          },
        };
      }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: () =>
      result(async () => {
        await call("disconnect");
        forgetRuntimePair();
        return null;
      }),
  },
} as unknown as SupabaseClient;
