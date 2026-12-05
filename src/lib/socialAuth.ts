export type SocialProvider = "google" | "github";
export type SocialProviders = Record<SocialProvider, boolean>;

export function hasOAuthError(search: string, hash = "") {
  return [search, hash].some(value => {
    const params = new URLSearchParams(value.replace(/^[?#]/, ""));
    return params.has("error") || params.has("error_code");
  });
}

export async function loadSocialProviders(url: string, key: string, signal?: AbortSignal): Promise<SocialProviders> {
  const response = await fetch(new URL("auth/v1/settings", url.replace(/\/$/, "") + "/"), {
    headers: { apikey: key }, signal,
  });
  if (!response.ok) throw new Error("Sign-in options could not be loaded. Please retry.");
  const data = await response.json();
  if (!data || typeof data.external !== "object" || data.external === null) throw new Error("Sign-in options could not be loaded. Please retry.");
  return { google: data.external.google === true, github: data.external.github === true };
}

export function socialOAuthRequest(provider: SocialProvider, origin: string) {
  return {
    provider,
    options: {
      redirectTo: new URL("/auth/callback", origin).href,
      scopes: provider === "github" ? "user:email" : "openid email profile",
      queryParams: { prompt: "select_account" },
    },
  };
}
