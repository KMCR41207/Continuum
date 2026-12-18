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
        <p>Run this command in your terminal for a project you already set up. Replace <code>PROJECT_UUID</code> with the project ID Continuum returned.</p>
        <pre>
          <code>{`continuum ${provider === "drive" ? "drive" : "storage"} bridge --project PROJECT_UUID --origin ${window.location.origin} --approve`}</code>
        </pre>
        <p>The command pairs a reader. Add <code>--capture</code>, <code>--write</code>, <code>--review</code>, or <code>--backup</code> to approve those actions separately.</p>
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
          <input name="code" type="password" autoComplete="off" aria-describedby="runtime-pairing-help" required />
        </label>
        <p id="runtime-pairing-help" className="small-text">Paste the one-use code printed by the bridge command. It gives this browser access to the runtime on this computer. Keep the terminal running.</p>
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
