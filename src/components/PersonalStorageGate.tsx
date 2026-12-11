import { createContext, lazy, useContext, useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "../lib/AuthContext";
import {
  createStorageClient,
  readStorageConnection,
  selectStorageClient,
} from "../lib/personalStorage";
import { projectConnectionId, terminalSignInPath } from "../lib/terminalLogin";

const WebsiteAccount = createContext<{ id: string; email?: string } | null>(null);
export const useWebsiteAccount = () => useContext(WebsiteAccount);

const StorageSetup = lazy(() =>
  import("../pages/StorageSetup").then((module) => ({
    default: module.StorageSetup,
  })),
);

export function PersonalStorageGate({
  accountId,
  children,
}: {
  accountId: string;
  children: ReactNode;
}) {
  const [connection] = useState(() => readStorageConnection(accountId));
  const [client] = useState(() =>
    connection ? createStorageClient(connection, accountId) : null,
  );
  const [ready, setReady] = useState(false);
  useEffect(() => {
    selectStorageClient(client);
    setReady(true);
    return () => selectStorageClient(null);
  }, [client]);
  if (!ready) return <p role="status">Opening your storage connection…</p>;
  if (!client || !connection) return <StorageSetup accountId={accountId} />;
  return (
    <AuthProvider client={client}>
      <StorageSession accountId={accountId}>{children}</StorageSession>
    </AuthProvider>
  );
}

function StorageSession({
  accountId,
  children,
}: {
  accountId: string;
  children: ReactNode;
}) {
  const { session, loading, error } = useAuth();
  if (loading) return <p role="status">Restoring your database session…</p>;
  if (error || !session) return <StorageSetup accountId={accountId} />;
  return children;
}

export function StorageAccountGate({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const { search } = useLocation();
  if (loading) return <p role="status">Restoring your Continuum account…</p>;
  const projectId = projectConnectionId(search);
  if (!session) return <Navigate to={projectId ? `/signin?project=${projectId}` : new URLSearchParams(search).get("ide_login") === "1" ? terminalSignInPath : "/signin"} replace />;
  return (
    <WebsiteAccount.Provider value={session.user}>
      <PersonalStorageGate key={session.user.id} accountId={session.user.id}>
        {children}
      </PersonalStorageGate>
    </WebsiteAccount.Provider>
  );
}

export function StorageSetupPage() {
  const { session, loading } = useAuth();
  if (loading) return <p role="status">Restoring your account…</p>;
  return <StorageSetup key={session?.user.id ?? 'guest'} accountId={session?.user.id??''} accountEmail={session?.user.email} />;
}
