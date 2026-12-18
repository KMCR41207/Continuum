import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Plus, RefreshCw, KeyRound } from "lucide-react";
import { ProjectProgress } from "../../components/ProjectProgress";
import { ProjectMobileCapture } from "./ProjectMobileCapture";
import { TerminalAccount } from "../../components/TerminalAccount";
import { useWebsiteAccount } from "../../components/PersonalStorageGate";
import { useAuth } from "../../lib/AuthContext";
import { readStorageConnection } from "../../lib/personalStorage";
import { formatTerminalCredential, terminalConnectionsPath } from "../../lib/terminalLogin";
import { useWorkspace } from "../../components/AppLayout";
import { useRecords } from "../../lib/useRecords";
import { db } from "../../lib/supabase";
import { selfHosted } from "../../lib/localBackend";
import { errorMessage } from "../../lib/api";
import { Notice, Modal, Empty } from "../../components/ui";
import type { Project, Conversation } from "../../lib/types";
import { RelationshipExplorer } from "../../components/RelationshipExplorer";
import {runtimeSelected} from '../../lib/runtimeBackend';
import {readRuntimePair} from '../../lib/runtimeStorage';

export const providers = [
  "chatgpt",
  "claude",
  "gemini",
  "grok",
  "cursor",
  "codex",
  "antigravity",
  "other",
];
const projectClients = {
  codex: "Codex",
  cursor: "Cursor",
  claude: "Claude Code",
  kiro: "Kiro",
  chatgpt: "ChatGPT web",
  "claude-web": "Claude web",
} as const;
type ProjectClient = keyof typeof projectClients;
const names: Record<string, string> = {
  chatgpt: "ChatGPT",
  claude: "Claude",
  gemini: "Google Gemini",
  grok: "Grok",
  cursor: "Cursor",
  codex: "Codex",
  antigravity: "Antigravity",
  other: "Other compatible client",
};
type Permissions = {
  capture: boolean;
  retrieval: boolean;
  writing: boolean;
  global_access: boolean;
  all_history: boolean;
  /** null = no date limit; otherwise only conversations from the last N days. */
  history_days: number | null;
  capture_paused: boolean;
  project_ids: string[];
  conversation_ids: string[];
};
export const historyOptions = [
  ["none", "Selected conversations only"],
  ["all", "All history"],
  ["90", "Last 90 days"],
  ["30", "Last 30 days"],
  ["7", "Last 7 days"],
  ["3", "Last 3 days"],
] as const;
/** Maps the "how far back" choice to the all_history / history_days pair stored by configure_connection. */
export function historyScope(choice: string): Pick<Permissions, "all_history" | "history_days"> {
  if (choice === "none") return { all_history: false, history_days: null };
  if (choice === "all") return { all_history: true, history_days: null };
  return { all_history: true, history_days: Number(choice) };
}
export function historyChoice(p: Pick<Permissions, "all_history" | "history_days">): string {
  if (!p.all_history) return "none";
  return p.history_days == null ? "all" : String(p.history_days);
}
type Connection = Permissions & {
  id: string;
  provider: string;
  name: string;
  state: string;
  created_at: string;
  verified_at: string | null;
  last_activity_at: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  expires_at: string;
};
type Event = {
  id: string;
  connection_id: string;
  operation: string;
  success: boolean;
  error_code: string | null;
  created_at: string;
};
const defaults: Permissions = {
  capture: false,
  retrieval: false,
  writing: false,
  global_access: false,
  all_history: false,
  history_days: null,
  capture_paused: false,
  project_ids: [],
  conversation_ids: [],
};
const date = (value: string | null) =>
  value ? new Date(value).toLocaleString() : "None yet";

export function Connections() {
  return runtimeSelected() ? <RuntimeConnections /> : <HostedConnections />;
}

