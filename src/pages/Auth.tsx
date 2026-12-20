import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, LockKeyhole } from "lucide-react";
import { Brand, Notice, TextLink } from "../components/ui";
import { configured, accountDb as db } from "../lib/supabase";
import { useAuth } from "../lib/AuthContext";
import { errorMessage } from "../lib/api";
import { hasOAuthError, loadSocialProviders, socialOAuthRequest, type SocialProvider, type SocialProviders } from "../lib/socialAuth";
import { projectConnectionId, terminalConnectionsPath, terminalOAuthReturnKey, terminalSignInPath } from "../lib/terminalLogin";
import { selfHosted } from "../lib/localBackend";
export function AuthPage({
  mode,
}: {
  mode: "signin" | "signup" | "reset" | "password";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [providers, setProviders] = useState<SocialProviders | null>(null);
  const [providerError, setProviderError] = useState("");
  const [providerRetry, setProviderRetry] = useState(0);
  const { session } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const terminalLogin = new URLSearchParams(search).get("for") === "terminal";
  const project = projectConnectionId(search);
  const destination = project ? `/app/connections?project=${project}` : terminalLogin ? terminalConnectionsPath : "/app";
  useEffect(() => {
    if (!configured || selfHosted || !["signin", "signup"].includes(mode)) return;
    const controller = new AbortController();
    setProviders(null);
    setProviderError("");
    loadSocialProviders(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY, controller.signal)
      .then(data => { if (!controller.signal.aborted) setProviders(data); })
      .catch(() => { if (!controller.signal.aborted) setProviderError("Sign-in options could not be loaded."); });
    return () => controller.abort();
  }, [mode, providerRetry]);
  if (session && ["signin", "signup"].includes(mode))
    return <Navigate to={destination} replace />;
  const title = {
    signin: "Pick up where\nyou left off.",
    signup: "A little context.\nA new beginning.",
    reset: "Let’s get you\nback in.",
    password: "A fresh start\nfor your password.",
  }[mode];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") || "");
    const password = String(form.get("password") || "");
    try {
      if (mode === "signup") {
        const { error } = await db().auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin + "/auth/confirm",
            data: { full_name: form.get("name") },
          },
        });
        if (error) throw error;
        setNotice("Open the confirmation link in your email. After confirming, sign in to continue setup. You can use another device.");
      } else if (mode === "signin") {
        const { error } = await db().auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        navigate(destination);
      } else if (mode === "reset") {
        const { error } = await db().auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + "/auth/password",
        });
        if (error) throw error;
        setNotice(
          "If an account exists for this email, a password reset link will arrive shortly.",
        );
      } else {
        const { error } = await db().auth.updateUser({ password });
        if (error) throw error;
        setNotice("Your password has been updated.");
      }
    } catch (e) {
      const code = typeof e === "object" && e !== null && "code" in e ? e.code : null;
      setError(code === "email_address_not_authorized"
        ? "Account confirmation email could not be sent. The website's email service is not configured for public addresses. Try an available social sign-in option or contact Continuum support."
        : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function socialSignIn(provider: SocialProvider) {
    setBusy(true);
    setError("");
    try {
      setNotice("");
      if (project) sessionStorage.setItem("continuum:project-sign-in", project);
      else sessionStorage.removeItem("continuum:project-sign-in");
      if (terminalLogin) sessionStorage.setItem(terminalOAuthReturnKey, String(Date.now() + 15 * 60 * 1000));
      else sessionStorage.removeItem(terminalOAuthReturnKey);
      const { error } = await db().auth.signInWithOAuth(socialOAuthRequest(provider, window.location.origin));
      if (error) throw error;
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-editorial">
        <Brand />
        <div>
          <span className="eyebrow">ONE MEMORY. EVERY INTELLIGENCE.</span>
          <h2>
            Your next idea
            <br />
            doesn’t need
            <br />
            <em>a blank slate.</em>
          </h2>
          <p>
            The decisions, preferences, and context that make your work yours.
            Ready for what comes next.
          </p>
        </div>
        <span className="small-text">
          <LockKeyhole size={14} /> Your memory stays under your control.
        </span>
      </div>
      <div className="auth-form-area">
        <Link className="back-link" to="/">
          ← Back to website
        </Link>
        <div className="auth-form">
          <h1>
            {title.split("\n").map((line, i) => (
              <span key={line}>
                {i > 0 && <br />}
                {line}
              </span>
            ))}
          </h1>
          <p>
            {mode === "signup"
              ? "Create your account to start a private memory workspace."
              : mode === "signin"
                ? "Sign in to your memory workspace."
                : "Use your account email to recover access."}
          </p>
          {!configured && (
            <Notice>
              Account services need setup. Add the Supabase project URL and
              public key to enable secure sign-in.{" "}
              <Link to="/docs">Setup instructions →</Link>
            </Notice>
          )}
          {error && <Notice error>{error}</Notice>}
          {mode==='password'&&!session&&<Notice error>This recovery session is missing or expired. <Link to="/reset-password">Request a new reset link</Link>.</Notice>}
          {notice && <Notice>{notice}</Notice>}
          {configured && !selfHosted && ["signin", "signup"].includes(mode) && (
            <section className="social-signin" aria-label="Continue with an account">
              {(["google", "github"] as const).map(provider => (
                <button key={provider} type="button" className="button secondary full"
                  disabled={busy || !providers?.[provider]} onClick={() => void socialSignIn(provider)}>
                  <img className={`provider-logo ${provider}`} src={provider === "google" ? "/brand/google-signin.png" : "/brand/github.svg"} alt="" aria-hidden="true" width={provider === "google" ? 40 : 20} height={provider === "google" ? 40 : 20} />
                  Continue with {provider === "google" ? "Google" : "GitHub"}
                </button>
              ))}
              <p>Choose an account signed in to this browser, or use another account.</p>
              {providerError ? <p role="status">{providerError} <button type="button" className="social-retry" onClick={() => setProviderRetry(n => n + 1)}>Retry</button></p> :
                !providers ? <p role="status">Loading sign-in options…</p> :
                (!providers.google || !providers.github) ? <p role="status">{!providers.google && !providers.github ? "Google and GitHub sign-in are" : !providers.google ? "Google sign-in is" : "GitHub sign-in is"} being set up. Email sign-in is available below.</p> : null}
              <div className="auth-divider"><span>or continue with email</span></div>
            </section>
          )}
          <form onSubmit={submit}>
            {mode === "signup" && (
              <label>
                Full name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={100}
                  placeholder="Your name"
                />
              </label>
            )}
            {mode !== "password" && (
              <label>
                Email address
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  placeholder="you@example.com"
                />
              </label>
            )}
            {mode !== "reset" && (
              <label>
                Password
                <input
                  name="password"
                  type="password"
                  autoComplete={
                    mode === "signin" ? "current-password" : "new-password"
                  }
                  required
                  minLength={mode === "signin" ? 1 : 12}
                  maxLength={128}
                  placeholder={
                    mode === "signin"
                      ? "Your password"
                      : "At least 12 characters"
                  }
                />
              </label>
            )}
            {mode === "signin" && (
              <Link className="form-link" to="/reset-password">
                Forgot password?
              </Link>
            )}
            <button className="button full" disabled={busy || !configured || (mode==='password'&&!session)}>
              {busy
                ? "Please wait…"
                : {
                    signin: "Sign in",
                    signup: "Create account",
                    reset: "Send reset link",
                    password: "Update password",
                  }[mode]}
              <ArrowRight size={16} />
            </button>
          </form>
          <p className="auth-switch">
            {mode === "signin" ? (
              <>
                New here? <Link to="/signup">Create an account</Link>
              </>
            ) : (
              <>
                Already have an account? <Link to="/signin">Sign in</Link>
              </>
            )}
          </p>
          <p className="small-text">
            By continuing, you acknowledge the <Link to="/terms">terms</Link>{" "}
            and <Link to="/privacy">data disclosure</Link>.
          </p>
          {mode === "password" && notice && (
            <TextLink to="/app">Open your workspace</TextLink>
          )}
        </div>
      </div>
    </div>
  );
}

export function EmailConfirmation() {
  const [confirmation] = useState(() => {
    const parameters = new URLSearchParams(window.location.search);
    return {
      tokenHash: parameters.get("type") === "email" ? parameters.get("token_hash") : null,
      failed: hasOAuthError(window.location.search, window.location.hash),
    };
  });
  const { session, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"confirmed" | "invalid" | null>(null);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (confirmation.tokenHash)
      window.history.replaceState(window.history.state, "", "/auth/confirm");
  }, [confirmation.tokenHash]);
  async function confirm() {
    if (!confirmation.tokenHash || busy) return;
    setBusy(true);
    try {
      const { error } = await db().auth.verifyOtp({ type: "email", token_hash: confirmation.tokenHash });
      setResult(error ? "invalid" : "confirmed");
    } catch {
      setResult("invalid");
    } finally {
      setBusy(false);
    }
  }
  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email"));
    setBusy(true);
    try {
      const { error } = await db().auth.resend({
        type: "signup", email,
        options: { emailRedirectTo: window.location.origin + "/auth/confirm" },
      });
      setNotice(error ? "Unable to resend right now. Wait before trying again." : "If confirmation is pending, check your email for the new link.");
    } catch {
      setNotice("Unable to resend right now. Wait before trying again.");
    } finally {
      setBusy(false);
    }
  }
  if (result === "confirmed") return <Navigate to="/app" replace />;
  return <main className="auth-callback">
    <Brand />
    <h1>Confirm your email</h1>
    {confirmation.tokenHash && !result && !confirmation.failed
      ? <><p>Confirm your email to continue setting up your Continuum account on this device.</p>
        <button className="button" disabled={busy || loading} onClick={() => void confirm()}>{busy ? "Confirming…" : "Confirm email"}</button></>
      : <><p>The link may have expired, already been used, or opened in a different browser. If your email is confirmed, sign in to continue. Otherwise request a new confirmation.</p>
        {session ? <><p>Signed in as {session.user.email}. You can continue with this account or switch accounts.</p>
          <Link className="button" to="/app">Continue setup</Link>
          <button className="button secondary" onClick={async () => {
          const { error } = await db().auth.signOut({ scope: "local" });
          if (!error) window.location.replace("/signin");
          else setNotice("Could not switch accounts. Try again.");
        }}>Switch account</button></> : <Link className="button" to="/signin">Sign in</Link>}
        <form onSubmit={resend}>
          <label>Email<input type="email" name="email" autoComplete="email" required /></label>
          <button className="button secondary" disabled={busy}>Resend confirmation</button>
        </form>
        {notice && <Notice>{notice}</Notice>}
        <p><Link to="/signup">Return to sign up</Link></p></>}
  </main>;
}

