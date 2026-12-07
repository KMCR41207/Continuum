import { useState, type FormEvent } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Brand, Notice } from "../components/ui";
import {
  runtimeEndpoint,
  runtimeRequest,
  rememberRuntimePair,
  type RuntimePair,
} from "../lib/runtimeStorage";
/** Pairing only. Provider content uses the existing /app pages. */
export function LocalWorkspace() {
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    navigate = useNavigate();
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
        body: JSON.stringify({ code: String(data.get("code")) }),
        signal: AbortSignal.timeout(10000),
      });
      const value = await response.json();
      if (
        !response.ok ||
        value.provider !== provider ||
        !/^ctm_[a-f0-9]{64}$/.test(value.token)
      )
        throw Error("Pairing failed or the selected provider does not match");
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
      <pre>
        <code>{`continuum storage bridge --project PROJECT_UUID --origin ${location.origin} --capture --write --review --backup --approve\ncontinuum drive bridge --project PROJECT_UUID --origin ${location.origin} --capture --write --review --backup --approve`}</code>
      </pre>
      <p>
        Use your canonical provider's command. Drive requires prior Google
        authorization. Each optional flag approves a separate capability.
      </p>
      <form onSubmit={connect}>
        <label htmlFor="runtime-provider">Storage provider</label>
        <select
          id="runtime-provider"
          name="provider"
          defaultValue={
            new URLSearchParams(location.search).get("provider") === "drive"
              ? "drive"
              : "local"
          }
        >
          <option value="local">Local SQLite</option>
          <option value="drive">Google Drive</option>
        </select>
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
          <input name="code" type="password" autoComplete="off" required />
        </label>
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
