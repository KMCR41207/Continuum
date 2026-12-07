import { useState, useEffect, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Brand, Notice } from "../components/ui";
import {
  readRuntimePair,
  rememberRuntimePair,
  forgetRuntimePair,
  runtimeRequest,
  runtimeEndpoint,
  type RuntimePair,
} from "../lib/runtimeStorage";
const tabs = [
  "Dashboard",
  "Projects",
  "Conversations",
  "Memories",
  "Files",
  "Preferences",
  "Activity",
  "Connections",
  "Chat links",
  "Storage",
] as const;
type Tab = (typeof tabs)[number];
export function LocalWorkspace() {
  const [pair, setPair] = useState<RuntimePair | null>(readRuntimePair),
    [tab, setTab] = useState<Tab>("Dashboard");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [items, setItems] = useState<any[]>([]),
    [detail, setDetail] = useState<any>(null),
    [status, setStatus] = useState<any>(null),
    [summary, setSummary] = useState<any>(null),
    [query, setQuery] = useState("");
  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Runtime unavailable");
    } finally {
      setBusy(false);
    }
  }
  const request = (operation: string, args: Record<string, unknown> = {}) => {
    if (!pair) throw Error("Pair this browser first");
    return runtimeRequest(pair, operation, args);
  };
  async function open(next: Tab) {
    setTab(next);
    setItems([]);
    setDetail(null);
    if (!pair) return;
    await perform(async () => {
      if (next === "Dashboard" || next === "Storage") {
        const result = await request("status");
        setStatus(result);
        setSummary(await request("get_project_context"));
        return;
      }
      const operation =
        next === "Projects"
          ? "list_projects"
          : next === "Conversations"
            ? "search_conversations"
            : next === "Memories"
              ? "search_memory"
              : next === "Files"
                ? "list_project_files"
                : next === "Preferences"
                  ? "get_preferences"
                  : next === "Activity"
                    ? "get_project_state"
                    : null;
      if (operation) {
        const result = await request(operation);
        if (Array.isArray(result)) setItems(result);
        else setDetail(result);
      }
    });
  }
  useEffect(() => {
    if (pair) void open("Dashboard");
  }, [pair?.project_id, pair?.endpoint]);
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    await perform(async () => {
      const endpoint = runtimeEndpoint(String(data.get("endpoint"))),
        provider = String(data.get("provider"));
      const response = await fetch(endpoint + "/api/v1/pair", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: String(data.get("code")) }),
        signal: AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || "Pairing failed");
      if (
        !/^ctm_[a-f0-9]{64}$/.test(result.token) ||
        result.provider !== provider
      )
        throw Error("The paired provider does not match your selection");
      const candidate: RuntimePair = { ...result, endpoint };
      await runtimeRequest(candidate, "status");
      rememberRuntimePair(candidate, data.get("remember") === "on");
      form.reset();
      setPair(candidate);
      setNotice("Connected to the selected project. No provider fallback.");
    });
  }
  async function submit(
    event: FormEvent<HTMLFormElement>,
    operation: string,
    body: (data: FormData) => Record<string, unknown>,
  ) {
    event.preventDefault();
    const form = event.currentTarget,
      data = new FormData(form);
    await perform(async () => {
      const result = await request(operation, body(data));
      setNotice(
        result.pending_remote
          ? "Saved locally; Drive synchronization is pending."
          : "Saved to the selected storage.",
      );
      form.reset();
    });
  }
  function download(value: unknown, name: string) {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(value, null, 2)], {
          type: "application/json",
        }),
      ),
      a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <main className="content inner-page personal-storage-setup">
      <Brand />
      <h1>Your runtime workspace</h1>
      <p>
        Use Local SQLite on this device or your Google Drive runtime. No
        personal Supabase login is required. Keep the paired runtime running.
      </p>
      {error && (
        <Notice error>
          {error} Check the runtime or reconnect. Browser local-network
          permission may be required.
        </Notice>
      )}
      {notice && <Notice>{notice}</Notice>}
      {!pair ? (
        <section className="app-section">
          <h2>Connect your storage</h2>
          <p>Approve this exact website origin in the source runtime:</p>
          <pre>
            <code>{`continuum storage bridge --project PROJECT_UUID --origin ${window.location.origin} --capture --write --review --backup --approve\ncontinuum drive bridge --project PROJECT_UUID --origin ${window.location.origin} --capture --write --review --backup --approve`}</code>
          </pre>
          <p>
            Use only the command for your selected provider. Each optional flag
            grants its named capability. Drive must already be authorized in
            your CLI. The published 0.3.0 package does not include this source
            runtime.
          </p>
          <form onSubmit={connect}>
            <label htmlFor="runtime-provider">Storage provider</label>
            <select
              id="runtime-provider"
              name="provider"
              defaultValue={
                new URLSearchParams(window.location.search).get("provider") ===
                "drive"
                  ? "drive"
                  : "local"
              }
            >
              <option value="local">Local SQLite</option>
              <option value="drive">Google Drive</option>
            </select>
            <label>
              Runtime address
              <input
                name="endpoint"
                defaultValue="http://127.0.0.1:3102"
                required
              />
            </label>
            <label>
              Pairing code
              <input
                name="code"
                type="password"
                autoComplete="off"
                required
                maxLength={64}
              />
            </label>
            <label>
              <input name="remember" type="checkbox" />
              Remember this browser on this device until disconnect or
              revocation
            </label>
            <button className="button" disabled={busy}>
              Connect selected storage
            </button>
          </form>
        </section>
      ) : (
        <>
          <p>
            <strong>
              {pair.provider === "drive" ? "Google Drive" : "Local SQLite"}
            </strong>{" "}
            · Project {pair.project_id}
          </p>
          <nav aria-label="Runtime workspace" className="button-row">
            {tabs.map((name) => (
              <button
                key={name}
                className={`button ${name === tab ? "" : "secondary"}`}
                disabled={busy}
                aria-current={name === tab ? "page" : undefined}
                onClick={() => void open(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <section className="app-section" aria-label={tab}>
            <h2>{tab}</h2>
            {tab === "Dashboard" && (
              <>
                <p>
                  Content and project context come only from the paired
                  provider.
                </p>
                <p>
                  Connection:{" "}
                  {status?.connected ? "authenticated" : "not confirmed"} ·
                  Pending uploads: {status?.sync_status?.pending ?? 0} · Last
                  sync: {status?.sync_status?.last_sync ?? "none / device-only"}
                </p>
                <p>
                  Approved memories: {summary?.memories?.length ?? 0} ·
                  Conversations: {summary?.conversations?.length ?? 0}
                </p>
                <p>{status?.sync_status?.queue_notice}</p>
              </>
            )}
            {tab === "Projects" && (
              <p>
                This runtime is deliberately bound to one canonical project.
                Create another with{" "}
                <code>
                  continuum configure-storage --provider {pair.provider}{" "}
                  --approve
                </code>
                , then explicitly pair its bridge. Existing projects are never
                silently moved.
              </p>
            )}
            {(tab === "Conversations" || tab === "Memories") && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void perform(async () =>
                    setItems(
                      await request(
                        tab === "Memories"
                          ? "search_memory"
                          : "search_conversations",
                        { query },
                      ),
                    ),
                  );
                }}
              >
                <label>
                  Search saved content
                  <input
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    maxLength={1000}
                  />
                </label>
                <button className="button secondary" disabled={busy}>
                  Search
                </button>
              </form>
            )}
            {tab === "Memories" && (
              <>
                <form
                  onSubmit={(event) =>
                    void submit(event, "save_memory", (data) => ({
                      content: String(data.get("content")),
                    }))
                  }
                >
                  <label>
                    Propose a memory
                    <textarea name="content" required maxLength={4000} />
                  </label>
                  <button className="button" disabled={busy}>
                    Save for review
                  </button>
                </form>
                <button
                  className="button secondary"
                  disabled={busy || !pair.permissions?.review}
                  onClick={() =>
                    void perform(async () =>
                      setItems(await request("review_queue")),
                    )
                  }
                >
                  Review pending memories
                </button>
                {!pair.permissions?.review && (
                  <p>
                    Owner review requires a separate --review approval when
                    pairing.
                  </p>
                )}
              </>
            )}
            {tab === "Conversations" && (
              <form
                onSubmit={(event) =>
                  void submit(event, "capture_conversation", (data) => ({
                    conversation: JSON.parse(String(data.get("conversation"))),
                  }))
                }
              >
                <label>
                  Import normalized conversation JSON
                  <textarea name="conversation" required maxLength={12000000} />
                </label>
                <button className="button" disabled={busy}>
                  Import conversation
                </button>
                <p>
                  Include metadata.source_url to append to the same
                  conversation. Browser capture uses the same project through an
                  independently paired extension.
                </p>
              </form>
            )}
            {tab === "Files" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = event.currentTarget,
                    file = new FormData(form).get("file") as File;
                  void perform(async () => {
                    if (!file || file.size > 10 * 1024 * 1024)
                      throw Error("Choose a file up to 10 MiB");
                    const bytes = new Uint8Array(await file.arrayBuffer());
                    let binary = "";
                    for (let i = 0; i < bytes.length; i += 32768)
                      binary += String.fromCharCode(
                        ...bytes.subarray(i, i + 32768),
                      );
                    await request("save_project_file", {
                      name: file.name,
                      base64: btoa(binary),
                    });
                    setNotice("File saved to the selected project.");
                    form.reset();
                  });
                }}
              >
                <label>
                  Project file (10 MiB maximum)
                  <input name="file" type="file" required />
                </label>
                <button className="button" disabled={busy}>
                  Save file
                </button>
              </form>
            )}
            {tab === "Preferences" && (
              <form
                onSubmit={(event) =>
                  void submit(event, "save_preferences", (data) => ({
                    preferences: JSON.parse(String(data.get("preferences"))),
                  }))
                }
              >
                <label>
                  Preferences JSON
                  <textarea
                    key={JSON.stringify(detail)}
                    name="preferences"
                    required
                    defaultValue={JSON.stringify(detail ?? {}, null, 2)}
                  />
                </label>
                <button className="button" disabled={busy}>
                  Save preferences
                </button>
              </form>
            )}
            {tab === "Activity" && (
              <p>
                Project checkpoint history is read from the selected storage.
                Publish progress from the connected IDE or CLI; Drive cursors
                are local, not a globally transactional ordering.
              </p>
            )}
            {tab === "Connections" && (
              <>
                <p>
                  Browser permissions:{" "}
                  {Object.entries(pair.permissions ?? {})
                    .filter(([, value]) => value)
                    .map(([name]) => name)
                    .join(", ") || "not recorded"}
                  . IDE credentials use the canonical project binding.
                </p>
                <pre>
                  <code>{`continuum sync bind ${pair.project_id}\ncontinuum mcp on --agents codex,cursor\ncontinuum setup-ide --approve --hooks codex,cursor\ncontinuum diagnose`}</code>
                </pre>
                <p>
                  For extension capture, open extension Settings and pair a
                  separate code approved for its displayed extension origin.
                  Never copy this browser's credential to another client.
                </p>
              </>
            )}
            {tab === "Chat links" && (
              <p role="status">
                Cross-agent relay channels are not supported by the Local/Drive
                runtime yet. Project checkpoints and approved context are
                available through MCP. No relay data is sent to Supabase as a
                fallback.
              </p>
            )}
            {tab === "Storage" && (
              <>
                <p>
                  Provider: {pair.provider}. Runtime: {pair.endpoint}. Pending
                  transfers: {status?.sync_status?.pending ?? 0}. Last sync:{" "}
                  {status?.sync_status?.last_sync ??
                    "not applicable / not synchronized"}
                  .
                </p>
                <p>
                  Offline transfer queues expire after seven days when the
                  runtime next runs. Stored memories never auto-expire.
                  SQLite/cache content is plaintext unless your device supplies
                  encryption.
                </p>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => void open("Storage")}
                >
                  Test connection and synchronize
                </button>
                <button
                  className="button secondary"
                  disabled={busy || !pair.permissions?.backup}
                  onClick={() =>
                    void perform(async () =>
                      download(
                        await request("export_project"),
                        `continuum-${pair.project_id}.json`,
                      ),
                    )
                  }
                >
                  Export project backup
                </button>
                <p>
                  Restore into a clean runtime:{" "}
                  <code>
                    continuum storage restore --file PRIVATE_BACKUP.json
                    --approve
                  </code>
                  . Drive cache exports are logical snapshots; do not treat them
                  as a globally consistent cloud backup. Provider migration is
                  not yet available; no source data is automatically copied or
                  deleted.
                </p>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () => {
                      try {
                        const result = await request("disconnect");
                        if (!result.revoked)
                          throw Error("Revocation not acknowledged");
                        setNotice(
                          "Disconnected. Stored conversations, memories, files and SQLite/Drive cache remain.",
                        );
                      } finally {
                        forgetRuntimePair();
                        setPair(null);
                        setItems([]);
                        setDetail(null);
                      }
                    })
                  }
                >
                  Disconnect this browser
                </button>
                <p>
                  Explicit project erasure is separate:{" "}
                  <code>
                    continuum {pair.provider === "drive" ? "drive" : "storage"}{" "}
                    erase --project {pair.project_id} --confirm{" "}
                    {pair.project_id} --approve
                  </code>
                  . Other devices and backups remain.
                </p>
              </>
            )}
            {items.map((item) => (
              <article key={item.id}>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() =>
                    void perform(async () =>
                      setDetail(
                        item.platform
                          ? await request("get_conversation", { id: item.id })
                          : tab === "Files"
                            ? await request("get_project_file", { id: item.id })
                            : item,
                      ),
                    )
                  }
                >
                  {item.title || item.content || item.name || item.id}
                </button>
                {tab === "Memories" &&
                  item.status === "pending" &&
                  pair.permissions?.review && (
                    <div className="button-row">
                      {(["approved", "rejected"] as const).map((value) => (
                        <button
                          key={value}
                          className="button secondary"
                          disabled={busy}
                          onClick={() =>
                            void perform(async () => {
                              await request("review_memory", {
                                id: item.id,
                                status: value,
                              });
                              setItems(await request("review_queue"));
                              setNotice(`Memory ${value}.`);
                            })
                          }
                        >
                          {value === "approved" ? "Approve" : "Reject"}
                        </button>
                      ))}
                    </div>
                  )}
              </article>
            ))}
            {tab === "Files" && detail?.base64 && (
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => {
                  const bytes = Uint8Array.from(
                      atob(detail.base64),
                      (char: string) => char.charCodeAt(0),
                    ),
                    url = URL.createObjectURL(
                      new Blob([bytes], { type: "application/octet-stream" }),
                    ),
                    a = document.createElement("a");
                  a.href = url;
                  a.download = detail.name;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                }}
              >
                Download selected file
              </button>
            )}
            {detail && (
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {JSON.stringify(
                  tab === "Files" ? { ...detail, base64: undefined } : detail,
                  null,
                  2,
                )}
              </pre>
            )}
          </section>
        </>
      )}
      <p>
        <Link to="/storage">Storage options</Link> ·{" "}
        <Link to="/help">Help</Link>
      </p>
    </main>
  );
}
