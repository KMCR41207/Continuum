import { lazy, useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "../lib/AuthContext";
import {
  createStorageClient,
  readStorageConnection,
  selectStorageClient,
} from "../lib/personalStorage";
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
  if (loading) return <p role="status">Restoring your Continuum account…</p>;
  if (!session) return <Navigate to="/signin" replace />;
  return (
    <PersonalStorageGate key={session.user.id} accountId={session.user.id}>
      {children}
    </PersonalStorageGate>
  );
}

export function StorageSetupPage() {
  const { session, loading } = useAuth();
  if (loading) return <p role="status">Restoring your account…</p>;
  if (!session) return <Navigate to="/signin" replace />;
  return <StorageSetup accountId={session.user.id} />;
}
