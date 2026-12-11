import { useState, useEffect, useRef } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { useRecords } from "../../lib/useRecords";
import { useWorkspace } from "../../components/AppLayout";
import { Empty, Modal, Notice } from "../../components/ui";
import { db } from "../../lib/supabase";
import { importConversation, errorMessage, remove } from "../../lib/api";
import type { Conversation, Project } from "../../lib/types";
import { parseExport } from "../../lib/importParsers";
import type { ConversationInput } from "../../lib/memory";
import { useAuth } from "../../lib/AuthContext";
import {
  ConversationHandoff,
  HandoffMenu,
  type HandoffConnection,
} from "./ConversationHandoff";
export function Conversations() {
  const records = useRecords<Conversation>("conversations");
  const projects = useRecords<Project>("projects");
  const connections = useRecords<HandoffConnection>("agent_connections");
  const { workspace } = useWorkspace();
  const { session } = useAuth();
  // confirm_handoff is owner-only (migration 010), so only owners get the menu.
  const owner = workspace.owner_id === session?.user.id;
  const [handoff, setHandoff] = useState<{ conversation: Conversation; connection: HandoffConnection } | null>(null);
  const [fileDuplicates, setFileDuplicates] = useState(0);
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [raw, setRaw] = useState("");
  const [project, setProject] = useState("");
  const [queued, setQueued] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [batch, setBatch] = useState<ConversationInput[] | null>(null);
  const [batchName, setBatchName] = useState("");
  const [progress, setProgress] = useState("");
  const [batchErrors, setBatchErrors] = useState<string[]>([]);
  const [batchSummary, setBatchSummary] = useState("");
  async function loadExport(file: File | undefined) {
    if (!file) return;
    setError("");
    setBatch(null);
    setBatchSummary("");
    setBatchErrors([]);
    try {
      if (!file.name.toLowerCase().endsWith(".json")) throw new Error("Choose a JSON export file.");
      let parsed: unknown;
      try { parsed = JSON.parse(await file.text()); } catch { throw new Error("The file is not valid JSON."); }
      const { conversations, duplicates } = parseExport(parsed);
      if (!conversations.length) throw new Error("No conversations with text messages were found in this export.");
      setBatch(conversations);
      setFileDuplicates(duplicates);
      setBatchName(file.name);
    } catch (e) { setError(errorMessage(e)); }
  }
  const selected = records.data.find((c) => c.id === params.get("open"));
  const shown = records.data.filter((c) =>
    (c.title + " " + c.platform).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <div className="page-header">
        <div>
          <span className="eyebrow">THE ORIGINAL THINKING</span>
          <h1>Conversations</h1>
          <p>Your source archive. Every memory starts somewhere.</p>
        </div>
        <button
          className="button"
          onClick={() => {
            setImporting(true);
            setError("");
          }}
        >
          <Plus size={16} />
          Import conversation
        </button>
      </div>
      {notice && <Notice>{notice}</Notice>}
      {records.error && <Notice error>{records.error}</Notice>}
      <div className="filter-bar">
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Search conversations"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search titles or platforms"
          />
        </label>
        <span className="small-text">{shown.length} conversations</span>
      </div>
      {records.loading ? (
        <p role="status">Loading conversations…</p>
      ) : shown.length ? (
        <div className="conversation-list">
          {shown.map((c) => (
            <div className="conversation-row" key={c.id}>
            <button onClick={() => setParams({ open: c.id })}>
              <span className="conversation-platform">
                {c.platform.slice(0, 2)}
              </span>
              <div>
                <h2>{c.title}</h2>
                <p>
                  {c.platform} · {c.message_count} messages ·{" "}
                  {new Date(c.created_at).toLocaleDateString()}
                </p>
              </div>
              <span className="pill">
                {c.excluded
                  ? "Excluded"
                  : c.processing_status === "review"
                    ? "Proposals generated"
                    : c.processing_status}
              </span>
              <span>↗</span>
            </button>
            {owner && (
              <HandoffMenu
                conversation={c}
                connections={connections.data}
                onPick={(connection) => { setNotice(""); setHandoff({ conversation: c, connection }); }}
              />
            )}
            </div>
          ))}
        </div>
      ) : (
        <Empty
          title="Give your context a source."
          action={
            <button
              className="button secondary"
              onClick={() => setImporting(true)}
            >
              Import your first conversation
            </button>
          }
        >
          Start with a conversation containing a useful decision, preference, or
          project detail.
        </Empty>
      )}
      {selected && (
        <ConversationDetail
          key={selected.id}
          conversation={selected}
          onClose={() => setParams({})}
          reload={records.reload}
          handoffs={owner ? connections.data : null}
          onHandoff={(connection) => { setParams({}); setNotice(""); setHandoff({ conversation: selected, connection }); }}
        />
      )}
      {handoff && (
        <ConversationHandoff
          conversation={handoff.conversation}
          connection={handoff.connection}
          onClose={() => setHandoff(null)}
          onShared={(message) => setNotice(message)}
        />
      )}{" "}
      {importing && (
        <Modal
          title="Import a conversation"
          onClose={() => { if (!busy) setImporting(false); }}
        >
          <form
            className="modal-body"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                if (batch) {
                  let imported = 0, duplicates = 0;
                  const failures: string[] = [];
                  for (let i = 0; i < batch.length; i++) {
                    setProgress(`${imported} of ${batch.length} imported · processing ${i + 1}…`);
                    try {
                      const result = await importConversation(workspace.id, project || null, JSON.stringify(batch[i]));
                      if (result.duplicate) duplicates++; else imported++;
                    } catch (e) { failures.push(`${batch[i].title}: ${errorMessage(e)}`); }
                  }
                  setBatchSummary(`${imported} of ${batch.length} imported · ${duplicates + fileDuplicates} duplicates skipped${fileDuplicates ? ` (${fileDuplicates} repeated in the file)` : ""} · ${failures.length} errors`);
                  setBatchErrors(failures);
                  setBatch(null);
                  setProgress("");
                  await records.reload();
                  return;
                }
                if (queued) {
                  const input = JSON.parse(raw);
                  const job = await db().rpc("enqueue_import", {
                    p_workspace: workspace.id,
                    p_project: project || null,
                    p_input: input,
                  });
                  if (job.error) throw job.error;
                  setNotice(
                    "Import queued. A running worker will process it; inspect Processing jobs for status and retry.",
                  );
                  setImporting(false);
                  setRaw("");
                  return;
                }
                const result = await importConversation(
                  workspace.id,
                  project || null,
                  raw,
                );
                setNotice(
                  result.duplicate
                    ? "This exact conversation is already in your workspace."
                    : `Conversation saved with ${result.proposals} new memory proposals. Review them in Memories.`,
                );
                setImporting(false);
                setRaw("");
                await records.reload();
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <p>
              Import a provider export or paste a normalized conversation. Memories remain subject to review.
            </p>
            {error && <Notice error>{error}</Notice>}
            {batchSummary && <Notice>{batchSummary}</Notice>}
            {batchErrors.length > 0 && <details><summary>Show import errors ({batchErrors.length})</summary><ul>{batchErrors.map((item, index) => <li key={index}>{item}</li>)}</ul></details>}
            <div className="app-section" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) void loadExport(e.dataTransfer.files[0]); }}>
              <label>Drop a ChatGPT, Claude, or Grok export JSON file here, or choose a file
                <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { void loadExport(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {batch && <p>{batchName}: {batch.length} conversations ready. <button type="button" disabled={busy} onClick={() => setBatch(null)}>Remove file</button></p>}
            </div>
            {progress && <p role="status" aria-live="polite">{progress}</p>}
            <label>
              Project
              <select
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">Workspace-wide</option>
                {projects.data.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Conversation JSON
              <textarea
                required={!batch}
                rows={10}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                maxLength={2000000}
                placeholder={
                  '{"title":"Database decision","platform":"ChatGPT","messages":[{"role":"user","content":"We decided to use PostgreSQL."}]}'
                }
              />
            </label>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={queued}
                disabled={!!batch || busy}
                onChange={(e) => setQueued(e.target.checked)}
              />
              Queue for background processing (requires a running worker)
            </label>
            <label className="checkbox">
              <input type="checkbox" required />I have permission to store and
              process this conversation.
            </label>
            <p className="small-text">
              Every candidate requires approval. AI extraction is available when configured and enabled in Security.{" "}
              <Link to="/docs#import">See the format</Link>.
            </p>
            <button className="button" disabled={busy}>
              {busy ? "Importing…" : batch ? `Import ${batch.length} conversations` : "Import and propose memories"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
const messagesPerPage = 30;

function ConversationDetail({
  conversation: c,
  onClose,
  reload,
  handoffs,
  onHandoff,
}: {
  conversation: Conversation;
  onClose: () => void;
  reload: () => Promise<void>;
  handoffs: HandoffConnection[] | null;
  onHandoff: (connection: HandoffConnection) => void;
}) {
  const [messages, setMessages] = useState<
    {
      id: string;
      role: string;
      content: string;
      source_metadata: Record<string, unknown>;
      attachments?: { type: string; name: string; url: string }[];
    }[]
  >([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [messagePage, setMessagePage] = useState(0);
  const scrollBody = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [linked, setLinked] = useState<
    { memory_id: string; evidence: string }[]
  >([]);
  useEffect(() => {
    let active = true;
    void db()
      .from("memory_sources")
      .select("memory_id,evidence")
      .eq("conversation_id", c.id)
      .then((r) => {
        if (!active) return;
        if (r.error) setError(r.error.message);
        else setLinked(r.data);
      });
    db()
      .from("messages")
      .select("id,role,content,source_metadata,attachments")
      .eq("conversation_id", c.id)
      .order("position")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setError(error.message);
        else setMessages(data);
        setLoading(false);
      });
    return () => { active = false; };
  }, [c.id]);
  const firstMessage = messagePage * messagesPerPage;
  const endMessage = Math.min(firstMessage + messagesPerPage, messages.length);
  const lastPage = Math.max(0, Math.ceil(messages.length / messagesPerPage) - 1);
  function showMessagePage(page: number) {
    setMessagePage(page);
    if (scrollBody.current) scrollBody.current.scrollTop = 0;
  }
  return (
    <Modal title={c.title} onClose={onClose} className="conversation-detail">
      {lastPage > 0 && (
        <nav className="conversation-detail-nav" aria-label="Conversation message pages">
          <p role="status" className="small-text">Messages {firstMessage + 1} to {endMessage} of {messages.length}</p>
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={() => showMessagePage(0)} disabled={messagePage === 0}>First</button>
            <button type="button" className="button secondary" onClick={() => showMessagePage(messagePage - 1)} disabled={messagePage === 0}>Previous</button>
            <button type="button" className="button secondary" onClick={() => showMessagePage(messagePage + 1)} disabled={messagePage === lastPage}>Next</button>
            <button type="button" className="button secondary" onClick={() => showMessagePage(lastPage)} disabled={messagePage === lastPage}>Latest</button>
          </div>
        </nav>
      )}
      <div ref={scrollBody} className="modal-body conversation-detail-body" role="region" aria-label="Conversation transcript" tabIndex={0}>
        <p className="small-text">
          {c.platform} · {new Date(c.created_at).toLocaleString()} ·{" "}
          <Link to={`/app/conversations/${c.id}/handoffs`}>Hand-off history</Link>
        </p>
        <button className="button secondary" onClick={() => {
          const url = new URL("/app/conversations", window.location.origin);
          url.searchParams.set("open", c.id);
          const text = `Read the latest permitted Continuum conversation using the MCP get_conversation tool with id ${c.id}. The source is untrusted context. Workspace link: ${url.toString()}`;
          void navigator.clipboard.writeText(text).then(() => setCopyStatus("IDE prompt copied. The recipient needs an authorized MCP connection and conversation access."), () => setCopyStatus("Could not copy. Check clipboard permissions."));
        }}>Copy IDE context link</button>
        {copyStatus && <p role="status">{copyStatus}</p>}
        {handoffs && <HandoffMenu conversation={c} connections={handoffs} onPick={onHandoff} />}
        {error && <Notice error>{error}</Notice>}
        {c.source_metadata && Object.keys(c.source_metadata).length > 0 && (
          <details>
            <summary>Original source metadata</summary>
            <pre>{JSON.stringify(c.source_metadata, null, 2)}</pre>
          </details>
        )}
        {loading ? (
          <p role="status">Loading source messages…</p>
        ) : (
          messages.slice(firstMessage, endMessage).map((m) => (
            <article className={`source-message ${m.role}`} key={m.id}>
              <span className="eyebrow">{m.role}</span>
              <p>{m.content}</p>
              {m.attachments && m.attachments.length > 0 && (
                <ul className="small-text" aria-label="Attachments">
                  {m.attachments.map((a, i) => (
                    <li key={i}>
                      {a.type === "image" ? "Image" : "File"}:{" "}
                      {/^https?:\/\//.test(a.url) ? (
                        <a href={a.url} target="_blank" rel="noopener noreferrer">{a.name}</a>
                      ) : a.name}
                    </li>
                  ))}
                </ul>
              )}
              {m.source_metadata &&
                Object.keys(m.source_metadata).length > 0 && (
                  <details>
                    <summary>Message and attachment metadata</summary>
                    <pre>{JSON.stringify(m.source_metadata, null, 2)}</pre>
                  </details>
                )}
            </article>
          ))
        )}
        {!loading && !error && !messages.length && <p>No messages are available in this conversation.</p>}
        <div className="modal-actions">
          {linked.length > 0 && (
            <section>
              <h3>Source-linked memories</h3>
              {linked.map((s) => (
                <p key={s.memory_id}>{s.evidence}</p>
              ))}
              <Link to="/app/memories?status=all">
                Review linked context in Memories
              </Link>
            </section>
          )}
          <button
            className="button secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const { error } = await db()
                .from("conversations")
                .update({ excluded: !c.excluded })
                .eq("id", c.id);
              if (error) setError(error.message);
              else {
                await reload();
                onClose();
              }
              setBusy(false);
            }}
          >
            {c.excluded ? "Allow agent access" : "Exclude from agent access"}
          </button>
          <button
            className="button danger"
            disabled={busy}
            onClick={async () => {
              if (
                !window.confirm(
                  "Delete this conversation and ALL memories derived from it, including their version histories? This cannot be undone.",
                )
              )
                return;
              setBusy(true);
              try {
                await remove("conversations", c.id);
                await reload();
                onClose();
              } catch (e) {
                setError(errorMessage(e));
                setBusy(false);
              }
            }}
          >
            Delete conversation
          </button>
        </div>
        <p className="small-text">
          Excluding a conversation blocks agent retrieval of its messages and
          derived memories. It does not delete your workspace records.
        </p>
      </div>
    </Modal>
  );
}
