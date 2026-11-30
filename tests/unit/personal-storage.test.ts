import { afterEach, expect, it, vi } from "vitest";
import {
  createStorageClient,
  readStorageConnection,
  storageKey,
  validateStorageConnection,
} from "../../src/lib/personalStorage";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const publicKey = "sb_publishable_testonly";
it("fails closed without personal storage and keeps central account auth separate", async () => {
  vi.resetModules();
  vi.stubEnv("VITE_PERSONAL_STORAGE", "true");
  vi.stubEnv("VITE_SUPABASE_URL", "https://account.supabase.co");
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", publicKey);
  const storage = await import("../../src/lib/personalStorage");
  const database = await import("../../src/lib/supabase");
  expect(() => database.db()).toThrow("Connect your own database");
  const own = storage.createStorageClient(
    { url: "https://own.supabase.co", key: publicKey },
    "alice",
  );
  storage.selectStorageClient(own);
  expect(database.db()).toBe(own);
  expect(database.accountDb()).not.toBe(own);
  storage.selectStorageClient(null);
  expect(() => database.db()).toThrow("Connect your own database");
  own.auth.stopAutoRefresh();
  database.accountDb().auth.stopAutoRefresh();
});
it("accepts only a project HTTPS origin and public key", () => {
  expect(
    validateStorageConnection("https://personal.supabase.co/", publicKey).url,
  ).toBe("https://personal.supabase.co");
  for (const url of [
    "http://personal.supabase.co",
    "https://evil.test",
    "https://personal.supabase.co/path",
    "https://x:pass@personal.supabase.co",
    "https://personal.supabase.co?token=x",
  ])
    expect(() => validateStorageConnection(url, publicKey)).toThrow();
  for (const key of ["sb_secret_private", "", "eyJ.invalid.invalid"])
    expect(() =>
      validateStorageConnection("https://personal.supabase.co", key),
    ).toThrow();
});
it("does not read another Continuum account's connection", () => {
  const getItem = vi.fn((key: string) =>
    key === storageKey("alice")
      ? JSON.stringify({ url: "https://alice.supabase.co", key: publicKey })
      : null,
  );
  vi.stubGlobal("localStorage", { getItem });
  expect(readStorageConnection("alice")?.url).toContain("alice.supabase.co");
  expect(readStorageConnection("bob")).toBe(null);
});
it("isolates personal database sessions from account auth and other accounts", () => {
  const alice = createStorageClient(
    { url: "https://personal.supabase.co", key: publicKey },
    "alice",
  );
  const bob = createStorageClient(
    { url: "https://personal.supabase.co", key: publicKey },
    "bob",
  );
  expect((alice.auth as any).storageKey).not.toBe((bob.auth as any).storageKey);
  expect((alice.auth as any).storageKey).toContain("continuum-personal-alice");
  alice.auth.stopAutoRefresh();
  bob.auth.stopAutoRefresh();
});