export function OAuthCallback() {
  // The shared Supabase client detects the PKCE callback and exchanges its code
  // before AuthProvider's getSession resolves. Do not exchange it twice here.
  const { session, loading, error } = useAuth();
  const [terminalLogin] = useState(() => Number(sessionStorage.getItem(terminalOAuthReturnKey)) > Date.now());
  const [project] = useState(() => projectConnectionId("project=" + sessionStorage.getItem("continuum:project-sign-in")));
  useEffect(() => {
    if (loading) return;
    sessionStorage.removeItem(terminalOAuthReturnKey);
    sessionStorage.removeItem("continuum:project-sign-in");
  }, [loading]);
  const [retryError, setRetryError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const failed = hasOAuthError(window.location.search, window.location.hash) || Boolean(error);
  async function retry() {
    setRetrying(true);
    try {
      const { error } = await db().auth.signOut({ scope: "local" });
      if (error) throw error;
      window.location.replace(project ? `/signin?project=${project}` : terminalLogin ? terminalSignInPath : "/signin");
    } catch {
      setRetryError("Unable to clear the previous session. Please try again.");
      setRetrying(false);
    }
  }
  if (loading) return <main className="auth-callback"><p role="status">Finishing sign-in…</p></main>;
  if (session && !failed) return <Navigate to={project ? `/app/connections?project=${project}` : terminalLogin ? terminalConnectionsPath : "/app"} replace />;
  return <main className="auth-callback">
    <Brand />
    <h1>Sign-in wasn’t completed</h1>
    <p>The sign-in was cancelled, expired, or could not be verified. Please try again in this browser.</p>
    {session && <p>The previous account is still signed in. Retry to sign out of this browser and choose your account again.</p>}
    {retryError && <Notice error>{retryError}</Notice>}
    <button className="button" disabled={retrying} onClick={() => void retry()}>{retrying ? "Please wait…" : "Try sign-in again"}</button>
  </main>;
}
