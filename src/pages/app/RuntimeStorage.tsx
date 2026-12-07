import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  readRuntimePair,
  runtimeRequest,
  forgetRuntimePair,
} from "../../lib/runtimeStorage";
import { Notice } from "../../components/ui";
export function RuntimeStorage() {
  const pair = readRuntimePair(),
    navigate = useNavigate(),
    [status, setStatus] = useState<any>(null),
    [preferences, setPreferences] = useState("{}"),
    [ready, setReady] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function run(fn: () => Promise<void>) {
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Selected runtime unavailable");
    }
  }
  const call = (op: string, args = {}) => {
    if (!pair) throw Error("Reconnect your runtime");
    return runtimeRequest(pair, op, args);
  };
  useEffect(() => {
    void run(async () => {
      setStatus(await call("status"));
      const workspaces = await call("workspace_read", { table: "workspaces" });
      setPreferences(JSON.stringify(workspaces[0].preferences, null, 2));
      setReady(true);
    });
  }, []);
  if (!pair)
    return <Notice error>Pair a runtime through Storage setup first.</Notice>;
  return (
    <>
      <div className="page-header">
        <div>
          <h1>Storage and preferences</h1>
          <p>
            Provider: {pair.provider}. Project: {pair.project_id}. No provider
            fallback.
          </p>
        </div>
      </div>
      {error && <Notice error>{error}</Notice>}
      {notice && <Notice>{notice}</Notice>}
      <section className="app-section">
        <h2>Connection</h2>
        <p>
          {status?.connected ? "Authenticated" : "Not confirmed"} / Pending:{" "}
          {status?.sync_status?.pending ?? 0} / Last sync:{" "}
          {status?.sync_status?.last_sync ?? "device-only or not synchronized"}
        </p>
        <button
          className="button secondary"
          onClick={() => void run(async () => setStatus(await call("status")))}
        >
          Test connection and synchronize
        </button>
        <p>
          Offline transfer queues expire after seven days. Stored memories do
          not expire. Local/cache content is plaintext unless the device
          supplies encryption.
        </p>
      </section>
      <form
        className="app-section"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await call("save_preferences", {
              preferences: JSON.parse(preferences),
            });
            setNotice("Preferences saved.");
          });
        }}
      >
        <label>
          Preferences JSON
          <textarea
            disabled={!ready}
            value={preferences}
            onChange={(e) => setPreferences(e.target.value)}
          />
        </label>
        <button className="button" disabled={!ready}>
          Save preferences
        </button>
      </form>
      <section className="app-section">
        <h2>Backup and disconnect</h2>
        <button
          className="button secondary"
          disabled={!pair.permissions?.backup}
          onClick={() =>
            void run(async () => {
              const data = await call("export_project"),
                url = URL.createObjectURL(
                  new Blob([JSON.stringify(data)], {
                    type: "application/json",
                  }),
                ),
                a = document.createElement("a");
              a.href = url;
              a.download = `continuum-${pair.project_id}.json`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 1000);
            })
          }
        >
          Export project backup
        </button>
        <p>
          Drive exports are logical cache snapshots. Restore to a clean Local
          runtime using{" "}
          <code>
            continuum storage restore --file PRIVATE_BACKUP.json --approve
          </code>
          . Native Drive restoration and provider migration remain unavailable.
        </p>
        <button
          className="button secondary"
          onClick={() =>
            void run(async () => {
              const result = await call("disconnect");
              if (!result.revoked) throw Error("Revocation not confirmed");
              forgetRuntimePair();
              navigate("/local");
            })
          }
        >
          Disconnect this browser
        </button>
        <p>
          Disconnect revokes this browser credential. Stored content, other
          devices and backups remain. Erasure is a separate confirmed CLI
          action.
        </p>
      </section>
    </>
  );
}
