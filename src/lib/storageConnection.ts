import { isPrivilegedKey } from "./publicKey.ts";

export type StorageConnection = { url: string; key: string };
export function validateStorageConnection(
  url: string,
  key: string,
): StorageConnection {
  const endpoint = new URL(url.trim());
  if (
    endpoint.protocol !== "https:" ||
    !/^[a-z0-9-]+\.supabase\.co$/.test(endpoint.hostname) ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    !["", "/"].includes(endpoint.pathname)
  )
    throw new Error(
      "Enter your Supabase project HTTPS URL, for example https://your-project.supabase.co.",
    );
  const publicKey = key.trim();
  if (
    !publicKey ||
    isPrivilegedKey(publicKey) ||
    !(publicKey.startsWith("sb_publishable_") || publicKey.startsWith("eyJ"))
  )
    throw new Error(
      "Use the publishable or legacy anon key. Never enter a service-role or secret key.",
    );
  if (publicKey.startsWith("eyJ")) {
    let role: unknown;
    try {
      role = JSON.parse(
        atob(publicKey.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")),
      ).role;
    } catch {
      /* Invalid public credential. */
    }
    if (role !== "anon") throw new Error("The legacy key must be an anon key.");
  }
  return { url: endpoint.origin, key: publicKey };
}
