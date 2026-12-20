import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Brand, Notice } from "../components/ui";
import {
  readRuntimePair,
  runtimeEndpoint,
  runtimeRequest,
  rememberRuntimePair,
  type RuntimePair,
} from "../lib/runtimeStorage";
/** Pairing only. Provider content uses the existing /app pages. */
export function LocalWorkspace() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [provider, setProvider] = useState(() =>
      new URLSearchParams(window.location.search).get("provider") === "drive" ? "drive" : "local",
    ),
    navigate = useNavigate();
  const existingPair = readRuntimePair();
  const [endpoint, setEndpoint] = useState("http://127.0.0.1:3102");
  const [discovery, setDiscovery] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const installCommand = 'npm install -g "@manicharan.reddy/continuum@0.4.0"';
  const bridgeCommand = `continuum ${provider === "drive" ? "drive bridge --project PROJECT_UUID" : "storage bridge --setup"} --origin ${window.location.origin} --approve --write --review`;
  async function discover() {
    setDiscovery("Checking this computer…");
    try {
      const response = await fetch(runtimeEndpoint(endpoint) + "/api/v1/discover", {
        method: "POST", redirect: "error", headers: { "Content-Type": "application/json" },
        body: "{}", signal: AbortSignal.timeout(3000),
      });
      const value = await response.json();
      if (!response.ok || value.available !== true) throw Error();
      setDiscovery(value.provider === provider ? "Runtime found. Enter the pairing code to verify your connection." : "A different storage provider is running. Select the matching provider.");
    } catch {
      setDiscovery("Runtime not found. Start the command above and allow local-network access if your browser asks.");
    }
  }
  async function copy(command: string) {
    try {
      await navigator.clipboard.writeText(command);
      setCopyNotice("Command copied.");
    } catch {
      setCopyNotice("Select the command and copy it manually.");
    }
  }
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const endpoint = runtimeEndpoint(String(data.get("endpoint"))),
        provider = String(data.get("provider"));
      const response = await fetch(endpoint + "/api/v1/pair", {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: String(data.get("code")).trim(), provider }),
        signal: AbortSignal.timeout(10000),
      });
      const value = await response.json();
      if (
        !response.ok ||
        value.provider !== provider ||
        !/^ctm_[a-f0-9]{64}$/.test(value.token)
      )
        throw Error(response.status === 409
          ? "This runtime uses a different provider. Change the selection and try the same code."
          : "Pairing failed or the selected provider does not match");
      const paired: RuntimePair = { ...value, endpoint };
      await runtimeRequest(paired, "status");
      rememberRuntimePair(paired, data.get("remember") === "on");
      navigate("/app");
    } catch (e) {
      setError(e instanceof TypeError?'Cannot reach the selected runtime. Keep it running and allow local-network access for this website in your browser, then retry. No other provider was selected.':e instanceof Error ? e.message : "Pairing failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="content inner-page">
      <Brand />
      <h1>Connect your storage</h1>
      <p>
        Local and Drive use the same Continuum dashboard. Keep the paired
        runtime running.
      </p>
      {error && <Notice error>{error}</Notice>}
      {existingPair && <p><Link to="/app/storage">Open paired {existingPair.provider === "drive" ? "Google Drive" : "Local SQLite"} storage</Link></p>}
      <form onSubmit={connect}>
        <label htmlFor="runtime-provider">Storage provider</label>
        <select
          id="runtime-provider"
          name="provider"
          value={provider}
          onChange={(event) => { setProvider(event.target.value); setError(""); }}
        >
          <option value="local">Local SQLite</option>
          <option value="drive">Google Drive</option>
        </select>
        {provider === "drive" && <p>Connect the existing Continuum Desktop client first with <code>continuum drive connect --client-file PRIVATE_JSON</code>.</p>}
        <h2>1. Install</h2>
        <p>Open a terminal on this computer. Install Node.js 22.16 or newer, then install Continuum.</p>
        <pre><code>{installCommand}</code></pre>
        <button type="button" className="button secondary" onClick={() => void copy(installCommand)}>Copy installation command</button>
        <h2>2. Connect</h2>
        <p>{provider === "local" ? "Run the command below. It creates your first Local project or reconnects your existing single Local project." : "Use the project ID returned by your Drive setup."}</p>
        <pre>
          <code>{bridgeCommand}</code>
        </pre>
        <button type="button" className="button secondary" onClick={() => void copy(bridgeCommand)}>Copy connection command</button>
        <p>This approves reading, writing and reviewing this project's content in this browser. Capture and backup permissions can be approved separately.</p>
        <p role="status">{copyNotice}</p>
        <h2>3. Verify</h2>
        <button className="button secondary" type="button" onClick={() => void discover()}>Find runtime</button>
        <p role="status">{discovery}</p>
        <label>
          Runtime address
          <input
            name="endpoint"
            value={endpoint}
            onChange={event => { setEndpoint(event.target.value); setDiscovery(""); }}
            required
          />
        </label>
        <label>
          Pairing code
          <input name="code" type="password" autoComplete="off" aria-describedby="runtime-pairing-help" required />
        </label>
        <p id="runtime-pairing-help" className="small-text">Find the pairing_code in your terminal output and paste it here within five minutes. Keep that terminal running.</p>
        <label>
          <input name="remember" type="checkbox" />
          Remember this browser
        </label>
        <button className="button" disabled={busy}>
          Connect selected storage
        </button>
      </form>
      <Link to="/storage">Storage choices</Link>
    </main>
  );
}
