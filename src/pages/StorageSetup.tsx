import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { useWebsiteAccount } from "../components/PersonalStorageGate";
import { TerminalAccount } from "../components/TerminalAccount";
import { projectConnectionId, terminalConnectionsPath } from "../lib/terminalLogin";
import { Brand, Notice } from "../components/ui";
import { hasOAuthError } from "../lib/socialAuth";
import {
  createStorageClient,
  readStorageConnection,
  storageKey,
  validateStorageConnection,
} from "../lib/personalStorage";

const migrations = import.meta.glob("../../supabase/migrations/*.sql", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

export function StorageSetup({ accountId, accountEmail }: { accountId: string; accountEmail?: string }) {
  const websiteAccount = useWebsiteAccount();
  const { search } = useLocation();
  const terminalLogin = new URLSearchParams(search).get("ide_login") === "1";
  const [saved] = useState(() => readStorageConnection(accountId));
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(() => {
    if (hasOAuthError(window.location.search, window.location.hash))
      return "The database confirmation link may have expired or already been used. If your email is confirmed, sign in and connect below; otherwise request a new confirmation in your database project.";
    if (new URLSearchParams(window.location.search).has("code"))
      return "Continue by signing in to your personal database. On a new device, enter your project URL and publishable key again.";
    return "";
  });
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("code") || hasOAuthError(url.search, url.hash)) {
      for (const key of ["code", "error", "error_code", "error_description"]) url.searchParams.delete(key);
      url.hash = "";
      window.history.replaceState(window.history.state, "", url.pathname + url.search);
    }
  }, []);
  const [busy, setBusy] = useState(false);
  const [schemaBusy, setSchemaBusy] = useState(false);
  async function downloadSchema() {
    setSchemaBusy(true);
    setError("");
    try {
      const sql = (
        await Promise.all(
          Object.entries(migrations)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([, load]) => load()),
        )
      ).join("\n\n");
      const url = URL.createObjectURL(
        new Blob([sql], { type: "text/plain;charset=utf-8" }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "continuum-personal-database.sql";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError(
        "The schema could not be downloaded. Check your connection and try again.",
      );
    } finally {
      setSchemaBusy(false);
    }
  }
  async function connect(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!accountId){setError('Sign in to your Continuum account before connecting Personal Supabase. Local and Drive runtime pairing do not require this login.');return;}
    setBusy(true);
    setError("");
    setNotice("");
    const form = new FormData(e.currentTarget);
    let client: ReturnType<typeof createStorageClient> | null = null;
    try {
      const connection = validateStorageConnection(
        String(form.get("url")),
        String(form.get("key")),
      );
      if (connection.url === new URL(import.meta.env.VITE_SUPABASE_URL).origin)
        throw new Error(
          "Use your own Supabase project, not Continuum's account database.",
        );
      client = createStorageClient(connection, accountId);
      const credentials = {
        email: String(form.get("email")),
        password: String(form.get("password")),
      };
      if (form.get("action") === "signup") {
        const result = await client.auth.signUp({
          ...credentials,
          options: { emailRedirectTo: window.location.origin + "/storage" },
        });
        if (result.error) throw result.error;
        setNotice(
          "Database account created. Confirm its email if requested, then choose Sign in and connect.",
        );
        return;
      }
      const auth = await client.auth.signInWithPassword(credentials);
      if (auth.error) throw auth.error;
      const checked = await client.rpc("personal_storage_status");
      if (checked.error || checked.data?.schema_version !== 20 || checked.data?.compatible !== true || checked.data?.sync_schema_version !== 21)
        throw new Error(
          "Database setup is incomplete. Apply the downloaded schema in a new project, or the reconciled migrations through 022 (including project synchronization) to an existing project.",
        );
      const tables = await Promise.all(
        [
          "workspaces",
          "messages",
          "memories",
          "agent_connections",
          "sync_jobs",
        ].map((table) => client!.from(table).select("id").limit(0)),
      );
      if (tables.some((result) => result.error))
        throw new Error(
          "Required tables or access policies are missing. Complete all database migrations before connecting.",
        );
      localStorage.setItem(storageKey(accountId), JSON.stringify(connection));
      const projectId = projectConnectionId(search);
      window.location.assign(projectId ? `/app/connections?project=${projectId}` : terminalLogin ? terminalConnectionsPath : "/app");
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Storage connection failed.";
      const code = typeof e === "object" && e !== null && "code" in e ? e.code : null;
      setError(
        code === "email_address_not_authorized"
          ? "Your personal Supabase project's default email service only sends to organization members. Configure an email sender in that project's Authentication settings, then resend confirmation."
          : /email rate limit/i.test(message)
          ? "Your database provider has temporarily limited confirmation emails. Check your inbox and spam for an earlier confirmation. Avoid repeated signup attempts; try again after the provider's limit resets."
          : /invalid login credentials/i.test(message)
            ? "The email or password was not accepted by your personal database. If this is your first visit, choose Create database account. Use that account's password, not your Supabase administrator password."
            : message,
      );
    } finally {
      client?.auth.stopAutoRefresh();
      setBusy(false);
    }
  }
  return (
    <div className="content inner-page personal-storage-setup">
      <Brand />
      <div className="page-header">
        <div>
          <span className="eyebrow">YOUR DATA. YOUR DATABASE.</span>
          <h1>Set up your storage</h1>
          <p>
            Chats, messages, memories, projects, and tool credentials stay in a
            Supabase project you control.
          </p>
        </div>
      </div>
      {(accountId || terminalLogin) && <section className="app-section" aria-label="Continuum account">
        <h2>Continuum account</h2>
        <TerminalAccount email={accountEmail ?? websiteAccount?.email} signedIn={Boolean(accountId)} />
        {terminalLogin && <p>{saved
          ? "Your storage settings are saved. Sign in to your personal database below to finish approving terminal access."
          : "This account has no personal storage saved in this browser. Switch to the account you already set up, or connect storage once below."}</p>}
      </section>}
      <section className="app-section" aria-label="Storage choices">
        <h2>Choose where your memory lives.</h2>
        <p>Your projects, conversations and memories belong to you. Choose how Continuum stores and synchronizes your data.</p>
        <details>
          <summary>Local Storage — Beginner</summary>
          <p>Setup: Low. Data location: This device. Offline: Local agents. Cross-device: None by default. Concurrency: Local transactions with serialized writes.</p>
          <ul><li>No cloud database or hosted account required for supported local operations.</li><li>Device loss can lose local-only data: export a backup.</li><li>Pair the browser with an explicitly approved local runtime. The runtime must stay running; extension acceptance testing is pending.</li></ul>
          <p>Follow the guided installation, connection and verification steps. Local storage requires Continuum 0.4.0 or later.</p>
          <a className="button secondary" href="/local">Set up Local Storage</a>
        </details>
        <details>
          <summary>Google Drive — Experimental</summary>
          <p>The source preview uses your Google account's app-specific drive.appdata storage, a local cache and pending uploads. It does not upload the live SQLite database.</p>
          <p>Setup: Google consent plus runtime pairing. Data ownership: your Google account. Offline: cached reads and queued writes on this device. Cross-device: eventual synchronization when online; concurrent versions are retained for review.</p>
          <ul><li>Uses your Drive storage and API quotas.</li><li>Requires Google consent and a supported OS credential store.</li><li>Cross-device and independent account acceptance remain experimental. Google OAuth test access is required.</li></ul>
          <a className="button secondary" href="/local?provider=drive">Connect an authorized Drive runtime</a>
        </details>
        <details>
          <summary>Personal Supabase — Advanced</summary>
          <p>Setup: Advanced. Data location: Your Supabase project. Cross-device: Yes. Concurrency: PostgreSQL transactions. Cost: Your plan and usage.</p>
          <ul><li>You control your database and its access rules.</li><li>Hosted operations need internet; the CLI queues authored progress for retry.</li><li>Follow the Personal Supabase setup below. Local and Drive users can skip it.</li></ul>
        </details>
        <p>Choosing a different provider must be explicit. Existing data is not automatically moved or copied.</p>
      </section>
      <section className="app-section onboarding-step">
        <h2>Personal Supabase setup only</h2>
        <ol className="storage-instructions">
          <li>
            <strong>Create your database.</strong> Open{" "}
            <a
              className="text-link"
              href="https://supabase.com/dashboard"
              target="_blank"
              rel="noreferrer"
            >
              Supabase Dashboard
            </a>
            , create a free project in your own organization, and keep its
            database password private. In Authentication URL settings, allow
            this website's /storage address for confirmation emails.
          </li>
          <li>
            <strong>Install Continuum's tables.</strong> Download the schema
            below. In your new project's SQL Editor, paste it and run it. Use a
            new empty project; existing Continuum installations should apply
            only missing numbered migrations.
          </li>
          <li>
            <strong>Find the public connection values.</strong> In the project's
            Connect dialog or API settings, copy the Project URL and publishable
            (or anon) key. Do not copy the secret/service-role key.
          </li>
          <li>
            <strong>Create your database login.</strong> Enter the email and
            password you want to use for this personal project. Choose Create
            database account once, confirm the email, then sign in and connect.
          </li>
          <li>
            <strong>Connect your tools.</strong> In Tools setup, point the
            extension and MCP directly to this project. Create scoped tokens in
            this project's Connections page. New captures will go to your
            database.
          </li>
        </ol>
        <div>
          <button
            type="button"
            className="button secondary"
            onClick={downloadSchema}
            disabled={schemaBusy}
          >
            {schemaBusy ? "Preparing schema…" : "Download database schema"}
          </button>
        </div>
        <p className="small-text">
          Connection settings are saved only in this browser for your Continuum
          account. A second device needs the same setup. Existing centrally
          stored chats are not moved or deleted. The personal database has its
          own login so its access rules can protect your data.
        </p>
      </section>
      <section className="app-section onboarding-step">
        <h2>Connect your project</h2>
        <p className="small-text">
          First time here? Choose <strong>Create database account</strong>{" "}
          below. This email/password login is separate from your Continuum
          account and your Supabase database administrator password. Never enter
          a service-role key.
        </p>
        {error ? <Notice error>{error}</Notice> : null}
        {notice ? <Notice>{notice}</Notice> : null}
        {!accountId&&<p>Local and Drive runtime pairing work without a hosted account. <a href="/signin">Sign in</a> to configure Personal Supabase.</p>}
        <form onSubmit={connect}>
          <label>
            Supabase Project URL
            <input
              name="url"
              type="url"
              required
              defaultValue={saved?.url}
              placeholder="https://your-project.supabase.co"
            />
          </label>
          <label>
            Publishable or anon key
            <input
              name="key"
              required
              defaultValue={saved?.key}
              autoComplete="off"
            />
          </label>
          <label>
            Personal database email
            <input name="email" type="email" required autoComplete="username" />
          </label>
          <label>
            Personal database password
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete="current-password"
            />
          </label>
          <label>
            Action
            <select name="action">
              <option value="signin">Sign in and connect</option>
              <option value="signup">Create database account</option>
            </select>
          </label>
          <button className="button" disabled={busy||!accountId}>
            {busy ? "Checking your database…" : "Continue"}
          </button>
        </form>
      </section>
    </div>
  );
}

