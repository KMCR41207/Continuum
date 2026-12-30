import { useEffect, useRef, useState, type FormEvent } from "react";
import { accountDb } from "../lib/supabase";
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

type Project = { ref: string; name: string; region: string };
const pickerKey = "continuum:supabase-picker";

function checkDatabaseResponse(status: number) {
  if (status === 401) throw Error("Your database session expired. Sign in to this project again.");
  if (status === 403) throw Error("Your database account lacks permission to use this project. Check your account and project access before retrying.");
  if (status === 429) throw Error("Supabase is busy. Wait a few minutes, then choose Continue again.");
  if (!status || status === 408 || status >= 500)
    throw Error("Your database is temporarily unavailable. Check your connection and project status, then choose Continue again.");
}

async function pickerRequest(accountId: string, body: Record<string, string>) {
  const base = import.meta.env.VITE_API_URL;
  const { data: { session } } = await accountDb().auth.getSession();
  if (!session || session.user.id !== accountId) throw Error("Sign in to Continuum again.");
  if (!base) throw Error("Project selection is unavailable. Use manual setup.");
  const response = await fetch(base.replace(/\/$/, "") + "/api/storage/supabase", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
    body: JSON.stringify(body),
  }).catch(() => { throw Error("Could not reach the connection service. Check your internet connection and try again, or enter settings manually."); });
  const result = await response.json().catch(() => null);
  if (!result || typeof result !== "object") throw Error("Project selection is temporarily unavailable. Try again shortly or enter settings manually.");
  if (!response.ok) throw Error(result.error || "Reconnect Supabase to try again.");
  return result;
}

