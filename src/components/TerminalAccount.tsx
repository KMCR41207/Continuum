import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { accountDb } from "../lib/supabase";
import { terminalSignInPath } from "../lib/terminalLogin";
import { Notice } from "./ui";

export function TerminalAccount({ email, signedIn }: { email?: string; signedIn: boolean }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function switchAccount() {
    setBusy(true);
    setError(false);
    try {
      const { error } = await accountDb().auth.signOut({ scope: "local" });
      if (error) throw error;
      navigate(terminalSignInPath, { replace: true });
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  if (!signedIn) return <Link className="button secondary" to={terminalSignInPath}>Sign in for terminal setup</Link>;
  return <>
    <p>Signed in to Continuum as <strong>{email || "your current account"}</strong>.</p>
    <button className="button secondary" type="button" disabled={busy} onClick={() => void switchAccount()}>
      Use another account
    </button>
    {error && <Notice error>Could not switch accounts. Try again.</Notice>}
  </>;
}
