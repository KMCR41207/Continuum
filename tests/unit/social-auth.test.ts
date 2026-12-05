import { afterEach, describe, expect, it, vi } from "vitest";
import { hasOAuthError, loadSocialProviders, socialOAuthRequest } from "../../src/lib/socialAuth";

afterEach(() => vi.unstubAllGlobals());
describe("social authentication", () => {
  it("detects failed OAuth returns in query or fragment without treating a successful code as failure", () => {
    expect(hasOAuthError("?error=invalid_request&error_code=bad_oauth_state")).toBe(true);
    expect(hasOAuthError("", "#error=access_denied")).toBe(true);
    expect(hasOAuthError("?code=valid-code")).toBe(false);
    expect(hasOAuthError("?next=/app")).toBe(false);
  });
  it("uses the public backend provider configuration without assuming either provider works", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ external: { google: true, github: false } })));
    vi.stubGlobal("fetch", fetcher);
    const signal = new AbortController().signal;
    expect(await loadSocialProviders("https://project.supabase.co", "public-key", signal)).toEqual({ google: true, github: false });
    expect(String(fetcher.mock.calls[0][0])).toBe("https://project.supabase.co/auth/v1/settings");
    expect(fetcher.mock.calls[0][1]).toEqual({ headers: { apikey: "public-key" }, signal });
  });
  it("enables GitHub only for a strict boolean capability", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ external: { google: "true", github: true } }))));
    expect(await loadSocialProviders("https://project.supabase.co/", "public-key")).toEqual({ google: false, github: true });
  });
  it.each([new Response("unavailable", { status: 503 }), new Response("{}"), new Response("null")])("fails closed for unavailable or malformed provider settings", async response => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    await expect(loadSocialProviders("https://project.supabase.co", "public-key")).rejects.toThrow(/could not be loaded/);
  });
  it.each(["google", "github"] as const)("returns %s to the same website callback with only identity scopes", provider => {
    const request = socialOAuthRequest(provider, "http://127.0.0.1:5173/signin?next=https://evil.example");
    expect(request.provider).toBe(provider);
    expect(request.options.redirectTo).toBe("http://127.0.0.1:5173/auth/callback");
    expect(request.options.scopes).toBe(provider === "github" ? "user:email" : "openid email profile");
    expect(request.options.queryParams).toEqual({ prompt: "select_account" });
  });
});