export function StorageSetup({ accountId, accountEmail }: { accountId: string; accountEmail?: string }) {
  const websiteAccount = useWebsiteAccount();
  const { search } = useLocation();
  const [returnSearch, setReturnSearch] = useState(search);
  const terminalLogin = new URLSearchParams(returnSearch).get("ide_login") === "1";
  const [choices, setChoices] = useState<{ projects: Project[]; handle: string }>();
  const [selected, setSelected] = useState<{ name: string; url: string; key: string }>();
  const [manual, setManual] = useState(false);
  const handled = useRef(false);
  const [saved] = useState(() => readStorageConnection(accountId));
  const [error, setError] = useState("");
  const errorBox = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const loginForm = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!busy && !error && (manual || selected)) {
      loginForm.current?.scrollIntoView({block:"start"});
    }
  }, [manual, selected, error, busy]);
  useEffect(() => {
    if (error) errorBox.current?.scrollIntoView({block:"center"});
  }, [error]);
  const [notice, setNotice] = useState(() => {
    if (new URLSearchParams(search).get("state")?.startsWith("ctm-picker-")) return "";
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
  async function authorize(projectRef?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { authorize, state } = await pickerRequest(accountId, { action: "start", ...(projectRef ? {projectRef} : {}) });
      const target = new URL(authorize);
      if (target.origin !== "https://api.supabase.com" || target.pathname !== "/v1/oauth/authorize" ||
          target.searchParams.get("state") !== state) throw Error("Invalid Supabase authorization address.");
      sessionStorage.setItem(pickerKey, JSON.stringify({ accountId, state, project: projectConnectionId(returnSearch), terminalLogin }));
      window.location.assign(target.href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open Supabase.");
      setBusy(false);
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(search);
    const state = params.get("state");
    if (handled.current || !state?.startsWith("ctm-picker-")) return;
    handled.current = true;
    window.history.replaceState(window.history.state, "", "/storage");
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem(pickerKey) || "null"); }
    catch { setError("Open this site with browser storage enabled and reconnect Supabase."); return; }
    if (pending?.state !== state || pending.accountId !== accountId) {
      setError("This request belongs to a different session. Connect Supabase again.");
      return;
    }
    sessionStorage.removeItem(pickerKey);
    setReturnSearch(pending.project ? "?project=" + pending.project : pending.terminalLogin ? "?ide_login=1" : "");
    const code = params.get("code");
    if (!code || params.has("error")) {
      setError("Supabase access was cancelled. You can try again.");
      return;
    }
    setBusy(true);
    pickerRequest(accountId, { action: "list", code, state })
      .then(setChoices)
      .catch(e => setError(e.message))
      .finally(() => setBusy(false));
  }, [accountId, search]);

  async function choose(project: Project) {
    if (!choices || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await pickerRequest(accountId, { action: "select", state: choices.handle, ref: project.ref });
      const connection = validateStorageConnection(result.url, result.key);
      if (connection.url !== "https://" + project.ref + ".supabase.co" ||
          connection.url === new URL(import.meta.env.VITE_SUPABASE_URL).origin) throw Error("Choose a personal project.");
      setSelected({ ...connection, name: project.name });
      setManual(false);
      await connectStorage(new FormData(), connection);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reconnect Supabase.");
    } finally {
      setChoices(undefined);
      setBusy(false);
    }
  }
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
    await connectStorage(new FormData(e.currentTarget));
  }
  async function connectStorage(form: FormData, resume?: {url: string; key: string}) {
    if(!accountId){setError('Sign in to your Continuum account before connecting Personal Supabase. Local and Drive runtime pairing do not require this login.');return;}
    setBusy(true);
    setError("");
    setNotice("");
    let client: ReturnType<typeof createStorageClient> | null = null;
    try {
      const connection = resume ?? (selected ? validateStorageConnection(selected.url, selected.key) : validateStorageConnection(
        String(form.get("url")),
        String(form.get("key")),
      ));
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
      if (resume) {
        const { data } = await client.auth.getSession();
        if (!data.session) {
          setNotice("Project selected. Sign in to your personal database below to finish connecting.");
          return;
        }
        const verified = await client.auth.getUser();
        if (verified.error || !verified.data.user) throw Error("Your database session expired. Sign in below.");
      } else {
        const auth = await client.auth.signInWithPassword(credentials);
        if (auth.error) throw auth.error;
      }
      const checked = await client.rpc("personal_storage_status");
      if (checked.error) checkDatabaseResponse(checked.status);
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
      for (const table of tables) if (table.error) checkDatabaseResponse(table.status);
      if (tables.some((result) => result.error))
        throw new Error(
          "Required tables or access policies are missing. Complete all database migrations before connecting.",
        );
      localStorage.setItem(storageKey(accountId), JSON.stringify(connection));
      const projectId = projectConnectionId(returnSearch);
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
            Choose Local Storage for one computer or Personal Supabase to work across devices.
            Google Drive is available for testing.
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
          <p>Keep your data on this computer. Install Continuum, connect your browser and verify the connection. You can work offline.</p>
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
        <h2>Personal Supabase</h2>
        {saved && !selected && !choices && !manual && <div>
          <button type="button" className="button" disabled={busy} onClick={() => {
            setSelected({...saved, name: new URL(saved.url).hostname});
            void connectStorage(new FormData(), saved);
          }}>Reconnect saved project</button>
          <p>{new URL(saved.url).hostname}</p>
        </div>}
        <p>Choose your organization on Supabase, pick your project here, then sign in to its database. We’ll fill in the connection settings.</p>
        {accountId ? <button type="button" className="button" disabled={busy} onClick={() => authorize()}>
          {busy ? "Connecting…" : choices || selected ? "Switch Supabase account" : "Connect with Supabase"}
        </button> : <a href="/signin">Sign in to connect Supabase</a>}
        <p className="small-text">Supabase requests read access to projects and API keys. Continuum uses the public key for the project you select.</p>
        {choices && <section aria-label="Available projects">
          <h3>Choose your project</h3>
          {!choices.projects.length && <p>No personal projects found. Choose another organization or create a personal project using the guide below.</p>}
          {choices.projects.map(project => <p key={project.ref}>
            <button className="button secondary" disabled={busy} onClick={() => choose(project)}>
              {project.name} · {project.region} · {project.ref}
            </button>
          </p>)}
        </section>}
        {error ? <div ref={errorBox}><Notice error>{error}</Notice>
          {!selected && !manual && accountId && <p>
            <button type="button" className="button secondary" onClick={() => {
              setChoices(undefined); setManual(true); setError(""); setNotice("");
            }}>Use project URL and public key</button>
          </p>}
        </div> : null}
        {accountId && !selected && !manual && <details key={error || (choices ? "choices" : "start")} open={Boolean((error && !saved) || (choices && !choices.projects.length))}>
          <summary>Find a project by dashboard link</summary>
          <p>Open your project in the <a className="text-link" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase dashboard</a> and paste the browser address below. Only the project ID is used. Supabase still checks access.</p>
          <form onSubmit={e => {
            e.preventDefault();
            const link = String(new FormData(e.currentTarget).get("dashboard")).trim();
            const ref = /^https:\/\/supabase\.com\/dashboard\/project\/([a-z0-9]{20})(?:[/?#]|$)/.exec(link)?.[1];
            if (!ref) { setError("Open a specific project and copy its dashboard address. Do not paste a password or key."); return; }
            void authorize(ref);
          }}>
            <label>Supabase dashboard link<input name="dashboard" type="url" required autoComplete="off" placeholder="https://supabase.com/dashboard/project/…" /></label>
            <button className="button secondary" disabled={busy}>Connect this project</button>
          </form>
        </details>}
        {notice ? <Notice>{notice}</Notice> : null}
        <p>Switching storage leaves existing data where it is.</p>
      </section>
      <section className="app-section onboarding-step">
        <h2>{selected ? "Connect to " + selected.name : "Connect your project"}</h2>
        <button type="button" className="button secondary" disabled={busy} onClick={() => {
          setSelected(undefined); setChoices(undefined); setManual(!manual); setError(""); setNotice("");
        }}>{manual ? "Hide manual settings" : "Enter settings manually"}</button>
        {(selected || manual) && <>
        <p className="small-text">
          First time here? Choose <strong>Create database account</strong>{" "}
          below. This email/password login is separate from your Continuum
          account and your Supabase database administrator password. Never enter
          a service-role key.
        </p>
        {!selected && <p>In your <a className="text-link" href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase project</a>, open Connect to copy the Project URL and publishable key. Use only a public key.</p>}
        {!accountId&&<p>Local and Drive runtime pairing work without a hosted account. <a href="/signin">Sign in</a> to configure Personal Supabase.</p>}
        <form ref={loginForm} onSubmit={connect} key={selected?.url ?? "manual"}>
          {!selected && <>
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
          </>}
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
        </>}
      </section>
      <section className="app-section onboarding-step">
        <details><summary>Set up a new database or find connection settings</summary>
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
        </details>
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
    </div>
  );
}

