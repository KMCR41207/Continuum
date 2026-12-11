import { validateStorageConnection, type StorageConnection } from "./storageConnection.ts";

export const terminalConnectionsPath = "/app/connections?ide_login=1";
export const terminalSignInPath = "/signin?for=terminal";
export const terminalOAuthReturnKey = "continuum:terminal-sign-in";
export const terminalCredentialPrefix = "continuum-login-v1:";

export function formatTerminalCredential(storage: StorageConnection, token: string) {
  return terminalCredentialPrefix + JSON.stringify({ url: storage.url, key: storage.key, token });
}

export function parseTerminalCredential(input: string) {
  try {
    if (!input.startsWith(terminalCredentialPrefix) || input.length > 4096) throw new Error();
    const { url, key, token } = JSON.parse(input.slice(terminalCredentialPrefix.length));
    if (typeof url !== "string" || typeof key !== "string" || typeof token !== "string" ||
        !/^ctm_[0-9a-f]{64}$/.test(token)) throw new Error();
    return { storage: validateStorageConnection(url, key), token };
  } catch {
    throw new Error("Invalid terminal credential. Copy it again from the authorized Continuum connection.");
  }
}

export function projectConnectionId(search: string) {
  const id = new URLSearchParams(search).get("project");
  return id && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null;
}
