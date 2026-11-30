import { afterEach, expect, it, vi } from "vitest";
import { sharedRateLimited } from "../../server/sharedLimiter";

afterEach(() => vi.unstubAllGlobals());
const env = {
  RATE_LIMIT_REDIS_URL: "https://redis.example.test",
  RATE_LIMIT_REDIS_TOKEN: "private-test",
};
it("uses an atomic expiring script and hashes credentials", async () => {
  const fetcher = vi.fn(
    async () => new Response(JSON.stringify({ result: 0 })),
  );
  vi.stubGlobal("fetch", fetcher);
  expect(await sharedRateLimited(env, "ctm_private", "agent", 120)).toBe(false);
  const request = fetcher.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(request[1].body)).not.toContain("ctm_private");
  expect(JSON.parse(String(request[1].body))[0]).toBe("EVAL");
});
it("honors shared denials and fails closed on store failure", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify({ result: 1 }))),
  );
  expect(await sharedRateLimited(env, "a", "agent", 120)).toBe(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("error", { status: 503 })),
  );
  await expect(sharedRateLimited(env, "a", "agent", 120)).rejects.toThrow(
    "unavailable",
  );
});
