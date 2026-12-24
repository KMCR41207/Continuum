import { lazy, Suspense } from "react";
import { Routes, Route, Link, Navigate, useLocation } from "react-router-dom";
import { hasOAuthError } from "./lib/socialAuth";
import { PublicLayout } from "./components/PublicLayout";
import { AppLayout } from "./components/AppLayout";
import { StorageSetupPage } from "./components/PersonalStorageGate";
import { StorageAccountGate } from "./components/PersonalStorageGate";
import { personalStorageRequired } from "./lib/supabase";
import {runtimeSelected} from './lib/runtimeBackend';
import { Home } from "./pages/Home";
import { selfHosted } from "./lib/localBackend";
import { PageLoading } from "./components/ui";

// Route-level code splitting — keeps the initial bundle lean.
// Each lazy chunk is only downloaded when the user navigates to that route.
const Product      = lazy(() => import("./pages/PublicPages").then((m) => ({ default: m.Product })));
const Integrations = lazy(() => import("./pages/PublicPages").then((m) => ({ default: m.Integrations })));
const Pricing      = lazy(() => import("./pages/PublicPages").then((m) => ({ default: m.Pricing })));
const Developers   = lazy(() => import("./pages/PublicPages").then((m) => ({ default: m.Developers })));
const Docs         = lazy(() => import("./pages/PublicPages").then((m) => ({ default: m.Docs })));
const InstallApp = lazy(() => import("./pages/InstallApp").then(m => ({ default: m.InstallApp })));
const HelpPage     = lazy(() => import("./pages/Help").then((m) => ({ default: m.Help })));
const PolicyPage   = lazy(() => import("./pages/PublicPages").then((m) => ({ default: m.Policy })));

const AuthPage     = lazy(() => import("./pages/Auth").then((m) => ({ default: m.AuthPage })));
const OAuthCallback = lazy(() => import("./pages/Auth").then((m) => ({ default: m.OAuthCallback })));
const EmailConfirmation = lazy(() => import("./pages/Auth").then((m) => ({ default: m.EmailConfirmation })));
const LocalAccess  = lazy(() => import("./pages/LocalAccess").then((m) => ({ default: m.LocalAccess })));
const LocalWorkspace = lazy(() => import("./pages/LocalWorkspace").then(m => ({default:m.LocalWorkspace})));
const ProjectConnection = lazy(() => import("./pages/ProjectConnection").then(m => ({default:m.ProjectConnection})));
const InvitePage   = lazy(() => import("./pages/app/ProductPages").then((m) => ({ default: m.InvitePage })));

const Overview     = lazy(() => import("./pages/app/Overview").then((m) => ({ default: m.Overview })));
const Memories     = lazy(() => import("./pages/app/Memories").then((m) => ({ default: m.Memories })));
const Conversations = lazy(() => import("./pages/app/Conversations").then((m) => ({ default: m.Conversations })));
const Projects     = lazy(() => import("./pages/app/Projects").then((m) => ({ default: m.Projects })));
const LocalFiles   = lazy(() => import("./pages/app/LocalFiles").then((m) => ({ default: m.LocalFiles })));
const RuntimeStorage = lazy(() => import('./pages/app/RuntimeStorage').then(m=>({default:m.RuntimeStorage})));
const Connections  = lazy(() => import("./pages/app/Connections").then((m) => ({ default: m.Connections })));
const ToolsSetupPage = lazy(() => import("./pages/app/ToolsSetup").then((m) => ({ default: m.ToolsSetupPage })));
const Links = lazy(() => import("./pages/app/Links").then((m) => ({ default: m.Links })));
const ConversationHandoffsPage = lazy(() => import("./pages/app/ConversationHandoff").then((m) => ({ default: m.ConversationHandoffsPage })));
const DevicesPage = lazy(() => import("./pages/app/Devices").then((m) => ({ default: m.DevicesPage })));
const ActivityPage = lazy(() => import("./pages/app/Activity").then((m) => ({ default: m.ActivityPage })));
const SettingsPage = lazy(() => import("./pages/app/OtherPages").then((m) => ({ default: m.SettingsPage })));
const OnboardingPage = lazy(() => import("./pages/app/Onboarding").then((m) => ({ default: m.OnboardingPage })));
const UsagePage    = lazy(() => import("./pages/app/ProductPages").then((m) => ({ default: m.UsagePage })));
const BillingPage  = lazy(() => import("./pages/app/ProductPages").then((m) => ({ default: m.BillingPage })));
const TeamPage     = lazy(() => import("./pages/app/ProductPages").then((m) => ({ default: m.TeamPage })));
const JobsPage     = lazy(() => import("./pages/app/ProductPages").then((m) => ({ default: m.JobsPage })));
const SecurityPage = lazy(() => import("./pages/app/ProductPages").then((m) => ({ default: m.SecurityPage })));

