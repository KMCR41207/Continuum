import { useState } from "react";
import { Link, useParams } from "react-router-dom";

export function ProjectConnection() {
  const { descriptor } = useParams();
  const [client, setClient] = useState("codex");
  const [permission, setPermission] = useState("read");
  if (!descriptor || !/^cprj_[a-f0-9]{48}$/.test(descriptor))
    return <main className="content inner-page"><h1>Setup link unavailable</h1><Link to="/docs#setup">Open setup guide</Link></main>;

  const localClient = client !== "chatgpt" && client !== "claude";
  const url = new URL("/connect/p/" + descriptor, window.location.origin);
  return (
    <main className="content inner-page">
      <h1>Connect this project</h1>
      <p>This setup link identifies a project on the device that created it. Approve access in the Continuum CLI on that device.</p>
      <label>
        AI client
        <select value={client} onChange={(event) => setClient(event.target.value)}>
          <option value="codex">Codex</option>
          <option value="cursor">Cursor</option>
          <option value="claude-code">Claude Code</option>
          <option value="kiro">Kiro</option>
          <option value="chatgpt">ChatGPT web</option>
          <option value="claude">Claude web</option>
        </select>
      </label>
      {localClient ? (
        <>
          <label>
            Permission
            <select value={permission} onChange={(event) => setPermission(event.target.value)}>
              <option value="read">Read context</option>
              <option value="read-write">Read + publish progress</option>
            </select>
          </label>
          <p>Use the matching Continuum source runtime. Run this command in the terminal on the originating device.</p>
          <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}><code>{`continuum connect ${url.href} --client ${client} --permission ${permission} --approve`}</code></pre>
          <p>Use the returned command and arguments in your client’s stdio MCP settings. In the client, use get_project_context to read permitted records, search_conversations and get_conversation for full chats, and get_project_state for progress. If you granted write access, verify a persisted acknowledgement when publishing progress.</p>
        </>
      ) : <p>This web client requires an authorized remote connection. This Local SQLite setup link works with same-device stdio clients.</p>}
      <Link to="/docs#setup">Open setup guide</Link>
    </main>
  );
}
