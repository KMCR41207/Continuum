/** Remote providers require TLS; HTTP is allowed only for an explicitly local runtime. */
export function providerEndpoint(value: string, provider: string) {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.hash || url.search ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && loopback))) {
    throw new Error(`${provider} endpoint must use HTTPS or loopback HTTP without embedded credentials, query or fragment`);
  }
  return url;
}