// Minimal fallback shown while a lazy chunk is downloading (no layout shift).
export function App() {
  const location = useLocation();
  if (!["/auth/callback", "/auth/confirm", "/storage"].includes(location.pathname) && hasOAuthError(location.search, location.hash))
    return <Navigate to={`/auth/callback${location.search}${location.hash}`} replace />;
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="product" element={<Product />} />
          <Route path="integrations" element={<Integrations />} />
          <Route path="pricing" element={<Pricing />} />
          <Route path="developers" element={<Developers />} />
          <Route path="docs" element={<Docs />} />
          <Route path="help" element={<HelpPage />} />
          <Route path="install" element={<InstallApp />} />
          {(["privacy", "terms", "security", "contact"] as const).map((type) => (
            <Route path={type} key={type} element={<PolicyPage type={type} />} />
          ))}
        </Route>
        <Route
          path="signin"
          element={selfHosted ? <LocalAccess /> : <AuthPage key="signin" mode="signin" />}
        />
        <Route
          path="signup"
          element={selfHosted ? <LocalAccess /> : <AuthPage key="signup" mode="signup" />}
        />
        <Route path="reset-password" element={<AuthPage key="reset" mode="reset" />} />
        <Route path="auth/password" element={<AuthPage key="password" mode="password" />} />
        <Route path="auth/callback" element={<OAuthCallback />} />
        <Route path="auth/confirm" element={<EmailConfirmation />} />
        <Route path="storage" element={<StorageSetupPage />} />
        <Route path="local" element={<LocalWorkspace />} />
        <Route path="connect/p/:descriptor" element={<ProjectConnection />} />
        <Route path="invite" element={personalStorageRequired ? <StorageAccountGate><InvitePage /></StorageAccountGate> : <InvitePage />} />
        <Route path="app" element={<AppLayout />}>
          <Route index element={<Overview />} />
          <Route path="memories" element={<Memories />} />
          <Route path="conversations" element={<Conversations />} />
          <Route path="conversations/:id/handoffs" element={<ConversationHandoffsPage />} />
          <Route path="devices" element={<DevicesPage />} />
          <Route path="projects" element={<Projects />} />
          {(selfHosted||runtimeSelected())&&<Route path="files" element={<LocalFiles />} />}
          <Route path="storage" element={<RuntimeStorage />} />
          <Route path="connections" element={<Connections />} />
          <Route path="tools" element={<ToolsSetupPage />} />
          <Route path="links" element={<Links />} />
          <Route path="agents" element={<Connections />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="settings" element={runtimeSelected()?<RuntimeStorage/>:<SettingsPage />} />
          <Route path="onboarding" element={<OnboardingPage />} />
          <Route path="usage" element={<UsagePage />} />
          <Route path="billing" element={<BillingPage />} />
          <Route path="team" element={<TeamPage />} />
          <Route path="jobs" element={<JobsPage />} />
          <Route path="security" element={<SecurityPage />} />
        </Route>
        <Route
          path="*"
          element={
            <div className="content inner-page">
              <h1>This page isn't here.</h1>
              <Link className="button" to="/">
                Return home
              </Link>
            </div>
          }
        />
      </Routes>
    </Suspense>
  );
}