function RuntimeConnections() {
  const [params, setParams] = useSearchParams();
  const pair = readRuntimePair();
  const projects = useRecords<Project>("projects");
  const project = projects.data.find(candidate => candidate.id === pair?.project_id);
  const [status, setStatus] = useState("");
  const requested = params.get("project");
  return <>
    <div className="page-header">
      <div><h1>Connections</h1><p>Scoped access to the selected {pair?.provider} project.</p></div>
      {pair && <button className="button" onClick={() => setParams({ project: pair.project_id })}>Project setup link</button>}
    </div>
    {requested && requested !== pair?.project_id && <Notice error>Open this link with the matching project runtime on this device.</Notice>}
    {project && requested === project.id && <section className="app-section" aria-label="Project connection">
      <h2>{project.name}</h2>
      <p>{project.description}</p>
      {project.instructions && <p>{project.instructions}</p>}
      <div className="modal-actions">
        <button className="button secondary" onClick={() => void copySetupLink(project.id, setStatus)}>Copy setup link</button>
        <Link className="button secondary" to={`/app/tools?tool=mcp&project=${project.id}`}>Connect an AI tool</Link>
      </div>
      {status && <p role="status">{status}</p>}
      <ProjectProgress projectId={project.id} />
      {pair?.provider === "drive" && pair.permissions?.capture && <ProjectMobileCapture projectId={project.id} />}
      {pair?.provider === "local" && <p>Mobile capture requires cloud storage. Local SQLite is stored on this device.</p>}
    </section>}
    <section className="app-section">
      <h2>Paired browser permissions</h2>
      <p>{Object.entries(pair?.permissions ?? {}).filter(([,enabled]) => enabled).map(([name]) => name).join(", ") || "No capabilities recorded"}</p>
      <p>Approve additional runtime permissions through bridge pairing.</p>
      <Link className="button secondary" to="/app/storage">Connection status and revocation</Link>
    </section>
  </>;
}

function remoteProjectEndpoint(projectId: string, storageUrl?: string) {
  const configured = import.meta.env.VITE_REMOTE_MCP_ORIGIN;
  const database = import.meta.env.VITE_REMOTE_MCP_DATABASE_ORIGIN;
  if (!configured || !database || !storageUrl) return null;
  try {
    if (new URL(storageUrl).origin !== new URL(database).origin) return null;
    const url = new URL(configured);
    if (url.protocol !== "https:" || url.pathname !== "/" || url.username || url.password || url.search || url.hash) return null;
    return new URL(`/mcp/projects/${projectId}`, url).href;
  } catch {
    return null;
  }
}

async function copySetupLink(projectId: string, setStatus: (message: string) => void) {
  try {
    await navigator.clipboard.writeText(new URL(`/app/connections?project=${projectId}`, window.location.origin).href);
    setStatus("Setup link copied. Each client still needs approved access.");
  } catch {
    setStatus("Clipboard unavailable. Copy the address from your browser.");
  }
}

