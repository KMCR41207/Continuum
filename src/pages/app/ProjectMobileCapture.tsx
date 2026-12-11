import { useState, type FormEvent } from "react";
import { useWorkspace } from "../../components/AppLayout";
import { Notice } from "../../components/ui";
import { errorMessage, importConversation } from "../../lib/api";

export function ProjectMobileCapture({ projectId, onSaved }: { projectId: string; onSaved?: () => Promise<void> }) {
  const { workspace } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const content = String(data.get("text")).trim();
    setError("");
    setSaved("");
    if (!content || /^https?:\/\/\S+$/.test(content)) {
      setError("Paste the conversation text. A shared URL alone does not contain the transcript.");
      return;
    }
    setBusy(true);
    try {
      const result = await importConversation(workspace.id, projectId, JSON.stringify({
        title: String(data.get("title")),
        platform: String(data.get("provider")),
        messages: [{ role: String(data.get("role")), content }],
      }));
      form.reset();
      setSaved(result.pending_remote
        ? "Saved to the Drive cache. Upload is pending on the paired runtime."
        : result.duplicate ? "This excerpt is already saved." : "Excerpt saved to this project.");
      await onSaved?.();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return <details>
    <summary>Import chat from phone</summary>
    <p>Cloud storage only. Copy a ChatGPT or Claude excerpt, paste it here, and approve saving it. Use a conversation export for a multi-message transcript.</p>
    <form className="stacked-form" onSubmit={event => void save(event)}>
      <label>Source<select name="provider"><option>ChatGPT</option><option>Claude</option></select></label>
      <label>Speaker<select name="role"><option value="assistant">Assistant</option><option value="user">User</option></select></label>
      <label>Title<input name="title" required maxLength={200} /></label>
      <label>Chat excerpt<textarea name="text" required rows={5} maxLength={20000} /></label>
      <button className="button" disabled={busy}>{busy ? "Saving..." : "Save to project"}</button>
    </form>
    {error && <Notice error>{error}</Notice>}
    {saved && <Notice>{saved}</Notice>}
  </details>;
}
