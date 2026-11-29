// The website and capture API are separate destinations.
export function conversationWebsite(value = "http://127.0.0.1:5173") {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) ||
      url.username || url.password || /\.supabase\.(co|in)$/i.test(url.hostname)) {
    throw new Error("Use your Continuum website address, with HTTPS or local HTTP, rather than the Supabase API URL.");
  }
  return new URL("/app/conversations", url.origin).href;
}