function HostedConnections() {
  const { workspace } = useWorkspace();
  const records = useRecords<Connection>("agent_connections");
  const projects = useRecords<Project>("projects");
  const conversations = useRecords<Conversation>("conversations");
  const events = useRecords<Event>("connection_events");
  const [selected, setSelected] = useState<Connection | "new" | null>(null);
  const [permissions, setPermissions] = useState<Permissions>(defaults);
  const [provider, setProvider] = useState("other");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [issued, setIssued] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [raw, setRaw] = useState("");
  const [project, setProject] = useState("");
  const [params, setParams] = useSearchParams();
  const ideChat = params.get("ide_chat");
  const requestedProject = params.get("project");
  const [showSetup, setShowSetup] = useState(false);
  const [linkStatus, setLinkStatus] = useState("");
  const setupProject = projects.data.find(candidate => candidate.id === requestedProject);
  const [projectClient, setProjectClient] = useState<ProjectClient>(() => {
    const client = params.get("client");
    return client && Object.hasOwn(projectClients, client) ? client as ProjectClient : "codex";
  });
  const [projectPreset, setProjectPreset] = useState<"ide" | "capture" | null>(null);
  const terminalLogin = params.get("ide_login") === "1" && !selfHosted;
  const { session } = useAuth();
  const website = useWebsiteAccount();
  const storage = website ? readStorageConnection(website.id) : null;
  const remoteEndpoint = setupProject ? remoteProjectEndpoint(setupProject.id, storage?.url) : null;
  const [setupError, setSetupError] = useState("");
  useEffect(() => {
    if (!ideChat) return;
    let cancelled = false;
    async function prepare() {
      const { data, error } = await db().from("conversations").select("id,title,project_id,excluded")
        .eq("workspace_id", workspace.id).eq("id", ideChat).maybeSingle();
      if (cancelled) return;
      if (error || !data || data.excluded) {
        setSetupError("This chat is unavailable for IDE access in this workspace.");
        return;
      }
      open("new");
      setSetupError("");
      setName(`Codex · ${data.title}`.slice(0, 100));
      setProvider("codex");
      setPermissions({
        ...defaults, retrieval: true, global_access: data.project_id === null,
        project_ids: data.project_id ? [data.project_id] : [], conversation_ids: [data.id],
      });
      setNotice(`Review access for “${data.title}”. Codex can read this chat and approved memories in its scope. After creating the credential, copy it to the Continuum login window.`);
      setParams(previous => { const next = new URLSearchParams(previous); next.delete("ide_chat"); return next; }, { replace: true });
    }
    void prepare().catch(() => { if (!cancelled) setSetupError("Could not load the selected chat. Refresh to try again."); });
    return () => { cancelled = true; };
  }, [ideChat, workspace.id, setParams]);
  function open(c: Connection | "new") {
    setSelected(c);
    setProjectPreset(null);
    setPermissions(c === "new" ? { ...defaults } : c);
    setProvider(c === "new" ? "other" : c.provider);
    setName(c === "new" ? "" : c.name);
    setToken("");
    setIssued(false);
    setError("");
    setNotice("");
    setRaw("");
    setProject("");
  }
  function openProjectConnection(source?: "chatgpt" | "claude") {
    if (!setupProject) return;
    open("new");
    setProjectPreset(source ? "capture" : "ide");
    setProvider(source ?? (projectClient === "kiro" ? "other" : projectClient === "claude-web" ? "claude" : projectClient));
    setName(`${source ? names[source] + " capture" : projectClients[projectClient]} - ${setupProject.name}`.slice(0, 100));
    setPermissions({
      ...defaults,
      retrieval: true,
      capture: source !== undefined,
      all_history: source === undefined,
      project_ids: [setupProject.id],
    });
  }
  async function refresh() {
    await Promise.all([records.reload(), events.reload()]);
  }
  async function save(e?: FormEvent, rotate = false, revoke = false) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const p = Object.fromEntries(
        Object.keys(defaults).map((k) => [
          k,
          permissions[k as keyof Permissions],
        ]),
      );
      const { data, error } = await db().rpc("configure_connection", {
        p_workspace: workspace.id,
        p_id: selected === "new" ? null : selected?.id,
        p_provider: provider,
        p_name: name,
        p_permissions: p,
        p_rotate: rotate,
        p_revoke: revoke,
      });
      if (error) throw error;
      if (data.token) {
        setToken(data.token);
        setIssued(true);
      }
      if (revoke) {
        setToken("");
        setIssued(false);
      }
      await refresh();
      const updated = await db()
        .from("agent_connections")
        .select("*")
        .eq("id", data.id)
        .single();
      if (updated.error) throw updated.error;
      setSelected(updated.data);
      setNotice(
        revoke
          ? "Access revoked. The previous credential can no longer be used."
          : data.token
            ? "Credential created. Copy it now; it cannot be displayed again. Validate it before use."
            : "Permissions saved. They apply to the next request, including connected clients.",
      );
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function request(capture = false) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (!token)
        throw new Error(
          "Enter this connection's token. Use Reconnect to replace a lost token.",
        );
      const checked = await db().rpc("agent_request", {
        p_token: token,
        p_operation: "test_connection",
        p_args: {},
      });
      if (checked.error) throw checked.error;
      if (checked.data.error) throw new Error(checked.data.error);
      if (selected === "new" || checked.data.id !== selected?.id)
        throw new Error("That token belongs to a different connection.");
      if (capture) {
        const result = await db().rpc("agent_request", {
          p_token: token,
          p_operation: "capture_conversation",
          p_args: {
            project_id: project || null,
            conversation: JSON.parse(raw),
          },
        });
        if (result.error) throw result.error;
        if (result.data.error) throw new Error(result.data.error);
        setNotice(
          result.data.duplicate
            ? "Already imported. No duplicate records were created."
            : `Imported successfully. ${result.data.proposals} memory proposals await review in Memories.`,
        );
      } else
        setNotice(
          "Backend credential and permissions verified. This does not verify a provider session or enable automatic capture.",
        );
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
      await events.reload();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-header">
        <div>
          <span className="eyebrow">INFORMATION IN. CONTEXT OUT.</span>
          <h1>Connections</h1>
          <p>
            Explicit imports and scoped agent access, with independent
            permissions.
          </p>
        </div>
        <div className="modal-actions">
          <button className="button secondary" aria-expanded={showSetup || Boolean(requestedProject)} onClick={() => setShowSetup(true)}>Project setup link</button>
          <button className="button" onClick={() => open("new")}><Plus size={16} /> New connection</button>
        </div>
      </div>
      <Notice>
        {selfHosted
          ? "Use a scoped token with the local Python MCP server, existing CLI, or the authorized browser extension. Enable capture separately for extension credentials; provider OAuth is not configured."
          : "Use a scoped token with the Continuum CLI, MCP server, or authorized browser extension. Enable capture for the extension; provider OAuth is not configured."}{" "}
        Provider names identify your intended source or client; live provider
        compatibility has not been verified.
      </Notice>
      {!terminalLogin && !selfHosted && <p><Link to={terminalConnectionsPath}>Connect a terminal using your website account</Link></p>}
      {(showSetup || requestedProject) && <section id="project-setup" className="app-section" aria-label="Project connection">
        <h2>{setupProject ? `Connect to ${setupProject.name}` : "Connect to a project"}</h2>
        <label>
          Project for setup
          <select value={setupProject?.id ?? ""} onChange={event => {
            const id = event.target.value;
            setLinkStatus("");
            setParams(previous => {
              const next = new URLSearchParams(previous);
              if (id) next.set("project", id); else next.delete("project");
              return next;
            });
          }}>
            <option value="">Choose a project</option>
            {projects.data.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        {setupProject ? <>
          <p>Share this setup link to identify the project. Each client needs its own approved access to read context or publish progress.</p>
          <label>
            Agent or IDE
            <select value={projectClient} onChange={event => setProjectClient(event.target.value as ProjectClient)}>
              {Object.entries(projectClients).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <div className="modal-actions">
            <button className="button secondary" onClick={() => void copySetupLink(setupProject.id, setLinkStatus)}>Copy setup link</button>
            {projectClient === "claude-web" && remoteEndpoint &&
              <button className="button" onClick={() => openProjectConnection()}>Create Claude credential</button>}
            {projectClient !== "chatgpt" && projectClient !== "claude-web" && (
              <button className="button" onClick={() => openProjectConnection()}>Set up IDE access</button>
            )}
            {!selfHosted && <>
              <button className="button secondary" onClick={() => openProjectConnection("chatgpt")}>Set up ChatGPT capture</button>
              <button className="button secondary" onClick={() => openProjectConnection("claude")}>Set up Claude capture</button>
            </>}
          </div>
          {!selfHosted && <p>Capture uses the authorized browser extension. Select the provider and this project in extension settings. To capture a chat started on your phone, open the conversation in a desktop browser on the same ChatGPT or Claude account, or import an export.</p>}
          {projectClient === "chatgpt" && (remoteEndpoint && import.meta.env.VITE_REMOTE_MCP_OAUTH_ENABLED === "true" ? <>
            <ol>
              <li>Ask the workspace operator to approve your OAuth account for this project.</li>
              <li>Add the project URL in ChatGPT’s custom MCP setup and select OAuth.</li>
              <li>Sign in to the approved account. Read access lets you retrieve context. Publishing progress also requires write access.</li>
            </ol>
            <p><code>{remoteEndpoint}</code></p>
            <button className="button secondary" onClick={async () => {
              try {
                await navigator.clipboard.writeText(remoteEndpoint);
                setLinkStatus("Project MCP URL copied.");
              } catch {
                setLinkStatus("Clipboard unavailable. Select and copy the project MCP URL above.");
              }
            }}>Copy project MCP URL</button>
            <p><a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt">ChatGPT connector setup</a></p>
          </> : <p>ChatGPT project access becomes available when the workspace operator configures an HTTPS MCP endpoint and OAuth. You can still set up browser capture here.</p>)}
          {projectClient === "claude-web" && (remoteEndpoint ? <>
            <p>In Claude's custom connector settings, use this remote server URL:</p>
            <p><code>{remoteEndpoint}</code></p>
            <p>Add a request header named <code>Authorization</code>. Enter <code>Bearer</code> followed by a space and the scoped token from this project. Keep the token in the connector settings.</p>
            <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp">Claude connector setup</a>
          </> : <p>A project-scoped HTTPS MCP endpoint must be configured for this workspace's storage before connecting Claude web.</p>)}
          {linkStatus && <p role="status">{linkStatus}</p>}
          <h3>Project context</h3>
          {setupProject.description && <p>{setupProject.description}</p>}
          {setupProject.instructions && <p>{setupProject.instructions}</p>}
          <Link to={`/app/projects?open=${setupProject.id}`}>Open project records</Link>
          {conversations.data.filter(chat => chat.project_id === setupProject.id && !chat.excluded).slice(0, 5).map(chat => (
            <p key={chat.id}><Link to={`/app/conversations?open=${chat.id}`}>{chat.title}</Link> ({chat.platform})</p>
          ))}
          <ProjectProgress projectId={setupProject.id} />
          {!selfHosted && <ProjectMobileCapture key={setupProject.id} projectId={setupProject.id} onSaved={conversations.reload} />}
        </> : <p>{projects.error || (projects.loading ? "Loading project access..." : requestedProject ? "This project is unavailable in the selected workspace." : "Select the project you want to connect.")}</p>}
      </section>}
      {terminalLogin && !requestedProject && <section className="app-section" aria-label="Terminal access">
        <h2>Connect your terminal</h2>
        <TerminalAccount email={website?.email ?? session?.user.email} signedIn={Boolean(website || session)} />
        {storage && <p>Using your saved Personal Supabase storage at <strong>{new URL(storage.url).hostname}</strong>.</p>}
        <p>Run <code>continuum login</code> using the current Continuum CLI. Choose the projects and permissions to grant this IDE, then paste the credential into the hidden terminal prompt.</p>
        <button className="button" onClick={() => {
          open("new");
          setName("Continuum IDE");
          setPermissions({ ...defaults, retrieval: true });
        }}>Continue with this account</button>
      </section>}
      {setupError && <Notice error>{setupError}</Notice>}
      <div className="notice connection-setup-callout">
        <div>
          <strong>Need help connecting a tool?</strong>
          <span>
            Follow separate step-by-step guides for the browser extension, MCP,
            and scoped connectors.
          </span>
        </div>
        <Link className="button secondary" to="/app/tools">
          Open tools setup
        </Link>
      </div>
      <p>
        <Link className="text-link" to="/app/conversations">
          Import a conversation as a workspace member
        </Link>{" "}
        ·{" "}
        <Link className="text-link" to="/app/memories">
          Review extracted memories
        </Link>
      </p>
      {records.error && (
        <Notice error>
          {records.error} Apply migration 002 to enable connections.
        </Notice>
      )}
      <button
        className="button secondary"
        disabled={records.loading}
        onClick={() => void refresh()}
      >
        <RefreshCw size={14} />
        Refresh activity
      </button>
      {records.loading ? (
        <p role="status">Loading connections…</p>
      ) : records.data.length ? (
        <>
          <RelationshipExplorer
            title="Agent access map"
            caption="Configured credentials and explicit project grants from your workspace. A grant is not a live provider connection."
            nodes={[
              ...projects.data.map((p) => ({
                id: p.id,
                label: p.name,
                kind: "Project",
                detail: p.description || "Project scope",
              })),
              ...records.data.map((c) => ({
                id: c.id,
                label: c.name,
                kind: "Credential",
                detail: `${c.state}${new Date(c.expires_at) < new Date() ? " · expired" : ""} · Capture: ${c.capture ? (c.capture_paused ? "paused" : "on") : "off"} · Retrieval: ${c.retrieval ? "on" : "off"} · Writing: ${c.writing ? "on" : "off"} · Global: ${c.global_access ? "allowed" : "denied"}`,
                action: () => open(c),
                actionLabel: "Manage this connection",
              })),
            ]}
            edges={records.data.flatMap((c) =>
              (c.project_ids || []).map((id) => ({
                from: c.id,
                to: id,
                label: `Project grant · credential ${c.state}`,
              })),
            )}
          />
          <section className="app-section">
            {records.data.map((c) => (
              <div className="connection-row" key={c.id}>
                <span
                  className="integration-mark"
                  aria-label={names[c.provider]}
                >
                  {names[c.provider].slice(0, 1)}
                </span>
                <div>
                  <strong>
                    {c.name} · {names[c.provider]}
                  </strong>
                  <p>
                    Capture:{" "}
                    {c.capture
                      ? c.capture_paused
                        ? "paused"
                        : "on"
                      : "off"}{" "}
                    · Retrieval: {c.retrieval ? "on" : "off"} · Writing:{" "}
                    {c.writing ? "on" : "off"}
                  </p>
                  <small>
                    Projects:{" "}
                    {c.project_ids
                      .map(
                        (id) =>
                          projects.data.find((p) => p.id === id)?.name || id,
                      )
                      .join(", ") || "none"}
                    {c.global_access ? " · Global context allowed" : ""}
                    <br />
                    Created {date(c.created_at)} · Last activity{" "}
                    {date(c.last_activity_at)} · Last import{" "}
                    {date(c.last_sync_at)}
                  </small>
                  {c.last_error && (
                    <p role="status">Action required: {c.last_error}</p>
                  )}
                </div>
                <span className="pill">
                  {c.state === "revoked"
                    ? "Revoked"
                    : new Date(c.expires_at) < new Date()
                      ? "Expired"
                      : c.state === "verified"
                        ? "Credential verified"
                        : "Awaiting validation"}
                </span>
                <button className="button secondary" onClick={() => open(c)}>
                  Manage
                </button>
              </div>
            ))}
          </section>
        </>
      ) : (
        <Empty title="Connect context deliberately.">
          Create a scoped credential, select projects and permissions, then
          validate it from the CLI or an MCP client.
        </Empty>
      )}
      {selected && (
        <Modal
          title={
            selected === "new" ? "Create connection" : `Manage ${selected.name}`
          }
          onClose={() => {
            setSelected(null);
            setToken("");
            setRaw("");
          }}
        >
          <div className="modal-body">
            {error && <Notice error>{error}</Notice>}
            {notice && <Notice>{notice}</Notice>}
            <form onSubmit={(e) => void save(e)}>
              <label>
                Provider
                <select
                  value={provider}
                  disabled={selected !== "new" || projectPreset === "capture"}
                  onChange={(e) => setProvider(e.target.value)}
                >
                  {providers.map((p) => (
                    <option key={p} value={p}>
                      {names[p]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Connection name
                <input
                  required
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <fieldset>
                <legend>Independent permissions</legend>
                {(
                  [
                    [
                      "capture",
                      "Conversation capture — explicit authorized imports only",
                    ],
                    [
                      "retrieval",
                      "Memory retrieval — approved memories and permitted history",
                    ],
                    [
                      "writing",
                      "Memory writing — proposals, project progress and reviewed corrections",
                    ],
                    ["capture_paused", "Pause capture"],
                    ["global_access", "Allow global context outside projects"],
                  ] as const
                ).filter(([key]) => !projectPreset || key !== "global_access").map(([key, label]) => (
                  <label className="permission-check" key={key}>
                    <input
                      type="checkbox"
                      checked={permissions[key]}
                      onChange={(e) =>
                        setPermissions({
                          ...permissions,
                          [key]: e.target.checked,
                        })
                      }
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              {projectPreset === "ide" && <p>Project history includes non-excluded conversations in this project. Enable writing to publish checkpoints and propose memory changes.</p>}
              <label>
                How far back can this agent read?
                <select
                  aria-label="Conversation history range"
                  value={historyChoice(permissions)}
                  onChange={(e) =>
                    setPermissions({ ...permissions, ...historyScope(e.target.value) })
                  }
                >
                  {historyOptions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <small className="small-text">
                  Applies to conversations within the selected projects, and to
                  memories sourced from them. Older conversations are hidden from
                  this agent.
                </small>
              </label>
              <fieldset>
                <legend>Project access</legend>
                {projects.data.filter(p => !projectPreset || p.id === setupProject?.id).map((p) => (
                  <label className="permission-check" key={p.id}>
                    <input
                      type="checkbox"
                      disabled={Boolean(projectPreset)}
                      checked={permissions.project_ids.includes(p.id)}
                      onChange={(e) =>
                        setPermissions({
                          ...permissions,
                          project_ids: e.target.checked
                            ? [...permissions.project_ids, p.id]
                            : permissions.project_ids.filter(
                                (id) => id !== p.id,
                              ),
                        })
                      }
                    />
                    {p.name}
                  </label>
                ))}
                {!projects.data.length && (
                  <p>Create a project to grant project access.</p>
                )}
              </fieldset>
              {!permissions.all_history && (
                <fieldset>
                  <legend>Allowed conversation history</legend>
                  <p>
                    Source-linked memories also require access to their source
                    conversations.
                  </p>
                  {conversations.data.filter(c => !projectPreset || c.project_id === setupProject?.id).map((c) => (
                    <label className="permission-check" key={c.id}>
                      <input
                        type="checkbox"
                        checked={permissions.conversation_ids.includes(c.id)}
                        onChange={(e) =>
                          setPermissions({
                            ...permissions,
                            conversation_ids: e.target.checked
                              ? [...permissions.conversation_ids, c.id]
                              : permissions.conversation_ids.filter(
                                  (id) => id !== c.id,
                                ),
                          })
                        }
                      />
                      {c.title} · {c.platform}
                    </label>
                  ))}
                </fieldset>
              )}
              {selected === "new" && (
                <label className="permission-check">
                  <input type="checkbox" required />I authorize the selected
                  capabilities and scopes for this connection.
                </label>
              )}
              <button className="button" disabled={busy}>
                {selected === "new"
                  ? "Create scoped credential"
                  : "Save permissions"}
              </button>
            </form>
            {selected !== "new" && (
              <>
                <hr />
                <h3>
                  <KeyRound size={16} /> Credential and validation
                </h3>
                <p>
                  Expires {date(selected.expires_at)}. Tokens stay in this
                  dialog only; closing it clears the token. Use a secret manager
                  when configuring a client.
                </p>
                <label>
                  {issued ? "New token — copy now" : "Connection token"}
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={token}
                    onChange={(e) => {
                      setToken(e.target.value);
                      setIssued(false);
                    }}
                  />
                </label>
                {issued && (
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(token);
                        setNotice("Token copied. Keep it private.");
                      } catch {
                        setError(
                          "Clipboard unavailable. Select and copy the token field.",
                        );
                      }
                    }}
                  >
                    Copy token
                  </button>
                )}
                {(terminalLogin || (projectPreset === "ide" && projectClient !== "claude-web")) && storage && issued && (
                  <button type="button" className="button" onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(formatTerminalCredential(storage, token));
                      setNotice("Terminal credential copied. Paste it into the hidden Continuum login prompt.");
                    } catch {
                      setError("Clipboard unavailable. Use the token and manual storage setup in Tools setup.");
                    }
                  }}>
                    Copy terminal credential
                  </button>
                )}
                <div className="modal-actions">
                  <button
                    className="button secondary"
                    disabled={busy || !token}
                    onClick={() => void request()}
                  >
                    Test connection
                  </button>
                  <button
                    className="button secondary"
                    disabled={busy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Replace this credential? All existing clients using it will lose access.",
                        )
                      )
                        void save(undefined, true);
                    }}
                  >
                    Reconnect / rotate token
                  </button>
                  <button
                    className="button danger"
                    disabled={busy || selected.state === "revoked"}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Disconnect and revoke this connection immediately?",
                        )
                      )
                        void save(undefined, false, true);
                    }}
                  >
                    Disconnect and revoke
                  </button>
                </div>
                {permissions.capture && (
                  <>
                    <hr />
                    <h3>Import through this connection</h3>
                    <p>
                      Paste an authorized conversation in normalized JSON:
                      title, platform, and messages with role and content.
                      Optional metadata objects retain timestamps, source IDs
                      and attachment descriptions. Save permission changes
                      before importing. Failed input stays here for retry.
                    </p>
                    <label>
                      Import project
                      <select
                        value={project}
                        onChange={(e) => setProject(e.target.value)}
                      >
                        <option value="">Global context</option>
                        {projects.data
                          .filter((p) => permissions.project_ids.includes(p.id))
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      Conversation JSON
                      <textarea
                        rows={7}
                        value={raw}
                        onChange={(e) => setRaw(e.target.value)}
                        maxLength={2000000}
                      />
                    </label>
                    <button
                      className="button"
                      disabled={
                        busy || !token || !raw || permissions.capture_paused
                      }
                      onClick={() => void request(true)}
                    >
                      Import / retry
                    </button>
                  </>
                )}
                <hr />
                <h3>Client setup</h3>
                {storage && setupProject && projectPreset === "ide" && projectClient !== "claude-web" && (
                  <p>With the v0.4 review runtime, run <code>{`continuum login --ide ${projectClient} --project ${setupProject.id}`}</code> and paste the terminal credential into the hidden prompt.</p>
                )}
                <p>
                  {projectPreset === "capture" ? "Use the browser extension to capture this provider into the selected project. In extension Settings, enable only the intended provider and confirm capture consent." : "Use Node 22.16 or newer and install the published CLI."}
                  For personal storage, configure your own database before
                  login. Enter this scoped token only in the private prompt.
                </p>
                <pre>
                  {'npm install -g "@manicharan.reddy/continuum@0.3.0"\ncontinuum login\ncontinuum diagnose'}
                </pre>
                <p>
                  <Link to={setupProject ? `/app/tools?tool=mcp&project=${setupProject.id}&client=${projectClient}` : "/app/tools?tool=mcp"}>Tools setup</Link> provides
                  project-specific MCP registration commands and a separate
                  video for each setup. Review configuration changes before
                  approving them, then restart your IDE. Browser capture uses
                  the separate extension setup.
                </p>
                <h3>Recent connection activity</h3>
                {events.error && <Notice error>{events.error}</Notice>}
                <ul>
                  {events.data
                    .filter((e) => e.connection_id === selected.id)
                    .slice(0, 20)
                    .map((e) => (
                      <li key={e.id}>
                        {date(e.created_at)} · {e.operation} ·{" "}
                        {e.success ? "Succeeded" : `Failed: ${e.error_code}`}
                      </li>
                    ))}
                </ul>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
