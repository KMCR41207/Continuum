import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { validateStorageConnection, type StorageConnection } from "./storageConnection";
export { validateStorageConnection, type StorageConnection } from "./storageConnection";

export function storageKey(accountId: string) {
  return `continuum:storage:v1:${accountId}`;
}
export function readStorageConnection(
  accountId: string,
): StorageConnection | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(storageKey(accountId)) || "null",
    );
    return value ? validateStorageConnection(value.url, value.key) : null;
  } catch {
    return null;
  }
}
export function createStorageClient(
  connection: StorageConnection,
  accountId: string,
) {
  return createClient(connection.url, connection.key, {
    auth: {
      storageKey: `continuum-personal-${accountId}-${new URL(connection.url).hostname}`,
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      flowType: "pkce",
    },
  });
}
let selected: SupabaseClient | null = null;
export function selectStorageClient(client: SupabaseClient | null) {
  selected = client;
}
export function personalStorageClient() {
  return selected;
}
