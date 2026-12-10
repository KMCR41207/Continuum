import { useEffect, useState } from "react";
import { useNavigate,Link } from "react-router-dom";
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
    [confirmation,setConfirmation]=useState(''),
    [queueConfirmation,setQueueConfirmation]=useState(''),
    [busy,setBusy]=useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Selected runtime unavailable");
    } finally {
      setBusy(false);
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
    return <><Notice>{notice||'Pair a runtime through Storage setup first.'}</Notice><Link to="/local">Connect storage</Link></>;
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
        {status?.sync_status?.queue_notice && <Notice>{status.sync_status.queue_notice}</Notice>}
        {pair.provider === "drive" && (
          <div>
            <h3>Clear offline transfers</h3>
            <p>Discard pending uploads for this project. Saved records stay in the local cache and files already in Drive stay there.</p>
            {pair.permissions?.clearQueue ? (
              <>
                <label>
                  Type the project UUID to confirm clearing transfers
                  <input value={queueConfirmation} onChange={(event) => setQueueConfirmation(event.target.value)} autoComplete="off" />
                </label>
                <button className="button secondary" disabled={busy || queueConfirmation !== pair.project_id} onClick={() => void run(async () => {
                  const result = await call("clear_drive_queue", { confirmation: queueConfirmation });
                  if (result.project_id !== pair.project_id || !Number.isSafeInteger(result.cleared)) throw Error("Queue clear was not acknowledged");
                  setQueueConfirmation("");
                  setStatus(null);
                  setNotice(`Cleared ${result.cleared} pending transfer(s) for this project. Stored content remains.`);
                })}>
                  Clear Drive queue
                </button>
              </>
            ) : <p>Start the Drive bridge with <code>--manage-queue --approve</code> and pair this browser again.</p>}
          </div>
        )}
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
          .
        </p>
        {pair.provider==='drive'&&<><button className="button secondary" disabled={!pair.permissions?.backup||busy} onClick={()=>void run(async()=>{const data=await call('export_native'),url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=`continuum-drive-${pair.project_id}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);})}>Export native Drive backup</button><p>Native backups preserve this cache's immutable events, not a globally consistent cloud snapshot. Restore into a clean Drive project cache using <code>continuum drive restore --file PRIVATE_BACKUP.json --approve</code>. Destination discovery requires Google connectivity. Old credentials are not restored.</p><p>To migrate the saved records and checkpoints to Local SQLite, use <code>continuum storage import-drive-backup --file PRIVATE_BACKUP.json --approve</code> in a clean destination. The Drive source stays in place.</p></>}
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
          devices and backups remain. Erasure requires separate approval below.
        </p>
      </section>
      <section className="app-section"><h2>Erase selected project data</h2><ul><li>Deletes this project's conversations, memories, files, preferences, sessions, progress and local credentials.</li>{pair.provider==='drive'&&<li>Also deletes matching event files in this Google account's app-specific Drive folder. Disconnect other devices first: cached replicas may recreate content.</li>}<li>Other projects, other devices and exported backups remain. Logical deletion does not guarantee forensic erasure.</li></ul>{!pair.permissions?.erase&&<p>Disabled until the owner explicitly starts the bridge with <code>--erase --approve</code> and pairs a new client.</p>}<label>Type the project UUID to confirm erasure<input value={confirmation} onChange={event=>setConfirmation(event.target.value)} autoComplete="off"/></label><button className="button secondary" disabled={!pair.permissions?.erase||confirmation!==pair.project_id||busy} onClick={()=>void run(async()=>{const result=await call('erase_project',{confirmation});if(!result.erased)throw Error('Erasure was not acknowledged');forgetRuntimePair();setNotice(`Project erasure acknowledged. ${result.remaining}`);})}>Erase project data</button></section>
    </>
  );
}
